import { checkedText } from '../lib/validation.js';
import { sortByPromotion } from '../lib/promotion.js';
import { supabase } from '../lib/supabase.js';
import { api } from '../lib/apiClient.js';
import { uploadImages as uploadToR2 } from '../lib/uploads.js';
import { ALL_EQUIPMENT_VALUES } from '../data/equipment.js';
import { createAuction, normalizeAuctionType } from './auctionService.js';
import { contractSignature } from '../utils/auctionContract.js';
import { PLATFORM } from '../config/platform.js';
import { publicListingData } from '../lib/listingContacts.js';
import { imageUrls } from '../lib/imageUrls.js';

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
        year: row.year ?? d.year,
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
        createdAt: { toMillis: () => ts },
        updatedAt: { toMillis: () => updTs },
    };
}

// ── Image upload ──────────────────────────────────────────────────────────────
export async function uploadImages(files, userId, requestId) {
    return uploadToR2(files, { scope: 'listing', ownerId: userId, requestId });
}

// ── Create listing ────────────────────────────────────────────────────────────
export async function createListing(draft, exteriorFiles, interiorFiles, user) {
    const isAuction = draft.entryType === 'auction';
    if (isAuction && (draft.itemType || 'vehicle') !== 'vehicle') throw new Error('Na dražbo lahko daste samo vozilo.');
    if (isAuction && !draft.sellerContract) throw new Error('Pred objavo dražbe podpišite zavezo k prodaji.');
    if (!user) throw new Error('Sign in is required to publish a listing.');

    const itemType = draft.itemType || 'vehicle';
    const navtikaCategories = ['colni', 'jadrnice', 'gumenjaki', 'jet-ski', 'izvenkrmni-motorji'];
    const isNavtikaListing = navtikaCategories.includes(draft.category);
    const requiredByType = {
        vehicle: isNavtikaListing ? ['priceEur', 'make', 'fuel', 'lengthM'] : ['priceEur', 'make', 'model', 'fuel'],
        part: ['priceEur', 'partType', 'vehicleCategory'],
        tire: ['priceEur', 'tireSize', 'tireSeason', 'vehicleCategory'],
        oprema: ['priceEur', 'equipmentType', 'vehicleCategory'],
    };
    const missing = (requiredByType[itemType] || requiredByType.vehicle).filter(k => !draft[k]&&!(k==='priceEur'&&draft.callForPrice));
    if (missing.length) throw new Error(`Missing key fields: ${missing.join(', ')}.`);

    // Build the title
    let title = itemType === 'tire'
        ? `${draft.brand || ''} ${draft.tireSize || ''}`.trim() || 'Pnevmatike'
        : itemType === 'part'
            ? `${draft.brand || ''} ${draft.partTypeLabel || draft.partType || ''}`.trim() || 'Avtodel'
            : itemType === 'oprema'
                ? `${draft.brand || ''} ${draft.equipmentTypeLabel || draft.equipmentType || ''}`.trim() || 'Moto oprema'
                : `${draft.make || ''} ${draft.model || ''} ${draft.variant || ''}`.trim();

    // Short real model names (e.g. VW ID.3) need context, not arbitrary padding.
    if (title.length < 10 && draft.year) title += ' ' + draft.year;
    if (title.length < 10) title += ' · ' + (draft.category || draft.vehicleCategory || itemType);
    title = checkedText(title,10,120,'Naslov');
    checkedText(draft.description,30,5000,'Opis');
    if (draft.contact?.showPhone && !/^\+?[0-9 ()/-]+$/.test(draft.contact.phone || '')) throw new Error('Telefon (7–15)');
    if (draft.contact?.showPhone && !/^\d{7,15}$/.test(draft.contact.phone.replace(/\D/g,''))) throw new Error('Telefon (7–15)');
    const requestId = draft._requestId ||= crypto.randomUUID();
    const [exteriorUrls, interiorUrls] = await Promise.all([
        exteriorFiles.length > 0 ? uploadImages(exteriorFiles, user.id, requestId) : Promise.resolve([]),
        interiorFiles.length > 0 ? uploadImages(interiorFiles, user.id, requestId) : Promise.resolve([]),
    ]);

    const coverIndex = draft.coverIndex || 0;
    const allImageUrls = [...exteriorUrls, ...interiorUrls];

    // All extra fields go into data — rendered via normalizeListingRow
    const data = {
        itemType,
        vin: draft.vin || '',
        vehicleCategory: draft.vehicleCategory || (itemType === 'vehicle' ? (draft.category || 'avto') : ''),
        category: itemType === 'vehicle' ? (draft.category || 'avto') : (draft.vehicleCategory || 'avto'),
        subcategory: draft.subcategory || '',
        bodyType: draft.bodyType || draft.subcategory || '',
        listingType: draft.listingType === 'rental' ? 'rental' : 'sale',
        isRental: draft.listingType === 'rental',
        rentalPricing: draft.listingType === 'rental' ? {
            perDay: Number(draft.rentalPricing?.perDay) || null,
            perWeek: Number(draft.rentalPricing?.perWeek) || null,
            deposit: Number(draft.rentalPricing?.deposit) || null,
            minDays: Number(draft.rentalPricing?.minDays) || null,
        } : null,
        entryType: draft.entryType || 'classic',
        auctionDurationWeeks: draft.entryType === 'auction' ? (Number(draft.auctionDurationWeeks) || 1) : null,
        auctionType: draft.entryType === 'auction' ? normalizeAuctionType(draft.auctionType) : null,
        auctionBinding: draft.entryType === 'auction' ? !!draft.bindingContract : null,
        auctionCash: draft.entryType === 'auction' ? !!draft.cashAllowed : null,
        startPriceEur: draft.entryType === 'auction' ? (Number(draft.startPriceEur) || Number(draft.priceEur) || 0) : null,
        endsAt: null,
        make: draft.make || '',
        model: draft.model || '',
        variant: draft.variant || '',
        linija: draft.linija || '',
        mileageKm: Number(draft.mileageKm) || 0,
        color: draft.color || '',
        colorType: draft.colorType || 'solid',
        doorsCount: Number(draft.doorsCount) || 0,
        seatsCount: Number(draft.seatsCount) || 0,
        condition: draft.condition || 'Used',
        firstRegistration: draft.firstRegistration || '',
        registeredUntil: draft.registeredUntil || '',
        customMake: draft._customMake ? draft._customMake.trim() : null,
        customModel: draft._customModel ? draft._customModel.trim() : null,
        customVrsta: draft._customVrsta ? draft._customVrsta.trim() : null,
        engineHours: draft.engineHours !== '' && draft.engineHours != null ? (Number(draft.engineHours) || 0) : null,
        engineHoursUsed: draft.engineHoursUsed !== '' ? (Number(draft.engineHoursUsed) || 0) : null,
        specs: draft.specs && typeof draft.specs === 'object' && Object.keys(draft.specs).length ? draft.specs : null,
        lengthM: draft.lengthM ? Number(draft.lengthM) : null,
        beamM: draft.beamM ? Number(draft.beamM) : null,
        draughtM: draft.draughtM ? Number(draft.draughtM) : null,
        hullMaterial: draft.hullMaterial || '',
        engineCount: draft.engineCount ? Number(draft.engineCount) : null,
        driveSystem: draft.driveSystem || '',
        engineBrand: draft.engineBrand || '',
        maxSpeedKn: draft.maxSpeedKn ? Number(draft.maxSpeedKn) : null,
        fuelTankL: draft.fuelTankL ? Number(draft.fuelTankL) : null,
        waterTankL: draft.waterTankL ? Number(draft.waterTankL) : null,
        cabins: draft.cabins !== '' ? (Number(draft.cabins) || null) : null,
        berths: draft.berths !== '' ? (Number(draft.berths) || null) : null,
        fuel: draft.fuel || '',
        hybridType: draft.hybridType || null,
        transmission: draft.transmission || '',
        driveType: draft.driveType || '',
        engineCc: Number(draft.engineCc) || 0,
        engineConfig: draft.engineConfig || '',
        powerKw: Number(draft.powerKw) || 0,
        co2: Number(draft.co2) || 0,
        emissionClass: draft.emissionClass || '',
        fuelL100km: draft.fuelL100kmCombined ? Number(draft.fuelL100kmCombined) : null,
        fuelL100kmCity: draft.fuelL100kmCity ? Number(draft.fuelL100kmCity) : null,
        fuelL100kmHighway: draft.fuelL100kmHighway ? Number(draft.fuelL100kmHighway) : null,
        batteryKwh: draft.batteryKwh ? Number(draft.batteryKwh) : null,
        rangeKm: draft.rangeKm ? Number(draft.rangeKm) : null,
        batteryHealth: draft.batteryHealth ? Number(draft.batteryHealth) : null,
        consumptionKwh100: draft.consumptionKwh100 ? Number(draft.consumptionKwh100) : null,
        chargeAcKw: draft.chargeAcKw ? Number(draft.chargeAcKw) : null,
        chargeDcKw: draft.chargeDcKw ? Number(draft.chargeDcKw) : null,
        chargeTimeMinutes: draft.chargeTimeMinutes ? Number(draft.chargeTimeMinutes) : null,
        connectors: Array.isArray(draft.connectors) ? draft.connectors : [],
        connector: Array.isArray(draft.connectors) ? draft.connectors[0] || null : null,
        towingKg: draft.towingKg ? Number(draft.towingKg) : null,
        partGroup: draft.partGroup || '',
        partType: draft.partType || '',
        oemNumber: draft.oemNumber || '',
        brand: draft.brand || '',
        vehicleApplication: draft.vehicleApplication ? {
            make: draft.vehicleApplication.make || '',
            model: draft.vehicleApplication.model || '',
            yearFrom: draft.vehicleApplication.yearFrom || null,
            yearTo: draft.vehicleApplication.yearTo || null,
        } : null,
        equipmentGroup: draft.equipmentGroup || '',
        equipmentType: draft.equipmentType || '',
        equipmentSize: draft.equipmentSize || '',
        tireSize: draft.tireSize || '',
        tireWidth: Number(draft.tireWidth) || null,
        tireAspect: Number(draft.tireAspect) || null,
        tireRim: Number(draft.tireRim) || null,
        tireSeason: draft.tireSeason || '',
        treadDepthMm: draft.treadDepthMm ? Number(draft.treadDepthMm) : null,
        dotYear: draft.dotYear || '',
        tireCount: Number(draft.tireCount) || null,
        equipment: Array.isArray(draft.equipment)
            ? draft.equipment.filter(v => v && ALL_EQUIPMENT_VALUES.includes(v))
            : [],
        customEquipment: Array.isArray(draft.customEquipment)
            ? draft.customEquipment.filter(ce => ce && ce.value && ce.category)
            : [],
        customLinija: draft._customLinija ? draft._customLinija.trim() : null,
        exhaustBrand: draft.exhaustBrand || null,
        exhaustType: draft.exhaustType || null,
        images: { exterior: exteriorUrls, interior: interiorUrls },
        coverIndex,
        priceEur: draft.entryType === 'auction'
            ? (Number(draft.startPriceEur) || Number(draft.priceEur) || 0)
            : (Number(draft.priceEur) || 0),
        salePriceEur: draft.salePriceEur ? Number(draft.salePriceEur) : null,
        callForPrice: draft.callForPrice || false,
        priceNegotiable: draft.priceNegotiable || false,
        priceInclVat: draft.priceInclVat || false,
        leaseAvailable: draft.leaseAvailable || false,
        sellerType: draft.sellerType || 'private',
        leasingConditions: draft.leasingConditions || '',
        location: {
            country: draft.location?.country || '',
            region: draft.location?.region || '',
            lat: draft.location?.lat || null,
            lng: draft.location?.lng || null,
        },
        contact: {
            name: draft.contact?.name || user.user_metadata?.display_name || '',
            // An auction's phone is stored privately and given to the winner after the sale.
            ...(draft.contact?.showPhone === true || (isAuction && draft.contact?.phone) ? { phone: draft.contact.phone } : {}),
            showPhone: draft.contact?.showPhone === true,
            showEmail: false,
        },
        promotion: { tier: 'free' },
        authorId: user.id,
        authorName: user.user_metadata?.display_name || 'User',
        favoriteCount: 0,
        contactCount: 0,
        isPremium: false,
        // Legacy compat fields
        mileage: Number(draft.mileageKm) || 0,
        power: Number(draft.powerKw) || 0,
    };

    const listing = {
        platform: PLATFORM.id,
        itemType: ['part','tire'].includes(itemType)?'parts':itemType,
        title,
        description: draft.description || '',
        brand: draft.make || draft.brand || undefined,
        model: draft.model || undefined,
        year: Number(draft.year) || new Date().getFullYear(),
        price: data.priceEur,
        images: allImageUrls,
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
export async function getPartsListings() {
    const { data,error }=await supabase.from('listings').select('*').eq('platform',PLATFORM.id).eq('status','active').in('item_type',['parts','oprema']).order('created_at',{ascending:false}).limit(96);
    if(error)throw error;
    return [...(data||[]).map(normalizeListingRow),...SAMPLE_LISTINGS.filter(item=>['tire','part','oprema'].includes(item.itemType))];
}
export async function getRentalListings() {
    let all = [];
    try {
        all = await Promise.race([
            getListings(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 600))
        ]);
    } catch (e) {
        all = [];
    }
    let rentals = (all || []).filter(l =>
        (l.listingType === 'rental' || l.isRental === true) &&
        (l.status === undefined || l.status === 'active')
    );
    if (!rentals.length) {
        rentals = (SAMPLE_LISTINGS || []).filter(l =>
            (l.listingType === 'rental' || l.isRental === true) &&
            (l.status === undefined || l.status === 'active')
        );
    }
    return rentals;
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
export function formatPrice(val, callForPrice) {
    if (callForPrice) return 'Pokličite za ceno';
    let num = typeof val === 'number' ? val : parseFloat(String(val).replace(/[^0-9.]/g, ''));
    if (isNaN(num) || num <= 0) return 'Pokličite za ceno';
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always', style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(num);
}

export function formatMileage(km) {
    return new Intl.NumberFormat('sl-SI', { useGrouping: 'always' }).format(Math.round(Number(km))) + ' km';
}
