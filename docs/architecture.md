# Vanguard Exchange — System Architecture & Domain Boundaries

## 1. Monorepo Layout (`pnpm` + Turborepo)
```
exchange-platform/
├── apps/
│   ├── web/ (route: /)                     # End-user Outlook productivity client (Mail, Calendar, People, To Do)
│   ├── admin/ (route: /admin)              # Isolated System Administration Portal (Tenants, Mailboxes, DNS, Rules, SMTP Transport)
│   ├── api/                                # NestJS modular REST & WebSocket backend
│   ├── worker/                             # BullMQ background processors (indexing, outbound retries, retention)
│   └── mail-server/                        # Dedicated SMTP ingestion (smtp-server + mailparser) & outbound relay (nodemailer)
├── packages/
│   ├── database/                           # Drizzle SQLite/PostgreSQL schemas, migrations, tenant-isolation guard
│   ├── mail-core/                          # Pure MIME threading, SPF/DKIM/DMARC evaluation, transport rules, tenant routing
│   ├── types/                              # Shared TypeScript domain contracts
│   └── validators/                         # Shared Zod validation schemas
├── docker-compose.yml                      # PostgreSQL 16, Redis 7, MinIO S3, API, Mail Server, Worker, Web (:3000), Admin (:3001)
└── docs/architecture.md
```

## 2. Multi-Tenancy & Strict Tenant Isolation
Every core entity in `packages/database/src/schema.postgres.ts` and `schema.sqlite.ts` carries a mandatory `organizationId` foreign key referencing `Organization.id`.
- **Database Layer**: Composite unique keys (`@@unique([organizationId, email])`, `@@unique([organizationId, primaryAddress])`) and composite indexes (`@@index([organizationId, mailboxId, folderId, receivedAt(sort: Desc)])`) guarantee both query performance and tenant uniqueness.
- **API Guard Layer**: `TenantIsolationGuard` verifies that JWT claims, `x-organization-id` headers, and route `:organizationId` parameters match, injecting a `TenantContext` consumed by `buildTenantScopedWhere()`.
- **SMTP Transport Boundary**: `SmtpIngestionServer` resolves each `RCPT TO` against `TenantDomainLookupEntry[]` in `onRcptTo`. Unknown domains receive `550 5.1.1 Relay access denied`, and mixed-tenant recipient lists in a single SMTP transaction receive `550 5.7.1 Cross-tenant recipient rejected`.

## 3. SMTP Ingestion Flow (`apps/mail-server` -> `apps/api`)
1. External MTA connects to `SmtpIngestionServer` (`smtp-server` on port `2525`).
2. `onMailFrom` and `onRcptTo` validate sender syntax and lock the SMTP session to one verified `organizationId`.
3. `onData` streams the RFC 5322 payload (capped at 25 MB) into `simpleParser` (`mailparser`).
4. `packages/mail-core` computes conversation `threadKey` (`References` / `In-Reply-To` / normalized subject), inspects SPF/DKIM/DMARC headers, scans attachment extensions for quarantine, and evaluates priority-ordered `TransportRule`s.
5. `apps/mail-server` signs the normalized `IngestedEmailEnvelope` JSON with HMAC-SHA256 (`x-vanguard-signature`) and dispatches it to `POST /api/v1/transport/ingest`.
6. `TransportService` verifies the HMAC signature and persists `EmailThread`, `EmailMessage`, `EmailRecipient`, and `MailDelivery` atomically in a database transaction.

## 4. NestJS Backend Domain Boundaries
All 20 NestJS bounded contexts (`AuthModule`, `OrganizationsModule`, `UsersModule`, `MailboxesModule`, `EmailsModule`, `FoldersModule`, `AttachmentsModule`, `CalendarModule`, `ContactsModule`, `TasksModule`, `GroupsModule`, `DomainsModule`, `TransportModule`, `RulesModule`, `SearchModule`, `NotificationsModule`, `PermissionsModule`, `AuditModule`, `AdminModule`, `MonitoringModule`) are formally cataloged in `apps/api/src/domain-boundaries.ts` and exposed in the Exchange Admin Center UI.


## Database migration status

Drizzle now defines the 43 application tables and provider-specific migrations: SQLite for local development and PostgreSQL for production. API service modules are being migrated from the legacy Prisma query API in separate verified phases; do not remove Prisma until all API, seed, and test references have been converted. Docker Compose is for production deployment only, never local development.
