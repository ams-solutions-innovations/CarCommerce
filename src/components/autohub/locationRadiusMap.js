// locationRadiusMap.js — Interactive radius map and location UI for Carcommerce / MojAvto.si
// Provides zoomed-out Slovenia with colored overlay, dynamic radius circles, and responsive controls

const SLOVENIA_POLYGON = [
    [46.52, 13.71], [46.43, 14.15], [46.42, 14.50], [46.42, 14.68], [46.54, 15.00],
    [46.61, 15.22], [46.68, 15.65], [46.68, 15.99], [46.87, 16.33], [46.75, 16.55],
    [46.51, 16.60], [46.48, 16.35], [46.41, 16.15], [46.39, 16.27], [46.38, 16.05],
    [46.22, 15.70], [46.06, 15.66], [45.85, 15.69], [45.77, 15.35], [45.65, 15.32],
    [45.45, 15.20], [45.49, 15.08], [45.52, 14.70], [45.64, 14.55], [45.57, 14.24],
    [45.52, 14.14], [45.47, 13.89], [45.47, 13.61], [45.52, 13.56], [45.58, 13.73],
    [45.57, 13.79], [45.71, 13.82], [45.80, 13.71], [45.95, 13.63], [46.08, 13.63],
    [46.18, 13.73], [46.24, 13.58], [46.33, 13.55], [46.42, 13.58], [46.52, 13.71]
];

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

let mapInstance = null;
let sloveniaLayer = null;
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
    radiusCircleLayer = null;
    markerLayer = null;
    isUpdating = false;

    const L = window.L;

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

    // Slovenia full-country tinted polygon overlay
    sloveniaLayer = L.polygon(SLOVENIA_POLYGON, {
        color: '#2563eb',
        weight: 2.2,
        fillColor: '#3b82f6',
        fillOpacity: 0.20,
        dashArray: '5, 5',
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false
    });

    // Create DOM references
    const countrySelect = document.getElementById('vendor-country');
    const cityInput = document.getElementById('cityInput');
    const radiusSelect = document.getElementById('search-radius');
    const quickCityChips = document.getElementById('quickCityChips');
    const statusText = document.getElementById('mapStatusText');
    const resetBtn = document.getElementById('mapResetBtn');
    const clearCityBtn = document.getElementById('clearCityBtn');
    const locSummary = document.getElementById('locationSummary');
    const accLocation = document.getElementById('acc-location');

    function syncLocationSummary() {
        if (!locSummary) return;
        const cVal = countrySelect?.value || '';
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
        } else if (cVal === 'SI') {
            locPart = 'Celotna Slovenija';
        }

        const full = [vendorPart, locPart].filter(Boolean).join(' · ');
        locSummary.textContent = full || 'Vse lokacije';
    }

    function renderMapState(opts = {}) {
        if (!mapInstance || isUpdating) return;
        syncLocationSummary();
        if (mapInstance.getContainer() !== mapEl || !mapEl.isConnected || !mapEl.clientWidth || !mapEl.clientHeight) return;
        isUpdating = true;

        const cVal = countrySelect?.value || 'SI';
        const rawCity = cityInput?.value?.trim() || '';
        const normCity = normalizeKey(rawCity);
        const radiusKm = Number(radiusSelect?.value) || 0;

        // Toggle clear city button visibility
        if (clearCityBtn) {
            clearCityBtn.style.display = rawCity ? 'inline-flex' : 'none';
        }

        // 1. Foreign country selected
        if (cVal && cVal !== 'SI' && COUNTRY_VIEWS[cVal]) {
            if (mapInstance.hasLayer(sloveniaLayer)) mapInstance.removeLayer(sloveniaLayer);
            if (radiusCircleLayer && mapInstance.hasLayer(radiusCircleLayer)) mapInstance.removeLayer(radiusCircleLayer);
            if (markerLayer && mapInstance.hasLayer(markerLayer)) mapInstance.removeLayer(markerLayer);

            const view = COUNTRY_VIEWS[cVal];
            mapInstance.setView(view.center, view.zoom, { animate: true });
            if (statusText) {
                statusText.innerHTML = `<span class="badge-flag-wrap"><img src="/images/flags/${view.code}.svg" class="badge-flag-img" alt="${cVal}"></span> <span>${view.title}</span>`;
            }
            syncLocationSummary();
            isUpdating = false;
            return;
        }

        // 2. Slovenia: Check if a city is chosen
        const cityData = normCity ? (CITY_COORDINATES[normCity] || findNearestCity(CITY_COORDINATES.ljubljana.lat, CITY_COORDINATES.ljubljana.lng)) : null;

        // Case A: Whole Slovenia ("cela slovenija zbrana")
        if (!rawCity || !cityData) {
            if (radiusCircleLayer && mapInstance.hasLayer(radiusCircleLayer)) mapInstance.removeLayer(radiusCircleLayer);
            if (markerLayer && mapInstance.hasLayer(markerLayer)) mapInstance.removeLayer(markerLayer);

            if (!mapInstance.hasLayer(sloveniaLayer)) {
                sloveniaLayer.addTo(mapInstance);
            }

            if (opts.immediate) {
                mapInstance.fitBounds(sloveniaLayer.getBounds(), { padding: [16, 16] });
            } else {
                mapInstance.flyToBounds(sloveniaLayer.getBounds(), {
                    padding: [16, 16],
                    duration: 0.8
                });
            }

            if (statusText) statusText.textContent = countrySelect?.value === 'SI' ? 'Celotna Slovenija' : 'Vse lokacije';
            
            // Highlight "Vsa Slovenija" chip if present
            if (quickCityChips) {
                quickCityChips.querySelectorAll('button').forEach(b => {
                    const isAll = (b.dataset.city === '' || b.id === 'chipAllSlovenia');
                    b.classList.toggle('on', isAll);
                    b.classList.toggle('active', isAll);
                });
            }

            syncLocationSummary();
            isUpdating = false;
            return;
        }

        // Case B: City selected with radius
        if (mapInstance.hasLayer(sloveniaLayer)) {
            mapInstance.removeLayer(sloveniaLayer);
        }

        const center = [cityData.lat, cityData.lng];

        // Center marker with pulsating ring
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

        // Radius circle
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
                    dashArray: '6, 6'
                }).addTo(mapInstance);
            }

            if (opts.immediate) {
                mapInstance.fitBounds(radiusCircleLayer.getBounds(), {
                    padding: [24, 24],
                    maxZoom: 12
                });
            } else {
                mapInstance.flyToBounds(radiusCircleLayer.getBounds(), {
                    padding: [24, 24],
                    maxZoom: 12,
                    duration: 0.8
                });
            }

            if (statusText) statusText.innerHTML = `📍 <strong>${cityData.name}</strong> <span style="opacity:0.6;margin:0 4px;">·</span> <span>do ${radiusKm} km</span>`;
        } else {
            // Exact location without radius circle
            if (radiusCircleLayer && mapInstance.hasLayer(radiusCircleLayer)) {
                mapInstance.removeLayer(radiusCircleLayer);
            }
            mapInstance.setView(center, 12, { animate: true });
            if (statusText) statusText.innerHTML = `📍 <strong>${cityData.name}</strong> <span style="opacity:0.7;margin-left:4px;">(točna lokacija)</span>`;
        }

        // Highlight matching quick city chip
        if (quickCityChips) {
            quickCityChips.querySelectorAll('button').forEach(b => {
                const match = normalizeKey(b.dataset.city) === normCity;
                b.classList.toggle('on', match);
                b.classList.toggle('active', match);
            });
        }

        syncLocationSummary();
        isUpdating = false;
    }

    // Interactive map click: Click anywhere on Slovenia to set radius origin!
    mapInstance.on('click', (e) => {
        const nearest = findNearestCity(e.latlng.lat, e.latlng.lng);
        if (nearest) {
            if (countrySelect && countrySelect.value !== 'SI') {
                countrySelect.value = 'SI';
                countrySelect.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (cityInput) {
                cityInput.value = nearest.name;
                cityInput.dispatchEvent(new Event('input', { bubbles: true }));
                cityInput.dispatchEvent(new Event('change', { bubbles: true }));
            }
            renderMapState();
        }
    });

    // Wire listeners
    cityInput?.addEventListener('input', () => renderMapState());
    cityInput?.addEventListener('change', () => renderMapState());
    radiusSelect?.addEventListener('change', () => renderMapState());
    countrySelect?.addEventListener('change', () => renderMapState());

    // Reset button on map
    resetBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (countrySelect) {
            countrySelect.value = 'SI';
            countrySelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (cityInput) {
            cityInput.value = '';
            cityInput.dispatchEvent(new Event('input', { bubbles: true }));
            cityInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        renderMapState();
    });

    // Clear city 'x' button inside input
    clearCityBtn?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (cityInput) {
            cityInput.value = '';
            cityInput.dispatchEvent(new Event('input', { bubbles: true }));
            cityInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        renderMapState();
    });

    // Quick City chips
    if (quickCityChips) {
        quickCityChips.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const city = btn.dataset.city || '';
                if (countrySelect && countrySelect.value !== 'SI') {
                    countrySelect.value = 'SI';
                    countrySelect.dispatchEvent(new Event('change', { bubbles: true }));
                }
                if (cityInput) {
                    cityInput.value = city;
                    cityInput.dispatchEvent(new Event('input', { bubbles: true }));
                    cityInput.dispatchEvent(new Event('change', { bubbles: true }));
                }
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
