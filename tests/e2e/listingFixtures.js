// Listings as the listing form stores them, behind a faked database and API that answer like the real ones.
export const PORTAL = { avto: 'http://localhost:4173', navtika: 'http://localhost:4174' };
export const seller = '22222222-2222-4222-8222-222222222222';
export const photo = {
    name: 'a.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkYQAAAAASUVORK5CYII=', 'base64'),
};
const when = '2026-12-20T08:00:00Z';

export function listing(platform, number, data, columns = {}) {
    return {
        id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(number).padStart(12, '0')}`, owner_id: seller, platform, status: 'active', item_type: 'vehicle',
        title: `${data.make} ${data.model}`, description: 'Lepo ohranjeno, redno servisirano in pripravljeno na ogled.',
        brand: data.make || data.brand || null, model: data.model ?? null, year: data.year ?? 2020, price: data.priceEur ?? 0, images: [],
        promotion: { tier: 'free' }, created_at: when, updated_at: when,
        data: {
            itemType: 'vehicle', vehicleCategory: data.category, condition: 'Rabljeno', listingType: 'sale', isRental: false, sellerType: 'private',
            location: { country: 'SI', region: 'Gorenjska' }, contact: { name: 'Prodajalec Test', showPhone: false, showEmail: false }, ...data,
        },
        ...columns,
    };
}

/**
 * Serves `rows` to the page and keeps what it writes: { writes }, newest last.
 * `state.failing` turns every read of listings into a server error, `state.refusing` every write.
 * `state.prefs` is what the signed-in person keeps, `state.refusingPrefs` turns saving it down.
 */
export async function mockListings(page, { rows = [], signedIn = false } = {}) {
    const state = { writes: [], failing: false, refusing: false, prefs: { sellerType: 'private' }, refusingPrefs: false };
    const user = { id: seller, aud: 'authenticated', role: 'authenticated', email: 'seller@example.test', email_confirmed_at: when, created_at: when, user_metadata: { display_name: 'Prodajalec Test' } };
    const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const session = {
        user, expires_at: exp, expires_in: 3600, token_type: 'bearer', refresh_token: 'fixture',
        access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp, aal: 'aal1' })}.fixture`,
    };

    await page.route(/supabase\.co\//, route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.pathname === '/auth/v1/user') return route.fulfill({ json: user });
        if (url.pathname === '/auth/v1/token') return route.fulfill({ json: session });
        // A new account has no session until the e-mail address is confirmed.
        if (url.pathname === '/auth/v1/signup') { state.signup = request.postDataJSON(); return route.fulfill({ json: user }); }
        const single = request.headers().accept?.includes('vnd.pgrst.object');
        if (url.pathname === '/rest/v1/profiles') {
            if (request.method() === 'PATCH' && state.refusingPrefs) return route.fulfill({ status: 403, json: { message: 'refused' } });
            if (request.method() === 'PATCH') state.prefs = request.postDataJSON().prefs ?? state.prefs;
            const profile = { id: seller, display_name: 'Prodajalec Test', email: user.email, prefs: state.prefs, updated_at: when };
            return route.fulfill({ json: single ? profile : [profile] });
        }
        if (url.pathname !== '/rest/v1/listings') return route.fulfill({ json: single ? null : [] });
        if (state.failing) return route.fulfill({ status: 500, json: { message: 'unavailable' } });
        const wanted = rows.filter(row => [...url.searchParams].every(([column, condition]) => {
            const [, not, how, value] = condition.match(/^(not\.)?(eq|neq|in)\.(.*)$/) || [];
            if (!how || !(column in row)) return true;
            const values = how === 'in' ? value.replace(/^\(|\)$/g, '').split(',').map(text => text.replace(/^"|"$/g, '')) : [value];
            return values.includes(String(row[column])) === (how !== 'neq' && !not);
        }));
        const from = Number(url.searchParams.get('offset') || 0);
        const found = wanted.slice(from, from + Number(url.searchParams.get('limit') || 1000));
        return route.fulfill({ json: single ? found[0] ?? null : found, headers: { 'content-range': `0-${found.length}/${wanted.length}` } });
    });
    await page.route(/\/api\//, async route => {
        const request = route.request();
        const { pathname } = new URL(request.url());
        const row = rows.find(({ id }) => pathname.includes(id));
        if (pathname === '/api/uploads/image') return route.fulfill({ json: { uploadUrl: 'https://photos.example.test/put', publicUrl: 'https://photos.example.test/a.png' } });
        if (!pathname.startsWith('/api/listings')) return route.fulfill({ json: {} });
        if (pathname.endsWith('/view')) return route.fulfill({ json: { total: 1, today: 1 } });
        if (request.method() === 'GET') return route.fulfill(state.failing ? { status: 502, body: '' } : row ? { json: row } : { status: 404, json: { error: 'Not found' } });
        if (state.refusing) return route.fulfill({ status: 400, json: { error: 'Objava je zavrnjena.' } });
        const body = request.postDataJSON();
        state.writes.push(body);
        return route.fulfill({ json: { id: row?.id ?? body.requestId, status: 'active' } });
    });
    await page.route(/photos\.example\.test/, route => route.fulfill({ contentType: photo.mimeType, body: photo.buffer }));

    if (signedIn) await page.addInitScript(session => localStorage.setItem('sb-placeholder-auth-token', JSON.stringify(session)), session);
    return state;
}

/** Chooses a value in a list that the page shows as its own control. */
export const choose = (page, id, value) => page.locator(`#${id}`).evaluate((select, chosen) => {
    if (![...select.options].some(option => option.value === chosen)) throw new Error(`#${select.id} does not offer ${chosen}`);
    select.value = chosen;
    select.dispatchEvent(new Event('change', { bubbles: true }));
}, value);
