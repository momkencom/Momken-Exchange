import { defineConfig } from 'drizzle-kit';

const url = process.env.DATABASE_URL ?? 'file:./data/dev.db';

export default defineConfig({
  schema: './src/schema.sqlite.ts',
  out: './drizzle/sqlite',
  dialect: 'sqlite',
  dbCredentials: { url: url.replace(/^file:/, '') },
});
