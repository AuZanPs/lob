import { fileURLToPath } from 'node:url';
import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Two projects: pure helpers run in Node, and route tests run inside the
// Workers runtime against a local D1 with the real migrations applied.
export default defineConfig(async () => {
  const migrations = await readD1Migrations(here('./drizzle'));
  return {
    test: {
      projects: [
        {
          test: { name: 'unit', include: ['test/unit/**/*.test.ts'], environment: 'node' },
        },
        {
          plugins: [
            cloudflareTest({
              wrangler: { configPath: here('./wrangler.toml') },
              miniflare: {
                bindings: {
                  TEST_MIGRATIONS: migrations,
                  BETTER_AUTH_SECRET: 'route-tests-auth-secret-0123456789abcdef',
                  PAYMENT_KEY_SECRET: 'route-tests-payment-secret-0123456789abcdef',
                },
              },
            }),
          ],
          test: {
            name: 'workers',
            include: ['test/routes/**/*.test.ts'],
            setupFiles: ['./test/routes/setup.ts'],
          },
        },
      ],
    },
  };
});
