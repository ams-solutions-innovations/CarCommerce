import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 320, height: 844 }, isMobile: true, hasTouch: true });

test('guests have sign-in in the menu without a profile shortcut', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#ahMobileButton')).toBeVisible();
    await expect(page.locator('#ahAccountButton')).toBeHidden();
    await expect(page.locator('[data-bottom-tab="profile"]')).toHaveCount(0);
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
