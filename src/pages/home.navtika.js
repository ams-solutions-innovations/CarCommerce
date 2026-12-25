// ═══════════════════════════════════════════════════════════════════════════════
// Home — MojaNavtika (vessel landing page)
// Rotating hero words (boat terms via lang overlay) + a simple search:
// vrsta plovila (category) · dolžina (length) · moč motorja (power).
// ═══════════════════════════════════════════════════════════════════════════════
import { MAIN_CATEGORIES } from '../data/categories.js';
import { t, getCurrentLang } from '../core/i18n.js';
import { navigateTo } from '../router.js';
import { initCustomSelects } from '../utils/customSelect.js';
import { escHtml } from '../utils/escHtml.js';
import { brandsFileFor, loadCatalog } from '../data/brandFiles.js';
import { getPartGroups } from '../data/partTypes.js';
import { appendBrandOptions } from '../data/popularBrands.js';
import { appendModelOptions } from '../data/popularModels.js';
import { getListings } from '../services/listingService.js';
import { enginePowerLabel, formatMetres } from '../utils/boatUi.js';
import { priceLabel } from '../utils/listingFacts.js';
import { NO_PHOTO } from '../utils/listingUtils.js';
import { coverFirst } from '../lib/listingDisplay.js';

const SEA_JOKES = {
    sl: [
        { text: '🚤 Najboljše ime za čoln je "Manjka meter"', sub: 'ker manjka vedno en meter do kaj.' },
        { text: '⚓ "Štart ob 9" – pristane ob 17', sub: 'Morski čas je edini urnik, ki ga nihče ne spoštuje.' },
        { text: '🌊 "Banka na vodi"', sub: 'Čoln je luknja v morju, v katero greš met denar.' },
        { text: '🦈 "Neizplačana Hipoteka"', sub: 'Vsak lastnik čolna jo pozna.' },
        { text: '🪝 "Vikend Projekt"', sub: 'Popravil ga bom naslednji vikend. In naslednji. In...' },
        { text: '⛵ "Moja Terapevtka"', sub: 'Cenejša od psihologa – razen vzdrževanja.' },
        { text: '🐟 "Ribe Niso Doma"', sub: 'Optimistično ime za realiste.' },
        { text: '🌅 "Jutri Odplujemo"', sub: 'Jadralec ve, da je jutri vedno malo preveč vetra.' },
        { text: '⚡ "Brez Bencina"', sub: 'Klasika. Vedno se zgodi ravno na sredini jezera.' },
        { text: '🗺️ "GPS Je Goljuf"', sub: 'Kje pa je zdaj ta plaža? Tu piše tu!' },
        { text: '🍺 "Dve Pivi Do Pristanišča"', sub: 'Uradna merska enota za razdaljo na morju.' },
    ],
    en: [
        { text: '🌊 Why don\'t boats ever get stressed?', sub: 'They just go with the flow.' },
        { text: '😂 What do you call a boat that tells jokes?', sub: 'A laugh yacht.' },
        { text: '✏️ Why did the sailor bring a pencil on board?', sub: 'In case he needed to draw the anchor.' },
        { text: '🏥 What do boats do when they\'re sick?', sub: 'They visit the dock-tor.' },
        { text: '📚 Why was the boat so good at school?', sub: 'It always stayed afloat in class.' },
        { text: '🗣️ What did one boat say to the other?', sub: '"Are you shore about that?"' },
        { text: '🏴‍☠️ Why couldn\'t the pirate learn the alphabet?', sub: 'He kept getting lost at C.' },
        { text: '🎵 What\'s a boat\'s favorite type of music?', sub: 'Anything with a good current beat.' },
        { text: '🎶 Why did the fisherman get kicked out of the orchestra?', sub: 'He kept casting instead of conducting.' },
        { text: '😬 What do you call a nervous boat?', sub: 'A jitter-ship.' },
        { text: '💔 Why did the sailboat break up with the motorboat?', sub: 'It felt the relationship was going nowhere fast.' },
        { text: '👋 How do boats say goodbye?', sub: '"Sea you later!"' },
        { text: '🤝 What kind of boat never sinks?', sub: 'A friendship.' },
        { text: '😎 Why was the captain always calm?', sub: 'He knew how to weather any situation.' },
        { text: '😤 What do you call a boat full of rude people?', sub: 'A discourtesy vessel.' },
        { text: '😳 Why did the yacht blush?', sub: 'It saw the ocean\'s bottom.' },
        { text: '🥣 What do sailors eat for breakfast?', sub: 'Captain Crunch.' },
        { text: '🤫 Why are boats terrible at keeping secrets?', sub: 'They always leak something.' },
        { text: '📈 What happened when the boat got promoted?', sub: 'It rose through the ranks of the fleet.' },
        { text: '💸 Why did the boat apply for a loan?', sub: 'It was a little underwater.' },
    ],
};

function initSeaJoke() {
    const lang = getCurrentLang() === 'en' ? 'en' : 'sl';
    const jokes = SEA_JOKES[lang] || SEA_JOKES.sl;
    const joke = jokes[Math.floor(Math.random() * jokes.length)];
    const el = document.getElementById('seaJokeText');
    const sub = document.getElementById('seaJokeQuote');
    if (el) el.textContent = joke.text;
    if (sub) sub.textContent = joke.sub;
}

export async function initNavtikaHomePage() {
    fillCategorySelect();
    initCustomSelects();
    bindSearch();
    initSeaJoke();

    try {
        const listings = await getListings();
        renderFeatured(listings);
        renderSponsored(listings);
        initAutoScroll('rotating-ads-container', 'rot-prev-btn', 'rot-next-btn', 0.5);
        initAutoScroll('featured-container', 'featured-prev-btn', 'featured-next-btn', 0.4);
    } catch (e) {
        console.error('[NavtikaHome] listings load failed', e);
    }

    if (window.lucide) window.lucide.createIcons();
}

// Equipment has a page and a list of makers of its own, and no model, engine or length.
const isEquipment = category => category === 'oprema';

let makesLoad = 0;
function loadMakes(category) {
    const load = ++makesLoad;
    const makeSelect = document.getElementById('nav-home-make');
    const modelSelect = document.getElementById('nav-home-model');
    let catalog = {};
    const showModels = () => {
        const models = catalog[makeSelect.value] || [];
        modelSelect.innerHTML = `<option value="">${t('all_models', 'Vsi modeli')}</option>`;
        appendModelOptions(modelSelect, makeSelect.value, Array.isArray(models) ? models : Object.keys(models));
        modelSelect.disabled = modelSelect.options.length < 2;
        modelSelect._syncCustomSelect?.();
    };
    const showMakes = names => {
        makeSelect.innerHTML = `<option value="">${t('all_brands', 'Vse znamke')}</option>`;
        appendBrandOptions(makeSelect, names, isEquipment(category) ? 'oprema_navtika' : category, { popularLabel: t('ah_popular_brands', 'Priljubljene znamke') });
        makeSelect._syncCustomSelect?.();
        showModels();
    };
    showMakes([]); // not the makes of the previous category while the list loads
    makeSelect.onchange = showModels;
    loadCatalog(isEquipment(category) ? 'oprema_navtika' : brandsFileFor(category)).then(list => {
        if (load !== makesLoad || !makeSelect.isConnected) return; // an older list would reset what was chosen from this one
        catalog = Array.isArray(list) ? {} : list;
        showMakes(Array.isArray(list) ? list : Object.keys(list));
    }).catch(err => console.error('[NavtikaHome] brand list load failed:', category, err));
}

/** Fields that depend on the chosen "Vrsta plovila". */
function showCategory() {
    const select = document.getElementById('nav-home-cat');
    select._syncCustomSelect?.();
    fillSubcatSelect(select.value);
    loadMakes(select.value);
    for (const field of document.querySelectorAll('#navtikaHomeSearch [data-vessel-only]')) field.hidden = isEquipment(select.value);
    document.querySelector('#navtikaHomeSearch [data-i18n-key="search_btn"]').textContent = isEquipment(select.value) ? t('cl_eq_search_label', 'Išči opremo') : t('search_btn', 'Išči plovila');
}

/** The chosen values as an address: boats go to `page`, equipment to its own page. */
function searchAddress(page) {
    const value = id => document.getElementById(id)?.value || '';
    const ticked = id => (document.getElementById(id)?.checked ? '1' : '');
    const cat = value('nav-home-cat') || 'colni';
    const [group, make, priceTo] = [value('nav-home-subcat'), value('nav-home-make'), value('nav-home-price-to').replace(/\D/g, '')];
    const [lengthFrom, lengthTo] = [value('nav-home-length-from'), value('nav-home-length-to')];
    const chosen = isEquipment(cat) ? { partGroup: group, brand: make, priceTo } : {
        cat, vtype: group, make, model: value('nav-home-model'), priceTo,
        lengthFrom: Number(lengthFrom) > 3 ? lengthFrom : '',
        lengthTo: Number(lengthTo) < 50 ? lengthTo : '',
        powerTo: value('nav-home-power-to'), engineHoursTo: value('nav-home-hours-to'),
        prodaja: ticked('homeNavProdajaToggle'), najem: ticked('homeNavNajemToggle'),
    };
    // Without any value the equipment page would open its form instead of the results.
    const params = new URLSearchParams(Object.entries(chosen).filter(([name, given]) => given || name === 'partGroup'));
    return `${isEquipment(cat) ? '/gume-in-deli' : page}?${params}`;
}

// "Vrsta plovila" select = the platform's main categories.
function fillCategorySelect() {
    const select = document.getElementById('nav-home-cat');
    if (!select) return;
    select.innerHTML = Object.values(MAIN_CATEGORIES)
        .map(c => `<option value="${c.slug}">${t(c.label)}</option>`).join('');
    select.addEventListener('change', showCategory);
    document.getElementById('navHomeAdvLink')?.addEventListener('click', () => navigateTo(searchAddress('/iskanje')));
    showCategory();
}

// Returns the flat list of { value, label } vehicle types for a category slug.
// jet_ski exposes vehicleTypes at the top level; others nest them under subcategories.
function vehicleTypesForCat(catSlug) {
    if (isEquipment(catSlug)) return getPartGroups('colni'); // what sellers choose from
    const cat = Object.values(MAIN_CATEGORIES).find(c => c.slug === catSlug);
    if (!cat) return [];
    if (Array.isArray(cat.vehicleTypes)) return cat.vehicleTypes;
    if (cat.subcategories) {
        return Object.values(cat.subcategories).flatMap(s => s.vehicleTypes || []);
    }
    return [];
}

// "Kategorija" select — depends on the chosen "Vrsta plovila".
function fillSubcatSelect(catSlug) {
    const sel = document.getElementById('nav-home-subcat');
    if (!sel) return;
    const types = vehicleTypesForCat(catSlug);
    if (!types.length) {
        sel.innerHTML = `<option value="">${t('all', 'Vse')}</option>`;
        sel.disabled = true;
    } else {
        sel.innerHTML = `<option value="">${t('all', 'Vse')}</option>` +
            types.map(vt => `<option value="${vt.value}">${t(vt.label)}</option>`).join('');
        sel.disabled = false;
    }
    // Rebuild the custom pill dropdown to reflect the new options.
    initCustomSelects();
}

function bindSearch() {
    const form = document.getElementById('navtikaHomeSearch');
    if (!form) return;

    // Search-mode pills (Išči oglase / Išči dražbe).
    let homeSearchMode = 'oglasi';
    const modePills = document.getElementById('homeSearchMode');
    if (modePills) {
        modePills.querySelectorAll('.home-search-mode-pill').forEach(pill => {
            pill.addEventListener('click', () => {
                homeSearchMode = pill.dataset.searchMode;
                modePills.querySelectorAll('.home-search-mode-pill')
                    .forEach(p => p.classList.toggle('active', p === pill));
            });
        });
    }

    // Length slider live display (Dual range)
    const sliderFrom = document.getElementById('nav-home-length-from');
    const sliderTo = document.getElementById('nav-home-length-to');
    const displayMin = document.getElementById('navHomeLengthMinDisplay');
    const displayMax = document.getElementById('navHomeLengthMaxDisplay');
    const track = document.getElementById('navHomeSliderTrack');
    const sliderWrap = document.getElementById('navHomeSliderWrap');

    if (sliderFrom && sliderTo && displayMin && displayMax && track) {
        const updateSlider = (e) => {
            let vMin = Number(sliderFrom.value);
            let vMax = Number(sliderTo.value);

            if (vMin > vMax) {
                if (e && e.target === sliderFrom) {
                    sliderFrom.value = vMax;
                    vMin = vMax;
                } else if (e && e.target === sliderTo) {
                    sliderTo.value = vMin;
                    vMax = vMin;
                } else {
                    sliderFrom.value = vMax;
                    vMin = vMax;
                }
            }

            displayMin.textContent = vMin;
            displayMax.textContent = vMax >= 50 ? '50+' : vMax;

            const pctMin = ((vMin - 3) / (50 - 3)) * 100;
            const pctMax = ((vMax - 3) / (50 - 3)) * 100;
            track.style.background = `linear-gradient(to right, rgba(100,116,139,0.28) ${pctMin}%, var(--color-primary-start) ${pctMin}%, var(--color-primary-start) ${pctMax}%, rgba(100,116,139,0.28) ${pctMax}%)`;
        };

        sliderFrom.addEventListener('input', updateSlider);
        sliderTo.addEventListener('input', updateSlider);

        // Bring the closer thumb to top on hover
        if (sliderWrap) {
            sliderWrap.addEventListener('mousemove', (e) => {
                const rect = sliderWrap.getBoundingClientRect();
                const clickX = e.clientX - rect.left;
                const width = rect.width;
                const val = 3 + (clickX / width) * (50 - 3);
                const vMin = Number(sliderFrom.value);
                const vMax = Number(sliderTo.value);
                if (Math.abs(val - vMin) < Math.abs(val - vMax)) {
                    sliderFrom.style.zIndex = '4';
                    sliderTo.style.zIndex = '3';
                } else {
                    sliderTo.style.zIndex = '4';
                    sliderFrom.style.zIndex = '3';
                }
            });
        }

        updateSlider();
    }

    // The browser resets the values after this event; then the lists and the slider follow.
    form.addEventListener('reset', () => setTimeout(() => {
        showCategory();
        sliderFrom?.dispatchEvent(new Event('input'));
    }));

    form.addEventListener('submit', e => {
        e.preventDefault();
        navigateTo(searchAddress(homeSearchMode === 'drazbe' ? '/drazbe' : '/oglasi'));
    });
}

// ── Sections ──────────────────────────────────────────────────────────────────
function renderFeatured(listings) {
    const section = document.getElementById('featured-section');
    const container = document.getElementById('featured-container');
    if (!container) return;
    const featured = listings.filter(l => l.isPremium || l.promotion?.tier === 'homepage' || l.promotion?.tier === 'sponsored');
    const list = (featured.length ? featured : listings).slice(0, 10);
    if (!list.length) return;
    if (section) section.style.display = '';
    container.innerHTML = list.map(card).join('');
    if (window.lucide) window.lucide.createIcons();
}

function renderSponsored(listings) {
    const track = document.getElementById('rotating-ads-container');
    if (!track) return;
    const list = listings.slice(0, 8);
    track.innerHTML = list.map(card).join('');
    if (window.lucide) window.lucide.createIcons();
}

function initAutoScroll(trackId, prevId, nextId, speed = 0.5) {
    const track = document.getElementById(trackId);
    if (!track || !track.children.length) return;
    track.innerHTML += track.innerHTML;
    track.style.transition = 'none';
    let x = 0, paused = false;
    requestAnimationFrame(() => {
        const half = track.scrollWidth / 2;
        function tick() {
            if (!track.isConnected) return; // the page was left
            if (!paused) {
                x += speed;
                if (x >= half) x = 0;
            }
            track.style.transform = `translateX(-${x}px)`;
            requestAnimationFrame(tick);
        }
        tick();
    });
    track.addEventListener('mouseenter', () => { paused = true; });
    track.addEventListener('mouseleave', () => { paused = false; });
    track.addEventListener('touchstart', () => { paused = true; }, { passive: true });
    track.addEventListener('touchend', () => { setTimeout(() => { paused = false; }, 1200); }, { passive: true });
    const JUMP = 300;
    document.getElementById(prevId)?.addEventListener('click', () => { x = Math.max(0, x - JUMP); });
    document.getElementById(nextId)?.addEventListener('click', () => { x = Math.min(track.scrollWidth / 2, x + JUMP); });
}

function card(l) {
    const img = coverFirst(l)[0] || NO_PHOTO;
    const pills = [];
    if (l.lengthM) pills.push(formatMetres(l.lengthM));
    if (enginePowerLabel(l)) pills.push(enginePowerLabel(l));
    if (l.year) pills.push(l.year);
    return `
    <a href="/oglas?id=${encodeURIComponent(l.id)}" class="glass-card carousel-card" style="min-width:260px;max-width:280px;overflow:hidden;border-radius:1.25rem;text-decoration:none;color:inherit;display:flex;flex-direction:column;">
        <div style="position:relative;aspect-ratio:4/3;background:#e2e8f0;overflow:hidden;">
            <img src="${escHtml(img)}" alt="${escHtml(l.title || '')}" style="width:100%;height:100%;object-fit:cover;" loading="lazy">
            ${l.isRental ? `<span class="rental-overlay-badge" style="position:absolute;top:.6rem;left:.6rem;">${t('navtika_najem', 'Najem')}</span>` : ''}
        </div>
        <div style="padding:.85rem 1rem;display:flex;flex-direction:column;gap:.3rem;">
            <strong style="font-size:.95rem;">${escHtml(l.title || `${l.make} ${l.model}`)}</strong>
            <div style="display:flex;flex-wrap:wrap;gap:.3rem;">${pills.map(p => `<span class="adv-chip adv-chip-sm" style="font-size:.7rem;padding:.18rem .5rem;">${escHtml(p)}</span>`).join('')}</div>
            <strong class="nv-price">${escHtml(priceLabel(l))}</strong>
        </div>
    </a>`;
}
