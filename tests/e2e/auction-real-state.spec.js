import { test, expect } from '@playwright/test';

const id = '33333333-2222-4333-a444-555555555555';

test('auction uses the server state and does not offer unverified bidding', async ({ page }) => {
    let bidsPosted = 0;
    await page.route(/supabase\.co/, route => route.fulfill({
        json: new URL(route.request().url()).pathname === '/rest/v1/listings'
            ? [{ id, title: 'Testno vozilo', brand: 'Toyota', model: 'Corolla', price: 10000, data: {} }] : [],
    }));
    await page.route('**/api/auctions/**', route => {
        if (route.request().method() === 'POST') bidsPosted++;
        return route.fulfill({
            json: { id, status: 'active', auction_type: 'live', starting_bid: 10000, current_bid: 12000, ends_at: '2099-01-01T00:00:00Z' },
        });
    });

    await page.goto(`/drazba?id=${id}&state=1`);
    await expect(page.locator('#aucCurrentPriceText')).toContainText('12.000');
    await expect(page.locator('#aucBidsCountStat')).toHaveText('0');
    await expect(page.locator('#aucBidHistoryList')).toContainText('Ni prikazanih ponudb');
    await expect(page.locator('#aucFactsContainer')).not.toContainText('375 kW');
    await expect(page.locator('#aucMainImg')).toBeHidden();
    await expect(page.locator('#aucStatWatchers')).toHaveText('—');
    await expect(page.locator('#aucSubmitBidBtn')).toBeDisabled();
    await expect(page.locator('#aucSubmitBidBtn')).toContainText('Oddaja ponudb trenutno ni na voljo');
    await expect(page.locator('#aucStateBannerContainer')).toBeHidden();
    expect(bidsPosted).toBe(0);
});

test('unavailable auction state is not replaced with sample values', async ({ page }) => {
    await page.route(/supabase\.co/, route => route.fulfill({
        json: new URL(route.request().url()).pathname === '/rest/v1/listings'
            ? [{ id, title: 'Testno vozilo', price: 10000, data: {} }] : [],
    }));
    await page.route('**/api/auctions/**', route => route.fulfill({ status: 503, json: { error: 'Unavailable' } }));
    await page.goto(`/drazba?id=${id}`);
    await expect(page.getByRole('alert')).toContainText('Dražbe ni mogoče prikazati');
    await expect(page.locator('#aucSubmitBidBtn')).toHaveCount(0);
});
