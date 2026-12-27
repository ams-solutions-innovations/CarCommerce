import { test, expect } from '@playwright/test';
import { listing, mockListings } from './listingFixtures.js';

const car = listing('avto', 1, { category: 'avto', make: 'Toyota', model: 'RAV4', priceEur: 21000, images: { exterior: ['https://photos.example.test/a.png'], interior: ['https://photos.example.test/b.png'] } });
const frames = Array.from({ length: 36 }, (_, i) => `https://spin.example.test/${i}.svg`);
const row = { exterior: { frames }, interior: { url: 'https://spin.example.test/inside.svg', lowest: -74, highest: 74 } };
// The middle of the panorama is green, a quarter to the right of it blue, to the left red.
const inside = `<svg xmlns="http://www.w3.org/2000/svg" width="4096" height="2048"><rect width="4096" height="2048" fill="#fff"/><rect x="512" width="1024" height="2048" fill="#f00"/><rect x="1536" width="1024" height="2048" fill="#0f0"/><rect x="2560" width="1024" height="2048" fill="#00f"/><rect width="4096" height="700" fill="#000"/></svg>`;

async function open(page, { view = row, failing = () => false } = {}) {
    await mockListings(page, { rows: [car] });
    const asked = [];
    await page.route(/\/rest\/v1\/listing_3d/, route => {
        expect(new URL(route.request().url()).searchParams.get('listing_id')).toBe('eq.' + car.id);
        return view === 'missing' ? route.fulfill({ status: 404, json: { code: 'PGRST205', message: 'no table' } }) : route.fulfill({ json: view ? [view] : [] });
    });
    await page.route(/spin\.example\.test/, route => {
        const name = new URL(route.request().url()).pathname.slice(1);
        asked.push(name);
        if (failing(name)) return route.abort();
        const body = name === 'inside.svg' ? inside : `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="hsl(${parseInt(name) * 10} 90% 50%)"/></svg>`;
        return route.fulfill({ contentType: 'image/svg+xml', body, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.goto('/oglas?id=' + car.id);
    await expect(page.locator('#galleryMainImg')).toBeVisible();
    return asked;
}
const button = page => page.getByRole('button', { name: '3D ogled' });
/** Colour in the middle of the drawn view. */
const middle = async page => {
    const png = (await page.locator('.ah-view3d canvas').screenshot()).toString('base64');
    return page.evaluate(async data => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width; canvas.height = image.height;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        return [...context.getImageData(image.width >> 1, image.height >> 1, 1, 1).data].slice(0, 3).map(value => value > 128 ? 1 : 0).join('');
    }, png);
};
const drag = async (page, from, to) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 });
    await page.mouse.move(...to, { steps: 4 });
    await page.waitForTimeout(120);
    await page.mouse.up();
};

for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1440, height: 900 }]]) {
    test(`${name}: the car turns and the interior can be looked around`, async ({ page }) => {
        await page.setViewportSize(viewport);
        const asked = await open(page);
        await expect(button(page)).toBeVisible();
        // Nothing of the 3D view is loaded before it is asked for.
        expect(asked).toEqual([]);
        const [spot, parts] = [await button(page).boundingBox(), await page.locator('.lp-view-toggle').boundingBox()];
        expect(spot.y + spot.height).toBeLessThanOrEqual(parts.y);
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-page.png` });

        await button(page).click();
        const canvas = page.locator('.ah-view3d canvas');
        await expect(canvas).toHaveAttribute('data-frame', '0');
        await expect(page.locator('.ah-view3d progress')).toHaveCount(0);
        expect(new Set(asked).size).toBe(36);
        const { x, y, width, height } = await canvas.boundingBox();
        const center = [x + width / 2, y + height / 2];
        // The whole width turns the car by 36 / 1.6 images.
        await drag(page, [x + width * .1, center[1]], [x + width * .5, center[1]]);
        await expect(canvas).toHaveAttribute('data-frame', '9');
        await expect(canvas).toHaveAttribute('aria-valuenow', '90');
        await page.keyboard.press('Tab');
        await canvas.focus();
        await page.keyboard.press('ArrowLeft');
        await expect(canvas).toHaveAttribute('data-frame', '8');
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-spin.png` });

        await page.getByRole('button', { name: 'Notranjost' }).last().click();
        await expect(canvas).toHaveAttribute('data-heading', '0');
        await expect(page.locator('.ah-view3d progress')).toHaveCount(0);
        expect(await middle(page)).toBe('010');
        const longer = Math.max(width, height);
        await drag(page, [x + width * .9, center[1]], [x + width * .1, center[1]]);
        // The view is 80 degrees along its longer side and follows the finger.
        await expect(canvas).toHaveAttribute('data-heading', String(Math.round(width * .8 / longer * 80)));
        for (let i = 0; i < 40 && Number(await canvas.getAttribute('data-heading')) < 85; i++) await canvas.press('ArrowRight');
        expect(await middle(page)).toBe('001');
        if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-inside.png` });

        await page.keyboard.press('Escape');
        await expect(page.locator('.ah-view3d')).toHaveCount(0);
        await expect(button(page)).toBeFocused();
        await expect(page.locator('body')).not.toHaveClass(/ah-lightbox-open/);
    });
}

test('one part has no switch, missing images leave a larger step', async ({ page }) => {
    await open(page, { view: { exterior: { frames }, interior: null }, failing: name => name === '9.svg' });
    await button(page).click();
    const canvas = page.locator('.ah-view3d canvas');
    await expect(page.locator('.ah-view3d progress')).toHaveCount(0);
    await expect(page.locator('.ah-view3d [data-part]')).toHaveCount(0);
    await canvas.focus();
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowRight');
    await expect(canvas).toHaveAttribute('aria-valuenow', '90');
    await expect(canvas).toHaveAttribute('data-frame', '8');
});

test('a failed view can be tried again', async ({ page }) => {
    let failing = true;
    await open(page, { failing: () => failing });
    await button(page).click();
    await expect(page.getByRole('alert')).toContainText('3D ogleda ni bilo mogoče naložiti.');
    failing = false;
    await page.getByRole('button', { name: 'Poskusi znova' }).click();
    await expect(page.locator('.ah-view3d canvas')).toHaveAttribute('data-frame', '0');
});

for (const [name, view] of [['no 3D view', null], ['no table yet', 'missing'], ['unusable addresses', { exterior: { frames: ['javascript:alert(1)', 'http://a.example/1.webp'] }, interior: null }]]) {
    test(`${name}: the page stays as it is`, async ({ page }) => {
        const answered = page.waitForResponse(/\/rest\/v1\/listing_3d/);
        await open(page, { view });
        await answered;
        await page.waitForTimeout(200);
        await expect(page.locator('.lp-3d-btn')).toHaveCount(0);
        await expect(page.locator('.lp-gallery-ctrls')).toBeVisible();
    });
}
