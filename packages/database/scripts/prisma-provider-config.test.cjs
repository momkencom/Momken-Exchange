const assert = require('node:assert/strict');
const { describe, it } = require('node:test');
const { resolvePrismaDatabaseUrl } = require('./prisma-provider-config.cjs');

describe('resolvePrismaDatabaseUrl', () => {
  it('keeps a configured SQLite URL for SQLite schema commands', () => {
    assert.equal(resolvePrismaDatabaseUrl('sqlite', 'file:./local.db'), 'file:./local.db');
  });

  it('uses a SQLite fallback when the current URL belongs to PostgreSQL', () => {
    assert.equal(resolvePrismaDatabaseUrl('sqlite', 'postgresql://localhost/db'), 'file:./dev.db');
  });

  it('keeps a configured PostgreSQL URL for PostgreSQL schema commands', () => {
    assert.equal(
      resolvePrismaDatabaseUrl('postgresql', 'postgresql://db.example/exchange'),
      'postgresql://db.example/exchange'
    );
  });

  it('uses a non-connecting PostgreSQL URL when development is configured for SQLite', () => {
    assert.equal(
      resolvePrismaDatabaseUrl('postgresql', 'file:./dev.db'),
      'postgresql://exchange:validation-only@127.0.0.1:5432/exchange?schema=public'
    );
  });

  it('rejects an unknown provider', () => {
    assert.throws(() => resolvePrismaDatabaseUrl('mysql', 'mysql://localhost/db'));
  });
});
