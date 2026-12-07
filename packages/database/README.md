# Database package

## Providers

- **Development:** SQLite in `packages/database/data/dev.db`. Run Node.js directly; do not use Docker or PostgreSQL locally.
- **Production:** PostgreSQL, migrated with Drizzle Kit. Docker Compose is reserved for production deployment only.

Drizzle owns the new database schema and migrations for all **43 tables**. PostgreSQL keeps its 11 native enums; SQLite represents those fields as text columns with matching TypeScript value unions. PostgreSQL `String[]` fields are JSON text in SQLite. Date values use PostgreSQL timestamps and SQLite ISO-compatible text timestamps, preserving compatibility with the legacy SQLite client during the service migration.

The API service migration from Prisma to Drizzle is being completed in focused slices. Until those slices are finished, existing API modules still depend on the legacy Prisma client; new Drizzle consumers should import `@vanguard/database/drizzle` so legacy Prisma imports do not open a second SQLite connection.

## Development

Run from the repository root:

```bash
pnpm --filter @vanguard/database db:setup:dev
pnpm --filter @vanguard/database test
```

`db:setup:dev` creates the local data directory and applies checked-in SQLite migrations. Generate a new migration after changing the schema, then apply it locally. `DATABASE_PROVIDER` defaults to `sqlite` outside production and explicitly rejects PostgreSQL in development. The default URL is `file:./data/dev.db`, resolved relative to this package.

No Docker containers are required for local development.

## Migrations

Generate both migration sets:

```bash
pnpm --filter @vanguard/database db:generate:all
```

Apply local SQLite migrations:

```bash
pnpm --filter @vanguard/database db:migrate:dev
```

Apply production PostgreSQL migrations only in the production deployment environment, with `DATABASE_PROVIDER=postgresql` and a real PostgreSQL `DATABASE_URL`:

```bash
pnpm --filter @vanguard/database db:migrate:prod
```

Production deployment has not been performed as part of this migration phase.
