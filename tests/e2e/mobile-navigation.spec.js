import { test, expect } from '@playwright/test';

test.describe('Header Desktop Navigation & Dropdowns', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/');
        await page.waitForLoadState('networkidle');
    });

    test('groups Dražbe and Najem as flyouts inside the Oglasi dropdown', async ({ page }) => {
        await expect(page.locator('#ahListingsAnchor')).toBeVisible();
        await expect(page.locator('#ahAuctionsAnchor')).toHaveCount(0);
        await expect(page.locator('#ahRentalsAnchor')).toHaveCount(0);
        await expect(page.locator('.ah-burger')).toBeHidden();

        await page.locator('#ahListingsButton').hover();
        const menu = page.locator('#ahListingsMenu');
        await expect(menu).toBeVisible();

        const triggers = menu.locator('.ah-submenu-trigger');
        await triggers.nth(0).hover();
        const auctions = menu.locator('.ah-submenu-anchor').nth(0).locator('.ah-submenu');
        await expect(auctions.locator('a[href="/drazbe"]')).toBeVisible();
        await expect(auctions.locator('a[href="/iskanje-drazbe"]')).toBeVisible();

        await triggers.nth(1).hover();
        const rentals = menu.locator('.ah-submenu-anchor').nth(1).locator('.ah-submenu');
        await expect(rentals.locator('a[href="/najem"]')).toBeVisible();
        await expect(rentals.locator('a[href="/iskanje-najem"]')).toBeVisible();
    });

    test('highlights the Oglasi anchor when visiting /iskanje-drazbe', async ({ page }) => {
        await page.goto('/iskanje-drazbe');
        await page.waitForLoadState('networkidle');
        await expect(page.locator('#ahListingsButton')).toHaveClass(/is-active/);
    });
});

test.describe('Mobile navigation architecture', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
    });

    test('has a single top bar (no modes bar) and a visible bottom nav on home', async ({ page }) => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');

        await expect(page.locator('.ah-mobile-modes-bar')).toHaveCount(0);
        await expect(page.locator('.ah-mobile-mode-pill')).toHaveCount(0);
        await expect(page.locator('#header .ah-nav')).toHaveCount(1);
        await expect(page.locator('.ah-bottom-nav')).toBeVisible();
    });

    test('burger menu lists Oglasi, Dražbe and Najem', async ({ page }) => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');
        await page.locator('#ahMobileButton').click();
        const menu = page.locator('#ahMobileMenu');
        await expect(menu).toBeVisible();
        await expect(menu.locator('a[href="/oglasi"]')).toBeVisible();
        await expect(menu.locator('a[href="/drazbe"]')).toBeVisible();
        await expect(menu.locator('a[href="/najem"]')).toBeVisible();
    });

    test('bottom search tab is contextual on /iskanje-drazbe and /iskanje-najem', async ({ page }) => {
        await page.goto('/iskanje-drazbe');
        await page.waitForLoadState('networkidle');
        await expect(page.locator('[data-bottom-tab="search"]')).toHaveAttribute('href', '/iskanje-drazbe');

        await page.goto('/iskanje-najem');
        await page.waitForLoadState('networkidle');
        await expect(page.locator('[data-bottom-tab="search"]')).toHaveAttribute('href', '/iskanje-najem');
    });

    test('bottom nav is hidden on listing detail routes', async ({ page }) => {
        await page.goto('/oglas?id=demo');
        await page.waitForLoadState('networkidle');
        await expect(page.locator('body')).toHaveClass(/ah-detail-route/);
        await expect(page.locator('.ah-bottom-nav')).toBeHidden();
    });
});
