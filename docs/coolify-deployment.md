# Vanguard Exchange — Coolify + Docker Compose Deployment Guide

Vanguard Exchange deploys as a cohesive Docker Compose stack designed for Coolify (`docker-compose.yml` + `infrastructure/docker/*.Dockerfile`).

## 1. Architecture & Exposed Services

| Service | Dockerfile / Image | Internal Port | Exposed Host Port | Health Probe |
| --- | --- | --- | --- | --- |
| `web` (User Portal `/` & Admin `/admin`) | `infrastructure/docker/web.Dockerfile` | `3000` | `${WEB_PORT:-3000}:3000` | `GET /api/health` |
| `mail-server` (Inbound SMTP + Submission) | `infrastructure/docker/mail-server.Dockerfile` | `2525`, `2587`, `8085` | `${SMTP_INBOUND_PORT:-2525}:2525`, `${SMTP_SUBMISSION_PORT:-2587}:2587` | `GET http://127.0.0.1:8085/health` |
| `api` (NestJS Core API) | `infrastructure/docker/api.Dockerfile` | `4000` | Internal network | TCP `:4000` |
| `worker` (Async Mail Worker) | `infrastructure/docker/worker.Dockerfile` | `8086` | Internal network | `GET http://127.0.0.1:8086/health` |
| `postgres` | `postgres:16-alpine` | `5432` | Internal network | `pg_isready` |
| `redis` | `redis:7-alpine` | `6379` | Internal network | `redis-cli ping` |
| `minio` | `minio/minio:latest` | `9000`, `9001` | Internal network | `GET /minio/health/live` |

## 2. Setting Up in Coolify

1. Create a new **Docker Compose** resource in Coolify pointing to this Git repository (`main` branch, `docker-compose.yml`).
2. Under **Domains / Service Routing**, attach your primary HTTPS domain to the `web` service on port `3000` (e.g., `https://mail.your-domain.com`). Both `/` (User Mail Portal) and `/admin` (System Administration Console) are served from `web:3000`.
3. Configure required **Environment Variables** in Coolify (never commit real secrets to the repository):
   - `INGEST_SHARED_SECRET` — random 32+ character HMAC-SHA256 shared secret used between `mail-server` and `web`/`api`.
   - `ACCESS_TOKEN_SECRET` — random 32+ character token signing key.
   - `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` — strong PostgreSQL credentials.
   - `SMTP_HOSTNAME` — public MX hostname (e.g., `mx.your-domain.com`).
   - `SMTP_SUBMISSION_USERS` — comma-separated `user@domain:password` pairs for authenticated port `2587` submission.
   - `DKIM_DOMAIN`, `DKIM_SELECTOR`, `DKIM_PRIVATE_KEY` — optional PEM private key for outbound DKIM signing.
   - `SMTP_TLS_CERT`, `SMTP_TLS_KEY` — optional PEM certificate/key for STARTTLS on inbound `:2525` and submission `:2587`.
4. Ensure your server firewall permits TCP ports `2525` (inbound SMTP or forward `25 -> 2525`) and `2587` (authenticated SMTP submission) if accepting external mail traffic.

## 3. Automated GitHub Actions CI/CD

The `.github/workflows/coolify-deploy.yml` workflow runs on every push and PR to `main`:

1. **validate-and-test**: runs `npm run lint`, `npm run typecheck`, `npx tsx --test ...`, and `npm run build`.
2. **docker-compose-verify**: validates `docker compose config -q` and builds `web`, `mail-server`, and `worker` Docker images.
3. **deploy-coolify** (on `main` only): triggers Coolify automatically when these GitHub Repository Secrets are configured:
   - `COOLIFY_WEBHOOK_URL` — copied from your Coolify resource **Webhooks -> Deploy Webhook URL**.
   - `COOLIFY_API_TOKEN` — optional Coolify API Bearer token (required when using Coolify API deploy endpoints).
