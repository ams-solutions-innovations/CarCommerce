import { test, expect } from '@playwright/test';

test('MojaNavtika keeps message contact available when the address is hidden', async ({ page }) => {
  const listingId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const user = { id: '22222222-2222-4222-8222-222222222222', aud: 'authenticated', role: 'authenticated', email: 'buyer@example.invalid', user_metadata: { display_name: 'Kupec' }, app_metadata: { provider: 'email' } };
  await page.addInitScript(({ user }) => {
    const encode = value => btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    const expiry = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem('sb-fixture-auth-token', JSON.stringify({ access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp: expiry })}.fixture`, refresh_token: 'fixture', expires_at: expiry, expires_in: 3600, token_type: 'bearer', user }));
    window.turnstile = { render(_node, options) { queueMicrotask(() => options.callback('navtika-token')); return 'navtika-widget'; }, remove() {} };
  }, { user });
  const row = { id: listingId, owner_id: '11111111-1111-4111-8111-111111111111', brand: 'Test', model: 'Boat', price: 25000, title: 'Test Boat', platform: 'navtika', status: 'active', item_type: 'vehicle', year: 2020, created_at: '2026-10-13T08:00:00Z', data: { category: 'colni', contact: { name: 'Prodajalec', showPhone: false }, images: { exterior: [], interior: [] } } };
  await page.route('https://fixture.supabase.co/**', route => {
    const path = new URL(route.request().url()).pathname;
    const body = path === '/auth/v1/user' ? user : path === '/rest/v1/profiles' ? { id: user.id, display_name: 'Kupec', prefs: {} } : path === '/rest/v1/listings' ? [row] : [];
    return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  const sent = [];
  await page.route('http://localhost:8080/api/**', route => {
    const req = route.request();
    const headers = { 'access-control-allow-origin': 'http://127.0.0.1:4196', 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (new URL(req.url()).pathname === '/api/emails/contact-seller') {
      sent.push(req.postDataJSON());
      return route.fulfill({ status: 503, headers, json: { error: 'Transactional email is not configured' } });
    }
    return route.fulfill({ headers, json: row });
  });
  await page.goto(`/oglas?id=${listingId}`, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-seller-message]').first().click();
  const dialog = page.locator('.ah-contact-dialog');
  await expect(dialog.locator('textarea')).toBeVisible();
  await expect(dialog.locator('a[href^="mailto:"]')).toHaveCount(0);
  await dialog.locator('textarea').fill('Zanima me plovilo.');
  await dialog.locator('[type="submit"]').click();
  await expect(dialog.locator('[role="alert"]')).toContainText('ni bilo mogoče poslati');
  expect(sent[0]).toMatchObject({ listingId, message: 'Zanima me plovilo.', turnstileToken: 'navtika-token' });
  expect(sent[0]).not.toHaveProperty('toEmail');
});
