'use strict';

const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const { existsSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

if (process.env.NODE_ENV === 'production' || process.env.DATABASE_PROVIDER === 'postgresql') {
  process.exit(0);
}

const dbRoot = resolve(__dirname, '..');
const repoRoot = resolve(dbRoot, '../..');
const rootEnvFile = resolve(repoRoot, '.env');
const sqliteClientEntry = resolve(dbRoot, 'generated/sqlite/index.js');
const sqliteDbFile = resolve(dbRoot, 'prisma/dev.db');

if (!existsSync(rootEnvFile)) {
  const tokenSecret = crypto.randomBytes(32).toString('hex');
  const mfaKey = crypto.randomBytes(32).toString('hex');
  const ingestSecret = crypto.randomBytes(32).toString('hex');
  const setupToken = `setup_${crypto.randomBytes(18).toString('hex')}`;
  const envContents = [
    '# Auto-generated local development environment configuration',
    'NODE_ENV=development',
    'PORT=3000',
    'APP_URL=http://localhost:3000',
    'WEB_ORIGIN=http://localhost:3000',
    'WEB_INTERNAL_URL=http://localhost:3000',
    'DISABLE_HMR=true',
    '',
    '# Database (SQLite local dev)',
    'DATABASE_PROVIDER=sqlite',
    'DATABASE_URL=file:./dev.db',
    '',
    '# Cryptographic Secrets',
    `ACCESS_TOKEN_SECRET=${tokenSecret}`,
    `MFA_ENCRYPTION_KEY=${mfaKey}`,
    `INGEST_SHARED_SECRET=${ingestSecret}`,
    `SETUP_BOOTSTRAP_TOKEN=${setupToken}`,
    '',
    '# SMTP Mail Server & Worker',
    'SMTP_HOSTNAME=mx.vanguard-exchange.local',
    'SMTP_INBOUND_PORT=2525',
    'SMTP_SUBMISSION_PORT=2587',
    'SMTP_RELAY_CAPTURE_ONLY=true',
    'DKIM_SELECTOR=vg2026',
    '',
    '# MCP Server & OAuth2',
    'MCP_HOST=0.0.0.0',
    'MCP_PORT=8090',
    'MCP_OAUTH_CLIENT_ID=vanguard-mcp-public',
    'MCP_OAUTH_ISSUER=http://localhost:3000',
    'MCP_OAUTH_SCOPES="mcp:tools mcp:mail.read mcp:mail.send mcp:calendar.read mcp:contacts.read mcp:tasks.read mcp:admin.read mcp:admin.write mcp:setup"',
    '',
  ].join('\n');
  writeFileSync(rootEnvFile, envContents, { encoding: 'utf8', mode: 0o600 });
}

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';

let pgClientGenerated = false;
try {
  const pkgPath = require.resolve('@prisma/client', { paths: [dbRoot, repoRoot] });
  const pgDts = resolve(pkgPath, '../../.prisma/client/index.d.ts');
  pgClientGenerated = existsSync(pgDts);
} catch {
  pgClientGenerated = false;
}

if (!existsSync(sqliteClientEntry) || !pgClientGenerated) {
  execFileSync(npmBin, ['run', 'db:generate:all'], {
    cwd: dbRoot,
    env: process.env,
    stdio: 'inherit',
  });
}

if (!existsSync(sqliteDbFile)) {
  execFileSync(npmBin, ['run', 'db:push:dev'], {
    cwd: dbRoot,
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL?.startsWith('file:')
        ? process.env.DATABASE_URL
        : 'file:./dev.db',
    },
    stdio: 'inherit',
  });
}
