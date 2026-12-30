# Changelog

All notable changes to Momken Exchange are documented here.

## [1.0.0-rc.1] - 2026-12-30

This is a **release candidate**, not a production/GA declaration.

### Added
- Direct MX outbound delivery path with MX preference handling, implicit MX fallback, Null MX rejection, SMTP connection handling, opportunistic TLS certificate validation, and optional DKIM signing.
- Per-recipient delivery queueing with atomic claims, lease recovery, bounded retries, and recipient-level failure isolation.
- SMTP submission security controls and production TLS certificate/key validation.
- Fail-closed production PostgreSQL migration command while the historical migration chain remains unreconciled.
- PostgreSQL 16 ephemeral baseline generation and schema-parity CI validation.
- GitHub release workflow that validates the exact tagged source, verifies package/tag version alignment, builds application and container images, and only then publishes the release.

### Changed
- Production deployment configuration now requires explicit secrets instead of relying on insecure default database/object-storage passwords.
- Production database migration execution is disabled until database identity, migration history, backup/restore, schema parity, and rollback evidence are reviewed.

### Known limitations — do not treat this release as production-ready
- The historical Prisma migration chain is not yet safe for fresh-install replay or production upgrade. The production migration command intentionally exits before invoking Prisma.
- Live production database/object-storage recovery and restore verification have not been completed.
- Coolify deployment has not been verified; the required `COOLIFY_WEBHOOK_URL` secret was not available in CI at the last deployment-gate check.
- SMTP acceptance by the sending MTA is not proof of recipient inbox delivery. External DSN ingestion, trust validation, and durable delivery-state reconciliation remain incomplete.
- Public TCP/25, PTR/rDNS, SPF, DKIM, DMARC, and real external mailbox delivery still require end-to-end verification.
- Full Exchange protocol and collaboration parity (including EWS, MAPI, ActiveSync, Microsoft Graph compatibility, and complete calendar/contact/task workflows) is not claimed.

[1.0.0-rc.1]: https://github.com/momkencom/Momken-Exchange/releases/tag/v1.0.0-rc.1
