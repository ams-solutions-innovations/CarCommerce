// locationRadiusMap.js — Interactive multi-market regions & radius map for Carcommerce
// Supported markets: SI (official GURS), HR, RS, BA, IT (Eurostat GISCO / geoBoundaries / openpolis).

import { SLOVENIA_REGIONS_GEOJSON, SLOVENIA_BORDER_GEOJSON } from '../../data/sloveniaRegionsGeo.js';
import { MARKET_REGIONS_GEOJSON, MARKET_BORDERS_GEOJSON } from '../../data/marketRegionsGeo.js';
import { getRegions } from '../../data/locationData.js';
import { TOWNS, distanceKm, findTown, townKey } from '../../data/towns.js';
import { key as lsKey } from '../../config/storageKeys.js';
import { loadLeaflet } from '../../lib/leaflet.js';

export const MARKET_CONFIG = {
    SI: {
        code: 'si',
        label: 'Slovenija',
        shortLabel: 'Slovenija',
        title: 'Celotna Slovenija',
        regions: SLOVENIA_REGIONS_GEOJSON,
        border: SLOVENIA_BORDER_GEOJSON,
        quickCities: ['Ljubljana', 'Maribor', 'Celje', 'Kranj', 'Koper', 'Novo mesto'],
        placeholder: 'npr. Ljubljana, Maribor...',
        maxRegionZoom: 9.6
    },
    HR: {
        code: 'hr',
        label: 'Hrvaška',
        shortLabel: 'Hrvaška',
        title: 'Celotna Hrvaška',
        regions: MARKET_REGIONS_GEOJSON.HR,
        border: MARKET_BORDERS_GEOJSON.HR,
        quickCities: ['Zagreb', 'Split', 'Rijeka', 'Osijek', 'Zadar', 'Pula'],
        placeholder: 'npr. Zagreb, Split...',
        maxRegionZoom: 9
    },
    RS: {
        code: 'rs',
        label: 'Srbija',
        shortLabel: 'Srbija',
        title: 'Celotna Srbija',
        regions: MARKET_REGIONS_GEOJSON.RS,
        border: MARKET_BORDERS_GEOJSON.RS,
        quickCities: ['Beograd', 'Novi Sad', 'Niš', 'Kragujevac', 'Subotica'],
        placeholder: 'npr. Beograd, Novi Sad...',
        maxRegionZoom: 8.5
    },
    BA: {
        code: 'ba',
        label: 'Bosna in Hercegovina',
        shortLabel: 'BiH',
        title: 'Celotna Bosna in Hercegovina',
        regions: MARKET_REGIONS_GEOJSON.BA,
        border: MARKET_BORDERS_GEOJSON.BA,
        quickCities: ['Sarajevo', 'Banja Luka', 'Tuzla', 'Mostar', 'Zenica'],
        placeholder: 'npr. Sarajevo, Banja Luka...',
        maxRegionZoom: 8.5
    },
    ME: {
        code: 'me',
        label: 'Črna gora',
        shortLabel: 'Črna gora',
        title: 'Celotna Črna gora',
        regions: MARKET_REGIONS_GEOJSON.ME,
        border: MARKET_BORDERS_GEOJSON.ME,
        quickCities: ['Podgorica', 'Nikšić', 'Budva', 'Bar', 'Kotor', 'Herceg Novi'],
        placeholder: 'npr. Podgorica, Budva...',
        maxRegionZoom: 9.8
    },
    MK: {
        code: 'mk',
        label: 'Severna Makedonija',
        shortLabel: 'S. Makedonija',
        title: 'Celotna Severna Makedonija',
        regions: MARKET_REGIONS_GEOJSON.MK,
        border: MARKET_BORDERS_GEOJSON.MK,
        quickCities: ['Skopje', 'Bitola', 'Kumanovo', 'Ohrid', 'Tetovo'],
        placeholder: 'npr. Skopje, Bitola...',
        maxRegionZoom: 9.3
    },
    XK: {
        code: 'xk',
        label: 'Kosovo',
        shortLabel: 'Kosovo',
        title: 'Celotno Kosovo',
        regions: MARKET_REGIONS_GEOJSON.XK,
        border: MARKET_BORDERS_GEOJSON.XK,
        quickCities: ['Prishtina', 'Prizren', 'Peja', 'Mitrovica', 'Gjilan'],
        placeholder: 'npr. Prishtina, Prizren...',
        maxRegionZoom: 9.8
    },
    IT: {
        code: 'it',
        label: 'Italija',
        shortLabel: 'Italija',
        title: 'Celotna Italija',
        regions: MARKET_REGIONS_GEOJSON.IT,
        border: MARKET_BORDERS_GEOJSON.IT,
        quickCities: ['Milano', 'Roma', 'Torino', 'Trieste', 'Venezia', 'Bologna'],
        placeholder: 'npr. Milano, Trieste...',
        maxRegionZoom: 8.2
    }
};

const MARKET_CODES = Object.keys(MARKET_CONFIG);

const TIMEZONE_TO_MARKET = {
    'Europe/Ljubljana': 'SI',
    'Europe/Zagreb': 'HR',
    'Europe/Belgrade': 'RS',
    'Europe/Sarajevo': 'BA',
    'Europe/Podgorica': 'ME',
    'Europe/Skopje': 'MK',
    'Europe/Rome': 'IT'
};

const LANG_TO_MARKET = {
    sl: 'SI',
    hr: 'HR',
    sr: 'RS',
    bs: 'BA',
    cnr: 'ME',
    mk: 'MK',
    sq: 'XK',
    it: 'IT'
};

/**
 * Detect the user's default market among supported markets (SI, HR, RS, BA, IT).
 * Priority: saved filterCountry (if explicitly set) → domain TLD → timezone → browser locale → '' (all markets).
 */
export function detectDefaultMarket({ ignoreSaved = false } = {}) {
    if (!ignoreSaved) {
        try {
            const saved = localStorage.getItem(lsKey('filterCountry'));
            if (saved !== null) {
                return MARKET_CONFIG[saved] ? saved : '';
            }
        } catch { /* ignore storage errors */ }
    }

    // 1. Domain TLD (e.g. carcommerce.si, carcommerce.hr, ...)
    try {
        const host = window.location.hostname.toLowerCase();
        const tld = host.split('.').pop()?.toUpperCase();
        if (tld && MARKET_CONFIG[tld]) return tld;
    } catch { /* ignore */ }

    // 2. Timezone (most accurate client-side location signal without permissions)
    try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (tz && TIMEZONE_TO_MARKET[tz]) return TIMEZONE_TO_MARKET[tz];
    } catch { /* ignore */ }

    // 3. Browser language / region subtag
    try {
        const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
        for (const raw of langs) {
            if (!raw) continue;
            const parts = String(raw).toLowerCase().split('-');
            const region = parts[1]?.toUpperCase();
            if (region && MARKET_CONFIG[region]) return region;
            if (LANG_TO_MARKET[parts[0]]) return LANG_TO_MARKET[parts[0]];
        }
    } catch { /* ignore */ }

    return '';
}

// Region fill & border palette for clean contrast in both light and dark modes
const REGION_STYLES = {
    default: {
        color: '#2563eb',
        weight: 1.1,
        opacity: 0.58,
        fillColor: '#3b82f6',
        fillOpacity: 0.12,
        lineJoin: 'round',
        lineCap: 'round'
    },
    allMode: {
        color: '#2563eb',
        weight: 0.85,
        opacity: 0.42,
        fillColor: '#3b82f6',
        fillOpacity: 0.11,
        lineJoin: 'round',
        lineCap: 'round'
    },
    muted: {
        color: '#3b82f6',
        weight: 0.9,
        opacity: 0.35,
        fillColor: '#64748b',
        fillOpacity: 0.04,
        lineJoin: 'round',
        lineCap: 'round'
    },
    cityUnderlay: {
        color: '#3b82f6',
        weight: 0.9,
        opacity: 0.32,
        fillColor: '#3b82f6',
        fillOpacity: 0.04,
        lineJoin: 'round',
        lineCap: 'round'
    },
    hover: {
        color: '#1d4ed8',
        weight: 1.9,
        opacity: 0.9,
        fillColor: '#3b82f6',
        fillOpacity: 0.28,
        lineJoin: 'round',
        lineCap: 'round'
    },
    selected: {
        color: '#1d4ed8',
        weight: 2.3,
        opacity: 1,
        fillColor: '#2563eb',
        fillOpacity: 0.38,
        lineJoin: 'round',
        lineCap: 'round'
    }
};

function findNearestCity(lat, lng, restrictCountry = '') {
    const towns = Object.values(TOWNS).filter(town => !restrictCountry || town.country === restrictCountry);
    const away = town => distanceKm([lat, lng], [town.lat, town.lng]);
    return towns.reduce((nearest, town) => (nearest && away(nearest) <= away(town) ? nearest : town), null);
}

function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
}

export function syncRegionSelectForCountry(regionSelect, countryCode) {
    if (!regionSelect) return;
    const code = MARKET_CONFIG[countryCode] ? countryCode : '';
    const prevVal = regionSelect.value || '';
    const regions = code ? getRegions(code) : [];
    const enabled = Boolean(code && regions.length);

    regionSelect.innerHTML = '';
    const emptyOpt = document.createElement('option');
    emptyOpt.value = '';
    emptyOpt.textContent = enabled ? 'Vse regije' : 'Izberite državo';
    regionSelect.appendChild(emptyOpt);

    regions.forEach(name => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        regionSelect.appendChild(opt);
    });

    if (enabled && prevVal && regions.includes(prevVal)) {
        regionSelect.value = prevVal;
    } else {
        regionSelect.value = '';
    }

    regionSelect.disabled = !enabled;
    const group = regionSelect.closest('.fg');
    if (group) group.hidden = !enabled;
    regionSelect._syncCustomSelect?.();
}

let mapInstance = null;
let radiusCircleLayer = null;
let markerLayer = null;
let isUpdating = false;
let mapResizeObserver = null;

export async function initLocationRadiusMap() {
    const mapEl = document.getElementById('locationRadiusMap');
    if (!mapEl) return;

    // The region list must be ready before the page restores a saved search.
    const country = document.getElementById('vendor-country')?.value;
    syncRegionSelectForCountry(document.getElementById('vendor-region'), MARKET_CONFIG[country] ? country : '');

    const cityInput = document.getElementById('cityInput');
    const unknownTown = document.getElementById('unknownTown');
    document.getElementById('townList').innerHTML = [...new Set(Object.values(TOWNS).map(town => town.name))]
        .map(name => `<option value="${escapeHtml(name)}">`).join('');
    cityInput.addEventListener('input', () => { unknownTown.hidden = true; });
    cityInput.addEventListener('change', () => { unknownTown.hidden = !cityInput.value.trim() || Boolean(findTown(cityInput.value)); });

    try { await loadLeaflet(); } catch { return; } // The search works without the map.
    if (document.getElementById('locationRadiusMap') !== mapEl) return;

    if (mapInstance?.getContainer() === mapEl) {
        mapInstance.invalidateSize();
        return;
    }
    mapResizeObserver?.disconnect();
    mapInstance?.remove();
    radiusCircleLayer = null;
    markerLayer = null;
    isUpdating = false;

    const L = window.L;

    const countrySelect = document.getElementById('vendor-country');
    const regionSelect = document.getElementById('vendor-region');
    const radiusSelect = document.getElementById('search-radius');
    const quickCityChips = document.getElementById('quickCityChips');
    const statusText = document.getElementById('mapStatusText');
    const resetBtn = document.getElementById('mapResetBtn');
    const clearCityBtn = document.getElementById('clearCityBtn');
    const locSummary = document.getElementById('locationSummary');
    const accLocation = document.getElementById('acc-location');

    // Create Leaflet Map showing all supported markets by default
    mapInstance = L.map(mapEl, {
        center: [43.5, 15.8],
        zoom: 5.5,
        minZoom: 4,
        maxZoom: 15,
        scrollWheelZoom: false,
        attributionControl: false,
        zoomControl: false
    });

    L.control.zoom({ position: 'bottomleft' }).addTo(mapInstance);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
    }).addTo(mapInstance);

    const canHover = typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover)').matches;

    // Build per-market region & border layers
    const marketBorderLayers = {};
    const marketRegionLayers = {};
    const regionLayersByKey = new Map(); // key: `${country}:${name}`
    let lastRegionClickAt = 0;
    let suppressMapSync = false;

    function getActiveMode() {
        const rawC = countrySelect?.value || '';
        const cVal = MARKET_CONFIG[rawC] ? rawC : '';
        const rawCity = cityInput?.value?.trim() || '';
        const region = regionSelect?.value?.trim() || '';
        if (rawCity) return { mode: 'city', country: cVal, city: rawCity };
        if (cVal && region && regionLayersByKey.has(`${cVal}:${region}`)) {
            return { mode: 'region', country: cVal, region };
        }
        if (cVal) return { mode: 'country', country: cVal };
        return { mode: 'all', country: '' };
    }

    const closeAllRegionTooltips = (exceptKey = '') => {
        regionLayersByKey.forEach((otherLayer, key) => {
            if (key !== exceptKey) otherLayer.closeTooltip?.();
        });
    };

    function bringBordersToFront(targetCountry = '') {
        if (targetCountry) {
            const b = marketBorderLayers[targetCountry];
            if (b && mapInstance?.hasLayer(b)) b.bringToFront();
        } else {
            MARKET_CODES.forEach(cc => {
                const b = marketBorderLayers[cc];
                if (b && mapInstance?.hasLayer(b)) b.bringToFront();
            });
        }
    }

    function applyRegionStyles(activeState) {
        let selectedLayer = null;
        regionLayersByKey.forEach((layer, key) => {
            const [cc, name] = key.split(/:(.+)/);
            if (activeState.mode === 'region') {
                if (cc === activeState.country && name === activeState.region) {
                    layer.setStyle(REGION_STYLES.selected);
                    selectedLayer = layer;
                } else {
                    layer.setStyle(REGION_STYLES.muted);
                }
            } else if (activeState.mode === 'city') {
                layer.setStyle(REGION_STYLES.cityUnderlay);
            } else if (activeState.mode === 'country') {
                layer.setStyle(REGION_STYLES.default);
            } else {
                layer.setStyle(REGION_STYLES.allMode);
            }
        });
        bringBordersToFront(activeState.country);
        if (selectedLayer) selectedLayer.bringToFront();
    }

    function setFormValues({ country, region, city }) {
        suppressMapSync = true;
        try {
            if (country !== undefined && countrySelect) {
                const nextCountry = MARKET_CONFIG[country] ? country : '';
                if (countrySelect.value !== nextCountry) {
                    countrySelect.value = nextCountry;
                    countrySelect._syncCustomSelect?.();
                    countrySelect.dispatchEvent(new Event('change', { bubbles: true }));
                }
                try { localStorage.setItem(lsKey('filterCountry'), nextCountry); } catch { /* ignore */ }
                syncRegionSelectForCountry(regionSelect, nextCountry);
            }
            if (city !== undefined && cityInput && cityInput.value !== city) {
                cityInput.value = city;
                cityInput.dispatchEvent(new Event('input', { bubbles: true }));
                cityInput.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (region !== undefined && regionSelect) {
                if (regionSelect.value !== region) {
                    regionSelect.value = region;
                    regionSelect._syncCustomSelect?.();
                    regionSelect.dispatchEvent(new Event('change', { bubbles: true }));
                }
            }
        } finally {
            suppressMapSync = false;
        }
    }

    MARKET_CODES.forEach(cc => {
        const cfg = MARKET_CONFIG[cc];

        const border = L.geoJSON(cfg.border, {
            style: {
                color: '#1d4ed8',
                weight: 2,
                opacity: 0.9,
                fill: false,
                lineJoin: 'round',
                lineCap: 'round'
            },
            interactive: false
        });
        marketBorderLayers[cc] = border;

        const regLayer = L.geoJSON(cfg.regions, {
            style: REGION_STYLES.allMode,
            onEachFeature: (feature, layer) => {
                const name = feature.properties?.name || '';
                if (!name) return;
                const key = `${cc}:${name}`;
                regionLayersByKey.set(key, layer);

                layer.on('add', () => {
                    const el = layer.getElement?.();
                    if (el) el.classList.add('slovenia-region-path');
                });

                if (canHover) {
                    const tipHtml = `<span>${escapeHtml(name)}</span>`;
                    layer.bindTooltip(tipHtml, {
                        sticky: true,
                        direction: 'top',
                        offset: [0, -8],
                        className: 'slovenia-region-tooltip'
                    });
                    layer.on('mouseover', (e) => {
                        closeAllRegionTooltips(key);
                        const state = getActiveMode();
                        if (state.mode !== 'region' || state.country !== cc || state.region !== name) {
                            layer.setStyle(REGION_STYLES.hover);
                            layer.bringToFront();
                            bringBordersToFront(state.country);
                            if (state.mode === 'region') {
                                regionLayersByKey.get(`${state.country}:${state.region}`)?.bringToFront();
                            }
                        }
                        if (e?.latlng) layer.openTooltip(e.latlng);
                    });
                    layer.on('mousemove', (e) => {
                        closeAllRegionTooltips(key);
                        if (e?.latlng && !layer.isTooltipOpen?.()) layer.openTooltip(e.latlng);
                    });
                    layer.on('mouseout', () => {
                        layer.closeTooltip?.();
                        applyRegionStyles(getActiveMode());
                    });
                }

                layer.on('click', (e) => {
                    L.DomEvent.stopPropagation(e);
                    closeAllRegionTooltips();
                    lastRegionClickAt = Date.now();
                    const curCountry = countrySelect?.value || '';
                    const curRegion = regionSelect?.value || '';
                    const nextRegion = (curCountry === cc && curRegion === name) ? '' : name;
                    setFormValues({ country: cc, city: '', region: nextRegion });
                    renderMapState();
                });
            }
        });
        if (canHover) {
            regLayer.on('mouseout', () => closeAllRegionTooltips());
        }
        marketRegionLayers[cc] = regLayer;
    });

    if (canHover) {
        mapEl.addEventListener('mouseleave', () => closeAllRegionTooltips());
    }

    function setVisibleMarkets(countryCode) {
        MARKET_CODES.forEach(cc => {
            const show = !countryCode || cc === countryCode;
            const reg = marketRegionLayers[cc];
            const brd = marketBorderLayers[cc];
            if (show) {
                if (!mapInstance.hasLayer(reg)) reg.addTo(mapInstance);
                if (!mapInstance.hasLayer(brd)) brd.addTo(mapInstance);
            } else {
                if (mapInstance.hasLayer(reg)) mapInstance.removeLayer(reg);
                if (mapInstance.hasLayer(brd)) mapInstance.removeLayer(brd);
            }
        });
    }

    function getAllMarketsBounds() {
        let combined = null;
        MARKET_CODES.forEach(cc => {
            const b = marketBorderLayers[cc]?.getBounds();
            if (b && b.isValid()) {
                combined = combined ? combined.extend(b) : L.latLngBounds(b.getSouthWest(), b.getNorthEast());
            }
        });
        return combined;
    }

    let lastChipsCountry = null;
    function renderQuickChips(cVal, normCity, region) {
        if (!quickCityChips) return;
        const modeKey = cVal || '__ALL__';
        if (lastChipsCountry !== modeKey) {
            lastChipsCountry = modeKey;
            if (!cVal) {
                // Show "Vse države" + market selector chips
                const chipsHtml = [
                    `<button type="button" class="chip sm" id="chipAllCountries" data-country=""><span>Vse države</span></button>`,
                    ...MARKET_CODES.map(cc => {
                        const cfg = MARKET_CONFIG[cc];
                        return `<button type="button" class="chip sm" data-country="${cc}">` +
                            `<span class="flag-mini"><img src="/images/flags/${cfg.code}.svg" alt="${cc}"></span>` +
                            `<span>${escapeHtml(cfg.shortLabel)}</span>` +
                            `</button>`;
                    })
                ].join('');
                quickCityChips.innerHTML = chipsHtml;
                quickCityChips.querySelectorAll('button').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.preventDefault();
                        const nextC = btn.dataset.country || '';
                        setFormValues({ country: nextC, region: '', city: '' });
                        renderMapState();
                    });
                });
            } else {
                const cfg = MARKET_CONFIG[cVal];
                const chipsHtml = [
                    `<button type="button" class="chip sm" id="chipAllCountry" data-city="">` +
                        `<span class="flag-mini"><img src="/images/flags/${cfg.code}.svg" alt="${cVal}"></span>` +
                        `<span>${escapeHtml(cfg.title)}</span>` +
                    `</button>`,
                    ...cfg.quickCities.map(city =>
                        `<button type="button" class="chip sm" data-city="${escapeHtml(city)}">${escapeHtml(city)}</button>`
                    )
                ].join('');
                quickCityChips.innerHTML = chipsHtml;
                quickCityChips.querySelectorAll('button').forEach(btn => {
                    btn.addEventListener('click', (e) => {
                        e.preventDefault();
                        const city = btn.dataset.city || '';
                        setFormValues({ country: cVal, region: '', city });
                        renderMapState();
                    });
                });
            }
        }

        // Toggle active state
        if (!cVal) {
            quickCityChips.querySelectorAll('button').forEach(b => {
                const isAll = b.dataset.country === '';
                const on = isAll && !normCity;
                b.classList.toggle('on', on);
                b.classList.toggle('active', on);
            });
        } else {
            quickCityChips.querySelectorAll('button').forEach(b => {
                let on = false;
                if (normCity) {
                    on = townKey(b.dataset.city) === normCity;
                } else if (!region) {
                    on = b.dataset.city === '';
                }
                b.classList.toggle('on', on);
                b.classList.toggle('active', on);
            });
        }

        if (cityInput) {
            cityInput.placeholder = cVal
                ? MARKET_CONFIG[cVal].placeholder
                : 'npr. Ljubljana, Zagreb, Beograd, Milano...';
        }
    }

    function syncLocationSummary() {
        if (!locSummary) return;
        const rawC = countrySelect?.value || '';
        const cVal = MARKET_CONFIG[rawC] ? rawC : '';
        const region = regionSelect?.value?.trim() || '';
        const city = cityInput?.value?.trim() || '';
        const rad = radiusSelect?.value || '';
        const isTraderChecked = document.querySelector('input[name="vendor"][value="Dealer"]')?.checked;
        const isPrivateChecked = document.querySelector('input[name="vendor"][value="Private"]')?.checked;
        let vendorPart = '';
        if (isTraderChecked && isPrivateChecked) vendorPart = 'Vsi prodajalci';
        else if (isTraderChecked) vendorPart = 'Trgovec';
        else if (isPrivateChecked) vendorPart = 'Fizična oseba';

        let locPart = '';
        if (city) {
            locPart = rad ? `${city}, do ${rad} km` : city;
        } else if (cVal && region) {
            locPart = region;
        } else if (cVal) {
            locPart = MARKET_CONFIG[cVal].title;
        } else {
            locPart = 'Vse države';
        }

        const full = [vendorPart, locPart].filter(Boolean).join(' · ');
        locSummary.textContent = full || 'Vse države';
    }

    function renderMapState(opts = {}) {
        if (!mapInstance || isUpdating || suppressMapSync) return;
        syncLocationSummary();
        if (mapInstance.getContainer() !== mapEl || !mapEl.isConnected || !mapEl.clientWidth || !mapEl.clientHeight) return;
        isUpdating = true;

        const rawC = countrySelect?.value || '';
        const cVal = MARKET_CONFIG[rawC] ? rawC : '';
        const region = regionSelect?.value?.trim() || '';
        const rawCity = cityInput?.value?.trim() || '';
        const normCity = townKey(rawCity);
        const radiusKm = Number(radiusSelect?.value) || 0;

        if (clearCityBtn) {
            clearCityBtn.style.display = rawCity ? 'inline-flex' : 'none';
        }

        if (resetBtn) {
            const resetSpan = resetBtn.querySelector('span');
            if (resetSpan) resetSpan.textContent = 'Vse države';
            resetBtn.title = 'Ponastavi na vse države';
            resetBtn.style.display = (cVal || region || rawCity) ? 'inline-flex' : 'none';
        }

        // Show either all 5 markets or the selected market
        setVisibleMarkets(cVal);
        renderQuickChips(cVal, normCity, region);

        // 1. City selected with optional radius
        const cityData = findTown(rawCity);
        if (cityData) {
            if (!cVal) setVisibleMarkets(cityData.country);
            applyRegionStyles({ mode: 'city', country: cVal || cityData.country, city: rawCity });
            const center = [cityData.lat, cityData.lng];

            if (markerLayer && mapInstance.hasLayer(markerLayer)) {
                markerLayer.setLatLng(center);
            } else {
                const pulseIcon = L.divIcon({
                    className: 'map-pulse-marker-wrap',
                    html: `<div class="map-pulse-marker"><div class="map-pulse-ring"></div><div class="map-pulse-dot"></div></div>`,
                    iconSize: [24, 24],
                    iconAnchor: [12, 12]
                });
                markerLayer = L.marker(center, { icon: pulseIcon }).addTo(mapInstance);
            }

            if (radiusKm > 0) {
                const radiusMeters = radiusKm * 1000;
                if (radiusCircleLayer && mapInstance.hasLayer(radiusCircleLayer)) {
                    radiusCircleLayer.setLatLng(center);
                    radiusCircleLayer.setRadius(radiusMeters);
                } else {
                    radiusCircleLayer = L.circle(center, {
                        radius: radiusMeters,
                        color: '#2563eb',
                        weight: 2,
                        fillColor: '#3b82f6',
                        fillOpacity: 0.17,
                        dashArray: '6, 6',
                        interactive: false
                    }).addTo(mapInstance);
                }

                if (opts.immediate) {
                    mapInstance.fitBounds(radiusCircleLayer.getBounds(), { padding: [24, 24], maxZoom: 12 });
                } else {
                    mapInstance.flyToBounds(radiusCircleLayer.getBounds(), { padding: [24, 24], maxZoom: 12, duration: 0.7 });
                }
                if (statusText) statusText.innerHTML = `📍 <strong>${escapeHtml(cityData.name)}</strong> <span style="opacity:0.6;margin:0 4px;">·</span> <span>do ${radiusKm} km</span>`;
            } else {
                if (radiusCircleLayer && mapInstance.hasLayer(radiusCircleLayer)) mapInstance.removeLayer(radiusCircleLayer);
                mapInstance.setView(center, 11.5, { animate: !opts.immediate });
                if (statusText) statusText.innerHTML = `📍 <strong>${escapeHtml(cityData.name)}</strong> <span style="opacity:0.7;margin-left:4px;">(točna lokacija)</span>`;
            }

            syncLocationSummary();
            isUpdating = false;
            return;
        }

        // Remove city marker/radius when not focused on a known city
        if (radiusCircleLayer && mapInstance.hasLayer(radiusCircleLayer)) mapInstance.removeLayer(radiusCircleLayer);
        if (markerLayer && mapInstance.hasLayer(markerLayer)) mapInstance.removeLayer(markerLayer);

        // 2. Specific region selected inside a country
        const regionLayer = (cVal && region) ? regionLayersByKey.get(`${cVal}:${region}`) : null;
        if (cVal && region && regionLayer) {
            const cfg = MARKET_CONFIG[cVal];
            applyRegionStyles({ mode: 'region', country: cVal, region });
            const targetBounds = regionLayer.getBounds();
            if (opts.immediate) {
                mapInstance.fitBounds(targetBounds, { padding: [26, 26], maxZoom: cfg.maxRegionZoom });
            } else {
                mapInstance.flyToBounds(targetBounds, { padding: [26, 26], maxZoom: cfg.maxRegionZoom, duration: 0.65 });
            }

            if (statusText) {
                statusText.innerHTML = `<span class="badge-flag-wrap"><img src="/images/flags/${cfg.code}.svg" class="badge-flag-img" alt="${cVal}"></span> <span>${escapeHtml(region)}</span>`;
            }

            syncLocationSummary();
            isUpdating = false;
            return;
        }

        // 3. Whole single country selected
        if (cVal) {
            const cfg = MARKET_CONFIG[cVal];
            applyRegionStyles({ mode: 'country', country: cVal });
            const countryBounds = marketBorderLayers[cVal]?.getBounds();
            if (countryBounds && countryBounds.isValid()) {
                if (opts.immediate) {
                    mapInstance.fitBounds(countryBounds, { padding: [14, 14] });
                } else {
                    mapInstance.flyToBounds(countryBounds, { padding: [14, 14], duration: 0.65 });
                }
            }
            if (statusText) {
                statusText.innerHTML = `<span class="badge-flag-wrap"><img src="/images/flags/${cfg.code}.svg" class="badge-flag-img" alt="${cVal}"></span> <span>${escapeHtml(cfg.title)}</span>`;
            }

            syncLocationSummary();
            isUpdating = false;
            return;
        }

        // 4. All supported markets ("Vse države")
        applyRegionStyles({ mode: 'all', country: '' });
        const allBounds = getAllMarketsBounds();
        if (allBounds && allBounds.isValid()) {
            if (opts.immediate) {
                mapInstance.fitBounds(allBounds, { padding: [14, 14] });
            } else {
                mapInstance.flyToBounds(allBounds, { padding: [14, 14], duration: 0.7 });
            }
        }
        if (statusText) {
            statusText.textContent = 'Vse države';
        }

        syncLocationSummary();
        isUpdating = false;
    }

    // Fallback click outside regions → pick nearest city
    mapInstance.on('click', (e) => {
        if (Date.now() - lastRegionClickAt < 120) return;
        const cVal = MARKET_CONFIG[countrySelect?.value] ? countrySelect.value : '';
        const nearest = findNearestCity(e.latlng.lat, e.latlng.lng, cVal);
        if (nearest) {
            setFormValues({ country: nearest.country, region: '', city: nearest.name });
            renderMapState();
        }
    });

    // Wire listeners
    cityInput?.addEventListener('input', () => {
        if (cityInput.value.trim() && regionSelect?.value) {
            regionSelect.value = '';
            regionSelect._syncCustomSelect?.();
        }
        renderMapState();
    });
    cityInput?.addEventListener('change', () => renderMapState());
    radiusSelect?.addEventListener('change', () => renderMapState());
    regionSelect?.addEventListener('change', () => {
        if (regionSelect.value && cityInput?.value.trim()) {
            cityInput.value = '';
        }
        renderMapState();
    });
    countrySelect?.addEventListener('change', () => {
        const nextC = MARKET_CONFIG[countrySelect.value] ? countrySelect.value : '';
        if (suppressMapSync) return;
        try { localStorage.setItem(lsKey('filterCountry'), nextC); } catch { /* ignore */ }
        syncRegionSelectForCountry(regionSelect, nextC);
        if (cityInput?.value.trim()) {
            const matched = findTown(cityInput.value);
            if (nextC && matched && matched.country !== nextC) {
                cityInput.value = '';
            }
        }
        renderMapState();
    });

    // Reset button on map → back to all supported markets
    resetBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setFormValues({ country: '', region: '', city: '' });
        renderMapState();
    });

    // Clear city 'x' button inside input
    clearCityBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setFormValues({ city: '' });
        renderMapState();
    });

    // Sync initial region dropdown state with current country selection
    syncRegionSelectForCountry(regionSelect, MARKET_CONFIG[countrySelect?.value] ? countrySelect.value : '');

    // InvalidateSize when accordion is opened or resized
    if (accLocation) {
        const trigger = accLocation.querySelector('.adv-acc-trigger');
        const onOpen = () => {
            setTimeout(() => {
                if (mapEl.isConnected && mapInstance?.getContainer() === mapEl && mapEl.clientWidth && mapEl.clientHeight) {
                    mapInstance.invalidateSize();
                    renderMapState({ immediate: true });
                }
            }, 300);
        };
        trigger?.addEventListener('click', onOpen);
        accLocation.addEventListener('click', (e) => {
            if (e.target.closest('.adv-acc-header')) onOpen();
        });
    }

    let hasInitiallyFitted = false;
    if (window.ResizeObserver) {
        mapResizeObserver = new ResizeObserver(() => {
            if (mapInstance && mapEl.offsetWidth > 50 && mapEl.offsetHeight > 50) {
                mapInstance.invalidateSize();
                if (!hasInitiallyFitted) {
                    hasInitiallyFitted = true;
                    setTimeout(() => {
                        renderMapState({ immediate: true });
                    }, 50);
                }
            }
        });
        mapResizeObserver.observe(mapEl);
    }

    renderMapState({ immediate: true });
}
