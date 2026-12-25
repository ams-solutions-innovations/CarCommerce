import { sortByPromotion } from '../lib/promotion.js';
import { supabase } from '../lib/supabase.js';
import { api } from '../lib/apiClient.js';
import { allRows } from '../lib/allRows.js';
import { uploadImages as uploadToR2 } from '../lib/uploads.js';
import { draftProblems, listingBody } from '../lib/listingDraft.js';
import { createAuction, normalizeAuctionType } from './auctionService.js';
import { contractSignature } from '../utils/auctionContract.js';
import { PLATFORM } from '../config/platform.js';
import { publicListingData } from '../lib/listingContacts.js';
import { imageUrls } from '../lib/imageUrls.js';
import { formatPrice } from '../utils/listingFacts.js';

// ── Row normalizer ─────────────────────────────────────────────────────────────
// Flattens a Supabase listings row (with data jsonb) into the flat shape the
// rendering code expects (car.make, car.priceEur, car.images.exterior, etc.).
export function normalizeListingRow(row) {
    const d = publicListingData(row.data, !row.status || row.status === 'active');
    const ts = row.created_at ? new Date(row.created_at).getTime() : 0;
    const updTs = row.updated_at ? new Date(row.updated_at).getTime() : ts;
    return {
        ...d,
        // Indexed columns win over anything in data
        id: row.id,
        ownerId: row.owner_id,
        status: row.status,
        platform: row.platform,
        itemType: row.item_type==='parts' ? d.itemType||'part' : row.item_type ?? d.itemType ?? 'vehicle',
        title: row.title ?? d.title ?? '',
        description: row.description ?? d.description ?? '',
        make: row.brand ?? d.make ?? '',
        brand: row.brand ?? d.brand ?? d.make ?? '',
        model: row.model ?? d.model ?? '',
        // Older parts and tyres carry the year in which they were published.
        year: ['parts', 'oprema'].includes(row.item_type) ? undefined : row.year ?? d.year,
        priceEur: row.price ?? d.priceEur ?? 0,
        price: row.price ?? d.price ?? d.priceEur ?? 0,
        priceRaw: row.price ?? d.priceRaw ?? d.priceEur ?? 0,
        images: Array.isArray(d.images?.exterior)
            ? { ...d.images, exterior: imageUrls(d.images.exterior), interior: imageUrls(d.images.interior) }
            : { exterior: imageUrls(row.images), interior: [] },
        // Views are counted by the API; older rows may hold numbers a client wrote.
        viewCount: undefined,
        viewDaily: undefined,
        promotion: row.promotion ?? d.promotion ?? { tier: 'free' },
        // Only an administrator confirms a seller; a listing cannot vouch for its own.
        sellerVerified: undefined,
        createdAt: { toMillis: () => ts },
        updatedAt: { toMillis: () => updTs },
    };
}

// ── Image upload ──────────────────────────────────────────────────────────────
export async function uploadImages(files, userId, requestId) {
    return uploadToR2(files, { scope: 'listing', ownerId: userId, requestId });
}

// ── Create listing ────────────────────────────────────────────────────────────
/** The same conditions for a new and an edited listing, checked before photos are uploaded. */
function checkDraft(draft) {
    const [problem] = draftProblems(draft);
    if (problem) throw new Error(problem);
}

export async function createListing(draft, exteriorFiles, interiorFiles, user) {
    const isAuction = draft.entryType === 'auction';
    if (isAuction && (draft.itemType || 'vehicle') !== 'vehicle') throw new Error('Na dražbo lahko daste samo vozilo.');
    if (isAuction && !draft.sellerContract) throw new Error('Pred objavo dražbe podpišite zavezo k prodaji.');
    if (!user) throw new Error('Za objavo oglasa se prijavite.');
    checkDraft(draft);

    const requestId = draft._requestId ||= crypto.randomUUID();
    const [exterior, interior] = await Promise.all([exteriorFiles, interiorFiles]
        .map(files => files.length > 0 ? uploadImages(files, user.id, requestId) : []));

    const body = listingBody(draft, { exterior, interior }, user.user_metadata?.display_name || '');
    const data = {
        ...body.data,
        auctionDurationWeeks: isAuction ? (Number(draft.auctionDurationWeeks) || 1) : null,
        auctionType: isAuction ? normalizeAuctionType(draft.auctionType) : null,
        auctionBinding: isAuction ? !!draft.bindingContract : null,
        auctionCash: isAuction ? !!draft.cashAllowed : null,
        startPriceEur: isAuction ? body.price : null,
        endsAt: null,
        promotion: { tier: 'free' },
        authorId: user.id,
        authorName: user.user_metadata?.display_name || 'User',
        favoriteCount: 0,
        contactCount: 0,
        isPremium: false,
    };
    const itemType = draft.itemType || 'vehicle';
    const listing = {
        ...body,
        platform: PLATFORM.id,
        itemType: ['part','tire'].includes(itemType)?'parts':itemType,
        data,
    };
    const newListing = isAuction ? await createAuction({
        requestId,
        listing,
        auction: {
            type: normalizeAuctionType(draft.auctionType),
            startPrice: Number(draft.startPriceEur),
            ...(draft.auctionType === 'silent' && draft.reservePriceEur ? { reservePrice: Number(draft.reservePriceEur) } : {}),
            durationDays: Number(draft.durationDays) === 10 ? 10 : 7,
            cashAllowed: draft.cashAllowed === true,
            accepted: true,
            signature: contractSignature(draft.sellerContract),
        },
    }) : await api.post('/api/listings', { requestId, ...listing });

    const newId = newListing.id;
    if(!newId)throw new Error('Objava ni vrnila identifikatorja oglasa.');

    // Taxonomy proposals (fire-and-forget)
    const proposals = [];
    const proposalBase = { author_id: user.id, status: 'pending' };
    if (data.customLinija && data.make) {
        proposals.push(supabase.from('taxonomy_proposals').insert({ ...proposalBase, payload: { type: 'linija', brand: data.make, value: data.customLinija, listingId: newId } }));
    }
    (data.customEquipment || []).forEach(ce => {
        if (!ce.value || !data.make) return;
        proposals.push(supabase.from('taxonomy_proposals').insert({ ...proposalBase, payload: { type: 'equipment', brand: data.make, category: ce.category, value: ce.value, listingId: newId } }));
    });
    if (data.customMake) proposals.push(supabase.from('taxonomy_proposals').insert({ ...proposalBase, payload: { type: 'make', brand: data.customMake, category: data.category, value: data.customMake, listingId: newId } }));
    if (data.customModel) proposals.push(supabase.from('taxonomy_proposals').insert({ ...proposalBase, payload: { type: 'model', category: data.category, brand: data.customMake || data.make, model: data.customModel, value: data.customModel, listingId: newId } }));
    if (data.customVrsta) proposals.push(supabase.from('taxonomy_proposals').insert({ ...proposalBase, payload: { type: 'vrsta', brand: data.customMake || data.make, value: data.customVrsta, listingId: newId } }));
    if (proposals.length) Promise.allSettled(proposals);

    return newId;
}

// ── Update listing ────────────────────────────────────────────────────────────
/** Save an edited listing: photos the seller kept stay, new files are uploaded in their place. */
export async function saveListing(listingId, draft, user) {
    if (!user) throw new Error('Za urejanje se prijavite.');
    checkDraft(draft);
    const [exterior, interior] = await Promise.all(['_exterior', '_interior'].map(async group => {
        const files = draft[`${group}Files`] || [];
        const uploaded = files.length > 0 ? await uploadImages(files, user.id) : [];
        return (draft[`${group}Urls`] || []).map(url => url.startsWith('http') ? url : uploaded.shift());
    }));
    return api.put(`/api/listings/${encodeURIComponent(listingId)}`,
        listingBody(draft, { exterior, interior }, user.user_metadata?.display_name || ''));
}

/** Change single fields of a published listing, for example its price. */
export async function updateListing(listingId, updates) {
    const body={data:updates};
    for(const [field,column] of [['make','brand'],['model','model'],['title','title'],['description','description'],['year','year'],['priceEur','price']])if(updates[field]!==undefined&&!(field==='year'&&updates[field]==null))body[column]=updates[field];
    for (const key of ['brand','model']) if (body[key]==='') delete body[key];
    if(updates.images)body.images=[...(updates.images.exterior||[]),...(updates.images.interior||[])];
    return api.put(`/api/listings/${encodeURIComponent(listingId)}`,body);
}

export async function getOwnedListingById(id){const {data:userData,error:authError}=await supabase.auth.getUser();if(authError||!userData?.user)throw new Error('Za urejanje se prijavite.');const {data,error}=await supabase.from('listings').select('*').eq('id',id).eq('owner_id',userData.user.id).eq('platform',PLATFORM.id).maybeSingle();if(error)throw error;if(!data)throw new Error('Oglas ne obstaja ali ni vaš.');
    const listing=normalizeListingRow(data);
    if(listing.contact?.showPhone && !listing.contact.phone) {
        const saved=await api.get('/api/listings/'+id+'/own-phone');
        listing.contact.phone=saved.phone || '';
    }
    return listing;
}

// ── View tracking ──────────────────────────────────────────────────────────────
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// The API counts the visit and returns recorded totals. Sample listings have no
// database row, and an outage must not look like zero views, so both give null.
export async function recordListingView(listingId) {
    if (!UUID.test(listingId || '')) return null;
    try { return await api.post(`/api/listings/${listingId}/view`); } catch { return null; }
}

// Recorded views of the signed-in seller's own listings, keyed by listing id.
export async function getMyListingViews() {
    const { data, error } = await supabase.rpc('my_listing_views');
    if (error) throw error;
    return new Map((data || []).map(row => [row.listing_id, { viewCount: Number(row.total), viewDaily: row.daily || {} }]));
}

// ── Get all listings ──────────────────────────────────────────────────────────
/** Every active listing that `narrow` lets through, newest first. */
async function activeListings(narrow) {
    const rows = await allRows(() => narrow(supabase.from('listings').select('*').eq('platform', PLATFORM.id).eq('status', 'active'))
        .order('created_at', { ascending: false }).order('id', { ascending: false }));
    return rows.map(normalizeListingRow);
}

/** Every active listing of parts, tyres and equipment, newest first. */
export async function getPartsListings() {
    return [...await activeListings(query => query.in('item_type', ['parts', 'oprema'])),
        ...SAMPLE_LISTINGS.filter(item => ['tire', 'part', 'oprema'].includes(item.itemType))];
}

/** Every active rental offer, newest first. */
export async function getRentalListings() {
    const rentals = await activeListings(query => query.eq('data->>isRental', 'true'));
    return rentals.length ? rentals : SAMPLE_LISTINGS.filter(listing => listing.isRental);
}

export async function getListings({strict=false}={}) {
    let listings = [];
    try {
        const fetchPromise = supabase
            .from('listings')
            .select('*')
            .eq('platform', PLATFORM.id)
            .eq('status', 'active')
            .order('created_at', { ascending: false })
            .limit(48);
        const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2500));
        const { data, error } = await Promise.race([fetchPromise, timeoutPromise]);
        if(error) throw error;
        listings = (data || []).map(normalizeListingRow);
    } catch (err) {
        if(strict) throw err;
        console.warn('[getListings] Supabase error, using sample data fallback if enabled.', err);
    }
    return sortByPromotion(listings.length > 0 ? listings : SAMPLE_LISTINGS);
}

// ── Paginated listings ────────────────────────────────────────────────────────
// lastDoc is used as an offset cursor (number) for backwards compatibility with callers.
export async function getListingsPaged({ lastDoc = null, pageSize = 24, strict = false } = {}) {
    const from = typeof lastDoc === 'number' ? lastDoc : 0;
    const to = from + pageSize - 1;

    let snapshot = [];
    try {
        const { data, error } = await supabase
            .from('listings')
            .select('*')
            .eq('platform', PLATFORM.id)
            .eq('status', 'active')
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .range(from, to);
        if (error) throw error;
        snapshot = data || [];
    } catch (err) {
        if (strict) throw err;
        console.warn('[getListingsPaged] Supabase error, returning sample data fallback.', err);
        return { listings: sortByPromotion(from === 0 ? [...SAMPLE_LISTINGS] : []), lastDoc: null, hasMore: false };
    }

    const listings = snapshot.map(normalizeListingRow);
    return {
        listings: sortByPromotion(from === 0 ? [...listings, ...SAMPLE_LISTINGS] : listings),
        lastDoc: from + snapshot.length,
        hasMore: snapshot.length === pageSize,
    };
}

// ── Get user listings ─────────────────────────────────────────────────────────
export async function getUserListings(userId) {
    const { data,error } = await supabase
        .from('listings')
        .select('*')
        .eq('owner_id', userId)
        .order('created_at', { ascending: false });
    if(error)throw error;
    return (data || []).map(normalizeListingRow);
}

// ── Delete listing ────────────────────────────────────────────────────────────
export async function deleteListing(listingId, action = 'removed') {
    if (action === 'sold') {
        await api.put(`/api/listings/${encodeURIComponent(listingId)}`,{status:'sold'});
    } else {
        await api.del(`/api/listings/${listingId}`);
    }
}

import { sampleCars } from '../data/sampleListings.js';
import { sampleBoats } from '../data/sampleBoats.js';
import { sampleAuctionCars, sampleAuctionBoats } from '../data/sampleAuctions.js';

// Active platform's demo/fallback listings — DEV only (when VITE_ENABLE_MOCK_DATA !== 'false').
const _useMockListings = Boolean(import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCK_DATA !== 'false');
const SAMPLE_LISTINGS = _useMockListings
    ? (PLATFORM.id === 'navtika' ? [...sampleBoats, ...sampleAuctionBoats] : [...sampleCars, ...sampleAuctionCars])
    : [];

// ── Get single listing ────────────────────────────────────────────────────────
/**
 * Map of id → listing for every requested listing the reader may see. Read
 * straight from the database: RLS shows active listings to everyone and the
 * rest only to their owner, exactly as the API route did with a detour.
 */
export async function getListingsByIds(listingIds) {
    const found = new Map();
    const wanted = new Set([...listingIds].filter(Boolean).map(String));
    for (const sample of SAMPLE_LISTINGS) {
        if (wanted.delete(String(sample.id))) found.set(String(sample.id), sample);
    }
    const read = ids => supabase.from('listings').select('*').in('id', ids);
    const ids = [...wanted];
    const chunks = [];
    for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
    await Promise.all(chunks.map(async chunk => {
        let { data, error, status } = await read(chunk);
        // One saved id in an old format makes the database refuse the whole list.
        if (error?.code === '22P02') {
            const valid = chunk.filter(id => UUID.test(id));
            ({ data, error, status } = valid.length ? await read(valid) : { data: [], error: null });
        }
        // Status 0 means the request never got through; mapError() reports that as a connection problem.
        if (error) throw status === 0 ? new TypeError('Failed to fetch') : Object.assign(new Error(error.message), { code: error.code, status });
        for (const row of data || []) {
            if (wanted.has(String(row.id))) found.set(String(row.id), normalizeListingRow(row));
        }
    }));
    return found;
}

export async function getListingById(listingId) {
    const listing = (await getListingsByIds([listingId])).get(String(listingId));
    if (!listing) throw Object.assign(new Error('Oglas ne obstaja.'), { status: 404 });
    return listing;
}

// ── Promotion-aware sort ──────────────────────────────────────────────────────
export { sortByPromotion };

// ── Format helpers ────────────────────────────────────────────────────────────
export { formatPrice };

export function formatMileage(km) {
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always' }).format(Math.round(Number(km))) + ' km';
}
