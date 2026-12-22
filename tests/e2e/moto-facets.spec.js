import { test, expect } from '@playwright/test';
test('motorcycle facets follow selected brand', async ({page}) => {
 await page.goto('/iskanje?cat=moto');
 await page.locator('#make option[value="Ducati"]').first().waitFor({state:'attached'});
 await page.locator('#make').selectOption('Ducati', {force:true});
 await expect(page.locator('#motoCylChips [data-cyl="3"]')).toHaveAttribute('hidden', '');
 await expect(page.locator('#motoCylChips [data-cyl="2"]')).not.toHaveAttribute('hidden', '');
 await page.locator('#addVehicleBtn').click();
 await expect(page.locator('#motoCylChips [data-cyl="3"]')).toHaveAttribute('hidden', '');
});

test('catalogue configurations follow different brands and models', async ({page}) => {
 await page.goto('/iskanje?cat=moto');
 await page.locator('#make option[value="Triumph"]').first().waitFor({state:'attached'});
 await page.locator('#make').selectOption('Triumph', {force:true});
 await expect(page.locator('#motoCylChips [data-cyl="3"]')).not.toHaveAttribute('hidden', '');
 await expect(page.locator('#motoCylChips [data-cyl="4"]')).toHaveAttribute('hidden', '');
 await page.locator('#make').selectOption('Morbidelli', {force:true});
 await expect(page.locator('#motoCylChips [data-cyl="8"]')).not.toHaveAttribute('hidden', '');
 await expect(page.locator('#motoCylChips [data-cyl="3"]')).toHaveAttribute('hidden', '');
});

test('motorcycle advanced filters show relevant equipment and apply it', async ({page}) => {
 const listings = ['with-grips', 'without-grips'].map((id, i) => ({id, brand:'Honda', model:'CB500F', title:id, price:5000, platform:'avto', status:'active', item_type:'vehicle', created_at:'2026-10-13T08:00:00Z', data:{category:'moto', location:{country:'SI'}, features:i === 0 ? ['HeatedGrips'] : []}}));
 await page.route(/supabase\.co/, route => route.fulfill({contentType:'application/json',body:JSON.stringify(new URL(route.request().url()).pathname === '/rest/v1/listings' ? listings : [])}));
 await page.goto('/iskanje?cat=moto');
 await page.locator('#advancedSearchForm[data-ready="true"]').waitFor();
 await expect(page.locator('#acc-exterior')).toBeHidden();
 await expect(page.locator('#acc-interior')).toBeHidden();
 await expect(page.locator('#moto-equipment [value="MotoTowBar"]')).toHaveCount(0);
 await expect(page.locator('#moto-equipment [value="Taxi"]')).toHaveCount(0);
 await page.locator('#acc-equipment .adv-acc-trigger').click();
 await page.locator('#moto-equipment [value="HeatedGrips"]').check();
 await expect(page.locator('#searchBtnText')).toHaveText('Prikaži rezultate · 1');
 await page.locator('#searchBtn').click();
 await expect(page).toHaveURL(/features=HeatedGrips/);
 await expect(page.locator('.listing-card')).toHaveCount(1);
 await expect(page.locator('.listing-card')).toHaveAttribute('data-car-id','with-grips');
});

test('car exterior filters remain available after changing category', async ({page}) => {
 await page.goto('/iskanje?cat=moto');
 await page.locator('#advancedSearchForm[data-ready="true"]').waitFor();
 await expect(page.locator('#acc-exterior')).toBeHidden();
 await page.locator('[data-tab="avto"]').click();
 await expect(page.locator('#acc-exterior')).toBeVisible();
 await expect(page.locator('#acc-exterior [name="trailerCoupling"]').first()).toBeEnabled();
});
