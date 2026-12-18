'use strict';

const { execFileSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');

if (process.env.NODE_ENV === 'production' || process.env.DATABASE_PROVIDER === 'postgresql') {
  process.exit(0);
}

const dbRoot = resolve(__dirname, '..');
const sqliteClientEntry = resolve(dbRoot, 'generated/sqlite/index.js');
const sqliteDbFile = resolve(dbRoot, 'prisma/dev.db');

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';

if (!existsSync(sqliteClientEntry)) {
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
