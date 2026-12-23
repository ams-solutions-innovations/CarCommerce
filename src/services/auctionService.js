// auctionService.js — Auction (dražba) data layer (Supabase + Fastify API)
//
// The server owns every rule. Whether auctions are on at all comes from
// GET /api/auctions/config (server env AUCTIONS_ENABLED); any other answer means off.
// Realtime only signals a change; the state itself is always read from the API.

import { supabase } from '../lib/supabase.js';
import { api } from '../lib/apiClient.js';
import { sampleAuctionState } from '../data/sampleAuctions.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function sampleAuction(listingId) {
    return sampleAuctionState[listingId] || null;
}

export function normalizeAuctionRow(row) {
    const d = row.data || {};
    const endsAtRaw = row.ends_at ?? row.endsAt;
    const endsAtMs = endsAtRaw ? new Date(endsAtRaw).getTime() : null;
    return {
        ...d,
        id: row.id,
        listingId: row.listing_id ?? row.listingId,
        sellerId: row.seller_id ?? row.sellerId,
        status: row.status,
        auctionType: row.auction_type ?? d.auctionType ?? row.auctionType ?? 'live',
        currentPhase: row.current_phase ?? d.currentPhase ?? row.currentPhase ?? null,
        startPriceEur: row.starting_bid ?? d.startPriceEur ?? 0,
        currentBidEur: row.current_bid ?? d.currentBidEur ?? 0,
        bidCount: row.bid_count ?? d.bidCount ?? row.bidCount ?? 0,
        bidderCount: d.bidderCount ?? row.bidderCount ?? null,
        priceSeries: d.priceSeries ?? [],
        bindingContract: row.binding_contract ?? d.bindingContract ?? false,
        cashAllowed: row.cash_allowed ?? d.cashAllowed ?? false,
        signatureRequired: row.signature_required ?? d.signatureRequired ?? false,
        buyerPremiumPercent: d.buyerPremiumPercent ?? BUYER_PREMIUM_PCT * 100,
        listingFee: d.listingFee ?? 0,
        finalPriceEur: row.final_price ?? d.finalPriceEur ?? null,
        sold: row.sold ?? d.sold ?? null,
        endsAt: endsAtMs != null ? { toMillis: () => endsAtMs } : null,
        startsAt: (row.starts_at ?? row.created_at) ? { toMillis: () => new Date(row.starts_at ?? row.created_at).getTime() } : null,
        prebidEndsAt: row.prebid_ends_at ?? d.prebidEndsAt ?? null,
        antiSnipExtensions: row.anti_snip_extensions ?? d.antiSnipExtensions ?? 0,
    };
}

// ── Duration / listing fees ───────────────────────────────────────────────────
export const AUCTION_DURATIONS = {
    d7:  { id: 'd7',  days: 7,  price: 0 },
    d10: { id: 'd10', days: 10, price: 4.99 },
};
export const BASE_AUCTION_FEE = 49.99;
export const EXTENDED_DURATION_FEE = 4.99;

// ── Buyer's premium ───────────────────────────────────────────────────────────
export const BUYER_PREMIUM_PCT = 0.03;

export function calcBuyerPremium(finalPriceEur) {
    return Math.round(Math.max(0, Number(finalPriceEur) || 0) * BUYER_PREMIUM_PCT * 100) / 100;
}

export function calcBuyerTotal(finalPriceEur) {
    const price = Math.max(0, Number(finalPriceEur) || 0);
    return price + calcBuyerPremium(price);
}

export function calcListingFee({ durationDays = 7 } = {}) {
    let fee = BASE_AUCTION_FEE;
    if (Number(durationDays) >= 10) fee += EXTENDED_DURATION_FEE;
    return Math.round(fee * 100) / 100;
}

// ── Auction types ─────────────────────────────────────────────────────────────
export const AUCTION_TYPES = ['silent', 'prebid', 'live'];

export function normalizeAuctionType(type) {
    if (type === 'regular' || type == null) return 'live';
    return AUCTION_TYPES.includes(type) ? type : 'live';
}

export function isLivePhase(auction) {
    const type = normalizeAuctionType(auction?.auctionType);
    if (type === 'live') return true;
    if (type === 'prebid') return auction?.currentPhase === 'live';
    return false;
}

export const ANTI_SNIP_WINDOW_MS = 2 * 60 * 1000;
export const ANTI_SNIP_EXTEND_MS = 2 * 60 * 1000;
export const PREBID_LIVE_PHASE_MS = 2 * 60 * 60 * 1000;
export const MIN_BID_INCREMENT = 50;

export function minNextBid(auction) {
    if (!auction) return 0;
    const start = Number(auction.startPriceEur) || 0;
    if (normalizeAuctionType(auction.auctionType) === 'silent') return start;
    const base = Number(auction.currentBidEur) || start;
    return auction.bidCount > 0 ? base + MIN_BID_INCREMENT : base;
}

export function isAuctionActive(auction) {
    if (!auction || auction.status !== 'active') return false;
    const endsAt = auction.endsAt;
    const ms = endsAt?.toMillis?.() ?? (endsAt instanceof Date ? endsAt.getTime() : null) ?? (typeof endsAt === 'number' ? endsAt : null);
    return ms === null || ms > Date.now();
}

// ── Feature switch ────────────────────────────────────────────────────────────
const OFF = { enabled: false, payments: 'unavailable' };
let _config = null;

/** { enabled, payments: 'stripe' | 'test' | 'unavailable' } — off on any failure. */
export async function getAuctionConfig() {
    if (_config) return _config;
    try {
        const answer = await Promise.race([
            api.get('/api/auctions/config', { auth: false }),
            new Promise(resolve => setTimeout(() => resolve(null), 4000)),
        ]);
        if (answer?.enabled !== true) return OFF;
        _config = { enabled: true, payments: answer.payments };
        return _config;
    } catch {
        return OFF;
    }
}

// ── Live auctions (the API's own snake_case view, see docs/AUCTIONS_HANDOFF.md) ─
const path = (id, action = '') => `/api/auctions/${encodeURIComponent(id)}${action}`;

export const fetchAuction = id => api.get(path(id));
export const fetchMyAuctions = () => api.get('/api/auctions/mine');
export const cancelAuction = id => api.post(path(id, '/cancel'), {});
export const setAuctionNotifications = (id, body) => api.put(path(id, '/notifications'), body);
export const getAuctionAlert = platform => api.get(`/api/auctions/alerts?platform=${platform}`);
export const setAuctionAlert = body => api.put('/api/auctions/alerts', body);
export const stopAuctionAlert = token => api.post('/api/auctions/alerts/unsubscribe', { token }, { auth: false });
export const createAuction = body => api.post('/api/auctions', body);

/** body: { amount, accepted: true, signature?, notifyOutbid?, threshold? } */
export const placeBid = (id, body) => api.post(path(id, '/bids'), body);

/** All running auctions, page by page. */
export async function fetchAuctions(platform) {
    const items = [];
    for (let total = 1; items.length < total && items.length < 500;) {
        const page = await api.get(`/api/auctions?platform=${platform}&limit=100&offset=${items.length}`, { auth: false });
        if (!page.items.length) break;
        items.push(...page.items);
        total = page.total;
    }
    return items;
}

/**
 * Starts the payment of the listing fee or the buyer's premium. Leaves for
 * Stripe's page, or returns the updated auction where nothing is charged (test).
 */
export async function payAuction(id, flow) {
    const answer = await api.post(path(id, '/pay'), { flow });
    if (answer.test) return answer.auction;
    if (new URL(answer.url).origin !== 'https://checkout.stripe.com') throw new Error('Plačilne strani ni bilo mogoče odpreti.');
    window.location.assign(answer.url);
    return new Promise(() => {}); // The browser is leaving this page.
}

/** Calls back when the auction row changes; returns the function that stops it. */
export function watchAuction(id, onChange) {
    const channel = supabase.channel(`auction-live-${id}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'auctions', filter: `id=eq.${id}` }, onChange)
        .subscribe();
    return () => supabase.removeChannel(channel);
}

// ── Read ──────────────────────────────────────────────────────────────────────
export async function getAuction(listingId) {
    const demo = sampleAuction(listingId);
    if (demo) return demo.auction;
    try {
        const row = await api.get(`/api/auctions/${listingId}`, { auth: false });
        return row ? normalizeAuctionRow(row) : null;
    } catch {
        return null;
    }
}

export function subscribeAuction(listingId, cb) {
    const demo = sampleAuction(listingId);
    if (demo) { Promise.resolve().then(() => cb(demo.auction)); return () => {}; }

    // Fire once immediately
    getAuction(listingId).then(a => { if (a) cb(a); });

    const channel = supabase
        .channel(`auction-${listingId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'auctions', filter: `id=eq.${listingId}` },
            async () => { const a = await getAuction(listingId); cb(a); })
        .subscribe();

    return () => supabase.removeChannel(channel);
}

export async function getBids(listingId) {
    const demo = sampleAuction(listingId);
    if (demo) return demo.bids;
    try {
        const row = await api.get(path(listingId), { auth: false });
        return (row?.bids || []).map(normalizeBidRow);
    } catch {
        return [];
    }
}

/** The API names bidders "Ponudnik 1", "Ponudnik 2" …, never by person. */
export function normalizeBidRow(row) {
    const ts = row.created_at ? new Date(row.created_at).getTime() : 0;
    return {
        bidderName: row.label ?? 'Ponudnik',
        isMine: row.is_mine === true,
        amountEur: row.amount ?? 0,
        createdAt: { toMillis: () => ts, toDate: () => new Date(ts) },
    };
}
