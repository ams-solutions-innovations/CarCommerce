import { test, expect } from '@playwright/test';

for (const [platform, root] of [['avto','http://localhost:4173'],['navtika','http://localhost:4174']]) {
    test('pilot ' + platform + ' offers only standard listings and protects saved auction drafts', async ({page}) => {
        await page.route(/supabase\.co/, route => route.fulfill({ json: [] }));
        page.on('dialog', dialog => dialog.accept());
        const style = platform === 'navtika' && page.waitForResponse(response => new URL(response.url()).pathname === '/css/styles.navtika.css');
        await page.goto(root + '/novi-oglas');
        if (style) expect((await style).headers()['content-type']).toContain('text/css');
        await expect(page.locator('[data-seller-mode="classic"],[data-mode="classic"]').first()).toBeVisible();
        await expect(page.locator('[data-seller-mode="auction"],[data-mode="auction"]')).toHaveCount(0);
        await page.evaluate(platform => sessionStorage.setItem(platform + '_seller_draft_guest',
            JSON.stringify({entryType:'auction', _stepId:'review', promotionTier:'sponsored'})), platform);
        await page.reload();
        await expect(page.locator('#pilotStandard')).toBeVisible();
        await expect(page.locator('#btnRevNext')).toHaveCount(0);
        await page.locator('#pilotStandard').click();
        await expect(page.locator('[data-seller-mode="classic"],[data-mode="classic"]').first()).toBeVisible();
        const restored = await page.evaluate(platform => JSON.parse(sessionStorage.getItem(platform + '_seller_draft_guest')),platform);
        expect(restored).toMatchObject({entryType:'classic', promotionTier:'free'});
    });
}

test('pilot sample profile cannot contact a fictitious provider', async ({page}) => {
    await page.goto('/poslovni-profil?id=biz-1');
    await expect(page.locator('#bizProfileError')).toBeVisible();
    const content = page.locator('#bizProfilePage');
    await expect(content.locator('a[href^="tel:"],a[href^="mailto:"],a[href*="booking"]')).toHaveCount(0);
});
