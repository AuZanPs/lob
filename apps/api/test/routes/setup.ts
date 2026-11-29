import { applyD1Migrations, env } from 'cloudflare:test';

// Every test file starts from an empty database with the real migrations.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
