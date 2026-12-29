# Production deployment gates

This repository is not cleared for production deployment until every gate below has evidence attached to the release.

## Required Coolify secrets

The production Compose file intentionally fails configuration when any of these are missing:

- `SERVICE_PASSWORD_POSTGRES`: unique strong PostgreSQL password.
- `S3_ACCESS_KEY` and `SERVICE_PASSWORD_MINIO`: unique MinIO root credentials.
- `SERVICE_PASSWORD_64_TOKEN`: strong access-token signing secret (or an explicitly managed `ACCESS_TOKEN_SECRET`).
- `SERVICE_PASSWORD_64_INGEST`: independent HMAC secret for internal mail ingestion and submission (or an explicitly managed `INGEST_SHARED_SECRET`).
- `SMTP_TLS_KEY` and `SMTP_TLS_CERT`: matching private key and certificate for the public mail hostname.
- `SMTP_SUBMISSION_USERS`: at least one explicitly provisioned SMTP AUTH account. Do not put a plaintext password in source control.

Use Coolify's secret/environment facility. Never commit secret values or reuse development credentials.

## Database gate

The PostgreSQL Prisma schema currently has no complete initial baseline migration. Do not run `db:migrate:prod` against an existing database until its schema and `_prisma_migrations` history are inspected read-only, a consistent database and object-storage backup is verified, schema parity is proven, and a rollback procedure is rehearsed. Never use `db push` as a production migration substitute.

## Mail gate

- Confirm TCP/25 inbound and outbound reachability from the production host.
- Confirm TCP/587 STARTTLS and authenticated SMTP submission with the deployed certificate.
- Publish and verify MX, PTR/rDNS, SPF, DKIM and DMARC.
- Verify controlled external delivery to a mailbox you control; retain the remote SMTP transcript and separate recipient-side receipt evidence.
- SMTP 250 is only acceptance by the receiving MTA, not proof of final mailbox delivery.
- DSN parsing/correlation is not yet a trusted, durable final-delivery signal. Do not report final delivery based on untrusted DSNs.

## Recovery and observability gate

- Positively identify existing PostgreSQL and object-storage volumes before attaching or restoring them.
- Verify backup restore into an isolated environment, including attachment objects.
- Confirm health endpoints, logs, queue age, retry/dead-letter behavior, disk capacity, alerting, and an operator rollback procedure.
- Deploy only after the above evidence is reviewed. No preview deployment is part of this workflow.
