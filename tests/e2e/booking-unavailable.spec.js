import { test, expect } from '@playwright/test';

test('a sample business explains that online booking is unavailable', async ({ page }) => {
    await page.goto('/booking?businessId=biz-1');
    await expect(page.getByRole('alert')).toContainText('Spletno naročanje trenutno ni na voljo');
    await expect(page.getByRole('link', { name: 'Nazaj na profil podjetja' }))
        .toHaveAttribute('href', '/poslovni-profil?id=biz-1');
    await expect(page.locator('#confirmBookingBtn')).toHaveCount(0);
});
