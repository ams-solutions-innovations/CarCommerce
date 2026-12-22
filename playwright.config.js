import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: 'tests/e2e',
    // Widget tests run on dedicated Vite servers with fixture keys (test:turnstile).
    testIgnore: ['**/turnstile-auth.spec.js', '**/turnstile-navtika.spec.js'],
    timeout: 30_000,
    retries: process.env.CI ? 1 : 0,
    use: {
        baseURL: 'http://localhost:4173',
        headless: true,
        // Search preselects the market from the browser time zone.
        timezoneId: 'Europe/Ljubljana',
    },
    webServer: [
        {
            command: 'cross-env VITE_PLATFORM=avto npx vite preview --outDir dist-avto --port 4173 --bypass-lock',
            url: 'http://localhost:4173',
            reuseExistingServer: !process.env.CI,
        },
        {
            command: 'cross-env VITE_PLATFORM=navtika npx vite preview --outDir dist-navtika --port 4174 --bypass-lock',
            url: 'http://localhost:4174',
            reuseExistingServer: !process.env.CI,
        },
    ],
});
