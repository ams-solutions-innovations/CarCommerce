import { showBrandInventory } from '../services/brandInventory.js';
import { coverFirst } from '../lib/listingDisplay.js';
// Oglasi (Listings Board) page — Carcommerce
// Renders car listing cards + comparison tray logic

import { countLabel } from '../utils/countLabels.js';
import { PLATFORM } from '../config/platform.js';
import { vehicleSnapshot, readVehicleComparison } from '../services/vehicleWorkspaceService.js';
import { escHtml } from '../utils/escHtml.js';
import { SAMPLE_LISTINGS } from '../data/sampleListings.js';
import { renderAutoHubListingCard, listingDisplayPrice } from '../components/autohub/listingCard.js';
import { enhanceSearchLayout, updateSearchPriceDistribution } from '../components/autohub/searchLayout.js';
import { initMobileSheets } from '../components/autohub/mobileSheets.js';
import { currentUser } from '../lib/currentUser.js';
import { navigateTo } from '../router.js';
import { COUNTRIES, getRegions } from '../data/locationData.js';
import { showAuthGate } from '../utils/authGate.js';
import { addToFavourites, removeFromFavourites, isFavourite, getFavourites } from '../services/garageService.js';
import { getListings, getListingsPaged } from '../services/listingService.js';
import { buildCountFilter } from '../lib/searchFilter.js';
import { getEquivalentModels, makesMatch, matchesAdvancedSearch, matchesSearchBodyType, matchesVehicleOffer, modelsMatch, normalizeSearchFuel, normalizeSearchParams, variantsMatch } from '../services/advancedSearchFilters.js';
import { createResultFeed } from '../services/marketplacePage.js';
import { getAvtoVariants } from '../data/searchRelevance.js';
import { formatSpecChipLabel } from '../data/categoryFilters.js';
import { renderLoading } from '../utils/uiState.js';
import { initCustomSelects } from '../utils/customSelect.js';
import { getCurrentLang, t } from '../core/i18n.js';
import { showCompareLimitToast } from '../utils/listingUtils.js';
import { key as lsKey } from '../config/storageKeys.js';
import { brandsFileFor } from '../data/brandFiles.js';
import { popularBrandsFor } from '../data/popularBrands.js';
import { getPopularModelsForBrand, compareModelsAlphabetical } from '../data/popularModels.js';

const MAX_COMPARE = PLATFORM.id === 'avto' ? 4 : 3;

// itemTypes shown on the main listings board for the active platform.
const PRIMARY_ITEM_TYPES = PLATFORM.id === 'navtika' ? ['plovilo', 'motor'] : ['vehicle'];
const isPrimaryItem = l => PRIMARY_ITEM_TYPES.includes(l.itemType) || (PLATFORM.id !== 'navtika' && !l.itemType);
import { getBrandLogo } from '../data/brandLogos.js';
import { showToast } from '../utils/toast.js';

import {
    getFuelPill,
    getPowerPill,
    getConsumptionPill,
    getTransmissionPill,
    getYearPill,
    getKmPill,
    getDisplacementPill,
    getBatteryPill,
    getChargingPills,
    formatDisplacement,
    getCardDisplayPrefs,
    setCardDisplayPrefs,
    resetCardDisplayPrefs,
    applyCardDisplayPrefsToDOM
} from '../utils/listingUtils.js';

import { getVehicleRating } from '../utils/valuationScore.js';
import { renderRatingBadgeCard, ratingFallbackStars } from '../utils/priceRatingUi.js';
import { getModelVariants, getModelBodyTypes } from '../utils/bodyType.js';
import { setupNumericFormatter, parseFormattedNumber } from '../utils/inputFormatters.js';

// ── Power unit toggle ────────────────────────────────────────
let currentPowerUnit = 'km'; // 'km' = KM/HP (default), 'kw' = kW

function applyPowerUnit(unit) {
    currentPowerUnit = unit;
    document.querySelectorAll('.power-pill').forEach(pill => {
        const val = pill.querySelector('.power-val');
        if (!val) return;
        val.textContent = unit === 'kw'
            ? pill.dataset.kw + ' kW'
            : pill.dataset.hp + (getCurrentLang() === 'sl' ? ' KM' : ' HP');
    });
    // Sync toggle buttons in legend popup
    document.querySelectorAll('.power-unit-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.unit === unit);
    });
    const label = document.getElementById('powerToggleLabel');
    if (label) label.textContent = unit === 'kw' ? 'kW'  : 'KM';
}

// ── Price Rating Logic ───────────────────────────────────────
function getPriceRating(car, allCars) {
    const yearNum = parseInt(String(car.year || '').split('/').pop(), 10);
    const priceOf = listing => Number(listing.salePriceEur || listing.priceRaw || listing.priceEur || (typeof listing.price === 'number' ? listing.price : 0));
    const comps = allCars.filter(c => {
        if (c.id === car.id) return false;
        if (c.segment !== car.segment) return false;
        const cYear = parseInt(String(c.year || '').split('/').pop(), 10);
        return priceOf(c) > 0 && Math.abs(cYear - yearNum) <= 2;
    });

    if (comps.length === 0) {
        return { score: 2, label: t('rating_fair_val', 'Poštena cena'), color: 'amber' };
    }

    const avgPrice = comps.reduce((s, c) => s + priceOf(c), 0) / comps.length;
    const ratio = priceOf(car) / avgPrice;

    if (ratio <= 0.88) return { score: 3, label: t('rating_excellent_val', 'Odlična vrednost'), color: 'green' };
    if (ratio <= 1.08) return { score: 2, label: t('rating_fair_val', 'Poštena cena'), color: 'amber' };
    return { score: 1, label: t('rating_above_avg', 'Nad povprečjem'), color: 'red' };
}

// ── Comparison State ─────────────────────────────────────────
let compareList = [];
try {
    compareList = JSON.parse(localStorage.getItem(lsKey('compare')) || '[]');
    if (!Array.isArray(compareList)) compareList = [];
} catch (e) {
    console.error('[Oglasi] Failed to parse comparison list from localStorage:', e);
    compareList = [];
}

function saveCompareState() {
    try {
        localStorage.setItem(lsKey('compare'), JSON.stringify(compareList));
    } catch (e) {
        console.error('[Oglasi] Failed to save comparison state:', e);
    }
}

function isInCompare(carId) {
    return compareList.some(c => c.id === carId);
}

function addToCompare(car) {
    if (compareList.length >= MAX_COMPARE) {
        showCompareLimitToast();
        return false;
    }
    if (isInCompare(car.id)) return false;
    const rating = getPriceRating(car, SAMPLE_LISTINGS);
    compareList.push({
        ...(PLATFORM.id==='avto'?vehicleSnapshot(car):{}),
        id: car.id,
        title: car.title,
        subtitle: car.subtitle,
        image: coverFirst(car)[0] || car.image,
        year: car.year,
        price: car.price,
        priceRaw: car.priceRaw,
        mileage: car.mileage,
        power: car.power,
        fuel: car.fuel,
        location: car.location,
        seller: car.seller,
        sellerType: car.sellerType,
        category: car.category,
        engineType: car.engineType,
        engineStroke: car.engineStroke,
        priceRating: rating
    });
    saveCompareState();
    return true;
}

function removeFromCompare(carId) {
    compareList = compareList.filter(c => c.id !== carId);
    saveCompareState();
}

// ── Favourite toggle ─────────────────────────────────────────
async function toggleFavourite(btn, carId, car) {
    let user = currentUser();

    if (!user) {
        try {
            user = await showAuthGate({
                icon: '❤️',
                title: 'Save to favorites',
                message: 'Sign in to save this listing to your favorites garage.',
            });
        } catch {
            return; // user cancelled
        }
    }

    const liked = btn.classList.contains('active');
    
    // Optimistic UI update
    if (liked) {
        btn.classList.remove('active');
        btn.classList.remove('heart-bump');
        userFavouritesCache.delete(carId);
        showToast('Oglas odstranjen iz priljubljenih', 'info');
    } else {
        btn.classList.add('active');
        btn.classList.add('heart-bump');
        userFavouritesCache.add(carId);
        showToast('Oglas uspešno shranjen!', 'heart', {
            label: 'Dodaj v mapo',
            onClick: async () => {
                const { openFolderPickerForListing } = await import('../components/autohub/collectionUi.js');
                openFolderPickerForListing(car || { id: carId });
            }
        });
    }

    btn.disabled = true;
    try {
        if (liked) {
            await removeFromFavourites(user.id, carId);
        } else {
            await addToFavourites(user.id, car);
        }
    } catch (err) {
        // Rollback on error
        if (liked) {
            btn.classList.add('active');
            userFavouritesCache.add(carId);
        } else {
            btn.classList.remove('active');
            userFavouritesCache.delete(carId);
        }
        console.error('[toggleFavourite] Error:', err);
        alert('An error occurred while updating favorites.');
    } finally {
        btn.disabled = false;
    }
}

// ── Check favourites on load ─────────────────────────────────
let userFavouritesCache = new Set();

async function checkFavouriteStates() {
    const user = currentUser();
    if (!user) return;
    
    try {
        const favs = await getFavourites(user.id);
        userFavouritesCache = new Set(favs.map(f => f.listingId));
        
        const btns = document.querySelectorAll('.listing-fav-btn[data-car-id]');
        btns.forEach(btn => {
            const carId = btn.getAttribute('data-car-id');
            if (userFavouritesCache.has(carId)) {
                btn.classList.add('active');
            }
        });
    } catch (err) {
        console.error('[checkFavouriteStates] Error:', err);
    }
}

// ── Render Car Card ──────────────────────────────────────────
// Auction facet badges for a listing card (type + binding sale + cash). Reads the
// live auction state when present, else the denormalized fields on the listing.
function auctionCardBadges(car, auction) {
    if (!(auction || car.entryType === 'auction')) return '';
    let type = auction?.auctionType ?? car.auctionType ?? 'live';
    if (type === 'regular') type = 'live'; // legacy
    const binding = auction?.bindingContract ?? car.auctionBinding ?? false;
    const cash = auction?.cashAllowed ?? car.auctionCash ?? false;
    const meta = ({
        silent: { icon: '🔒', label: 'Tiha' },
        prebid: { icon: '⏱', label: 'Pred-dražba' },
        live:   { icon: '👁', label: 'Živa' },
    })[type] || { icon: '👁', label: 'Živa' };
    const badges = [`<span class="drazba-badge drazba-badge--type">${meta.icon} ${meta.label}</span>`];
    if (binding) badges.push('<span class="drazba-badge drazba-badge--binding">✓ Obvezna prodaja</span>');
    if (cash) badges.push('<span class="drazba-badge drazba-badge--cash">💶 Gotovina</span>');
    return `<div class="drazba-badges">${badges.join('')}</div>`;
}

export function renderCarCard(car, auction = null) {
    const inCompare = isInCompare(car.id);
    let displayImages = [];
    if (car.images) {
        displayImages.push(...coverFirst(car));
        if (car.images.interior) displayImages.push(...car.images.interior);
    }
    if (displayImages.length === 0) displayImages.push(car.image || 'images/car-placeholder.png');
    
    // Zberi do 5 unikatnih slik za novo UX drsno galerijo
    const images = [...new Set(displayImages)].slice(0, 5);

    try {
        const rating = getPriceRating(car, SAMPLE_LISTINGS);

        // Normalise car to listing shape for getVehicleRating
        const listingShape = {
            ...car,
            id: car.id,
            make: car.make,
            model: car.model,
            year: parseInt(car.year, 10) || 0,
            priceEur: car.salePriceEur || car.priceRaw || car.priceEur || car.price,
            equipment: car.equipment || [],
        };
        const allListingsShape = (SAMPLE_LISTINGS || []).map(c => ({
            ...c,
            year: parseInt(c.year, 10) || 0,
            priceEur: c.priceRaw,
            equipment: c.equipment || [],
        }));
        const vRating = getVehicleRating(listingShape, allListingsShape);
        // Always show stars + label below — never an English text pill. Use the
        // comparables-based rating when confident, else fall back to the price ratio.
        const starRating = (vRating && vRating.confidence !== 'low')
            ? { stars: vRating.stars, label: vRating.label }
            : ratingFallbackStars(rating);
        const ratingTitle = vRating && vRating.confidence !== 'low'
            ? `${vRating.label} · ${vRating.priceSignal}`
            : starRating.label;

        if (PLATFORM.id === 'avto') {
            return renderAutoHubListingCard(car, {
                images, inCompare, favourite: userFavouritesCache.has(car.id),
                rating: starRating, auctionBadges: auctionCardBadges(car, auction), auction,
            });
        }

        return `
    <div class="listing-card" data-car-id="${car.id}">
        <!-- Image Container -->
        <div class="listing-card-img card-gallery-wrapper">
            <div class="card-gallery-scroll">
                ${images.map(img => `<img src="${escHtml(img)}" alt="${escHtml(car.title)}" loading="lazy">`).join('')}
            </div>
            
            ${car.isNew ? `<span class="badge-new-pill overlay">${t('badge_new', 'NOVO')}</span>` : ''}
            ${car.condition ? `<span class="condition-overlay-badge" data-condition="${escHtml(car.condition)}">${escHtml(car.condition)}</span>` : ''}
            
            ${(auction || car.entryType === 'auction') ? `
                <span class="drazba-card-timer" data-ends="${(auction?.endsAt || car.endsAt) ? new Date(auction?.endsAt || car.endsAt).getTime() : ''}">—</span>
                ${(auction?.bidCount > 0) ? `<span class="drazba-card-live">${t('auction_live_badge', '● V ŽIVO')}</span>` : ''}
            ` : ''}

            ${images.length > 1 ? `
                <button type="button" class="card-gallery-arrow card-gallery-prev" aria-label="${t('gallery_prev', 'Prejšnja slika')}" title="${t('gallery_prev', 'Prejšnja slika')}">
                    <i data-lucide="chevron-left"></i>
                </button>
                <button type="button" class="card-gallery-arrow card-gallery-next" aria-label="${t('gallery_next', 'Naslednja slika')}" title="${t('gallery_next', 'Naslednja slika')}">
                    <i data-lucide="chevron-right"></i>
                </button>
                <div class="card-gallery-dots">
                    ${images.map((_, i) => `<span class="card-gallery-dot ${i === 0 ? 'active' : ''}" data-dot-idx="${i}"></span>`).join('')}
                </div>
            ` : ''}
        </div>

        <!-- Content Area -->
        <div class="listing-card-content">
            <div class="listing-card-header">
                <div class="car-info">
                    <h2 class="listing-card-title vehicle-title">
                        <span class="vehicle-title-make-model">${escHtml(car.make || car.title)} ${car.make ? escHtml(car.model || '') : ''}</span>
                        ${(car.make && car.variant) ? `<span class="vehicle-title-variant">${escHtml(car.variant)}</span>` : ''}
                    </h2>

                </div>
                
                <div class="car-price-box">
                    <div style="display:flex;align-items:center;gap:0.4rem;">
                        <span class="price-value">${escHtml(car.price)}</span>
                        ${car.salePriceEur ? `
                        <span class="discount-tag-icon" title="${t('discount_reduced_price', 'Znižana cena')}">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/>
                                <line x1="7" y1="7" x2="7.01" y2="7"/>
                            </svg>
                        </span>` : ''}
                    </div>
                    ${renderRatingBadgeCard(starRating, ratingTitle)}
                </div>
            </div>

            ${auctionCardBadges(car, auction)}

            <div class="listing-card-action-bar">
                <div class="primary-specs">
                    ${getYearPill(car.year)}
                    ${getKmPill(car.mileage)}
                    ${getPowerPill(car.powerKw)}
                </div>

                <div class="listing-card-actions">
                    <button class="action-pill-btn listing-fav-btn ${userFavouritesCache.has(car.id) ? 'active' : ''}" data-car-id="${car.id}" title="${t('save_favorite', 'Shrani med priljubljene')}">
                        <i data-lucide="heart"></i>
                    </button>
                    <button class="action-pill-btn listing-compare-btn ${inCompare ? 'active' : ''}" data-car-id="${car.id}" title="${t('compare_btn', 'Primerjaj')}">
                        <i data-lucide="scale"></i>
                    </button>
                    <button class="action-pill-btn contact-btn grid-contact-btn" data-car-id="${car.id}" title="${t('contact_seller', 'Kontaktiraj prodajalca')}">
                        <i data-lucide="phone"></i>
                    </button>
                </div>
            </div>

            <div class="listing-card-specs">
                <div class="spec-row secondary">
                    <div class="spec-group-left">
                        ${getDisplacementPill(car.engineCc)}
                        ${getFuelPill(car)}
                        ${getTransmissionPill(car)}
                        ${getConsumptionPill(car)}
                        ${getBatteryPill(car)}
                        ${getChargingPills(car)}
                    </div>
                </div>
            </div>

            <!-- Bottom footer: on tablet this becomes a single row with
                 contact + location on the left and favourite + compare on the
                 right. Transparent (display:contents) on every other layout. -->
            <div class="listing-card-footer">
                <!-- Compact action row shown on 13-inch screens (below secondary specs).
                     Contact lives in .note-contact-row in list view, so it is omitted
                     here to avoid a duplicate phone button. -->
                <div class="listing-card-bottom-actions">
                    <button class="action-pill-btn listing-fav-btn ${userFavouritesCache.has(car.id) ? 'active' : ''}" data-car-id="${car.id}" title="${t('save_favorite', 'Shrani med priljubljene')}">
                        <i data-lucide="heart"></i>
                    </button>
                    <button class="action-pill-btn listing-compare-btn ${inCompare ? 'active' : ''}" data-car-id="${car.id}" title="${t('compare_btn', 'Primerjaj')}">
                        <i data-lucide="scale"></i>
                    </button>
                </div>

                <div class="note-contact-row">
                    <button class="action-pill-btn contact-btn list-contact-btn" data-car-id="${car.id}" title="Contact">
                        <i data-lucide="phone"></i>
                    </button>
                    ${car.location?.region ? `
                    <div class="seller-note-card">
                        <i data-lucide="map-pin"></i>
                        <span>${escHtml(car.location.region)}${car.location.country && car.location.country !== 'SI' ? ', ' + escHtml(car.location.country) : ''}</span>
                    </div>
                    ` : ''}
                </div>
            </div>
        </div>
    </div>`;
    } catch (err) {
        console.error('[renderCarCard] Error rendering car:', car?.id, err);
        return `<div class="listing-card error">Error loading listing ${car?.id || ''}</div>`;
    }
}

// ── Contact Popup ────────────────────────────────────────────
window.showContactPopup = function (carId, sourceCar = null) {
    const car = sourceCar || SAMPLE_LISTINGS.find(c => c.id === carId);
    if (!car) return;
    if (PLATFORM.id === 'avto') {
        import('../components/autohub/contact.js').then(({openSellerContact}) => openSellerContact(car));
        return;
    }

    const phone = car.contact?.phone || car.dealerDetails?.phone || car.phone;
    const email = car.contact?.email || car.dealerDetails?.email || car.email;
    const sellerName = car.authorName || car.contact?.name || (typeof car.seller === 'string' ? car.seller : car.seller?.name) || car.dealerDetails?.companyName || t('private_seller','Zasebni prodajalec');

    const overlay = document.createElement('div');
    overlay.className = 'contact-popup-overlay active';
    overlay.innerHTML = `
        <div class="contact-popup-card">
            <button class="close-btn" aria-label="${t('close','Zapri')}">
                <i data-lucide="x"></i>
            </button>
            <div class="contact-popup-header">
                ${car.sellerImage ? `<img src="${escHtml(car.sellerImage)}" class="seller-avatar" alt="">` : ''}
                <h3 class="seller-name">${escHtml(sellerName)}</h3>
                <p class="seller-type-label">${car.sellerType === 'dealer' ? t('nav_dealers', 'Avtohiša') : t('seller_private', 'Zasebni prodajalec')}</p>
            </div>
            <div class="contact-popup-info-box">
                <div class="contact-row">
                    <i data-lucide="map-pin" class="row-icon"></i>
                    <span class="row-text">${escHtml(typeof car.location === 'object' ? (car.location.region || car.location.city || '') : car.location)}</span>
                </div>
                <div class="contact-row">
                    <i data-lucide="phone" class="row-icon"></i>
                    <span class="row-text">${escHtml(phone || t('not_available','Ni podatka'))}</span>
                </div>
                <div class="contact-row">
                    <i data-lucide="mail" class="row-icon"></i>
                    <span class="row-text">${escHtml(email || t('not_available','Ni podatka'))}</span>
                </div>

                ${car.sellerType === 'dealer' && car.openingHours ? `
                <div class="contact-popup-footer-row">
                    <i data-lucide="clock" class="footer-row-icon"></i>
                    <div>
                        <p class="footer-row-label">${t('business_hours', 'Delovni čas')}</p>
                        <p class="footer-row-value">${escHtml(car.openingHours)}</p>
                    </div>
                </div>` : ''}

                ${car.sellerNote ? `
                <div class="contact-popup-footer-row">
                    <i data-lucide="info" class="footer-row-icon"></i>
                    <div>
                        <p class="footer-row-label">${t('seller_note', 'Opomba prodajalca')}</p>
                        <p class="footer-row-value">${escHtml(car.sellerNote)}</p>
                    </div>
                </div>` : ''}
            </div>
            <a href="/oglas?id=${encodeURIComponent(carId)}" class="${PLATFORM.id === 'avto' ? 'ah-cta' : 'pill-btn primary w-full'}">${t('ah_view_listing', 'Oglej si oglas')}</a>
        </div>
    `;

    document.body.appendChild(overlay);
    if (window.lucide) window.lucide.createIcons();

    const closePopup = () => {
        overlay.classList.remove('active');
        setTimeout(() => overlay.remove(), 300);
    };

    overlay.querySelector('.close-btn').addEventListener('click', closePopup);
    overlay.addEventListener('click', e => { if (e.target === overlay) closePopup(); });
};

// ── Render All Listings ──────────────────────────────────────
function renderListings(cars, distribution, available = _allActiveListings.length) {
    if (PLATFORM.id === 'avto') {
        const priceScope = new URLSearchParams();
        const cat = parseHashParams().get('cat');
        if (cat) priceScope.set('cat', cat);
        updateSearchPriceDistribution(distribution ? [] : isVehicleSearch()
            ? _allActiveListings.filter(listing => matchesVehicleOffer(listing, priceScope))
            : _allActiveListings, distribution);
    }
    if (_drazbeRenderOverride) {
        _drazbeRenderOverride(cars);
        return;
    }
    const container = document.getElementById('carListingsContainer');
    if (!container) return;
    container.innerHTML = cars.length ? cars.map(c => renderCarCard(c)).join('') : isVehicleSearch()
        ? `<div class="ah-search-empty"><h2>${escHtml(available
            ? t('vehicle_search_no_matches', 'Ni zadetkov za izbrane filtre')
            : t('vehicle_search_no_inventory', 'Trenutno ni aktivnih oglasov'))}</h2>
            ${available ? `<p>${escHtml(t('vehicle_search_adjust', 'Odstranite posamezen filter nad rezultati ali spremenite pogoje.'))}</p>` : ''}
            <a class="ah-pill" href="${escHtml(advancedSearchHref())}">${escHtml(t('vehicle_search_edit_filters', 'Uredi filtre'))}</a></div>`
        : '';
    if (isVehicleSearch()) {
        const from = window.location.pathname + window.location.search;
        container.querySelectorAll('a[href^="/oglas?"]').forEach(link => {
            const url = new URL(link.href);
            url.searchParams.set('from', from);
            link.href = url.pathname + url.search;
        });
    }
    bindCardEvents(container, cars);
    renderActiveFilterChips();
}

const _containerCarsMap = new WeakMap();

// UX Enhancement: Active Filter Chips
function formatFilterChipLabel(key, val) {
    if (key === 'fuel') return normalizeSearchFuel(val);
    if (key === 'hybridType' && val === 'Plug-in hibrid') return 'Priključni hibrid';
    if (key === 'bodyType' && val === 'EVozila') return 'Električna motorna kolesa';
    if (key === 'radius') return `Radij ${val} km`;
    if (key === 'displacementFrom' || key === 'displacementTo') {
        return `Prostornina ${key === 'displacementFrom' ? 'od' : 'do'} ${Number(val).toLocaleString('sl-SI', { useGrouping: 'always' })} cm³`;
    }
    if (key === 'rangeKmFrom') return `Električni avto · doseg od ${val} km`;
    if (key === 'phevRangeKmFrom') return `Priključni hibrid · doseg od ${val} km`;
    if (key === 'batteryKwhFrom') return `Baterija od ${val} kWh`;
    if (key === 'connector') return `Polnilni priključek ${val}`;
    if (key === 'includeCallForPrice') return 'Tudi oglasi brez cene';
    if (key === 'priceFrom') {
        const num = Number(val);
        return !isNaN(num) && num > 0 ? `Od ${num.toLocaleString('sl-SI', { useGrouping: 'always' })} €` : `Od ${val} €`;
    }
    if (key === 'priceTo') {
        const num = Number(val);
        return !isNaN(num) && num > 0 ? `Do ${num.toLocaleString('sl-SI', { useGrouping: 'always' })} €` : `Do ${val} €`;
    }
    if (key === 'mileageFrom') {
        const num = Number(val);
        return !isNaN(num) && num > 0 ? `Od ${num.toLocaleString('sl-SI', { useGrouping: 'always' })} km` : `Od ${val} km`;
    }
    if (key === 'mileageTo') {
        const num = Number(val);
        return !isNaN(num) && num > 0 ? `Do ${num.toLocaleString('sl-SI', { useGrouping: 'always' })} km` : `Do ${val} km`;
    }
    if (key === 'consumptionTo') return `Poraba do ${val} L/100 km`;
    if (key === 'yearFrom') return `Letnik od ${val}`;
    if (key === 'yearTo') return `Letnik do ${val}`;
    if (key === 'powerFrom') return `Od ${val} kW`;
    if (key === 'powerTo') return `Do ${val} kW`;
    if (key === 'onlySale') return 'Akcijska ponudba';
    if (key === 'sellerType') return val === 'private' ? 'Fizična oseba' : 'Trgovec';
    if (key === 'country') return COUNTRIES.find(c => c.code === val)?.label || val;
    if (key === 'bodyType' && val === 'Terensko') return 'SUV / Terensko';
    const specLabel = formatSpecChipLabel(key, val);
    if (specLabel) return specLabel;
    return val;
}

function renderActiveFilterChips() {
    const container = document.getElementById('activeFiltersTopbar');
    if (!container) return;
    const params = parseHashParams();
    let chipsHtml = '';
    
    // We can show chips for interesting parameters
    const ignoreParams = ['id', 'cat', 'sort', 'mode', 'showNoPrice', 'advanced', 'vehicles', 'excludedVehicles', 'cylFilters', 'cylinderLayout', 'vtype', 'sub', 'searchType'];
    const cylinderFilters = readCylinderFilters(params);
    if (cylinderFilters.length) ignoreParams.push('cylinders');
    let activeFilterCount = 0;

    // Render chips for pinned vehicles (+ Dodaj) and excluded vehicles (Izloči)
    const addedVehicles = getSidebarVehicles();
    addedVehicles.forEach((v, idx) => {
        activeFilterCount++;
        const parts = [v.make, v.model, v.variant, v.linija].filter(Boolean);
        const logo = v.make ? getBrandLogo(v.make) : null;
        const logoHtml = logo ? `<span class="active-chip-logo-wrap"><img class="active-chip-logo" src="${escHtml(logo)}" alt="${escHtml(v.make)}" onerror="this.parentElement.style.display='none'"></span>` : '';
        chipsHtml += `<button type="button" class="active-filter-chip" data-key="vehicles" data-val="${idx}" aria-label="Odstrani filter">
            ${logoHtml}<span>${escHtml(parts.join(' › '))}</span> <i class="close" aria-hidden="true"></i>
        </button>`;
    });

    const excludedVehicles = getSidebarExcludedVehicles();
    excludedVehicles.forEach((v, idx) => {
        activeFilterCount++;
        const parts = [v.make, v.model, v.variant, v.linija].filter(Boolean);
        const logo = v.make ? getBrandLogo(v.make) : null;
        const logoHtml = logo ? `<span class="active-chip-logo-wrap"><img class="active-chip-logo" src="${escHtml(logo)}" alt="${escHtml(v.make)}" onerror="this.parentElement.style.display='none'"></span>` : '';
        chipsHtml += `<button type="button" class="active-filter-chip active-filter-chip--excluded" data-key="excludedVehicles" data-val="${idx}" aria-label="Odstrani filter">
            ⊘ ${logoHtml}<span>${escHtml(parts.join(' › '))}</span> <i class="close" aria-hidden="true"></i>
        </button>`;
    });

    cylinderFilters.forEach((filter, index) => {
        const cylinders = filter.cylinders === 'Wankel' ? 'Wankel' : `Valji: ${filter.cylinders}`;
        const label = [filter.exclude ? 'Izloči' : '', cylinders, filter.layout].filter(Boolean).join(' · ');
        activeFilterCount++;
        chipsHtml += `<button type="button" class="active-filter-chip" data-key="cylFilters" data-val="${index}" aria-label="Odstrani filter ${escHtml(label)}">
            <span>${escHtml(label)}</span><i class="close" aria-hidden="true"></i></button>`;
    });

    for (const [key, value] of params.entries()) {
        if (!ignoreParams.includes(key) && value) {
            // Split comma values
            value.split(',').forEach(val => {
                const trimmed = val.trim();
                if (trimmed) {
                    activeFilterCount++;
                    const label = formatFilterChipLabel(key, trimmed);
                    let logoHtml = '';
                    if (key === 'make') {
                        const logo = getBrandLogo(trimmed);
                        if (logo) {
                            logoHtml = `<span class="active-chip-logo-wrap"><img class="active-chip-logo" src="${escHtml(logo)}" alt="${escHtml(trimmed)}" onerror="this.parentElement.style.display='none'"></span>`;
                        }
                    }
                    chipsHtml += `<button type="button" class="active-filter-chip" data-key="${escHtml(key)}" data-val="${escHtml(trimmed)}" aria-label="Odstrani filter">
                        ${logoHtml}<span>${escHtml(label)}</span> <i class="close" aria-hidden="true"></i>
                    </button>`;
                }
            });
        }
    }
    if (chipsHtml) {
        chipsHtml += `<button type="button" class="active-filter-clear-all">Počisti vse</button>`;
    }
    container.innerHTML = chipsHtml;

    // Update mobile split pill badge & header badge
    const mobileBadge = document.getElementById('mobileFilterBadge');
    if (mobileBadge) {
        if (activeFilterCount > 0) {
            mobileBadge.textContent = activeFilterCount;
            mobileBadge.style.display = 'inline-flex';
        } else {
            mobileBadge.style.display = 'none';
        }
    }
    const headerBadge = document.getElementById('mobileFilterHeaderBadge');
    if (headerBadge) {
        if (activeFilterCount > 0) {
            headerBadge.textContent = activeFilterCount;
            headerBadge.style.display = 'inline-flex';
        } else {
            headerBadge.style.display = 'none';
        }
    }

    // Bind events
    container.onclick = (e) => {
        const chip = e.target.closest('.active-filter-chip');
        if (chip) {
            const key = chip.getAttribute('data-key');
            const val = chip.getAttribute('data-val');
            removeSidebarFilter(key, val);
        } else if (e.target.closest('.active-filter-clear-all')) {
            clearAllSidebarFilters();
        }
    };
}

function readCylinderFilters(params) {
    try {
        const value = JSON.parse(params.get('cylFilters') || '[]');
        return Array.isArray(value) ? value.filter(filter => filter?.cylinders).slice(0, 20) : [];
    } catch { return []; }
}

function removeSidebarFilter(key, val) {
    if (key === 'cylFilters') {
        const params = parseHashParams();
        const filters = readCylinderFilters(params).filter((_, index) => index !== Number(val));
        if (filters.length) params.set(key, JSON.stringify(filters));
        else params.delete(key);
        params.delete('cylinders');
        params.delete('cylinderLayout');
        window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params}`);
        applySidebarFilters();
        return;
    }
    if (key === 'vehicles') {
        const idx = parseInt(val, 10);
        window._sidebarVehicles = getSidebarVehicles().filter((_, i) => i !== idx);
        renderSidebarVehicleCards();
        updateUrlParamsFromInputs();
        updateFiltersUI();
        applySidebarFilters();
        return;
    }
    if (key === 'excludedVehicles') {
        const idx = parseInt(val, 10);
        window._sidebarExcludedVehicles = getSidebarExcludedVehicles().filter((_, i) => i !== idx);
        renderSidebarVehicleCards();
        updateUrlParamsFromInputs();
        updateFiltersUI();
        applySidebarFilters();
        return;
    }
    if (key === 'bodyType') {
        const nextTypes = getSelectedBodyTypes().filter(t => t !== val);
        setSelectedBodyTypes(nextTypes, true);
        return;
    }

    const params = parseHashParams();
    let current = params.get(key) ? params.get(key).split(',').map(s => s.trim()).filter(Boolean) : [];
    current = current.filter(c => c !== val);
    if (current.length) {
        params.set(key, current.join(','));
    } else {
        params.delete(key);
    }

    if (key === 'make' && current.length === 0) {
        params.delete('model');
        params.delete('variant');
        params.delete('line');
    } else if (key === 'model' && current.length === 0) {
        params.delete('variant');
    }

    const paramStr = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${paramStr ? '?' + paramStr : ''}`);

    // Update Sidebar UI fields
    const form = document.getElementById('sidebarFiltersForm');
    if (key === 'fuel' || key === 'transmission' || key === 'condition') {
        form?.querySelectorAll(`input[name="${key}"]`).forEach(cb => {
            if (cb.value === val) cb.checked = false;
        });
        if (key === 'fuel') updateSidebarHybridGroup();
    } else if (key === 'onlySale') {
        const saleEl = document.getElementById('sidebarOnlySale');
        if (saleEl) saleEl.checked = false;
    } else if (key === 'country') {
        const countryEl = document.getElementById('sidebarCountry');
        const regionEl = document.getElementById('sidebarRegion');
        if (countryEl) {
            countryEl.value = '';
            countryEl._syncCustomSelect?.();
        }
        if (regionEl) {
            regionEl.value = '';
            regionEl.disabled = true;
            regionEl.innerHTML = '<option value="">Vse regije</option>';
            regionEl._syncCustomSelect?.();
        }
        localStorage.removeItem(lsKey('filterCountry'));
        localStorage.removeItem(lsKey('filterRegion'));
    } else if (key === 'region') {
        const regionEl = document.getElementById('sidebarRegion');
        if (regionEl) {
            regionEl.value = '';
            regionEl._syncCustomSelect?.();
        }
        localStorage.removeItem(lsKey('filterRegion'));
    } else if (!['make', 'model', 'variant', 'line'].includes(key)) {
        const fieldId = `sidebar${key.charAt(0).toUpperCase() + key.slice(1)}`;
        const el = document.getElementById(fieldId) || document.querySelector(`[name="${key}"]`);
        if (el) {
            el.value = '';
            el._syncCustomSelect?.();
            el.dispatchEvent(new Event('change'));
        }
    }

    updateFiltersUI();
    applySidebarFilters();
}

function clearAllSidebarFilters() {
    const resetBtn = document.getElementById('sidebarResetBtn');
    if (resetBtn) {
        resetBtn.click();
        return;
    }
    const params = parseHashParams();
    const kept = new URLSearchParams();
    if (params.get('id')) kept.set('id', params.get('id'));
    if (params.get('cat')) kept.set('cat', params.get('cat'));
    const qs = kept.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? '?' + qs : ''}`);
    updateFiltersUI();
    applySidebarFilters();
}
export function bindCardEvents(container, cars) {
    _containerCarsMap.set(container, cars);

    if (window.lucide) window.lucide.createIcons({ root: container });
    applyPowerUnit(currentPowerUnit);
    applyCardDisplayPrefsToDOM(getCardDisplayPrefs(), container);
    checkFavouriteStates();

    if (container.dataset.eventsBound) return;
    container.dataset.eventsBound = "true";

    // Sync dots on scroll (capture phase because scroll doesn't bubble)
    container.addEventListener('scroll', e => {
        if (!e.target.classList || !e.target.classList.contains('card-gallery-scroll')) return;
        const scrollElem = e.target;
        const wrapper = scrollElem.closest('.card-gallery-wrapper');
        if (!wrapper) return;
        const dots = wrapper.querySelectorAll('.card-gallery-dot');
        if (!dots.length) return;
        
        const scrollLeft = scrollElem.scrollLeft;
        const width = scrollElem.offsetWidth;
        const idx = Math.round(scrollLeft / width);
        dots.forEach((dot, i) => dot.classList.toggle('active', i === idx));
        const counter = wrapper.querySelector('.ah-photo-index');
        if (counter) counter.textContent = String(idx + 1);
    }, { capture: true });

    container.addEventListener('click', async e => {
        const card = e.target.closest('.listing-card');
        if (!card) return;
        
        const carId = card.getAttribute('data-car-id');
        const currentCars = _containerCarsMap.get(container) || [];
        const car = currentCars.find(c => String(c.id) === String(carId));

        // Handle Contact Button
        const contactBtn = e.target.closest('.contact-btn');
        if (contactBtn) {
            e.stopPropagation();
            window.showContactPopup(carId, car);
            return;
        }

        // Handle Favourite Button
        const favBtn = e.target.closest('.listing-fav-btn');
        if (favBtn) {
            e.stopPropagation();
            if (!car) return;
            await toggleFavourite(favBtn, carId, car);
            return;
        }

        // Handle Compare Button
        const compareBtn = e.target.closest('.listing-compare-btn');
        if (compareBtn) {
            e.stopPropagation();
            const user = currentUser();
            if (!user) {
                try {
                    await showAuthGate({
                        icon: '⚖️',
                        title: 'Compare Vehicles',
                        message: 'Sign in to add a vehicle to comparison.',
                    });
                } catch {
                    return;
                }
            }
            if (!car) return;
            if (isInCompare(carId)) {
                removeFromCompare(carId);
                compareBtn.classList.remove('active');
            } else {
                const added = addToCompare(car);
                if (added) compareBtn.classList.add('active');
            }
            if (window.updateHeaderCompare) window.updateHeaderCompare();
            return;
        }

        // Handle Gallery Arrows
        const arrowBtn = e.target.closest('.card-gallery-arrow');
        if (arrowBtn) {
            e.stopPropagation();
            e.preventDefault();
            const wrapper = arrowBtn.closest('.card-gallery-wrapper');
            if (!wrapper) return;
            const scrollElem = wrapper.querySelector('.card-gallery-scroll');
            if (!scrollElem) return;

            const isPrev = arrowBtn.classList.contains('card-gallery-prev');
            const step = scrollElem.clientWidth;
            const currentScroll = scrollElem.scrollLeft;
            const maxScroll = scrollElem.scrollWidth - scrollElem.clientWidth;

            if (isPrev) {
                if (currentScroll <= 10) {
                    scrollElem.scrollTo({ left: maxScroll, behavior: 'smooth' });
                } else {
                    scrollElem.scrollBy({ left: -step, behavior: 'smooth' });
                }
            } else {
                if (currentScroll >= maxScroll - 10) {
                    scrollElem.scrollTo({ left: 0, behavior: 'smooth' });
                } else {
                    scrollElem.scrollBy({ left: step, behavior: 'smooth' });
                }
            }
            return;
        }

        // Handle Gallery Dot Click
        const dot = e.target.closest('.card-gallery-dot');
        if (dot) {
            e.stopPropagation();
            e.preventDefault();
            const wrapper = dot.closest('.card-gallery-wrapper');
            const scrollElem = wrapper?.querySelector('.card-gallery-scroll');
            const dotIdx = parseInt(dot.getAttribute('data-dot-idx'), 10);
            if (scrollElem && !isNaN(dotIdx)) {
                scrollElem.scrollTo({ left: dotIdx * scrollElem.clientWidth, behavior: 'smooth' });
            }
            return;
        }

        // Handle Card Click (Navigation)
        // Native title links are handled once by the global SPA interceptor.
        if (e.target.closest('a[href]')) return;
        if (e.target.closest('.pill-btn') || e.target.closest('.action-pill-btn') ||
            e.target.closest('.action-circle-btn') ||
            e.target.closest('.card-gallery-dots') ||
            e.target.closest('.card-gallery-arrow')) {
            return;
        }

        if (car && car.entryType === 'auction') {
            navigateTo(`/drazba?id=${carId}`);
        } else {
            const link = card.querySelector('a[href^="/oglas?"]');
            navigateTo(link?.getAttribute('href') || `/oglas?id=${encodeURIComponent(carId)}`);
        }
    });

}

// ── Legend popup ─────────────────────────────────────────────
export function initLegendPopup() {
    const btn = document.getElementById('legendBtn');
    const overlay = document.getElementById('legendOverlay');
    const closeBtn = document.getElementById('legendCloseBtn');
    if (!btn || !overlay) return;

    const syncCheckboxesFromPrefs = (prefs = getCardDisplayPrefs()) => {
        overlay.querySelectorAll('.legend-field-cb[data-legend-field]').forEach(cb => {
            const field = cb.dataset.legendField;
            if (!field) return;
            const isChecked = Boolean(prefs[field]);
            cb.checked = isChecked;
            const row = cb.closest('.legend-item-checkable, .legend-section-toggle');
            if (row) row.classList.toggle('is-unchecked', !isChecked);
        });
    };

    syncCheckboxesFromPrefs();
    applyCardDisplayPrefsToDOM(getCardDisplayPrefs());

    if (overlay.dataset.legendBound === 'true') {
        overlay.style.display = 'none';
        return;
    }
    overlay.dataset.legendBound = 'true';

    const openLegend = () => {
        syncCheckboxesFromPrefs();
        overlay.style.display = 'flex';
        requestAnimationFrame(() => overlay.classList.add('active'));
        if (window.lucide) window.lucide.createIcons({ context: overlay });
    };

    const closeLegend = () => {
        overlay.classList.remove('active');
        setTimeout(() => { overlay.style.display = 'none'; }, 250);
    };

    btn.addEventListener('click', openLegend);
    closeBtn?.addEventListener('click', closeLegend);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeLegend(); });
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && overlay.classList.contains('active')) closeLegend();
    });

    // Card display field checkboxes
    overlay.querySelectorAll('.legend-field-cb[data-legend-field]').forEach(cb => {
        cb.addEventListener('change', () => {
            const field = cb.dataset.legendField;
            if (!field) return;
            const current = getCardDisplayPrefs();
            const next = setCardDisplayPrefs({ ...current, [field]: cb.checked });
            syncCheckboxesFromPrefs(next);
        });
    });

    // Power unit buttons inside legend
    overlay.querySelectorAll('.power-unit-btn').forEach(puBtn => {
        puBtn.addEventListener('click', () => {
            applyPowerUnit(puBtn.dataset.unit);
        });
    });

    // Clicking the power toggle label also toggles unit without toggling checkbox
    const powerToggleEl = document.getElementById('powerToggleLabelPill') || document.getElementById('powerToggleLabel');
    powerToggleEl?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        applyPowerUnit(currentPowerUnit === 'kw' ? 'km' : 'kw');
    });

    // Displacement unit buttons inside legend
    const duBtnCc = document.getElementById('duBtnCc');
    const duBtnL = document.getElementById('duBtnL');

    function applyDisplacementUnit(unit) {
        localStorage.setItem(lsKey('displacement_unit'), unit);
        if (duBtnCc) duBtnCc.classList.toggle('active', unit === 'cc');
        if (duBtnL) duBtnL.classList.toggle('active', unit === 'l');

        document.querySelectorAll('.displacement-pill').forEach(pill => {
            const cc = Number(pill.dataset.cc);
            const valSpan = pill.querySelector('.displacement-val');
            if (valSpan && cc) {
                valSpan.textContent = formatDisplacement(cc, unit, getCurrentLang());
            }
        });
    }

    if (duBtnCc && duBtnL) {
        const initialUnit = localStorage.getItem(lsKey('displacement_unit')) || 'cc';
        duBtnCc.classList.toggle('active', initialUnit === 'cc');
        duBtnL.classList.toggle('active', initialUnit === 'l');

        duBtnCc.addEventListener('click', () => applyDisplacementUnit('cc'));
        duBtnL.addEventListener('click', () => applyDisplacementUnit('l'));
    }

    // Reset to default button
    const resetBtn = document.getElementById('legendResetDefaultsBtn');
    resetBtn?.addEventListener('click', () => {
        const defaults = resetCardDisplayPrefs();
        syncCheckboxesFromPrefs(defaults);
        applyPowerUnit('km');
        applyDisplacementUnit('cc');
    });

    overlay.style.display = 'none';
}


function isVehicleSearch() {
    return PLATFORM.id === 'avto' && window.location.pathname.replace(/\/$/, '') === '/oglasi';
}

function parseHashParams() {
    const params = new URLSearchParams(window.location.search);
    return isVehicleSearch() ? normalizeSearchParams(params) : params;
}

function advancedSearchHref(params = parseHashParams()) {
    return `/iskanje?${params}`;
}

function applyUrlFilters(params) {
    const cat = params.get('cat');
    const make = params.get('make');
    const model = params.get('model');
    const yearFrom = parseInt(params.get('yearFrom'), 10) || 0;
    const priceTo = parseInt(params.get('priceTo'), 10) || Infinity;
    const mileageTo = parseInt(params.get('mileageTo'), 10) || Infinity;
    const engineHoursFrom = parseInt(params.get('engineHoursFrom'), 10) || 0;
    const engineHoursTo = parseInt(params.get('engineHoursTo'), 10) || Infinity;

    const filtered = SAMPLE_LISTINGS.filter(car => {
        const carCat = (car.category === 'motor' || car.category === 'moto') ? 'moto' : car.category;
        const filterCat = (cat === 'motor' || cat === 'moto') ? 'moto' : cat;
        if (filterCat && carCat !== filterCat) return false;
        if (make && car.make !== make) return false;
        if (model && car.model !== model) return false;

        const carYear = parseInt(car.year, 10) || 0;
        if (carYear < yearFrom) return false;

        const carPrice = car.priceRaw || 0;
        if (carPrice > priceTo) return false;

        const carMileage = car.mileageKm || (parseInt(car.mileage?.replace(/[^0-9]/g, ''), 10) || 0);
        if (carMileage > mileageTo) return false;

        // Operating hours (machinery). Only listings recording engineHours match.
        if (engineHoursFrom > 0 || engineHoursTo !== Infinity) {
            if (car.engineHours == null) return false;
            const carHours = Number(car.engineHours) || 0;
            if (carHours < engineHoursFrom || carHours > engineHoursTo) return false;
        }

        return true;
    });

    renderListings(filtered);
}

// ── View Mode ────────────────────────────────────────────────
let currentViewMode = localStorage.getItem(lsKey('viewmode')) || 'list';

function applyViewMode(mode) {
    const container = document.getElementById('carListingsContainer');
    if (!container) return;
    currentViewMode = mode;
    try { localStorage.setItem(lsKey('viewmode'), mode); } catch (e) {}

    container.classList.toggle('grid-layout', mode === 'grid');
    container.classList.toggle('list-layout', mode === 'list');

    const skWrap = container.querySelector('.search-results-skeleton-wrap');
    if (skWrap) {
        skWrap.classList.toggle('skeleton-grid', mode === 'grid');
        skWrap.classList.toggle('skeleton-list', mode === 'list');
        skWrap.querySelectorAll('.card-skeleton').forEach(card => {
            card.classList.toggle('grid-skeleton', mode === 'grid');
            card.classList.toggle('list-skeleton', mode === 'list');
        });
    }

    document.querySelectorAll('.view-toggle-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.view === mode);
    });
}

function initViewToggle() {
    applyViewMode(currentViewMode);

    document.querySelectorAll('.view-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            applyViewMode(btn.dataset.view);
        });
    });
}

// ── Page Init ────────────────────────────────────────────────
export function initOglasiPage() {
    if(PLATFORM.id==='avto')enhanceSearchLayout();
    if (isVehicleSearch()) {
        const form = document.getElementById('sidebarFiltersForm');
        if (form) {
            const link = document.createElement('a');
            link.id = 'sidebarAllVehicleFilters';
            link.className = 'ah-sidebar-adv-btn';
            link.href = advancedSearchHref();
            link.textContent = 'Vsi filtri';
            const actions = document.createElement('div');
            actions.className = 'ah-sidebar-search-actions';
            actions.append(link);
            form.prepend(actions);
        }
    }
    if(PLATFORM.id==='avto')compareList=readVehicleComparison();
    console.log('[OglasiPage] init, SAMPLE_LISTINGS count:', SAMPLE_LISTINGS?.length);

    const container = document.getElementById('carListingsContainer');
    if (!container) {
        console.error('[OglasiPage] carListingsContainer NOT FOUND!');
    }

    // Initialize Grid/List view toggle with persistent settings FIRST (so loading skeleton matches layout)
    initViewToggle();

    // Initialize dynamic sidebar filters (handles loading user listings, population, prefill & events)
    initSidebarFiltering();

    // Setup numeric formatters
    document.querySelectorAll('.js-format-number').forEach(input => setupNumericFormatter(input));

    if (window.updateHeaderCompare) window.updateHeaderCompare();

    // Subscribe to store — re-render on filter changes, swap layout on viewMode changes.
    /*
    let _prevSnapshot = JSON.stringify(useSearchStore.getState().filters);
    let _prevViewMode = useSearchStore.getState().viewMode;
    const unsubscribe = useSearchStore.subscribe((state) => {
        const snapshot = JSON.stringify(state.filters);
        if (snapshot !== _prevSnapshot) {
            _prevSnapshot = snapshot;
            applyStoreFilters();
        }
        if (state.viewMode !== _prevViewMode) {
            _prevViewMode = state.viewMode;
            applyViewMode(state.viewMode);
        }
    });

    initViewToggle();

    // Store unsubscribe so the router can clean up when navigating away
    window._oglasiUnsubscribe = unsubscribe;
    */



    // Payment toggle
    document.querySelectorAll('.payment-toggle button').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.payment-toggle button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });

    initLegendPopup();

    // Sort select
    const sortSelect = document.getElementById('sortSelect');
    if (sortSelect) {
        sortSelect.addEventListener('change', () => {
            if (isVehicleSearch()) {
                const params = parseHashParams();
                if (sortSelect.value) params.set('sort', sortSelect.value);
                else params.delete('sort');
                window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params}`);
            }
            applySidebarFilters();
        });
    }

    // When only URL params change (navigating from search/advanced search), re-apply filters.
    const _onRouteParamsChanged = () => prefillSidebarFromUrl();
    document.addEventListener('routeParamsChanged', _onRouteParamsChanged);
    window._oglasiParamsListener = _onRouteParamsChanged;

    // Mobile filter panel toggle (collapsed by default on phones)
    const mobileFilterToggle = document.getElementById('mobileFilterToggle');
    const oglasiSidebar = document.querySelector('.oglasi-sidebar');
    if (mobileFilterToggle && oglasiSidebar) {
        mobileFilterToggle.addEventListener('click', () => {
            const open = oglasiSidebar.classList.toggle('filters-open');
            mobileFilterToggle.classList.toggle('open', open);
            mobileFilterToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
    }

    // Mobile Floating Split Pill & Bottom Sheets (Alarm-style)
    setupMobileSplitPillAndSheets();

    if (window.lucide) window.lucide.createIcons();
}

let mobileSheetsCleanup;
function setupMobileSplitPillAndSheets() {
    mobileSheetsCleanup?.();
    const splitPill = document.getElementById('mobileSplitPill');
    const filterBtn = document.getElementById('mobilePillFilterBtn');
    const sortBtn = document.getElementById('mobilePillSortBtn');
    const backdrop = document.getElementById('mobileSheetBackdrop');
    const sidebar = document.querySelector('.oglasi-sidebar');
    const sortSheet = document.getElementById('mobileSortSheet');
    const filterCloseBtn = document.getElementById('mobileFilterCloseBtn');
    const sortCloseBtn = document.getElementById('mobileSortCloseBtn');
    const filterApplyBtn = document.getElementById('mobileFilterApplyBtn');
    const filterResetBtn = document.getElementById('mobileFilterResetBtn');
    const sortItems = document.querySelectorAll('.mobile-sort-item');
    const sortSelect = document.getElementById('sortSelect') || document.getElementById('drazbeSortSelect');
    const sortLabel = document.getElementById('mobilePillSortLabel');
    const viewBtn = document.getElementById('mobilePillViewBtn');

    if (!splitPill) return;
    // Keep the existing filter/sort actions, but place them above the results.
    if (PLATFORM.id === 'avto') {
        const top = document.querySelector('.ah-search-top') || document.querySelector('.results-header')?.parentElement;
        const chips = document.getElementById('activeFiltersTopbar');
        if (top) top.insertBefore(splitPill, chips?.parentElement === top ? chips : null);
        splitPill.setAttribute('aria-label',t('ah_results_tools','Orodja rezultatov'));
        import('../components/autohub/responsive.js').then(({addFilterSectionNavigation}) => {
            if (!bindings.signal.aborted) addFilterSectionNavigation(document.getElementById('sidebarFiltersForm'));
        });
    }
    const bindings = new AbortController();
    const options = { signal: bindings.signal };
    let sortCloseTimer;
    const access = PLATFORM.id === 'avto' ? initMobileSheets({
        sheets: [{sheet:sidebar,trigger:filterBtn,label:t('sidebar_filters_title','Filtri')},
            {sheet:sortSheet,trigger:sortBtn,label:t('ah_sort','Razvrsti')}],
        close: closeAllSheets,
    }) : null;
    mobileSheetsCleanup = () => {
        clearTimeout(sortCloseTimer);
        access?.destroy();
        closeAllSheets(false);
        bindings.abort();
    };
    document.addEventListener('beforeRouteChange', () => {
        mobileSheetsCleanup?.();
        mobileSheetsCleanup = null;
    }, {...options,once:true});

    function openFilterSheet() {
        if (sortSheet) sortSheet.classList.remove('sheet-open');
        if (sidebar) sidebar.classList.add('sheet-open');
        if (backdrop) backdrop.classList.add('active');
        document.body.classList.add('mobile-sheet-lock');
        splitPill.classList.add('pill-hidden');
        access?.activate(sidebar,filterBtn);
    }

    function openSortSheet() {
        if (sidebar) sidebar.classList.remove('sheet-open');
        if (sortSheet) sortSheet.classList.add('sheet-open');
        if (backdrop) backdrop.classList.add('active');
        document.body.classList.add('mobile-sheet-lock');
        splitPill.classList.add('pill-hidden');
        access?.activate(sortSheet,sortBtn);
    }

    function closeAllSheets(restoreFocus = true) {
        if (sidebar) sidebar.classList.remove('sheet-open');
        if (sortSheet) sortSheet.classList.remove('sheet-open');
        if (backdrop) backdrop.classList.remove('active');
        document.body.classList.remove('mobile-sheet-lock');
        splitPill.classList.remove('pill-hidden');
        access?.deactivate(restoreFocus !== false);
    }

    // Third toolbar item: list (compact rows) <-> grid (large photo) toggle.
    const syncViewBtn = () => {
        if (!viewBtn) return;
        const isGrid = currentViewMode === 'grid';
        viewBtn.innerHTML = `<i data-lucide="${isGrid ? 'list' : 'layout-grid'}"></i>`;
        viewBtn.setAttribute('aria-label', isGrid ? 'Prikaži kot seznam' : 'Prikaži kot mrežo');
        if (window.lucide) window.lucide.createIcons();
    };
    viewBtn?.addEventListener('click', () => { applyViewMode(currentViewMode === 'grid' ? 'list' : 'grid'); syncViewBtn(); },options);
    syncViewBtn();

    filterBtn?.addEventListener('click', openFilterSheet,options);
    sortBtn?.addEventListener('click', openSortSheet,options);
    backdrop?.addEventListener('click', closeAllSheets,options);
    filterCloseBtn?.addEventListener('click', closeAllSheets,options);
    sortCloseBtn?.addEventListener('click', closeAllSheets,options);
    filterApplyBtn?.addEventListener('click', closeAllSheets,options);
    filterResetBtn?.addEventListener('click', () => {
        clearAllSidebarFilters();
        closeAllSheets();
    },options);

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeAllSheets();
    },options);

    // Handle sort options selection
    sortItems.forEach(item => {
        item.addEventListener('click', () => {
            const val = item.getAttribute('data-value');
            sortItems.forEach(i => i.classList.toggle('active', i === item));
            
            if (sortSelect) {
                sortSelect.value = val;
                sortSelect.dispatchEvent(new Event('change'));
            }

            if (sortLabel) {
                if (!val) {
                    sortLabel.textContent = 'Razvrsti';
                } else if (val === 'price-asc') {
                    sortLabel.textContent = 'Cena ↑';
                } else if (val === 'price-desc') {
                    sortLabel.textContent = 'Cena ↓';
                } else if (val === 'year-desc') {
                    sortLabel.textContent = 'Letnik ↓';
                } else if (val === 'km-asc') {
                    sortLabel.textContent = 'Kilometri ↑';
                } else if (val === 'power-desc') {
                    sortLabel.textContent = 'Moč ↓';
                }
            }

            sortCloseTimer = setTimeout(closeAllSheets, 180);
        },options);
    });

    // Sync active state of sort options with current sortSelect value
    if (sortSelect) {
        const currentVal = sortSelect.value || '';
        sortItems.forEach(item => {
            item.classList.toggle('active', item.getAttribute('data-value') === currentVal);
        });
    }
}

// ── Sidebar dynamic filtering implementation ──────────────────────────────────
let _allActiveListings = [];
let _sidebarBrandFile = null; // currently loaded brands JSON path (avoids redundant refetch)
let _lastDoc = null;
let _hasMore = false;
let _loadingMore = false;
const VEHICLE_RESULT_PAGE_SIZE = 24;
let _visibleVehicleResults = VEHICLE_RESULT_PAGE_SIZE;
let _vehicleResultQuery = '';
let _vehicleInventoryReady = false;
const searchFeed = createResultFeed();

/**
 * Loads the brands/models JSON appropriate for the given category and repopulates
 * the make select. avto→global, motor/moto→moto, gospodarska→gospodarska — resolved
 * centrally via brandsFileFor() so the home search, create-listing and board agree.
 */
function parseJsonVehicleList(raw) {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter(v => v && v.make) : [];
    } catch {
        return [];
    }
}

function getSidebarVehicles() {
    if (Array.isArray(window._sidebarVehicles)) return window._sidebarVehicles;
    const params = parseHashParams();
    window._sidebarVehicles = parseJsonVehicleList(params.get('vehicles'));
    return window._sidebarVehicles;
}

function getSidebarExcludedVehicles() {
    if (Array.isArray(window._sidebarExcludedVehicles)) return window._sidebarExcludedVehicles;
    const params = parseHashParams();
    window._sidebarExcludedVehicles = parseJsonVehicleList(params.get('excludedVehicles'));
    return window._sidebarExcludedVehicles;
}

function getSelectedBodyTypes() {
    if (Array.isArray(window._sidebarBodyTypes)) {
        return window._sidebarBodyTypes.filter(Boolean);
    }
    const params = parseHashParams();
    const raw = params.get('bodyType') || params.get('bodyTypes') || '';
    const parsed = raw.split(',').map(s => s.trim()).filter(Boolean);
    window._sidebarBodyTypes = parsed;
    return parsed;
}

function setSelectedBodyTypes(types, triggerFilter = true) {
    const clean = [...new Set((types || []).map(s => String(s || '').trim()).filter(Boolean))];
    window._sidebarBodyTypes = clean;
    const bodySelect = document.getElementById('sidebarBodyType');
    if (bodySelect) {
        bodySelect.dataset.multiValue = clean.join(',');
        window._syncingBodySelect = true;
        bodySelect.value = clean[clean.length - 1] || '';
        bodySelect._syncCustomSelect?.();
        bodySelect._syncBodyTiles?.();
        window._syncingBodySelect = false;
    }
    if (triggerFilter && !window._isPrefilling) {
        updateUrlParamsFromInputs();
        updateFiltersUI();
        applySidebarFilters();
    }
}

window._toggleSidebarBodyType = function(targetType) {
    if (!targetType) {
        setSelectedBodyTypes([], true);
        return;
    }
    const current = getSelectedBodyTypes();
    const isSuv = targetType === 'SUV' || targetType === 'Terensko';
    const exists = current.some(x => x === targetType || (isSuv && (x === 'SUV' || x === 'Terensko')));
    const next = exists
        ? current.filter(x => x !== targetType && !(isSuv && (x === 'SUV' || x === 'Terensko')))
        : [...current, targetType];
    setSelectedBodyTypes(next, true);
};

function carMatchesVehicleEntry(car, entry) {
    if (!entry || !entry.make) return true;
    if (!makesMatch(car.make, entry.make)) return false;
    if (entry.model && !modelsMatch(car.model, entry.model)) return false;
    if (entry.variant && !variantsMatch(car, entry.variant)) return false;
    if (entry.linija) {
        const lineLower = entry.linija.toLowerCase();
        const carLine = (car.line || car.linija || '').toLowerCase();
        const titleStr = (car.title || '').toLowerCase();
        const subtitleStr = (car.subtitle || '').toLowerCase();
        const equipmentStr = (car.equipment || []).join(' ').toLowerCase();
        if (!(carLine === lineLower || titleStr.includes(lineLower) || subtitleStr.includes(lineLower) || equipmentStr.includes(lineLower))) {
            return false;
        }
    }
    return true;
}

function renderSidebarVehicleCards() {
    const cardsEl = document.getElementById('sidebarVehicleCards');
    const excludedSection = document.getElementById('sidebarExcludedVehiclesSection');
    const excludedCardsEl = document.getElementById('sidebarExcludedVehicleCards');
    const vehicles = getSidebarVehicles();
    const excludedVehicles = getSidebarExcludedVehicles();

    if (cardsEl) {
        cardsEl.innerHTML = '';
        cardsEl.style.display = vehicles.length > 0 ? 'flex' : 'none';
        vehicles.forEach((v, idx) => {
            const card = document.createElement('div');
            card.className = 'vehicle-entry-card ah-sidebar-vec';
            const logo = v.make ? getBrandLogo(v.make) : null;
            const logoHtml = logo ? `<span class="sidebar-vec-logo-wrap"><img class="sidebar-vec-logo" src="${escHtml(logo)}" alt="${escHtml(v.make)}" onerror="this.parentElement.style.display='none'"></span>` : '';
            let parts = `${logoHtml}<span class="vec-make">${escHtml(v.make)}</span>`;
            if (v.model) parts += `<span class="vec-sep">›</span><span class="vec-model">${escHtml(v.model)}</span>`;
            if (v.variant) parts += `<span class="vec-sep">›</span><span class="vec-variant">${escHtml(v.variant)}</span>`;
            if (v.linija) parts += `<span class="vec-sep">›</span><span class="vec-linija">${escHtml(v.linija)}</span>`;
            card.innerHTML = `<div class="vec-info">${parts}</div><button type="button" class="vec-remove" aria-label="Odstrani">&times;</button>`;
            card.querySelector('.vec-remove').addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window._sidebarVehicles = getSidebarVehicles().filter((_, i) => i !== idx);
                renderSidebarVehicleCards();
                updateUrlParamsFromInputs();
                updateFiltersUI();
                applySidebarFilters();
            });
            cardsEl.appendChild(card);
        });
    }

    if (excludedSection && excludedCardsEl) {
        excludedCardsEl.innerHTML = '';
        excludedSection.style.display = excludedVehicles.length > 0 ? 'flex' : 'none';
        excludedVehicles.forEach((v, idx) => {
            const card = document.createElement('div');
            card.className = 'vehicle-entry-card vec-excluded ah-sidebar-vec';
            const logo = v.make ? getBrandLogo(v.make) : null;
            const logoHtml = logo ? `<span class="sidebar-vec-logo-wrap"><img class="sidebar-vec-logo" src="${escHtml(logo)}" alt="${escHtml(v.make)}" onerror="this.parentElement.style.display='none'"></span>` : '';
            let parts = `${logoHtml}<span class="vec-make">${escHtml(v.make)}</span>`;
            if (v.model) parts += `<span class="vec-sep">›</span><span class="vec-model">${escHtml(v.model)}</span>`;
            if (v.variant) parts += `<span class="vec-sep">›</span><span class="vec-variant">${escHtml(v.variant)}</span>`;
            if (v.linija) parts += `<span class="vec-sep">›</span><span class="vec-linija">${escHtml(v.linija)}</span>`;
            card.innerHTML = `<div class="vec-info">${parts}</div><button type="button" class="vec-remove" aria-label="Odstrani">&times;</button>`;
            card.querySelector('.vec-remove').addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window._sidebarExcludedVehicles = getSidebarExcludedVehicles().filter((_, i) => i !== idx);
                renderSidebarVehicleCards();
                updateUrlParamsFromInputs();
                updateFiltersUI();
                applySidebarFilters();
            });
            excludedCardsEl.appendChild(card);
        });
    }
}

function readCurrentSidebarVehicleSelection() {
    const makeEl = document.getElementById('sidebarMake');
    const modelEl = document.getElementById('sidebarModel');
    const variantEl = document.getElementById('sidebarVariant');
    const lineEl = document.getElementById('sidebarLine');
    let make = makeEl?.value || '';
    let model = modelEl?.value || '';
    let variant = variantEl?.value || '';
    let linija = lineEl?.value || '';

    if (!make && model.includes('::')) {
        const [mMake, mModel] = model.split('::');
        make = mMake;
        model = mModel;
    }
    if (variant.includes('::')) {
        const [vModel, vVariant] = variant.split('::');
        if (!model) model = vModel;
        variant = vVariant;
    }
    return {
        make: make.trim(),
        model: model.trim(),
        variant: variant.trim(),
        linija: linija.trim()
    };
}

function enrichSidebarCatalog(rawCatalog) {
    const data = { ...(rawCatalog || {}) };
    (_allActiveListings || []).forEach(car => {
        if (!car.make || !car.model) return;
        let targetMake = car.make;
        if (!data[targetMake]) {
            const existingMake = Object.keys(data).find(k => makesMatch(k, targetMake));
            if (existingMake) targetMake = existingMake;
            else data[targetMake] = {};
        } else {
            data[targetMake] = { ...data[targetMake] };
        }

        const makeModels = data[targetMake];
        // Find if an equivalent model exists in catalog
        const existingModel = Object.keys(makeModels).find(m => modelsMatch(m, car.model));
        const modelKey = existingModel || car.model;

        const existingEntry = makeModels[modelKey];
        const trimCandidate = (car.variant || car.subtitle || '').trim();
        if (!existingEntry) {
            makeModels[modelKey] = trimCandidate ? [trimCandidate] : [];
        } else if (trimCandidate) {
            const currentTrims = getModelVariants(existingEntry).map(x => typeof x === 'object' ? x.trim : x).filter(Boolean);
            if (!currentTrims.some(t => t.toLowerCase() === trimCandidate.toLowerCase())) {
                if (Array.isArray(existingEntry)) {
                    makeModels[modelKey] = [...existingEntry, trimCandidate];
                } else if (existingEntry && Array.isArray(existingEntry.trims)) {
                    makeModels[modelKey] = {
                        ...existingEntry,
                        trims: [...existingEntry.trims, trimCandidate]
                    };
                }
            }
        }
    });
    return data;
}

function loadSidebarBrands(category, onReady) {
    const makeSelect = document.getElementById("sidebarMake");
    if (!makeSelect) return;

    const file = brandsFileFor(category);

    const resetMake = (rawData) => {
        const data = enrichSidebarCatalog(rawData);
        window._sidebarRawBrandModelData = rawData;
        window._sidebarBrandModelData = data;
        const params = parseHashParams();
        const urlMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
        const prevBrand = urlMakes[0] || makeSelect.value;
        makeSelect.innerHTML = '<option value="">Vse znamke</option>';

        // Count active listings per brand for helpful badges
        const brandCounts = {};
        (_allActiveListings || []).forEach(car => {
            if (!car.make) return;
            const matchedKey = Object.keys(data).find(k => makesMatch(k, car.make)) || car.make;
            brandCounts[matchedKey] = (brandCounts[matchedKey] || 0) + 1;
        });

        const formatBrandText = (brand) => {
            if (PLATFORM.id === 'avto') return brand;
            const cnt = brandCounts[brand] || 0;
            return cnt > 0 ? `${brand} (${cnt})` : brand;
        };

        const cat = category || (PLATFORM.id === 'navtika' ? 'plovila' : 'avto');
        const popular = popularBrandsFor(cat).filter(b => data[b]);
        if (popular.length) {
            const heading = document.createElement("option");
            heading.value = '';
            heading.textContent = t('ah_popular_brands', 'Priljubljene znamke');
            heading.disabled = true;
            heading.dataset.popularLabel = 'true';
            makeSelect.appendChild(heading);

            popular.forEach(brand => {
                const o = document.createElement("option");
                o.value = brand;
                o.textContent = formatBrandText(brand);
                o.dataset.popular = 'true';
                if (brand === prevBrand) o.selected = true;
                makeSelect.appendChild(o);
            });
        }

        const otherHeading = document.createElement("option");
        otherHeading.value = '';
        otherHeading.textContent = t('ah_all_brands', 'Vse znamke A–Ž');
        otherHeading.disabled = true;
        otherHeading.dataset.popularLabel = 'true';
        makeSelect.appendChild(otherHeading);

        Object.keys(data).sort().forEach(brand => {
            if (!popular.includes(brand)) {
                const o = document.createElement("option");
                o.value = brand;
                o.textContent = formatBrandText(brand);
                if (brand === prevBrand) o.selected = true;
                makeSelect.appendChild(o);
            }
        });
        if (prevBrand && data[prevBrand]) {
            makeSelect.value = prevBrand;
        } else {
            makeSelect.value = '';
        }
        initCustomSelects();
        makeSelect._syncCustomSelect?.();
        if (PLATFORM.id === 'avto') void showBrandInventory(makeSelect, cat);
        if (typeof onReady === 'function') onReady();
    };

    if (file === _sidebarBrandFile && window._sidebarRawBrandModelData) {
        resetMake(window._sidebarRawBrandModelData);
        return;
    }

    _sidebarBrandFile = file;
    fetch(file)
        .then(res => res.json())
        .then(resetMake)
        .catch(err => console.error('[Oglasi] brand file load failed:', file, err));

    if (!window._vehicleLinesData) {
        fetch('/json/vehicle_lines.json')
            .then(res => res.json())
            .then(data => {
                window._vehicleLinesData = data;
                updateFiltersUI();
            })
            .catch(() => {});
    }
}

function updateSidebarHybridGroup() {
    const hibridCheck = document.getElementById("sidebarFuelHibrid");
    const group = document.getElementById("sidebarHybridTypeGroup");
    if (hibridCheck && group) {
        const isChecked = hibridCheck.checked;
        group.style.display = isChecked ? 'flex' : 'none';
        if (!isChecked) {
            group.querySelectorAll("input[type=checkbox]").forEach(cb => {
                if (cb.checked) {
                    cb.checked = false;
                    cb.dispatchEvent(new Event('change'));
                }
            });
        }
    }
}

function setupLoadMore() {
    let btn = document.getElementById('oglasiLoadMoreBtn');
    if (!btn) {
        const container = document.getElementById('carListingsContainer');
        if (!container) return;
        btn = document.createElement('div');
        btn.id = 'oglasiLoadMoreBtn';
        btn.style.cssText = 'text-align:center;padding:2rem 0;';
        container.insertAdjacentElement('afterend', btn);
    }

    const render = () => {
        if (_hasMore) {
            btn.innerHTML = `<button style="padding:0.75rem 2.5rem;background:linear-gradient(135deg,#f97316,#ea580c);color:#fff;border:none;border-radius:9999px;font-size:0.95rem;font-weight:700;cursor:pointer;box-shadow:0 4px 14px rgba(249,115,22,0.3);" id="oglasiLoadMoreInner">Naloži več oglasov</button>`;
            document.getElementById('oglasiLoadMoreInner')?.addEventListener('click', loadMoreListings);
        } else {
            btn.innerHTML = '';
        }
    };

    render();
    window._oglasiRefreshLoadMore = render;
}

async function loadMoreListings() {
    if (_loadingMore || !_hasMore) return;
    _loadingMore = true;

    const btn = document.getElementById('oglasiLoadMoreInner');
    if (btn) { btn.disabled = true; btn.textContent = 'Nalagam...'; }

    try {
        const page = await getListingsPaged({ lastDoc: _lastDoc, pageSize: 24 });
        _lastDoc = page.lastDoc;
        _hasMore = page.hasMore;
        const newItems = page.listings.filter(isPrimaryItem);
        _allActiveListings = [..._allActiveListings, ...newItems];
        if (window._sidebarRawBrandModelData) {
            window._sidebarBrandModelData = enrichSidebarCatalog(window._sidebarRawBrandModelData);
        }
        // Re-apply current filters to the expanded set
        applySidebarFilters();
    } catch (e) {
        console.error('Failed to load more listings:', e);
    } finally {
        _loadingMore = false;
        if (window._oglasiRefreshLoadMore) window._oglasiRefreshLoadMore();
    }
}

async function initSidebarFiltering({ retry = false } = {}) {
    // Show skeleton placeholders while the first page loads.
    const _feedContainer = document.getElementById('carListingsContainer');
    if (_feedContainer) renderLoading(_feedContainer, { skeleton: 'cards', rows: 8, viewMode: currentViewMode });

    _vehicleInventoryReady = false;
    if (!retry) populateAndBindSidebarControls();

    if (isVehicleSearch()) {
        _allActiveListings = [];
        _vehicleInventoryReady = true;
        _hasMore = false;
        _visibleVehicleResults = VEHICLE_RESULT_PAGE_SIZE;
        const sort = document.getElementById('sortSelect');
        if (sort) {
            sort.value = parseHashParams().get('sort') || '';
            sort._syncCustomSelect?.();
        }
        applySidebarFilters();
        return;
    }

    // 1. Fetch first page of listings
    try {
        const page = await getListingsPaged({ lastDoc: null, pageSize: 24 });
        if (!_feedContainer?.isConnected) return;
        _lastDoc = page.lastDoc;
        _hasMore = page.hasMore;
        // Exclude parts & tires — those live under "Gume in deli", not the vehicle feed.
        _allActiveListings = page.listings.filter(isPrimaryItem);
    } catch (e) {
        if (!_feedContainer?.isConnected) return;
        console.error("Failed to load listings, using SAMPLE_LISTINGS only:", e);
        _allActiveListings = [...SAMPLE_LISTINGS].filter(isPrimaryItem);
    }
    applySidebarFilters();
    setupLoadMore();
}

function populateAndBindSidebarControls() {
    // 2. Populate fields
    const makeSelect = document.getElementById("sidebarMake");
    const yearFromSelect = document.getElementById("sidebarYearFrom");
    const yearToSelect = document.getElementById("sidebarYearTo");
    if (!makeSelect) return;

    // Years
    const currentYear = new Date().getFullYear();
    if (yearFromSelect) yearFromSelect.innerHTML = '<option value="">Od</option>';
    if (yearToSelect) yearToSelect.innerHTML = '<option value="">Do</option>';
    for (let y = currentYear; y >= 1980; y--) {
        if (yearFromSelect) {
            const o1 = document.createElement("option"); o1.value = y; o1.textContent = y; yearFromSelect.appendChild(o1);
        }
        if (yearToSelect) {
            const o2 = document.createElement("option"); o2.value = y; o2.textContent = y; yearToSelect.appendChild(o2);
        }
    }
    initCustomSelects();

    // Country + Region selects (with localStorage persistence)
    const countrySelect = document.getElementById('sidebarCountry');
    const regionSelect = document.getElementById('sidebarRegion');
    if (countrySelect && regionSelect) {
        const savedCountry = localStorage.getItem(lsKey('filterCountry')) || '';
        const savedRegion = localStorage.getItem(lsKey('filterRegion')) || '';

        // Populate countries
        COUNTRIES.forEach(c => {
            const o = document.createElement('option');
            o.value = c.code;
            o.textContent = c.label;
            countrySelect.appendChild(o);
        });

        const populateRegions = (countryCode, selectValue) => {
            regionSelect.innerHTML = '<option value="">Vse regije</option>';
            if (countryCode) {
                getRegions(countryCode).forEach(r => {
                    const o = document.createElement('option');
                    o.value = r;
                    o.textContent = r;
                    regionSelect.appendChild(o);
                });
                regionSelect.disabled = false;
            } else {
                regionSelect.disabled = true;
            }
            if (selectValue) regionSelect.value = selectValue;
            regionSelect._syncCustomSelect?.();
        };

        // Restore saved selection
        if (savedCountry) {
            countrySelect.value = savedCountry;
            populateRegions(savedCountry, savedRegion);
        } else {
            regionSelect.disabled = true;
        }

        // Apply custom select styling
        initCustomSelects();

        countrySelect.addEventListener('change', () => {
            const code = countrySelect.value;
            localStorage.setItem(lsKey('filterCountry'), code);
            localStorage.setItem(lsKey('filterRegion'), '');
            populateRegions(code, '');
            updateUrlParamsFromInputs();
            applySidebarFilters();
        });

        regionSelect.addEventListener('change', () => {
            localStorage.setItem(lsKey('filterRegion'), regionSelect.value);
            updateUrlParamsFromInputs();
            applySidebarFilters();
        });
    }

    // Brands — load the file matching the current category (avto/moto/gospodarska)
    const initialCat = parseHashParams().get('cat') || '';
    loadSidebarBrands(initialCat, () => {
        // Vehicle results already start from the URL, independently of the brand catalogue.
        prefillSidebarFromUrl(!isVehicleSearch());
    });

    // 3. Bind events
    const modelSelect = document.getElementById("sidebarModel");
    const variantSelect = document.getElementById("sidebarVariant");
    const lineSelect = document.getElementById("sidebarLine");
    const form = document.getElementById("sidebarFiltersForm");
    const resetBtn = document.getElementById("sidebarResetBtn");

    makeSelect.addEventListener("change", () => {
        if (window._isPrefilling) return;
        const brand = makeSelect.value;
        if (!brand) {
            updateUrlParams([], [], [], []);
            return;
        }

        const params = parseHashParams();
        const prevMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
        const prevModels = params.get('model') ? params.get('model').split(',').map(s => s.trim()).filter(Boolean) : [];
        const prevVariants = params.get('variant') ? params.get('variant').split(',').map(s => s.trim()).filter(Boolean) : [];
        const prevLines = params.get('line') ? params.get('line').split(',').map(s => s.trim()).filter(Boolean) : [];

        // Switching brand replaces the active brand (or keeps compatible models if same brand)
        const isSameBrand = prevMakes.length === 1 && prevMakes[0] === brand;
        const data = window._sidebarBrandModelData || {};
        const validModels = isSameBrand ? prevModels.filter(m => data[brand]?.[m]) : [];
        const validVariants = isSameBrand ? prevVariants : [];
        const linesData = window._vehicleLinesData || {};
        const validLines = prevLines.filter(l => (linesData[brand] || []).includes(l));

        updateUrlParams([brand], validModels, validVariants, validLines);
    });

    if (modelSelect) {
        modelSelect.addEventListener("change", () => {
            if (window._isPrefilling) return;
            const rawModel = modelSelect.value;

            const params = parseHashParams();
            const selectedMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
            const selectedLines = params.get('line') ? params.get('line').split(',').map(s => s.trim()).filter(Boolean) : [];

            if (!rawModel) {
                updateUrlParams(selectedMakes, [], [], selectedLines);
                return;
            }

            // Support selecting "Make::Model" directly when no brand was selected yet
            if (rawModel.includes('::')) {
                const [inferredMake, inferredModel] = rawModel.split('::');
                if (makeSelect && inferredMake) {
                    makeSelect.value = inferredMake;
                    makeSelect._syncCustomSelect?.();
                }
                updateUrlParams([inferredMake], [inferredModel], [], selectedLines);
                return;
            }

            updateUrlParams(selectedMakes, [rawModel], [], selectedLines);
        });
    }

    if (variantSelect) {
        variantSelect.addEventListener("change", () => {
            if (window._isPrefilling) return;
            const rawVariant = variantSelect.value;

            const params = parseHashParams();
            const selectedMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
            const selectedModels = params.get('model') ? params.get('model').split(',').map(s => s.trim()).filter(Boolean) : [];
            const selectedLines = params.get('line') ? params.get('line').split(',').map(s => s.trim()).filter(Boolean) : [];

            if (!rawVariant) {
                updateUrlParams(selectedMakes, selectedModels, [], selectedLines);
                return;
            }

            // Support selecting "Model::Variant" directly when only a brand was selected
            if (rawVariant.includes('::')) {
                const [inferredModel, inferredVariant] = rawVariant.split('::');
                updateUrlParams(selectedMakes, [inferredModel], [inferredVariant], selectedLines);
                return;
            }

            updateUrlParams(selectedMakes, selectedModels, [rawVariant], selectedLines);
        });
    }

    if (lineSelect) {
        lineSelect.addEventListener("change", () => {
            if (window._isPrefilling) return;
            const line = lineSelect.value;

            const params = parseHashParams();
            const selectedMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
            const selectedModels = params.get('model') ? params.get('model').split(',').map(s => s.trim()).filter(Boolean) : [];
            const selectedVariants = params.get('variant') ? params.get('variant').split(',').map(s => s.trim()).filter(Boolean) : [];

            if (!line) {
                updateUrlParams(selectedMakes, selectedModels, selectedVariants, []);
                return;
            }

            updateUrlParams(selectedMakes, selectedModels, selectedVariants, [line]);
        });
    }

    // Multi-vehicle "+ Dodaj" and "Izloči" buttons in sidebar (matching /iskanje "Več filtrov")
    const addVehicleBtn = document.getElementById("sidebarAddVehicleBtn");
    const excludeVehicleBtn = document.getElementById("sidebarExcludeVehicleBtn");
    if (addVehicleBtn) {
        addVehicleBtn.addEventListener("click", () => {
            const sel = readCurrentSidebarVehicleSelection();
            if (!sel.make) {
                showToast(t('adv_select_make_first', 'Najprej izberite znamko vozila.'), 'info');
                const trigger = makeSelect?.closest('.custom-select-wrapper')?.querySelector('.custom-select-trigger');
                trigger?.click();
                return;
            }
            const currentList = getSidebarVehicles();
            if (currentList.length >= 5) {
                showToast(t('adv_max_vehicles', 'Dodate lahko največ 5 vozil.'), 'info');
                return;
            }
            const isDup = currentList.some(v =>
                v.make === sel.make &&
                (v.model || '') === (sel.model || '') &&
                (v.variant || '') === (sel.variant || '') &&
                (v.linija || '') === (sel.linija || '')
            );
            if (!isDup) {
                window._sidebarVehicles = [...currentList, sel];
            }
            renderSidebarVehicleCards();
            updateUrlParams([], [], [], []);
        });
    }

    if (excludeVehicleBtn) {
        excludeVehicleBtn.addEventListener("click", () => {
            const sel = readCurrentSidebarVehicleSelection();
            if (!sel.make) {
                showToast(t('adv_select_make_first', 'Najprej izberite znamko vozila.'), 'info');
                const trigger = makeSelect?.closest('.custom-select-wrapper')?.querySelector('.custom-select-trigger');
                trigger?.click();
                return;
            }
            const currentExcluded = getSidebarExcludedVehicles();
            const isDup = currentExcluded.some(v =>
                v.make === sel.make &&
                (v.model || '') === (sel.model || '') &&
                (v.variant || '') === (sel.variant || '') &&
                (v.linija || '') === (sel.linija || '')
            );
            if (!isDup) {
                window._sidebarExcludedVehicles = [...currentExcluded, sel];
            }
            renderSidebarVehicleCards();
            updateUrlParams([], [], [], []);
        });
    }

    // Multi-select Karoserija (#sidebarBodyType)
    const bodyTypeSelectEl = document.getElementById("sidebarBodyType");
    if (bodyTypeSelectEl) {
        bodyTypeSelectEl.addEventListener("change", () => {
            if (window._isPrefilling || window._syncingBodySelect) return;
            const chosen = bodyTypeSelectEl.value;
            if (!chosen) {
                setSelectedBodyTypes([], true);
            } else {
                const current = getSelectedBodyTypes();
                const next = current.includes(chosen) ? current : [...current, chosen];
                setSelectedBodyTypes(next, true);
            }
        });
    }

    // Toggle fields visibility based on category
    const params = parseHashParams();
    const cat = params.get('cat');
    const carFields = document.getElementById("carSpecificFields");
    const motoFields = document.getElementById("motoSpecificFields");
    const bodyTypeField = document.getElementById("sidebarBodyType");
    const bodyTypeGroup = bodyTypeField?.closest('.form-group');
    if (carFields && motoFields) {
        if (cat === 'moto' || cat === 'motor') {
            carFields.style.display = 'none';
            carFields.querySelectorAll("input, select").forEach(el => el.disabled = true);
            motoFields.style.display = 'flex';
            motoFields.querySelectorAll("input, select").forEach(el => el.disabled = false);
            if (bodyTypeField) bodyTypeField.disabled = true;
            if (bodyTypeGroup) bodyTypeGroup.style.display = 'none';
        } else {
            carFields.style.display = 'flex';
            carFields.querySelectorAll("input, select").forEach(el => el.disabled = false);
            motoFields.style.display = 'none';
            motoFields.querySelectorAll("input, select").forEach(el => el.disabled = true);
            if (bodyTypeField) bodyTypeField.disabled = false;
            if (bodyTypeGroup) bodyTypeGroup.style.display = 'flex';
        }
    }

    const hibridCheck = document.getElementById("sidebarFuelHibrid");
    if (hibridCheck) {
        hibridCheck.addEventListener("change", updateSidebarHybridGroup);
    }
    if (form) {
        form.querySelectorAll("input, select").forEach(el => {
            if (el.classList.contains('custom-select-search')) return;
            if (el !== makeSelect && el !== modelSelect && el !== variantSelect && el !== lineSelect && el !== bodyTypeSelectEl) {
                el.addEventListener("change", () => {
                    if (window._isPrefilling) return;
                    updateUrlParamsFromInputs();
                    applySidebarFilters();
                });
                el.addEventListener("input", () => {
                    if (window._isPrefilling) return;
                    updateUrlParamsFromInputs();
                    applySidebarFilters();
                });
            }
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener("click", () => {
            window._isPrefilling = true;
            window._sidebarVehicles = [];
            window._sidebarExcludedVehicles = [];
            window._sidebarBodyTypes = [];
            renderSidebarVehicleCards();
            if (form) {
                form.reset();
                form.querySelectorAll("select").forEach(sel => {
                    sel.value = '';
                    sel._syncCustomSelect?.();
                });
                updateSidebarHybridGroup();
            }
            const bodyTypeEl = document.getElementById('sidebarBodyType');
            if (bodyTypeEl) {
                bodyTypeEl.dataset.multiValue = '';
                bodyTypeEl.value = '';
                bodyTypeEl._syncCustomSelect?.();
                bodyTypeEl._syncBodyTiles?.();
            }
            // Clear country/region and their localStorage state
            const countrySelectReset = document.getElementById('sidebarCountry');
            const regionSelectReset = document.getElementById('sidebarRegion');
            if (countrySelectReset) {
                countrySelectReset.value = '';
                countrySelectReset._syncCustomSelect?.();
            }
            if (regionSelectReset) {
                regionSelectReset.innerHTML = '<option value="">Vse regije</option>';
                regionSelectReset.disabled = true;
                regionSelectReset._syncCustomSelect?.();
            }
            localStorage.removeItem(lsKey('filterCountry'));
            localStorage.removeItem(lsKey('filterRegion'));

            const currentParams = parseHashParams();
            const kept = new URLSearchParams();
            if (currentParams.get('id')) kept.set('id', currentParams.get('id'));
            if (currentParams.get('cat')) kept.set('cat', currentParams.get('cat'));
            const qs = kept.toString();
            window.history.replaceState(null, '', `${window.location.pathname}${qs ? '?' + qs : ''}`);
            window._isPrefilling = false;
            updateFiltersUI();
            applySidebarFilters();
        });
    }

    bindSidebarAccordions();
}

function setAccordionState(trigger, body, open) {
    trigger.setAttribute('aria-expanded', String(open));
    if (body) {
        if (open) {
            body.style.overflow = 'hidden';
            body.style.maxHeight = body.scrollHeight + 'px';
            body.style.opacity = '1';
            setTimeout(() => {
                if (trigger.getAttribute('aria-expanded') === 'true') {
                    body.style.maxHeight = 'none';
                    body.style.overflow = 'visible';
                }
            }, 300);
        } else {
            body.style.overflow = 'hidden';
            body.style.maxHeight = body.scrollHeight + 'px';
            requestAnimationFrame(() => requestAnimationFrame(() => {
                body.style.maxHeight = '0';
                body.style.opacity = '0';
            }));
        }
    }
}

function syncCollapseAllButton() {
    const collapseBtn = document.getElementById('sidebarCollapseAllBtn');
    if (!collapseBtn) return;
    const triggers = document.querySelectorAll('#sidebarFiltersForm .adv-acc-trigger');
    const anyOpen = [...triggers].some(t => t.getAttribute('aria-expanded') === 'true');
    const labelSpan = collapseBtn.querySelector('.ah-collapse-label');
    collapseBtn.setAttribute('data-collapsed', String(!anyOpen));
    if (anyOpen) {
        if (labelSpan) {
            labelSpan.textContent = t('collapse_all', 'Skrči vse');
            labelSpan.setAttribute('data-i18n-key', 'collapse_all');
        }
        collapseBtn.setAttribute('aria-label', t('collapse_all', 'Skrči vse'));
        collapseBtn.setAttribute('title', t('collapse_all', 'Skrči vse filtre'));
    } else {
        if (labelSpan) {
            labelSpan.textContent = t('expand_all', 'Razpri vse');
            labelSpan.setAttribute('data-i18n-key', 'expand_all');
        }
        collapseBtn.setAttribute('aria-label', t('expand_all', 'Razpri vse'));
        collapseBtn.setAttribute('title', t('expand_all', 'Razpri vse filtre'));
    }
}

function bindSidebarAccordions() {
    const triggers = document.querySelectorAll('#sidebarFiltersForm .adv-acc-trigger');
    triggers.forEach((trigger, index) => {
        const accordion = trigger.closest('.adv-accordion');
        const body = accordion.querySelector('.adv-acc-body');

        if (PLATFORM.id === 'avto' && index < 2) trigger.setAttribute('aria-expanded','true');

        // Set up transition — body is always display:flex, max-height collapses it
        if (body) {
            body.style.transition = 'max-height 0.28s ease, opacity 0.28s ease';
            body.style.display = 'flex';
            const isOpen = trigger.getAttribute('aria-expanded') === 'true';
            if (!isOpen) {
                body.style.overflow = 'hidden';
                body.style.maxHeight = '0';
                body.style.opacity = '0';
            } else {
                requestAnimationFrame(() => {
                    body.style.maxHeight = 'none';
                    body.style.overflow = 'visible';
                    body.style.opacity = '1';
                });
            }
        }

        if (trigger.dataset.accordionBound) return;
        trigger.dataset.accordionBound = 'true';

        trigger.addEventListener('click', (e) => {
            if (e.target.closest('.sidebar-pill-remove') || e.target.closest('.sidebar-active-pill')) {
                return;
            }
            const isOpen = trigger.getAttribute('aria-expanded') === 'true';
            const ns = !isOpen;
            setAccordionState(trigger, body, ns);
            syncCollapseAllButton();
        });
    });

    const collapseBtn = document.getElementById('sidebarCollapseAllBtn');
    if (collapseBtn && !collapseBtn.dataset.bound) {
        collapseBtn.dataset.bound = 'true';
        collapseBtn.addEventListener('click', () => {
            const allTriggers = document.querySelectorAll('#sidebarFiltersForm .adv-acc-trigger');
            const anyOpen = [...allTriggers].some(t => t.getAttribute('aria-expanded') === 'true');
            const targetOpen = !anyOpen;
            allTriggers.forEach(trig => {
                const acc = trig.closest('.adv-accordion');
                const b = acc?.querySelector('.adv-acc-body');
                setAccordionState(trig, b, targetOpen);
            });
            syncCollapseAllButton();
        });
    }

    syncCollapseAllButton();
}

function updateSearchSidebarRelevance(params) {
    const form = document.getElementById('sidebarFiltersForm');
    if (!form) return;
    const cat = params.get('cat');
    const moto = cat === 'moto' || cat === 'motor';
    const chosen = getSidebarVehicles();
    const make = params.get('make');
    const model = params.get('model');
    const selections = chosen.length ? chosen : make && !make.includes(',') ? [{ make, model }] : [];
    const catalog = window._sidebarRawBrandModelData;
    const catalogElectric = !moto && selections.length && selections.every(selection => {
        const variants = getAvtoVariants(catalog, [selection]);
        return variants.length && variants.every(variant => normalizeSearchFuel(variant.fuel_type) === 'Elektrika');
    });
    const fuel = params.get('fuel');
    const electricOnly = fuel === 'Elektrika' || catalogElectric;
    const fuelGroup = form.querySelector('input[name="fuel"]')?.closest('.form-group');
    fuelGroup?.querySelectorAll('input[name="fuel"]').forEach(input => {
        const chip = input.closest('label');
        if (chip) chip.hidden = Boolean(catalogElectric && normalizeSearchFuel(input.value) !== 'Elektrika');
    });
    if (fuelGroup) fuelGroup.hidden = moto;
    for (const id of ['sidebarDriveType', 'sidebarEngineConfig', 'sidebarEngineType', 'sidebarEngineStroke', 'sidebarTransmission']) {
        const group = document.getElementById(id)?.closest('.form-group');
        if (group) group.hidden = Boolean(
            ['sidebarEngineType', 'sidebarEngineStroke'].includes(id) ? !moto :
                (moto && id !== 'sidebarTransmission') || (electricOnly && id !== 'sidebarDriveType'),
        );
    }
    form.querySelectorAll('.adv-accordion').forEach(section => {
        const body = section.querySelector('.adv-acc-body-inner');
        const groups = Array.from(body?.querySelectorAll('.form-group') || []);
        section.hidden = groups.length > 0 && groups.every(group => group.hidden);
    });
}

function applySidebarFilters() {
    if (!isVehicleSearch()) return applyLocalFilters();
    if (!_vehicleInventoryReady) return;
    const params = parseHashParams();
    const link = document.getElementById('sidebarAllVehicleFilters');
    if (link) link.href = advancedSearchHref(params);
    updateSearchSidebarRelevance(params);
    return searchFeed(params, (items, total, distribution, available) => {
        _allActiveListings = items;
        renderListings(items, distribution, available);
        const count = document.querySelector('.results-header h1 .ah-results-count, .results-header h1 > span:not(.ah-results-title)');
        if (count) count.textContent = '(' + countLabel(total, 'vehicles') + ')';
        const mobile = document.getElementById('mobileFilterCountBadge');
        if (mobile) mobile.textContent = total;
        updateAccordionSummaries();
        updateFiltersUI();
    }, inventory => {
        _allActiveListings = inventory;
        applyLocalFilters();
    });
}

function applyLocalFilters() {
    const params = parseHashParams();
    const yearFrom = parseInt(document.getElementById("sidebarYearFrom")?.value, 10) || 0;
    const yearTo = parseInt(document.getElementById("sidebarYearTo")?.value, 10) || Infinity;
    const priceFromInput = document.getElementById("sidebarPriceFrom")?.value;
    const priceFrom = priceFromInput ? parseFormattedNumber(priceFromInput) : 0;
    const priceInput = document.getElementById("sidebarPriceTo")?.value;
    const priceTo = PLATFORM.id==='avto'?(priceInput?parseFormattedNumber(priceInput):Infinity):parseFormattedNumber(priceInput)||Infinity;
    const mileageSelectVal = parseInt(document.getElementById("sidebarMileageTo")?.value, 10) || Infinity;

    const selectedBodyTypesList = getSelectedBodyTypes();
    const bodyType = selectedBodyTypesList.join(',');
    const powerFrom = parseInt(document.getElementById("sidebarPowerFrom")?.value, 10) || 0;
    const powerTo = parseInt(document.getElementById("sidebarPowerTo")?.value, 10) || Infinity;
    const driveType = document.getElementById("sidebarDriveType")?.value || '';
    const engineConfig = document.getElementById("sidebarEngineConfig")?.value || '';

    const engineType = document.getElementById("sidebarEngineType")?.value || '';
    const engineStroke = document.getElementById("sidebarEngineStroke")?.value || '';

    const color = document.getElementById("sidebarColor")?.value || '';
    const sellerType = document.getElementById("sidebarSellerType")?.value || '';
    const country = document.getElementById("sidebarCountry")?.value || '';
    const region = document.getElementById("sidebarRegion")?.value || '';

    const form = document.getElementById("sidebarFiltersForm");

    // Auction-board facets (present only on #/drazbe).
    let aucType = '';
    const aucTypeRadio = form ? form.querySelector('input[name="aucType"]:checked') : null;
    if (aucTypeRadio) {
        aucType = aucTypeRadio.value;
    } else {
        aucType = document.getElementById("sidebarAucType")?.value || params.get('aucType') || '';
    }

    const aucStatus = document.getElementById("sidebarAucStatus")?.value || params.get('aucStatus') || '';
    const aucReserve = document.getElementById("sidebarAucReserve")?.value || params.get('aucReserve') || '';

    const bindingEl = document.getElementById("sidebarAucBinding");
    const aucBinding = bindingEl ? (bindingEl.type === 'checkbox' ? (bindingEl.checked ? 'yes' : '') : bindingEl.value) : (params.get('aucBinding') || '');

    const cashEl = document.getElementById("sidebarAucCash");
    const aucCash = cashEl ? (cashEl.type === 'checkbox' ? (cashEl.checked ? 'yes' : '') : cashEl.value) : (params.get('aucCash') || '');

    const onlySale = document.getElementById("sidebarOnlySale")?.checked || false;
    const showNoPrice = document.getElementById("sidebarShowNoPrice")?.checked ?? true;
    let fuels = [];
    let transmissions = [];
    let conditions = [];
    if (form) {
        const fd = new FormData(form);
        fuels = fd.getAll("fuel").filter(Boolean);
        transmissions = fd.getAll("transmission").filter(Boolean);
        conditions = fd.getAll("condition").filter(Boolean);
    }

    const cat = params.get('cat');
    const najem = params.get('najem');
    const mileageToParam = Math.min(mileageSelectVal, parseInt(params.get('mileageTo'), 10) || Infinity);
    const engineHoursFromParam = parseInt(params.get('engineHoursFrom'), 10) || 0;
    const engineHoursToParam = parseInt(params.get('engineHoursTo'), 10) || Infinity;

    const selectedMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedModels = params.get('model') ? params.get('model').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedVariants = params.get('variant') ? params.get('variant').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedLines = params.get('line') ? params.get('line').split(',').map(s => s.trim()).filter(Boolean) : [];
    const addedVehicles = getSidebarVehicles();
    const excludedVehicles = getSidebarExcludedVehicles();

    const matchesCurrentDropdown = (car) => {
        if (selectedMakes.length > 0 && !selectedMakes.some(mk => makesMatch(car.make, mk))) return false;
        if (selectedModels.length > 0 && !selectedModels.some(md => modelsMatch(car.model, md))) return false;
        if (selectedVariants.length > 0 && !selectedVariants.some(v => variantsMatch(car, v))) return false;
        if (selectedLines.length > 0) {
            const carLine = (car.line || '').toLowerCase();
            const titleStr = (car.title || '').toLowerCase();
            const subtitleStr = (car.subtitle || '').toLowerCase();
            const equipmentStr = (car.equipment || []).join(' ').toLowerCase();
            const match = selectedLines.some(l => {
                const lineLower = l.toLowerCase();
                return (carLine && carLine === lineLower) || titleStr.includes(lineLower) || subtitleStr.includes(lineLower) || equipmentStr.includes(lineLower);
            });
            if (!match) return false;
        }
        return true;
    };

    const hasCurrentDropdownFilter = selectedMakes.length > 0 || selectedModels.length > 0 || selectedVariants.length > 0 || selectedLines.length > 0;

    const vehicleSearch = isVehicleSearch();
    if (vehicleSearch) {
        const link = document.getElementById('sidebarAllVehicleFilters');
        if (link) link.href = advancedSearchHref(params);
        updateSearchSidebarRelevance(params);
    }
    const filtered = _allActiveListings.filter(car => {
        if (vehicleSearch) return matchesVehicleOffer(car, params);
        if (params.get('advanced') === '1') {
            const advParams = new URLSearchParams(params);
            ['make', 'model', 'variant', 'line', 'linija', 'vehicles', 'excludedVehicles', 'bodyType', 'bodyTypes'].forEach(k => advParams.delete(k));
            if (!matchesAdvancedSearch(car, advParams)) return false;
        }
        const carCat = (car.category === 'motor' || car.category === 'moto') ? 'moto' : car.category;
        const filterCat = (cat === 'motor' || cat === 'moto') ? 'moto' : cat;
        if (filterCat && carCat !== filterCat) return false;
        if (najem === '1' && !car.isRental) return false;

        if (excludedVehicles.length > 0 && excludedVehicles.some(ev => carMatchesVehicleEntry(car, ev))) {
            return false;
        }

        if (addedVehicles.length > 0) {
            const matchesAdded = addedVehicles.some(v => carMatchesVehicleEntry(car, v));
            const matchesDropdown = hasCurrentDropdownFilter ? matchesCurrentDropdown(car) : false;
            if (!matchesAdded && !matchesDropdown) return false;
        } else if (hasCurrentDropdownFilter) {
            if (!matchesCurrentDropdown(car)) return false;
        }

        const carYear = parseInt(car.year, 10) || 0;
        if (carYear < yearFrom || (yearTo !== Infinity && carYear > yearTo)) return false;

        const carPrice = PLATFORM.id==='avto'?listingDisplayPrice(car):car.priceRaw || car.priceEur || 0;
        if (priceFrom > 0 && carPrice < priceFrom) return false;
        if (carPrice > priceTo) return false;

        if (conditions.length > 0) {
            const carCond = (car.condition || 'Rabljeno').toLowerCase();
            const matchCond = conditions.some(cond => {
                const cLower = cond.toLowerCase();
                if (cLower.includes('novo')) return carCond.includes('novo');
                if (cLower.includes('test')) return carCond.includes('test');
                if (cLower.includes('rabljeno')) return carCond.includes('rabljeno') || (!carCond.includes('novo') && !carCond.includes('test'));
                return carCond === cLower;
            });
            if (!matchCond) return false;
        }

        const carMileage = car.mileageKm || (parseInt(car.mileage?.replace(/[^0-9]/g, ''), 10) || 0);
        if (carMileage > mileageToParam) return false;

        // Operating hours (machinery). Only listings recording engineHours match.
        if (engineHoursFromParam > 0 || engineHoursToParam !== Infinity) {
            if (car.engineHours == null) return false;
            const carHours = Number(car.engineHours) || 0;
            if (carHours < engineHoursFromParam || carHours > engineHoursToParam) return false;
        }

        if (fuels.length > 0) {
            let normalizedCarFuel = car.fuel;
            if (car.fuel === 'Petrol') normalizedCarFuel = 'Bencin';
            if (car.fuel === 'Diesel') normalizedCarFuel = 'Dizel';
            if (car.fuel === 'Hybrid') normalizedCarFuel = 'Hibrid';
            if (car.fuel === 'Electric') normalizedCarFuel = 'Elektrika';
            if (car.fuel === 'Priključni hibrid') normalizedCarFuel = 'Plug-in hibrid';

            const isMatch = fuels.some(f => {
                if (f === normalizedCarFuel) return true;
                if (normalizedCarFuel === 'Hibrid' || normalizedCarFuel === 'Plug-in hibrid' || normalizedCarFuel === 'Priključni hibrid') {
                    if (f === 'Hibrid') return true;
                    const titleText = ((car.title || '') + ' ' + (car.subtitle || '')).toLowerCase();
                    if (f === 'Plug-in hibrid') {
                        return normalizedCarFuel === 'Plug-in hibrid' || normalizedCarFuel === 'Priključni hibrid' || titleText.includes('plug') || titleText.includes('phev');
                    }
                    if (f === 'Blagi hibrid') {
                        const isPlugin = normalizedCarFuel === 'Plug-in hibrid' || normalizedCarFuel === 'Priključni hibrid' || titleText.includes('plug') || titleText.includes('phev');
                        return !isPlugin;
                    }
                    if (f === 'Bencin hibrid') {
                        return titleText.includes('tsi') || titleText.includes('tfsi') || titleText.includes('bencin') || titleText.includes('petrol') || titleText.includes('i-mmd') || (!titleText.includes('tdi') && !titleText.includes('dci') && !titleText.includes('cdi') && !titleText.includes(' 2.0 d') && !titleText.includes('dizel'));
                    }
                    if (f === 'Dizel hibrid') {
                        return titleText.includes('tdi') || titleText.includes('dci') || titleText.includes('cdi') || titleText.includes('dizel') || titleText.includes('diesel') || titleText.includes(' 2.0 d');
                    }
                }
                return false;
            });
            if (!isMatch) return false;
        }

        if (transmissions.length > 0) {
            let normalizedCarTrans = car.transmission;
            if (car.transmission === 'Manual') normalizedCarTrans = 'Ročni';
            if (car.transmission === 'Automatic') normalizedCarTrans = 'Avtomatski';
            if (!transmissions.includes(normalizedCarTrans)) return false;
        }

        if (bodyType && !bodyType.split(',').some(type => matchesSearchBodyType(car, type.trim()))) return false;

        if (cat !== 'moto' && cat !== 'motor') {
            const carPower = car.powerKw || 0;
            if (carPower < powerFrom || (powerTo !== Infinity && carPower > powerTo)) return false;
            if (driveType) {
                const carDrive = (car.driveType || '').toLowerCase();
                if (driveType === 'FWD') {
                    if (!carDrive.includes('spredaj') && !carDrive.includes('fwd')) return false;
                } else if (driveType === 'RWD') {
                    if (!carDrive.includes('zadaj') && !carDrive.includes('rwd')) return false;
                } else if (driveType === 'AWD') {
                    if (!carDrive.includes('4x4') && !carDrive.includes('4matic') && !carDrive.includes('awd') && !carDrive.includes('xdrive') && !carDrive.includes('quattro')) return false;
                }
            }
            if (engineConfig) {
                const carLayout = ((car.engineLayout || '') + ' ' + (car.engineConfig || '') + ' ' + (car.subtitle || '')).toLowerCase();
                const cfgLower = engineConfig.toLowerCase();
                if (cfgLower === 'electric') {
                    if (!carLayout.includes('elektr') && car.fuel !== 'Elektrika' && car.fuel !== 'Electric') return false;
                } else if (cfgLower === 'hybrid') {
                    if (!carLayout.includes('hibrid') && !carLayout.includes('hybrid') && car.fuel !== 'Hibrid' && car.fuel !== 'Hybrid') return false;
                } else if (cfgLower.startsWith('b')) {
                    const cyl = cfgLower.slice(1);
                    if (!carLayout.includes(cfgLower) && !carLayout.includes(`boxer-${cyl}`) && !carLayout.includes(`bokser`)) return false;
                } else if (!carLayout.includes(cfgLower)) {
                    return false;
                }
            }
        }

        if (cat === 'moto' || cat === 'motor') {
            if (engineType) {
                const carEng = (car.engineType || '').toLowerCase();
                const filterEng = engineType.toLowerCase();
                if (filterEng === 'vrstni') {
                    if (!carEng.includes('vrstni') && !carEng.startsWith('i') && !carEng.startsWith('inline')) return false;
                } else if (filterEng === 'v-motor') {
                    if (!carEng.includes('v-') && !carEng.includes('v2') && !carEng.includes('v4')) return false;
                } else if (carEng !== filterEng && !carEng.includes(filterEng)) {
                    return false;
                }
            }
            if (engineStroke && car.engineStroke !== engineStroke) return false;
        }

        if (color) {
            const carColor = (car.color || '').toLowerCase();
            const filterColor = color.toLowerCase();
            if (filterColor === 'drugo') {
                const commonColors = ['bela', 'črna', 'siva', 'srebrna', 'modra', 'rdeča', 'zelena', 'rumena', 'rjava', 'zlata', 'oranžna'];
                if (commonColors.includes(carColor)) return false;
            } else {
                if (carColor !== filterColor && !carColor.includes(filterColor)) return false;
            }
        }

        if (sellerType && car.sellerType !== sellerType) return false;
        if (country) {
            const carCountry = car.location?.country || '';
            if (carCountry !== country) return false;
        }
        if (region) {
            const carRegion = car.location?.region || '';
            if (carRegion !== region) return false;
        }
        if (onlySale && !car.salePriceEur) return false;
        if (!showNoPrice) {
            const hasPrice = (car.priceRaw && car.priceRaw > 0) || (car.priceEur && car.priceEur > 0) || (car.price && car.price.toLowerCase() !== 'po dogovoru' && !car.callForPrice);
            if (!hasPrice) return false;
        }

        // ── Auction facets (type / status / reserve / binding sale / cash) ──
        if (car.entryType === 'auction' && (aucType || aucStatus || aucReserve || aucBinding || aucCash)) {
            let type = car.auctionType || 'live';
            if (type === 'regular') type = 'live'; // legacy
            if (aucType && type !== aucType) return false;
            if (aucBinding === 'yes' && !car.auctionBinding) return false;
            if (aucBinding === 'no' && car.auctionBinding) return false;
            if (aucCash === 'yes' && !car.auctionCash) return false;
            if (aucCash === 'no' && car.auctionCash) return false;
            if (aucReserve) {
                const reservePrice = Number(car.reservePriceEur) || 0;
                const currentBid = Number(car.currentBidEur ?? car.priceEur ?? car.priceRaw ?? car.startPriceEur) || 0;
                if (aucReserve === 'no_reserve' && reservePrice > 0) return false;
                if (aucReserve === 'with_reserve' && reservePrice <= 0) return false;
                if (aucReserve === 'reserve_met' && (reservePrice <= 0 || currentBid < reservePrice)) return false;
            }
            if (aucStatus) {
                const endMs = car.endsAt ? new Date(car.endsAt).getTime() : Infinity;
                const ended = endMs <= Date.now();
                if (aucStatus === 'active' && ended) return false;
                if (aucStatus === 'ended' && !ended) return false;
                if (aucStatus === 'ending_soon' && (ended || endMs - Date.now() > 24 * 3600 * 1000)) return false;
                if (aucStatus === 'upcoming' && !(type === 'prebid' && !ended)) return false;
            }
        }

        return true;
    });

    const sortVal = document.getElementById('sortSelect')?.value || '';
    if (sortVal) {
        const getPrice = (c) => PLATFORM.id === 'avto' ? (listingDisplayPrice(c) || c.priceRaw || 0) : (c.priceRaw ?? 0);
        if (sortVal === 'price-asc') filtered.sort((a, b) => (getPrice(a) || Infinity) - (getPrice(b) || Infinity));
        else if (sortVal === 'price-desc') filtered.sort((a, b) => getPrice(b) - getPrice(a));
        else if (sortVal === 'year-desc') filtered.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
        else if (sortVal === 'km-asc') filtered.sort((a, b) => (a.mileageKm ?? Infinity) - (b.mileageKm ?? Infinity));
        else if (sortVal === 'power-desc') filtered.sort((a, b) => (b.powerKw ?? 0) - (a.powerKw ?? 0));
    }

    if (vehicleSearch) renderVehicleResultPage(filtered, params);
    else renderListings(filtered);
    const countEl = document.querySelector(".results-header h1 .ah-results-count, .results-header h1 > span:not(.ah-results-title)");
    if (countEl) countEl.textContent = `(${PLATFORM.id === 'avto' ? countLabel(filtered.length, 'vehicles') : `${filtered.length} vozil`})`;
    if (!vehicleSearch) refreshResultCountFromIndex(filtered.length);
    const mobileCount = document.getElementById('mobileFilterCountBadge');
    if (mobileCount) mobileCount.textContent = filtered.length;
    updateAccordionSummaries();
    updateFiltersUI();
}

function renderVehicleResultPage(filtered, params) {
    const query = params.toString();
    if (_vehicleResultQuery !== query) _visibleVehicleResults = VEHICLE_RESULT_PAGE_SIZE;
    _vehicleResultQuery = query;
    renderListings(filtered.slice(0, _visibleVehicleResults));

    let more = document.getElementById('vehicleResultsMore');
    if (!more && filtered.length > _visibleVehicleResults) {
        more = document.createElement('button');
        more.id = 'vehicleResultsMore';
        more.type = 'button';
        more.className = 'ah-pill';
        more.textContent = 'Naloži več oglasov';
        document.getElementById('carListingsContainer')?.after(more);
    }
    if (more) {
        more.hidden = filtered.length <= _visibleVehicleResults;
        more.onclick = () => {
            _visibleVehicleResults += VEHICLE_RESULT_PAGE_SIZE;
            renderVehicleResultPage(filtered, params);
        };
    }
}

// Total result count from the search index (Typesense, per_page:0) instead of the number of
// listings loaded so far. Only used when the active filters are expressible in the index;
// otherwise (or when Typesense is unavailable) the client-side count already shown stays.
let _countSeq = 0;
async function refreshResultCountFromIndex() {
    const seq = ++_countSeq;
    try {
        const params = parseHashParams();
        const allowed = new Set(['make', 'model', 'priceFrom', 'priceTo', 'yearFrom', 'yearTo', 'sort', 'cat', 'mode', 'showNoPrice', 'advanced', 'id']);
        if ([...params.keys()].some(k => params.get(k) && !allowed.has(k))) return;
        if (params.get('mode') === 'drazbe' || params.get('mode') === 'najem') return;
        const make = params.get('make') || '';
        const model = params.get('model') || '';
        if (make.includes(',') || model.includes(',')) return;
        if (getSidebarVehicles().length || getSidebarExcludedVehicles().length) return;
        const priceTo = parseInt(params.get('priceTo'), 10);
        const yearTo = parseInt(params.get('yearTo'), 10);
        const filterBy = buildCountFilter({
            make, model,
            priceFrom: parseInt(params.get('priceFrom'), 10) || 0, priceTo: priceTo || Infinity,
            yearFrom: parseInt(params.get('yearFrom'), 10) || 0, yearTo: yearTo || Infinity,
        });
        if (!filterBy) return;
        const { countListings } = await import('../lib/search.js');
        const total = await countListings({ filterBy });
        if (total === null || seq !== _countSeq) return;
        const countEl = document.querySelector('.results-header h1 .ah-results-count, .results-header h1 > span:not(.ah-results-title)');
        if (countEl) countEl.textContent = `(${PLATFORM.id === 'avto' ? countLabel(total, 'vehicles') : `${total} vozil`})`;
    } catch { /* keep the client-side count */ }
}

function getSidebarFormState() {
    const params = parseHashParams();
    const fields = [
        'yearFrom', 'yearTo', 'priceFrom', 'priceTo', 'mileageTo', 'driveType', 
        'engineConfig', 'engineType', 'engineStroke', 'color', 'sellerType', 'country', 'region', 
        'powerFrom', 'powerTo', 'aucStatus', 'aucReserve'
    ];
    
    fields.forEach(f => {
        const field = document.getElementById(`sidebar${f.charAt(0).toUpperCase() + f.slice(1)}`);
        if (isVehicleSearch() && (!field || field.closest('[hidden]'))) return;
        const val = field?.value;
        if (val) params.set(f, PLATFORM.id==='avto'&&(f==='priceTo'||f==='priceFrom')?String(parseFormattedNumber(val)):val); else params.delete(f);
    });

    const form = document.getElementById("sidebarFiltersForm");
    const aucTypeVal = (form ? form.querySelector('input[name="aucType"]:checked')?.value : null) ?? document.getElementById('sidebarAucType')?.value;
    if (aucTypeVal) params.set('aucType', aucTypeVal); else params.delete('aucType');

    const bindingEl = document.getElementById('sidebarAucBinding');
    const bindingVal = bindingEl ? (bindingEl.type === 'checkbox' ? (bindingEl.checked ? 'yes' : '') : bindingEl.value) : '';
    if (bindingVal) params.set('aucBinding', bindingVal); else params.delete('aucBinding');

    const cashEl = document.getElementById('sidebarAucCash');
    const cashVal = cashEl ? (cashEl.type === 'checkbox' ? (cashEl.checked ? 'yes' : '') : cashEl.value) : '';
    if (cashVal) params.set('aucCash', cashVal); else params.delete('aucCash');

    const bodyTypes = getSelectedBodyTypes();
    if (bodyTypes.length > 0) params.set('bodyType', bodyTypes.join(',')); else params.delete('bodyType');

    const addedVehicles = getSidebarVehicles();
    if (addedVehicles.length > 0) params.set('vehicles', JSON.stringify(addedVehicles)); else params.delete('vehicles');

    const excludedVehicles = getSidebarExcludedVehicles();
    if (excludedVehicles.length > 0) params.set('excludedVehicles', JSON.stringify(excludedVehicles)); else params.delete('excludedVehicles');

    const onlySale = document.getElementById("sidebarOnlySale")?.checked ? 'true' : '';
    const showNoPriceEl = document.getElementById("sidebarShowNoPrice");
    const showNoPrice = showNoPriceEl ? (showNoPriceEl.checked ? '' : 'false') : '';
    if (onlySale) params.set('onlySale', onlySale); else params.delete('onlySale');
    if (showNoPrice === 'false') params.set('showNoPrice', 'false'); else params.delete('showNoPrice');

    if (form) {
        const fd = new FormData(form);
        const fuels = fd.getAll("fuel").filter(Boolean);
        const trans = fd.getAll("transmission").filter(Boolean);
        const conds = fd.getAll("condition").filter(Boolean);
        const previousFuels = (params.get('fuel') || '').split(',').map(normalizeSearchFuel);
        const normalizedFuels = fuels.map(normalizeSearchFuel);
        if (normalizedFuels.length) params.set('fuel', normalizedFuels.join(','));
        else if (!isVehicleSearch() || !previousFuels.some(fuel => ['Priključni hibrid', 'Blagi hibrid'].includes(fuel))) params.delete('fuel');
        if (isVehicleSearch() && previousFuels.includes('Hibrid') && !normalizedFuels.includes('Hibrid')) {
            params.delete('hybridType');
            params.delete('hybridEngine');
        }
        if (trans.length > 0) params.set('transmission', trans.join(',')); else params.delete('transmission');
        if (conds.length > 0) params.set('condition', conds.join(',')); else params.delete('condition');
    }
    return params;
}

function updateUrlParamsFromInputs() {
    const params = getSidebarFormState();
    const newParams = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${newParams ? '?' + newParams : ''}`);
}

function renderActivePills(containerId, values, onRemove) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';
    if (!values || values.length === 0) return;
    values.forEach(val => {
        const label = typeof val === 'object' ? val.label : val;
        if (!label) return;
        const pill = document.createElement('span');
        pill.className = 'sidebar-active-pill';
        let logoHtml = '';
        if (containerId === 'activeMake') {
            const logo = getBrandLogo(label);
            if (logo) {
                logoHtml = `<span class="sidebar-pill-logo-wrap"><img class="sidebar-pill-logo" src="${escHtml(logo)}" alt="" onerror="this.parentElement.style.display='none'"></span>`;
            }
        }
        pill.innerHTML = `${logoHtml}<span>${escHtml(label)}</span> <span role="button" tabindex="0" class="sidebar-pill-remove" aria-label="Odstrani">&times;</span>`;
        const removeBtn = pill.querySelector('.sidebar-pill-remove');
        const handleRemove = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof val === 'object' && typeof val.onRemove === 'function') {
                val.onRemove();
            } else if (onRemove) {
                onRemove(typeof val === 'object' ? val.value || label : val);
            }
        };
        removeBtn.addEventListener('click', handleRemove);
        removeBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') handleRemove(e);
        });
        container.appendChild(pill);
    });
}

function updateUrlParams(makes, models, variants, lines) {
    const params = getSidebarFormState();
    if (makes && makes.length > 0) params.set('make', makes.join(',')); else params.delete('make');
    if (models && models.length > 0) params.set('model', models.join(',')); else params.delete('model');
    if (variants && variants.length > 0) params.set('variant', variants.join(',')); else params.delete('variant');
    if (lines && lines.length > 0) params.set('line', lines.join(',')); else params.delete('line');
    const paramStr = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${paramStr ? '?' + paramStr : ''}`);
    updateFiltersUI();
    applySidebarFilters();
}

function updateAccordionSummaries() {
    const params = parseHashParams();

    // Osnovni podatki: make, model, variant, bodyType, onlySale
    const selectedMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedModels = params.get('model') ? params.get('model').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedVariants = params.get('variant') ? params.get('variant').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedLines = params.get('line') ? params.get('line').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedBodyTypes = getSelectedBodyTypes();
    const onlySale = document.getElementById('sidebarOnlySale')?.checked;
    
    const osnovniItems = [];
    selectedMakes.forEach(mk => {
        osnovniItems.push({
            label: mk,
            onRemove: () => {
                const updated = selectedMakes.filter(x => x !== mk);
                const data = window._sidebarBrandModelData;
                const remainingModels = selectedModels.filter(m => updated.some(k => data?.[k]?.[m]));
                const remainingVariants = remainingModels.length > 0 ? selectedVariants : [];
                const remainingLines = updated.length > 0 ? selectedLines : [];
                updateUrlParams(updated, remainingModels, remainingVariants, remainingLines);
            }
        });
    });
    selectedModels.forEach(md => {
        osnovniItems.push({
            label: md,
            onRemove: () => {
                const updatedModels = selectedModels.filter(x => x !== md);
                updateUrlParams(selectedMakes, updatedModels, updatedModels.length ? selectedVariants : [], selectedLines);
            }
        });
    });
    selectedVariants.forEach(vr => {
        osnovniItems.push({
            label: vr,
            onRemove: () => {
                updateUrlParams(selectedMakes, selectedModels, selectedVariants.filter(x => x !== vr), selectedLines);
            }
        });
    });
    selectedLines.forEach(ln => {
        osnovniItems.push({
            label: ln,
            onRemove: () => {
                updateUrlParams(selectedMakes, selectedModels, selectedVariants, selectedLines.filter(x => x !== ln));
            }
        });
    });
    selectedBodyTypes.forEach(bt => {
        osnovniItems.push({
            label: bt === 'Terensko' ? 'SUV' : bt,
            onRemove: () => {
                setSelectedBodyTypes(selectedBodyTypes.filter(x => x !== bt), true);
            }
        });
    });
    if (onlySale) {
        osnovniItems.push({
            label: 'Akcija',
            onRemove: () => {
                const saleEl = document.getElementById('sidebarOnlySale');
                if (saleEl) saleEl.checked = false;
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    _setAccSummary('summaryOsnovni', null, osnovniItems);

    // Cena in letnik: yearFrom, yearTo, priceTo
    const cenaItems = [];
    const yearFromEl = document.getElementById('sidebarYearFrom');
    const yearToEl = document.getElementById('sidebarYearTo');
    const priceToEl = document.getElementById('sidebarPriceTo');
    const yearFrom = yearFromEl?.value;
    const yearTo = yearToEl?.value;
    const priceTo = priceToEl?.value;
    if (yearFrom || yearTo) {
        cenaItems.push({
            label: `${yearFrom || '…'}–${yearTo || '…'}`,
            onRemove: () => {
                if (yearFromEl) { yearFromEl.value = ''; yearFromEl._syncCustomSelect?.(); }
                if (yearToEl) { yearToEl.value = ''; yearToEl._syncCustomSelect?.(); }
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    if (priceTo) {
        const cleanPriceTo = String(priceTo).replace(/\s*€\s*$/u, '').trim();
        cenaItems.push({
            label: `do ${cleanPriceTo} €`,
            onRemove: () => {
                if (priceToEl) priceToEl.value = '';
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    _setAccSummary('summaryCena', null, cenaItems);

    // Motor in pogon: fuel checkboxes, transmission, driveType, power, color
    const motorItems = [];
    const form = document.getElementById('sidebarFiltersForm');
    if (form) {
        const fuelCbs = form.querySelectorAll('input[name="fuel"]:checked');
        fuelCbs.forEach(cb => {
            motorItems.push({
                label: cb.value,
                onRemove: () => {
                    cb.checked = false;
                    updateSidebarHybridGroup();
                    updateUrlParamsFromInputs();
                    applySidebarFilters();
                }
            });
        });
        const transCbs = form.querySelectorAll('input[name="transmission"]:checked');
        transCbs.forEach(cb => {
            motorItems.push({
                label: cb.value,
                onRemove: () => {
                    cb.checked = false;
                    updateUrlParamsFromInputs();
                    applySidebarFilters();
                }
            });
        });
    }
    const driveTypeEl = document.getElementById('sidebarDriveType');
    if (driveTypeEl?.value) {
        motorItems.push({
            label: driveTypeEl.value,
            onRemove: () => {
                driveTypeEl.value = '';
                driveTypeEl._syncCustomSelect?.();
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    const powerFromEl = document.getElementById('sidebarPowerFrom');
    const powerToEl = document.getElementById('sidebarPowerTo');
    if (powerFromEl?.value || powerToEl?.value) {
        motorItems.push({
            label: `${powerFromEl?.value || '0'}–${powerToEl?.value || '∞'} kW`,
            onRemove: () => {
                if (powerFromEl) powerFromEl.value = '';
                if (powerToEl) powerToEl.value = '';
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    const colorEl = document.getElementById('sidebarColor');
    if (colorEl?.value) {
        motorItems.push({
            label: colorEl.value,
            onRemove: () => {
                colorEl.value = '';
                colorEl._syncCustomSelect?.();
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    _setAccSummary('summaryMotor', null, motorItems);

    // Prodajalec: sellerType, country, region
    const prodItems = [];
    const sellerTypeEl = document.getElementById('sidebarSellerType');
    const countryEl = document.getElementById('sidebarCountry');
    const regionEl = document.getElementById('sidebarRegion');
    const sellerType = sellerTypeEl?.value;
    const countryCode = countryEl?.value;
    const region = regionEl?.value;

    if (sellerType) {
        prodItems.push({
            label: sellerType === 'private' ? 'Privat' : 'Trgovec',
            onRemove: () => {
                if (sellerTypeEl) {
                    sellerTypeEl.value = '';
                    sellerTypeEl._syncCustomSelect?.();
                }
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    if (countryCode) {
        const countryLabel = COUNTRIES.find(c => c.code === countryCode)?.label || countryCode;
        prodItems.push({
            label: countryLabel,
            onRemove: () => {
                if (countryEl) {
                    countryEl.value = '';
                    localStorage.setItem(lsKey('filterCountry'), '');
                    localStorage.setItem(lsKey('filterRegion'), '');
                    if (regionEl) {
                        regionEl.value = '';
                        regionEl.disabled = true;
                        regionEl.innerHTML = '<option value="">Vse regije</option>';
                        regionEl._syncCustomSelect?.();
                    }
                    countryEl._syncCustomSelect?.();
                }
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    if (region) {
        prodItems.push({
            label: region,
            onRemove: () => {
                if (regionEl) {
                    regionEl.value = '';
                    localStorage.setItem(lsKey('filterRegion'), '');
                    regionEl._syncCustomSelect?.();
                }
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    _setAccSummary('summaryProdajalec', null, prodItems);
}

function _setAccSummary(id, _unused, parts) {
    const list = Array.isArray(parts) ? parts : (Array.isArray(_unused) ? _unused : []);
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML = '';
    if (!list || list.length === 0) {
        el.style.display = 'none';
        return;
    }
    el.style.display = 'inline-flex';
    list.forEach(item => {
        const label = typeof item === 'object' ? item.label : item;
        if (!label) return;
        const pill = document.createElement('span');
        pill.className = 'sidebar-active-pill acc-summary-pill';
        pill.innerHTML = `${escHtml(label)} <span role="button" tabindex="0" class="sidebar-pill-remove" aria-label="Odstrani">&times;</span>`;
        const removeBtn = pill.querySelector('.sidebar-pill-remove');
        const handleRemove = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof item === 'object' && typeof item.onRemove === 'function') {
                item.onRemove();
            }
        };
        removeBtn.addEventListener('click', handleRemove);
        removeBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') handleRemove(e);
        });
        el.appendChild(pill);
    });
}

function updateFiltersUI() {
    updateAccordionSummaries();
    const params = parseHashParams();
    const selectedMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedModels = params.get('model') ? params.get('model').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedVariants = params.get('variant') ? params.get('variant').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedLines = params.get('line') ? params.get('line').split(',').map(s => s.trim()).filter(Boolean) : [];

    renderActivePills('activeMake', selectedMakes, (val) => {
        const updated = selectedMakes.filter(x => x !== val);
        const data = window._sidebarBrandModelData;
        const remainingModels = selectedModels.filter(m => updated.some(mk => data?.[mk]?.[m]));
        const remainingVariants = remainingModels.length > 0 ? selectedVariants : [];
        const remainingLines = updated.length > 0 ? selectedLines : [];
        updateUrlParams(updated, remainingModels, remainingVariants, remainingLines);
    });

    renderActivePills('activeModel', selectedModels, (val) => {
        const updatedModels = selectedModels.filter(x => x !== val);
        updateUrlParams(selectedMakes, updatedModels, updatedModels.length ? selectedVariants : [], selectedLines);
    });

    renderActivePills('activeVariant', selectedVariants, (val) => {
        updateUrlParams(selectedMakes, selectedModels, selectedVariants.filter(x => x !== val), selectedLines);
    });

    renderActivePills('activeLine', selectedLines, (val) => {
        updateUrlParams(selectedMakes, selectedModels, selectedVariants, selectedLines.filter(x => x !== val));
    });

    // Body type (Oblika) — supports multiple selected body types
    const selectedBodyTypes = getSelectedBodyTypes();
    const currentBodyType = selectedBodyTypes[0] || '';
    const bodyPills = selectedBodyTypes.map(bt => ({
        label: bt === 'Terensko' ? 'SUV / Terensko' : bt,
        onRemove: () => {
            setSelectedBodyTypes(selectedBodyTypes.filter(x => x !== bt), true);
        }
    }));
    renderActivePills('activeBodyType', bodyPills);
    renderSidebarVehicleCards();

    // Cena & Letnik
    const cenaPills = [];
    const yFromEl = document.getElementById('sidebarYearFrom');
    const yToEl = document.getElementById('sidebarYearTo');
    const pFromEl = document.getElementById('sidebarPriceFrom');
    const pToEl = document.getElementById('sidebarPriceTo');
    const mToEl = document.getElementById('sidebarMileageTo');
    if (yFromEl?.value || yToEl?.value) {
        cenaPills.push({
            label: `${yFromEl?.value || '…'}–${yToEl?.value || '…'}`,
            onRemove: () => {
                if (yFromEl) { yFromEl.value = ''; yFromEl._syncCustomSelect?.(); }
                if (yToEl) { yToEl.value = ''; yToEl._syncCustomSelect?.(); }
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    if (pFromEl?.value) {
        const cleanFrom = String(pFromEl.value).replace(/\s*€\s*$/u, '').trim();
        cenaPills.push({
            label: `od ${cleanFrom} €`,
            onRemove: () => {
                pFromEl.value = '';
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    if (pToEl?.value) {
        const cleanTo = String(pToEl.value).replace(/\s*€\s*$/u, '').trim();
        cenaPills.push({
            label: `do ${cleanTo} €`,
            onRemove: () => {
                pToEl.value = '';
                updateUrlParamsFromInputs();
                applySidebarFilters();
            }
        });
    }
    renderActivePills('activeCenaLetnik', cenaPills);
    renderActivePills('activeMileage', mToEl && mToEl.value ? [`do ${Number(mToEl.value).toLocaleString('sl-SI', { useGrouping: 'always' })} km`] : [], () => {
        mToEl.value = '';
        mToEl._syncCustomSelect?.();
        updateUrlParamsFromInputs();
        applySidebarFilters();
    });

    // Drive type (Pogon)
    const driveTypeEl = document.getElementById('sidebarDriveType');
    renderActivePills('activeDriveType', driveTypeEl && driveTypeEl.value ? [driveTypeEl.value] : [], () => {
        driveTypeEl.value = '';
        driveTypeEl._syncCustomSelect?.();
        updateUrlParamsFromInputs();
        applySidebarFilters();
    });

    // Color (Barva)
    const colorEl = document.getElementById('sidebarColor');
    renderActivePills('activeColor', colorEl && colorEl.value ? [colorEl.value] : [], () => {
        colorEl.value = '';
        colorEl._syncCustomSelect?.();
        updateUrlParamsFromInputs();
        applySidebarFilters();
    });

    // Seller type (Tip prodajalca)
    const sellerTypeEl = document.getElementById('sidebarSellerType');
    const sVal = sellerTypeEl?.value;
    const sLabel = sVal ? (sVal === 'private' ? 'Fizična oseba' : 'Trgovec') : null;
    renderActivePills('activeSellerType', sLabel ? [sLabel] : [], () => {
        sellerTypeEl.value = '';
        sellerTypeEl._syncCustomSelect?.();
        updateUrlParamsFromInputs();
        applySidebarFilters();
    });

    // Country (Država)
    const countryEl = document.getElementById('sidebarCountry');
    const cVal = countryEl?.value;
    const cLabel = cVal ? (COUNTRIES.find(c => c.code === cVal)?.label || cVal) : null;
    renderActivePills('activeCountry', cLabel ? [cLabel] : [], () => {
        countryEl.value = '';
        localStorage.setItem(lsKey('filterCountry'), '');
        localStorage.setItem(lsKey('filterRegion'), '');
        const rEl = document.getElementById('sidebarRegion');
        if (rEl) {
            rEl.value = '';
            rEl.disabled = true;
            rEl.innerHTML = '<option value="">Vse regije</option>';
            rEl._syncCustomSelect?.();
        }
        countryEl._syncCustomSelect?.();
        updateUrlParamsFromInputs();
        applySidebarFilters();
    });

    // Region (Regija)
    const regionEl = document.getElementById('sidebarRegion');
    renderActivePills('activeRegion', regionEl && regionEl.value ? [regionEl.value] : [], () => {
        regionEl.value = '';
        localStorage.setItem(lsKey('filterRegion'), '');
        regionEl._syncCustomSelect?.();
        updateUrlParamsFromInputs();
        applySidebarFilters();
    });

    // Keep open accordions unclipped
    document.querySelectorAll('#sidebarFiltersForm .adv-accordion').forEach(acc => {
        const trigger = acc.querySelector('.adv-acc-trigger');
        const body = acc.querySelector('.adv-acc-body');
        if (trigger?.getAttribute('aria-expanded') === 'true' && body) {
            body.style.maxHeight = 'none';
            body.style.overflow = 'visible';
        }
    });

    const makeSelect = document.getElementById("sidebarMake");
    const modelSelect = document.getElementById("sidebarModel");
    const variantSelect = document.getElementById("sidebarVariant");
    const lineSelect = document.getElementById("sidebarLine");
    const lineGroup = document.getElementById("sidebarLineGroup");
    const data = window._sidebarBrandModelData;

    // Sync Make select value & custom select UI
    if (makeSelect) {
        const targetMake = selectedMakes[0] || '';
        if (makeSelect.value !== targetMake) {
            makeSelect.value = targetMake;
        }
        makeSelect._syncCustomSelect?.();
    }

    // Sync Line select & custom select UI
    if (lineSelect && lineGroup) {
        const linesData = window._vehicleLinesData || {};
        const availableLines = new Set();
        selectedMakes.forEach(mk => {
            (linesData[mk] || []).forEach(l => availableLines.add(l));
        });
        selectedLines.forEach(l => availableLines.add(l));
        lineSelect.innerHTML = '<option value="">Vse linije</option>';
        Array.from(availableLines).sort().forEach(l => {
            const o = document.createElement("option");
            o.value = l;
            o.textContent = l;
            if (selectedLines[0] === l) o.selected = true;
            lineSelect.appendChild(o);
        });
        lineSelect.value = selectedLines[0] || '';
        const hasLines = availableLines.size > 0;
        lineGroup.style.display = hasLines ? 'flex' : 'none';
        lineSelect.disabled = !hasLines;
        lineSelect._syncCustomSelect?.();
    }

    // Populate Model select (works both when a brand is selected AND when no brand is selected!)
    if (modelSelect) {
        modelSelect.innerHTML = '<option value="">Vsi modeli</option>';
        if (selectedMakes.length > 0 && data) {
            const allModels = new Set();
            selectedMakes.forEach(mk => Object.keys(data[mk] || {}).forEach(m => allModels.add(m)));
            selectedModels.forEach(m => allModels.add(m));

            // Count active listings per model and check bodyType match
            const modelCounts = {};
            const bodyMatchingModels = new Set();
            Array.from(allModels).forEach(m => {
                const cnt = (_allActiveListings || []).filter(car =>
                    selectedMakes.some(mk => makesMatch(car.make, mk)) &&
                    modelsMatch(car.model, m) &&
                    (selectedBodyTypes.length === 0 || selectedBodyTypes.includes(car.bodyType))
                ).length;
                if (cnt > 0) modelCounts[m] = cnt;

                if (selectedBodyTypes.length > 0) {
                    const types = getModelBodyTypes(data, selectedMakes[0], m, _allActiveListings);
                    if (selectedBodyTypes.some(bt => types.includes(bt))) {
                        bodyMatchingModels.add(m);
                    }
                }
            });

            const popularModelsSet = new Set();
            selectedMakes.forEach(mk => {
                getPopularModelsForBrand(mk).forEach(pm => {
                    const matched = Array.from(allModels).find(m => m.toLowerCase() === pm.toLowerCase());
                    if (matched) popularModelsSet.add(matched);
                });
            });

            const sortedModels = Array.from(allModels).sort(compareModelsAlphabetical);
            const recommended = selectedBodyTypes.length > 0
                ? sortedModels.filter(m => modelCounts[m] > 0 || bodyMatchingModels.has(m))
                : sortedModels.filter(m => modelCounts[m] > 0 || popularModelsSet.has(m));
            const recommendedSet = new Set(recommended);
            const rest = sortedModels.filter(m => !recommendedSet.has(m));

            const formatModelLabel = (m) => {
                const cnt = modelCounts[m] || 0;
                return cnt > 0 ? `${m} (${cnt})` : m;
            };

            const bodyLabelStr = selectedBodyTypes.map(bt => bt === 'Terensko' ? 'SUV' : bt).join(', ');

            if (recommended.length > 0 && rest.length > 0) {
                const recHeader = document.createElement('option');
                recHeader.value = '';
                recHeader.disabled = true;
                recHeader.dataset.popularLabel = 'true';
                recHeader.textContent = selectedBodyTypes.length > 0
                    ? `Priporočeni modeli (${bodyLabelStr})`
                    : t('ah_popular_models', 'Priljubljeni in najnovejši modeli');
                modelSelect.appendChild(recHeader);

                recommended.forEach(m => {
                    const o = document.createElement("option");
                    o.value = m;
                    o.textContent = formatModelLabel(m);
                    o.dataset.popular = 'true';
                    if (selectedModels[0] === m) o.selected = true;
                    modelSelect.appendChild(o);
                });

                const allHeader = document.createElement('option');
                allHeader.value = '';
                allHeader.disabled = true;
                allHeader.dataset.popularLabel = 'true';
                allHeader.textContent = t('ah_other_models', 'Ostali modeli (A–Ž)');
                modelSelect.appendChild(allHeader);

                rest.forEach(m => {
                    const o = document.createElement("option");
                    o.value = m;
                    o.textContent = formatModelLabel(m);
                    if (selectedModels[0] === m) o.selected = true;
                    modelSelect.appendChild(o);
                });
            } else {
                sortedModels.forEach(m => {
                    const o = document.createElement("option");
                    o.value = m;
                    o.textContent = formatModelLabel(m);
                    if (selectedModels[0] === m) o.selected = true;
                    modelSelect.appendChild(o);
                });
            }

            modelSelect.disabled = allModels.size === 0;
            modelSelect.value = selectedModels[0] || '';
            modelSelect._syncCustomSelect?.();
        } else if (data) {
            // Quick model selection even before choosing a brand: list models from active listings
            const activeModelPairs = new Map();
            (_allActiveListings || []).forEach(car => {
                if (!car.make || !car.model) return;
                if (selectedBodyTypes.length > 0 && !selectedBodyTypes.includes(car.bodyType)) return;
                const canonicalMake = Object.keys(data).find(k => makesMatch(k, car.make)) || car.make;
                const key = `${canonicalMake}::${car.model}`;
                activeModelPairs.set(key, {
                    make: canonicalMake,
                    model: car.model,
                    count: (activeModelPairs.get(key)?.count || 0) + 1
                });
            });

            if (activeModelPairs.size > 0) {
                const header = document.createElement('option');
                header.value = '';
                header.disabled = true;
                header.dataset.popularLabel = 'true';
                const bodyLabelStr = selectedBodyTypes.map(bt => bt === 'Terensko' ? 'SUV' : bt).join(', ');
                header.textContent = selectedBodyTypes.length > 0
                    ? `Modeli v oglasih (${bodyLabelStr})`
                    : 'Hitra izbira modela (iz oglasov)';
                modelSelect.appendChild(header);

                Array.from(activeModelPairs.values())
                    .sort((a, b) => a.model.localeCompare(b.model) || a.make.localeCompare(b.make))
                    .forEach(item => {
                        const o = document.createElement('option');
                        o.value = `${item.make}::${item.model}`;
                        o.textContent = `${item.model} — ${item.make} (${item.count})`;
                        modelSelect.appendChild(o);
                    });
                modelSelect.disabled = false;
            } else {
                modelSelect.disabled = true;
            }
            modelSelect.value = '';
            modelSelect._syncCustomSelect?.();
        } else {
            modelSelect.disabled = true;
            modelSelect._syncCustomSelect?.();
        }
    }

    // Populate Variant select (unlocked both when a model is chosen AND when only a brand is chosen!)
    if (variantSelect) {
        variantSelect.innerHTML = '<option value="">Vse različice</option>';
        let variantDisabled = true;
        if (data && selectedMakes.length > 0) {
            if (selectedModels.length > 0) {
                const allVariants = new Set();
                selectedMakes.forEach(mk => {
                    selectedModels.forEach(md => {
                        const eqModels = getEquivalentModels(md);
                        eqModels.forEach(eqMd => {
                            const v = getModelVariants(data[mk]?.[eqMd]);
                            v.forEach(x => x && allVariants.add(typeof x === 'object' ? x.trim : x));
                        });
                    });
                });
                selectedVariants.forEach(v => allVariants.add(v));

                Array.from(allVariants).sort().forEach(v => {
                    const o = document.createElement("option");
                    o.value = v;
                    o.textContent = v;
                    if (selectedVariants[0] === v) o.selected = true;
                    variantSelect.appendChild(o);
                });
                if (allVariants.size > 0) variantDisabled = false;
                variantSelect.value = selectedVariants[0] || '';
            } else {
                // Brand is selected, no model selected yet -> allow picking "Model · Variant" directly!
                const brandVariants = [];
                selectedMakes.forEach(mk => {
                    const modelsObj = data[mk] || {};
                    Object.keys(modelsObj).sort().forEach(md => {
                        if (selectedBodyTypes.length > 0) {
                            const mTypes = getModelBodyTypes(data, mk, md, _allActiveListings);
                            if (mTypes.length > 0 && !selectedBodyTypes.some(bt => mTypes.includes(bt))) return;
                        }
                        const vList = getModelVariants(modelsObj[md]);
                        vList.forEach(x => {
                            const trimName = typeof x === 'object' ? x.trim : x;
                            if (trimName) {
                                brandVariants.push({
                                    model: md,
                                    variant: trimName,
                                    value: `${md}::${trimName}`,
                                    label: `${md} · ${trimName}`
                                });
                            }
                        });
                    });
                });

                if (brandVariants.length > 0) {
                    brandVariants.forEach(item => {
                        const o = document.createElement("option");
                        o.value = item.value;
                        o.textContent = item.label;
                        variantSelect.appendChild(o);
                    });
                    variantDisabled = false;
                }
                variantSelect.value = '';
            }
        }
        variantSelect.disabled = variantDisabled;
        variantSelect._syncCustomSelect?.();
    }
}

function prefillSidebarFromUrl(refresh = true) {
    window._isPrefilling = true;
    const params = parseHashParams();

    window._sidebarVehicles = parseJsonVehicleList(params.get('vehicles'));
    window._sidebarExcludedVehicles = parseJsonVehicleList(params.get('excludedVehicles'));
    const rawBodyTypes = params.get('bodyType') || params.get('bodyTypes') || '';
    const parsedBodyTypes = rawBodyTypes.split(',').map(s => s.trim()).filter(Boolean);
    setSelectedBodyTypes(parsedBodyTypes, false);
    renderSidebarVehicleCards();
    
    const fields = ['yearFrom', 'yearTo', 'priceFrom', 'priceTo', 'mileageTo', 'driveType', 'engineConfig', 'engineType', 'engineStroke', 'color', 'sellerType', 'powerFrom', 'powerTo', 'aucStatus', 'aucReserve'];
    fields.forEach(f => {
        const el = document.getElementById(`sidebar${f.charAt(0).toUpperCase() + f.slice(1)}`);
        if (el && params.get(f)) {
            el.value = params.get(f);
            el._syncCustomSelect?.();
            el.dispatchEvent(new Event('change'));
        }
    });

    const paramAucType = params.get('aucType');
    if (paramAucType !== null && paramAucType !== undefined) {
        const radio = document.querySelector(`input[name="aucType"][value="${paramAucType}"]`);
        if (radio) {
            radio.checked = true;
            radio.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
            const select = document.getElementById('sidebarAucType');
            if (select) {
                select.value = paramAucType;
                select._syncCustomSelect?.();
                select.dispatchEvent(new Event('change'));
            }
        }
    }

    ['aucBinding', 'aucCash'].forEach(f => {
        const val = params.get(f);
        const el = document.getElementById(`sidebar${f.charAt(0).toUpperCase() + f.slice(1)}`);
        if (el) {
            if (el.type === 'checkbox') {
                el.checked = (val === 'yes' || val === 'true' || val === '1');
                el.dispatchEvent(new Event('change', { bubbles: true }));
            } else if (val) {
                el.value = val;
                el._syncCustomSelect?.();
                el.dispatchEvent(new Event('change'));
            }
        }
    });

    // Country → populate regions → set region
    const countryParam = params.get('country');
    const regionParam = params.get('region');
    const countrySel = document.getElementById('sidebarCountry');
    const regionSel = document.getElementById('sidebarRegion');
    if (countrySel && (countryParam || regionParam)) {
        if (countryParam) {
            countrySel.value = countryParam;
            localStorage.setItem(lsKey('filterCountry'), countryParam);
            countrySel._syncCustomSelect?.();
        }
        const codeToUse = countryParam || countrySel.value || (regionParam ? 'SI' : '');
        if (codeToUse && regionSel) {
            regionSel.innerHTML = '<option value="">Vse regije</option>';
            getRegions(codeToUse).forEach(r => {
                const o = document.createElement('option');
                o.value = r; o.textContent = r;
                regionSel.appendChild(o);
            });
            regionSel.disabled = false;
            if (regionParam) {
                regionSel.value = regionParam;
                localStorage.setItem(lsKey('filterRegion'), regionParam);
            }
            regionSel._syncCustomSelect?.();
        }
    }

    const onlySale = params.get("onlySale");
    const showNoPrice = params.get("showNoPrice");
    if (onlySale && document.getElementById("sidebarOnlySale")) document.getElementById("sidebarOnlySale").checked = onlySale === 'true';
    if (showNoPrice && document.getElementById("sidebarShowNoPrice")) document.getElementById("sidebarShowNoPrice").checked = showNoPrice !== 'false';

    const fuel = params.get("fuel");
    if (fuel || isVehicleSearch()) {
        const fList = (fuel || '').split(',').map(normalizeSearchFuel);
        document.querySelectorAll('#sidebarFiltersForm input[name="fuel"]').forEach(cb => cb.checked = fList.includes(normalizeSearchFuel(cb.value)));
    }

    const trans = params.get("transmission");
    if (trans) {
        const tList = trans.split(',');
        document.querySelectorAll('#sidebarFiltersForm input[name="transmission"]').forEach(cb => cb.checked = tList.includes(cb.value));
    }

    const cond = params.get("condition");
    if (cond) {
        const cList = cond.split(',');
        document.querySelectorAll('#sidebarFiltersForm input[name="condition"]').forEach(cb => cb.checked = cList.includes(cb.value));
    }

    updateSidebarHybridGroup();

    updateFiltersUI();

    if (refresh) applySidebarFilters();

    window._isPrefilling = false;
}

// ── Dražbe sidebar integration ────────────────────────────────────────────────
// Called by drazbe.js after it has fetched auction listings.
// Seeds _allActiveListings with the auction set and wires up the full sidebar UI
// (brand loading, year selects, accordions, events). onRender is called with the
// filtered subset whenever the sidebar changes.
let _drazbeRenderOverride = null;

export function initDrazbeFilters(auctionListings, onRender) {
    _allActiveListings = auctionListings;
    _drazbeRenderOverride = onRender;

    const makeSelect = document.getElementById('sidebarMake');
    const yearFromSelect = document.getElementById('sidebarYearFrom');
    const yearToSelect = document.getElementById('sidebarYearTo');
    if (!makeSelect) return;

    // Populate year selects
    const currentYear = new Date().getFullYear();
    if (yearFromSelect) {
        yearFromSelect.innerHTML = '<option value="">Od</option>';
        for (let y = currentYear; y >= 1980; y--) {
            const o = document.createElement('option'); o.value = y; o.textContent = y;
            yearFromSelect.appendChild(o);
        }
    }
    if (yearToSelect) {
        yearToSelect.innerHTML = '<option value="">Do</option>';
        for (let y = currentYear; y >= 1980; y--) {
            const o = document.createElement('option'); o.value = y; o.textContent = y;
            yearToSelect.appendChild(o);
        }
    }

    // Country + Region
    const countrySelect = document.getElementById('sidebarCountry');
    const regionSelect = document.getElementById('sidebarRegion');
    if (countrySelect && regionSelect) {
        COUNTRIES.forEach(c => {
            const o = document.createElement('option'); o.value = c.code; o.textContent = c.label;
            countrySelect.appendChild(o);
        });
        regionSelect.disabled = true;
        countrySelect.addEventListener('change', () => {
            const code = countrySelect.value;
            regionSelect.innerHTML = '<option value="">Vse regije</option>';
            if (code) {
                getRegions(code).forEach(r => {
                    const o = document.createElement('option'); o.value = r; o.textContent = r;
                    regionSelect.appendChild(o);
                });
                regionSelect.disabled = false;
            } else {
                regionSelect.disabled = true;
            }
            applySidebarFilters();
        });
        regionSelect.addEventListener('change', () => applySidebarFilters());
    }

    // Load brands and wire everything
    loadSidebarBrands('', () => {
        initCustomSelects();
        _wireDrazbeSidebarEvents();
        prefillSidebarFromUrl();
        applySidebarFilters();
    });

    if (window._oglasiParamsListener) {
        document.removeEventListener('routeParamsChanged', window._oglasiParamsListener);
    }
    const _onRouteParamsChanged = () => prefillSidebarFromUrl();
    document.addEventListener('routeParamsChanged', _onRouteParamsChanged);
    window._oglasiParamsListener = _onRouteParamsChanged;

    // Mobile filter toggle
    const mobileFilterToggle = document.getElementById('mobileFilterToggle');
    const oglasiSidebar = document.querySelector('.oglasi-sidebar');
    if (mobileFilterToggle && oglasiSidebar) {
        mobileFilterToggle.addEventListener('click', () => {
            const open = oglasiSidebar.classList.toggle('filters-open');
            mobileFilterToggle.classList.toggle('open', open);
            mobileFilterToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
    }

    document.querySelectorAll('.js-format-number').forEach(input => setupNumericFormatter(input));
    bindSidebarAccordions();
    if (window.lucide) window.lucide.createIcons();
}

function _wireDrazbeSidebarEvents() {
    const makeSelect = document.getElementById('sidebarMake');
    const modelSelect = document.getElementById('sidebarModel');
    const form = document.getElementById('sidebarFiltersForm');
    const resetBtn = document.getElementById('sidebarResetBtn');

    if (makeSelect) {
        makeSelect.addEventListener('change', () => {
            if (window._isPrefilling) return;
            const brand = makeSelect.value;
            const data = window._sidebarBrandModelData;
            const modelSelect = document.getElementById('sidebarModel');
            if (modelSelect) {
                modelSelect.innerHTML = '<option value="">Vsi modeli</option>';
                if (brand && data?.[brand]) {
                    Object.keys(data[brand]).sort().forEach(m => {
                        const o = document.createElement('option'); o.value = m; o.textContent = m;
                        modelSelect.appendChild(o);
                    });
                    modelSelect.disabled = false;
                } else {
                    modelSelect.disabled = true;
                }
                initCustomSelects();
            }
            applySidebarFilters();
        });
    }

    if (modelSelect) {
        modelSelect.addEventListener('change', () => applySidebarFilters());
    }

    if (form) {
        form.querySelectorAll('input, select').forEach(el => {
            if (el === makeSelect || el === modelSelect) return;
            el.addEventListener('change', () => applySidebarFilters());
            el.addEventListener('input', () => applySidebarFilters());
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener('click', () => {
            if (form) form.reset();
            const modelSelect = document.getElementById('sidebarModel');
            if (modelSelect) { modelSelect.innerHTML = '<option value="">Vsi modeli</option>'; modelSelect.disabled = true; }
            const countrySelect = document.getElementById('sidebarCountry');
            const regionSelect = document.getElementById('sidebarRegion');
            if (countrySelect) countrySelect.value = '';
            if (regionSelect) { regionSelect.innerHTML = '<option value="">Vse regije</option>'; regionSelect.disabled = true; }
            const bodySelect = document.getElementById('sidebarBodyType');
            if (bodySelect) {
                bodySelect.value = '';
                window._sidebarBodyTypes = [];
                bodySelect.dataset.multiValue = '';
                bodySelect._syncBodyTiles?.();
                bodySelect._syncCustomSelect?.();
            }
            const defaultAucRadio = document.querySelector('input[name="aucType"][value=""]');
            if (defaultAucRadio) defaultAucRadio.checked = true;
            const bindingEl = document.getElementById('sidebarAucBinding');
            if (bindingEl && bindingEl.type === 'checkbox') bindingEl.checked = false;
            const cashEl = document.getElementById('sidebarAucCash');
            if (cashEl && cashEl.type === 'checkbox') cashEl.checked = false;
            const priceFrom = document.getElementById('sidebarPriceFrom');
            if (priceFrom) priceFrom.value = '';
            const priceTo = document.getElementById('sidebarPriceTo');
            if (priceTo) priceTo.value = '';
            initCustomSelects();
            applySidebarFilters();
        });
    }
}

export function initBusinessListingsFilters(dealerListings) {
    _allActiveListings = dealerListings || [];
    _drazbeRenderOverride = null;
    _hasMore = false;

    if (PLATFORM.id === 'avto') {
        enhanceSearchLayout({ hideBreadcrumb: true });
        compareList = readVehicleComparison();
    }

    initViewToggle();
    populateAndBindSidebarControls();
    document.querySelectorAll('.js-format-number').forEach(input => setupNumericFormatter(input));
    initLegendPopup();

    const sortSelect = document.getElementById('sortSelect');
    if (sortSelect && !sortSelect.dataset.bound) {
        sortSelect.dataset.bound = 'true';
        sortSelect.addEventListener('change', () => {
            applySidebarFilters();
        });
    }

    setupMobileSplitPillAndSheets();
    if (window.lucide) window.lucide.createIcons();
}

export function destroyOglasiPage() {
    mobileSheetsCleanup?.();
    mobileSheetsCleanup = null;
    if (window._oglasiUnsubscribe) {
        window._oglasiUnsubscribe();
        delete window._oglasiUnsubscribe;
    }
    if (window._oglasiParamsListener) {
        document.removeEventListener('routeParamsChanged', window._oglasiParamsListener);
        delete window._oglasiParamsListener;
    }
}

if (window.lucide) window.lucide.createIcons();
