// locationRadiusMap.js — Interactive Slovenia regions & radius map for Carcommerce / MojAvto.si
// Uses official GURS statistical regions (12 regions) and dissolved outer border (CC-BY 4.0)

import { SLOVENIA_REGIONS_GEOJSON, SLOVENIA_BORDER_GEOJSON } from '../../data/sloveniaRegionsGeo.js';

export const CITY_COORDINATES = {
    'ljubljana': { name: 'Ljubljana', lat: 46.0569, lng: 14.5058 },
    'maribor': { name: 'Maribor', lat: 46.5547, lng: 15.6459 },
    'celje': { name: 'Celje', lat: 46.2397, lng: 15.2677 },
    'kranj': { name: 'Kranj', lat: 46.2389, lng: 14.3556 },
    'koper': { name: 'Koper', lat: 45.5481, lng: 13.7302 },
    'novo mesto': { name: 'Novo mesto', lat: 45.8030, lng: 15.1689 },
    'velenje': { name: 'Velenje', lat: 46.3633, lng: 15.1111 },
    'nova gorica': { name: 'Nova Gorica', lat: 45.9560, lng: 13.6484 },
    'murska sobota': { name: 'Murska Sobota', lat: 46.6627, lng: 16.1664 },
    'ptuj': { name: 'Ptuj', lat: 46.4199, lng: 15.8697 },
    'jesenice': { name: 'Jesenice', lat: 46.4367, lng: 14.0544 },
    'trbovlje': { name: 'Trbovlje', lat: 46.1550, lng: 15.0500 },
    'kamnik': { name: 'Kamnik', lat: 46.2259, lng: 14.6122 },
    'domzale': { name: 'Domžale', lat: 46.1423, lng: 14.5944 },
    'domžale': { name: 'Domžale', lat: 46.1423, lng: 14.5944 },
    'izola': { name: 'Izola', lat: 45.5397, lng: 13.6600 },
    'postojna': { name: 'Postojna', lat: 45.7744, lng: 14.2144 },
    'krsko': { name: 'Krško', lat: 45.9592, lng: 15.4917 },
    'krško': { name: 'Krško', lat: 45.9592, lng: 15.4917 },
    'brezice': { name: 'Brežice', lat: 45.9033, lng: 15.5908 },
    'brežice': { name: 'Brežice', lat: 45.9033, lng: 15.5908 },
    'slovenska bistrica': { name: 'Slovenska Bistrica', lat: 46.3925, lng: 15.5744 },
    'kocevje': { name: 'Kočevje', lat: 45.6433, lng: 14.8633 },
    'kočevje': { name: 'Kočevje', lat: 45.6433, lng: 14.8633 },
    'sezana': { name: 'Sežana', lat: 45.7067, lng: 13.8731 },
    'sežana': { name: 'Sežana', lat: 45.7067, lng: 13.8731 },
    'tolmin': { name: 'Tolmin', lat: 46.1833, lng: 13.7333 },
    'idrija': { name: 'Idrija', lat: 46.0028, lng: 14.0289 },
    'slovenj gradec': { name: 'Slovenj Gradec', lat: 46.5100, lng: 15.0800 },
    'ravne na koroskem': { name: 'Ravne na Koroškem', lat: 46.5433, lng: 14.9689 },
    'ravne na koroškem': { name: 'Ravne na Koroškem', lat: 46.5433, lng: 14.9689 },
    'ilirska bistrica': { name: 'Ilirska Bistrica', lat: 45.5683, lng: 14.2433 },
    'lendava': { name: 'Lendava', lat: 46.5647, lng: 16.4508 },
    'litija': { name: 'Litija', lat: 46.0567, lng: 14.8239 },
    'grosuplje': { name: 'Grosuplje', lat: 45.9556, lng: 14.6589 },
    'radovljica': { name: 'Radovljica', lat: 46.3444, lng: 14.1750 },
    'bled': { name: 'Bled', lat: 46.3683, lng: 14.1147 },
    'logatec': { name: 'Logatec', lat: 45.9189, lng: 14.2289 },
    'vrhnika': { name: 'Vrhnika', lat: 45.9628, lng: 14.2947 }
};

const COUNTRY_VIEWS = {
    'SI': { center: [46.1512, 14.9955], zoom: 7.8, code: 'si', title: 'Celotna Slovenija' },
    'DE': { center: [51.1657, 10.4515], zoom: 6, code: 'de', title: 'Nemčija (celotno območje)' },
    'AT': { center: [47.5162, 14.5501], zoom: 7, code: 'at', title: 'Avstrija (celotno območje)' },
    'IT': { center: [42.8333, 12.8333], zoom: 6, code: 'it', title: 'Italija (celotno območje)' },
    'HR': { center: [45.1000, 15.2000], zoom: 7, code: 'hr', title: 'Hrvaška (celotno območje)' }
};

// Region fill & border palette for clean contrast in both light and dark modes
const REGION_STYLES = {
    default: {
        color: '#2563eb',
        weight: 1.2,
        opacity: 0.65,
        fillColor: '#3b82f6',
        fillOpacity: 0.14,
        lineJoin: 'round',
        lineCap: 'round'
    },
    muted: {
        color: '#3b82f6',
        weight: 1,
        opacity: 0.42,
        fillColor: '#64748b',
        fillOpacity: 0.05,
        lineJoin: 'round',
        lineCap: 'round'
    },
    cityUnderlay: {
        color: '#3b82f6',
        weight: 1,
        opacity: 0.35,
        fillColor: '#3b82f6',
        fillOpacity: 0.04,
        lineJoin: 'round',
        lineCap: 'round'
    },
    hover: {
        color: '#1d4ed8',
        weight: 2,
        opacity: 0.9,
        fillColor: '#3b82f6',
        fillOpacity: 0.28,
        lineJoin: 'round',
        lineCap: 'round'
    },
    selected: {
        color: '#1d4ed8',
        weight: 2.5,
        opacity: 1,
        fillColor: '#2563eb',
        fillOpacity: 0.38,
        lineJoin: 'round',
        lineCap: 'round'
    }
};

function normalizeKey(str) {
    if (!str) return '';
    return str.split(',')[0].trim().toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

function findNearestCity(lat, lng) {
    let nearest = null;
    let minDist = Infinity;
    const rad = v => v * Math.PI / 180;
    for (const key of Object.keys(CITY_COORDINATES)) {
        const c = CITY_COORDINATES[key];
        const dlat = rad(c.lat - lat);
        const dlng = rad(c.lng - lng);
        const a = Math.sin(dlat / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(c.lat)) * Math.sin(dlng / 2) ** 2;
        const d = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        if (d < minDist) {
            minDist = d;
            nearest = c;
        }
    }
    return nearest;
}

function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
}

let mapInstance = null;
let regionsLayer = null;
let borderLayer = null;
let radiusCircleLayer = null;
let markerLayer = null;
let isUpdating = false;
let mapResizeObserver = null;

export function initLocationRadiusMap() {
    const mapEl = document.getElementById('locationRadiusMap');
    if (!mapEl || !window.L) return;

    if (mapInstance?.getContainer() === mapEl) {
        mapInstance.invalidateSize();
        return;
    }
    mapResizeObserver?.disconnect();
    mapInstance?.remove();
    regionsLayer = null;
    borderLayer = null;
    radiusCircleLayer = null;
    markerLayer = null;
    isUpdating = false;

    const L = window.L;

    // Create DOM references
    const countrySelect = document.getElementById('vendor-country');
    const regionSelect = document.getElementById('vendor-region');
    const cityInput = document.getElementById('cityInput');
    const radiusSelect = document.getElementById('search-radius');
    const quickCityChips = document.getElementById('quickCityChips');
    const statusText = document.getElementById('mapStatusText');
    const resetBtn = document.getElementById('mapResetBtn');
    const clearCityBtn = document.getElementById('clearCityBtn');
    const locSummary = document.getElementById('locationSummary');
    const accLocation = document.getElementById('acc-location');

    // Create Leaflet Map centered on Slovenia
    mapInstance = L.map(mapEl, {
        center: [46.12, 14.82],
        zoom: 7.8,
        minZoom: 5,
        maxZoom: 15,
        scrollWheelZoom: false,
        attributionControl: false,
        zoomControl: false
    });

    // Add zoom control at bottom-left
    L.control.zoom({ position: 'bottomleft' }).addTo(mapInstance);

    // Free, crisp OpenStreetMap tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
    }).addTo(mapInstance);

    // Crisp outer Slovenia national border (drawn above region fills)
    borderLayer = L.geoJSON(SLOVENIA_BORDER_GEOJSON, {
        style: {
            color: '#1d4ed8',
            weight: 2.2,
            opacity: 0.9,
            fill: false,
            lineJoin: 'round',
            lineCap: 'round'
        },
        interactive: false
    });

    const regionLayersByName = new Map();
    let lastRegionClickAt = 0;
    let suppressMapSync = false;

    function getActiveMode() {
        const cVal = countrySelect?.value || '';
        const rawCity = cityInput?.value?.trim() || '';
        const region = regionSelect?.value?.trim() || '';
        if (cVal && cVal !== 'SI' && COUNTRY_VIEWS[cVal]) return { mode: 'foreign', country: cVal };
        if (rawCity) return { mode: 'city', city: rawCity };
        if (region && regionLayersByName.has(region)) return { mode: 'region', region };
        return { mode: 'all' };
    }

    function applyRegionStyles(activeState) {
        if (!regionsLayer) return;
        let selectedLayer = null;
        regionLayersByName.forEach((layer, name) => {
            if (activeState.mode === 'region') {
                if (name === activeState.region) {
                    layer.setStyle(REGION_STYLES.selected);
                    selectedLayer = layer;
                } else {
                    layer.setStyle(REGION_STYLES.muted);
                }
            } else if (activeState.mode === 'city') {
                layer.setStyle(REGION_STYLES.cityUnderlay);
            } else {
                layer.setStyle(REGION_STYLES.default);
            }
        });
        if (borderLayer && mapInstance?.hasLayer(borderLayer)) {
            borderLayer.bringToFront();
        }
        if (selectedLayer) {
            selectedLayer.bringToFront();
        }
    }

    // Track hover carefully (only desktop hover-capable pointers)
    const canHover = typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover)').matches;

    function setFormValues({ country, region, city }) {
        suppressMapSync = true;
        try {
            if (country !== undefined && countrySelect && countrySelect.value !== country) {
                countrySelect.value = country;
                countrySelect._syncCustomSelect?.();
                countrySelect.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (city !== undefined && cityInput && cityInput.value !== city) {
                cityInput.value = city;
                cityInput.dispatchEvent(new Event('input', { bubbles: true }));
                cityInput.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (region !== undefined && regionSelect && regionSelect.value !== region) {
                regionSelect.value = region;
                regionSelect._syncCustomSelect?.();
                regionSelect.dispatchEvent(new Event('change', { bubbles: true }));
            }
        } finally {
            suppressMapSync = false;
        }
    }

    const closeAllRegionTooltips = (exceptName = '') => {
        regionLayersByName.forEach((otherLayer, otherName) => {
            if (otherName !== exceptName) otherLayer.closeTooltip?.();
        });
    };

    // Official 12 Slovenian statistical regions layer (interactive, tap-to-select)
    regionsLayer = L.geoJSON(SLOVENIA_REGIONS_GEOJSON, {
        style: REGION_STYLES.default,
        onEachFeature: (feature, layer) => {
            const name = feature.properties?.name || '';
            if (!name) return;
            regionLayersByName.set(name, layer);

            layer.on('add', () => {
                const el = layer.getElement?.();
                if (el) el.classList.add('slovenia-region-path');
            });

            if (canHover) {
                layer.bindTooltip(escapeHtml(name), {
                    sticky: true,
                    direction: 'top',
                    offset: [0, -8],
                    className: 'slovenia-region-tooltip'
                });
                layer.on('mouseover', (e) => {
                    closeAllRegionTooltips(name);
                    const state = getActiveMode();
                    if (state.mode !== 'region' || state.region !== name) {
                        layer.setStyle(REGION_STYLES.hover);
                        layer.bringToFront();
                        if (borderLayer && mapInstance?.hasLayer(borderLayer)) borderLayer.bringToFront();
                        if (state.mode === 'region') regionLayersByName.get(state.region)?.bringToFront();
                    }
                    if (e?.latlng) layer.openTooltip(e.latlng);
                });
                layer.on('mousemove', (e) => {
                    closeAllRegionTooltips(name);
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
                const currentRegion = regionSelect?.value || '';
                const nextRegion = currentRegion === name ? '' : name;
                setFormValues({ country: 'SI', city: '', region: nextRegion });
                renderMapState();
            });
        }
    });
    if (canHover) {
        regionsLayer.on('mouseout', () => closeAllRegionTooltips());
        mapEl.addEventListener('mouseleave', () => closeAllRegionTooltips());
    }

    function syncLocationSummary() {
        if (!locSummary) return;
        const cVal = countrySelect?.value || '';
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
        if (cVal && cVal !== 'SI') {
            locPart = COUNTRY_VIEWS[cVal]?.title || cVal;
        } else if (city) {
            locPart = rad ? `${city}, do ${rad} km` : city;
        } else if (region) {
            locPart = region;
        } else if (cVal === 'SI') {
            locPart = 'Celotna Slovenija';
        }

        const full = [vendorPart, locPart].filter(Boolean).join(' · ');
        locSummary.textContent = full || 'Vse lokacije';
    }

    function ensureSloveniaLayers(visible) {
        if (visible) {
            if (!mapInstance.hasLayer(regionsLayer)) regionsLayer.addTo(mapInstance);
            if (!mapInstance.hasLayer(borderLayer)) borderLayer.addTo(mapInstance);
        } else {
            if (mapInstance.hasLayer(regionsLayer)) mapInstance.removeLayer(regionsLayer);
            if (mapInstance.hasLayer(borderLayer)) mapInstance.removeLayer(borderLayer);
        }
    }

    function renderMapState(opts = {}) {
        if (!mapInstance || isUpdating || suppressMapSync) return;
        syncLocationSummary();
        if (mapInstance.getContainer() !== mapEl || !mapEl.isConnected || !mapEl.clientWidth || !mapEl.clientHeight) return;
        isUpdating = true;

        const cVal = countrySelect?.value || '';
        const region = regionSelect?.value?.trim() || '';
        const rawCity = cityInput?.value?.trim() || '';
        const normCity = normalizeKey(rawCity);
        const radiusKm = Number(radiusSelect?.value) || 0;

        // Toggle clear city button visibility
        if (clearCityBtn) {
            clearCityBtn.style.display = rawCity ? 'inline-flex' : 'none';
        }

        // 1. Foreign country selected
        if (cVal && cVal !== 'SI' && COUNTRY_VIEWS[cVal]) {
            ensureSloveniaLayers(false);
            if (radiusCircleLayer && mapInstance.hasLayer(radiusCircleLayer)) mapInstance.removeLayer(radiusCircleLayer);
            if (markerLayer && mapInstance.hasLayer(markerLayer)) mapInstance.removeLayer(markerLayer);

            const view = COUNTRY_VIEWS[cVal];
            mapInstance.setView(view.center, view.zoom, { animate: !opts.immediate });
            if (statusText) {
                statusText.innerHTML = `<span class="badge-flag-wrap"><img src="/images/flags/${view.code}.svg" class="badge-flag-img" alt="${cVal}"></span> <span>${view.title}</span>`;
            }
            if (quickCityChips) {
                quickCityChips.querySelectorAll('button').forEach(b => {
                    b.classList.remove('on', 'active');
                });
            }
            syncLocationSummary();
            isUpdating = false;
            return;
        }

        // Show official Slovenia regions & border
        ensureSloveniaLayers(true);

        // 2. City selected with optional radius
        const cityData = normCity ? (CITY_COORDINATES[normCity] || null) : null;
        if (rawCity && cityData) {
            applyRegionStyles({ mode: 'city', city: rawCity });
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
                mapInstance.setView(center, 12, { animate: !opts.immediate });
                if (statusText) statusText.innerHTML = `📍 <strong>${escapeHtml(cityData.name)}</strong> <span style="opacity:0.7;margin-left:4px;">(točna lokacija)</span>`;
            }

            if (quickCityChips) {
                quickCityChips.querySelectorAll('button').forEach(b => {
                    const match = normalizeKey(b.dataset.city) === normCity;
                    b.classList.toggle('on', match);
                    b.classList.toggle('active', match);
                });
            }

            syncLocationSummary();
            isUpdating = false;
            return;
        }

        // Remove city marker/radius when showing regions or whole Slovenia
        if (radiusCircleLayer && mapInstance.hasLayer(radiusCircleLayer)) mapInstance.removeLayer(radiusCircleLayer);
        if (markerLayer && mapInstance.hasLayer(markerLayer)) mapInstance.removeLayer(markerLayer);

        // 3. Specific statistical region selected
        const regionLayer = region ? regionLayersByName.get(region) : null;
        if (region && regionLayer) {
            applyRegionStyles({ mode: 'region', region });
            const targetBounds = regionLayer.getBounds();
            if (opts.immediate) {
                mapInstance.fitBounds(targetBounds, { padding: [26, 26], maxZoom: 9.6 });
            } else {
                mapInstance.flyToBounds(targetBounds, { padding: [26, 26], maxZoom: 9.6, duration: 0.65 });
            }

            if (statusText) {
                statusText.innerHTML = `<span class="badge-flag-wrap"><img src="/images/flags/si.svg" class="badge-flag-img" alt="SI"></span> <span>${escapeHtml(region)}</span>`;
            }
            if (quickCityChips) {
                quickCityChips.querySelectorAll('button').forEach(b => {
                    b.classList.remove('on', 'active');
                });
            }

            syncLocationSummary();
            isUpdating = false;
            return;
        }

        // 4. Whole Slovenia ("Vse lokacije" / "Celotna Slovenija")
        applyRegionStyles({ mode: 'all' });
        const sloveniaBounds = borderLayer.getBounds();
        if (opts.immediate) {
            mapInstance.fitBounds(sloveniaBounds, { padding: [14, 14] });
        } else {
            mapInstance.flyToBounds(sloveniaBounds, { padding: [14, 14], duration: 0.7 });
        }

        if (statusText) {
            statusText.textContent = countrySelect?.value === 'SI' ? 'Celotna Slovenija' : 'Vse lokacije';
        }
        if (quickCityChips) {
            quickCityChips.querySelectorAll('button').forEach(b => {
                const isAll = (b.dataset.city === '' || b.id === 'chipAllSlovenia');
                b.classList.toggle('on', isAll);
                b.classList.toggle('active', isAll);
            });
        }

        syncLocationSummary();
        isUpdating = false;
    }

    // Fallback click outside regions → pick nearest city
    mapInstance.on('click', (e) => {
        if (Date.now() - lastRegionClickAt < 120) return;
        const nearest = findNearestCity(e.latlng.lat, e.latlng.lng);
        if (nearest) {
            setFormValues({ country: 'SI', region: '', city: nearest.name });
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
        if (countrySelect.value && countrySelect.value !== 'SI' && regionSelect?.value) {
            regionSelect.value = '';
            regionSelect._syncCustomSelect?.();
        }
        renderMapState();
    });

    // Reset button on map
    resetBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setFormValues({ country: 'SI', region: '', city: '' });
        renderMapState();
    });

    // Clear city 'x' button inside input
    clearCityBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setFormValues({ city: '' });
        renderMapState();
    });

    // Quick City chips
    if (quickCityChips) {
        quickCityChips.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const city = btn.dataset.city || '';
                setFormValues({ country: 'SI', region: '', city });
                renderMapState();
            });
        });
    }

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

    // ResizeObserver on map element to reliably catch accordion transitions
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

    // Initial render
    renderMapState({ immediate: true });
}
