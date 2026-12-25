// map.js — Business Discovery Map Page — Carcommerce
// Leaflet integration, filter sidebar, list/map sync

import { escHtml } from '../utils/escHtml.js';
import { store } from '../store/store.js';
import {
    loadBusinesses,
    filterBusinesses,
    sortBusinesses,
    getBusinessTypeInfo,
    getTypeLabels
} from '../services/businessService.js';
import { appendBrandOptions } from '../data/popularBrands.js';
import { getBrandLogo, getBrandInitial, isBrandMonochrome } from '../data/brandLogos.js';
import { getBrandRgb } from '../data/brandColors.js';
import { t } from '../core/i18n.js';
import { PLATFORM } from '../config/platform.js';
import { plural } from '../utils/b2bUi.js';
import '../../css/map.css';
import { navigateTo } from '../router.js';
import { loadLeaflet } from '../lib/leaflet.js';

// ── State ────────────────────────────────────────────────────
let leafletMap = null;
let markers = {}; // { bizId: L.Marker }
let userMarker = null;
let filterDebounce = null;
let selectedBrands = [];
let businesses = [];
// What the controls of a freshly opened page show.
const NO_FILTERS = { types: ['dealer', 'service', 'vulcanizer'], brands: [], authorized: false, leasing: false, tyreStorage: false, dryStorage: false, minRating: 0, radius: 0 };

// ── Helpers ──────────────────────────────────────────────────
function getStars(rating) {
    const full = Math.floor(rating);
    const half = rating % 1 >= 0.5;
    return '★'.repeat(full) + (half ? '½' : '') + '☆'.repeat(5 - full - (half ? 1 : 0));
}

function getTypeBadgesHtml(business) {
    if (business.businessTypes.length > 1) {
        return `<span class="biz-type-badge multi">⭐ Večnamenski</span>`;
    }
    const type = business.businessTypes[0];
    // Platform-aware label (avto: Avtohiša/Servis/Vulkanizer, navtika: vessel roles)
    const label = getTypeLabels(business)[0] || type;
    return `<span class="biz-type-badge ${type}">${label}</span>`;
}

// ── Render business list ─────────────────────────────────────
function renderBusinessList(businesses) {
    const container = document.getElementById('mapBusinessList');
    const countEl = document.getElementById('mapListCount');
    if (!container) return;

    if (countEl) countEl.textContent = `${businesses.length} ` + plural(businesses.length, 'podjetje', 'podjetji', 'podjetja', 'podjetij');

    if (businesses.length === 0) {
        container.innerHTML = `
            <div class="map-no-results">
                <i data-lucide="search-x" class="mx-auto mb-2"></i>
                <div style="font-weight:700; margin-bottom:0.25rem;">Ni rezultatov</div>
                <div>Poskusite spremeniti filtre ali povečajte radij iskanja.</div>
            </div>`;
        if (window.lucide) window.lucide.createIcons();
        return;
    }

    container.innerHTML = businesses.map(biz => {

        const dist = biz._distance != null ? `<div class="biz-card-distance"><i data-lucide="navigation"></i>${biz._distance.toLocaleString('sl-SI')} km</div>` : '';
        const verifiedBadge = biz.verified ? `<div class="biz-badge-icon verified" title="Verificirano"><i data-lucide="badge-check"></i></div>` : '';
        const leasingBadge = biz.offersLeasing ? `<div class="biz-badge-icon leasing" title="Leasing"><i data-lucide="landmark"></i></div>` : '';
        const tyreBadge = biz.offersTyreStorage ? `<div class="biz-badge-icon tyre" title="Privez v marini"><i data-lucide="anchor"></i></div>` : '';

        return `
        <div class="biz-card" data-biz-id="${escHtml(biz.id)}" role="link" tabindex="0">
            ${biz.logo ? `<img class="biz-card-logo" src="${escHtml(biz.logo)}" alt="" />` : ''}
            <div class="biz-card-body">
                <div class="biz-card-name">${escHtml(biz.name)}</div>
                <div class="biz-card-meta">
                    ${getTypeBadgesHtml(biz)}
                    <div class="biz-card-rating">
                        ${biz.reviewCount ? `★ ${biz.rating.toLocaleString('sl-SI', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} <span class="count">(${biz.reviewCount})</span>` : 'Ni še ocen'}
                    </div>
                </div>
                <div class="biz-card-desc">${escHtml(biz.description)}</div>
                <div class="biz-card-footer">
                    ${dist}
                    <div class="biz-card-badges">
                        ${verifiedBadge}${leasingBadge}${tyreBadge}
                    </div>
                </div>
            </div>
        </div>`;
    }).join('');

    if (window.lucide) window.lucide.createIcons();

    // Hover sync: list → map
    container.querySelectorAll('.biz-card').forEach(card => {
        const id = card.getAttribute('data-biz-id');
        card.addEventListener('click', () => openProfile(id));
        card.addEventListener('keydown', event => { if (event.key === 'Enter') openProfile(id); });
        card.addEventListener('mouseenter', () => highlightMarker(id, true));
        card.addEventListener('mouseleave', () => highlightMarker(id, false));
    });
}

// ── Highlight marker and card ─────────────────────────────────
function highlightMarker(bizId, on) {
    const marker = markers[bizId];
    if (!marker) return;
    const el = marker.getElement();
    if (!el) return;
    el.classList.toggle('highlighted', on);

    const card = document.querySelector(`.biz-card[data-biz-id="${bizId}"]`);
    if (card) card.classList.toggle('highlighted', on);
}

// ── Build marker icon ─────────────────────────────────────────
function createMarkerIcon(business) {
    const typeInfo = getBusinessTypeInfo(business);
    const iconMap = { marker_dealer: '🏢', marker_service: '🔧', marker_vulcanizer: '⚓', marker_tuner: '⚡', marker_detailing: '✨', marker_carwash: '💧', marker_multi: '⭐' };
    const typeIconMap = { dealer: '🏢', service: '🔧', vulcanizer: '⚓', tuner: '⚡', detailing: '✨', carwash: '💧' };
    const icon = business.businessTypes.length > 1 ? '⭐' : (typeIconMap[business.businessTypes[0]] || '🏢');

    return window.L.divIcon({
        className: '',
        html: `<div class="custom-marker ${typeInfo.markerClass}">
                   <div class="custom-marker-inner">${icon}</div>
               </div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 36],
        popupAnchor: [0, -38]
    });
}

// ── Build popup HTML ──────────────────────────────────────────
function buildPopupHtml(biz) {

    const typeLabels = getTypeLabels(biz);
    const typeBadges = typeLabels.map(l => {
        const cls = biz.businessTypes.length > 1 ? 'multi' : biz.businessTypes[0];
        return `<span class="biz-type-badge ${cls}">${l}</span>`;
    }).join('');
    const stars = '★'.repeat(Math.round(biz.rating));

    return `
    <div class="map-popup">
        <div class="map-popup-header">
            ${biz.logo ? `<img class="map-popup-logo" src="${escHtml(biz.logo)}" alt="" />` : ''}
            <div>
                <div class="map-popup-name">${escHtml(biz.name)}</div>
                <div class="map-popup-city">${escHtml(biz.location.city)}</div>
            </div>
        </div>
        <div class="map-popup-types">${typeBadges}</div>
        <div class="map-popup-rating">
            ${biz.reviewCount ? `<span class="stars">${stars}</span><span class="num">${biz.rating.toLocaleString('sl-SI', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span><span class="cnt">(${biz.reviewCount} ${plural(biz.reviewCount, 'ocena', 'oceni', 'ocene', 'ocen')})</span>` : 'Ni še ocen'}
        </div>
        <a class="map-popup-btn" href="/poslovni-profil?id=${encodeURIComponent(biz.id)}">Poglej profil →</a>
    </div>`;
}

// ── Render map markers ────────────────────────────────────────
function renderMarkers(businesses) {
    if (!leafletMap) return;

    // Remove old markers not in new list
    const newIds = new Set(businesses.map(b => b.id));
    Object.keys(markers).forEach(id => {
        if (!newIds.has(id)) {
            leafletMap.removeLayer(markers[id]);
            delete markers[id];
        }
    });

    // Add/update markers
    businesses.forEach(biz => {
        if (markers[biz.id] || biz.location.lat == null) return;

        const marker = window.L.marker([biz.location.lat, biz.location.lng], {
            icon: createMarkerIcon(biz)
        });

        marker.bindPopup(buildPopupHtml(biz), {
            maxWidth: 260,
            className: 'biz-map-popup'
        });

        // Hover: highlight list card
        marker.on('mouseover', () => {
            const card = document.querySelector(`.biz-card[data-biz-id="${biz.id}"]`);
            if (card) {
                card.classList.add('highlighted');
                card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
        });
        marker.on('mouseout', () => {
            const card = document.querySelector(`.biz-card[data-biz-id="${biz.id}"]`);
            if (card) card.classList.remove('highlighted');
        });

        marker.addTo(leafletMap);
        markers[biz.id] = marker;
    });
}

// ── Apply filters and re-render ───────────────────────────────
function applyFilters() {
    const filtered = filterBusinesses(businesses, store.filters, store.userLocation);
    const sortBy = document.getElementById('mapListSort')?.value || 'distance';
    const sorted = sortBusinesses(filtered, sortBy);

    store.setFilteredBusinesses(sorted);
    renderBusinessList(sorted);
    renderMarkers(sorted);
    updateActiveFiltersCount();
}

function scheduleFilterUpdate() {
    clearTimeout(filterDebounce);
    filterDebounce = setTimeout(applyFilters, 180);
}

// ── Active filter count badge ─────────────────────────────────
function updateActiveFiltersCount() {
    const f = store.filters;
    let count = 0;
    // All types selected means the type filter is off.
    if (f.types.length && f.types.length < document.querySelectorAll('.type-pill').length) count++;
    if (f.brands.length) count++;
    if (f.authorized) count++;
    if (f.leasing) count++;
    if (f.tyreStorage) count++;
    if (f.dryStorage) count++;
    if (f.minRating > 0) count++;
    if (f.radius > 0) count++;

    const badge = document.getElementById('activeFiltersCount');
    if (badge) {
        badge.textContent = count;
        badge.style.display = count > 0 ? 'inline' : 'none';
    }
}

// ── Setup filter sidebar interactions ────────────────────────
function setupFilters() {
    // Type pills — at least one must stay active
    document.querySelectorAll('.type-pill').forEach(pill => {
        const syncPressed = () => pill.setAttribute('aria-pressed', String(pill.classList.contains('active')));
        pill.addEventListener('click', () => {
            const isActive = pill.classList.contains('active');
            const activeCount = document.querySelectorAll('.type-pill.active').length;
            // Don't allow deselecting the last active pill
            if (isActive && activeCount === 1) return;
            pill.classList.toggle('active');
            syncPressed();
            const active = [...document.querySelectorAll('.type-pill.active')].map(p => p.getAttribute('data-type'));
            store.updateFilters({ types: active });
            scheduleFilterUpdate();
        });
    });

    // Brand dropdown — populate and init customSelect
    const brandSelect = document.getElementById('brandSelect');
    const brandPillsEl = document.getElementById('brandSelectedPills');
    function renderBrandPills() {
        if (!brandPillsEl) return;
        brandPillsEl.innerHTML = selectedBrands.map((b, i) => {
            const logoUrl = getBrandLogo(b);
            const rgb = getBrandRgb(b);
            const initial = getBrandInitial(b);
            const isAdaptive = isBrandMonochrome(b);
            const adaptiveClass = isAdaptive ? 'logo-adaptive' : '';
            const logoHtml = logoUrl
                ? `<img src="${logoUrl}" class="brand-pill-logo ${adaptiveClass}" alt="" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='inline-flex';" /><span class="brand-pill-badge" style="display:none;">${initial}</span>`
                : `<span class="brand-pill-badge">${initial}</span>`;
            return `<span class="brand-selected-pill" style="--brand-rgb: ${rgb};">${logoHtml}<span>${escHtml(b)}</span><button type="button" class="brand-pill-remove" data-idx="${i}" aria-label="Odstrani">&times;</button></span>`;
        }).join('');
        brandPillsEl.querySelectorAll('.brand-pill-remove').forEach(btn => {
            btn.addEventListener('click', () => {
                selectedBrands.splice(+btn.dataset.idx, 1);
                renderBrandPills();
                store.updateFilters({ brands: [...selectedBrands] });
                scheduleFilterUpdate();
            });
        });
    }

    if (brandSelect) {
        selectedBrands = [];
        appendBrandOptions(brandSelect, [...new Set(businesses.flatMap(b => [...b.authorizedBrands, ...b.supportedBrands]))].sort(), PLATFORM.id === 'navtika' ? 'plovila' : 'avto', {
            popularLabel: t('ah_popular_brands', 'Priljubljene znamke')
        });

        import('../utils/customSelect.js').then(m => {
            m.createCustomSelect(brandSelect);
        });

        brandSelect.addEventListener('change', () => {
            const val = brandSelect.value;
            if (!val || selectedBrands.includes(val)) {
                brandSelect.value = '';
                const trigger = brandSelect.parentElement?.querySelector('.custom-select-trigger');
                if (trigger) {
                    trigger.classList.remove('brand-selected');
                    trigger.style.removeProperty('--brand-rgb');
                    const triggerVal = trigger.querySelector('.custom-select-value');
                    if (triggerVal) triggerVal.textContent = brandSelect.options[0]?.text || t('map_select_brand', 'Izberite znamko...');
                }
                return;
            }
            selectedBrands.push(val);
            brandSelect.value = '';
            // Reset trigger display text and styles
            const trigger = brandSelect.parentElement?.querySelector('.custom-select-trigger');
            if (trigger) {
                trigger.classList.remove('brand-selected');
                trigger.style.removeProperty('--brand-rgb');
                const triggerVal = trigger.querySelector('.custom-select-value');
                if (triggerVal) triggerVal.textContent = brandSelect.options[0]?.text || t('map_select_brand', 'Izberite znamko...');
            }
            renderBrandPills();
            store.updateFilters({ brands: [...selectedBrands] });
            scheduleFilterUpdate();
        });
    }

    // Authorized toggle
    document.getElementById('filterAuthorized')?.addEventListener('change', function () {
        store.updateFilters({ authorized: this.checked });
        scheduleFilterUpdate();
    });

    // Leasing toggle
    document.getElementById('filterLeasing')?.addEventListener('change', function () {
        store.updateFilters({ leasing: this.checked });
        scheduleFilterUpdate();
    });

    // Tyre / marina toggle
    document.getElementById('filterTyre')?.addEventListener('change', function () {
        store.updateFilters({ tyreStorage: this.checked });
        scheduleFilterUpdate();
    });

    // Dry storage / suha marina toggle (navtika only)
    document.getElementById('filterDryStorage')?.addEventListener('change', function () {
        store.updateFilters({ dryStorage: this.checked });
        scheduleFilterUpdate();
    });

    // Rating slider
    const ratingSlider = document.getElementById('ratingSlider');
    const ratingVal = document.getElementById('ratingSliderVal');
    if (ratingSlider) {
        ratingSlider.addEventListener('input', function () {
            if (ratingVal) ratingVal.textContent = Number(this.value).toLocaleString('sl-SI');
            store.updateFilters({ minRating: parseFloat(this.value) });
            scheduleFilterUpdate();
        });
    }

    // Distance radios
    document.querySelectorAll('.dist-radio').forEach(radio => {
        radio.addEventListener('change', function () {
            store.updateFilters({ radius: parseInt(this.value) });
            scheduleFilterUpdate();
        });
    });

    // Sort
    document.getElementById('mapListSort')?.addEventListener('change', applyFilters);

    // Reset
    document.getElementById('resetFiltersBtn')?.addEventListener('click', resetFilters);

    // Search
    document.getElementById('searchFiltersBtn')?.addEventListener('click', () => {
        applyFilters();
        closeMobileDrawer();
    });

    // Collapse toggle
    const filtersToggle = document.getElementById('mapFiltersToggle');
    const toggleFilters = () => {
        const el = document.getElementById('mapFilters');
        el?.classList.toggle('collapsed');
        filtersToggle.setAttribute('aria-expanded', String(!el?.classList.contains('collapsed')));
    };
    filtersToggle?.addEventListener('click', toggleFilters);
    filtersToggle?.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        toggleFilters();
    });
}

// ── Reset all filters ─────────────────────────────────────────
function resetFilters() {
    store.updateFilters(NO_FILTERS);

    document.querySelectorAll('.type-pill').forEach(p => { p.classList.add('active'); p.setAttribute('aria-pressed', 'true'); });
    // Reset brand dropdown pills and select trigger
    selectedBrands = [];
    const brandPillsReset = document.getElementById('brandSelectedPills');
    if (brandPillsReset) brandPillsReset.innerHTML = '';
    const brandSelectReset = document.getElementById('brandSelect');
    if (brandSelectReset) {
        brandSelectReset.value = '';
        const trigger = brandSelectReset.parentElement?.querySelector('.custom-select-trigger');
        if (trigger) {
            trigger.classList.remove('brand-selected');
            trigger.style.removeProperty('--brand-rgb');
            const triggerVal = trigger.querySelector('.custom-select-value');
            if (triggerVal) triggerVal.textContent = brandSelectReset.options[0]?.text || t('map_select_brand', 'Izberite znamko...');
        }
    }
    const filterAuthorized = document.getElementById('filterAuthorized');
    const filterLeasing = document.getElementById('filterLeasing');
    const filterTyre = document.getElementById('filterTyre');
    const filterDryStorage = document.getElementById('filterDryStorage');
    if (filterAuthorized) filterAuthorized.checked = false;
    if (filterLeasing) filterLeasing.checked = false;
    if (filterTyre) filterTyre.checked = false;
    if (filterDryStorage) filterDryStorage.checked = false;

    const ratingSlider = document.getElementById('ratingSlider');
    const ratingVal = document.getElementById('ratingSliderVal');
    if (ratingSlider) ratingSlider.value = 0;
    if (ratingVal) ratingVal.textContent = '0';

    document.getElementById('distAny').checked = true;

    applyFilters();
}

/** The visitor's place and the nearest business in one view. */
function showUserOnMap() {
    if (!leafletMap) return;
    userMarker?.remove();
    userMarker = null;
    const loc = store.userLocation;
    if (!loc) return;
    userMarker = window.L.marker([loc.lat, loc.lng], {
        icon: window.L.divIcon({
            className: '',
            html: `<div class="user-location-pulse"></div>`,
            iconSize: [16, 16],
            iconAnchor: [8, 8]
        })
    }).addTo(leafletMap).bindPopup('📍 Vaša lokacija');
    const [nearest] = sortBusinesses(store.filteredBusinesses, 'distance');
    const points = [loc, ...(nearest?._distance != null ? [nearest.location] : [])].map(p => [p.lat, p.lng]);
    leafletMap.flyToBounds(points, { padding: [60, 60], maxZoom: 12, duration: 1.2 });
}

// ── Geolocate user ────────────────────────────────────────────
function locateUser() {
    const labelEl = document.getElementById('mapLocationLabel');
    if (!navigator.geolocation) {
        if (labelEl) labelEl.textContent = 'Geolokacija ni podprta';
        return;
    }

    if (labelEl) labelEl.textContent = 'Določam lokacijo...';

    navigator.geolocation.getCurrentPosition(
        pos => {
            if (!labelEl?.isConnected) return;
            const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            store.setUserLocation(loc);
            labelEl.textContent = `Moja lokacija (${loc.lat.toFixed(3)}, ${loc.lng.toFixed(3)})`;
            applyFilters();
            showUserOnMap();
        },
        err => {
            if (!labelEl?.isConnected) return;
            console.warn('[MapPage] Geolocation error:', err.message);
            labelEl.textContent = 'Vsa podjetja (vse lokacije)';
            store.setUserLocation(null);
            applyFilters();
            showUserOnMap();
        },
        { timeout: 8000 }
    );
}

// ── Navigate to business profile ──────────────────────────────
function openProfile(id) {
    navigateTo(`/poslovni-profil?id=${encodeURIComponent(id)}`);
}

// ── Mobile filter drawer ──────────────────────────────────────
function setupMobileDrawer() {
    if (window.innerWidth > 768) return;
    // On mobile: filter is always in the page flow, start collapsed
    closeMobileDrawer();
}

function closeMobileDrawer() {
    document.getElementById('mapFilters')?.classList.add('collapsed');
    document.getElementById('mapFiltersToggle')?.setAttribute('aria-expanded', 'false');
}

// ── Navtika: patch static filter HTML labels ──────────────────
function patchMapUIForPlatform() {
    if (PLATFORM.id !== 'navtika') return;

    // Rename type pills
    const dealerPill = document.getElementById('typeDealer');
    if (dealerPill) dealerPill.childNodes[dealerPill.childNodes.length - 1].textContent = 'Prodajalci plovil';
    const vulcPill = document.getElementById('typeVulcanizer');
    if (vulcPill) vulcPill.childNodes[vulcPill.childNodes.length - 1].textContent = 'Marina';

    // Car-only trades do not exist on the boat portal.
    ['typeTuner', 'typeDetailing', 'typeCarwash'].forEach(id => document.getElementById(id)?.remove());
    document.querySelectorAll('.type-pill').forEach(pill => pill.setAttribute('aria-pressed', 'false'));

    // Rename tyre storage toggle → Marina (mokri privez)
    const tyreLbl = document.querySelector('label[for="filterTyre"].toggle-row-label');
    if (tyreLbl) tyreLbl.innerHTML = '<i data-lucide="anchor"></i> Marina';

    // Inject Suha marina toggle after the marina toggle row
    const tyreRow = document.getElementById('filterTyre')?.closest('.toggle-row');
    if (tyreRow) {
        const dryRow = document.createElement('div');
        dryRow.className = 'toggle-row';
        dryRow.innerHTML = `
            <label class="toggle-row-label" for="filterDryStorage">
                <i data-lucide="warehouse"></i> Suha marina
            </label>
            <label class="toggle-switch">
                <input type="checkbox" id="filterDryStorage" />
                <span class="ios-toggle-track"></span>
            </label>`;
        tyreRow.after(dryRow);
    }
}

// ── Map Page Init ─────────────────────────────────────────────
export async function initMapPage() {
    const host = document.getElementById('mapBusinessList');
    markers = {};
    userMarker = null;
    let failed = false;
    const leaflet = loadLeaflet().catch(() => null);
    try { businesses = await loadBusinesses(); }
    catch (error) { console.error('[MapPage]', error); businesses = []; failed = true; }
    if (!host?.isConnected) return;
    const notice = document.createElement('p');
    notice.setAttribute('role', failed ? 'alert' : 'note');
    notice.className = 'map-notice';
    notice.textContent = failed ? 'Podjetij trenutno ni mogoče naložiti. Osvežite stran.'
        : businesses.some(b => b.isSample) ? 'Podjetja na zemljevidu so vzorčna. Kontakt in naročanje nista na voljo.'
        : businesses.length ? 'Prikazana so potrjena podjetja. Mesto na zemljevidu je središče kraja.' : 'Na zemljevidu še ni potrjenih podjetij.';
    document.getElementById('app-container')?.prepend(notice);

    // Load all businesses into store
    store.setBusinesses(businesses);

    // Patch UI labels for navtika (must run before setupFilters wires listeners)
    patchMapUIForPlatform();

    // Setup filter sidebar
    setupFilters();

    // The controls start empty, so nothing chosen on an earlier visit may stay in force.
    store.updateFilters(NO_FILTERS);

    // Pre-filter from URL query param (e.g. #/zemljevid?type=service from header links)
    const typeParam = new URLSearchParams(window.location.search).get('type');
    if (typeParam) {
        const pill = document.querySelector(`.type-pill[data-type="${typeParam}"]`);
        if (pill) { pill.classList.add('active'); pill.setAttribute('aria-pressed', 'true'); }
        store.updateFilters({ types: [typeParam] });
    } else {
        // Default: select all types
        document.querySelectorAll('.type-pill').forEach(p => { p.classList.add('active'); p.setAttribute('aria-pressed', 'true'); });
    }

    // Initial render
    applyFilters();

    // Locate button
    document.getElementById('mapLocateBtn')?.addEventListener('click', locateUser);

    // Setup mobile drawer
    setupMobileDrawer();

    // Init Lucide icons
    if (window.lucide) window.lucide.createIcons();

    // Auto-detect location
    setTimeout(locateUser, 500);

    // The map library comes from another server: the list above does not wait for it.
    await leaflet;
    if (!host.isConnected) return;
    if (!window.L) {
        document.querySelector('.map-page').classList.add('no-map');
        document.getElementById('businessMap').innerHTML = `<p class="map-no-results" role="status">${t('map_unavailable', 'Zemljevida trenutno ni mogoče naložiti. Podjetja so na seznamu.')}</p>`;
        return;
    }
    leafletMap = window.L.map('businessMap', {
        // MojaNavtika centers on the Adriatic coast; Carcommerce on Slovenia's centre.
        center: PLATFORM.id === 'navtika' ? [45.3, 13.9] : [46.1512, 14.9955],
        zoom: PLATFORM.id === 'navtika' ? 8 : 8,
        zoomControl: false
    });
    document.addEventListener('beforeRouteChange', () => { leafletMap?.remove(); leafletMap = null; }, { once: true });

    // OpenStreetMap tiles
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19
    }).addTo(leafletMap);
    renderMarkers(store.filteredBusinesses);
    showUserOnMap();
}
