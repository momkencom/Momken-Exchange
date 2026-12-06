# Database package

## Database providers

- **Development:** SQLite is the only relational application database. Mail, calendar, tasks, identity, contacts, audit, and transport models share one SQLite file.
- **Production:** PostgreSQL remains the production database. Its canonical schema and migration history remain in `prisma/schema.prisma`.

The provider-specific SQLite schema is `prisma/schema.sqlite.prisma`. It mirrors all models and enum declarations from PostgreSQL. The one PostgreSQL-only scalar list (`EmailMessage.referencesHeader`) is represented as JSON in SQLite; application code continues to read and write it as an array.

## Development setup

Run from the repository root:

```bash
pnpm --filter @vanguard/database db:setup:dev
```

This validates the SQLite schema, generates its Prisma Client, and synchronizes the local database. The default URL is `file:./dev.db`, resolved beside `schema.sqlite.prisma` at `packages/database/prisma/dev.db`.

The API and any future worker/database consumers select SQLite automatically in development. Do not start the PostgreSQL service in `docker-compose.yml` for local application development; that Compose file is the PostgreSQL production topology. Redis and S3-compatible object storage remain separate infrastructure services and are not relational databases.

The seed command uses the same runtime-selected client:

```bash
pnpm --filter @vanguard/database db:seed
```

## Production

Production is pinned to PostgreSQL. Set `DATABASE_PROVIDER=postgresql` and a PostgreSQL `DATABASE_URL`. The production Docker Compose API and worker services explicitly select PostgreSQL. Deploy migrations with:

```bash
pnpm --filter @vanguard/database db:migrate:prod
```

Generate both clients when preparing an environment that needs either provider:

```bash
pnpm --filter @vanguard/database db:generate:all
```

Validate both schemas and run database package tests before release:

```bash
pnpm --filter @vanguard/database db:validate:all
pnpm --filter @vanguard/database test
```
