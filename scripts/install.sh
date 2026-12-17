#!/usr/bin/env bash
set -euo pipefail

# Vanguard Exchange — One-Click Self-Hosted Installer
# Supports interactive or unattended installation via environment flags.

echo "================================================================="
echo "  Vanguard Exchange — Automated Installer & Bootstrap"
echo "================================================================="

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: Docker is required. Install Docker first: https://docs.docker.com/get-docker/" >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Error: Docker Compose v2 plugin is required." >&2
  exit 1
fi

generate_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 40
  else
    head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40
  fi
}

ENV_FILE=".env"
if [ ! -f "$ENV_FILE" ]; then
  echo "[1/4] Generating production .env with cryptographic secrets..."
  cp .env.example "$ENV_FILE" 2>/dev/null || touch "$ENV_FILE"

  ACCESS_TOKEN_SECRET="${ACCESS_TOKEN_SECRET:-$(generate_secret)}"
  INGEST_SHARED_SECRET="${INGEST_SHARED_SECRET:-$(generate_secret)}"
  MFA_ENCRYPTION_KEY="${MFA_ENCRYPTION_KEY:-$(generate_secret)}"
  POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-$(generate_secret)}"
  SETUP_BOOTSTRAP_TOKEN="${SETUP_BOOTSTRAP_TOKEN:-setup_$(generate_secret)}"
  VANGUARD_API_KEY="${VANGUARD_API_KEY:-vgk_live_$(generate_secret)}"
  S3_ACCESS_KEY="${S3_ACCESS_KEY:-vanguard_minio}"
  S3_SECRET_KEY="${S3_SECRET_KEY:-$(generate_secret)}"

  cat > "$ENV_FILE" <<EOF
NODE_ENV=production
DATABASE_PROVIDER=postgresql
APP_URL=${APP_URL:-http://localhost:3000}
WEB_ORIGIN=${WEB_ORIGIN:-http://localhost:3000}
WEB_PORT=${WEB_PORT:-3000}
PORT=3000
POSTGRES_USER=exchange
POSTGRES_PASSWORD=${POSTGRES_PASSWORD}
POSTGRES_DB=vanguard_exchange
ACCESS_TOKEN_SECRET=${ACCESS_TOKEN_SECRET}
INGEST_SHARED_SECRET=${INGEST_SHARED_SECRET}
MFA_ENCRYPTION_KEY=${MFA_ENCRYPTION_KEY}
SETUP_BOOTSTRAP_TOKEN=${SETUP_BOOTSTRAP_TOKEN}
VANGUARD_API_KEY=${VANGUARD_API_KEY}
S3_ACCESS_KEY=${S3_ACCESS_KEY}
S3_SECRET_KEY=${S3_SECRET_KEY}
S3_BUCKET=exchange-attachments
SMTP_HOSTNAME=${SMTP_HOSTNAME:-mx.vanguard-exchange.local}
SMTP_INBOUND_PORT=${SMTP_INBOUND_PORT:-2525}
SMTP_SUBMISSION_PORT=${SMTP_SUBMISSION_PORT:-2587}
MCP_OAUTH_CLIENT_ID=vanguard-mcp-public
EOF
else
  echo "[1/4] Existing .env found, preserving existing secrets."
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

echo "[2/4] Building and starting containers (postgres, redis, minio, api, mail-server, worker, web, mcp-server)..."
docker compose up -d --build

echo "[3/4] Waiting for Vanguard Exchange health check on http://localhost:${WEB_PORT:-3000}/api/health ..."
for i in $(seq 1 30); do
  if curl -fsS "http://localhost:${WEB_PORT:-3000}/api/health" >/dev/null 2>&1; then
    echo "Health check passed!"
    break
  fi
  sleep 2
done

if [ -n "${BOOTSTRAP_DOMAIN:-}" ] && [ -n "${BOOTSTRAP_ADMIN_EMAIL:-}" ]; then
  echo "[4/4] Running unattended first-time setup via /api/exchange/setup ..."
  TOKEN_HEADER="${SETUP_BOOTSTRAP_TOKEN:-setup_initial_bootstrap_token_01}"
  ORG_DISPLAY="${BOOTSTRAP_ORG_NAME:-${BOOTSTRAP_ORG:-Enterprise Organization}}"
  curl -fsSL -X POST "http://localhost:${WEB_PORT:-3000}/api/exchange/setup" \
    -H "Content-Type: application/json" \
    -H "X-Setup-Token: ${TOKEN_HEADER}" \
    -d "{\"organizationName\":\"${ORG_DISPLAY}\",\"primaryDomain\":\"${BOOTSTRAP_DOMAIN}\",\"adminDisplayName\":\"${BOOTSTRAP_ADMIN_NAME:-Exchange Administrator}\",\"adminEmail\":\"${BOOTSTRAP_ADMIN_EMAIL}\",\"plan\":\"ENTERPRISE\",\"generateMasterApiKey\":true}"
  echo ""
else
  echo "[4/4] Ready! Open the First-Time Setup Wizard in your browser:"
  echo "      http://localhost:${WEB_PORT:-3000}/setup"
fi
