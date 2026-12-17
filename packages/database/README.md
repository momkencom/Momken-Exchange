# Database package

## Database providers

- **Development:** SQLite is the only relational application database. Mail, calendar, tasks, identity, contacts, audit, and transport models share one local SQLite file.
- **Production:** PostgreSQL remains the production database. Its canonical schema and migration history remain in `prisma/schema.prisma`.

The SQLite schema is maintained separately in `prisma/schema.sqlite.prisma`. It mirrors all 42 application models. PostgreSQL enum declarations are represented as string columns with the same default values in SQLite, because SQLite Prisma schemas do not support enum declarations. The PostgreSQL-only scalar list `EmailMessage.referencesHeader` is represented as JSON in SQLite; application code continues to read and write it as an array.

## Development setup

Run from the repository root:

```bash
pnpm --filter @vanguard/database db:setup:dev
pnpm --filter @vanguard/database db:seed
```

This validates the SQLite schema, generates its Prisma Client, and synchronizes the local database. The combined validation and generation commands select a provider-appropriate temporary URL, so they work even when the development shell exports the SQLite URL. The default URL is `file:./dev.db`, resolved beside `schema.sqlite.prisma` at `packages/database/prisma/dev.db`.

The API and all database consumers select SQLite automatically in development. Do not start the PostgreSQL service in `docker-compose.yml` for local application development; that Compose file is the PostgreSQL production topology. Redis and S3-compatible object storage remain separate infrastructure services and are not relational databases.

## Validation and tests

```bash
pnpm --filter @vanguard/database db:validate:all
pnpm --filter @vanguard/database db:generate:all
pnpm --filter @vanguard/database db:push:dev
pnpm --filter @vanguard/database test
```

The test suite includes provider configuration, schema compatibility, tenant guards, and an integration test that persists identity, mail, calendar, and task records in one SQLite database.

## Production

Production is pinned to PostgreSQL. Set `DATABASE_PROVIDER=postgresql` and a PostgreSQL `DATABASE_URL`. The production Docker Compose API and worker services explicitly select PostgreSQL. Deploy migrations with:

```bash
pnpm --filter @vanguard/database db:migrate:prod
```

Generate both clients when preparing an environment that needs either provider:

```bash
pnpm --filter @vanguard/database db:generate:all
```
