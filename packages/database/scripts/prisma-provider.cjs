#!/usr/bin/env node
const { spawnSync } = require('node:child_process');
const { resolve } = require('node:path');
const { resolvePrismaDatabaseUrl } = require('./prisma-provider-config.cjs');

const [command, provider, schemaPath] = process.argv.slice(2);
if (!command || !schemaPath || !['sqlite', 'postgresql'].includes(provider)) {
  process.stderr.write(
    'Usage: node scripts/prisma-provider.cjs <validate|generate> <sqlite|postgresql> <schema-path>\n'
  );
  process.exit(2);
}

const env = {
  ...process.env,
  DATABASE_PROVIDER: provider,
  DATABASE_URL: resolvePrismaDatabaseUrl(provider, process.env.DATABASE_URL),
};
const prismaCommand = process.platform === 'win32' ? 'prisma.cmd' : 'prisma';
const result = spawnSync(
  prismaCommand,
  [command, '--schema', resolve(process.cwd(), schemaPath)],
  { env, stdio: 'inherit', shell: process.platform === 'win32' }
);

if (result.error) {
  process.stderr.write(result.error.message + '\n');
  process.exit(1);
}
process.exit(result.status ?? 1);
