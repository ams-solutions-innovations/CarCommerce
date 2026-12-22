// businessService.js — Verified businesses for the directory, map, profiles and booking.
// Sample businesses are added only on the development server (ENV.useMockData).

import { supabase } from '../lib/supabase.js';
import { ENV } from '../lib/env.js';
import { mockBusinesses, serviceLabels } from '../data/businesses.js';
import { mockBusinessesNavtika } from '../data/businesses.navtika.js';
import { placeCoordinates } from '../data/places.js';
import { normalizeListingRow } from './listingService.js';
import { PLATFORM } from '../config/platform.js';

const COLUMNS = 'id,owner_id,name,role,tier,logo_url,cover_url,data';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const KNOWN_TYPES = ['dealer', 'service', 'vulcanizer', 'tuner', 'detailing', 'carwash'];

function must({ data, error }) {
    if (error) throw error;
    return Array.isArray(data) ? data : [];
}

function samples() {
    if (!ENV.useMockData) return [];
    return (PLATFORM.id === 'navtika' ? mockBusinessesNavtika : mockBusinesses).map(b => ({
        ...b, isSample: true, verified: false, location: { ...b.location },
        services: (b.servicesOffered || []).map(id => ({ id, name: serviceLabels[id] || id, price: null })),
    }));
}

const words = value => (Array.isArray(value) ? value : String(value || '').split(',')).map(item => String(item).trim()).filter(Boolean);

/** A web address safe to use as a link, or an empty string. */
export function webUrl(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    try {
        const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
        return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.href : '';
    } catch { return ''; }
}

function serviceFromRow(row) {
    const price = row.price_type === 'quote' || row.price == null ? null : Number(row.price);
    return { id: row.id, name: row.name, category: row.category || '', description: row.description || '', price, from: row.price_type === 'from', duration: row.duration_min, icon: row.icon };
}

export function businessFromRow(row, services = [], score = null) {
    const data = row.data || {};
    const declared = Array.isArray(data.businessTypes) ? data.businessTypes : [];
    const types = [...new Set([...declared, row.role].map(type => type === 'mechanic' ? 'service' : type))].filter(type => KNOWN_TYPES.includes(type));
    const city = String(data.location?.city || '').trim();
    const point = placeCoordinates(city);
    const offers = pattern => services.some(service => pattern.test(`${service.name} ${service.category}`));
    return {
        id: row.id, ownerId: row.owner_id, name: row.name || 'Podjetje', verified: row.tier === 'verified', isSample: false,
        businessTypes: types, authorizedBrands: [], supportedBrands: words(data.brands), certifications: words(data.certifications),
        services, servicesOffered: services.map(service => service.id),
        location: { lat: point?.lat ?? null, lng: point?.lng ?? null, city },
        contact: { address: [data.contact?.address, city].filter((part, i, all) => part && !(i && String(all[0] || '').includes(part))).join(', '), phone: data.contact?.phone || '', email: data.contact?.email || '' },
        website: webUrl(data.website), social: Object.fromEntries(Object.entries(data.social || {}).map(([key, value]) => [key, webUrl(value)]).filter(([, value]) => value)),
        workingHours: data.workingHours || {}, gallery: (Array.isArray(data.gallery) ? data.gallery : []).map(image => typeof image === 'string' ? image : image?.url).filter(Boolean),
        tagline: data.tagline || '', description: data.description || '',
        logo: row.logo_url || '', coverImage: row.cover_url || '',
        rating: score ? Number(score.rating) : 0, reviewCount: score ? Number(score.reviews) : 0,
        offersLeasing: offers(/leasing|lizing/i), leasingPartners: [],
        offersTyreStorage: offers(PLATFORM.id === 'navtika' ? /privez|marina/i : /hramb|hotel za gume|skladiščenje (gum|pnevmatik)/i),
        offersDryStorage: offers(/suh[ai] (marina|privez)|zimsk/i),
    };
}

async function complete(rows) {
    if (!rows.length) return [];
    const owners = rows.map(row => row.owner_id);
    const pages = [];
    for (let i = 0; i < owners.length; i += 100) {
        pages.push(supabase.from('services').select('*').in('provider_id', owners.slice(i, i + 100)).eq('active', true)
            .order('sort_order', { ascending: true }).order('created_at', { ascending: true }));
    }
    const [scores, ...services] = await Promise.all([supabase.rpc('business_ratings'), ...pages]);
    const byOwner = Map.groupBy ? Map.groupBy(services.flatMap(must), row => row.provider_id)
        : services.flatMap(must).reduce((map, row) => map.set(row.provider_id, [...(map.get(row.provider_id) || []), row]), new Map());
    const ratings = new Map(must(scores).map(row => [row.business_id, row]));
    return rows.map(row => businessFromRow(row, (byOwner.get(row.owner_id) || []).map(serviceFromRow), ratings.get(row.id)));
}

/** Verified businesses of this portal. */
export async function loadBusinesses() {
    const rows = must(await supabase.from('businesses').select(COLUMNS)
        .eq('platform', PLATFORM.id).eq('tier', 'verified').order('name').limit(500));
    return [...await complete(rows), ...samples()];
}

/** One business by direct link, verified or not; null when it does not exist. */
export async function loadBusiness(id) {
    if (!UUID.test(id || '')) return samples().find(b => b.id === id) || null;
    const rows = must(await supabase.from('businesses').select(COLUMNS).eq('id', id).eq('platform', PLATFORM.id).limit(1));
    return (await complete(rows))[0] || null;
}

export async function loadBusinessListings(business) {
    return must(await supabase.from('listings').select('*').eq('owner_id', business.ownerId).eq('platform', PLATFORM.id)
        .eq('status', 'active').order('created_at', { ascending: false }).limit(200)).map(normalizeListingRow);
}

export async function loadReviews(businessId) {
    return must(await supabase.from('reviews').select('id,rating,comment,created_at,author_id')
        .eq('target_type', 'business').eq('target_id', businessId).order('created_at', { ascending: false }).limit(100));
}

/** Only a customer with a completed booking may rate a business; the database checks it again. */
export async function canReview(business, userId) {
    if (!userId || userId === business.ownerId) return false;
    return must(await supabase.from('bookings').select('id').eq('customer_id', userId)
        .eq('provider_id', business.ownerId).eq('status', 'completed').limit(1)).length > 0;
}

export async function saveReview(businessId, userId, rating, comment) {
    const { error } = await supabase.from('reviews')
        .insert({ target_type: 'business', target_id: businessId, author_id: userId, rating, comment: comment || null });
    if (error?.code === '23505') throw new Error('To podjetje ste že ocenili.');
    if (error?.code === '42501') throw new Error('Oceno lahko oddate po zaključeni rezervaciji.');
    if (error) throw new Error('Ocene ni bilo mogoče shraniti. Poskusite znova.');
}

/**
 * Haversine formula — distance between two lat/lng points in km
 * @param {number} lat1 @param {number} lng1
 * @param {number} lat2 @param {number} lng2
 * @returns {number} Distance in km
 */
export function getDistance(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Returns true if business has at least one of the given types
 * @param {Object} business
 * @param {string|string[]} types
 */
export function hasType(business, types) {
    const typeArr = Array.isArray(types) ? types : [types];
    return typeArr.some(t => business.businessTypes.includes(t));
}

/**
 * Main filter function — AND logic across categories, OR inside arrays
 * @param {Object[]} businesses
 * @param {Object} filters
 * @param {{ lat: number, lng: number }|null} userLocation
 * @returns {Object[]}
 */
export function filterBusinesses(businesses, filters, userLocation) {
    return businesses.filter(b => {
        // 1. Business type filter (OR within selected types)
        if (filters.types && filters.types.length > 0) {
            if (!hasType(b, filters.types)) return false;
        }

        // 2. Brand filter (OR within selected brands — checks both authorizedBrands and supportedBrands)
        if (filters.brands && filters.brands.length > 0) {
            const allBiz = [...b.authorizedBrands, ...b.supportedBrands];
            const supportsAll = allBiz.some(brand => brand && (brand.toLowerCase() === 'all brands' || brand.toLowerCase() === 'vse znamke'));
            if (!supportsAll && !filters.brands.some(brand => allBiz.includes(brand))) return false;
        }

        // 3. Authorized only
        if (filters.authorized && !b.verified) return false;

        // 4. Leasing
        if (filters.leasing && !b.offersLeasing) return false;

        // 5. Tyre storage / marina (wet berth)
        if (filters.tyreStorage && !b.offersTyreStorage) return false;

        // 5b. Dry storage / suha marina (navtika only)
        if (filters.dryStorage && !b.offersDryStorage) return false;

        // 6. Minimum rating
        if (filters.minRating > 0 && b.rating < filters.minRating) return false;

        // 7. Distance (only if userLocation available)
        delete b._distance;
        if (userLocation && filters.radius > 0 && b.location.lat != null) {
            const d = getDistance(userLocation.lat, userLocation.lng, b.location.lat, b.location.lng);
            if (d > filters.radius) return false;
            b._distance = Math.round(d * 10) / 10; // attach distance for display
        }

        return true;
    });
}

/**
 * Get primary type color for markers and UI
 * @param {Object} business
 * @returns {{ color: string, label: string }}
 */
// Platform-specific business-type display labels.
const TYPE_LABELS = PLATFORM.id === 'navtika'
    ? { dealer: 'Prodajalec plovil', service: 'Servis plovil', vulcanizer: 'Marina / privez' }
    : { dealer: 'Avto hiša', service: 'Servis', vulcanizer: 'Vulkanizer', tuner: 'Tuning center', detailing: 'Avto detajling', carwash: 'Avtopralnica' };

export function getBusinessTypeInfo(business) {
    const types = business.businessTypes;
    if (types.length > 1) return { color: '#7c3aed', label: 'Večnamenski', markerClass: 'marker-multi' };
    switch (types[0]) {
        case 'dealer': return { color: '#2563eb', label: TYPE_LABELS.dealer, markerClass: 'marker-dealer' };
        case 'service': return { color: '#16a34a', label: TYPE_LABELS.service, markerClass: 'marker-service' };
        case 'vulcanizer': return { color: '#ea580c', label: TYPE_LABELS.vulcanizer, markerClass: 'marker-vulcanizer' };
        case 'tuner': return { color: '#9333ea', label: TYPE_LABELS.tuner, markerClass: 'marker-tuner' };
        case 'detailing': return { color: '#0891b2', label: TYPE_LABELS.detailing, markerClass: 'marker-detailing' };
        case 'carwash': return { color: '#0ea5e9', label: TYPE_LABELS.carwash, markerClass: 'marker-carwash' };
        default: return { color: '#64748b', label: 'Podjetje', markerClass: 'marker-other' };
    }
}

/**
 * Get all type labels for a business (for badge display)
 * @param {Object} business
 * @returns {string[]}
 */
export function getTypeLabels(business) {
    return business.businessTypes.map(t => TYPE_LABELS[t] || t);
}

/**
 * Sort businesses by distance (if available) or rating
 * @param {Object[]} businesses
 * @param {'distance'|'rating'|'name'} by
 */
export function sortBusinesses(businesses, by = 'distance') {
    return [...businesses].sort((a, b) => {
        if (by === 'distance') {
            if (a._distance != null && b._distance != null) return a._distance - b._distance;
            return b.rating - a.rating;
        }
        if (by === 'rating') return b.rating - a.rating;
        if (by === 'name') return a.name.localeCompare(b.name);
        return 0;
    });
}
