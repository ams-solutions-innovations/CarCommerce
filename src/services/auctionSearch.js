// Auctions as the board lists them, and the rules that choose among them. The search form
// for auctions counts with the same rules, so it promises exactly what the board shows.
import { PLATFORM } from '../config/platform.js';
import { sampleAuctionCars, sampleAuctionState } from '../data/sampleAuctions.js';
import { endsAtMillis } from '../utils/countdown.js';
import { matchesAdvancedSearch } from './advancedSearchFilters.js';
import { fetchAuctions, getAuction, normalizeAuctionRow } from './auctionService.js';
import { getListings, normalizeListingRow } from './listingService.js';

export const isMoto = ({ listing }) => ['moto', 'motorna-kolesa'].includes(listing.category);
export const typeOf = ({ auction, listing }) => auction?.auctionType || listing.auctionType;
export const endOf = ({ auction, listing }) => endsAtMillis(auction?.endsAt ?? listing.endsAt) ?? Infinity;
export const bidsOf = ({ auction, listing }) => auction?.bidCount ?? listing.bidCount ?? 0;
const startOf = ({ auction, listing }) => auction?.startPriceEur ?? listing.startPriceEur ?? listing.priceRaw ?? 0;
const bidOf = row => (bidsOf(row) > 0 ? row.auction?.currentBidEur ?? row.listing.currentBidEur : null);
export const priceOf = row => bidOf(row) ?? startOf(row);
export const statusOf = row => (endOf(row) > Date.now() ? 'active' : 'ended');

export const STATUS_LABELS = { active: 'Aktivne dražbe', upcoming: 'Prihajajoče dražbe', ended: 'Končane dražbe' };
/** Until when: a number of hours from now, or the end of today. */
export const TIME_LIMITS = { '1h': [1, 'Do 1 ure'], today: [0, 'Danes'], '24h': [24, 'Do 24 ur'], '3d': [72, 'Do 3 dni'], '7d': [168, 'Do 7 dni'] };
const latestEnd = limit => (limit === 'today' ? new Date().setHours(24, 0, 0, 0) : Date.now() + TIME_LIMITS[limit][0] * 3600 * 1000);

/** Auctions from the server; while auctions are off, listings that have one, plus samples in development. */
export async function loadAuctions(live) {
    if (live) {
        return (await fetchAuctions(PLATFORM.id)).filter(item => item.listing).map(item => {
            const listing = normalizeListingRow(item.listing);
            return { listing: { ...listing, seller: listing.contact?.name || 'Prodajalec' }, auction: normalizeAuctionRow(item) };
        });
    }
    const listings = (await getListings()).filter(l => l.entryType === 'auction' && (l.status === undefined || l.status === 'active'));
    if (listings.length < 14) {
        const seen = new Set(listings.map(l => l.id));
        listings.push(...sampleAuctionCars.filter(sample => !seen.has(sample.id)));
    }
    const sample = id => sampleAuctionState[id]?.auction || null;
    const auctions = await Promise.all(listings.map(l => getAuction(l.id).catch(() => sample(l.id))));
    return listings.map((listing, index) => ({ listing, auction: auctions[index] || sample(listing.id) }))
        .filter(row => row.auction && endsAtMillis(row.auction.endsAt));
}

/** An empty limit (null) means no limit. `more` holds the other choices of the auction search form. */
export function defaultFilters() {
    return {
        vehicleType: 'avto',
        auctionType: '',        // '' or a comma list of 'live', 'prebid', 'silent'
        status: 'active',       // a key of STATUS_LABELS or ''
        timeRemaining: '',      // a key of TIME_LIMITS or ''
        binding: false,
        cash: false,
        hasBids: false,
        selectedBrands: new Set(),
        selectedModel: '',
        priceMin: null,
        priceMax: null,
        yearMin: null,
        yearMax: null,
        more: new URLSearchParams(),
    };
}

const OWN_PARAMS = ['aucType', 'aucStatus', 'aucTimeframe', 'aucBinding', 'aucCash', 'priceFrom', 'priceTo', 'yearFrom', 'yearTo', 'make', 'model', 'odjava'];

/** The search form for auctions passes its choices in the address. */
export function filtersFromAddress(params) {
    const number = name => Number(params.get(name)) || null;
    const status = params.get('aucStatus');
    const timeframe = status === 'endingSoon' ? '24h' : params.get('aucTimeframe');
    const more = new URLSearchParams(params);
    for (const name of OWN_PARAMS) more.delete(name);
    return {
        ...defaultFilters(),
        vehicleType: ['moto', 'motor'].includes(params.get('cat')) ? 'moto' : 'avto',
        auctionType: params.get('aucType') || '',
        status: status in STATUS_LABELS || status === '' ? status : 'active',
        timeRemaining: timeframe in TIME_LIMITS ? timeframe : '',
        binding: params.get('aucBinding') === 'yes',
        cash: params.get('aucCash') === 'yes',
        priceMin: number('priceFrom'),
        priceMax: number('priceTo'),
        yearMin: number('yearFrom'),
        yearMax: number('yearTo'),
        selectedBrands: new Set((params.get('make') || '').split(',').filter(Boolean)),
        selectedModel: params.get('model') || '',
        more,
    };
}

const within = (value, min, max) => (min == null || value >= min) && (max == null || value <= max);

export function matchesAuction(row, f) {
    const { auction, listing } = row;
    const types = f.auctionType.split(',').filter(Boolean);
    const range = name => [Number(f.more.get(`${name}From`)) || null, Number(f.more.get(`${name}To`)) || null];
    return isMoto(row) === (f.vehicleType === 'moto')
        && (!types.length || types.includes(typeOf(row)))
        && (!f.status || statusOf(row) === f.status)
        && (!f.timeRemaining || (endOf(row) > Date.now() && endOf(row) <= latestEnd(f.timeRemaining)))
        && (!f.binding || Boolean(auction?.bindingContract ?? listing.auctionBinding))
        && (!f.cash || Boolean(auction?.cashAllowed ?? listing.auctionCash))
        && (!f.hasBids || bidsOf(row) > 0)
        && (!f.selectedBrands.size || f.selectedBrands.has(listing.make))
        && (!f.selectedModel || (listing.model || '').toLowerCase() === f.selectedModel.toLowerCase())
        && within(priceOf(row), f.priceMin, f.priceMax)
        && within(startOf(row), ...range('startPrice'))
        && within(bidOf(row) ?? NaN, ...range('bidPrice'))
        && within(Number(listing.year) || NaN, f.yearMin, f.yearMax)
        && (!f.more.size || matchesAdvancedSearch(listing, f.more));
}
