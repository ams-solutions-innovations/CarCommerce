// Dražbe (Auctions Board) — Carcommerce / AutoHub
// Fully matching scratch/autohub-references/32/DrazbeDeska.dc.html

import { getAuctionConfig } from '../services/auctionService.js';
import {
    bidsOf, defaultFilters, endOf, filtersFromAddress, isMoto, loadAuctions, matchesAuction, priceOf, STATUS_LABELS, TIME_LIMITS, typeOf,
} from '../services/auctionSearch.js';
import { isBusinessListing, isMarineListing, vehicleName } from '../lib/listingDisplay.js';
import { bidsLabel } from '../utils/auctionView.js';
import { enginePowerLabel } from '../utils/boatUi.js';
import { endsAtMillis } from '../utils/countdown.js';
import { decimalLabel } from '../utils/countLabels.js';
import { usageLabel } from '../utils/listingFacts.js';
import { formatHp, FUEL_MAP, fuelLabel, getChargingDetails, isElectricVehicle, isPlugInHybrid } from '../utils/listingUtils.js';
import { attachTabGlider } from '../utils/tabGlider.js';
import { setupDualSlider } from '../utils/dualSlider.js';
import { openAutoHubDialog } from '../components/autohub/dialog.js';
import { icon } from '../components/autohub/icons.js';

let _auctionRows = [];
let _timerInterval = null;

// True once the API says auctions are on; the rows are then real auctions only.
let _live = false;

const PAGE = 6;
const _filters = { ...defaultFilters(), sortBy: 'ending-soon', visibleLimit: PAGE };

function fmtEur(n) {
    return (Number(n) || 0).toLocaleString('sl-SI', { useGrouping: 'always' }) + ' €';
}

function fmtPower(listing) {
    if (isMarineListing(listing)) return enginePowerLabel(listing);
    const kw = Number(listing.powerKw);
    return kw > 0 ? `${kw} kW (${formatHp(kw)})` : '';
}

const FUEL_PILLS = { P: 'petrol', D: 'diesel', H: 'hybrid', PH: 'hybrid', E: 'ev' };

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function formatCountdownText(endsAtMillis, isPrebid) {
    const diff = endsAtMillis - Date.now();
    if (diff <= 0) return 'Zaključeno';

    if (isPrebid) {
        const d = Math.floor(diff / (24 * 3600 * 1000));
        const h = Math.floor((diff % (24 * 3600 * 1000)) / (3600 * 1000));
        return `Živa faza čez ${d > 0 ? d + ' d ' : ''}${h} h`;
    }

    if (diff < 3600 * 1000) {
        const m = Math.floor(diff / 60000);
        const s = Math.floor((diff % 60000) / 1000);
        return `00:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }

    const d = Math.floor(diff / (24 * 3600 * 1000));
    const h = Math.floor((diff % (24 * 3600 * 1000)) / (3600 * 1000));
    const m = Math.floor((diff % (3600 * 1000)) / 60000);

    if (d > 0) {
        return `${d} d ${h} h ${m} min`;
    }
    return `${h} h ${m} min`;
}

// ──────────────────────────────────────────────────────────────────────────────
// Dedicated Auction Card Rendering Function
// CRITICAL USER REQUIREMENT:
// Vehicle specifications MUST be rendered as PILLS (.az-spec-pill or .sp,
// with border-radius: 9999px, icon + text, e.g. year, mileage, power, fuel, transmission, EV range).
// ──────────────────────────────────────────────────────────────────────────────
export function renderAutoHubAuctionCard(listing, auction) {
    const aType = auction?.auctionType || listing.auctionType || 'live';
    const isLive = aType === 'live' || auction?.currentPhase === 'live';
    const isPrebid = aType === 'prebid' && !(_live && auction?.currentPhase === 'live');
    const isSilent = aType === 'silent';

    const isBinding = Boolean(auction?.bindingContract ?? listing.auctionBinding ?? false);
    const isCash = Boolean(auction?.cashAllowed ?? listing.auctionCash ?? false);

    // During pre-bidding the badge counts down to the live phase.
    const endsAt = endsAtMillis((_live && isPrebid && auction?.prebidEndsAt ? new Date(auction.prebidEndsAt) : auction?.endsAt) ?? listing.endsAt) ?? 0;
    const msLeft = endsAt - Date.now();
    const isHot = msLeft > 0 && msLeft < 3600 * 1000;
    const isWarn = msLeft >= 3600 * 1000 && msLeft < 48 * 3600 * 1000;

    let timerClass = '';
    if (isHot) timerClass = 'hot';
    else if (isWarn) timerClass = 'warn';

    const timerIcon = isPrebid ? '#i-timer' : '#i-clock';
    const timeText = formatCountdownText(endsAt, isPrebid);

    // Photos
    const imgUrl = listing.images?.exterior?.[0] || listing.image || listing.imgUrl || '';
    const imgCount = listing.imgCount || (listing.images?.exterior?.length || 0);

    // Title & subtitle
    const brandLogo = listing.brandLogo || '';
    const title = listing.title || vehicleName(listing);
    // The title of most auctions already names the variant.
    const subtitle = listing.subtitle || (title.includes(listing.variant || '') ? '' : listing.variant);

    // Vehicle specifications (CRITICAL: MUST BE RENDERED AS PILLS)
    const year = listing.year || '';
    const mileage = usageLabel(listing);
    const power = fmtPower(listing);
    const fuel = fuelLabel(listing.fuel);
    const transmission = listing.transmission || '';
    const { rangeKm } = getChargingDetails(listing);
    const evRange = isElectricVehicle(listing) && rangeKm;
    const phevRange = isPlugInHybrid(listing) && rangeKm;
    const consumption = Number(listing.fuelL100kmCombined) > 0 && `${decimalLabel(listing.fuelL100kmCombined)} L/100 km`;
    const fuelPillClass = FUEL_PILLS[FUEL_MAP[String(listing.fuel || '').toLowerCase().trim()]?.code] || '';
    const fuelIcon = fuelPillClass === 'ev' ? '#i-zap' : '#i-fuel';

    // Auction Badges
    let typeBadgeHtml = '';
    if (isLive) typeBadgeHtml = `<span class="az-bd liv"><svg class="i"><use href="#i-eye"></use></svg> Živa dražba</span>`;
    else if (isPrebid) typeBadgeHtml = `<span class="az-bd pre"><svg class="i"><use href="#i-clock"></use></svg> Pred-dražba</span>`;
    else if (isSilent) typeBadgeHtml = `<span class="az-bd sil"><svg class="i"><use href="#i-lockk"></use></svg> Tiha dražba</span>`;

    const bindingBadgeHtml = isBinding ? `<span class="az-bd bi"><svg class="i"><use href="#i-check"></use></svg> Obvezna prodaja</span>` : '';
    const cashBadgeHtml = isCash ? `<span class="az-bd ca"><svg class="i"><use href="#i-wallet"></use></svg> Gotovina</span>` : '';

    // Auction Stats
    const bidCount = auction?.bidCount ?? listing.bidCount ?? 0;

    let reserveHtml = '';
    if (isSilent) {
        reserveHtml = `<span class="az-rs hd"><svg class="i"><use href="#i-lockk"></use></svg> Minimalna cena je skrita</span>`;
    } else if ((auction?.reserveMet ?? listing.reserveMet) === true) {
        reserveHtml = `<span class="az-rs ok"><svg class="i"><use href="#i-check2"></use></svg> Minimalna cena dosežena</span>`;
    } else if ((auction?.reserveMet ?? listing.reserveMet) === false) {
        reserveHtml = `<span class="az-rs no"><svg class="i"><use href="#i-info"></use></svg> Minimalna cena še ni dosežena</span>`;
    }

    // Anti-sniper notice
    const showAntiSniper = isLive && (msLeft < 24 * 3600 * 1000);

    // Seller & tags
    const sellerName = listing.seller?.name || (typeof listing.seller === 'string' && listing.seller) || 'Prodajalec';
    const sellerCity = listing.sellerCity || listing.location?.region || '';
    const sellerIcon = listing.sellerVerified === true ? 'verified' : isBusinessListing(listing) ? 'building' : 'user';
    const tags = Array.isArray(listing.tags) ? listing.tags : [];

    // Prices & CTA
    const startPriceEur = auction?.startPriceEur ?? listing.startPriceEur ?? 0;
    const currentBidEur = auction?.currentBidEur ?? listing.currentBidEur ?? startPriceEur;

    let priceLabel = 'Trenutna ponudba';
    let displayPrice = fmtEur(currentBidEur);
    let subPriceHtml = `Izklicna: <b>${fmtEur(startPriceEur)}</b>`;

    if (isSilent) {
        priceLabel = 'Izklicna cena';
        displayPrice = fmtEur(startPriceEur);
        subPriceHtml = '';
    } else if (bidCount === 0) {
        priceLabel = 'Izklicna cena';
        displayPrice = fmtEur(startPriceEur);
        subPriceHtml = 'Še brez ponudb.';
    }

    return `
    <article class="card lc az-c ${isHot ? 'hot' : ''}" data-id="${listing.id}" data-type="${_live && !isPrebid && aType === 'prebid' ? 'live' : aType}">
        <!-- PHOTO & COUNTDOWN BADGE -->
        <div class="lc-ph">
            ${imgUrl
                ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(title)}" loading="lazy">`
                : `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:#cbd5e1;font-size:12px;font-weight:600;height:100%"><svg class="i" style="width:34px;height:34px;color:#9db0cb;stroke-width:1.4"><use href="#i-car"></use></svg>Brez fotografij</div>`
            }
            <span class="az-tm ${timerClass}" data-ends="${endsAt}">
                <svg class="i"><use href="${timerIcon}"></use></svg>
                <span class="az-time-text">${timeText}</span>
            </span>
            ${isLive ? `<span class="az-lv">V ŽIVO</span>` : ''}
            ${imgCount > 0 ? `<span class="cm"><svg class="i"><use href="#i-camera"></use></svg>1 / ${imgCount}</span>` : ''}
        </div>

        <!-- MAIN BODY -->
        <div class="lc-b">
            <div class="lc-t">
                ${brandLogo ? `<img src="${escapeHtml(brandLogo)}" alt="" class="lg">` : ''}
                <div style="min-width:0">
                    <a href="/drazba?id=${listing.id}" class="d ttl" style="display:block;text-decoration:none;color:inherit">${escapeHtml(title)}</a>
                    ${subtitle ? `<div class="sb2">${escapeHtml(subtitle)}</div>` : ''}
                </div>
            </div>

            <!-- VEHICLE SPEC PILLS (ROUNDED BADGES WITH SVG ICONS) -->
            <div class="lc-s az-pills">
                ${year ? `<span class="az-spec-pill"><svg class="i"><use href="#i-cal"></use></svg>${escapeHtml(String(year))}</span>` : ''}
                ${mileage ? `<span class="az-spec-pill num"><svg class="i"><use href="#i-gauge"></use></svg>${escapeHtml(String(mileage))}</span>` : ''}
                ${power ? `<span class="az-spec-pill num"><svg class="i"><use href="#i-zap"></use></svg>${escapeHtml(String(power))}</span>` : ''}
                ${fuel ? `<span class="az-spec-pill ${fuelPillClass}"><svg class="i"><use href="${fuelIcon}"></use></svg>${escapeHtml(String(fuel))}</span>` : ''}
                ${transmission ? `<span class="az-spec-pill"><svg class="i"><use href="#i-gear"></use></svg>${escapeHtml(String(transmission))}</span>` : ''}
                ${evRange ? `<span class="az-spec-pill ev num"><svg class="i"><use href="#i-battery"></use></svg><i>Domet</i> ${escapeHtml(String(evRange))} km</span>` : ''}
                ${phevRange ? `<span class="az-spec-pill num"><svg class="i"><use href="#i-battery"></use></svg>${escapeHtml(String(phevRange))} km el.</span>` : ''}
                ${consumption ? `<span class="az-spec-pill num"><svg class="i"><use href="#i-droplet"></use></svg>${escapeHtml(String(consumption))}</span>` : ''}
            </div>

            <!-- AUCTION BADGES -->
            <div class="az-bds">
                ${typeBadgeHtml}
                ${bindingBadgeHtml}
                ${cashBadgeHtml}
            </div>

            <!-- STATS ROW -->
            <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px">
                <div class="az-s">
                    ${isSilent ? '' : `<span><svg class="i"><use href="#i-gavel"></use></svg>${bidsLabel(bidCount)}</span>`}
                </div>
                ${reserveHtml}
            </div>

            <!-- ANTI-SNIPER NOTICE -->
            ${showAntiSniper ? `<div class="az-note"><svg class="i"><use href="#i-bolt"></use></svg> Zadnje minute: vsaka ponudba doda 2 min.</div>` : ''}

            <!-- FOOTER: SELLER & TAGS -->
            <div class="lc-f">
                <span class="dl">
                    <svg class="i"><use href="#i-${sellerIcon}"></use></svg>
                    <b>${escapeHtml(sellerName)}</b>${sellerCity ? `<span>· ${escapeHtml(sellerCity)}</span>` : ''}
                </span>
                ${tags.map(t => `<span class="t2"><svg class="i"><use href="#i-check"></use></svg>${escapeHtml(t)}</span>`).join('')}
            </div>
        </div>

        <!-- RIGHT PRICING & CTA COLUMN -->
        <div class="az-r" style="position:relative">
            <div>
                <div class="lb">${priceLabel}</div>
                <div class="pr">${displayPrice}</div>
                ${subPriceHtml ? `<div class="sub">${subPriceHtml}</div>` : ''}
            </div>
            ${isSilent ? `<div class="az-hid"><svg class="i"><use href="#i-lockk"></use></svg><span>Ponudbe so skrite do zaključka</span></div>` : ''}
            <a href="/drazba?id=${listing.id}" class="btn-cta" style="text-decoration:none">Poglej dražbo</a>
        </div>
    </article>
    `;
}

// ──────────────────────────────────────────────────────────────────────────────
// Filtering and sorting
// ──────────────────────────────────────────────────────────────────────────────
const SWITCHES = { swCash: 'cash', swHasBids: 'hasBids' };
const RANGES = {
    sidebarPriceFrom: 'priceMin', sidebarPriceTo: 'priceMax', sidebarYearFrom: 'yearMin', sidebarYearTo: 'yearMax',
};
const SORTS = {
    'ending-soon': (a, b) => endOf(a) - endOf(b),
    'price-asc': (a, b) => priceOf(a) - priceOf(b),
    'price-desc': (a, b) => priceOf(b) - priceOf(a),
    'bids-desc': (a, b) => bidsOf(b) - bidsOf(a),
};

function applyFiltersAndSort() {
    return _auctionRows.filter(row => matchesAuction(row, _filters)).sort(SORTS[_filters.sortBy]);
}

// ──────────────────────────────────────────────────────────────────────────────
// Render View
// ──────────────────────────────────────────────────────────────────────────────
function renderView() {
    const container = document.getElementById('carListingsContainer');
    const moreWrap = document.getElementById('loadMoreAuctionsWrap');
    if (!container) return;

    const filtered = applyFiltersAndSort();
    document.getElementById('drazbeCount').textContent = auctionsLabel(filtered.length);
    updateTypeCardCounts();
    renderActiveFilterChips();

    if (!filtered.length) {
        container.innerHTML = `
        <div class="card" style="padding:48px 24px;text-align:center;border-radius:24px">
            <svg class="i" style="width:48px;height:48px;margin:0 auto 12px;color:#94a3b8"><use href="#i-gavel"></use></svg>
            ${_auctionRows.length ? `<h3 class="d" style="font-size:18px;font-weight:800">Ni najdenih dražb za izbrane filtre</h3>
            <p style="font-size:13.5px;color:var(--az-muted);margin-top:6px">Poskusite razširiti iskalne kriterije ali ponastavite filtre.</p>
            <button type="button" id="btnEmptyReset" class="btn-blue" style="margin-top:16px;cursor:pointer">Ponastavi vse filtre</button>`
            : '<h3 class="d" style="font-size:18px;font-weight:800">Trenutno ni dražb</h3>'}
        </div>`;
        moreWrap.style.display = 'none';
        document.getElementById('btnEmptyReset')?.addEventListener('click', clearAll);
        return;
    }

    const visible = filtered.slice(0, _filters.visibleLimit);
    container.innerHTML = visible.map(r => renderAutoHubAuctionCard(r.listing, r.auction)).join('');
    const remaining = filtered.length - visible.length;
    moreWrap.style.display = remaining > 0 ? 'flex' : 'none';
    document.getElementById('moreAuctionsCount').textContent = `(${remaining})`;
}

function auctionsLabel(count) {
    const rest = count % 100;
    return `${count} ${rest === 1 ? 'dražba' : rest === 2 ? 'dražbi' : rest === 3 || rest === 4 ? 'dražbe' : 'dražb'}`;
}

/** Auctions of the chosen kind of vehicle: motorcycles or everything else. */
const rowsOfKind = () => _auctionRows.filter(row => isMoto(row) === (_filters.vehicleType === 'moto'));

function updateTypeCardCounts() {
    const rows = rowsOfKind();
    for (const [id, type] of [['badgeCntAll', ''], ['badgeCntLiv', 'live'], ['badgeCntPre', 'prebid'], ['badgeCntSil', 'silent']]) {
        const badge = document.getElementById(id);
        if (badge) badge.textContent = rows.filter(row => !type || typeOf(row) === type).length;
    }
}

// ──────────────────────────────────────────────────────────────────────────────
// Filters: one place changes them, and the controls always show them
// ──────────────────────────────────────────────────────────────────────────────
function change(values) {
    Object.assign(_filters, values);
    syncControls();
    renderView();
}

const clearAll = () => change({ ...defaultFilters(), vehicleType: _filters.vehicleType, visibleLimit: PAGE });

const rangeLabel = (min, max, format) => (min == null ? `do ${format(max)}` : max == null ? `od ${format(min)}` : `${format(min)} – ${format(max)}`);

function renderActiveFilterChips() {
    const bar = document.getElementById('activeFilterChipsBar');
    if (!bar) return;
    const f = _filters;
    const moreNames = [...f.more.keys()].filter(name => name !== 'cat' && name !== 'advanced');
    const chips = [
        f.status && [STATUS_LABELS[f.status], { status: '' }],
        f.binding && ['Obvezna prodaja', { binding: false }],
        f.cash && ['Gotovinsko plačilo', { cash: false }],
        f.hasBids && ['S ponudbami', { hasBids: false }],
        f.timeRemaining && [`Zaključek: ${TIME_LIMITS[f.timeRemaining][1]}`, { timeRemaining: '' }],
        (f.priceMin ?? f.priceMax) != null && [rangeLabel(f.priceMin, f.priceMax, fmtEur), { priceMin: null, priceMax: null }],
        (f.yearMin ?? f.yearMax) != null && [`Letnik ${rangeLabel(f.yearMin, f.yearMax, String)}`, { yearMin: null, yearMax: null }],
        f.selectedBrands.size && [[...f.selectedBrands].join(', '), { selectedBrands: new Set(), selectedModel: '' }],
        f.selectedModel && [`Model: ${f.selectedModel}`, { selectedModel: '' }],
        (moreNames.length || !['', 'avto', 'moto', 'motor'].includes(f.more.get('cat') ?? '')) && ['Napredni filtri', { more: new URLSearchParams() }],
    ].filter(Boolean);

    bar.innerHTML = chips.map(([label]) => `
        <button type="button" class="chip on" data-clear>
            ${escapeHtml(label)}
            <svg class="i"><use href="#i-x"></use></svg>
        </button>
    `).join('') + (chips.length > (f.status === 'active' ? 1 : 0) ? '<a href="#" id="clearAllFiltersLink" style="font-size:13px;font-weight:700;color:var(--ah-link,#1d4ed8);margin-left:6px;text-decoration:none">Počisti vse</a>' : '');
    bar.querySelectorAll('[data-clear]').forEach((chip, index) => chip.addEventListener('click', () => change(chips[index][1])));
    document.getElementById('clearAllFiltersLink')?.addEventListener('click', event => {
        event.preventDefault();
        clearAll();
    });
}

const AUCTION_TYPES = [['live', 'Živa dražba'], ['prebid', 'Pred-dražba'], ['silent', 'Tiha dražba']];

function syncControls() {
    const press = (button, on) => {
        button.classList.toggle('on', on);
        button.setAttribute('aria-pressed', String(on));
    };
    const types = _filters.auctionType.split(',').filter(Boolean);
    document.querySelectorAll('#auctionTypeCardsGroup .az-ty').forEach(card => press(card, card.dataset.type ? types.includes(card.dataset.type) : !types.length));
    const picker = document.querySelector('.drazbe-type-picker');
    if (picker) {
        const names = AUCTION_TYPES.filter(([id]) => types.includes(id)).map(([, label]) => label);
        picker.innerHTML = `${icon('sliders')}<span>Vrsta dražbe: ${escapeHtml(names.join(', ') || 'Vse')}</span>${icon('down')}`;
    }
    document.querySelectorAll('#vehicleTypeSegment button').forEach(button => press(button, button.dataset.vtype === _filters.vehicleType));
    document.querySelectorAll('#timeRemainingChipsGroup .chip').forEach(chip => press(chip, chip.dataset.time === _filters.timeRemaining));
    renderBrandChips();
    document.querySelectorAll('#brandChipsWrapper .bchip').forEach(chip => {
        const on = _filters.selectedBrands.has(chip.dataset.brand);
        chip.classList.toggle('off', !on);
        chip.setAttribute('aria-pressed', String(on));
    });
    for (const [id, key] of Object.entries(SWITCHES)) {
        const control = document.getElementById(id);
        control?.classList.toggle('on', _filters[key]);
        control?.setAttribute('aria-checked', String(_filters[key]));
    }
    for (const [id, key] of Object.entries(RANGES)) {
        const input = document.getElementById(id);
        // What is being typed is left alone.
        if (input && input !== document.activeElement) input.value = _filters[key] ?? '';
    }
    document.querySelectorAll('#priceSliderTrack, #yearSliderTrack').forEach(slider => slider.dispatchEvent(new Event('sl:sync')));
    populateModelOptions();
}

// ──────────────────────────────────────────────────────────────────────────────
// Live Countdown Ticker
// ──────────────────────────────────────────────────────────────────────────────
function startLiveCountdowns() {
    if (_timerInterval) clearInterval(_timerInterval);

    _timerInterval = setInterval(() => {
        const timerBadges = document.querySelectorAll('.az-tm[data-ends]');
        const now = Date.now();

        timerBadges.forEach(badge => {
            const endsAt = Number(badge.dataset.ends);
            if (!Number.isFinite(endsAt)) return;

            const textSpan = badge.querySelector('.az-time-text');
            if (!textSpan) return;

            const diff = endsAt - now;
            const card = badge.closest('.az-c');
            const isPrebid = card?.dataset.type === 'prebid';

            textSpan.textContent = formatCountdownText(endsAt, isPrebid);

            if (diff > 0 && diff < 3600 * 1000) {
                badge.classList.add('hot');
                badge.classList.remove('warn');
                if (card) card.classList.add('hot');
            } else if (diff >= 3600 * 1000 && diff < 48 * 3600 * 1000) {
                badge.classList.add('warn');
                badge.classList.remove('hot');
                if (card) card.classList.remove('hot');
            }
        });
    }, 1000);
}

// ──────────────────────────────────────────────────────────────────────────────
// Initialization of Page, Controls, and Event Listeners
// ──────────────────────────────────────────────────────────────────────────────
export async function initDrazbePage() {
    const page = document.querySelector('.drazbe-board-page, #pilotAuctionsNotice');
    // The board has other controls when auctions are on, so it is shown once that is known.
    const show = () => { if (page) page.style.visibility = ''; };
    if (page) page.style.visibility = 'hidden';
    setTimeout(show, 1200);
    const [config, live] = await Promise.all([getAuctionConfig(), import('./drazbe-live.js')]);
    _live = config.enabled;
    if (!page?.isConnected) return;
    if (!_live) show();
    if (_live || new URLSearchParams(window.location.search).has('odjava')) {
        const board = _live && page.id === 'pilotAuctionsNotice' ? await live.sharedBoard(page) : page;
        live.showUnsubscribe(board);
        if (_live) {
            live.prepareLiveControls(board, config);
            show();
            try {
                _auctionRows = await loadAuctions(true);
            } catch (err) {
                console.error('[Drazbe] failed to load auctions', err);
                document.getElementById('carListingsContainer').innerHTML = '<p class="az-msg err" role="alert">Dražb trenutno ni mogoče naložiti. Osvežite stran ali poskusite pozneje.</p>';
                return;
            }
            if (!board.isConnected) return;
            void live.offerAlerts(board);
        }
    }
    if (document.getElementById('pilotAuctionsNotice')) return;
    if (!_live) _auctionRows = await loadAuctions(false);
    if (!document.getElementById('carListingsContainer')) return;

    bindControls();
    change({ sortBy: 'ending-soon', visibleLimit: PAGE, ...filtersFromAddress(new URLSearchParams(window.location.search)) });
    startLiveCountdowns();
}

function bindControls() {
    const viewToggleGroup = document.getElementById('viewToggleGroup');
    attachTabGlider(viewToggleGroup, { activeSelector: 'button.on, button.active, button[aria-pressed="true"]', variant: 'seg-pill', observe: true });
    viewToggleGroup.querySelectorAll('button').forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.dataset.view;
            viewToggleGroup.querySelectorAll('button').forEach(b => {
                const isCur = b === btn;
                b.classList.toggle('on', isCur);
                b.setAttribute('aria-pressed', isCur ? 'true' : 'false');
            });
            const container = document.getElementById('carListingsContainer');
            container.classList.toggle('list-layout', mode === 'list');
            container.classList.toggle('grid-layout', mode === 'grid');
        });
    });

    const sortMenu = document.getElementById('drazbeSortDropdown');
    document.getElementById('drazbeSortBtn').addEventListener('click', event => {
        event.stopPropagation();
        sortMenu.style.display = sortMenu.style.display === 'block' ? 'none' : 'block';
    });
    sortMenu.querySelectorAll('.drazbe-sort-item').forEach(item => {
        item.addEventListener('click', event => {
            event.stopPropagation();
            sortMenu.querySelectorAll('.drazbe-sort-item').forEach(i => i.classList.toggle('on', i === item));
            document.getElementById('currentSortLabel').textContent = item.textContent;
            sortMenu.style.display = 'none';
            change({ sortBy: item.dataset.sort });
        });
    });
    document.addEventListener('click', () => { sortMenu.style.display = 'none'; });

    const typeGroup = document.getElementById('auctionTypeCardsGroup');
    typeGroup.querySelectorAll('.az-ty').forEach(card => card.addEventListener('click', () => change({ auctionType: card.dataset.type })));
    typeGroup.insertAdjacentHTML('afterend', '<button type="button" class="ah-directory-type-picker drazbe-type-picker"></button>');
    document.querySelector('.drazbe-type-picker').addEventListener('click', () => {
        const selected = _filters.auctionType.split(',');
        openAutoHubDialog({
            title: 'Vrsta dražbe',
            body: `<div class="ah-directory-type-options">${AUCTION_TYPES.map(([id, label]) => `<label class="ah-directory-type-option"><span>${label}</span><input type="checkbox" name="auctionType" value="${id}" ${selected.includes(id) ? 'checked' : ''}></label>`).join('')}</div>`,
            submitLabel: 'Prikaži',
            onSubmit: values => change({ auctionType: values.getAll('auctionType').join(',') }),
        });
    });

    const segment = document.getElementById('vehicleTypeSegment');
    if (segment) {
        attachTabGlider(segment, { activeSelector: 'button.on, button.active', variant: 'seg-pill', observe: true });
        segment.querySelectorAll('button').forEach(button => button.addEventListener('click', () => {
            const more = new URLSearchParams(_filters.more);
            more.delete('cat');
            change({ vehicleType: button.dataset.vtype, selectedBrands: new Set(), selectedModel: '', more });
        }));
    }

    document.querySelectorAll('#timeRemainingChipsGroup .chip').forEach(chip => chip.addEventListener('click', () =>
        change({ timeRemaining: _filters.timeRemaining === chip.dataset.time ? '' : chip.dataset.time })));
    for (const [id, key] of Object.entries(SWITCHES)) {
        document.getElementById(id)?.addEventListener('click', () => change({ [key]: !_filters[key] }));
    }
    document.getElementById('brandChipsWrapper').addEventListener('click', event => {
        const brand = event.target.closest('.bchip')?.dataset.brand;
        if (!brand) return;
        const selectedBrands = new Set(_filters.selectedBrands);
        if (!selectedBrands.delete(brand)) selectedBrands.add(brand);
        change({ selectedBrands, selectedModel: '' });
    });
    document.getElementById('sidebarModelSelect').addEventListener('change', event => change({ selectedModel: event.target.value }));

    for (const [id, key] of Object.entries(RANGES)) {
        document.getElementById(id).addEventListener('input', event => {
            const value = Number(event.target.value) || null;
            // A year counts once it is complete.
            if (key.startsWith('year') && value && value < 1900) return;
            change({ [key]: value });
        });
    }
    setupDualSlider({ sliderId: 'priceSliderTrack', inputFromId: 'sidebarPriceFrom', inputToId: 'sidebarPriceTo', min: 0, max: 250000, step: 1000 });
    setupDualSlider({ sliderId: 'yearSliderTrack', inputFromId: 'sidebarYearFrom', inputToId: 'sidebarYearTo', min: 2000, max: new Date().getFullYear() });

    const { timeRemaining, cash, hasBids, selectedBrands, selectedModel, priceMin, priceMax, yearMin, yearMax } = defaultFilters();
    for (const [id, values] of [
        ['resetTimeBtn', { timeRemaining }], ['resetConditionsBtn', { cash, hasBids }], ['resetBrandBtn', { selectedBrands, selectedModel }],
        ['resetPriceBtn', { priceMin, priceMax }], ['resetYearBtn', { yearMin, yearMax }],
    ]) {
        document.getElementById(id).addEventListener('click', event => {
            event.preventDefault();
            change(values);
        });
    }

    document.getElementById('loadMoreAuctionsBtn').addEventListener('click', () => {
        _filters.visibleLimit += 8;
        renderView();
    });
}

/** Only brands that are up for auction, and those already chosen. */
function renderBrandChips() {
    const wrapper = document.getElementById('brandChipsWrapper');
    const brands = [...new Set([...rowsOfKind().map(row => row.listing.make).filter(Boolean), ..._filters.selectedBrands])].sort((a, b) => a.localeCompare(b, 'sl'));
    // The chip that was just pressed stays, so it keeps the keyboard focus.
    if (brands.join() === [...wrapper.children].map(chip => chip.dataset.brand).join()) return;
    wrapper.innerHTML = brands.map(brand =>
        `<button type="button" class="bchip off" data-brand="${escapeHtml(brand)}" style="--rgb:37,99,235;cursor:pointer">${escapeHtml(brand)}</button>`).join('');
}

function populateModelOptions() {
    const select = document.getElementById('sidebarModelSelect');
    if (!select) return;
    const models = new Set(rowsOfKind()
        .filter(row => !_filters.selectedBrands.size || _filters.selectedBrands.has(row.listing.make))
        .map(row => row.listing.model).filter(Boolean));
    if (_filters.selectedModel) models.add(_filters.selectedModel);
    select.innerHTML = '<option value="">Vsi modeli</option>' + [...models].sort((a, b) => a.localeCompare(b, 'sl'))
        .map(model => `<option value="${escapeHtml(model)}" ${model === _filters.selectedModel ? 'selected' : ''}>${escapeHtml(model)}</option>`).join('');
}
