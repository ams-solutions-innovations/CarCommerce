// ═══════════════════════════════════════════════════════════════════════════════
// Catalog service — Carcommerce
// Public read access to the Supabase price-comparison catalog (`parts_catalog`).
// Sample products appear only when ENV.useMockData is on.
// ═══════════════════════════════════════════════════════════════════════════════

import { supabase } from '../lib/supabase.js';
import { ENV } from '../lib/env.js';
import { SAMPLE_CATALOG } from '../data/sampleCatalog.js';

const COLUMNS = 'id,item_type,vehicle_category,title,brand,image_url,attributes,offers,lowest_price,offer_count,status,ingest_source,created_at,updated_at';
const OFFER_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
// PostgREST returns at most 1000 rows in one answer.
export const CATALOG_MAX_ROWS = 990;

export function isHttpsUrl(value) {
    try { return new URL(value).protocol === 'https:'; } catch { return false; }
}

function lowest(product) {
    const offers = Array.isArray(product.offers) ? product.offers : [];
    const prices = offers
        .filter(offer => offer.inStock !== false && (!offer.currency || offer.currency === 'EUR') && (!offer.url || isHttpsUrl(offer.url)))
        .map(offer => Number(offer.price)).filter(price => Number.isFinite(price) && price > 0);
    if (prices.length) return Math.min(...prices);
    if (offers.length) return null;
    const value = Number(product.lowestPrice ?? product.lowest_price);
    return Number.isFinite(value) && value > 0 ? value : null;
}

/** Collected offers carry their source and expire; manual ones do not. */
function isCurrent(offer, now = Date.now()) {
    if (!offer.sourceId) return true;
    const seen = Date.parse(offer.lastSeenAt);
    return Number.isFinite(seen) && now - seen < OFFER_MAX_AGE_MS;
}

export function normalizeCatalogProduct(row) {
    const data = row.data && typeof row.data === 'object' ? row.data : {};
    const product = {
        ...data, ...row,
        itemType: row.itemType ?? row.item_type ?? data.itemType,
        vehicleCategory: row.vehicleCategory ?? row.vehicle_category ?? data.vehicleCategory,
        imageUrl: row.imageUrl ?? row.image_url ?? data.imageUrl ?? '',
        ingestSource: row.ingestSource ?? row.ingest_source ?? 'manual',
        attributes: row.attributes || data.attributes || {},
    };
    product.offers = (Array.isArray(row.offers) ? row.offers : Array.isArray(data.offers) ? data.offers : [])
        .map(offer => ({
            ...offer,
            inStock: offer.inStock ?? offer.in_stock,
            lastSeenAt: offer.lastSeenAt ?? offer.last_seen_at,
            price: offer.price != null && Number.isFinite(Number(offer.price)) ? Number(offer.price) : null,
        }))
        .filter(offer => isCurrent(offer));
    // The stored lowest price may belong to an offer that has expired since.
    if (product.ingestSource === 'import' && !product.offers.length) product.lowest_price = product.lowestPrice = null;
    return product;
}

const isListed = product => product.status !== 'hidden' && (product.ingestSource !== 'import' || product.offers.length > 0);
const samples = () => (ENV.useMockData ? SAMPLE_CATALOG.map(normalizeCatalogProduct).filter(isListed) : []);
const missingTable = err => ENV.useMockData && (err?.code === 'PGRST205' || err?.code === '42P01');

const plain = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const contains = value => `%${value.replace(/[\\%_]/g, '\\$&')}%`;
export const compactCode = value => plain(value).replace(/[^a-z0-9]/g, '');

function visibleProducts(options) {
    return supabase.from('parts_catalog').select(COLUMNS, options).eq('status', 'active')
        .or('ingest_source.eq.manual,offer_count.gt.0');
}

/**
 * One page of products for the listing, filtered in the database. `matches` is
 * the page's own rule and is applied again, so both sides always agree.
 */
export async function searchCatalog(filters, { limit = 9, matches = () => true, signal } = {}) {
    const extra = samples().filter(matches);
    let query = visibleProducts({ count: 'exact' }).eq('vehicle_category', filters.category).eq('item_type', filters.itemType);
    const attribute = (name, value) => { if (value) query = query.eq(`attributes->>${name}`, String(value)); };
    for (const term of plain(filters.q).split(/\s+/).filter(Boolean).slice(0, 8)) query = query.like('search_text', contains(term));
    if (filters.brand) query = query.eq('brand', filters.brand);
    if (Number(filters.priceFrom) > 0) query = query.gte('lowest_price', Number(filters.priceFrom));
    if (Number(filters.priceTo) > 0) query = query.lte('lowest_price', Number(filters.priceTo));
    if (plain(filters.condition) === 'rabljeno') query = query.in('attributes->>condition', ['Rabljeno', 'rabljeno', 'used']);
    if (filters.itemType === 'tire') {
        for (const key of ['width', 'aspect', 'rim']) if (Number(filters[key]) > 0) query = query.eq(`tire_${key}`, Number(filters[key]));
        attribute('season', filters.season);
        attribute('wetGrip', filters.wetGrip);
        attribute('fuelEfficiency', filters.fuelEfficiency);
        attribute('snow3PMSF', filters.snow && 'true');
        attribute('xl', filters.xl && 'true');
        attribute('runFlat', filters.runFlat && 'true');
        if (Number(filters.noiseTo) > 0) query = query.lte('attributes->noiseDb', Number(filters.noiseTo));
        if (filters.mounting) query = query.contains('offers', JSON.stringify([{ mounting: true }]));
    } else {
        attribute('partGroup', filters.group);
        attribute('partType', filters.partType);
        if (compactCode(filters.oem)) query = query.like('search_text', contains(compactCode(filters.oem)));
    }
    if (filters.sort === 'newest') query = query.order('created_at', { ascending: false });
    else query = query.order('lowest_price', { ascending: filters.sort !== 'price-desc', nullsFirst: false });
    query = query.order('id').range(0, Math.min(limit, CATALOG_MAX_ROWS) - 1);
    if (signal) query = query.abortSignal(signal);

    const { data, count, error } = await query;
    if (error) {
        if (missingTable(error)) return { items: extra, total: extra.length };
        throw error;
    }
    const rows = Array.isArray(data) ? data : [];
    const items = rows.map(normalizeCatalogProduct).filter(product => isListed(product) && matches(product));
    const total = count == null ? items.length : Math.max(items.length, count - (rows.length - items.length));
    return { items: [...items, ...extra], total: total + extra.length };
}

/** Counts per group and the brands on offer in a vehicle category, or null. */
export async function getCatalogFacets(category) {
    const { data, error } = await supabase.rpc('catalog_facets', { p_category: category });
    return error || !Array.isArray(data?.counts) || !Array.isArray(data?.brands) ? null : data;
}

/** Products of one vehicle category, cheapest first (at most 990). */
export async function getCatalogProducts({ vehicleCategory } = {}) {
    let products = [];
    try {
        let query = visibleProducts();
        if (vehicleCategory) query = query.eq('vehicle_category', vehicleCategory);
        const { data, error } = await query.order('lowest_price', { nullsFirst: false }).order('id').limit(CATALOG_MAX_ROWS);
        if (error) throw error;
        products = (data || []).map(normalizeCatalogProduct).filter(isListed);
    } catch (err) {
        if (!missingTable(err)) throw err;
    }
    return [...products, ...samples().filter(p => !vehicleCategory || p.vehicleCategory === vehicleCategory)]
        .sort((a, b) => (lowest(a) ?? Infinity) - (lowest(b) ?? Infinity));
}

/** Up to `limit` products like this one: same tyre size or same part group. */
export async function getSimilarProducts(product, limit = 5) {
    const { attributes: a = {}, itemType, vehicleCategory } = product;
    const similar = other => other.itemType === itemType && other.vehicleCategory === vehicleCategory
        && (itemType === 'tire' ? !a.size || other.attributes.size === a.size : !a.partGroup || other.attributes.partGroup === a.partGroup);
    let query = visibleProducts().eq('vehicle_category', vehicleCategory).eq('item_type', itemType);
    if (itemType === 'tire' && a.size) query = query.eq('attributes->>size', a.size);
    if (itemType !== 'tire' && a.partGroup) query = query.eq('attributes->>partGroup', a.partGroup);
    const { data, error } = await query.order('lowest_price', { nullsFirst: false }).order('id').limit(limit);
    if (error && !missingTable(error)) throw error;
    return [...(data || []).map(normalizeCatalogProduct).filter(isListed), ...samples()].filter(similar);
}

// ── Get a single catalog product ──────────────────────────────────────────────
export async function getCatalogProductById(id) {
    const sample = samples().find(p => p.id === id);
    if (sample) return sample;

    const { data, error } = await supabase.from('parts_catalog').select(COLUMNS).eq('id', id).single();
    if (error) throw error;
    if (!data || data.status === 'hidden') throw new Error('Catalog product does not exist.');
    return normalizeCatalogProduct(data);
}

export function getLowestPrice(product) {
    return lowest(product);
}
