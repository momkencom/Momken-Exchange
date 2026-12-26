#!/usr/bin/env bash
# Ensure required Exchange secrets exist in Coolify, then queue deployment.
# Requires: bash, curl, jq, openssl, stat
set -Eeuo pipefail
umask 077

APP_UUID="${COOLIFY_APP_UUID:?Set COOLIFY_APP_UUID}"
API_URL="${COOLIFY_API_URL:-http://127.0.0.1:8000/api/v1}"
TOKEN_FILE="${COOLIFY_TOKEN_FILE:-}"
MARKER="managed-by: ensure-secrets-and-deploy.sh"

for bin in curl jq openssl stat; do
  command -v "$bin" >/dev/null 2>&1 || { echo "Missing dependency: $bin" >&2; exit 1; }
done

if [[ -n "$TOKEN_FILE" ]]; then
  [[ -f "$TOKEN_FILE" && -r "$TOKEN_FILE" ]] || { echo "Token file is not readable." >&2; exit 1; }
  mode="$(stat -c '%a' "$TOKEN_FILE")"
  (( (8#$mode & 077) == 0 )) || { echo "Token file permissions are too broad; use chmod 600." >&2; exit 1; }
  COOLIFY_TOKEN="$(<"$TOKEN_FILE")"
else
  COOLIFY_TOKEN="${COOLIFY_TOKEN:-}"
fi
[[ -n "$COOLIFY_TOKEN" ]] || { echo "Set COOLIFY_TOKEN or COOLIFY_TOKEN_FILE." >&2; exit 1; }

API_URL="${API_URL%/}"
[[ "$API_URL" == */api/v1 ]] || API_URL="$API_URL/api/v1"
[[ "$API_URL" =~ ^https?:// ]] || { echo "COOLIFY_API_URL must be an HTTP(S) URL." >&2; exit 1; }
[[ "$APP_UUID" =~ ^[A-Za-z0-9-]+$ ]] || { echo "Invalid Coolify application UUID." >&2; exit 1; }

workdir="$(mktemp -d)"
trap 'rm -rf "$workdir"; unset COOLIFY_TOKEN' EXIT
curl_config="$workdir/curl.conf"
response_file="$workdir/response.json"
env_file="$workdir/envs.json"
printf 'header = "Authorization: Bearer %s"\nheader = "Accept: application/json"\n' "$COOLIFY_TOKEN" > "$curl_config"
unset COOLIFY_TOKEN

api() {
  local method="$1" path="$2" body_file="${3:-}" code
  local args=(--silent --show-error --connect-timeout 10 --max-time 45
    --config "$curl_config" --output "$response_file" --write-out '%{http_code}'
    --request "$method")
  if [[ -n "$body_file" ]]; then
    args+=(--header 'Content-Type: application/json' --data-binary "@$body_file")
  fi
  if ! code="$(curl "${args[@]}" "$API_URL$path")"; then
    echo "Coolify API request failed (transport error)." >&2
    return 1
  fi
  if [[ ! "$code" =~ ^2[0-9][0-9]$ ]]; then
    local message
    message="$(jq -r '.message // "request rejected"' "$response_file" 2>/dev/null || echo "request rejected")"
    echo "Coolify API returned HTTP $code: $message" >&2
    return 1
  fi
}

echo "Reading environment metadata for application $APP_UUID..."
api GET "/applications/$APP_UUID/envs"
cp "$response_file" "$env_file"
jq -e 'type == "array"' "$env_file" >/dev/null || { echo "Unexpected environment-list response." >&2; exit 1; }

for key in ACCESS_TOKEN_SECRET INGEST_SHARED_SECRET; do
  for preview in false true; do
    entry="$(jq -c --arg key "$key" --argjson preview "$preview" \
      '[.[] | select(.key == $key and (.is_preview // false) == $preview)] | first // empty' "$env_file")"
    if [[ -z "$entry" ]]; then
      value="$(openssl rand -hex 32)"
      jq -n --arg key "$key" --arg value "$value" --argjson preview "$preview" \
        '{key:$key,value:$value,is_preview:$preview,is_literal:true,is_multiline:false,is_shown_once:false}' > "$workdir/body.json"
      api POST "/applications/$APP_UUID/envs" "$workdir/body.json"
      jq -n --arg key "$key" --arg value "$value" --argjson preview "$preview" --arg marker "$MARKER" \
        '{key:$key,value:$value,is_preview:$preview,is_shown_once:true,is_runtime:true,is_buildtime:true,comment:$marker}' > "$workdir/body.json"
      api PATCH "/applications/$APP_UUID/envs" "$workdir/body.json"
      echo "Created and configured $key (preview=$preview)."
      unset value
      continue
    fi

    existing="$(jq -r '.value // .real_value // empty' <<<"$entry")"
    shown_once="$(jq -r '.is_shown_once // false' <<<"$entry")"
    comment="$(jq -r '.comment // empty' <<<"$entry")"
    runtime="$(jq -r '.is_runtime // false' <<<"$entry")"
    buildtime="$(jq -r '.is_buildtime // false' <<<"$entry")"

    if [[ -z "$existing" && "$shown_once" == "true" ]]; then
      if [[ "$comment" == *"$MARKER"* && "$runtime" == "true" && "$buildtime" == "true" ]]; then
        echo "$key (preview=$preview) is already managed; preserving it."
        continue
      fi
      echo "Refusing to rotate hidden existing $key (preview=$preview); inspect it in Coolify and mark it managed before retrying." >&2
      exit 1
    fi

    if [[ "${#existing}" -ge 32 ]]; then
      value="$existing"
    else
      value="$(openssl rand -hex 32)"
    fi

    new_comment="$MARKER"
    [[ -z "$comment" || "$comment" == *"$MARKER"* ]] || new_comment="$MARKER; $comment"
    jq -n --arg key "$key" --arg value "$value" --argjson preview "$preview" --arg comment "$new_comment" \
      '{key:$key,value:$value,is_preview:$preview,is_shown_once:true,is_runtime:true,is_buildtime:true,comment:$comment}' > "$workdir/body.json"
    api PATCH "/applications/$APP_UUID/envs" "$workdir/body.json"
    echo "Ensured $key (preview=$preview)."
    unset value existing
  done
done

echo "Verifying all four environment entries..."
api GET "/applications/$APP_UUID/envs"
jq -e --arg marker "$MARKER" '
  . as $envs
  | [ ["ACCESS_TOKEN_SECRET",false], ["ACCESS_TOKEN_SECRET",true],
      ["INGEST_SHARED_SECRET",false], ["INGEST_SHARED_SECRET",true] ] as $required
  | all($required[];
      . as $wanted
      | any($envs[];
          .key == $wanted[0]
          and (.is_preview // false) == $wanted[1]
          and (.is_runtime == true)
          and (.is_buildtime == true)
          and (.is_shown_once == true)
          and ((.comment // "") | contains($marker))
        )
    )
' "$response_file" >/dev/null || { echo "Environment verification failed; deployment was not started." >&2; exit 1; }

echo "Environment variables verified. Queueing deployment..."
api POST "/deploy?uuid=$APP_UUID"
deployment_uuid="$(jq -r '.deployments[0].deployment_uuid // .deployment_uuid // empty' "$response_file")"
if [[ -n "$deployment_uuid" ]]; then
  echo "Deployment queued: $deployment_uuid"
else
  echo "Deployment request accepted; Coolify response did not include a deployment UUID."
fi
