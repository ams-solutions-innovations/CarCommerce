import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 320, height: 844 }, isMobile: true, hasTouch: true });

test('guests can sign in from the menu and the account tab', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#ahMobileButton')).toBeVisible();
    await expect(page.locator('#ahAccountButton')).toBeHidden();
    await expect(page.locator('[data-bottom-tab="profile"]')).toHaveAttribute('href', '/prijava');
    await page.locator('#ahMobileButton').click();
    await expect(page.locator('.ah-mobile-guest-actions a[href="/prijava"]')).toBeVisible();
});

test('signed-in users see their avatar and an account menu within the viewport', async ({ page }) => {
    await page.addInitScript(() => {
        window.__mockUser = { id: 'test-user', email: 'test@example.com', user_metadata: { display_name: 'Test Uporabnik', avatar_url: '/brand/autohub/dac15b24c64a4c96063768274c2416d1.svg' } };
    });
    await page.goto('/');
    const account = page.locator('#ahAccountButton');
    await expect(account.locator('img')).toBeVisible();
    await expect(page.locator('[data-bottom-tab="profile"]')).toBeVisible();
    await account.click();
    const menu = page.locator('#ahAccountMenu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('a[href="/profil"]')).toBeVisible();
    const bounds = await menu.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
});

test('mobile menu follows a downward drag and dismisses smoothly', async ({ page }) => {
    await page.goto('/');
    await page.locator('#ahMobileButton').click();
    const menu = page.locator('#ahMobileMenu');
    await expect(menu).toBeVisible();
    await expect(menu).toHaveCSS('transform', 'none');
    const handle = menu.locator('.ah-mobile-sheet-handle');
    await handle.evaluate(element => {
        const touch = y => new Touch({ identifier: 1, target: element, clientX: 150, clientY: y });
        element.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(200)] }));
        element.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [touch(320)] }));
    });
    await expect(menu).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 120)');
    await handle.evaluate(element => {
        const touch = new Touch({ identifier: 1, target: element, clientX: 150, clientY: 320 });
        element.dispatchEvent(new TouchEvent('touchend', { bubbles: true, changedTouches: [touch] }));
    });
    await expect(menu).toBeHidden();
    await page.locator('#ahMobileButton').click();
    await expect(menu).toBeVisible();
    await page.locator('#ahMobileClose').click();
    await expect(menu).toBeHidden();
});
