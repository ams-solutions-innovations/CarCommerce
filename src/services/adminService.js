// ═══════════════════════════════════════════════════════════════════════════════
// Admin Service — Carcommerce (Supabase)
// All operations require the logged-in user to have is_admin = true in profiles.
// ═══════════════════════════════════════════════════════════════════════════════

import { supabase } from '../lib/supabase.js';
import { api } from '../lib/apiClient.js';
import { bundledCatalog, catalogChanges, forgetCatalogChanges } from '../data/brandFiles.js';
import { LIST_CATEGORIES, mergeCatalog, trimOf, variantsOf } from '../data/catalogMerge.js';
import { normalizeCatalogProduct } from './catalogService.js';
import { IMPORT_CATEGORIES, categoryOf, planTaxonomyImport } from './taxonomyImport.js';

// An administrator must see a failed read or write, never an empty success.
function must({ data, error }) {
    if (error) throw error;
    return data;
}
/** A write hidden by row security reports no error, only no rows. */
function mustChange(result) {
    const data = must(result);
    if (!data?.length) throw new Error('Zapis ne obstaja več ali ga ni dovoljeno spremeniti.');
    return data;
}

// ── Admin guard ───────────────────────────────────────────────────────────────

export async function checkAdminRole(uid) {
    if (!uid) return false;
    try {
        const { data } = await supabase.from('profiles').select('is_admin, prefs').eq('id', uid).single();
        return !!(data?.is_admin || data?.prefs?.role === 'moderator');
    } catch { return false; }
}

export async function getUserRole(uid) {
    if (!uid) return null;
    try {
        const { data } = await supabase.from('profiles').select('is_admin, prefs').eq('id', uid).single();
        if (!data) return 'user';
        if (data.is_admin) return 'admin';
        return data.prefs?.role || 'user';
    } catch { return null; }
}

// ── Audit log ─────────────────────────────────────────────────────────────────

export async function addAuditLog(adminUid, adminName, action, target, details = {}) {
    try {
        // The database takes the administrator from the verified session.
        const { error } = await supabase.rpc('log_admin_action', { p_action: action, p_target: String(target ?? ''), p_details: details });
        if (error) throw error;
        return true;
    } catch (e) { console.warn('[Admin] AuditLog write failed:', e); return false; }
}

export async function getAuditLogs(limitN = 100) {
    // Display the decision fields assigned by the transaction. The full
    // private audit log must never be readable through the browser.
    const { data, error } = await supabase.from('reports')
        .select('id,target_type,target_id,status,decided_by,decided_at')
        .not('decided_at', 'is', null).order('decided_at', { ascending: false }).limit(limitN);
    if (error) throw error;
    return (data || []).map(row => ({
        createdAt: row.decided_at, adminUid: row.decided_by,
        action: row.status === 'dismissed' ? 'report.dismiss' : row.target_type === 'user' ? 'report.pause24h' : 'report.remove',
        target: row.target_id, details: { reportId: row.id, targetType: row.target_type },
    }));
}

// ── Dashboard stats ───────────────────────────────────────────────────────────

export async function getDashboardStats() {
    const start = new Date();
    start.setHours(0,0,0,0);
    const count = table => supabase.from(table).select('id', { count:'exact', head:true });
    const results = await Promise.all([
        count('listings'), count('profiles'), count('listings').eq('status','active'),
        count('listings').gte('created_at',start.toISOString()),
        count('reports').eq('status','open'),
        count('reports').eq('status','open').eq('automatic',true),
        count('reports').eq('status','open').eq('target_type','user'),
    ]);
    const [totalListings,totalUsers,activeCount,newToday,pendingCount,signals,sellers] =
        results.map(r => r.error ? '—' : r.count ?? '—');
    return { totalListings,totalUsers,activeCount,newToday,pendingCount,signals,sellers };
}

function listingRow(r) {
    return { id:r.id, title:r.title, promotion:r.promotion, make:r.brand, model:r.model, price:r.price, year:r.year,
        authorId:r.owner_id, status:r.status, createdAt:r.created_at, category:r.platform,
        variant:r.data?.variant, fuel:r.data?.fuel, mileageKm:r.data?.mileageKm ?? r.data?.mileage,
        image:(Array.isArray(r.images) ? r.images[0] : null) || r.data?.images?.exterior?.[0] || '' };
}

export async function getRecentListings(limitN = 10) {
    const { data,error } = await supabase.from('listings').select('*').order('created_at', { ascending:false }).limit(limitN);
    if (error) throw error;
    return data.map(listingRow);
}

// ── Listings management ───────────────────────────────────────────────────────

export async function getAllListings(filters = {}, limitN = 50, lastDoc = null) {
    const from = typeof lastDoc === 'number' ? lastDoc : 0;
    let q = supabase.from('listings').select('*').order('created_at', { ascending: false }).range(from, from + limitN - 1);
    if (filters.status) q = q.eq('status', filters.status);
    if (filters.category) q = q.eq('platform',filters.category);
    const { data,error } = await q;
    if (error) throw error;
    const docs = data.map(listingRow);
    return { docs, lastDoc: from + docs.length };
}

export async function adminUpdateListingStatus(listingId, status) {
    const { error } = await supabase.from('listings').update({ status }).eq('id',listingId).select('id').single();
    if (error) throw error;
}

export async function adminDeleteListing(listingId) {
    const { error } = await supabase.from('listings').delete().eq('id',listingId).select('id').single();
    if (error) throw error;
}

export async function getFeaturedListings() {
    return must(await supabase.from('listings').select('*').in('promotion->>tier', ['homepage', 'sponsored'])
        .order('updated_at', { ascending: false }).limit(200)).map(listingRow);
}

export async function adminSetFeatured(listingId, tier, durationDays) {
    const row = must(await supabase.from('listings').select('promotion').eq('id', listingId).single());
    const now = new Date();
    const promotion = { ...(row.promotion || {}), tier, activatedAt: now.toISOString(),
        expiresAt: tier === 'free' ? null : new Date(now.getTime() + durationDays * 86400000).toISOString() };
    mustChange(await supabase.from('listings').update({ promotion }).eq('id', listingId).select('id'));
}

// ── Users management ──────────────────────────────────────────────────────────

export async function getAllUsers(limitN = 100, search = '') {
    let q = supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(limitN);
    // Characters with a meaning in the filter syntax cannot be part of the term.
    const term = search.replace(/[%_*,()"\\]/g, ' ').trim();
    if (term) q = q.or(`email.ilike.%${term}%,display_name.ilike.%${term}%`);
    return must(await q).map(r => ({ id: r.id, uid: r.id, email: r.email, displayName: r.display_name, createdAt:r.created_at,
        role:r.is_admin ? 'admin' : r.prefs?.role === 'moderator' ? 'moderator' : 'user' }));
}

// ── Businesses ────────────────────────────────────────────────────────────────

export async function getBusinessesForReview(verified = false) {
    const { data, error, count } = await supabase.from('businesses')
        .select('id,owner_id,platform,name,role,tier,data,created_at,updated_at,profiles(email,display_name)', { count: 'exact' })
        .eq('tier', verified ? 'verified' : 'unverified')
        .order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    const rows = (data || []).map(r => ({
        id: r.id, platform: r.platform, name: r.name, role: r.role, tier: r.tier,
        taxId: r.data?.taxId || '', address: r.data?.contact?.address || '',
        phone: r.data?.contact?.phone || '', website: r.data?.website || '',
        ownerName: r.profiles?.display_name || '', ownerEmail: r.profiles?.email || '',
        createdAt: r.created_at, updatedAt: r.updated_at,
    }));
    return { rows, total: count ?? rows.length };
}

/** Changes the tier only if the business is still exactly as the administrator saw it. */
export async function setBusinessVerified(business, verified) {
    const tier = verified ? 'verified' : 'unverified';
    const { data, error } = await supabase.from('businesses').update({ tier })
        .eq('id', business.id).eq('updated_at', business.updatedAt).select('id');
    if (error) throw error;
    if (!data?.length) throw new Error('Podatki podjetja so se medtem spremenili. Preverite jih znova.');
    return addAuditLog(null, null, verified ? 'BUSINESS_VERIFIED' : 'BUSINESS_UNVERIFIED', business.id,
        { name: business.name, taxId: business.taxId });
}

// ── Vehicle and brand lists ───────────────────────────────────────────────────
// The bundled files stay as they are. Every change is a row that the portals
// merge in (src/data/brandFiles.js), so it is live without a new release.

export async function getAdminCatalog(category) {
    forgetCatalogChanges(category);
    const [base, entries] = await Promise.all([bundledCatalog(category), catalogChanges(category)]);
    return { base, merged: mergeCatalog(base, entries, category) };
}

const entryRow = (category, [brand, model = '', variant = '', specs = {}, hidden = false]) =>
    ({ category, brand, model, variant, specs, hidden });

/** Each entry is [brand, model, variant, specs, hidden]. */
export async function saveCatalogEntries(category, entries) {
    for (let i = 0; i < entries.length; i += 500) {
        must(await supabase.from('vehicle_catalog').upsert(
            entries.slice(i, i + 500).map(entry => entryRow(category, entry)), { onConflict: 'category,brand,model,variant' }));
    }
    forgetCatalogChanges(category);
}

function inBase(base, category, brand, model, variant) {
    if (LIST_CATEGORIES.includes(category)) return base.includes(brand);
    if (!Object.hasOwn(base, brand)) return false;
    if (!model) return true;
    if (category === 'linije') return base[brand].includes(model);
    if (!Object.hasOwn(base[brand], model)) return false;
    return !variant || variantsOf(base[brand][model]).some(v => trimOf(v) === variant);
}

/** Removes a brand, model or variant together with everything below it. */
export async function removeCatalogEntry(category, brand, model = '', variant = '') {
    const base = await bundledCatalog(category);
    const bundled = inBase(base, category, brand, model, variant);
    if (bundled) await saveCatalogEntries(category, [[brand, model, variant, {}, true]]);
    let q = supabase.from('vehicle_catalog').delete().eq('category', category).eq('brand', brand);
    if (model) q = q.eq('model', model);
    if (variant) q = q.eq('variant', variant);
    must(await (bundled ? q.eq('hidden', false) : q));
    forgetCatalogChanges(category);
}

// ── Excel/Bulk import ─────────────────────────────────────────────────────────

export async function prepareTaxonomyImport(rows) {
    const categories = [...new Set(rows.map(categoryOf))]
        .filter(category => IMPORT_CATEGORIES.includes(category));
    const catalogs = Object.fromEntries(await Promise.all(
        categories.map(async category => [category, (await getAdminCatalog(category)).merged])));
    return planTaxonomyImport(rows, catalogs);
}

export async function importTaxonomyRows(rows) {
    const plan = await prepareTaxonomyImport(rows);
    let imported = 0;
    for (const [category, entries] of plan.entries) {
        await saveCatalogEntries(category, [...entries.values()]);
        imported += entries.size;
    }
    if (imported) await addAuditLog(null, null, 'TAXONOMY_IMPORT', [...plan.entries.keys()].join(', '), { imported, skipped: plan.skipped, errors: plan.errors.length });
    return { imported, skipped: plan.skipped, errors: plan.errors };
}

/** Drops every change made for a category, back to the bundled list. */
export async function resetCatalog(category) {
    must(await supabase.from('vehicle_catalog').delete().eq('category', category));
    forgetCatalogChanges(category);
    await addAuditLog(null, null, 'TAXONOMY_RESET', category);
}

// ── Reports / Moderation ──────────────────────────────────────────────────────

export async function getReports({ status, platform, kind, page = 0 }) {
    const size = 20;
    let q = supabase.from('reports').select('*', {count:'exact'})
        .order('created_at',{ascending:false}).order('id').range(page*size,(page+1)*size-1);
    if (status) q = q.eq('status', status);
    if (platform) q = q.eq('platform', platform);
    if (kind === 'risk') q = q.eq('automatic', true);
    else if (kind) q = q.eq('target_type',kind).eq('automatic',false);
    const { data, error, count } = await q;
    if (error) throw error;
    const ids = [...new Set(data.map(r => r.listing_id).filter(Boolean))];
    const targets = new Map();
    if (ids.length) {
        const { data: listings, error: listingError } = await supabase.from('listings')
            .select('id,title,platform,description,owner_id').in('id', ids).eq('status', 'active');
        if (listingError) throw listingError;
        for (const listing of listings) targets.set(listing.id, listing);
    }
    const rows = data.map(r => {
        const listing = targets.get(r.listing_id);
        return {...r, listing:listing?.owner_id === r.seller_id ? listing : null};
    });
    return { rows, count, more:(page+1)*size<count };
}

export async function resolveReport(reportId, action) {
    if (!['remove', 'dismiss'].includes(action)) throw new Error('Neveljavna odločitev.');
    const status = action === 'remove' ? 'resolved' : 'dismissed';
    // One conditional write. The database handles takedown and audit atomically.
    const { data, error } = await supabase.from('reports').update({ status })
        .eq('id', reportId).eq('status', 'open')
        .select('id,status,decided_at,decided_by').single();
    if (error) throw error;
    if (data?.id !== reportId || data.status !== status || !data.decided_at || !data.decided_by) {
        throw new Error('Odločitev ni potrjena.');
    }
    return data;
}

// ── Site settings ─────────────────────────────────────────────────────────────

/** The portal home page reads this too and must open without it. */
export async function getSiteSettings({ strict = false } = {}) {
    const { data, error } = await supabase.from('site_config').select('settings').eq('id', 'main').maybeSingle();
    if (error && strict) throw error;
    return { ...(data?.settings || {}), heroBackgroundUrl: data?.settings?.heroBackgroundUrl || '' };
}

export async function updateSiteSettings(changes) {
    const current = must(await supabase.from('site_config').select('settings').eq('id', 'main').maybeSingle());
    mustChange(await supabase.from('site_config').upsert({ id: 'main', settings: { ...(current?.settings || {}), ...changes },
        updated_at: new Date().toISOString() }, { onConflict: 'id' }).select('id'));
}

export async function uploadSiteHeroImage(file) {
    if (!file || !file.type.startsWith('image/')) throw new Error('Izberite slikovno datoteko.');
    if (file.size > 8 * 1024 * 1024) throw new Error('Slika je prevelika. Največja dovoljena velikost je 8 MB.');
    const extension = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `hero/autohub-${Date.now()}.${extension}`;
    const { error } = await supabase.storage.from('site-assets').upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' });
    if (error) throw new Error(error.message);
    return supabase.storage.from('site-assets').getPublicUrl(path).data.publicUrl;
}

// ── SEO Management ────────────────────────────────────────────────────────────

export async function getSeoPages(limitN = 200) {
    return must(await supabase.from('seo_pages').select('*').order('slug').limit(limitN))
        .map(r => ({ slug: r.slug, metaTitle: r.meta_title, metaDescription: r.meta_description, updatedAt: r.updated_at }));
}

export async function upsertSeoPage(slug, { metaTitle, metaDescription }) {
    must(await supabase.from('seo_pages').upsert({ slug, meta_title: metaTitle, meta_description: metaDescription }, { onConflict: 'slug' }));
}

export async function deleteSeoPage(slug) {
    mustChange(await supabase.from('seo_pages').delete().eq('slug', slug).select('slug'));
}

// ── Analytics ─────────────────────────────────────────────────────────────────

export async function getTopBrands(limitN = 10) {
    const data = must(await supabase.from('listings').select('brand').eq('status', 'active').limit(1000));
    const counts = Object.create(null);
    (data || []).forEach(r => { const b = r.brand || 'Neznano'; counts[b] = (counts[b] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, limitN).map(([name, count]) => ({ name, count }));
}

export async function getListingsByDay(days = 14) {
    const since = new Date(); since.setDate(since.getDate() - days);
    const data = must(await supabase.from('listings').select('created_at').gte('created_at', since.toISOString()).order('created_at', { ascending: false }).limit(1000));
    const byDay = {};
    (data || []).forEach(r => { const key = r.created_at.slice(0, 10); byDay[key] = (byDay[key] || 0) + 1; });
    const result = [];
    for (let i = days - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const key = d.toISOString().slice(0, 10); result.push({ date: key, count: byDay[key] || 0 }); }
    return result;
}

// ── Payments ──────────────────────────────────────────────────────────────────

/** Everything the payment provider confirmed: listing fees and auction payments. */
export async function getPayments(limitN = 200) {
    const [listings, auctions] = await Promise.all([
        supabase.from('listings').select('id,title,paid_amount,payment_ref,updated_at').gt('paid_amount', 0).order('updated_at', { ascending: false }).limit(limitN),
        supabase.from('auction_payments').select('id,auction_id,price_amount,premium_amount,currency,status,payment_intent_id,created_at,paid_at').order('created_at', { ascending: false }).limit(limitN),
    ]);
    return [
        ...must(listings).map(r => ({ kind: 'Oglas', label: r.title, amount: Number(r.paid_amount), status: 'paid', ref: r.payment_ref, at: r.updated_at })),
        ...must(auctions).map(r => ({ kind: 'Dražba', label: r.auction_id, amount: Number(r.price_amount || 0) + Number(r.premium_amount || 0), status: r.status, ref: r.payment_intent_id, at: r.paid_at || r.created_at })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at));
}

// ── Automatic price collection: approved shops ────────────────────────────────

export function canonicalDomain(input) {
    return String(input || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
}

/** What is wrong with the entered source, or an empty string. The database checks the same. */
export function scrapingSourceProblem(data) {
    if (!/^(?=.{4,200}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(data.domain)) return 'Vnesite domeno, na primer trgovina.si.';
    if (data.sourceUrl) {
        let url;
        try { url = new URL(data.sourceUrl); } catch { return 'Naslov vira ni veljaven.'; }
        if (url.protocol !== 'https:' || url.port || url.username || url.hash) return 'Naslov vira mora biti navaden naslov https://';
        if (url.hostname !== data.domain && !url.hostname.endsWith('.' + data.domain)) return `Naslov vira mora biti na domeni ${data.domain}.`;
    }
    const between = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
    if (!between(data.maxItems, 1, 20000)) return 'Največ izdelkov: vnesite število od 1 do 20000.';
    if (!between(data.maxPages, 1, 5000)) return 'Največ strani: vnesite število od 1 do 5000.';
    if (!between(data.delayMs, 1000, 60000)) return 'Premor: vnesite cele sekunde od 1 do 60.';
    return '';
}

const scrapingRow = data => ({
    domain: canonicalDomain(data.domain), name: data.name || '', kind: data.kind, source_url: data.sourceUrl ? new URL(data.sourceUrl).href : '',
    url_contains: data.urlContains || '', category: data.category, vehicle_category: data.vehicleCategory, permission_note: data.permissionNote || '',
    max_items: data.maxItems, max_pages: data.maxPages, delay_ms: data.delayMs, use_images: data.useImages, status: data.status,
});
const sourceError = result => (result.error?.code === '23505' ? { ...result, error: new Error('Ta domena je že na seznamu.') } : result);

export async function getScrapingSources() {
    return must(await supabase.from('scraping_sources').select('*').order('domain'))
        .map(r => ({ ...r, permissionNote: r.permission_note, lastScrapedAt: r.last_scraped_at }));
}

export async function getScrapingRuns(limitN = 30) {
    return must(await supabase.from('scraping_runs').select('id,source_id,domain,trigger,status,error,counters,started_at,finished_at')
        .order('started_at', { ascending: false }).limit(limitN));
}

export async function createScrapingSource(data) {
    return must(sourceError(await supabase.from('scraping_sources').insert(scrapingRow(data)).select('id').single())).id;
}

export async function updateScrapingSource(source, data) {
    const row = scrapingRow(data);
    // Another address needs a new approval. Taking a large shop's offers off the
    // page can take longer than an ordinary request may, so it goes first.
    if (source.approved && ['domain', 'kind', 'source_url'].some(key => row[key] !== source[key])) await manageScrapingSource(source.id, 'revoke');
    mustChange(sourceError(await supabase.from('scraping_sources').update(row).eq('id', source.id).select('id')));
}

/** action: approve, revoke or delete */
export async function manageScrapingSource(id, action) {
    must(await supabase.rpc('manage_scraping_source', { p_source: id, p_action: action }));
}

export const getScrapingStatus = () => api.get('/api/admin/scrape');
export const runScrapingSource = id => api.post(`/api/admin/scrape/${encodeURIComponent(id)}`);
export const previewScrapingSource = id => api.post(`/api/admin/scrape/${encodeURIComponent(id)}/preview`);

// ── Price-comparison catalog ───────────────────────────────────────────────────

// Collected offers, the lowest price and the offer count are added by the database.
function catalogRow(data) {
    return { item_type: data.itemType || 'part', vehicle_category: data.vehicleCategory || 'avto', title: (data.title || '').trim(),
        brand: (data.brand || '').trim(), image_url: data.imageUrl || '', attributes: data.attributes || {}, offers: data.offers || [], status: data.status || 'active' };
}

export async function getCatalogProductsAdmin({ q = '', origin = '', limit = 50 } = {}) {
    let query = supabase.from('parts_catalog').select('*', { count: 'exact' });
    for (const term of q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8)) query = query.like('search_text', `%${term.replace(/[\\%_]/g, '\\$&')}%`);
    if (origin) query = query.eq('ingest_source', origin);
    const result = await query.order('updated_at', { ascending: false }).order('id').limit(limit);
    const products = must(result).map(row => { const product = normalizeCatalogProduct(row); return { ...product, lowestPrice: product.lowest_price }; });
    return { products, total: result.count ?? products.length };
}

export async function createCatalogProduct(data) {
    return must(await supabase.from('parts_catalog').insert(catalogRow(data)).select('id').single()).id;
}

export async function updateCatalogProduct(id, data) {
    mustChange(await supabase.from('parts_catalog').update(catalogRow(data)).eq('id', id).select('id'));
}

export async function deleteCatalogProduct(id) {
    mustChange(await supabase.from('parts_catalog').delete().eq('id', id).select('id'));
}

// ── Taxonomy Proposals ────────────────────────────────────────────────────────

export async function getTaxonomyProposals({ status = null } = {}) {
    let q = supabase.from('taxonomy_proposals').select('*').order('created_at', { ascending: false }).limit(200);
    if (status) q = q.eq('status', status);
    return must(await q).map(r => ({ ...r.payload, id: r.id, status: r.status, createdAt: r.created_at }));
}

const ENGINE_CATEGORIES = ['izvenkrmni-motorji', 'izvenkrmni_motorji'];

/** Adds the approved name to the list that the portal offers, then closes the proposal. */
export async function approveTaxonomyProposal(proposal, editedValue = null) {
    const value = (editedValue || proposal.value || '').trim();
    const brand = proposal.type === 'make' ? value : proposal.brand;
    if (!value || !brand) throw new Error('Predlog nima znamke ali vrednosti.');
    if (proposal.type === 'linija') await saveCatalogEntries('linije', [[brand, value]]);
    if (['make', 'model'].includes(proposal.type)) {
        const category = ENGINE_CATEGORIES.includes(proposal.category) ? 'izvenkrmni' : 'plovila';
        await saveCatalogEntries(category, [[brand], ...(proposal.type === 'model' ? [[brand, value]] : [])]);
    }
    const { id, status: _status, createdAt: _createdAt, ...payload } = proposal;
    mustChange(await supabase.from('taxonomy_proposals')
        .update({ status: 'approved', payload: { ...payload, value, ...(proposal.type === 'make' && { brand }) } })
        .eq('id', id).eq('status', 'pending').select('id'));
}

export async function rejectTaxonomyProposal(id) {
    mustChange(await supabase.from('taxonomy_proposals').update({ status: 'rejected' }).eq('id', id).eq('status', 'pending').select('id'));
}

export async function getApprovedProposalsForBrand(brand) {
    if (!brand) return [];
    const { data } = await supabase.from('taxonomy_proposals').select('*').eq('status', 'approved').contains('payload', { brand });
    return (data || []).map(r => ({ id: r.id, ...r.payload }));
}

// ── Auctions ──────────────────────────────────────────────────────────────────

// Reading and both actions are database functions for administrators with MFA;
// the database checks that and writes the audit log.
export async function getAdminAuctions() {
    return must(await supabase.rpc('admin_auctions')) || [];
}

export async function cancelAdminAuction(auctionId, reason) {
    return must(await supabase.rpc('admin_cancel_auction', { p_auction: auctionId, p_reason: reason }));
}

export async function closeAdminAuction(auctionId) {
    return must(await supabase.rpc('admin_close_auction', { p_auction: auctionId }));
}

export async function getAdminAuctionBids(auctionId) {
    return must(await supabase.from('bids').select('id,bidder_id,amount,created_at').eq('auction_id', auctionId).order('created_at', { ascending: false }).limit(200));
}
