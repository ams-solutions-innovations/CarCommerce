import { test, expect } from '@playwright/test';
import { mockAuctions } from './auctionFixtures.js';

test.describe('Auction Detail Page (/drazba) — read-only bidding', () => {
    test.beforeEach(async ({ page }) => {
        await mockAuctions(page);
    });

    test('renders breadcrumbs, title card, vehicle specs grid, and price chart', async ({ page }) => {
        await page.goto('/drazba?id=auction-car-porsche-gt3');
        await page.waitForSelector('.auction-detail-page');

        // Breadcrumbs & Back button
        const breadcrumbs = page.locator('nav[aria-label="Pot"]');
        await expect(breadcrumbs).toBeVisible();
        await expect(page.locator('#aucBreadcrumbMake')).toContainText('Porsche');
        await expect(page.locator('#aucBackToBoardBtn')).toBeVisible();

        // Title and Subtitle
        await expect(page.locator('#aucHeaderTitle')).toContainText('Porsche 911');

        // Gallery & Active Photo
        await expect(page.locator('#aucMainImg')).toBeVisible();
        await expect(page.locator('#aucThumbnailsGrid .az-th')).toHaveCount(4);

        // 9 Facts Grid
        const facts = page.locator('#aucFactsContainer .fact');
        await expect(facts).toHaveCount(9);
        await expect(facts.first()).toContainText('Prevoženi kilometri');

        // Price Chart SVG & Delta pill
        await expect(page.locator('#aucPriceChartSvgWrap svg')).toBeVisible();
        await expect(page.locator('#aucDeltaPill')).toBeVisible();
    });

    test('4-tile countdown timer ticks and right bidding block displays quick steps', async ({ page }) => {
        await page.goto('/drazba?id=auction-car-porsche-gt3');
        await page.waitForSelector('.auction-detail-page');

        // 4 countdown tiles
        await expect(page.locator('#tileDays')).toBeVisible();
        await expect(page.locator('#tileHours')).toBeVisible();
        await expect(page.locator('#tileMins')).toBeVisible();
        await expect(page.locator('#tileSecs')).toBeVisible();

        // Quick steps (+50 €, +100 €, +500 €, +1000 €)
        const quickSteps = page.locator('#aucQuickSteps button');
        await expect(quickSteps).toHaveCount(4);

        // Click +500 € quick step and check input and premium recalculation
        const plus500 = page.locator('#aucQuickSteps button[data-step="500"]');
        await expect(page.locator('#aucSubmitBidBtn')).toHaveText('Oddaja ponudb trenutno ni na voljo');
        await plus500.click();

        await expect(page.locator('#aucBidInputDisplay')).toContainText('188.000');

        // 3% Buyer Premium recalculation
        const feePremium = await page.locator('#aucFeePremium').textContent();
        expect(feePremium).toContain('€');
    });

    test('changing a proposed amount cannot open a binding commitment', async ({ page }) => {
        await page.goto('/drazba?id=auction-car-porsche-gt3');
        await page.locator('#aucQuickSteps button[data-step="500"]').click();
        await expect(page.locator('#aucSubmitBidBtn')).toBeDisabled();
        await expect(page.locator('#aucProxySwitch')).toBeDisabled();
        await expect(page.locator('#aucCommitmentBackdrop')).toBeHidden();
        await expect(page.locator('#aucCurrentPriceText')).toContainText('187.500');
    });

    test('URL state cannot simulate a leading or outbid notification', async ({ page }) => {
        for (const state of [1, 2]) {
            await page.goto('/drazba?id=auction-car-porsche-gt3&state=' + state);
            await expect(page.locator('#aucCurrentPriceText')).toContainText('187.500');
            await expect(page.locator('#aucStateBannerContainer')).toBeHidden();
            await expect(page.locator('#aucSubmitBidBtn')).toBeDisabled();
        }
    });
});
