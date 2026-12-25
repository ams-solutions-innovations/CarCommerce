// Oglasi (Listings Board) page — Carcommerce
// Renders car listing cards + comparison tray logic

const MAX_COMPARE = 3;

import { escHtml } from '../utils/escHtml.js';
import { SAMPLE_LISTINGS } from '../data/sampleListings.js';
import { askingPrice, coverFirst, isMarineListing, vehicleName } from '../lib/listingDisplay.js';
import { openSellerContact } from '../components/autohub/contact.js';
import { CATEGORIES_NAVTIKA } from '../data/listingCategories.js';
import { currentUser } from '../lib/currentUser.js';
import { navigateTo } from '../router.js';

import { showAuthGate } from '../utils/authGate.js';
import { addToFavourites, removeFromFavourites, getFavourites } from '../services/garageService.js';
import { createResultFeed } from '../services/marketplacePage.js';
import { extraFilters, filterValueLabel, listed, matchesVessel, offersIn, sortVessels } from '../services/vesselSearch.js';
import { initCustomSelects } from '../utils/customSelect.js';
import { getCurrentLang, t } from '../core/i18n.js';
import { NO_PHOTO, showCompareLimitToast } from '../utils/listingUtils.js';
import { key as lsKey } from '../config/storageKeys.js';
import { brandsFileFor, loadCatalog } from '../data/brandFiles.js';
import { appendBrandOptions } from '../data/popularBrands.js';
import { appendModelOptions } from '../data/popularModels.js';
import { getFuelPill, getPowerPill, getYearPill, formatDisplacement } from '../utils/listingUtils.js';

import { getVehicleRating } from '../utils/valuationScore.js';
import { renderRatingBadgeCard, ratingFallbackStars } from '../utils/priceRatingUi.js';
import { getModelVariants } from '../utils/bodyType.js';
import { formatMetres, engineHoursOf, engineMakeOf, cabinsAndBerths, formatCount, vesselTypeLabel, engineMountLabel, hullMaterialLabel } from '../utils/boatUi.js';
import { conditionLabel, isVehicle, itemFacts, priceLabel } from '../utils/listingFacts.js';
import { showToast } from '../utils/toast.js';
import { openDialogFocus } from '../utils/dialogFocus.js';
import { filterPill, initFilterSheet } from '../utils/resultFilters.js';
import { renderEmpty, renderLoading } from '../utils/uiState.js';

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
    if (label) label.textContent = unit === 'kw' ? t('navtika_show_hp', 'prikaži v KM') : t('navtika_show_kw', 'prikaži v kW');
}

// ── Price Rating Logic ───────────────────────────────────────
function getPriceRating(car, allCars) {
    const yearNum = parseInt(String(car.year ?? '').split('/').pop(), 10);
    const comps = allCars.filter(c => {
        if (c.id === car.id) return false;
        if (c.segment !== car.segment) return false;
        const cYear = parseInt(String(c.year ?? '').split('/').pop(), 10);
        return c.priceRaw > 0 && Math.abs(cYear - yearNum) <= 2;
    });

    if (comps.length === 0 || !(car.priceRaw > 0)) {
        return null; // nothing to compare with, so no verdict
    }

    const avgPrice = comps.reduce((s, c) => s + c.priceRaw, 0) / comps.length;
    const ratio = car.priceRaw / avgPrice;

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
    // The comparison reads the rest from the listing, so it never shows old details.
    compareList.push({ id: car.id, title: car.title, image: coverFirst(car)[0] || car.image });
    saveCompareState();
    return true;
}

function removeFromCompare(carId) {
    compareList = compareList.filter(c => c.id !== carId);
    saveCompareState();
}

// ── Favourite toggle ─────────────────────────────────────────
async function toggleFavourite(btn, carId, car) {
    if (btn.getAttribute('aria-busy') === 'true') return;
    let user = currentUser();

    if (!user) {
        try {
            user = await showAuthGate({
                icon: '❤️',
                title: t('navtika_gate_fav_title', 'Shrani med priljubljene'),
                message: t('navtika_gate_fav_msg', 'Prijavite se, da shranite oglas med priljubljene.'),
            });
        } catch {
            return; // user cancelled
        }
    }

    const liked = btn.classList.contains('active');
    
    // Optimistic UI update
    if (liked) {
        btn.classList.remove('active');
        userFavouritesCache.delete(carId);
    } else {
        btn.classList.add('active');
        userFavouritesCache.add(carId);
    }

    // A disabled button would lose the keyboard focus.
    btn.setAttribute('aria-busy', 'true');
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
        showToast(t('navtika_fav_failed', 'Priljubljenih ni bilo mogoče posodobiti. Poskusite znova.'), 'alert-circle');
    } finally {
        btn.removeAttribute('aria-busy');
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
function renderCarCard(car) {
    const inCompare = isInCompare(car.id);
    // Display logic: 1st exterior and 1st interior if available, otherwise first 2 images
    let displayImages = [];
    if (car.images) {
        const exterior = coverFirst(car);
        if (exterior[0]) displayImages.push(exterior[0]);
        if (car.images.interior?.[0]) {
            displayImages.push(car.images.interior[0]);
        } else if (exterior[1]) {
            displayImages.push(exterior[1]);
        }
    }
    if (displayImages.length === 0) displayImages.push(car.image || NO_PHOTO);
    
    // Ensure unique images and limit to 2 for the board view
    const images = [...new Set(displayImages)].slice(0, 2);

    try {
        const rating = getPriceRating(car, SAMPLE_LISTINGS);

        // Normalise car to listing shape for getVehicleRating
        const listingShape = {
            ...car,
            id: car.id,
            make: car.make,
            model: car.model,
            year: parseInt(car.year, 10) || 0,
            priceEur: car.priceRaw,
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
            : starRating?.label;

            // Build the vessel-specific secondary pills
            const lang = getCurrentLang();
            
            // 1. Boat Category / Type
            let boatTypePill = '';
            const vesselType = isVehicle(car) ? vesselTypeLabel(car) : '';
            if (vesselType) {
                boatTypePill = `<div class="spec-pill category-pill" title="${lang === 'sl' ? 'Tip plovila' : 'Boat Type'}">
                    <i data-lucide="ship"></i>
                    <span>${escHtml(vesselType)}</span>
                </div>`;
            }

            // 2. Fuel Type
            const fuelPill = getFuelPill(car); // standard helper

            // 3. Engine Mount Type
            let mountPill = '';
            const mountLabel = engineMountLabel(car);
            if (mountLabel) {
                mountPill = `<div class="spec-pill mount-pill" title="${lang === 'sl' ? 'Tip pogona' : 'Engine Mount'}">
                    <i data-lucide="cpu"></i>
                    <span>${escHtml(mountLabel)}</span>
                </div>`;
            }

            // 4. Hull Material
            let hullPill = '';
            const hullLabel = hullMaterialLabel(car);
            if (hullLabel) {
                hullPill = `<div class="spec-pill hull-pill" title="${lang === 'sl' ? 'Material trupa' : 'Hull Material'}">
                    <i data-lucide="anchor"></i>
                    <span>${escHtml(hullLabel)}</span>
                </div>`;
            }

            // 5. Engine Manufacturer
            let engineMakePill = '';
            const engineMake = engineMakeOf(car);
            if (engineMake) {
                engineMakePill = `<div class="spec-pill engine-make-pill" title="${lang === 'sl' ? 'Znamka motorja' : 'Engine Make'}">
                    <i data-lucide="cog"></i>
                    <span>${escHtml(String(engineMake))}</span>
                </div>`;
            }

            // 6. Cabins / Berths
            let cabinsBerthsPill = '';
            if (car.cabins || car.berths) {
                const text = cabinsAndBerths(car.cabins, car.berths);
                cabinsBerthsPill = `<div class="spec-pill berths-pill" title="${lang === 'sl' ? 'Kabine / ležišča' : 'Cabins / Berths'}">
                    <i data-lucide="bed"></i>
                    <span>${escHtml(String(text))}</span>
                </div>`;
            }

            const kw = car.enginePowerKw || car.powerKw || (car.enginePowerHp ? Math.round(car.enginePowerHp / 1.35962) : (car.powerHp ? Math.round(car.powerHp / 1.35962) : null));

            return `
    <div class="listing-card" data-car-id="${car.id}">
        <!-- Image Container -->
        <div class="listing-card-img" data-current-idx="0">
            <div class="carousel-track">
                ${images.map(img => `<img src="${escHtml(img)}" alt="${escHtml(car.title)}" loading="lazy">`).join('')}
            </div>
            
            ${car.isNew ? `<span class="badge-new-pill overlay">${t('badge_new', 'NOVO')}</span>` : ''}
            ${car.isRental
                ? `<span class="rental-overlay-badge">${lang === 'sl' ? 'Najem' : 'Rental'}${car.skipperOptional ? (lang === 'sl' ? ' · skipper opcijsko' : ' · skipper optional') : ''}</span>`
                : (conditionLabel(car) ? `<span class="condition-overlay-badge">${escHtml(conditionLabel(car))}</span>` : '')}

            ${images.length > 1 ? `
                <div class="listing-carousel-dots">
                    ${images.map((_, i) => `<span class="mini-dot ${i === 0 ? 'active' : ''}"></span>`).join('')}
                </div>
                <button class="carousel-btn prev" aria-label="${t('navtika_prev_photo', 'Prejšnja fotografija')}">
                    <i data-lucide="chevron-left"></i>
                </button>
                <button class="carousel-btn next" aria-label="${t('navtika_next_photo', 'Naslednja fotografija')}">
                    <i data-lucide="chevron-right"></i>
                </button>
            ` : ''}
        </div>

        <!-- Content Area -->
        <div class="listing-card-content">
            <div class="listing-card-header">
                <div class="car-info">
                    <h2 class="listing-card-title vehicle-title">
                        <a class="vehicle-title-make-model nv-card-link" href="/oglas?id=${encodeURIComponent(car.id)}">${escHtml(isVehicle(car) && car.make ? vehicleName({ make: car.make, model: car.model }) : car.title)}</a>
                        ${(car.make && car.variant) ? `<span class="vehicle-title-variant">${escHtml(car.variant)}</span>` : ''}
                    </h2>
                </div>
                
                <div class="car-price-box">
                    <div style="display:flex;align-items:center;gap:0.4rem;">
                        <span class="price-value">${escHtml(priceLabel(car))}</span>
                        ${car.salePriceEur && askingPrice(car) && !car.isRental ? `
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

            <div class="listing-card-action-bar">
                <div class="primary-specs">
                    ${getYearPill(car.year)}
                    ${car.lengthM ? `<div class="spec-pill length-pill" title="${lang === 'sl' ? 'Dolžina' : 'Length'}"><i data-lucide="arrow-right-left"></i><span>${escHtml(formatMetres(car.lengthM))}</span></div>` : ''}
                    ${isVehicle(car) && engineHoursOf(car) !== null ? `<div class="spec-pill hours-pill" title="${lang === 'sl' ? 'Ure motorja' : 'Engine Hours'}"><i data-lucide="clock"></i><span>${formatCount(engineHoursOf(car))} h</span></div>` : ''}
                    ${getPowerPill(kw)}
                </div>
            </div>

            <div class="listing-card-specs">
                <div class="spec-row secondary">
                    <div class="spec-group-left">
                        ${itemFacts(car).slice(0, 4).map(([label, value]) => `<div class="spec-pill" title="${escHtml(label)}"><span>${escHtml(value)}</span></div>`).join('')}
                        ${boatTypePill}
                        ${fuelPill}
                        ${mountPill}
                        ${hullPill}
                        ${engineMakePill}
                        ${cabinsBerthsPill}
                    </div>
                </div>
            </div>

            <div class="note-contact-row">
                <div class="navtika-card-location">
                    ${car.location?.city || car.location?.region ? `
                    <i data-lucide="map-pin"></i>
                    <span>${escHtml(car.location.region || car.location.city || '')}</span>
                    ` : ''}
                </div>
                <div class="navtika-card-actions">
                    <button class="action-pill-btn listing-fav-btn ${userFavouritesCache.has(car.id) ? 'active' : ''}" data-car-id="${car.id}" title="${t('save_favorite', 'Shrani med priljubljene')}" aria-label="${t('save_favorite', 'Shrani med priljubljene')}">
                        <i data-lucide="heart"></i>
                    </button>
                    ${isVehicle(car) ? `<button class="action-pill-btn listing-compare-btn ${inCompare ? 'active' : ''}" data-car-id="${car.id}" title="${t('compare_btn', 'Primerjaj')}" aria-label="${t('compare_btn', 'Primerjaj')}">
                        <i data-lucide="scale"></i>
                    </button>` : ''}
                    <button class="action-pill-btn contact-btn list-contact-btn" data-car-id="${car.id}" title="${t('contact_seller', 'Kontaktiraj prodajalca')}" aria-label="${t('contact_seller', 'Kontaktiraj prodajalca')}">
                        <i data-lucide="phone"></i>
                    </button>
                </div>
            </div>
        </div>
    </div>`;
    } catch (err) {
        console.error('[renderCarCard] Error rendering car:', car?.id, err);
        return `<div class="listing-card error">${t('navtika_card_failed', 'Oglasa ni mogoče prikazati.')}</div>`;
    }
}

// ── Render All Listings ──────────────────────────────────────
function renderListings(cars) {
    const container = document.getElementById('carListingsContainer');
    if (!container) return;
    if (!cars.length) {
        const params = addressFilters();
        const offers = offersIn(params);
        const filtered = asksForMore(params) || !offers.sale || (stock && !offers.rental);
        renderEmpty(container, {
            icon: '⛵',
            titleKey: filtered ? 'navtika_no_match_title' : 'navtika_no_listings_title',
            msgKey: filtered ? 'navtika_no_match_msg' : undefined,
            cta: filtered ? { labelKey: 'navtika_clear_filters', onClick: () => document.getElementById('sidebarResetBtn')?.click() } : undefined,
        });
        return;
    }
    container.innerHTML = cars.map(renderCarCard).join('');

    if (window.lucide) window.lucide.createIcons();
    applyPowerUnit(currentPowerUnit);

    // Card click → navigate to listing
    container.querySelectorAll('.listing-card').forEach(card => {
        card.addEventListener('click', e => {
            if (e.target.closest('a') || e.target.closest('.pill-btn') || e.target.closest('.action-pill-btn') ||
                e.target.closest('.action-circle-btn') ||
                e.target.closest('.carousel-btn') || e.target.closest('.carousel-dots')) return;
            navigateTo(`/oglas?id=${card.getAttribute('data-car-id')}`);
        });
    });

    // Contact buttons
    container.querySelectorAll('.contact-btn').forEach(btn => {
        btn.addEventListener('click', e => {
            e.stopPropagation();
            const carId = btn.getAttribute('data-car-id');
            const listing = cars.find(item => String(item.id) === carId);
            if (listing) openSellerContact(listing);
        });
    });

    // Favourite buttons
    container.querySelectorAll('.listing-fav-btn').forEach(btn => {
        btn.addEventListener('click', async e => {
            e.stopPropagation();
            const carId = btn.getAttribute('data-car-id');
            const car = cars.find(c => c.id === carId);
            if (!car) return;
            await toggleFavourite(btn, carId, car);
        });
    });

    // Compare buttons
    container.querySelectorAll('.listing-compare-btn').forEach(btn => {
        btn.addEventListener('click', async e => {
            e.stopPropagation();
            const carId = btn.getAttribute('data-car-id');
            const user = currentUser();

            if (!user) {
                try {
                    await showAuthGate({
                        icon: '⚖️',
                        title: t('navtika_gate_compare_title', 'Primerjava plovil'),
                        message: t('navtika_gate_compare_msg', 'Prijavite se, da dodate plovilo v primerjavo.'),
                    });
                } catch {
                    return;
                }
            }

            const car = cars.find(c => c.id === carId);
            if (!car) return;

            if (isInCompare(carId)) {
                removeFromCompare(carId);
                btn.classList.remove('active');
            } else {
                const added = addToCompare(car);
                if (added) btn.classList.add('active');
            }
            if (window.updateHeaderCompare) window.updateHeaderCompare();
        });
    });

    // Carousel
    container.querySelectorAll('.listing-card-img').forEach(imageWrapper => {
        const track = imageWrapper.querySelector('.carousel-track');
        const dots = imageWrapper.querySelectorAll('.mini-dot');
        const prevBtn = imageWrapper.querySelector('.carousel-btn.prev');
        const nextBtn = imageWrapper.querySelector('.carousel-btn.next');
        const imagesCount = imageWrapper.querySelectorAll('img').length;

        if (imagesCount <= 1) return;
        let currentIdx = 0;

        function updateCarousel() {
            if (track) track.style.transform = `translateX(-${currentIdx * 100}%)`;
            dots.forEach((dot, i) => dot.classList.toggle('active', i === currentIdx));
        }

        prevBtn?.addEventListener('click', e => {
            e.stopPropagation();
            currentIdx = (currentIdx - 1 + imagesCount) % imagesCount;
            updateCarousel();
        });
        nextBtn?.addEventListener('click', e => {
            e.stopPropagation();
            currentIdx = (currentIdx + 1) % imagesCount;
            updateCarousel();
        });

        // Touch swipe support
        let touchStartX = 0;
        imageWrapper.addEventListener('touchstart', e => {
            touchStartX = e.touches[0].clientX;
        }, { passive: true });
        imageWrapper.addEventListener('touchend', e => {
            const dx = e.changedTouches[0].clientX - touchStartX;
            if (Math.abs(dx) < 30) return;
            e.stopPropagation();
            currentIdx = dx < 0
                ? (currentIdx + 1) % imagesCount
                : (currentIdx - 1 + imagesCount) % imagesCount;
            updateCarousel();
        });
    });

    // Async: mark already-favourited cars
    checkFavouriteStates();
}

// ── Legend popup ─────────────────────────────────────────────
function initLegendPopup() {
    const btn = document.getElementById('legendBtn');
    const overlay = document.getElementById('legendOverlay');
    const closeBtn = document.getElementById('legendCloseBtn');
    if (!btn || !overlay) return;

    let releaseFocus = null;
    const openLegend = () => {
        overlay.style.display = 'flex';
        requestAnimationFrame(() => overlay.classList.add('active'));
        releaseFocus = openDialogFocus(overlay.querySelector('.legend-card'), { onClose: closeLegend, label: t('navtika_legend', 'Legenda ikon oglasa'), initial: closeBtn });
        if (window.lucide) window.lucide.createIcons({ context: overlay });
    };

    const closeLegend = () => {
        overlay.classList.remove('active');
        releaseFocus?.();
        releaseFocus = null;
        setTimeout(() => { overlay.style.display = 'none'; }, 250);
    };

    btn.addEventListener('click', openLegend);
    closeBtn?.addEventListener('click', closeLegend);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeLegend(); });

    // Power unit buttons inside legend
    overlay.querySelectorAll('.power-unit-btn').forEach(puBtn => {
        puBtn.addEventListener('click', () => {
            applyPowerUnit(puBtn.dataset.unit);
        });
    });

    // Clicking the power toggle label also toggles
    document.getElementById('powerToggleLabel')?.addEventListener('click', () => {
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

    overlay.style.display = 'none';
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
/** `dealerStock`: the listings of one dealer, on whose page they are searched instead of the whole offer. */
export function initNavtikaOglasiPage(dealerStock = null) {
    stock = dealerStock;
    const dealer = addressFilters().get('id');
    if (stock) {
        document.querySelector('.results-header h1').firstChild.data = 'Oglasi prodajalca ';
        document.getElementById(FIELDS.sellerType).closest('.form-group').style.display = 'none';
    }
    initViewToggle(); // first, so that the placeholders have the right layout
    initFilters();
    initLegendPopup();
    if (window.updateHeaderCompare) window.updateHeaderCompare();

    // Another link to this page, or Back, changes only the address.
    window._oglasiParamsListener = event => {
        if (stock && addressFilters().get('id') !== dealer) return;
        event.preventDefault();
        showResults();
    };
    document.addEventListener('routeParamsChanged', window._oglasiParamsListener);

    initFilterSheet();

    if (window.lucide) window.lucide.createIcons();
}

// ── Filters ──────────────────────────────────────────────────────────────────
// The address holds the chosen filters. The sidebar only shows them and writes changes
// there, so links, Back and reload agree, and a filter without a field is not lost.
const FIELDS = {
    cat: 'sidebarBoatType', vtype: 'sidebarBoatSubcat', make: 'sidebarMake', model: 'sidebarModel', variant: 'sidebarVariant',
    lengthFrom: 'sidebarLengthFrom', lengthTo: 'sidebarLengthTo', berthsFrom: 'sidebarBerthsFrom', cabinsFrom: 'sidebarCabinsFrom',
    yearFrom: 'sidebarYearFrom', yearTo: 'sidebarYearTo', priceFrom: 'sidebarPriceFrom', priceTo: 'sidebarPriceTo',
    powerFrom: 'sidebarPowerFrom', powerTo: 'sidebarPowerTo', engineHoursTo: 'sidebarEngineHoursTo', engineMake: 'sidebarEngineMake',
    engineMount: 'sidebarEngineMount', fuel: 'sidebarFuel', hull: 'sidebarHull', sellerType: 'sidebarSellerType', region: 'sidebarRegion',
    sort: 'sortSelect',
};
// Fields that also list the chosen values below, each with a button to remove it.
const LISTED = {
    cat: 'activeBoatType', vtype: 'activeBoatSubcat', make: 'activeMake', model: 'activeModel', variant: 'activeVariant',
    engineMake: 'activeEngineMake', engineMount: 'activeEngineMount',
};
const UNITS = [[/^price/, '€'], [/^length/, 'm'], [/^power/, 'KM'], [/^engineHours/, 'h']];

let stock = null; // the listings of one dealer, on whose page the results are shown
let makes = {}; // makes and models offered for the chosen kind of vessel

function addressFilters() {
    const params = new URLSearchParams(window.location.search);
    // The car portal and older links call the type of vessel "bodyType".
    if (params.has('bodyType')) {
        if (!params.has('vtype')) params.set('vtype', params.get('bodyType'));
        params.delete('bodyType');
    }
    // A dealer's page starts with everything the dealer offers.
    if (stock && !params.has('prodaja') && !params.has('najem')) {
        params.set('prodaja', '1');
        params.set('najem', '1');
    }
    return params;
}

/** Whether the address holds a filter besides the kind of offer and the `known` ones. */
const asksForMore = (params, ...known) => [...params.keys()].some(name => !['id', 'sort', 'prodaja', 'najem', ...known].includes(name));

const modelsOf = make => (Array.isArray(makes[make]) ? makes[make] : Object.keys(makes[make] || {}));

function changeFilters(changes) {
    const params = addressFilters();
    const next = { ...changes };
    // Types belong to a kind of vessel, models to a make and variants to a model.
    if ('cat' in next) {
        next.vtype = '';
        if (brandsFileFor(next.cat) !== brandsFileFor(params.get('cat'))) next.make = '';
    }
    if ('make' in next) {
        const kept = listed(next.make).flatMap(modelsOf);
        next.model = listed(params.get('model')).filter(model => kept.includes(model)).join(',');
        next.vehicles = '';
    }
    if ('model' in next) next.variant = '';
    for (const [name, value] of Object.entries(next)) {
        if (value) params.set(name, value);
        else params.delete(name);
    }
    history.replaceState(history.state, '', window.location.pathname + (params.size ? `?${params}` : ''));
    showResults();
}

/** A chosen value as the field names it, also when it is not on the field's list. */
function valueLabel(name, value) {
    const option = [...(document.getElementById(FIELDS[name])?.options || [])]
        .find(({ value: offered, dataset }) => offered === value && !('added' in dataset));
    if (option) return option.text.replace(/^– /, '');
    const unit = UNITS.find(([pattern]) => pattern.test(name))?.[1];
    return unit && Number(value) ? `${Number(value).toLocaleString('sl-SI', { useGrouping: 'always' })} ${unit}` : filterValueLabel(name, value);
}

function showValue(select, name, value) {
    select.querySelector('[data-added]')?.remove();
    if (value && ![...select.options].some(option => option.value === value)) {
        // Such as a price from a shared link, or two makes from the advanced search.
        const option = new Option(listed(value).map(part => valueLabel(name, part)).join(', '), value);
        option.dataset.added = '';
        select.add(option);
    }
    select.value = value;
    if (['vtype', 'model', 'variant'].includes(name)) select.disabled = select.options.length < 2;
    select._syncCustomSelect?.();
}

function fillSidebar(params) {
    const field = name => document.getElementById(FIELDS[name]);

    const types = CATEGORIES_NAVTIKA.find(({ id }) => id === params.get('cat'))?.subs || [];
    // A single group is the whole category, which "Vse vrste" already stands for.
    const offered = types.filter(({ group }) => group || types.filter(type => !type.group).length > 1);
    field('vtype').length = 1;
    for (const { name, value, group } of offered) field('vtype').add(new Option(`${group && offered.some(type => !type.group) ? '– ' : ''}${t(name)}`, value));

    const make = params.get('make') || '';
    field('model').length = 1;
    appendModelOptions(field('model'), make, makes[make], { popularLabel: t('ah_popular_models', 'Priljubljeni in najnovejši modeli') });
    field('variant').length = 1;
    const variants = getModelVariants(makes[make]?.[params.get('model')]).map(variant => variant?.trim || variant).filter(name => typeof name === 'string');
    for (const variant of variants.sort()) field('variant').add(new Option(variant, variant));

    for (const name of Object.keys(FIELDS)) showValue(field(name), name, params.get(name) || '');
    const offers = offersIn(params);
    document.getElementById('sidebarProdajaToggle').checked = offers.sale;
    document.getElementById('sidebarNajemToggle').checked = offers.rental;

    for (const [name, id] of Object.entries(LISTED)) {
        const values = listed(params.get(name));
        document.getElementById(id).replaceChildren(...values.map(value => filterPill(valueLabel(name, value),
            () => changeFilters({ [name]: values.filter(other => other !== value).join(',') }))));
    }
    const extra = extraFilters(params);
    const others = document.getElementById('activeExtraFilters');
    others.replaceChildren(...extra.map(({ name, rest, label }) => filterPill(label, () => changeFilters({ [name]: rest }))));
    const unasked = extra.filter(filter => filter.unasked);
    if (unasked.length) {
        const note = document.createElement('p');
        note.textContent = t('navtika_filter_unstated', { filters: unasked.map(({ label }) => label).join(', ') });
        others.append(note);
    }
}

/** Outboard motors have makers of their own; every kind of vessel shares one list. */
async function loadMakes() {
    const select = document.getElementById(FIELDS.make);
    const category = addressFilters().get('cat') || 'plovila';
    const file = brandsFileFor(category);
    if (select.dataset.file === file) return;
    select.dataset.file = file;
    try {
        const loaded = await loadCatalog(file);
        if (select.dataset.file !== file || !select.isConnected) return;
        makes = loaded;
        select.length = 1;
        appendBrandOptions(select, Object.keys(makes), category, { popularLabel: t('ah_popular_brands', 'Priljubljene znamke') });
        fillSidebar(addressFilters());
    } catch (err) {
        delete select.dataset.file;
        console.error('[OglasiNavtika] brand file load failed:', file, err);
    }
}

const searchFeed = createResultFeed();
function showResults() {
    const params = addressFilters();
    fillSidebar(params);
    loadMakes();
    const show = (listings, total) => {
        renderListings(listings);
        document.querySelector('.results-header h1 span').textContent = `(${total})`;
    };
    const offers = offersIn(params);
    if (stock) {
        // Of the equipment only the price and the condition are known.
        const vesselsOnly = asksForMore(params, 'priceFrom', 'priceTo', 'condition');
        const equipment = listing => !isMarineListing(listing) && !vesselsOnly && matchesVessel({ ...listing, itemType: 'plovilo' }, params);
        const found = sortVessels(stock.filter(listing => matchesVessel(listing, params) || equipment(listing)), params.get('sort'));
        show(found, found.length);
        return;
    }
    return searchFeed(offers.sale || offers.rental ? params : null, show, inventory => {
        const found = sortVessels(inventory.filter(listing => matchesVessel(listing, params)), params.get('sort'));
        show(found, found.length);
    });
}

function initFilters() {
    renderLoading(document.getElementById('carListingsContainer'), { skeleton: 'cards', rows: 8, viewMode: currentViewMode });

    const kinds = document.getElementById(FIELDS.cat);
    for (const { id, label } of CATEGORIES_NAVTIKA) if (id !== 'deli') kinds.add(new Option(t(label), id));
    for (let year = new Date().getFullYear(); year >= 1980; year--) {
        for (const name of ['yearFrom', 'yearTo']) document.getElementById(FIELDS[name]).add(new Option(year, year));
    }
    const engineMakes = document.getElementById(FIELDS.engineMake);
    loadCatalog('izvenkrmni').then(engines => {
        appendBrandOptions(engineMakes, Object.keys(engines), 'izvenkrmni', { popularLabel: t('ah_popular_brands', 'Priljubljene znamke') });
        if (engineMakes.isConnected) fillSidebar(addressFilters());
    }).catch(err => console.error('[OglasiNavtika] engine makes load failed:', err));

    initCustomSelects();
    for (const [name, id] of Object.entries(FIELDS)) {
        document.getElementById(id).addEventListener('change', event => changeFilters({ [name]: event.target.value }));
    }
    const sale = document.getElementById('sidebarProdajaToggle');
    const rental = document.getElementById('sidebarNajemToggle');
    for (const toggle of [sale, rental]) {
        toggle.addEventListener('change', () => changeFilters({ prodaja: sale.checked ? '1' : rental.checked ? '' : '0', najem: rental.checked ? '1' : '' }));
    }
    document.getElementById('sidebarResetBtn').addEventListener('click', () => (stock
        ? navigateTo(`${window.location.pathname}?id=${addressFilters().get('id')}`, { scrollToTop: false })
        : navigateTo('/oglasi')));
    bindSidebarAccordions();
    showResults();
}

function bindSidebarAccordions() {
    document.querySelectorAll('#sidebarFiltersForm .adv-acc-trigger').forEach(trigger => {
        trigger.addEventListener('click', () => {
            const open = trigger.getAttribute('aria-expanded') !== 'true';
            trigger.setAttribute('aria-expanded', String(open));
            trigger.closest('.adv-accordion').querySelector('.adv-acc-body').style.display = open ? 'flex' : 'none';
        });
    });
}

if (window.lucide) window.lucide.createIcons();
