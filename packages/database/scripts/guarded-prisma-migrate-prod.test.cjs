'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const script = path.join(__dirname, 'guarded-prisma-migrate-prod.cjs');

test('production migration command fails closed while migration history is unreconciled', () => {
  const result = spawnSync(process.execPath, [script], {
    encoding: 'utf8',
    env: {
      ...process.env,
      DATABASE_URL: 'postgresql://not-used.invalid/exchange',
      EXCHANGE_PRODUCTION_MIGRATION_APPROVED: 'true',
    },
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /BLOCKED: production Prisma migrations are disabled for safety/);
  assert.match(result.stderr, /target database identity/);
  assert.match(result.stderr, /issue #16/);
});
