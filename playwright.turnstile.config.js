import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'scratch/playwright-turnstile-avto',
  testMatch: 'turnstile-auth.spec.js',
  timeout: 60000,
  use: { baseURL: 'http://127.0.0.1:4195', headless: true },
  webServer: {
    command: 'cross-env BROWSER=none VITE_API_BASE_URL=http://localhost:8080 VITE_PLATFORM=avto VITE_TURNSTILE_SITE_KEY=1x00000000000000000000AA VITE_SUPABASE_URL=https://fixture.supabase.co VITE_SUPABASE_ANON_KEY=test-publishable-key vite --host 127.0.0.1 --port 4195 --strictPort',
    url: 'http://127.0.0.1:4195',
    reuseExistingServer: false,
    timeout: 120000,
  },
});
