# PostgreSQL migration safety gate

## Current state

Production Prisma migration execution is deliberately blocked until issue #16 is resolved.

The current committed migration history is not a valid, complete fresh-install chain:

1. `20261206032000_add_mfa_recovery_codes` creates `MfaRecoveryCode` and a foreign key to `User`, but no earlier committed migration creates `User`.
2. `20261206051000_prevent_totp_replay` adds `User.mfaLastTotpStep`, which is already present in the current Prisma datamodel. Applying that migration after a baseline generated from the current datamodel would conflict.

The PostgreSQL baseline CI workflow proves only that the current Prisma datamodel can be rendered and applied to an empty ephemeral PostgreSQL 16 database. It does not prove that the historical migrations can be replayed, that a live database matches the datamodel, or that an existing database can safely adopt a baseline.

## Fail-closed behavior

The package command `npm run db:migrate:prod --workspace=@vanguard/database` exits before invoking Prisma. There is intentionally no environment-variable bypass.

Do not work around this gate with `prisma migrate deploy`, `prisma migrate resolve`, `prisma db push`, or manual DDL.

## Evidence required to remove the gate

- Identify each target PostgreSQL cluster and database using authoritative deployment configuration and read-only connection evidence.
- Capture the exact `_prisma_migrations` rows, schema version, extensions, ownership, grants, and relevant database settings for each environment.
- Identify all attached object-storage and attachment volumes without deleting or reinitializing anything.
- Produce consistent database and object-storage backups, then restore them into an isolated environment and verify application-level data integrity.
- Compare the restored schema with the current Prisma datamodel and reconstruct the complete ordered migration history.
- Choose and document a migration strategy for both fresh installs and existing installations. Preserve existing migration records where possible; any baseline adoption must be justified by schema parity and reviewed SQL.
- Test fresh installation, upgrade from a sanitized production-like snapshot, duplicate/retry behavior, and rollback/restore procedures on ephemeral infrastructure.
- Remove the guard only in a reviewed PR whose CI exercises the exact supported migration path.

## Current CI scope

`.github/workflows/prisma-postgres-baseline.yml` generates SQL from the current Prisma datamodel, applies it only to an ephemeral PostgreSQL 16 service, checks schema parity, and uploads the generated SQL artifact. It is not a production migration or baseline-adoption workflow.
