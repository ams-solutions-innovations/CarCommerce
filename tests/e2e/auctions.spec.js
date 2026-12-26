import { test, expect } from '@playwright/test';

// The API is mocked; these tests cover what the portal shows and sends.
test.setTimeout(60_000);

const ME = '11111111-2222-4333-a444-555555555555';
const ID = '33333333-2222-4333-a444-555555555555';
const PHOTO = 'https://assets.example.test/car.jpg';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkYQAAAAASUVORK5CYII=', 'base64');
const HOUR = 3_600_000;
const shots = process.env.AUCTION_SHOTS;
const shot = (page, name) => shots ? page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) : null;
const inHours = hours => new Date(Date.now() + hours * HOUR).toISOString();
const navtika = baseURL => { const url = new URL(baseURL); url.port = Number(url.port) + 1; return url.origin; };

const listing = (over = {}) => ({
    id: ID, owner_id: 'seller', platform: 'avto', status: 'active', item_type: 'vehicle', title: 'Toyota RAV4 2.5 Hybrid', brand: 'Toyota', model: 'RAV4',
    year: 2021, price: 20000, description: 'Redno vzdrževano vozilo, garažirano.\nServisna knjiga.', images: [PHOTO], created_at: '2026-12-20T08:00:00Z',
    data: { category: 'avto', entryType: 'auction', mileageKm: 64000, powerKw: 131, fuel: 'Hibrid', transmission: 'Avtomatski', contact: { name: 'Prodajalec Janez' },
        location: { country: 'SI', region: 'Osrednjeslovenska' }, images: { exterior: [PHOTO], interior: [] } },
    ...over,
});
const bids = (...amounts) => amounts.map((amount, index) => ({ amount, created_at: inHours(-index - 1), label: `Ponudnik ${amounts.length - index}`, is_mine: false }));
const view = (over = {}) => ({
    id: ID, listing_id: ID, seller_id: 'seller', platform: 'avto', auction_type: 'live', current_phase: null, starting_bid: 20000, status: 'active',
    starts_at: inHours(-48), ends_at: inHours(50), prebid_ends_at: null, ended_at: null, binding_contract: true, cash_allowed: false, signature_required: true,
    buyer_premium_percent: 3, duration_days: 7, anti_snip_extensions: 0, sold: null, is_test: false, created_at: inHours(-48), updated_at: inHours(-1), sealed: false,
    current_bid: 21000, has_bids: true, minimum_bid: 21050, bid_count: 3, final_price: null, bids: bids(21000, 20500, 20000), listing: listing(), ...over,
});
const viewer = (over = {}) => ({
    is_seller: false, is_winner: false, is_leading: false, own_bid: null, accepted_at: null, notify_outbid: true, notify_ending: false, threshold: null,
    payment: null, contact: null, ...over,
});

/** state.auction is the mocked database; handlers may change it. */
async function mock(page, state, { signed = true, enabled = true, admin = false } = {}) {
    const user = { id: ME, email: 'kupec@example.test', aud: 'authenticated', role: 'authenticated', email_confirmed_at: '2026-10-13T00:00:00Z', user_metadata: { display_name: 'Kupec' } };
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const session = { access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: ME, aud: 'authenticated', role: 'authenticated', exp, aal: admin ? 'aal2' : 'aal1' })}.fixture`,
        refresh_token: 'fixture', expires_at: exp, expires_in: 3600, token_type: 'bearer', user };
    const calls = [];
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(([signed, session]) => {
        for (const portal of ['avto', 'navtika']) {
            localStorage.setItem(`${portal}_cookie_consent`, JSON.stringify({ version: '2026-11', necessary: true }));
        }
        if (signed) localStorage.setItem('sb-placeholder-auth-token', JSON.stringify(session));
    }, [signed, session]);
    await page.route(/supabase\.co/, route => {
        const path = new URL(route.request().url()).pathname;
        const rpc = path.split('/rest/v1/rpc/')[1];
        if (state.rpc?.[rpc]) {
            const body = route.request().postDataJSON();
            calls.push({ key: `RPC ${rpc}`, body });
            return route.fulfill({ json: state.rpc[rpc](body) ?? null });
        }
        return route.fulfill({ json: path === '/auth/v1/user' ? user : path === '/rest/v1/profiles' ? { id: ME, email: user.email, is_admin: admin, prefs: { sellerType: 'private' } } : [] });
    });
    await page.route(/assets\.example\.test/, route => route.request().url() === PHOTO
        ? route.fulfill({ path: 'public/brand/autohub/33fcc153d1461b1858fc0ed2282bfe1d.jpg' }) : route.fulfill({ contentType: 'image/png', body: PNG }));
    await page.route(/\/api\/uploads/, route => route.fulfill({ json: { uploadUrl: 'https://assets.example.test/upload', publicUrl: 'https://assets.example.test/photo.png' } }));
    await page.route(/\/api\/auctions/, async route => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname.replace(/^.*\/api\/auctions/, '');
        const body = request.postData() ? request.postDataJSON() : null;
        const key = `${request.method()} ${path.replace(ID, ':id')}`;
        if (key !== 'GET /config') calls.push({ key, body, token: request.headers().authorization });
        const answer = json => route.fulfill({ json: { server_time: new Date().toISOString(), ...json } });
        if (key === 'GET /config') return route.fulfill({ json: { enabled, payments: enabled ? state.payments ?? 'test' : 'unavailable' } });
        if (state.on?.[key]) {
            const result = await state.on[key](body, url);
            return typeof result?.status === 'number' ? route.fulfill(result) : answer(result);
        }
        if (key === 'GET /:id') return state.auction ? answer(state.auction) : route.fulfill({ status: 404, json: { error: 'Not found' } });
        if (key === 'GET ') return answer({ items: state.items ?? [], total: state.items?.length ?? 0 });
        if (key === 'GET /alerts') return answer({ active: false });
        return route.fulfill({ status: 500, json: { error: `Unexpected ${key}` } });
    });
    return { calls, errors, sent: key => calls.filter(call => call.key === key) };
}

const refused = (status, error) => ({ status, contentType: 'application/json', body: JSON.stringify({ error }) });

async function sign(page) {
    const box = await page.locator('dialog .ac-sign-canvas').boundingBox();
    await page.mouse.move(box.x + 30, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + 160, box.y + 90, { steps: 6 });
    await page.mouse.up();
}

test('switched off: both portals behave as before', async ({ page, baseURL }) => {
    const api = await mock(page, { auction: view() }, { enabled: false });
    await page.goto('/novi-oglas?vrsta=drazba');
    await expect(page.locator('[data-seller-mode="classic"]')).toBeVisible();
    await expect(page.locator('[data-seller-mode="auction"]')).toHaveCount(0);
    await page.goto('/dashboard');
    await expect(page.locator('[data-seller-tab="listings"]').first()).toBeVisible();
    await expect(page.locator('[data-seller-tab="auctions"]')).toHaveCount(0);
    await page.goto('/drazbe');
    await expect(page.getByRole('note')).toHaveText('Ogled dražb je informativen. Oddaja ponudb in obvestila trenutno niso na voljo.');
    await page.goto(`${navtika(baseURL)}/drazbe`);
    await expect(page.locator('#pilotAuctionsNotice')).toBeVisible();
    // An auction from before the switch stays readable. The platform never holds the price.
    await page.route(/\/rest\/v1\/listings/, route => route.fulfill({ json: [listing()] }));
    await page.goto(`/drazba?id=${ID}`);
    await expect(page.locator('.auction-detail-page h1')).toHaveText('Toyota RAV4');
    await expect(page.getByText('platforma je ne prejme in ne hrani')).toBeVisible();
    expect(await page.locator('.auction-detail-page').evaluate(el => el.textContent)).not.toMatch(/zadrži|48 ur/);
    expect(api.sent('GET ')).toHaveLength(0);
    expect(api.errors).toEqual([]);
});

test('a guest sees the auction and is sent to sign in', async ({ page }) => {
    const api = await mock(page, { auction: view(), payments: 'stripe' }, { signed: false });
    await page.goto(`/drazba?id=${ID}`);
    await expect(page.locator('#aucCurrentPriceText')).toHaveText(/21\.000/);
    await expect(page.locator('#aucBidsCountStat')).toHaveText('3 ponudbe');
    await expect(page.locator('#aucBidHistoryList')).toContainText('Ponudnik 3');
    await expect(page.locator('[data-sign-in]')).toHaveAttribute('href', /^\/prijava\?next=/);
    await expect(page.locator('#aucBidForm')).toHaveCount(0);
    await expect(page.locator('[data-auction-test]')).toHaveCount(0);
    // Nothing is claimed that no data supports, and the platform holds no money.
    const text = await page.locator('.auction-detail-page').innerText();
    for (const claim of ['Preverjeno vozilo', 'Ugodna ponudba', 'zaščit', '48 ur', 'Minimalna cena dosežena']) {
        if (claim === 'zaščit') expect(text).not.toContain('zadrži v zaščiti'); else expect(text).not.toContain(claim);
    }
    expect(api.errors).toEqual([]);
});

for (const width of [1440, 390]) {
    test(`a bid needs the contract, a signature and a confirmation (${width}px)`, async ({ page }) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
        const state = { auction: view({ viewer: viewer() }), payments: 'stripe' };
        state.on = { 'POST /:id/bids': body => {
            state.auction = view({ current_bid: body.amount, minimum_bid: body.amount + 50, bid_count: 4,
                bids: [{ amount: body.amount, created_at: inHours(0), label: 'Ponudnik 4', is_mine: true }, ...state.auction.bids],
                viewer: viewer({ is_leading: true, own_bid: body.amount, accepted_at: inHours(0) }) });
            return state.auction;
        } };
        const api = await mock(page, state);
        await page.goto(`/drazba?id=${ID}`);
        await expect(page.locator('#aucBidInput')).toHaveValue('21.050');
        await shot(page, `open-${width}`);
        const box = await page.locator('#aucBiddingBox').boundingBox();
        const facts = await page.locator('#sec-podatki').boundingBox();
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(facts.x + facts.width).toBeLessThanOrEqual(width);
        if (width === 390) expect(box.y).toBeLessThan(facts.y);

        await page.locator('#aucBidInput').fill('21.049');
        await page.locator('#aucSubmitBidBtn').click();
        await expect(page.locator('#aucMessage')).toContainText('vsaj 21.050');
        await page.locator('[data-step="500"]').click();
        await expect(page.locator('#aucFeePremium')).toHaveText(/646,50/);
        await page.locator('#aucSubmitBidBtn').click();

        const confirm = page.locator('#confirmCommitmentBtn');
        await expect(page.locator('#modalCommitmentAmount')).toHaveText(/21\.550/);
        await page.locator('dialog summary').click();
        await expect(page.locator('dialog .az-contract')).toContainText('PRAVNO ZAVEZUJOČA');
        await expect(page.locator('dialog .az-contract')).not.toContainText('GOTOVINA');
        await page.locator('dialog summary').click();
        await page.locator('#commitmentAgreementCheck').check();
        await expect(confirm).toBeDisabled();
        await sign(page);
        await expect(confirm).toBeEnabled();
        if (shots) await page.screenshot({ path: `${shots}/confirm-${width}.png` });
        await confirm.click();

        await expect(page.locator('[data-auction-state]')).toContainText('Vodite dražbo');
        await expect(page.locator('#aucMessage')).toHaveText('Ponudba je oddana.');
        await expect(page.locator('#aucBidHistoryList .az-bh').first()).toContainText('Vi');
        const [bid] = api.sent('POST /:id/bids');
        expect(bid.body.amount).toBe(21550);
        expect(bid.body.accepted).toBe(true);
        expect(bid.body.signature.type).toBe('drawn');
        expect(bid.body.signature.image).toMatch(/^data:image\/png;base64,/);
        expect(bid.body.signature.image.length).toBeLessThan(200_000);
        expect(bid.token).toMatch(/^Bearer /);

        // The signature is given once; each further bid is still confirmed.
        await page.locator('#aucSubmitBidBtn').click();
        await expect(page.locator('dialog .ac-contract')).toHaveCount(0);
        await expect(confirm).toBeDisabled();
        await page.locator('#commitmentAgreementCheck').check();
        await expect(confirm).toBeEnabled();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        expect(api.errors).toEqual([]);
    });
}

test('a refused bid keeps the dialog open and shows why', async ({ page }) => {
    const state = { auction: view({ viewer: viewer({ accepted_at: inHours(-1), own_bid: 20500 }) }) };
    state.on = { 'POST /:id/bids': () => {
        state.auction = { ...state.auction, current_bid: 22000, minimum_bid: 22050 };
        return refused(409, 'Ponudba mora biti vsaj 22050.00 €.');
    } };
    await mock(page, state);
    await page.goto(`/drazba?id=${ID}`);
    await expect(page.locator('[data-auction-state]')).toContainText('Nekdo je ponudil več');
    await page.locator('#aucSubmitBidBtn').click();
    await page.locator('#commitmentAgreementCheck').check();
    await page.locator('#confirmCommitmentBtn').click();
    await expect(page.locator('dialog [role="alert"]')).toContainText('vsaj 22050.00');
    await page.locator('dialog [data-close]').last().click();
    await expect(page.locator('#aucCurrentPriceText')).toHaveText(/22\.000/);
    await expect(page.locator('#aucBidInput')).toHaveValue('22.050');
});

test('changes by others appear without a reload and keep what is typed', async ({ page }) => {
    const state = { auction: view({ ends_at: new Date(Date.now() + 100_000).toISOString(), viewer: viewer({ accepted_at: inHours(-1), own_bid: 21000, is_leading: true }) }) };
    await mock(page, state);
    await page.goto(`/drazba?id=${ID}`);
    await expect(page.locator('[data-auction-state]')).toContainText('Vodite dražbo');
    await page.locator('#aucBidInput').fill('25.000');
    state.auction = { ...state.auction, current_bid: 21500, minimum_bid: 21550, bid_count: 4, ends_at: new Date(Date.now() + 220_000).toISOString(),
        viewer: { ...state.auction.viewer, is_leading: false } };
    await expect(page.locator('[data-auction-state]')).toContainText('Nekdo je ponudil več', { timeout: 12_000 });
    await expect(page.locator('#aucBidInput')).toHaveValue('25.000');
    await expect(page.locator('#tileMins')).toHaveText('03');
});

test('the bid confirmation goes away once someone bids more', async ({ page }) => {
    const soon = new Date(Date.now() + 100_000).toISOString();
    const state = { auction: view({ ends_at: soon, viewer: viewer({ accepted_at: inHours(-1), own_bid: 20000 }) }) };
    state.on = { 'POST /:id/bids': body => (state.auction = view({ ends_at: soon, current_bid: body.amount, minimum_bid: body.amount + 50,
        viewer: viewer({ is_leading: true, own_bid: body.amount, accepted_at: inHours(-1) }) })) };
    await mock(page, state);
    await page.goto(`/drazba?id=${ID}`);
    await page.locator('#aucSubmitBidBtn').click();
    await page.locator('#commitmentAgreementCheck').check();
    await page.locator('#confirmCommitmentBtn').click();
    await expect(page.locator('#aucMessage')).toHaveText('Ponudba je oddana.');
    state.auction = { ...state.auction, current_bid: 22000, minimum_bid: 22050, viewer: { ...state.auction.viewer, is_leading: false } };
    await expect(page.locator('[data-auction-state]')).toContainText('Nekdo je ponudil več', { timeout: 12_000 });
    await expect(page.locator('#aucMessage')).toBeHidden();
});

test('an auction without photos says so', async ({ page }) => {
    await mock(page, { auction: view({ listing: listing({ images: [], data: { category: 'avto' } }) }) }, { signed: false });
    await page.goto(`/drazba?id=${ID}`);
    await expect(page.locator('.auc-gallery-section')).toContainText('Brez fotografij');
    await expect(page.locator('#aucPhotoCounter')).toBeHidden();
});

test('the form disappears at the deadline and the result follows', async ({ page }) => {
    const state = { auction: view({ ends_at: new Date(Date.now() + 5000).toISOString(), viewer: viewer() }) };
    await mock(page, state);
    await page.goto(`/drazba?id=${ID}`);
    await expect(page.locator('[data-auction-state]')).toContainText('Dražba se zaključuje', { timeout: 12_000 });
    await expect(page.locator('#aucBidForm')).toHaveCount(0);
    state.auction = view({ status: 'ended', sold: true, final_price: 21000, ended_at: inHours(0), ends_at: inHours(0), viewer: viewer() });
    await expect(page.locator('[data-auction-state]')).toContainText('Dražba je zaključena', { timeout: 12_000 });
    await expect(page.locator('#aucCurrentPriceText')).toHaveText(/21\.000/);
});

test('a silent auction shows neither bids nor their number', async ({ page }) => {
    await mock(page, { auction: view({ auction_type: 'silent', sealed: true, current_bid: null, minimum_bid: 20000, bid_count: null, bids: [], has_bids: undefined,
        viewer: viewer({ is_leading: null, own_bid: 23000, accepted_at: inHours(-1) }) }) });
    await page.goto(`/drazba?id=${ID}`);
    await expect(page.locator('#aucCurrentPriceText')).toHaveText('Skrito');
    await expect(page.locator('[data-auction-state]')).toContainText('Vaša ponudba: 23.000');
    await expect(page.locator('#aucBidsCountStat')).toHaveCount(0);
    await expect(page.locator('#sec-potek')).toBeHidden();
    await expect(page.locator('#aucNotifyOutbid')).toHaveCount(0);
    await shot(page, 'silent-1440');
});

test('notifications are saved without losing the typed bid', async ({ page }) => {
    const state = { auction: view({ viewer: viewer() }) };
    state.on = { 'PUT /:id/notifications': body => {
        state.auction = view({ viewer: viewer({ notify_outbid: body.outbid, notify_ending: body.ending, threshold: body.threshold }) });
        return state.auction;
    } };
    const api = await mock(page, state);
    await page.goto(`/drazba?id=${ID}`);
    await page.locator('#aucBidInput').fill('24.000');
    await page.locator('#aucThresholdInput').fill('22.500');
    await page.locator('#aucNotifyEnding').check();
    await expect(page.locator('#aucMessage')).toHaveText('Obvestila so shranjena.');
    await expect(page.locator('#aucBidInput')).toHaveValue('24.000');
    expect(api.sent('PUT /:id/notifications')[0].body).toEqual({ outbid: true, ending: true, threshold: 22500 });
});

for (const width of [1440, 390]) {
    test(`the winner pays the premium on Stripe's page and sees the seller (${width}px)`, async ({ page }) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
        const premium = status => ({ flow: 'premium_only', status, amount: 630, currency: 'eur', paid_at: status === 'paid' ? inHours(0) : null });
        const won = status => view({ status: 'ended', sold: true, final_price: 21000, ended_at: inHours(-1), ends_at: inHours(-1), viewer: viewer({
            is_winner: true, own_bid: 21000, accepted_at: inHours(-3), payment: premium(status), contact: { name: 'Janez Novak', email: 'janez@example.test', phone: '+386 41 123 456' } }) });
        const state = { auction: won('pending'), payments: 'stripe', on: { 'POST /:id/pay': () => ({ url: 'https://checkout.stripe.com/c/pay/cs_test_1' }) } };
        const api = await mock(page, state);
        await page.route('https://checkout.stripe.com/**', route => route.fulfill({ contentType: 'text/html', body: '<h1>Stripe</h1>' }));
        await page.goto(`/drazba?id=${ID}`);
        await expect(page.locator('[data-auction-state]')).toContainText('Zmagali ste na dražbi');
        await expect(page.locator('.az-contact')).toContainText('janez@example.test');
        await expect(page.locator('#aucBiddingBox')).toContainText('neposredno s prodajalcem');
        await shot(page, `won-${width}`);
        await page.locator('[data-pay="premium_only"]').click();
        await expect(page.getByRole('heading', { name: 'Stripe' })).toBeVisible();
        expect(api.sent('POST /:id/pay')[0].body).toEqual({ flow: 'premium_only' });

        // The return address proves nothing: only the confirmed state counts.
        await page.goto(`/drazba?id=${ID}&placilo=uspeh`);
        await expect(page.locator('[data-auction-state]')).toContainText('Potrjujemo plačilo');
        await expect(page.locator('[data-pay]')).toHaveCount(0);
        state.auction = won('paid');
        await expect(page.locator('[data-premium-state]')).toContainText('je plačana', { timeout: 10_000 });
        expect(api.errors).toEqual([]);
    });
}

test('a payment address outside Stripe is not opened', async ({ page }) => {
    await mock(page, { payments: 'stripe', auction: view({ status: 'awaiting_payment', viewer: viewer({ is_seller: true, bid_count: 0, payment_due_at: inHours(24),
        payment: { flow: 'listing_fee', status: 'pending', amount: 49.99, currency: 'eur' } }) }), on: { 'POST /:id/pay': () => ({ url: 'https://evil.example/pay' }) } });
    await page.goto(`/drazba?id=${ID}&placilo=preklic`);
    await expect(page.locator('[data-auction-state]')).toContainText('Nič ni bilo zaračunano');
    await page.locator('[data-pay]').click();
    await expect(page.locator('#aucMessage')).toContainText('ni bilo mogoče odpreti');
    expect(page.url()).toContain('/drazba');
});

test('the seller pays in test mode, sees it labelled and can cancel without bids', async ({ page }) => {
    const seller = over => viewer({ is_seller: true, bid_count: 0, reserve_price: null, payment_due_at: inHours(24), ...over });
    const fee = status => ({ flow: 'listing_fee', status, amount: 54.98, currency: 'eur' });
    const none = { has_bids: false, bid_count: 0, bids: [], current_bid: 20000, minimum_bid: 20000, duration_days: 10 };
    const state = { auction: view({ ...none, status: 'awaiting_payment', viewer: seller({ payment: fee('pending') }) }) };
    state.on = {
        'POST /:id/pay': () => { state.auction = view({ ...none, is_test: true, viewer: seller({ payment: fee('test') }) }); return { test: true, auction: { ...state.auction, server_time: new Date().toISOString() } }; },
        'POST /:id/cancel': () => { state.auction = view({ ...none, status: 'cancelled', is_test: true, viewer: seller({ cancel_reason: 'Preklical prodajalec' }) }); return state.auction; },
    };
    await mock(page, state);
    await page.goto(`/drazba?id=${ID}`);
    await expect(page.locator('[data-auction-state]')).toContainText('čaka na plačilo');
    await expect(page.locator('.az-fee')).toContainText('54,98');
    await expect(page.locator('.az-fee')).toContainText('TEST');
    await shot(page, 'fee-1440');
    await page.locator('[data-pay]').click();
    await expect(page.locator('[data-auction-state]')).toContainText('To je vaša dražba');
    await expect(page.locator('#aucBiddingBox')).toContainText('Testna dražba');
    await expect(page.locator('#aucBidForm')).toHaveCount(0);
    await page.locator('[data-cancel]').click();
    await page.locator('dialog [type="submit"]').click();
    await expect(page.locator('[data-auction-state]')).toContainText('Dražba je preklicana');
});

test('the seller sees the buyer after a sale and nothing to cancel while bids exist', async ({ page }) => {
    const state = { auction: view({ viewer: viewer({ is_seller: true, bid_count: 3 }) }) };
    await mock(page, state);
    await page.goto(`/drazba?id=${ID}`);
    await expect(page.locator('[data-auction-state]')).toContainText('3 ponudbe');
    await expect(page.locator('[data-cancel]')).toHaveCount(0);
    state.auction = view({ status: 'ended', sold: true, final_price: 21000, ended_at: inHours(-1), viewer: viewer({ is_seller: true, bid_count: 3, contact: { name: 'Ana Kupec', email: 'ana@example.test', phone: null } }) });
    await page.reload();
    await expect(page.locator('.az-contact')).toContainText('ana@example.test');
    state.auction = view({ status: 'ended', sold: false, ended_at: inHours(-1), viewer: viewer({ is_seller: true, bid_count: 3 }) });
    await page.reload();
    await expect(page.locator('[data-auction-state]')).toContainText('brez prodaje');
    await expect(page.locator('.az-contact')).toHaveCount(0);
});

test('creating an auction sends the terms once and continues to the payment', async ({ page }) => {
    const created = [];
    const state = { on: { 'POST ': body => {
        created.push(body);
        state.auction = view({ status: 'awaiting_payment', has_bids: false, bid_count: 0, bids: [], viewer: viewer({ is_seller: true, bid_count: 0, payment_due_at: inHours(24),
            payment: { flow: 'listing_fee', status: 'pending', amount: 54.98, currency: 'eur' } }) });
        return { ...state.auction, id: ID };
    } } };
    const api = await mock(page, state);
    const pick = async (id, value) => {
        const wrapper = page.locator(`.custom-select-container:has(+ #${id})`);
        if (!await wrapper.count()) return page.locator(`#${id}`).selectOption(value);
        await wrapper.locator('.custom-select-trigger').click();
        await wrapper.locator(`.custom-select-option[data-value="${value}"]:visible`).first().click();
    };
    await page.goto('/novi-oglas?vrsta=drazba');
    await expect(page.locator('[data-seller-mode="auction"]')).toHaveClass(/active/);
    await expect(page.locator('.cl-mode-hint')).toContainText('49,99 €');
    await page.locator('#btnCatNext').click();
    for (const [id, value] of [['fMake', 'Toyota'], ['fModel', 'RAV4'], ['fYear', '2020']]) await pick(id, value);
    await page.locator('[data-seller-body=Terensko]').click();
    await page.locator('#fMileage').fill('110000');
    await pick('fFirstRegMonth', '05');
    await pick('fFirstRegYear', '2020');
    await pick('fOrigin', 'AT');
    await page.locator('#btnBasicNext').click();
    await pick('fFuel', 'Petrol');
    await pick('fTransmission', 'Avtomatski');
    for (const [id, value] of [['fEngineCC', '2000'], ['fPower', '120'], ['fConsCombined', '7']]) await page.locator(`#${id}`).fill(value);
    await page.locator('#btnTechNext').click();
    await page.locator('#btnEqNext').click();
    await page.locator('[data-photo-input="exterior"]').setInputFiles({ name: 'one.png', mimeType: 'image/png', buffer: PNG });
    await page.locator('#fDesc').fill('Dobro ohranjeno vozilo. Redno vzdrževanje in popolna servisna zgodovina.');
    await page.locator('[data-photo-next]').click();

    await page.locator('#fStartPrice').fill('40');
    await page.locator('#btnAucNext').click();
    await expect(page.locator('[data-wizard-error]')).toContainText('vsaj 50 €');
    await page.locator('#fStartPrice').fill('20000');
    await page.locator('#clDurGrid [data-days="10"]').click();
    await expect(page.locator('#clAucFeeSummary')).toContainText('54,98 €');
    await expect(page.locator('#clAucContract')).not.toContainText('GOTOVINA');
    await page.locator('#fCashAllowed').check();
    await expect(page.locator('#clAucContract')).toContainText('GOTOVINA');
    await page.locator('#fWarranty').check();
    await page.locator('#fWarrantyMonths').fill('12');
    await page.locator('#btnAucNext').click();
    await expect(page.locator('[data-wizard-error]')).toContainText('Podpišite zavezo k prodaji');
    await page.locator('.ac-sign-canvas').scrollIntoViewIfNeeded();
    const box = await page.locator('.ac-sign-canvas').boundingBox();
    await page.mouse.move(box.x + 30, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 90, { steps: 6 });
    await page.mouse.up();
    await shot(page, 'create-1440');
    await page.locator('#btnAucNext').click();

    await pick('fCountry', 'SI');
    await pick('fRegion', 'Osrednjeslovenska');
    await page.locator('#fContactName').fill('Prodajalec');
    await page.locator('#fPhone').fill('041123456');
    await page.locator('.cl-nav .cl-btn--primary').click();
    await expect(page.locator('.cl-card')).toContainText('54,98 €');
    await page.locator('#btnRevNext').click();
    await expect(page.locator('[data-auction-state]')).toContainText('čaka na plačilo');

    expect(created).toHaveLength(1);
    expect(created[0].auction).toMatchObject({ type: 'live', startPrice: 20000, durationDays: 10, cashAllowed: true, accepted: true, signature: { type: 'drawn' } });
    expect(created[0].listing).toMatchObject({ platform: 'avto', brand: 'Toyota', model: 'RAV4', year: 2020, images: ['https://assets.example.test/photo.png'] });
    expect(created[0].listing.data).toMatchObject({ origin: 'AT', warrantyIncluded: true, warrantyMonths: 12, factoryWarranty: false });
    expect(created[0].listing.data.contact).toMatchObject({ phone: '041123456', showPhone: false });
    expect(created[0].requestId).toMatch(/^[a-f0-9-]{36}$/);
    expect(api.errors).toEqual([]);
});

for (const [portal, width] of [['avto', 1440], ['avto', 390], ['navtika', 1440], ['navtika', 390]]) {
    test(`the board lists running auctions with their real state (${portal}, ${width}px)`, async ({ page, baseURL }) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
        const other = '44444444-2222-4333-a444-555555555555';
        const boat = portal === 'navtika' ? { platform: 'navtika', brand: 'Elan', model: 'Impression', title: 'Elan Impression 40', data: { ...listing().data, category: 'jadrnice' } } : {};
        const state = { items: [view({ listing: listing({ ...boat, year: 1998, title: boat.title ?? 'Toyota <img src=x onerror=alert(1)>' }) }),
            view({ id: other, auction_type: 'silent', sealed: true, current_bid: null, bid_count: null, bids: [], ends_at: inHours(200), listing: listing({ ...boat, id: other, title: 'Druga dražba', year: 2022 }) })],
        on: { 'PUT /alerts': body => ({ active: body.active, interest: body.interest }) } };
        const api = await mock(page, state);
        const root = portal === 'navtika' ? navtika(baseURL) : baseURL;
        await page.goto(`${root}/drazbe`);
        await expect(page.locator('.az-c')).toHaveCount(2);
        await expect(page.locator('#badgeCntAll')).toHaveText('2');
        await expect(page.locator('.az-c').first()).toContainText('3 ponudb');
        await expect(page.locator('.az-c').first()).not.toContainText('spremlja');
        await expect(page.locator('.az-c').nth(1)).not.toContainText('3 ponudb');
        await expect(page.locator('.az-c img[src="x"]')).toHaveCount(0);
        await page.locator('[data-auction-alert] button').click();
        await expect(page.locator('[data-auction-alert]')).toContainText('Obvestila so vključena.');
        expect(api.sent('PUT /alerts')[0].body).toMatchObject({ platform: portal, active: true });
        await shot(page, `board-${portal}-${width}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        expect(api.errors).toEqual([]);
    });
}

test('the board states the facts as other cards do and offers only brands of the chosen vehicles', async ({ page }) => {
    const auctioned = (number, title, brand, model, data) => {
        const id = `${number}${ID.slice(1)}`;
        return view({ id, listing_id: id, listing: listing({ id, title, brand, model, data: { ...listing().data, ...data } }) });
    };
    const api = await mock(page, { items: [
        auctioned(1, 'Audi A6 RS 6', 'Audi', 'A6', { variant: 'RS 6', fuel: 'Petrol', powerKw: 441, power: 441, sellerType: 'business' }),
        auctioned(2, 'Tesla Model S Plaid', 'Tesla', 'Model S', { variant: 'Plaid', fuel: 'Elektrika', powerKw: 750, power: 750, rangeKm: 600, sellerVerified: true }),
        auctioned(4, 'Honda CB 500 F', 'Honda', 'CB 500 F', { category: 'moto', fuel: 'Petrol', powerKw: 35, power: 35 }),
    ] }, { signed: false });
    await page.goto('/drazbe');
    const card = name => page.locator('.az-c').filter({ hasText: name });
    await expect(card('Audi').locator('.az-spec-pill')).toHaveText(['2021', '64.000 km', '441 kW (600 KM)', 'Bencin', 'Avtomatski']);
    await expect(card('Tesla').locator('.az-spec-pill')).toHaveText(['2021', '64.000 km', '750 kW (1020 KM)', 'Elektrika', 'Avtomatski', /Domet\s+600 km/]);
    // The title already names the variant.
    await expect(page.locator('.az-c .sb2')).toHaveCount(0);
    // A company is marked apart from a person, and nobody is marked as verified on their own word.
    const sellerIcon = name => card(name).locator('.lc-f .dl use');
    await expect(sellerIcon('Audi')).toHaveAttribute('href', '#i-building');
    await expect(sellerIcon('Tesla')).toHaveAttribute('href', '#i-user');
    for (const symbol of ['building', 'user']) await expect(page.locator(`symbol#i-${symbol}`)).toHaveCount(1);

    const brands = page.locator('#brandChipsWrapper .bchip');
    await expect(brands).toHaveText(['Audi', 'Tesla']);
    await brands.first().click();
    await expect(brands.first()).toBeFocused();
    await expect(page.locator('.az-c')).toHaveCount(1);
    await page.locator('#vehicleTypeSegment [data-vtype="moto"]').click();
    await expect(brands).toHaveText(['Honda']);
    await expect(page.locator('.az-c')).toHaveCount(1);
    await expect(page.locator('.az-c')).toContainText('35 kW (48 KM)');
    await page.goto('/drazbe?make=Volvo');
    await expect(page.locator('#brandChipsWrapper .bchip:not(.off)')).toHaveText(['Volvo']);
    expect(api.errors).toEqual([]);
});

test('the boats portal shows the same auction page', async ({ page, baseURL }) => {
    for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
        await page.unrouteAll();
        const api = await mock(page, { auction: view({ platform: 'navtika', viewer: viewer(), listing: listing({ platform: 'navtika', brand: 'Elan', model: 'Impression', title: 'Elan Impression 40' }) }) });
        await page.goto(`${navtika(baseURL)}/drazba?id=${ID}`);
        await expect(page.locator('#aucBidInput')).toBeVisible();
        await expect(page.locator('#aucHeaderTitle')).toContainText('Elan Impression');
        await shot(page, `navtika-open-${width}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        expect(api.errors).toEqual([]);
    }
});

test('unsubscribing needs a click, not just the link', async ({ page }) => {
    const token = '55555555-2222-4333-a444-555555555555';
    const api = await mock(page, { on: { 'POST /alerts/unsubscribe': () => ({ ok: true }) } }, { signed: false, enabled: false });
    await page.goto(`/drazbe?odjava=${token}`);
    await expect(page.locator('[data-unsubscribe]')).toBeVisible();
    expect(api.sent('POST /alerts/unsubscribe')).toHaveLength(0);
    await page.locator('[data-unsubscribe] button').click();
    await expect(page.locator('[data-unsubscribe]')).toContainText('so izklopljena');
    expect(api.sent('POST /alerts/unsubscribe')[0].body).toEqual({ token });
});

test('the dashboard lists my auctions and my bids', async ({ page, baseURL }) => {
    const mine = { selling: [view({ status: 'awaiting_payment', viewer: viewer({ is_seller: true, bid_count: 0, payment_due_at: inHours(20), payment: { flow: 'listing_fee', status: 'pending', amount: 49.99 } }) })],
        bidding: [view({ viewer: viewer({ own_bid: 21000, is_leading: true }) }), view({ status: 'ended', sold: true, final_price: 21000, viewer: viewer({ is_winner: true, own_bid: 21000, payment: { flow: 'premium_only', status: 'pending', amount: 630 } }) })] };
    for (const group of Object.values(mine)) for (const item of group) item.server_time = new Date().toISOString();
    const api = await mock(page, { on: { 'GET /mine': () => mine } });
    await page.goto('/dashboard?tab=auctions');
    await expect(page.locator('.az-mine-row')).toHaveCount(3);
    await expect(page.locator('.az-mine-row').nth(0)).toContainText('Čaka na plačilo');
    await expect(page.locator('.az-mine-row').nth(1)).toContainText('Vodite');
    await expect(page.locator('.az-mine-row').nth(2)).toContainText('plačajte kupčevo premijo');
    await shot(page, 'dashboard-avto-1440');
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, 'dashboard-avto-390');
    await page.goto(`${navtika(baseURL)}/dashboard`);
    await expect(page.locator('#my-auctions .az-mine-row')).toHaveCount(3);
    await shot(page, 'dashboard-navtika-390');
    expect(api.errors).toEqual([]);
});

test('an administrator sees the real state, cancels with a reason and is told what to refund', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const row = over => ({ id: ID, listing_id: ID, title: 'Toyota RAV4', platform: 'avto', auction_type: 'silent', status: 'active', starting_bid: 20000, reserve_price: 25000,
        highest_bid: 23000, bid_count: 2, ends_at: inHours(20), sold: null, final_price: null, is_test: false, fee_status: 'paid', premium_status: null, premium_amount: null,
        cancel_reason: null, refunds_due: [], failed_mail: 0, ...over });
    const rows = [row(), row({ id: 'ended', title: '<b>Elan</b>', auction_type: 'live', reserve_price: null, status: 'ended', sold: true, final_price: 21000, premium_status: 'pending', premium_amount: 630, failed_mail: 1 }),
        row({ id: 'late', title: 'BMW', status: 'cancelled', fee_status: 'cancelled', cancel_reason: 'Preklical prodajalec', refunds_due: [{ intent: 'pi_late', amount: 49.99, reason: 'late_payment' }] })];
    const api = await mock(page, { payments: 'stripe', rpc: { admin_auctions: () => rows, admin_cancel_auction: body => { Object.assign(rows[0], { status: 'cancelled', cancel_reason: body.p_reason }); } } }, { admin: true });
    await page.route(/cdn\.jsdelivr\.net/, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    await page.goto('/admin');
    await page.locator('.adm-nav-item[data-section="drazbe"]').click();
    const table = page.locator('#drazbe-table tbody tr');
    await expect(table).toHaveCount(3);
    await expect(page.locator('#drazbe-switch')).toHaveText('Dražbe so vklopljene. Plačila: Stripe.');
    await expect(table.nth(0)).toContainText('min. 25.000 €');
    await expect(table.nth(1)).toContainText('<b>Elan</b>');
    await expect(table.nth(1)).toContainText('Prodano, 21.000 €');
    await expect(table.nth(1)).toContainText('Neposlana e-pošta: 1');
    await expect(table.nth(1).locator('[data-auction-cancel], [data-auction-close]')).toHaveCount(0);
    await expect(table.nth(2)).toContainText('Vrnite 49,99 €');
    await expect(table.nth(2)).toContainText('pi_late');
    await shot(page, 'admin-1440');
    await table.nth(0).locator('[data-auction-cancel]').click();
    await page.locator('[data-reason]').fill('Lažni oglas');
    await page.locator('#adm-modal-confirm').click();
    await expect(table.nth(0)).toContainText('Lažni oglas');
    expect(api.sent('RPC admin_cancel_auction')[0].body).toEqual({ p_auction: ID, p_reason: 'Lažni oglas' });
});
