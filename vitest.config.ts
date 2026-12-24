import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'core', include: ['test/core/**/*.test.ts'] } },
      {
        // Läuft in derselben Laufzeit wie später bei Cloudflare, samt echter Datenbank.
        plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc', environment: 'local' } })],
        test: { name: 'worker', include: ['test/worker/**/*.test.ts'] },
      },
    ],
  },
});
