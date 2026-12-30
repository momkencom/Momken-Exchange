#!/usr/bin/env node
'use strict';

// Production migration execution is intentionally disabled until the existing
// PostgreSQL migration history and target database have been reconciled.
// Do not add an environment-variable bypass: this gate is removed only by a
// reviewed change that includes the migration inventory, backup/restore proof,
// schema parity evidence, and a tested upgrade/rollback procedure.

process.stderr.write(
  [
    'BLOCKED: production Prisma migrations are disabled for safety.',
    'The committed migration history is not a complete fresh-install chain:',
    '- The first migration references the User table without creating it.',
    '- The second migration adds User.mfaLastTotpStep, which already exists in the current Prisma datamodel.',
    'Before enabling migrations, verify the target database identity, _prisma_migrations history,',
    'consistent database and object-storage backups, restore evidence, schema parity, and rollback plan.',
    'See GitHub issue #16. Do not use prisma migrate deploy, migrate resolve, or db push as a workaround.',
  ].join('\n') + '\n',
);

process.exitCode = 1;
