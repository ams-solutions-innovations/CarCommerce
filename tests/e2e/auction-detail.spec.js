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
        await expect(facts.nth(6)).toContainText('Prejšnji lastniki');

        // Price Chart SVG & Delta pill
        await expect(page.locator('#aucPriceChartSvgWrap svg')).toBeVisible();
        await expect(page.locator('#aucDeltaPill')).toBeVisible();

        // What the seller did not enter is left out instead of shown as empty
        await page.goto('/drazba?id=auction-prebid');
        await expect(facts.locator('.l')).toHaveText(['Prevoženi kilometri', 'Moč motorja', 'Gorivo', 'Letnik', 'Menjalnik']);
    });

    test('the tabs lead to the sections of the same page and keep the chosen bid', async ({ page }) => {
        await page.goto('/drazba?id=auction-car-porsche-gt3');
        await page.locator('#aucQuickSteps button[data-step="500"]').click();
        for (const [name, section] of [['Podatki', '#sec-podatki'], ['Pogoji dražbe', '#sec-pogoji'], ['Pregled', '#aucTitleCard']]) {
            await page.locator('.az-jump').getByRole('link', { name }).click();
            await expect(page.locator(section)).toBeFocused();
            await expect(page.locator(section)).toBeInViewport();
        }
        await expect(page).toHaveURL(/\/drazba\?id=auction-car-porsche-gt3$/);
        await expect(page.locator('#aucBidInputDisplay')).toContainText('188.000');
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
        await expect(page.locator('#aucCommitmentBackdrop')).toBeHidden();
        await expect(page.locator('#aucCurrentPriceText')).toContainText('187.500');
    });

    test('nothing is claimed that the auction does not state, and a phone shows all of it', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/drazba?id=auction-car-porsche-gt3');
        await expect(page.locator('#aucBidHistoryList .az-bh')).toHaveCount(5);
        await expect(page.locator('#aucBidHistoryList')).toContainText('Ponudnik 5');
        await expect(page.locator('#condCashVal')).toHaveText('Ne');
        await expect(page.locator('#sec-pogoji')).toContainText('Prodajalec gotovine ne sprejema.');
        await expect(page.locator('#aucDealerCard')).toContainText('Kraj ni naveden');
        const text = await page.locator('.auction-detail-page').innerText();
        for (const claim of ['Preverjeno vozilo', 'Ugodna ponudba', 'Minimalna cena', 'avtomatsko licitiranje', '08:00', 'Ljubljana', 'Spremlja', 'Ogledov']) {
            expect(text).not.toContain(claim);
        }
        const beyond = await page.evaluate(() => [...document.querySelectorAll('.auction-detail-page :is(.card, h1, button)')]
            .filter(el => el.getBoundingClientRect().right > innerWidth + 1).map(el => el.id || el.className));
        expect(beyond).toEqual([]);
    });

    test('a silent auction and one that has ended say so', async ({ page }) => {
        const show = answer => page.route(/\/api\/auctions\/auction-car-porsche-gt3/, route => route.fulfill({ json: answer }));
        const state = { id: 'auction-car-porsche-gt3', status: 'active', starting_bid: 160000, cash_allowed: true, bids: [], ends_at: new Date(Date.now() + 3600000).toISOString() };
        await show({ ...state, auction_type: 'silent', sealed: true, current_bid: null, bid_count: null });
        await page.goto('/drazba?id=auction-car-porsche-gt3');
        await expect(page.locator('#aucCurrentPriceText')).toHaveText('Skrito');
        await expect(page.locator('#aucBiddingBox')).not.toContainText(/\d ponudb/);
        await expect(page.locator('#condCashVal')).toHaveText('Da');
        await expect(page.locator('#sec-potek')).toBeHidden();

        await show({ ...state, status: 'ended', auction_type: 'live', current_bid: 170000, bid_count: 1, sold: true, final_price: 170000 });
        await page.reload();
        await expect(page.locator('#aucBiddingBox')).toContainText('Dražba je zaključena');
        await expect(page.locator('#aucPriceLabel')).toHaveText('Končna cena');
        await expect(page.locator('#aucCurrentPriceText')).toHaveText('170.000 €');
        await expect(page.locator('#aucSubmitBidBtn')).toBeHidden();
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
