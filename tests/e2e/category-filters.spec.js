import { test, expect } from '@playwright/test';

async function openReady(page, url) {
    await page.goto(url);
    await page.waitForSelector('#advancedSearchForm[data-ready="true"]', { timeout: 15000 });
}

test.describe('Category-aware advanced search filters (every category)', () => {
    test('Trailers (TovornePrikolice) hide engine, cruise control, airbags, doors, odometer, NonSmoker and show length, GVW, payload, axles, brakes & trailer equipment', async ({ page }) => {
        await openReady(page, '/iskanje?cat=gospodarska');
        await page.locator('.commercial-vrsta-card[data-key="TovornePrikolice"]').click();

        await expect(page.locator('#acc-engine')).toBeHidden();
        await expect(page.locator('#acc-interior')).toBeHidden();
        await expect(page.locator('#acc-exterior')).toBeHidden();
        await expect(page.locator('#odometerKmBlock')).toBeHidden();
        await expect(page.locator('#odometerHoursBlock')).toBeHidden();
        await expect(page.locator('#acc-warranty [data-warranty-field="nonSmoker"]')).toBeHidden();

        await expect(page.locator('#acc-dimensions')).toBeVisible();
        await page.locator('#acc-dimensions .adv-acc-trigger').click();
        await expect(page.locator('#dynamicDimensionsContainer input[name="gvwTo"]')).toBeVisible();
        await expect(page.locator('#dynamicDimensionsContainer input[name="payloadFrom"]')).toBeVisible();
        await expect(page.locator('#dynamicDimensionsContainer input[name="lengthFrom"]')).toBeVisible();
        await expect(page.locator('#dynamicDimensionsContainer input[name="widthFrom"]')).toBeVisible();
        await expect(page.locator('#dynamicDimensionsContainer input[name="axles"]').first()).toBeVisible();
        await expect(page.locator('#dynamicDimensionsContainer input[name="brakeType"]').first()).toBeVisible();

        // Equipment chips must be trailer-specific, never truck cruise control or car Taxi
        await expect(page.locator('#car-equipment-chips input[value="TrailerLoadingRamps"]')).toHaveCount(1);
        await expect(page.locator('#car-equipment-chips input[value="CruiseControlC"]')).toHaveCount(0);
        await expect(page.locator('#car-equipment-chips input[value="Taxi"]')).toHaveCount(0);
    });

    test('Forklifts (Vilicarji) use operating hours and show lift height/capacity & mast type, hiding car interior', async ({ page }) => {
        await openReady(page, '/iskanje?cat=gospodarska');
        await page.locator('.commercial-vrsta-card[data-key="Vilicarji"]').click();

        await expect(page.locator('#odometerKmBlock')).toBeHidden();
        await expect(page.locator('#odometerHoursBlock')).toBeVisible();
        await expect(page.locator('#acc-interior')).toBeHidden();
        await expect(page.locator('#acc-exterior')).toBeHidden();
        await expect(page.locator('#acc-dimensions')).toBeVisible();

        await page.locator('#acc-dimensions .adv-acc-trigger').click();
        await expect(page.locator('#dynamicDimensionsContainer input[name="liftCapacityFrom"]')).toBeVisible();
        await expect(page.locator('#dynamicDimensionsContainer input[name="liftHeightFrom"]')).toBeVisible();
        await expect(page.locator('#dynamicDimensionsContainer input[name="mastType"]').first()).toBeVisible();
        await expect(page.locator('#car-equipment-chips input[value="SideShift"]')).toHaveCount(1);
    });

    test('Buses (Avtobus) allow up to 90 seats and show standing capacity, hiding car airbags/doors', async ({ page }) => {
        await openReady(page, '/iskanje?cat=gospodarska');
        await page.locator('.commercial-vrsta-card[data-key="Avtobus"]').click();

        await expect(page.locator('#odometerKmBlock')).toBeVisible();
        await expect(page.locator('#acc-exterior')).toBeHidden();
        await expect(page.locator('#acc-interior')).toBeVisible();
        await expect(page.locator('#seatsToInput')).toHaveAttribute('max', '90');
        await expect(page.locator('#airbagsField')).toBeHidden();
        await expect(page.locator('#upholsteryField')).toBeHidden();
        await expect(page.locator('#dynamicDimensionsContainer input[name="standingFrom"]')).toHaveCount(1);
        await expect(page.locator('#car-equipment-chips input[value="BusToilet"]')).toHaveCount(1);
    });

    test('Agricultural implement (Kmetijska -> Plug) hides engine & odometer and shows working width & furrows', async ({ page }) => {
        await openReady(page, '/iskanje?cat=gospodarska');
        await page.locator('.commercial-vrsta-card[data-key="Kmetijska"]').click();
        await expect(page.locator('#odometerHoursBlock')).toBeVisible();
        await expect(page.locator('#acc-engine')).toBeVisible();

        await page.locator('.commercial-cat-card[data-value="Plug"]').click();
        await expect(page.locator('#acc-engine')).toBeHidden();
        await expect(page.locator('#odometerHoursBlock')).toBeHidden();
        await expect(page.locator('#dynamicDimensionsContainer input[name="workingWidthFrom"]')).toHaveCount(1);
        await expect(page.locator('#dynamicDimensionsContainer input[name="furrows"]')).toHaveCount(4);
    });

    test('Leisure Caravan (PocitniiskaPrikolica) hides engine, odometer & interior and shows GVW, length, axles, berths', async ({ page }) => {
        await openReady(page, '/iskanje?cat=prosti-cas');
        await page.locator('#grid-leisure .body-type-card[data-value="PocitniiskaPrikolica"]').click();

        await expect(page.locator('#acc-engine')).toBeHidden();
        await expect(page.locator('#acc-interior')).toBeHidden();
        await expect(page.locator('#acc-exterior')).toBeHidden();
        await expect(page.locator('#odometerKmBlock')).toBeHidden();
        await expect(page.locator('#acc-dimensions')).toBeVisible();
        await expect(page.locator('#dynamicDimensionsContainer input[name="gvwTo"]')).toHaveCount(1);
        await expect(page.locator('#dynamicDimensionsContainer input[name="berthsFrom"]')).toHaveCount(1);
        await expect(page.locator('#car-equipment-chips input[value="MoverL"]')).toHaveCount(1);
        await expect(page.locator('#car-equipment-chips input[value="ReversingCameraL"]')).toHaveCount(0);
    });

    test('Moto EV (EVozila) hides exhaust & 6-axis IMU and shows light EV watts/Wh specs', async ({ page }) => {
        await openReady(page, '/iskanje?cat=moto');
        await page.locator('#motoMainGrid .body-type-card[data-value="EVozila"]').click();

        await expect(page.locator('#acc-dimensions')).toBeVisible();
        await expect(page.locator('#dynamicDimensionsContainer input[name="powerWFrom"]')).toHaveCount(1);
        await expect(page.locator('#dynamicDimensionsContainer input[name="batteryWhFrom"]')).toHaveCount(1);
        await expect(page.locator('#exhaust-group')).toBeHidden();
        await expect(page.locator('#electronics-group')).toBeHidden();
        await expect(page.locator('#moto-equipment-chips input[value="RemovableBattery"]')).toHaveCount(1);
    });
});

test.describe('MojaNavtika category-aware search filters (port 4174)', () => {
    test('Jet-ski hides hull/cabins/berths/engine-make and shows jet-ski seats, supercharged & jet-ski equipment', async ({ page }) => {
        await page.goto('http://localhost:4174/iskanje?cat=jet-ski');
        await page.waitForSelector('#advancedSearchForm[data-v="1-navtika"]', { timeout: 15000 });

        await expect(page.locator('#navHullAccordion')).toBeHidden();
        await expect(page.locator('#navLengthGroup')).toBeHidden();
        await expect(page.locator('#navEngineMakeGroup')).toBeHidden();
        await expect(page.locator('#navEngineMountGroup')).toBeHidden();
        await expect(page.locator('#navEngineAccordion')).toBeVisible();
        await expect(page.locator('#navJetSkiGroup input[name="jetSkiSeats"]')).toHaveCount(3);
        await expect(page.locator('#boat-equipment-chips input[value="ibr_brake"]')).toHaveCount(1);
        await expect(page.locator('#boat-equipment-chips input[value="dishwasher"]')).toHaveCount(0);
    });

    test('Outboard engines (izvenkrmni-motorji) keep engineHoursTo visible and show XXL shaft, start, control & trim', async ({ page }) => {
        await page.goto('http://localhost:4174/iskanje?cat=izvenkrmni-motorji');
        await page.waitForSelector('#advancedSearchForm[data-v="1-navtika"]', { timeout: 15000 });

        await expect(page.locator('#navHullAccordion')).toBeHidden();
        await expect(page.locator('#navEquipmentAccordion')).toBeHidden();
        await expect(page.locator('#navEngineAccordion')).toBeVisible();
        await page.locator('#navEngineAccordion .adv-acc-trigger').click();
        await expect(page.locator('#navEngineHoursGroup')).toBeVisible();
        await expect(page.locator('#navOutboardGroup input[name="shaft"][value="XXL"]')).toHaveCount(1);
        await expect(page.locator('#navOutboardGroup input[name="startType"]')).toHaveCount(2);
    });

    test('Equipment (oprema) hides Motor in pogon and reveals boat-trailer specs when PrikoliceZaPlovila is selected', async ({ page }) => {
        await page.goto('http://localhost:4174/iskanje?cat=oprema');
        await page.waitForSelector('#advancedSearchForm[data-v="1-navtika"]', { timeout: 15000 });

        await expect(page.locator('#navEngineAccordion')).toBeHidden();
        await expect(page.locator('#navHullAccordion')).toBeHidden();
        await expect(page.locator('#navTrailerGroup')).toBeHidden();

        const trailerCard = page.locator('#boatTypeGrid .body-type-card[data-value="PrikoliceZaPlovila"]');
        if (await trailerCard.count()) {
            await trailerCard.click();
            await expect(page.locator('#navTrailerGroup')).toBeVisible();
            await expect(page.locator('#navTrailerGroup input[name="trailerGvwTo"]')).toBeVisible();
        }
    });
});
