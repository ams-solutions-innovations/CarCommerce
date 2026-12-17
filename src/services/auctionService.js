// auctionService.js — Auction (dražba) data layer (Supabase + Fastify API)
//
// Pilot auctions are read-only.
// Live updates use Supabase Realtime (postgres_changes on auctions + bids tables).

import { supabase } from '../lib/supabase.js';
import { api } from '../lib/apiClient.js';
import { sampleAuctionState } from '../data/sampleAuctions.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function sampleAuction(listingId) {
    return sampleAuctionState[listingId] || null;
}

function normalizeAuctionRow(row) {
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
        currentBidderId: row.current_bidder ?? d.currentBidderId ?? null,
        bidCount: d.bidCount ?? row.bidCount ?? 0,
        bidderCount: d.bidderCount ?? row.bidderCount ?? null,
        priceSeries: d.priceSeries ?? [],
        bindingContract: row.binding_contract ?? d.bindingContract ?? false,
        cashAllowed: row.cash_allowed ?? d.cashAllowed ?? false,
        signatureRequired: row.signature_required ?? d.signatureRequired ?? false,
        buyerPremiumPercent: d.buyerPremiumPercent ?? BUYER_PREMIUM_PCT * 100,
        listingFee: d.listingFee ?? 0,
        proxyMaxEur: d.proxyMaxEur ?? null,
        winnerId: row.winner_id ?? d.winnerId ?? null,
        finalPriceEur: d.finalPriceEur ?? null,
        sold: d.sold ?? null,
        reservePriceEur: d.reservePriceEur ?? null,
        endsAt: endsAtMs != null ? { toMillis: () => endsAtMs } : null,
        startsAt: row.created_at ? { toMillis: () => new Date(row.created_at).getTime() } : null,
        prebidEndsAt: d.prebidEndsAt ?? null,
        antiSnipExtensions: d.antiSnipExtensions ?? 0,
    };
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS  = 24 * 60 * 60 * 1000;

// ── Duration / listing fees ───────────────────────────────────────────────────
export const AUCTION_DURATIONS = {
    d7:  { id: 'd7',  days: 7,  price: 0 },
    d10: { id: 'd10', days: 10, price: 4.99 },
};
export const BASE_AUCTION_FEE = 49.99;
export const EXTENDED_DURATION_FEE = 4.99;

// ── Buyer's premium ───────────────────────────────────────────────────────────
export const BUYER_PREMIUM_PCT = 0.03;
export const ESCROW_AUTO_RELEASE_HOURS = 48; // Kept for legacy compatibility if needed elsewhere

export function calcBuyerPremium(finalPriceEur) {
    return Math.max(0, Number(finalPriceEur) || 0) * BUYER_PREMIUM_PCT;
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

// ── Create ────────────────────────────────────────────────────────────────────
export async function createAuction() {
    throw new Error('Dražbe trenutno niso na voljo.');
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

export function subscribeBids(listingId, cb) {
    const demo = sampleAuction(listingId);
    if (demo) { Promise.resolve().then(() => cb(demo.bids)); return () => {}; }

    const fetchBids = async () => {
        const { data } = await supabase.from('bids').select('*').eq('auction_id', listingId).order('created_at', { ascending: false });
        cb((data || []).map(normalizeBidRow));
    };
    fetchBids();

    const channel = supabase
        .channel(`bids-${listingId}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bids', filter: `auction_id=eq.${listingId}` },
            () => fetchBids())
        .subscribe();

    return () => supabase.removeChannel(channel);
}

export async function getBids(listingId) {
    const demo = sampleAuction(listingId);
    if (demo) return demo.bids;
    const { data } = await supabase.from('bids').select('*').eq('auction_id', listingId).order('created_at', { ascending: false });
    return (data || []).map(normalizeBidRow);
}

function normalizeBidRow(row) {
    const ts = row.created_at ? new Date(row.created_at).getTime() : 0;
    return {
        id: row.id,
        bidderId: row.bidder_id ?? row.bidderId,
        bidderName: row.bidderName ?? 'Ponudnik',
        amountEur: row.amount ?? row.amountEur ?? 0,
        isProxy: row.isProxy ?? false,
        contract: row.contract ?? {},
        notify: row.notify ?? {},
        createdAt: { toMillis: () => ts, toDate: () => new Date(ts) },
    };
}

// ── Bid — now server-authoritative ───────────────────────────────────────────
export async function placeBid() {
    throw new Error('Oddaja ponudb trenutno ni na voljo.');
}

// ── Admin / seller state changes ──────────────────────────────────────────────

export function resolveAuctionOutcome(a) {
    const top = Number(a.currentBidEur) || 0;
    const hasBids = (a.bidCount || 0) > 0 && !!a.currentBidderId;
    if (!hasBids) return { sold: false, winnerId: null, finalPriceEur: top, reason: 'no_bids' };
    if (normalizeAuctionType(a.auctionType) === 'silent' && a.reservePriceEur != null) {
        if (top < Number(a.reservePriceEur)) return { sold: false, winnerId: null, finalPriceEur: top, reason: 'reserve_not_met' };
    }
    return { sold: true, winnerId: a.currentBidderId, finalPriceEur: top, reason: 'sold' };
}

// ── Auction alerts ────────────────────────────────────────────────────────────
export async function createAuctionAlert(email, criteria = {}, userId = null) {
    if (!email || !/.+@.+\..+/.test(email)) throw new Error('Vnesite veljaven e-poštni naslov.');
    const { data, error } = await supabase.from('auction_alerts').insert({
        email: email.trim().toLowerCase(),
        criteria,
        user_id: userId,
        active: true,
    }).select('id').single();
    if (error) throw new Error(error.message);
    return data.id;
}

export async function getAuctionAlerts() {
    const { data } = await supabase.from('auction_alerts').select('*').order('created_at', { ascending: false });
    return data || [];
}
