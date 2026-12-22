// ═══════════════════════════════════════════════════════════════════════════════
// Admin Service — Carcommerce (Supabase)
// All operations require the logged-in user to have is_admin = true in profiles.
// ═══════════════════════════════════════════════════════════════════════════════

import { supabase } from '../lib/supabase.js';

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
        target: row.target_id, details: { reportId: row.id },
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
        authorId:r.owner_id, status:r.status, createdAt:r.created_at, category:r.platform };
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

export async function adminSetFeatured(listingId, tier, durationDays) {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + durationDays);
    const { data: row } = await supabase.from('listings').select('promotion').eq('id', listingId).single();
    await supabase.from('listings').update({
        promotion: { ...(row?.promotion || {}), tier, activatedAt: new Date().toISOString(), expiresAt: expiresAt.toISOString() },
        updated_at: new Date().toISOString(),
    }).eq('id', listingId);
}

// ── Users management ──────────────────────────────────────────────────────────

export async function getAllUsers(limitN = 100) {
    const { data } = await supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(limitN);
    return (data || []).map(r => ({ id: r.id, uid: r.id, email: r.email, displayName: r.display_name, createdAt:r.created_at,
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

export async function getUserListingsCount(uid) {
    try {
        const { count } = await supabase.from('listings').select('*', { count: 'exact', head: true }).eq('owner_id', uid);
        return count || 0;
    } catch { return 0; }
}

// ── Taxonomy: Brands ──────────────────────────────────────────────────────────

export async function getBrands(categoryFilter = null) {
    let q = supabase.from('brands').select('*');
    if (categoryFilter) q = q.eq('category', categoryFilter);
    const { data } = await q;
    return (data || []).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

export async function createBrand(data) {
    const { data: row, error } = await supabase.from('brands').insert({ name: data.name.trim(), slug: data.slug || slugify(data.name), category: data.category || 'avto', logo_url: data.logoUrl || '' }).select('id').single();
    if (error) throw new Error(error.message);
    return row.id;
}

export async function updateBrand(id, data) {
    await supabase.from('brands').update({ ...data, updated_at: new Date().toISOString() }).eq('id', id);
}

export async function deleteBrand(id) {
    await supabase.from('brands').delete().eq('id', id);
}

// ── Taxonomy: Models ──────────────────────────────────────────────────────────

export async function getModels(brandId = null) {
    let q = supabase.from('models').select('*');
    if (brandId) q = q.eq('brand_id', brandId);
    const { data } = await q;
    return (data || []).sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

export async function createModel(data) {
    const { data: row, error } = await supabase.from('models').insert({ name: data.name.trim(), slug: data.slug || slugify(data.name), brand_id: data.brandId, brand_name: data.brandName || '', category: data.category || 'avto', subcategory: data.subcategory || '' }).select('id').single();
    if (error) throw new Error(error.message);
    return row.id;
}

export async function updateModel(id, data) {
    await supabase.from('models').update({ ...data, updated_at: new Date().toISOString() }).eq('id', id);
}

export async function deleteModel(id) {
    await supabase.from('models').delete().eq('id', id);
}

// ── Excel/Bulk import ─────────────────────────────────────────────────────────

const ALLOWED_FUEL_TYPES    = ['Petrol','Diesel','Electric','Hybrid','Plug-in Hybrid','LPG','CNG','Hydrogen','Steam'];
const ALLOWED_ENGINE_TYPES  = ['4-stroke','2-stroke','Electric','Rotary'];
const ALLOWED_ENGINE_CONFIGS = ['Single','Parallel Twin','V-Twin','Triple','Inline-4','Boxer','V4'];
const ALLOWED_MOTO_STROKE     = ['2T','4T','Električni','Wankel'];
const ALLOWED_MOTO_DRIVETRAIN = ['veriga','zobati jermen','jekleni jermen','kardan'];

function validateTrimSpecs(row, rowLabel) {
    const errs = [];
    const specs = {};
    const navCat = (row.category || '').toLowerCase();
    if (navCat === 'plovila') {
        if (row.vrsta) specs.vrsta = String(row.vrsta);
        if (row.kategorija) specs.kategorija = String(row.kategorija);
        return { valid: true, specs, errors: errs };
    }
    if (navCat === 'izvenkrmni') {
        if (row.horsepower_km !== '' && row.horsepower_km != null) {
            const km = parseInt(row.horsepower_km, 10);
            if (isNaN(km) || km < 1 || km > 2000) errs.push(`${rowLabel}: KM "${row.horsepower_km}" mora biti celo število 1–2000 (ali prazno)`);
            else specs.horsepower_km = km;
        }
        return { valid: errs.length === 0, specs, errors: errs };
    }
    if ((row.category || '').toLowerCase() === 'moto') {
        if (row.displacement_cc !== '' && row.displacement_cc != null) {
            const cc = parseInt(row.displacement_cc, 10);
            if (isNaN(cc) || cc < 50 || cc > 3000) errs.push(`${rowLabel}: prostornina "${row.displacement_cc}" mora biti 50–3000`);
            else specs.displacement_cc = cc;
        }
        if (row.stroke) { if (!ALLOWED_MOTO_STROKE.includes(row.stroke)) errs.push(`${rowLabel}: takt "${row.stroke}" ni veljaven`); else specs.stroke = row.stroke; }
        if (row.drivetrain) { if (!ALLOWED_MOTO_DRIVETRAIN.includes(row.drivetrain)) errs.push(`${rowLabel}: prenos "${row.drivetrain}" ni veljaven`); else specs.drivetrain = row.drivetrain; }
        if (row.engine_type) specs.engine_type = String(row.engine_type);
        if (row.engine_code) specs.engine_code = String(row.engine_code);
        if (row.cylinders) specs.cylinders = String(row.cylinders);
        if (row.cylinder_layout) specs.cylinder_layout = String(row.cylinder_layout);
        if (row.sub_type) specs.sub_type = String(row.sub_type);
        return { valid: errs.length === 0, specs, errors: errs };
    }
    if (row.engine_capacity_cc !== '' && row.engine_capacity_cc != null) {
        const cc = parseInt(row.engine_capacity_cc, 10);
        if (isNaN(cc) || cc < 50 || cc > 10000) errs.push(`${rowLabel}: engine_capacity_cc must be 50–10000`);
        else specs.engine_capacity_cc = cc;
    }
    if (row.fuel_type) { if (!ALLOWED_FUEL_TYPES.includes(row.fuel_type)) errs.push(`${rowLabel}: fuel_type "${row.fuel_type}" not allowed`); else specs.fuel_type = row.fuel_type; }
    const parseC = (val, label) => { if (val === '' || val == null) return null; const f = parseFloat(val); if (isNaN(f) || f < 0.1 || f > 99.9) { errs.push(`${rowLabel}: ${label} must be 0.1–99.9`); return undefined; } return f; };
    ['fuel_consumption_city','fuel_consumption_highway','fuel_consumption_combined','fuel_consumption'].forEach(k => { const v = parseC(row[k], k); if (v !== undefined && v !== null) specs[k] = v; });
    if (row.electric_range_km !== '' && row.electric_range_km != null) { const r = parseInt(row.electric_range_km, 10); if (isNaN(r) || r < 1 || r > 2000) errs.push(`${rowLabel}: electric_range_km must be 1–2000`); else specs.electric_range_km = r; }
    if (row.engine_type) { if (!ALLOWED_ENGINE_TYPES.includes(row.engine_type)) errs.push(`${rowLabel}: engine_type not allowed`); else specs.engine_type = row.engine_type; }
    if (row.engine_configuration) { if (!ALLOWED_ENGINE_CONFIGS.includes(row.engine_configuration)) errs.push(`${rowLabel}: engine_configuration not allowed`); else specs.engine_configuration = row.engine_configuration; }
    if (row.capacity) { if (String(row.capacity).length > 20) errs.push(`${rowLabel}: capacity exceeds 20 chars`); else specs.capacity = String(row.capacity); }
    return { valid: errs.length === 0, specs, errors: errs };
}

export async function importTaxonomyRows(rows, adminUid, adminName) {
    const report = { imported: 0, skipped: 0, errors: [] };
    const existingBrands = await getBrands();
    const existingModels = await getModels();
    const brandMap = new Map(existingBrands.map(b => [normalize(b.name + '|' + b.category), b]));
    const modelMap = new Map(existingModels.map(m => [normalize(m.name + '|' + (m.brand_id || m.brandId)), m]));

    for (const row of rows) {
        try {
            const cat = (row.category || 'avto').trim().toLowerCase();
            const brandName = (row.brand || '').trim();
            const modelName = (row.model || '').trim();
            if (!brandName) { report.errors.push(`Vrstica brez znamke: ${JSON.stringify(row)}`); continue; }

            const brandKey = normalize(brandName + '|' + cat);
            let brand = brandMap.get(brandKey);
            if (!brand) {
                const id = await createBrand({ name: brandName, category: cat });
                brand = { id, name: brandName, category: cat };
                brandMap.set(brandKey, brand);
                report.imported++;
            }

            if (modelName) {
                const modelKey = normalize(modelName + '|' + brand.id);
                if (!modelMap.has(modelKey)) {
                    const id = await createModel({ name: modelName, brandId: brand.id, brandName, category: cat });
                    modelMap.set(modelKey, { id });
                    report.imported++;
                }
            }

            if (modelName && row.variant) {
                const trimName = String(row.variant).trim();
                if (trimName) {
                    const rowLabel = `${brandName} / ${modelName} / ${trimName}`;
                    const { valid, specs, errors: specErrors } = validateTrimSpecs(row, rowLabel);
                    specErrors.forEach(e => report.errors.push(e));
                    if (valid || Object.keys(specs).length === 0) {
                        const variantObj = { trim: trimName, brand: brandName, model: modelName, category: cat, ...specs };
                        const { data: existing } = await supabase.from('taxonomy_import_log').select('id, specs').eq('category', cat).eq('brand', brandName).eq('model', modelName).eq('trim', trimName).maybeSingle();
                        if (existing) {
                            const merged = { ...existing.specs, ...variantObj };
                            if (JSON.stringify(existing.specs) !== JSON.stringify(merged)) {
                                await supabase.from('taxonomy_import_log').update({ specs: merged, updated_at: new Date().toISOString(), updated_by: adminUid }).eq('id', existing.id);
                                report.imported++;
                            } else { report.skipped++; }
                        } else {
                            await supabase.from('taxonomy_import_log').insert({ ...variantObj, specs: variantObj, imported_by: adminUid });
                            report.imported++;
                        }
                    }
                }
            }
        } catch (e) { report.errors.push(`Napaka: ${e.message}`); }
    }
    await addAuditLog(adminUid, adminName, 'TAXONOMY_IMPORT', 'taxonomy', { imported: report.imported, skipped: report.skipped, errors: report.errors.length });
    return report;
}

export async function clearCarTaxonomy(adminUid, adminName) {
    await Promise.all([
        supabase.from('brands').delete().eq('category', 'avto'),
        supabase.from('models').delete().eq('category', 'avto'),
        supabase.from('taxonomy_import_log').delete().eq('category', 'avto'),
    ]);
    await addAuditLog(adminUid, adminName, 'TAXONOMY_CLEAR', 'taxonomy', { category: 'avto' });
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

const DEFAULT_SETTINGS = { packages: { free: { name: 'Brezplačni', price: 0, maxListings: 3, durationDays: 30 }, premium: { name: 'Premium', price: 9.99, maxListings: 20, durationDays: 60 }, dealer: { name: 'Dealer', price: 49.99, maxListings: 999, durationDays: 365 } }, maxImagesPerListing: 20, listingAutoExpireDays: 90, featuredPricePerDay: 2.99, maintenanceMode: false, allowGuestListings: false };

export async function getSiteSettings() {
    const { data } = await supabase.from('site_config').select('*').eq('id', 'main').maybeSingle();
    return { ...DEFAULT_SETTINGS, ...(data?.settings || {}), heroBackgroundUrl: data?.settings?.heroBackgroundUrl || '' };
}

export async function updateSiteSettings(settings) {
    await supabase.from('site_config').upsert({ id: 'main', settings, updated_at: new Date().toISOString() }, { onConflict: 'id' });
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

export async function getSeoPages(limitN = 100) {
    const { data } = await supabase.from('seo_pages').select('*').order('slug').limit(limitN);
    return data || [];
}

export async function upsertSeoPage(slug, pageData) {
    await supabase.from('seo_pages').upsert({ slug, ...pageData, updated_at: new Date().toISOString() }, { onConflict: 'slug' });
}

// ── Analytics ─────────────────────────────────────────────────────────────────

export async function getTopBrands(limitN = 10) {
    const { data } = await supabase.from('listings').select('brand').eq('status', 'active').limit(500);
    const counts = Object.create(null);
    (data || []).forEach(r => { const b = r.brand || 'Neznano'; counts[b] = (counts[b] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, limitN).map(([name, count]) => ({ name, count }));
}

export async function getListingsByDay(days = 14) {
    const since = new Date(); since.setDate(since.getDate() - days);
    const { data } = await supabase.from('listings').select('created_at').gte('created_at', since.toISOString()).order('created_at', { ascending: false }).limit(500);
    const byDay = {};
    (data || []).forEach(r => { const key = r.created_at.slice(0, 10); byDay[key] = (byDay[key] || 0) + 1; });
    const result = [];
    for (let i = days - 1; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const key = d.toISOString().slice(0, 10); result.push({ date: key, count: byDay[key] || 0 }); }
    return result;
}

export async function getSearchAnalytics(limitN = 20) {
    const { data } = await supabase.from('search_logs').select('*').order('count', { ascending: false }).limit(limitN);
    return data || [];
}

// ── Webscraping: approved sources ─────────────────────────────────────────────

function canonicalDomain(input) {
    let s = String(input || '').trim().toLowerCase();
    s = s.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0].split('?')[0].split('#')[0];
    return s;
}

export async function getScrapingSources() {
    const { data } = await supabase.from('scraping_sources').select('*');
    return (data || []).sort((a, b) => (a.domain || '').localeCompare(b.domain || ''));
}

export async function createScrapingSource(data) {
    const { data: row, error } = await supabase.from('scraping_sources').insert({ domain: canonicalDomain(data.domain), name: (data.name || '').trim(), base_url: (data.baseUrl || '').trim(), category: data.category || 'oboje', approved: !!data.approved, permission_note: (data.permissionNote || '').trim(), robots_allowed: data.robotsAllowed !== false, status: data.status || 'active' }).select('id').single();
    if (error) throw new Error(error.message);
    return row.id;
}

export async function updateScrapingSource(id, data) {
    const updates = { ...data, updated_at: new Date().toISOString() };
    if (data.domain) updates.domain = canonicalDomain(data.domain);
    await supabase.from('scraping_sources').update(updates).eq('id', id);
}

export async function deleteScrapingSource(id) {
    await supabase.from('scraping_sources').delete().eq('id', id);
}

export async function getApprovedScrapingDomains() {
    const { data } = await supabase.from('scraping_sources').select('domain').eq('approved', true);
    return (data || []).map(r => r.domain).filter(Boolean);
}

// ── Price-comparison catalog ───────────────────────────────────────────────────

function computeOfferStats(offers = []) {
    const prices = offers.map(o => Number(o.price)).filter(n => !isNaN(n));
    return { lowestPrice: prices.length ? Math.min(...prices) : null, offerCount: offers.length };
}

export async function getCatalogProductsAdmin() {
    const { data } = await supabase.from('parts_catalog').select('*').order('updated_at', { ascending: false });
    return data || [];
}

export async function createCatalogProduct(data) {
    const offers = Array.isArray(data.offers) ? data.offers : [];
    const stats = computeOfferStats(offers);
    const { data: row, error } = await supabase.from('parts_catalog').insert({ item_type: data.itemType || 'part', vehicle_category: data.vehicleCategory || 'avto', title: (data.title || '').trim(), brand: (data.brand || '').trim(), image_url: data.imageUrl || '', attributes: data.attributes || {}, offers, ...stats, status: data.status || 'active', ingest_source: 'manual' }).select('id').single();
    if (error) throw new Error(error.message);
    return row.id;
}

export async function updateCatalogProduct(id, data) {
    const updates = { ...data, updated_at: new Date().toISOString() };
    if (Array.isArray(data.offers)) Object.assign(updates, computeOfferStats(data.offers));
    await supabase.from('parts_catalog').update(updates).eq('id', id);
}

export async function deleteCatalogProduct(id) {
    await supabase.from('parts_catalog').delete().eq('id', id);
}

// ── Taxonomy Proposals ────────────────────────────────────────────────────────

export async function submitTaxonomyProposal({ type, brand, model = null, category = null, value, submittedBy }) {
    const trimmed = value.trim();
    if (!trimmed || !brand) throw new Error('Manjka vrednost ali znamka.');
    const { data, error } = await supabase.from('taxonomy_proposals').insert({ author_id: submittedBy || null, status: 'pending', payload: { type, brand, model, category, value: trimmed } }).select('id').single();
    if (error) throw new Error(error.message);
    return data.id;
}

export async function getTaxonomyProposals({ status = null, type = null } = {}) {
    let q = supabase.from('taxonomy_proposals').select('*').order('created_at', { ascending: false }).limit(200);
    if (status) q = q.eq('status', status);
    const { data } = await q;
    return (data || []).map(r => ({ id: r.id, status: r.status, createdAt: r.created_at, ...r.payload }));
}

export async function approveTaxonomyProposal(id, editedValue = null) {
    const updates = { status: 'approved' };
    if (editedValue) {
        const { data } = await supabase.from('taxonomy_proposals').select('payload').eq('id', id).single();
        updates.payload = { ...(data?.payload || {}), value: editedValue.trim() };
    }
    await supabase.from('taxonomy_proposals').update(updates).eq('id', id);
}

export async function rejectTaxonomyProposal(id) {
    await supabase.from('taxonomy_proposals').update({ status: 'rejected' }).eq('id', id);
}

export async function getApprovedProposalsForBrand(brand) {
    if (!brand) return [];
    const { data } = await supabase.from('taxonomy_proposals').select('*').eq('status', 'approved').contains('payload', { brand });
    return (data || []).map(r => ({ id: r.id, ...r.payload }));
}

// ── Auctions ──────────────────────────────────────────────────────────────────

export async function getAdminAuctions() {
    const { data } = await supabase.from('auctions').select('*').order('created_at', { ascending: false }).limit(200);
    return data || [];
}

export async function getAdminAuctionBids(listingId) {
    const { data } = await supabase.from('bids').select('*').eq('auction_id', listingId).order('created_at', { ascending: false });
    return data || [];
}


export async function getAuctionAlertsAdmin() {
    const { data } = await supabase.from('auction_alerts').select('*').order('created_at', { ascending: false }).limit(500);
    return data || [];
}


// ── Helpers ───────────────────────────────────────────────────────────────────

function slugify(str) {
    return str.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function normalize(str) { return str.toLowerCase().trim(); }
