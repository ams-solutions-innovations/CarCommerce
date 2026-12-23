// Oglasi (Listings Board) page — Carcommerce
// Renders car listing cards + comparison tray logic

const MAX_COMPARE = 3;
const MAX_NOTE_CHARS = 110;

import { escHtml } from '../utils/escHtml.js';
import { SAMPLE_LISTINGS } from '../data/sampleListings.js';
import { coverFirst, isMarineListing } from '../lib/listingDisplay.js';
import { openSellerContact } from '../components/autohub/contact.js';
import { MAIN_CATEGORIES } from '../data/categories.navtika.js';
import { currentUser } from '../lib/currentUser.js';
import { navigateTo } from '../router.js';

import { showAuthGate } from '../utils/authGate.js';
import { addToFavourites, removeFromFavourites, isFavourite, getFavourites } from '../services/garageService.js';
import { createResultFeed } from '../services/marketplacePage.js';
import { initCustomSelects } from '../utils/customSelect.js';
import { getCurrentLang, t } from '../core/i18n.js';
import { showCompareLimitToast } from '../utils/listingUtils.js';
import { key as lsKey } from '../config/storageKeys.js';
import { brandsFileFor, loadCatalog } from '../data/brandFiles.js';
import { popularBrandsFor } from '../data/popularBrands.js';
import { renderLoading } from '../utils/uiState.js';

import {
    getFuelPill,
    getPowerPill,
    getConsumptionPill,
    getTransmissionPill,
    getYearPill,
    getKmPill,
    getDisplacementPill,
    formatDisplacement
} from '../utils/listingUtils.js';

import { getVehicleRating } from '../utils/valuationScore.js';
import { renderRatingBadgeCard, ratingFallbackStars } from '../utils/priceRatingUi.js';
import { getModelVariants } from '../utils/bodyType.js';
import { setupNumericFormatter, parseFormattedNumber } from '../utils/inputFormatters.js';
import { formatMetres, engineHoursOf, cabinsAndBerths, formatCount } from '../utils/boatUi.js';
import { showToast } from '../utils/toast.js';
import { openDialogFocus } from '../utils/dialogFocus.js';
import { renderEmpty } from '../utils/uiState.js';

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
    const rating = getPriceRating(car, SAMPLE_LISTINGS);
    compareList.push({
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
        showToast(t('navtika_fav_failed', 'Priljubljenih ni bilo mogoče posodobiti. Poskusite znova.'), 'alert-circle');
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

function getCategoryLabel(cat, lang) {
    if (!cat) return '';
    const slMap = {
        'colni': 'Čoln',
        'jadrnice': 'Jadrnica',
        'gumenjaki': 'Gumenjak',
        'jet-ski': 'Jet-ski',
        'izvenkrmni-motorji': 'Izvenkrmni motor',
        'oprema': 'Oprema'
    };
    const enMap = {
        'colni': 'Boat',
        'jadrnice': 'Sailboat',
        'gumenjaki': 'RIB / Inflatable',
        'jet-ski': 'Jet-Ski',
        'izvenkrmni-motorji': 'Outboard Engine',
        'oprema': 'Equipment'
    };
    return lang === 'sl' ? (slMap[cat] || cat) : (enMap[cat] || cat);
}

function getSubcategoryLabel(sub, lang) {
    if (!sub) return '';
    const slMap = {
        'motorni-coln': 'Motorni čoln',
        'jahte': 'Jahta',
        'jadrnica': 'Jadrnica',
        'katamaran': 'Katamaran',
        'rib': 'RIB',
        'mehki-gumenjak': 'Mehki gumenjak',
        'enotrupci': 'Enotrupna',
        'sportni': 'Športni',
        'dnevni-cruiser': 'Dnevni cruiser'
    };
    const enMap = {
        'motorni-coln': 'Motorboat',
        'jahte': 'Yacht',
        'jadrnica': 'Sailboat',
        'katamaran': 'Catamaran',
        'rib': 'RIB',
        'mehki-gumenjak': 'Inflatable',
        'enotrupci': 'Monohull',
        'sportni': 'Sport',
        'dnevni-cruiser': 'Day Cruiser'
    };
    return lang === 'sl' ? (slMap[sub] || sub) : (enMap[sub] || sub);
}

function getEngineMountLabel(mount, lang) {
    if (!mount) return '';
    const slMap = {
        'izvenkrmni': 'Izvenkrmni',
        'krmni': 'Krmni',
        'notranji': 'Notranji',
        'jadrni': 'Jadrni'
    };
    const enMap = {
        'izvenkrmni': 'Outboard',
        'krmni': 'Sterndrive',
        'notranji': 'Inboard',
        'jadrni': 'Saildrive'
    };
    return lang === 'sl' ? (slMap[mount.toLowerCase()] || mount) : (enMap[mount.toLowerCase()] || mount);
}

function getHullMaterialLabel(material, lang) {
    if (!material) return '';
    const slMap = {
        'stekloplastika': 'Stekloplastika',
        'aluminij': 'Aluminij',
        'jeklo': 'Jeklo',
        'les': 'Les',
        'pvc': 'PVC',
        'politeh': 'Politeh'
    };
    const enMap = {
        'stekloplastika': 'Fiberglass',
        'aluminij': 'Aluminum',
        'jeklo': 'Steel',
        'les': 'Wood',
        'pvc': 'PVC',
        'politeh': 'Polytec'
    };
    return lang === 'sl' ? (slMap[material.toLowerCase()] || material) : (enMap[material.toLowerCase()] || material);
}

function getEngineMake(car) {
    if (car.engineMake) return car.engineMake;
    if (car.itemType === 'motor' && car.make) return car.make;
    const text = `${car.title} ${car.subtitle}`.toLowerCase();
    const makes = ['volvo penta', 'mercury', 'yamaha', 'yanmar', 'suzuki', 'honda', 'tohatsu', 'evinrude', 'rotax', 'man', 'mercruiser', 'caterpillar', 'cummins'];
    for (const m of makes) {
        if (text.includes(m)) {
            if (m === 'volvo penta') return 'Volvo Penta';
            if (m === 'mercruiser') return 'MerCruiser';
            return m.charAt(0).toUpperCase() + m.slice(1);
        }
    }
    return '';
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
    if (displayImages.length === 0) displayImages.push(car.image || 'images/car-placeholder.png');
    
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

        const note = car.sellerNote
            ? (car.sellerNote.length > MAX_NOTE_CHARS
                ? car.sellerNote.slice(0, MAX_NOTE_CHARS) + '…'
                : car.sellerNote)
            : null;

            // Build the vessel-specific secondary pills
            const lang = getCurrentLang();
            
            // 1. Boat Category / Type
            let boatTypePill = '';
            const categoryLabel = getCategoryLabel(car.category, lang);
            const subcategoryLabel = getSubcategoryLabel(car.subcategory, lang);
            if (categoryLabel) {
                let text = categoryLabel;
                if (subcategoryLabel && subcategoryLabel !== categoryLabel) {
                    text = `${categoryLabel} (${subcategoryLabel})`;
                }
                boatTypePill = `<div class="spec-pill category-pill" title="${lang === 'sl' ? 'Tip plovila' : 'Boat Type'}">
                    <i data-lucide="ship"></i>
                    <span>${escHtml(String(text))}</span>
                </div>`;
            }

            // 2. Fuel Type
            const fuelPill = getFuelPill(car); // standard helper

            // 3. Engine Mount Type
            let mountPill = '';
            if (car.engineMountType) {
                const mountLabel = getEngineMountLabel(car.engineMountType, lang);
                mountPill = `<div class="spec-pill mount-pill" title="${lang === 'sl' ? 'Tip pogona' : 'Engine Mount'}">
                    <i data-lucide="cpu"></i>
                    <span>${escHtml(String(mountLabel))}</span>
                </div>`;
            }

            // 4. Hull Material
            let hullPill = '';
            if (car.hullMaterial) {
                const hullLabel = getHullMaterialLabel(car.hullMaterial, lang);
                hullPill = `<div class="spec-pill hull-pill" title="${lang === 'sl' ? 'Material trupa' : 'Hull Material'}">
                    <i data-lucide="anchor"></i>
                    <span>${escHtml(String(hullLabel))}</span>
                </div>`;
            }

            // 5. Engine Manufacturer
            let engineMakePill = '';
            const engineMake = getEngineMake(car);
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
                : (car.condition ? `<span class="condition-overlay-badge">${escHtml(car.condition)}</span>` : '')}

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
                        <a class="vehicle-title-make-model nv-card-link" href="/oglas?id=${encodeURIComponent(car.id)}">${escHtml(car.make || car.title)} ${car.make ? escHtml(car.model || '') : ''}</a>
                        ${(car.make && car.variant) ? `<span class="vehicle-title-variant">${escHtml(car.variant)}</span>` : ''}
                    </h2>
                </div>
                
                <div class="car-price-box">
                    <div style="display:flex;align-items:center;gap:0.4rem;">
                        <span class="price-value">${escHtml(typeof car.price === 'number' ? car.price.toLocaleString('sl-SI', { useGrouping: 'always' }) + ' €' : car.price || '—')}</span>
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

            <div class="listing-card-action-bar">
                <div class="primary-specs">
                    ${getYearPill(car.year)}
                    ${car.lengthM ? `<div class="spec-pill length-pill" title="${lang === 'sl' ? 'Dolžina' : 'Length'}"><i data-lucide="arrow-right-left"></i><span>${escHtml(formatMetres(car.lengthM))}</span></div>` : ''}
                    ${engineHoursOf(car) !== null ? `<div class="spec-pill hours-pill" title="${lang === 'sl' ? 'Ure motorja' : 'Engine Hours'}"><i data-lucide="clock"></i><span>${formatCount(engineHoursOf(car))} h</span></div>` : ''}
                    ${getPowerPill(kw)}
                </div>
            </div>

            <div class="listing-card-specs">
                <div class="spec-row secondary">
                    <div class="spec-group-left">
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
                    <button class="action-pill-btn listing-compare-btn ${inCompare ? 'active' : ''}" data-car-id="${car.id}" title="${t('compare_btn', 'Primerjaj')}" aria-label="${t('compare_btn', 'Primerjaj')}">
                        <i data-lucide="scale"></i>
                    </button>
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
        const filtered = [...parseHashParams().keys()].some(key => !['sort', 'prodaja'].includes(key));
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


function parseHashParams() {
    return new URLSearchParams(window.location.search);
}

function applyUrlFilters(params) {
    const cat = params.get('cat');
    const make = params.get('make');
    const model = params.get('model');
    const yearFrom = parseInt(params.get('yearFrom'), 10) || 0;
    const priceTo = parseInt(params.get('priceTo'), 10) || Infinity;
    const mileageTo = parseInt(params.get('mileageTo'), 10) || Infinity;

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
export function initNavtikaOglasiPage() {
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
    const sort = document.getElementById('sortSelect');
    if (sort) {
        sort.value = parseHashParams().get('sort') || '';
        sort.addEventListener('change', () => {
            const params = parseHashParams();
            if (sort.value) params.set('sort', sort.value);
            else params.delete('sort');
            history.replaceState(history.state, '', location.pathname + '?' + params);
            applySidebarFilters();
        });
    }

    // When only URL params change (filter updates from external navigation), re-apply filters.
    const _onRouteParamsChanged = () => prefillSidebarFromUrl();
    document.addEventListener('routeParamsChanged', _onRouteParamsChanged);
    window._oglasiParamsListener = _onRouteParamsChanged;

    // Phones and tablets: the filter sidebar opens as a bottom sheet
    const sheet = document.querySelector('.oglasi-sidebar');
    const sheetToggle = document.getElementById('mobileFilterToggle');
    const sheetBackdrop = document.getElementById('filterSheetBackdrop');
    if (sheet && sheetToggle && sheetBackdrop) {
        let release = null;
        const closeSheet = () => {
            sheet.classList.remove('sheet-open');
            sheetBackdrop.classList.remove('active');
            document.body.classList.remove('mobile-sheet-lock');
            ['role', 'aria-modal', 'aria-label'].forEach(name => sheet.removeAttribute(name));
            release?.();
            release = null;
        };
        sheetToggle.addEventListener('click', () => {
            sheet.classList.add('sheet-open');
            sheetBackdrop.classList.add('active');
            document.body.classList.add('mobile-sheet-lock');
            release = openDialogFocus(sheet, { onClose: closeSheet, label: t('sidebar_filters_title', 'Filtri'), initial: document.getElementById('filterSheetClose') });
        });
        sheetBackdrop.addEventListener('click', closeSheet);
        document.getElementById('filterSheetClose')?.addEventListener('click', closeSheet);
        document.getElementById('filterSheetApply')?.addEventListener('click', closeSheet);
        document.addEventListener('beforeRouteChange', closeSheet, { once: true });
    }

    if (window.lucide) window.lucide.createIcons();
}

// ── Sidebar dynamic filtering implementation ──────────────────────────────────
let _allActiveListings = [];
let _sidebarBrandFile = null; // currently loaded brands JSON path (avoids redundant refetch)

/**
 * Loads the brands/models JSON appropriate for the given category and repopulates
 * the make select. On navtika this is plovila vs izvenkrmni; the file is resolved
 * centrally via brandsFileFor() so create-listing, home search and the board agree.
 */
function loadSidebarBrands(category, onReady) {
    const makeSelect = document.getElementById("sidebarMake");
    const modelSelect = document.getElementById("sidebarModel");
    if (!makeSelect) return;

    const file = brandsFileFor(category);

    // Reset dependent selects whenever we (re)load brands.
    const resetMake = (data) => {
        window._sidebarBrandModelData = data;
        const prevBrand = makeSelect.value;
        makeSelect.innerHTML = '<option value="">Vse znamke</option>';

        const popular = popularBrandsFor(category).filter(b => data[b]);
        if (popular.length) {
            const lbl = document.createElement('option');
            lbl.value = ''; lbl.textContent = '— Najbolj priljubljene —';
            lbl.disabled = true; lbl.dataset.popularLabel = 'true';
            makeSelect.appendChild(lbl);
            popular.forEach(brand => {
                const o = document.createElement('option');
                o.value = brand; o.textContent = brand;
                o.dataset.popular = 'true';
                if (brand === prevBrand) o.selected = true;
                makeSelect.appendChild(o);
            });
            const sep = document.createElement('option');
            sep.value = ''; sep.textContent = '──────────────';
            sep.disabled = true; sep.dataset.popularLabel = 'true';
            makeSelect.appendChild(sep);
        }

        Object.keys(data).sort((a, b) => a.localeCompare(b, 'sl')).forEach(brand => {
            const o = document.createElement("option");
            o.value = brand;
            o.textContent = brand;
            if (brand === prevBrand) o.selected = true;
            makeSelect.appendChild(o);
        });
        // Keep the previously selected brand only if it still exists in the new list.
        if (prevBrand && data[prevBrand]) {
            makeSelect.value = prevBrand;
        } else if (modelSelect) {
            modelSelect.innerHTML = '<option value="">Vsi modeli</option>';
            modelSelect.disabled = true;
        }
        initCustomSelects();
        if (typeof onReady === 'function') onReady();
    };

    if (file === _sidebarBrandFile && window._sidebarBrandModelData) {
        resetMake(window._sidebarBrandModelData);
        return;
    }

    _sidebarBrandFile = file;
    loadCatalog(file)
        .then(resetMake)
        .catch(err => console.error('[OglasiNavtika] brand file load failed:', file, err));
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

async function initSidebarFiltering() {
    // Show skeleton placeholders while the first page loads.
    const _feedContainer = document.getElementById('carListingsContainer');
    if (_feedContainer) renderLoading(_feedContainer, { skeleton: 'cards', rows: 8, viewMode: currentViewMode });

    _allActiveListings = [];

    // 2. Populate fields
    const makeSelect = document.getElementById("sidebarMake");
    const yearFromSelect = document.getElementById("sidebarYearFrom");
    const yearToSelect = document.getElementById("sidebarYearTo");
    if (!makeSelect) return;

    // Years
    const currentYear = new Date().getFullYear();
    yearFromSelect.innerHTML = '<option value="">Od</option>';
    yearToSelect.innerHTML = '<option value="">Do</option>';
    for (let y = currentYear; y >= 1980; y--) {
        const o1 = document.createElement("option"); o1.value = y; o1.textContent = y; yearFromSelect.appendChild(o1);
        const o2 = document.createElement("option"); o2.value = y; o2.textContent = y; yearToSelect.appendChild(o2);
    }

    // Brands — load the file matching the current boat type (plovila vs izvenkrmni)
    const initialCat = parseHashParams().get('cat') || document.getElementById("sidebarBoatType")?.value || '';
    loadSidebarBrands(initialCat, () => {
        // Prefill from URL once the initial brand list is ready
        prefillSidebarFromUrl();
    });

    // Populate engine make dropdown from taxonomy
    const engineMakeSel = document.getElementById('sidebarEngineMake');
    if (engineMakeSel && engineMakeSel.options.length <= 1) {
        loadCatalog('izvenkrmni')
            .then(data => {
                const popular = popularBrandsFor('izvenkrmni').filter(b => data[b]);
                if (popular.length) {
                    const lbl = document.createElement('option');
                    lbl.value = ''; lbl.textContent = '— Najbolj priljubljene —';
                    lbl.disabled = true; lbl.dataset.popularLabel = 'true';
                    engineMakeSel.appendChild(lbl);
                    popular.forEach(brand => {
                        const o = document.createElement('option');
                        o.value = brand; o.textContent = brand;
                        o.dataset.popular = 'true';
                        engineMakeSel.appendChild(o);
                    });
                    const sep = document.createElement('option');
                    sep.value = ''; sep.textContent = '──────────────';
                    sep.disabled = true; sep.dataset.popularLabel = 'true';
                    engineMakeSel.appendChild(sep);
                }

                Object.keys(data).sort((a, b) => a.localeCompare(b, 'sl')).forEach(brand => {
                    const o = document.createElement('option');
                    o.value = brand; o.textContent = brand;
                    engineMakeSel.appendChild(o);
                });
                // Re-prefill after options are loaded
                const urlVal = parseHashParams().get('engineMake');
                if (urlVal) engineMakeSel.value = urlVal;
                initCustomSelects();
            })
            .catch(() => {});
    }

    // 3. Bind events
    const modelSelect = document.getElementById("sidebarModel");
    const variantSelect = document.getElementById("sidebarVariant");
    const form = document.getElementById("sidebarFiltersForm");
    const resetBtn = document.getElementById("sidebarResetBtn");

    const boatTypeSelect = document.getElementById("sidebarBoatType");
    const boatSubcatSelect = document.getElementById("sidebarBoatSubcat");

    // Populate boat type select from taxonomy — labels from i18n like advanced search
    if (boatTypeSelect) {
        const typeOptions = Object.values(MAIN_CATEGORIES).map(cat =>
            `<option value="${cat.slug}">${t(cat.label)}</option>`
        ).join('');
        boatTypeSelect.innerHTML = '<option value="">Vsi tipi</option>' + typeOptions;
    }

    // Helper: populate vehicle types for a given boat type
    const populateVtypes = (catSlug) => {
        if (!boatSubcatSelect) return;
        const vtypes = vtypesForCategory(catSlug);
        boatSubcatSelect.innerHTML = '<option value="">Vse vrste</option>' +
            vtypes.map(vt => `<option value="${vt.value}">${t(vt.label)}</option>`).join('');
        boatSubcatSelect.disabled = vtypes.length === 0;
    };

    // Pre-populate based on initial cat value (e.g. from URL)
    const initialCatForVtype = parseHashParams().get('cat') || boatTypeSelect?.value || '';
    populateVtypes(initialCatForVtype);

    if (boatTypeSelect && boatSubcatSelect) {
        boatTypeSelect.addEventListener("change", () => {
            const val = boatTypeSelect.value;

            populateVtypes(val);
            boatSubcatSelect.value = '';

            // Reload the brand list for this boat type (izvenkrmni motors have their
            // own manufacturer list; all vessel types share the plovila list).
            loadSidebarBrands(val, () => applySidebarFilters());

            applySidebarFilters();
            if (!window._isPrefilling) updateUrlParamsFromInputs();
        });

        boatSubcatSelect.addEventListener("change", () => {
            applySidebarFilters();
            if (!window._isPrefilling) updateUrlParamsFromInputs();
        });
    }

    makeSelect.addEventListener("change", () => {
        if (window._isPrefilling) return;
        const brand = makeSelect.value;

        // Populate model select from taxonomy JSON
        const data = window._sidebarBrandModelData;
        if (modelSelect) {
            modelSelect.innerHTML = '<option value="">Vsi modeli</option>';
            if (brand && data && data[brand]) {
                const models = typeof data[brand] === 'object' && !Array.isArray(data[brand])
                    ? Object.keys(data[brand]).sort()
                    : (Array.isArray(data[brand]) ? data[brand].sort() : []);
                models.forEach(m => {
                    const o = document.createElement('option');
                    o.value = m; o.textContent = m;
                    modelSelect.appendChild(o);
                });
                modelSelect.disabled = models.length === 0;
            } else {
                modelSelect.disabled = true;
            }
        }
        if (variantSelect) {
            variantSelect.innerHTML = '<option value="">Vse različice</option>';
            variantSelect.disabled = true;
        }

        applySidebarFilters();
        updateUrlParamsFromInputs();
        updateFiltersUI();
    });

    if (modelSelect) {
        modelSelect.addEventListener("change", () => {
            if (window._isPrefilling) return;
            const model = modelSelect.value;

            // Populate variant select from taxonomy JSON
            if (variantSelect) {
                const data = window._sidebarBrandModelData;
                const brand = makeSelect?.value;
                const rawVariants = (model && data && brand && data[brand]?.[model])
                    ? getModelVariants(data[brand][model])
                    : [];
                const variants = rawVariants.map(v => typeof v === 'object' ? v.trim : v).filter(Boolean).sort();
                variantSelect.innerHTML = '<option value="">Vse različice</option>' +
                    variants.map(v => `<option value="${v}">${v}</option>`).join('');
                variantSelect.disabled = variants.length === 0;
            }

            applySidebarFilters();
            updateUrlParamsFromInputs();
            updateFiltersUI();
        });
    }

    if (variantSelect) {
        variantSelect.addEventListener("change", () => {
            if (window._isPrefilling) return;
            applySidebarFilters();
            updateUrlParamsFromInputs();
            updateFiltersUI();
        });
    }

    // Toggle fields visibility based on category
    const params = parseHashParams();
    const cat = params.get('cat');
    const carFields = document.getElementById("carSpecificFields");
    const motoFields = document.getElementById("motoSpecificFields");
    if (carFields && motoFields) {
        if (cat === 'moto' || cat === 'motor') {
            carFields.style.display = 'none';
            carFields.querySelectorAll("input, select").forEach(el => el.disabled = true);
            motoFields.style.display = 'flex';
            motoFields.querySelectorAll("input, select").forEach(el => el.disabled = false);
        } else {
            carFields.style.display = 'flex';
            carFields.querySelectorAll("input, select").forEach(el => el.disabled = false);
            motoFields.style.display = 'none';
            motoFields.querySelectorAll("input, select").forEach(el => el.disabled = true);
        }
    }

    const hibridCheck = document.getElementById("sidebarFuelHibrid");
    if (hibridCheck) {
        hibridCheck.addEventListener("change", updateSidebarHybridGroup);
    }

    if (form) {
        form.querySelectorAll("input, select").forEach(el => {
            if (el !== makeSelect && el !== modelSelect && el !== variantSelect && el !== boatTypeSelect && el !== boatSubcatSelect) {
                if (el.id === 'sidebarProdajaToggle' || el.id === 'sidebarNajemToggle') {
                    el.addEventListener("change", () => {
                        applySidebarFilters();
                        updateUrlParamsFromInputs();
                    });
                } else {
                    el.addEventListener("change", () => {
                        applySidebarFilters();
                        updateUrlParamsFromInputs();
                    });
                    el.addEventListener("input", () => {
                        applySidebarFilters();
                        updateUrlParamsFromInputs();
                    });
                }
            }
        });
    }

    if (resetBtn) {
        resetBtn.addEventListener("click", () => {
            if (form) {
                form.reset();
                form.querySelectorAll("select").forEach(sel => {
                    sel.value = '';
                    sel.dispatchEvent(new Event('change'));
                });
                form.querySelectorAll("input[type=checkbox]").forEach(cb => {
                    cb.checked = false;
                });
                // Restore default offer type checks
                const prodajaToggle = document.getElementById("sidebarProdajaToggle");
                if (prodajaToggle) prodajaToggle.checked = true;
                
                updateSidebarHybridGroup();
            }
            if (modelSelect) {
                modelSelect.innerHTML = '<option value="">Vsi modeli</option>';
                modelSelect.disabled = true;
            }
            if (makeSelect) {
                makeSelect.value = '';
            }
            if (boatSubcatSelect) {
                boatSubcatSelect.innerHTML = '<option value="">Vse kategorije</option>';
                boatSubcatSelect.disabled = true;
            }
            
            const params = parseHashParams();
            const cat = params.get('cat');
            navigateTo(`/oglasi${cat ? '?cat=' + cat : ''}`);
        });
    }

    bindSidebarAccordions();
}

function bindSidebarAccordions() {
    const triggers = document.querySelectorAll('#sidebarFiltersForm .adv-acc-trigger');
    triggers.forEach(trigger => {
        trigger.addEventListener('click', () => {
            const accordion = trigger.closest('.adv-accordion');
            const body = accordion.querySelector('.adv-acc-body');
            const isOpen = trigger.getAttribute('aria-expanded') === 'true';
            const ns = !isOpen;
            trigger.setAttribute('aria-expanded', String(ns));
            if (body) {
                body.style.display = ns ? 'flex' : 'none';
            }
        });
    });
}

// ── Active filter pills ───────────────────────────────────────────────────────
// ── Active filter pills ───────────────────────────────────────────────────────
function makePill(label, onRemove) {
    const span = document.createElement('span');
    span.className = 'sidebar-active-pill';
    span.innerHTML = `${escHtml(label)} <button type="button" class="sidebar-pill-remove" aria-label="Odstrani">×</button>`;
    span.querySelector('.sidebar-pill-remove').addEventListener('click', onRemove);
    return span;
}

function setSinglePill(containerId, label, onRemove) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = '';
    if (label) el.appendChild(makePill(label, onRemove));
}

function renderActivePills(containerId, values, onRemove) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';
    values.forEach(val => {
        const pill = document.createElement('span');
        pill.className = 'sidebar-active-pill';
        pill.innerHTML = `${escHtml(val)} <button type="button" class="sidebar-pill-remove" aria-label="Odstrani">&times;</button>`;
        pill.querySelector('.sidebar-pill-remove').addEventListener('click', (e) => {
            e.preventDefault();
            onRemove(val);
        });
        container.appendChild(pill);
    });
}

function getSidebarFormState() {
    const params = parseHashParams();
    
    // Mapping of element suffix to URL parameter key
    const mapping = {
        'BoatType': 'cat',
        'BoatSubcat': 'vtype',
        'Make': 'make',
        'Model': 'model',
        'Variant': 'variant',
        'LengthFrom': 'lengthFrom',
        'LengthTo': 'lengthTo',
        'YearFrom': 'yearFrom',
        'YearTo': 'yearTo',
        'PriceFrom': 'priceFrom',
        'PriceTo': 'priceTo',
        'PowerFrom': 'powerFrom',
        'PowerTo': 'powerTo',
        'EngineHoursTo': 'engineHoursTo',
        'EngineMake': 'engineMake',
        'EngineType': 'engineType',
        'BerthsFrom': 'berthsFrom',
        'CabinsFrom': 'cabinsFrom',
        'EngineMount': 'engineMount',
        'Fuel': 'fuel',
        'Hull': 'hull',
        'SellerType': 'sellerType',
        'Region': 'region'
    };

    Object.keys(mapping).forEach(suffix => {
        const key = mapping[suffix];
        const val = document.getElementById(`sidebar${suffix}`)?.value;
        if (val) params.set(key, val); else params.delete(key);
    });

    const prodajaToggle = document.getElementById("sidebarProdajaToggle");
    const najemToggle = document.getElementById("sidebarNajemToggle");
    if (prodajaToggle) {
        if (prodajaToggle.checked) params.set('prodaja', '1'); else params.delete('prodaja');
    }
    if (najemToggle) {
        if (najemToggle.checked) params.set('najem', '1'); else params.delete('najem');
    }
    return params;
}

function updateUrlParamsFromInputs() {
    const params = getSidebarFormState();
    const newParams = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${newParams ? '?' + newParams : ''}`);
}

function updateUrlParams(makes, models) {
    const params = getSidebarFormState();
    if (makes && makes.length > 0) params.set('make', makes.join(',')); else params.delete('make');
    if (models && models.length > 0) params.set('model', models.join(',')); else params.delete('model');
    const paramStr = params.toString();
    navigateTo(`/oglasi${paramStr ? '?' + paramStr : ''}`);
}

function updateFiltersUI() {
    const params = parseHashParams();
    const selectedMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedModels = params.get('model') ? params.get('model').split(',').map(s => s.trim()).filter(Boolean) : [];

    renderActivePills('activeMake', selectedMakes, (val) => {
        const updated = selectedMakes.filter(x => x !== val);
        const data = window._sidebarBrandModelData;
        const remainingModels = selectedModels.filter(m => updated.some(mk => {
            const models = data?.[mk];
            if (!models) return false;
            if (Array.isArray(models)) return models.includes(m);
            return models[m] !== undefined;
        }));
        updateUrlParams(updated, remainingModels);
    });

    renderActivePills('activeModel', selectedModels, (val) => {
        updateUrlParams(selectedMakes, selectedModels.filter(x => x !== val));
    });

    const boatTypeEl = document.getElementById('sidebarBoatType');
    const boatSubcatEl = document.getElementById('sidebarBoatSubcat');
    const engineMakeEl = document.getElementById('sidebarEngineMake');

    setSinglePill('activeBoatType',
        boatTypeEl?.value ? boatTypeEl.selectedOptions[0]?.text : '',
        () => { if (boatTypeEl) { boatTypeEl.value = ''; boatTypeEl.dispatchEvent(new Event('change')); } });

    setSinglePill('activeBoatSubcat',
        boatSubcatEl?.value ? boatSubcatEl.selectedOptions[0]?.text : '',
        () => { if (boatSubcatEl) { boatSubcatEl.value = ''; boatSubcatEl.dispatchEvent(new Event('change')); } });

    setSinglePill('activeEngineMake',
        engineMakeEl?.value || '',
        () => { if (engineMakeEl) { engineMakeEl.value = ''; engineMakeEl.dispatchEvent(new Event('change')); } });

    const engineTypeEl = document.getElementById('sidebarEngineType');
    setSinglePill('activeEngineType',
        engineTypeEl?.value ? engineTypeEl.selectedOptions[0]?.text : '',
        () => { if (engineTypeEl) { engineTypeEl.value = ''; engineTypeEl.dispatchEvent(new Event('change')); } });

    const modelSelect = document.getElementById("sidebarModel");
    const variantSelectEl = document.getElementById("sidebarVariant");
    const currentModel = modelSelect?.value || '';
    const currentVariant = variantSelectEl?.value || '';

    setSinglePill('activeModel', currentModel,
        () => {
            if (modelSelect) { modelSelect.value = ''; modelSelect.dispatchEvent(new Event('change')); }
        });

    setSinglePill('activeVariant', currentVariant,
        () => {
            if (variantSelectEl) { variantSelectEl.value = ''; variantSelectEl.dispatchEvent(new Event('change')); }
        });
}

// Vehicle types for a category — mirrors home.navtika.js typesForCategory
function vtypesForCategory(catSlug) {
    const cat = Object.values(MAIN_CATEGORIES).find(c => c.slug === catSlug);
    if (!cat) return [];
    if (Array.isArray(cat.vehicleTypes)) return cat.vehicleTypes;
    if (cat.subcategories) return Object.values(cat.subcategories).flatMap(s => s.vehicleTypes || []);
    return [];
}

function updateMftPills() {
    const container = document.getElementById('mftActivePills');
    if (!container) return;

    const labels = [];
    const get = id => document.getElementById(id);

    const boatType = get('sidebarBoatType');
    if (boatType?.value) labels.push(boatType.selectedOptions[0]?.text || boatType.value);

    const boatSubcat = get('sidebarBoatSubcat');
    if (boatSubcat?.value) labels.push(boatSubcat.selectedOptions[0]?.text || boatSubcat.value);

    const params = parseHashParams();
    const makes = params.get('make') ? params.get('make').split(',').filter(Boolean) : [];
    makes.forEach(m => labels.push(m));

    const models = params.get('model') ? params.get('model').split(',').filter(Boolean) : [];
    models.forEach(m => labels.push(m));

    const yearFrom = get('sidebarYearFrom')?.value;
    const yearTo = get('sidebarYearTo')?.value;
    if (yearFrom && yearTo) labels.push(`${yearFrom}–${yearTo}`);
    else if (yearFrom) labels.push(`od ${yearFrom}`);
    else if (yearTo) labels.push(`do ${yearTo}`);

    const priceFrom = get('sidebarPriceFrom')?.value;
    const priceTo = get('sidebarPriceTo')?.value;
    if (priceFrom || priceTo) labels.push(`${priceFrom || '0'} – ${priceTo || '∞'} €`);

    const lengthFrom = get('sidebarLengthFrom')?.value;
    const lengthTo = get('sidebarLengthTo')?.value;
    if (lengthFrom || lengthTo) labels.push(`${lengthFrom || '0'}–${lengthTo || '∞'} m`);

    const fuel = get('sidebarFuel');
    if (fuel?.value) labels.push(fuel.selectedOptions[0]?.text || fuel.value);

    const engineType = get('sidebarEngineType');
    if (engineType?.value) labels.push(engineType.selectedOptions[0]?.text || engineType.value);

    const hull = get('sidebarHull');
    if (hull?.value) labels.push(hull.selectedOptions[0]?.text || hull.value);

    const engineMake = get('sidebarEngineMake');
    if (engineMake?.value) labels.push(engineMake.value);

    const berthsFrom = get('sidebarBerthsFrom')?.value;
    if (berthsFrom) labels.push(`${berthsFrom}+ ležišč`);

    const najemToggle = get('sidebarNajemToggle');
    if (najemToggle?.checked) labels.push('Najem');

    const sellerType = get('sidebarSellerType');
    if (sellerType?.value) labels.push(sellerType.selectedOptions[0]?.text || sellerType.value);

    const region = get('sidebarRegion');
    if (region?.value) labels.push(region.selectedOptions[0]?.text || region.value);

    container.innerHTML = labels
        .map(l => `<span class="mft-pill">${l}</span>`)
        .join('');
}

const searchFeed = createResultFeed();
function applySidebarFilters() {
    const params = getSidebarFormState();
    const query = parseHashParams();
    for (const field of ['make','model']) {
        if (query.has(field) && (window._isPrefilling || query.get(field).includes(','))) params.set(field, query.get(field));
    }
    const sort = document.getElementById('sortSelect')?.value;
    if (sort) params.set('sort', sort);
    else params.delete('sort');
    const active = params.has('prodaja') || params.has('najem');
    return searchFeed(active ? params : null, (items, total) => {
        _allActiveListings = items;
        renderListings(items);
        updateFiltersUI();
        updateMftPills();
        const count = document.querySelector('.results-header h1 span');
        if (count) count.textContent = '(' + total + ')';
    }, inventory => {
        _allActiveListings = inventory.filter(isMarineListing);
        applyLocalFilters();
    });
}

function applyLocalFilters() {
    const prodajaToggle = document.getElementById("sidebarProdajaToggle");
    const najemToggle = document.getElementById("sidebarNajemToggle");
    const fProdaja = prodajaToggle ? prodajaToggle.checked : true;
    const fNajem = najemToggle ? najemToggle.checked : true;

    const cat = document.getElementById("sidebarBoatType")?.value || '';
    const selectedVtype = document.getElementById("sidebarBoatSubcat")?.value || '';
    const lengthFrom = parseFloat(document.getElementById("sidebarLengthFrom")?.value) || 0;
    const lengthTo = parseFloat(document.getElementById("sidebarLengthTo")?.value) || Infinity;
    const yearFrom = parseInt(document.getElementById("sidebarYearFrom")?.value, 10) || 0;
    const yearTo = parseInt(document.getElementById("sidebarYearTo")?.value, 10) || Infinity;
    const priceFrom = parseFormattedNumber(document.getElementById("sidebarPriceFrom")?.value) || 0;
    const priceTo = parseFormattedNumber(document.getElementById("sidebarPriceTo")?.value) || Infinity;
    const powerFrom = parseInt(document.getElementById("sidebarPowerFrom")?.value, 10) || 0;
    const powerTo = parseInt(document.getElementById("sidebarPowerTo")?.value, 10) || Infinity;
    const engineHoursTo = parseInt(document.getElementById("sidebarEngineHoursTo")?.value, 10) || Infinity;
    const berthsFrom = parseInt(document.getElementById("sidebarBerthsFrom")?.value, 10) || 0;
    const cabinsFrom = parseInt(document.getElementById("sidebarCabinsFrom")?.value, 10) || 0;
    const engineMake = document.getElementById("sidebarEngineMake")?.value || '';
    const engineType = document.getElementById("sidebarEngineType")?.value || '';
    const hull = document.getElementById("sidebarHull")?.value || '';

    const fuelVal = document.getElementById("sidebarFuel")?.value || '';
    const engineMountVal = document.getElementById("sidebarEngineMount")?.value || '';
    const fuels = fuelVal ? [fuelVal] : [];
    const engineMounts = engineMountVal ? [engineMountVal] : [];
    const sellerType = document.getElementById("sidebarSellerType")?.value || '';
    const region = document.getElementById("sidebarRegion")?.value || '';

    const params = parseHashParams();
    const extraEquipment = params.get('extraEquipment');

    const selectedMakes = params.get('make') ? params.get('make').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedModels = params.get('model') ? params.get('model').split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedVariant = document.getElementById("sidebarVariant")?.value || '';

    // Parse multi-vehicle query parameters from advanced search
    let urlVehicles = [];
    let urlExcludedVehicles = [];
    try {
        const urlVehiclesStr = params.get('vehicles');
        if (urlVehiclesStr) urlVehicles = JSON.parse(urlVehiclesStr);
    } catch (e) {
        console.warn("Failed to parse vehicles parameter:", e);
    }
    try {
        const urlExcludedVehiclesStr = params.get('excludedVehicles');
        if (urlExcludedVehiclesStr) urlExcludedVehicles = JSON.parse(urlExcludedVehiclesStr);
    } catch (e) {
        console.warn("Failed to parse excludedVehicles parameter:", e);
    }

    const filtered = _allActiveListings.filter(car => {
        if (!isMarineListing(car)) return false;
        if (cat && car.category !== cat) return false;
        if (selectedVtype && car.bodyType !== selectedVtype) return false;
        if (selectedVariant && car.variant !== selectedVariant) return false;

        // Sale / rental
        if (fNajem || fProdaja) {
            if (fNajem && !fProdaja && !car.isRental) return false;
            if (fProdaja && !fNajem && car.isRental) return false;
        } else {
            return false;
        }

        // Multi-vehicle exclusion logic (AND: listing must not match any excluded entry)
        if (urlExcludedVehicles.length > 0) {
            const isExcluded = urlExcludedVehicles.some(v => {
                if (v.make && car.make !== v.make) return false;
                if (v.model && car.model !== v.model) return false;
                if (v.variant) {
                    const varLower = v.variant.toLowerCase();
                    const carVar = (car.variant || '').toLowerCase();
                    const carTitle = (car.title || '').toLowerCase();
                    const carSub = (car.subtitle || '').toLowerCase();
                    if (!carVar.includes(varLower) && !carTitle.includes(varLower) && !carSub.includes(varLower)) return false;
                }
                return true;
            });
            if (isExcluded) return false;
        }

        // Multi-vehicle inclusion logic (OR between entries)
        if (urlVehicles.length > 0) {
            const match = urlVehicles.some(v => {
                if (v.make && car.make !== v.make) return false;
                if (v.model && car.model !== v.model) return false;
                if (v.variant) {
                    const varLower = v.variant.toLowerCase();
                    const carVar = (car.variant || '').toLowerCase();
                    const carTitle = (car.title || '').toLowerCase();
                    const carSub = (car.subtitle || '').toLowerCase();
                    if (!carVar.includes(varLower) && !carTitle.includes(varLower) && !carSub.includes(varLower)) return false;
                }
                return true;
            });
            if (!match) return false;
        } else {
            // Fallback to single/sidebar make/model/variant filters if no multi-vehicle list is provided
            if (selectedMakes.length > 0 && !selectedMakes.includes(car.make)) return false;
            if (selectedModels.length > 0 && !selectedModels.includes(car.model)) return false;
        }

        const price = car.priceRaw ?? car.priceEur ?? null;
        if (priceFrom > 0 && price != null && price < priceFrom) return false;
        if (priceTo < Infinity && price != null && price > priceTo) return false;

        const carYear = Number(car.year) || null;
        if (yearFrom > 0 && carYear && carYear < yearFrom) return false;
        if (yearTo < Infinity && carYear && carYear > yearTo) return false;

        if (lengthFrom > 0 && (car.lengthM || 0) < lengthFrom) return false;
        if (lengthTo < Infinity && car.lengthM && car.lengthM > lengthTo) return false;

        const hp = car.powerHp || car.enginePowerHp || (car.powerKw ? Math.round(car.powerKw * 1.35962) : null);
        if (powerFrom > 0 && hp && hp < powerFrom) return false;
        if (powerTo < Infinity && hp && hp > powerTo) return false;

        if (engineHoursTo < Infinity && car.engineHours && car.engineHours > engineHoursTo) return false;

        // berths & cabins
        if (berthsFrom > 0 && (car.berths || 0) < berthsFrom) return false;
        if (cabinsFrom > 0 && (car.cabins || 0) < cabinsFrom) return false;

        // engine mount type
        if (engineMounts.length > 0 && !engineMounts.includes(car.engineMountType)) return false;

        // engine manufacturer/make (select value — exact match)
        if (engineMake) {
            const q = engineMake.toLowerCase();
            const makeMatch = car.itemType === 'motor' && car.make && car.make.toLowerCase() === q;
            const engineMakeMatch = car.engineMake && car.engineMake.toLowerCase() === q;
            const titleMatch = car.title && car.title.toLowerCase().includes(q);
            if (!makeMatch && !engineMakeMatch && !titleMatch) return false;
        }

        if (engineType && car.driveSystem !== engineType) return false;
        if (hull && car.hullMaterial !== hull) return false;
        if (fuels.length > 0 && !fuels.includes(car.fuel)) return false;

        if (sellerType && car.sellerType !== sellerType) return false;
        if (region) {
            const carRegion = car.location?.region || '';
            if (carRegion !== region) return false;
        }

        if (extraEquipment) {
            const selectedEqs = extraEquipment.split(',').filter(Boolean);
            if (!car.equipment || !selectedEqs.every(eq => car.equipment.includes(eq))) return false;
        }

        return true;
    });

    const sort = document.getElementById('sortSelect')?.value;
    if (sort === 'price-asc') filtered.sort((a, b) => (a.priceRaw ?? Infinity) - (b.priceRaw ?? Infinity));
    else if (sort === 'price-desc') filtered.sort((a, b) => (b.priceRaw ?? 0) - (a.priceRaw ?? 0));
    else if (sort === 'year-desc') filtered.sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
    else if (sort === 'length-asc') filtered.sort((a, b) => (a.lengthM ?? Infinity) - (b.lengthM ?? Infinity));
    renderListings(filtered);
    updateFiltersUI();
    updateMftPills();

    const countEl = document.querySelector(".results-header h1 span");
    if (countEl) {
        countEl.textContent = `(${filtered.length})`;
    }
}

function prefillSidebarFromUrl() {
    window._isPrefilling = true;
    const params = parseHashParams();

    const prefillSelect = (id, paramName) => {
        const val = params.get(paramName);
        if (val) {
            const el = document.getElementById(id);
            if (el) {
                el.value = val;
                el.dispatchEvent(new Event('change'));
            }
        }
    };
    const prefillInput = (id, paramName) => {
        const val = params.get(paramName);
        if (val) {
            const el = document.getElementById(id);
            if (!el) return;
            // Shared links may use a precise price or length between preset options.
            if (el.tagName === 'SELECT' && /^(price|length)(From|To)$/.test(paramName)
                && /^\d{1,9}(?:\.\d{1,2})?$/.test(val) && !Array.from(el.options).some(o => o.value === val)) {
                el.add(new Option(val + (paramName.startsWith('price') ? ' €' : ' m'), val));
            }
            el.value = val;
        }
    };

    prefillSelect("sidebarBoatType", "cat");
    setTimeout(() => {
        prefillSelect("sidebarBoatSubcat", "vtype");
    }, 50);

    prefillSelect("sidebarYearFrom", "yearFrom");
    prefillSelect("sidebarYearTo", "yearTo");
    prefillInput("sidebarPriceFrom", "priceFrom");
    prefillInput("sidebarPriceTo", "priceTo");
    prefillInput("sidebarLengthFrom", "lengthFrom");
    prefillInput("sidebarLengthTo", "lengthTo");
    prefillInput("sidebarPowerFrom", "powerFrom");
    prefillInput("sidebarPowerTo", "powerTo");
    prefillInput("sidebarEngineHoursTo", "engineHoursTo");
    prefillInput("sidebarBerthsFrom", "berthsFrom");
    prefillInput("sidebarCabinsFrom", "cabinsFrom");
    prefillInput("sidebarEngineMake", "engineMake");
    prefillSelect("sidebarEngineType", "engineType");
    prefillSelect("sidebarHull", "hull");
    prefillSelect("sidebarSellerType", "sellerType");
    prefillSelect("sidebarRegion", "region");

    const prodajaVal = params.get("prodaja");
    const najemVal = params.get("najem");
    const prodajaToggle = document.getElementById("sidebarProdajaToggle");
    const najemToggle = document.getElementById("sidebarNajemToggle");
    if (prodajaToggle && najemToggle) {
        if (prodajaVal !== null || najemVal !== null) {
            prodajaToggle.checked = prodajaVal === '1';
            najemToggle.checked = najemVal === '1';
        } else {
            // Default when not in URL: Prodaja checked, Rent unchecked
            prodajaToggle.checked = true;
            najemToggle.checked = false;
        }
    }

    const fuel = params.get("fuel");
    if (fuel) {
        const fuels = fuel.split(',');
        const fuelCheckboxes = document.querySelectorAll('#sidebarFiltersForm input[name="fuel"]');
        fuelCheckboxes.forEach(cb => {
            cb.checked = fuels.includes(cb.value);
        });
    }

    const engineMount = params.get("engineMount");
    if (engineMount) {
        const mounts = engineMount.split(',');
        const mountCheckboxes = document.querySelectorAll('#sidebarFiltersForm input[name="engineMount"]');
        mountCheckboxes.forEach(cb => {
            cb.checked = mounts.includes(cb.value);
        });
    }

    updateFiltersUI();
    applySidebarFilters();

    setTimeout(() => {
        window._isPrefilling = false;
    }, 200);
}


export function destroyOglasiPage() {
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
