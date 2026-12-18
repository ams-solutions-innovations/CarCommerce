import { test, expect } from '@playwright/test';

// Run with a frontend built using VITE_TURNSTILE_SITE_KEY and a fixture
// Supabase URL; no real challenge, authentication, or outbound email occurs.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__captchaEvents = [];
    let counter = 0;
    window.turnstile = {
      render(_element, options) {
        const id = `widget-${++counter}`;
        window.__captchaEvents.push({ type: 'render', action: options.action, id });
        queueMicrotask(() => options.callback(`test-token-${counter}`));
        return id;
      },
      remove(id) { window.__captchaEvents.push({ type: 'remove', id }); },
    };
  });
});

test('login sends fresh tokens and removes widgets on retry', async ({ page }) => {
  const requests = [];
  await page.route('http://localhost:8080/api/auth/**', async route => {
    const request = route.request();
    if (new URL(request.url()).pathname === '/api/auth/token') {
      requests.push(request.postDataJSON());
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'invalid_credentials', message: 'Napačna prijava' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/prijava', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill('test@example.invalid');
  await page.locator('#password').fill('incorrect');
  for (let i = 0; i < 2; i++) {
    await page.locator('#loginForm [type="submit"]').click();
    await expect.poll(() => requests.length).toBe(i + 1);
    await expect(page.locator('#loginForm [type="submit"]')).toBeEnabled();
  }
  expect(requests.map(r => r.gotrue_meta_security?.captcha_token)).toEqual(['test-token-1', 'test-token-2']);
  expect(await page.evaluate(() => window.__captchaEvents)).toEqual([
    { type: 'render', action: 'login', id: 'widget-1' }, { type: 'remove', id: 'widget-1' },
    { type: 'render', action: 'login', id: 'widget-2' }, { type: 'remove', id: 'widget-2' },
  ]);
});

test('registration and recovery pass their own captcha tokens through the protected API', async ({ page }) => {
  const requests = [];
  await page.route('http://localhost:8080/api/auth/**', async route => {
    const request = route.request();
    if (['/api/auth/signup', '/api/auth/recover'].includes(new URL(request.url()).pathname)) {
      requests.push({ path: new URL(request.url()).pathname, body: request.postDataJSON() });
      return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'invalid_request', message: 'Test failure' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await page.goto('/registracija', { waitUntil: 'domcontentloaded' });
  await page.locator('#fullname').fill('Testna oseba');
  await page.locator('#email').fill('test@example.invalid');
  await page.locator('#region').selectOption({ index: 1 });
  await page.locator('#password').fill('StrongPassword123!');
  await page.locator('[name="terms"]').check();
  await page.locator('#registerForm [type="submit"]').click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0].body.gotrue_meta_security?.captcha_token).toBe('test-token-1');
  await page.goto('/pozabljeno-geslo', { waitUntil: 'domcontentloaded' });
  await page.locator('#email').fill('test@example.invalid');
  await page.locator('[type="submit"]').click();
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1].body.gotrue_meta_security?.captcha_token).toBe('test-token-1');
  expect((await page.evaluate(() => window.__captchaEvents)).map(event => event.action).filter(Boolean)).toEqual(['recovery']);
});

test('hidden seller email can receive a message; provider failure permits a fresh retry', async ({ page }) => {
  const listingId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const user = { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated', email: 'buyer@example.invalid', user_metadata: { display_name: 'Kupec' }, app_metadata: { provider: 'email' } };
  await page.addInitScript(({ user }) => {
    const encode = value => btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    const expiry = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp: expiry })}.fixture`, refresh_token: 'fixture', expires_at: expiry, expires_in: 3600, token_type: 'bearer', user }));
    localStorage.setItem('avto_lang', 'sl');
  }, { user });
  const row = { id: listingId, owner_id: '11111111-1111-4111-8111-111111111111', brand: 'Toyota', model: 'RAV4', price: 25000, title: 'Toyota RAV4', platform: 'avto', status: 'active', item_type: 'vehicle', year: 2020, created_at: '2026-10-13T08:00:00Z', data: { category: 'avto', contact: { name: 'Prodajalec', showPhone: false }, images: { exterior: [], interior: [] } } };
  await page.route('https://fixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    const body = path === '/auth/v1/user' ? user : path === '/rest/v1/profiles' ? { id: user.id, display_name: 'Kupec', prefs: {} } : path === '/rest/v1/listings' ? [row] : [];
    return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  const deliveries = [];
  await page.route('http://localhost:8080/api/**', route => {
    const req = route.request();
    const headers = { 'access-control-allow-origin': 'http://127.0.0.1:4195', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (new URL(req.url()).pathname === '/api/emails/contact-seller') {
      deliveries.push(req.postDataJSON());
      return route.fulfill({ status: deliveries.length === 1 ? 502 : 200, headers, json: deliveries.length === 1 ? { error: 'Could not send transactional email' } : { id: 'accepted' } });
    }
    return route.fulfill({ headers, json: row });
  });
  await page.goto(`/oglas?id=${listingId}`, { waitUntil: 'domcontentloaded' });
  await page.locator('.ah-summary-contact [data-seller-contact]').click();
  const dialog = page.locator('.ah-contact-dialog');
  await expect(dialog.locator('textarea')).toBeVisible();
  await expect(dialog.locator('a[href^="mailto:"]')).toHaveCount(0);
  await dialog.locator('textarea').fill('Ali je oglas še na voljo?');
  await dialog.locator('[type="submit"]').click();
  await expect(dialog.locator('[role="alert"]')).toContainText('ni bilo mogoče poslati');
  await dialog.locator('[type="submit"]').click();
  await expect.poll(() => deliveries.length).toBe(2);
  expect(deliveries.map(d => d.turnstileToken)).toEqual(['test-token-1', 'test-token-2']);
  expect(deliveries[0]).toMatchObject({ listingId, message: 'Ali je oglas še na voljo?' });
  expect(deliveries[0]).not.toHaveProperty('toEmail');
  await expect(page.locator('.ux-toast')).toContainText('predano v pošiljanje');
});
