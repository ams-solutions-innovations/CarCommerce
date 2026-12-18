// Exercise the emitted files without the dev server's asset paths or SPA fallback.
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const target = process.argv[2];
assert.ok(['pages', 'portals'].includes(target), 'Choose pages or portals');
const pages = target === 'pages';
const project = process.env.GITHUB_REPOSITORY?.split('/').pop() || 'CarCommerce';
const mount = pages ? `/${project}/` : '/';
const origin = 'https://bundle.test';

async function check(browser, platform) {
  const root = resolve(pages ? 'dist' : 'dist-' + platform);
  const base = mount + (pages && platform === 'navtika' ? 'navtika/' : '');
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  });
  const page = await context.newPage();
  const failures = [];
  page.on('pageerror', e => failures.push(e.message));
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (/\/(chart\.umd|xlsx\.full)\.min\.js$/.test(url.pathname)) {
      failures.push('Admin library on public page ' + url.pathname);
    }
    // No calls to live services, even when testing a production build.
    if (url.origin !== origin) return route.abort();
    const path = decodeURIComponent(url.pathname);
    if (path.startsWith(mount)) {
      const file = resolve(root, path.slice(mount.length) + (path.endsWith('/') ? 'index.html' : ''));
      if (file.startsWith(root + sep) && existsSync(file) && statSync(file).isFile()) {
        return route.fulfill({ path: file });
      }
      if (request.isNavigationRequest()) {
        // Pages redirects deep links through its 404 script. Workers returns index directly.
        return route.fulfill(pages
          ? { status: 404, path: resolve(root, '404.html') }
          : { path: resolve(root, 'index.html') });
      }
    }
    if (['document', 'stylesheet', 'script', 'font'].includes(request.resourceType()) || path.endsWith('.html')) {
      failures.push('Missing ' + path);
    }
    return route.fulfill({ status: 404, body: '' });
  });
  try {
    for (const [path, selector] of [
      ['oglasi?brand=Test&model=A%20B', '#carListingsContainer'],
      ['novi-oglas', '[data-mode="classic"],[data-seller-mode="classic"]'],
    ]) {
      const url = origin + base + path;
      await page.goto(url, { waitUntil: 'commit' });
      await page.locator(`body.platform-${platform}`).locator(selector)
        .first().waitFor({ state: 'attached', timeout: 15000 });
      assert.equal(page.url(), url, 'Deep link with query must survive a fresh navigation');
      assert.equal(await page.evaluate(() => document.baseURI), origin + base);
      if (platform === 'navtika') {
        await page.waitForFunction(href => Array.from(document.styleSheets)
          .some(s => s.href === href && s.cssRules.length > 0), origin + base + 'css/styles.navtika.css');
      }
      assert.deepEqual(failures, []);
      console.log('OK', target, platform, base + path);
    }
  } catch (error) {
    console.error(target, platform, page.url(), failures);
    throw error;
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch();
try {
  for (const platform of ['avto', 'navtika']) await check(browser, platform);
} finally {
  await browser.close();
}
