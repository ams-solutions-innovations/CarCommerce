import { escHtml } from '../utils/escHtml.js';
import { showBrandInventory } from '../services/brandInventory.js';
import { isPhone } from '../utils/viewport.js';
import { attachTabGlider } from '../utils/tabGlider.js';
// Advanced Search page — platform-aware (vehicles / vessels)
// Category-aware: reads ?cat=, ?sub=, ?searchType=, ?vtype=, ?najem= from URL
import { getListings } from '../services/listingService.js';
import { countOffers } from '../services/marketplacePage.js';
import { normalizeSearchFuel, normalizeSearchParams, serializeAdvancedForm } from '../services/advancedSearchFilters.js';
import { buildCountFilter } from '../lib/searchFilter.js';
import { navigateTo } from '../router.js';
import { getApprovedProposalsForBrand } from '../services/adminService.js';
import { t } from '../core/i18n.js';
import { translateAdvancedSearchPage } from '../data/advancedSearchI18n.js';
import { resolveCategory, SEARCH_TYPE_OPTIONS } from '../data/categories.js';
import { PLATFORM } from '../config/platform.js';
import { brandsFileFor } from '../data/brandFiles.js';
import { popularBrandsFor } from '../data/popularBrands.js';
import { appendModelOptions } from '../data/popularModels.js';
import { setupNumericFormatter, parseFormattedNumber } from '../utils/inputFormatters.js';
import { initCustomSelects, createCustomSelect } from '../utils/customSelect.js';
import { getModelVariants } from '../utils/bodyType.js';
import { renderEquipmentChipsHtml, renderEquipmentGroupsHtml } from '../data/equipment.js';
import { repairAdvancedSearchView, layoutEquipment } from '../components/autohub/advancedSearchFixes.js';
import { COMMERCIAL_TAXONOMY, COMMERCIAL_BY_KEY } from '../data/commercialTaxonomy.js';
import {
    resolveFilterSpec,
    DIMENSION_FIELD_DEFS,
    MOTO_ELECTRIC_TYPES,
    LEISURE_FUELS,
} from '../data/categoryFilters.js';
import {
    MOTO_STROKE_OPTIONS,
    MOTO_CYLINDER_OPTIONS,
    MOTO_LAYOUTS,
    getMotoVariants,
    getAvtoVariants,
    computeMotoFacets,
    codeMatchesLayout,
} from '../data/searchRelevance.js';
import { bindPaintworkColorDynamics } from '../utils/paintworkDynamics.js';
import { getBrandLogo } from '../data/brandLogos.js';
import { initLocationRadiusMap, syncRegionSelectForCountry, detectDefaultMarket } from '../components/autohub/locationRadiusMap.js';

// Search target: 'oglasi' (normal listings) | 'drazbe' (auctions). Set by the
// search-mode pills; drives whether submit routes to /oglasi or /drazbe.
let searchMode = 'oglasi';

export function initAdvancedSearchPage(options = {}) {
    try {
        console.log('[AdvancedSearchPage] init');
        const isAuctionsRoute = !!(options.isAuctions || window.location.pathname.endsWith('/iskanje-drazbe'));
        const modeParam = parseHashParams().get('mode');

        // If user navigates to /iskanje?mode=drazbe, redirect to dedicated /iskanje-drazbe
        if (!isAuctionsRoute && modeParam === 'drazbe') {
            const cleanParams = parseHashParams();
            cleanParams.delete('mode');
            const qs = cleanParams.toString();
            navigateTo(`/iskanje-drazbe${qs ? '?' + qs : ''}`);
            return;
        }

        searchMode = isAuctionsRoute ? 'drazbe' : 'oglasi';

        // MojaNavtika uses a dedicated vessel/engine search controller + view.
        if (PLATFORM.id === 'navtika') {
            import('./advanced-search.navtika.js').then(m => m.initNavtikaSearchPage());
            return;
        }

        // Enables the scoped mobile layer (css/autohub-mobile.css, autohub-workspace.css).
        document.querySelector('.search-container')?.classList.add('ah-advanced-search');

        initCustomSelects();

        // Parse category params from current hash
        const params = parseHashParams();
        const catContext = {
            cat: (params.get('cat') === 'motor' ? 'moto' : params.get('cat')) || '',
            sub: params.get('sub') || '',
            searchType: params.get('searchType') || '',
            vtype: params.get('vtype') || params.get('bodyType') || params.get('bodyTypes') || '',
            najem: params.get('najem') || '',
        };
        console.log('[AdvancedSearchPage] vtype is ' + catContext.vtype);

        injectRentalToggle(catContext);
        populateEquipmentChips(resolveFilterSpec(catContext.cat || 'avto', catContext.vtype || ''), catContext.cat || 'avto');
        repairAdvancedSearchView(document.querySelector('.search-container') || document);
        import('../components/autohub/responsive.js').then(({ addFilterSectionNavigation }) => {
            addFilterSectionNavigation(document.getElementById('advancedSearchForm'));
        });
        const mobCatSelect = document.getElementById('advMobileCategorySelect');
        const tabsBar = document.getElementById('vehicleTypeTabs');
        if (mobCatSelect && tabsBar) {
            mobCatSelect.addEventListener('change', () => {
                const targetBtn = tabsBar.querySelector(`.tab-btn[data-tab="${mobCatSelect.value}"]`);
                if (targetBtn && !targetBtn.classList.contains('on')) {
                    targetBtn.click();
                }
            });
            tabsBar.addEventListener('click', (e) => {
                const btn = e.target.closest('.tab-btn[data-tab]');
                if (btn && mobCatSelect.value !== btn.dataset.tab) {
                    mobCatSelect.value = btn.dataset.tab;
                    mobCatSelect.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
        }
        applyCategoryContext(catContext);
        console.log('[AdvancedSearchPage] after applyCategoryContext bodyTypeHidden: ' + document.getElementById('bodyTypeHidden')?.value);
        bindAccordions();
        bindSearchLogic(catContext);
        console.log('[AdvancedSearchPage] after bindSearchLogic bodyTypeHidden: ' + document.getElementById('bodyTypeHidden')?.value);
        bindHybridSubOptions();
        bindCarEngineSubOptions();
        bindPaintworkColorDynamics();
        initLocationRadiusMap();

        bindStickyMobileBar();
        
        // Setup numeric formatters
        document.querySelectorAll('.js-format-number').forEach(input => setupNumericFormatter(input));

        if (window.lucide) window.lucide.createIcons();
        translateAdvancedSearchPage(document.querySelector('.search-container') || document);
        if (!window.__advancedSearchI18nBound) {
            document.addEventListener('langChanged', () => translateAdvancedSearchPage(document.querySelector('.search-container') || document));
            window.__advancedSearchI18nBound = true;
        }
        document.getElementById('advancedSearchForm')?.setAttribute('data-ready', 'true');
    } catch (err) {
        console.error('[AdvancedSearchPage] init ERROR: ' + err.message + '\n' + err.stack);
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Prodaja / Najem (sale / rental) toggle — styled like the home Oglasi/Dražbe pill.
// Rendered when rental is first-class for the platform (MojaNavtika charter) OR when
// the resolved category supports rental (e.g. recreation / prosti-čas campers).
// Sets the existing hiddenNajem field ('' = sale, '1' = rental) and re-runs search.
// ═══════════════════════════════════════════════════════════════════════════════
function injectRentalToggle(ctx) {
    const existing = document.getElementById('rentalModeToggle');
    // If on auctions search, or when rental is on dedicated /iskanje-najem, remove toggle
    if (searchMode === 'drazbe' || PLATFORM.id === 'avto') {
        if (existing) existing.remove();
        ctx.najem = '';
        const hiddenNajem = document.getElementById('hiddenNajem');
        if (hiddenNajem) hiddenNajem.value = '';
        return;
    }

    const container = document.querySelector('.search-container');
    if (!container || existing) return;

    const isRental = ctx.najem === '1';
    const bar = document.createElement('div');
    bar.id = 'rentalModeToggle';
    bar.className = 'home-search-mode';
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Prodaja ali najem');
    bar.innerHTML = `
        <button type="button" class="home-search-mode-pill ${isRental ? '' : 'active'}" data-mode="sale">
            <i data-lucide="tag"></i><span>Prodaja</span>
        </button>
        <button type="button" class="home-search-mode-pill ${isRental ? 'active' : ''}" data-mode="rental">
            <i data-lucide="calendar-clock"></i><span>Najem</span>
        </button>`;
    // Sits under the vehicle-type tabs, directly above "Osnovni podatki".
    const form = document.getElementById('advancedSearchForm');
    if (form) container.insertBefore(bar, form);
    else container.insertBefore(bar, container.firstChild);
    bar.style.marginBottom = '1.5rem';

    bar.querySelectorAll('.home-search-mode-pill').forEach(btn => {
        btn.addEventListener('click', () => {
            bar.querySelectorAll('.home-search-mode-pill').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            const rental = btn.dataset.mode === 'rental';
            ctx.najem = rental ? '1' : '';
            const hiddenNajem = document.getElementById('hiddenNajem');
            if (hiddenNajem) hiddenNajem.value = ctx.najem;
        });
    });

    if (window.lucide) window.lucide.createIcons();
    attachTabGlider(bar, { activeSelector: '.active', variant: 'surface-pill', observe: true });
}

// ═══════════════════════════════════════════════════════════════════════════════
// Parse query params from hash URL
// ═══════════════════════════════════════════════════════════════════════════════
function parseHashParams() {
    return new URLSearchParams(window.location.search);
}

// ═══════════════════════════════════════════════════════════════════════════════
// Equipment chips — generated from equipment.js so the search filter and the
// create-listing form stay in lockstep. Fills the car + moto chip containers in
// the Oprema accordion. SportExhaust and the IMU sub-chips have bespoke UI in the
// HTML, so they're excluded from the auto-render to avoid duplicate checkboxes.
// ═══════════════════════════════════════════════════════════════════════════════
const MOTO_BESPOKE_FEATURES = new Set([
    'SportExhaust', 'IMU', 'TractionControl', 'AntiWheelie', 'CorneringABS', 'LinkedBraking',
    'MotoTowBar', 'NonSmoking', 'Kadilski', 'Taxi',
]);
const MOTO_BASE_EXCLUDE = new Set(['MotoTowBar', 'NonSmoking', 'Kadilski', 'Taxi']);

function bindDynamicChipListeners(root, onChange) {
    if (!root) return;
    root.querySelectorAll('.chip, .adv-chip').forEach(chip => {
        const inp = chip.querySelector('input[type="checkbox"], input[type="radio"]');
        if (!inp || inp.dataset.chipBound) return;
        inp.dataset.chipBound = '1';
        const sync = () => {
            chip.classList.toggle('on', inp.checked);
            chip.classList.toggle('active', inp.checked);
        };
        inp.addEventListener('change', () => {
            sync();
            onChange?.();
        });
        sync();
    });
}

// Re-renders equipment chips to match the resolved category/vrsta/subtype spec.
// Preserves any still-valid checked checkboxes across profile changes.
function populateEquipmentChips(specOrCat = 'avto', tab = 'avto', onChange = null) {
    const isSpec = specOrCat && typeof specOrCat === 'object' && !Array.isArray(specOrCat);
    const cats = isSpec
        ? (specOrCat.equipmentCategories || ['avto'])
        : (Array.isArray(specOrCat) ? specOrCat : [specOrCat || 'avto']);
    const profileId = isSpec ? (specOrCat.profileId || '') : '';
    const catKey = `${cats.join(',')}|${profileId}`;

    if (tab !== 'moto') {
        const carEl = document.getElementById('car-equipment-chips');
        if (carEl && carEl.dataset.cat !== catKey) {
            const prevChecked = new Set(
                Array.from(carEl.querySelectorAll('input[name="features"]:checked'), i => i.value)
            );
            const skip = ['garancija'];
            carEl.innerHTML = carEl.dataset.v2
                ? renderEquipmentGroupsHtml(cats, t, { skipGroups: skip })
                : renderEquipmentChipsHtml(cats, t, { skipGroups: skip });
            carEl.dataset.cat = catKey;
            if (prevChecked.size) {
                carEl.querySelectorAll('input[name="features"]').forEach(inp => {
                    if (prevChecked.has(inp.value)) inp.checked = true;
                });
            }
            bindDynamicChipListeners(carEl, onChange);
            if (carEl.dataset.v2) layoutEquipment(carEl);
        }
    }

    const motoEl = document.getElementById('moto-equipment-chips');
    if (motoEl) {
        const motoCats = tab === 'moto' ? cats : ['moto'];
        const showImu = tab !== 'moto' || !['moto_ev', 'moto_gocart', 'moto_snowmobile', 'moto_atv', 'moto_utv', 'moto_scooter'].includes(profileId);
        const showExhaust = tab !== 'moto' || profileId !== 'moto_ev';
        const motoKey = `${motoCats.join(',')}|${showImu ? 1 : 0}|${showExhaust ? 1 : 0}`;

        const exhaustGroup = document.getElementById('exhaust-group');
        const elecGroup = document.getElementById('electronics-group');
        if (exhaustGroup) {
            exhaustGroup.style.display = showExhaust ? 'flex' : 'none';
            if (exhaustGroup.previousElementSibling?.classList.contains('dv')) {
                exhaustGroup.previousElementSibling.style.display = showExhaust ? '' : 'none';
            }
            exhaustGroup.querySelectorAll('input, select').forEach(el => {
                el.disabled = !showExhaust || tab !== 'moto';
            });
        }
        if (elecGroup) {
            elecGroup.style.display = showImu ? 'flex' : 'none';
            if (elecGroup.previousElementSibling?.classList.contains('dv')) {
                elecGroup.previousElementSibling.style.display = showImu ? '' : 'none';
            }
            elecGroup.querySelectorAll('input, select').forEach(el => {
                el.disabled = !showImu || tab !== 'moto';
            });
        }

        if (motoEl.dataset.cat !== motoKey) {
            const prevChecked = new Set(
                Array.from(motoEl.querySelectorAll('input[name="features"]:checked'), i => i.value)
            );
            const exclude = showImu
                ? MOTO_BESPOKE_FEATURES
                : new Set([...MOTO_BASE_EXCLUDE, ...(showExhaust ? ['SportExhaust'] : [])]);
            motoEl.innerHTML = renderEquipmentChipsHtml(motoCats, t, { exclude });
            motoEl.dataset.cat = motoKey;
            motoEl.dataset.filled = '1';
            if (prevChecked.size) {
                motoEl.querySelectorAll('input[name="features"]').forEach(inp => {
                    if (prevChecked.has(inp.value)) inp.checked = true;
                });
            }
            bindDynamicChipListeners(motoEl, onChange);
        }
    }
    if (window.lucide) window.lucide.createIcons();
}

// ═══════════════════════════════════════════════════════════════════════════════
// Apply category context to the page UI
// ═══════════════════════════════════════════════════════════════════════════════
function applyCategoryContext(ctx) {
    const tabs = document.getElementById('vehicleTypeTabs');
    const searchTypePills = document.getElementById('searchTypePills');

    // Set hidden fields
    const hiddenCat = document.getElementById('hiddenCat');
    if (hiddenCat) hiddenCat.value = ctx.cat;
    
    const hiddenSub = document.getElementById('hiddenSub');
    if (hiddenSub) hiddenSub.value = ctx.sub;
    
    const hiddenSearchType = document.getElementById('hiddenSearchType');
    if (hiddenSearchType) hiddenSearchType.value = ctx.searchType;
    
    const hiddenVType = document.getElementById('hiddenVType');
    if (hiddenVType) hiddenVType.value = ctx.vtype;
    
    const hiddenNajem = document.getElementById('hiddenNajem');
    if (hiddenNajem) hiddenNajem.value = ctx.najem;

    const resolved = ctx.cat ? resolveCategory(ctx.cat, ctx.sub) : null;

    // Title is now removed in Phase 3 cleanup


    // ── Tab selection ──
    // Map category slugs to tab data-tab values
    const tabMap = { 'avto': 'avto', 'moto': 'moto', 'motor': 'moto', 'gospodarska': 'gospodarska', 'prosti-cas': 'prosti-cas' };
    const tabBtns = tabs ? tabs.querySelectorAll('.tab-btn') : [];

    if (tabs && ctx.cat && tabMap[ctx.cat]) {
        // Auto-select the right tab
        tabBtns.forEach(btn => {
            const isTarget = btn.dataset.tab === tabMap[ctx.cat];
            btn.classList.toggle('active', isTarget);
            btn.classList.toggle('on', isTarget);
        });
        // Show correct grid
        showGridForTab(tabMap[ctx.cat]);
        const mobCatSelect = document.getElementById('advMobileCategorySelect');
        if (mobCatSelect && mobCatSelect.value !== tabMap[ctx.cat]) {
            mobCatSelect.value = tabMap[ctx.cat];
            mobCatSelect.dispatchEvent(new Event('change', { bubbles: true }));
        }
    }

    // ── Search-mode pills: separated into /iskanje and /iskanje-drazbe ──
    if (searchTypePills) {
        searchTypePills.style.display = 'none';
        searchTypePills.innerHTML = '';
    }

    // ── Pre-select vehicle type if specified ──
    // Done synchronously (before bindSearchLogic runs) so the initial brand fetch
    // already sees the active card and filters the leisure list by vrsta vozila.
    if (ctx.vtype) {
        const types = ctx.vtype.split(',').map(s => s.trim()).filter(Boolean);
        types.forEach(val => {
            const card = document.querySelector(`.body-type-card[data-value="${val}"]`);
            if (card) {
                card.classList.add('active');
                card.classList.add('on');
            }
        });
        const bodyTypeHidden = document.getElementById('bodyTypeHidden');
        if (bodyTypeHidden) bodyTypeHidden.value = ctx.vtype;
    }

    // ── Restore remembered search state ──
    const rememberToggle = document.getElementById('rememberSearchToggle');
    const storageKey = `search_remember_${ctx.cat || 'all'}_${ctx.sub || 'all'}`;
    if (rememberToggle) {
        const wasRemembered = localStorage.getItem(storageKey) === 'true';
        rememberToggle.checked = wasRemembered;
        rememberToggle.addEventListener('change', () => {
            localStorage.setItem(storageKey, rememberToggle.checked);
        });
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Show the correct body-type grid for a tab
// ═══════════════════════════════════════════════════════════════════════════════
function showGridForTab(tabKey) {
    // display:'' (not inline flex/block) so the .vgrid CSS grid applies.
    const gridMap = {
        'avto': { id: 'grid-cars', display: '' },
        'moto': { id: 'grid-motorbikes', display: '' },
        'gospodarska': { id: 'grid-commercial', display: '' },
        'prosti-cas': { id: 'grid-leisure', display: '' },
    };
    Object.values(gridMap).forEach(({ id }) => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
    const target = gridMap[tabKey];
    if (target) {
        const el = document.getElementById(target.id);
        if (el) el.style.display = target.display;
    }
    // Keep the active category tab visible in the horizontally scrollable tab row (phones).
    const tabsEl = document.getElementById('vehicleTypeTabs');
    const activeBtn = tabsEl?.querySelector(`.tab-btn[data-tab="${tabKey}"]`);
    if (tabsEl && activeBtn && tabsEl.scrollWidth > tabsEl.clientWidth) {
        tabsEl.scrollTo({ left: activeBtn.offsetLeft - (tabsEl.clientWidth - activeBtn.offsetWidth) / 2, behavior: 'smooth' });
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// Accordions
// ═══════════════════════════════════════════════════════════════════════════════
function bindStickyMobileBar() {
    const searchForm = document.getElementById("advancedSearchForm");
    const stickyBar = document.getElementById("advStickyBar");
    const stickyBtn = document.getElementById("advStickySubmit");
    if (!searchForm || !stickyBar || !stickyBtn) return;
    // Always visible on phones (CSS shows it from the start); the old "show after first change" is gone.
    stickyBar.classList.add('visible');
    stickyBtn.addEventListener('click', (e) => {
        e.preventDefault();
        searchForm.requestSubmit();
    });
}

function bindAccordions() {
    const accordions = document.querySelectorAll('.adv-accordion');
    accordions.forEach(acc => {
        const trigger = acc.querySelector('.adv-acc-trigger');
        if (!trigger) return;

        // Prevent duplicate listener registration on HMR or re-initialization
        if (trigger.dataset.accordionBound) return;
        trigger.dataset.accordionBound = 'true';

        const isPersistent = acc.classList.contains('persistent-open');
        const startsOpen = isPersistent;
        const body = acc.querySelector('.adv-acc-body');

        if (startsOpen) {
            trigger.setAttribute('aria-expanded', 'true');
            acc.setAttribute('aria-expanded', 'true');
            acc.classList.add('open');
            acc.classList.remove('closed');
            if (body) body.style.display = 'flex';
        } else {
            trigger.setAttribute('aria-expanded', 'false');
            acc.setAttribute('aria-expanded', 'false');
            acc.classList.remove('open');
            acc.classList.add('closed');
            if (body) body.style.display = 'none';
        }

        const toggleAccordion = () => {
            const isOpen = trigger.getAttribute('aria-expanded') === 'true';
            const ns = !isOpen;
            trigger.setAttribute('aria-expanded', String(ns));
            acc.setAttribute('aria-expanded', String(ns));
            if (body) {
                body._accordionAnimation?.cancel();
                acc.classList.add('open');
                acc.classList.remove('closed');
                body.style.display = 'flex';
                const finish = () => {
                    if (trigger.getAttribute('aria-expanded') !== String(ns)) return;
                    acc.classList.toggle('open', ns);
                    acc.classList.toggle('closed', !ns);
                    body.style.display = ns ? 'flex' : 'none';
                };
                if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !body.animate) finish();
                else {
                    const height = body.getBoundingClientRect().height;
                    const frames = ns
                        ? [{ opacity: 0, clipPath: 'inset(0 0 100% 0)', height: '0px' }, { opacity: 1, clipPath: 'inset(0)', height: `${height}px` }]
                        : [{ opacity: 1, clipPath: 'inset(0)', height: `${height}px` }, { opacity: 0, clipPath: 'inset(0 0 100% 0)', height: '0px' }];
                    const animation = body.animate(frames, { duration: ns ? 260 : 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
                    body._accordionAnimation = animation;
                    animation.onfinish = finish;
                }
            }
            const chevronUse = acc.querySelector('.adv-acc-chevron use');
            if (chevronUse) {
                chevronUse.setAttribute('href', ns ? '#i-up2' : '#i-down');
            }
        };

        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleAccordion();
        });

        trigger.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                toggleAccordion();
            }
        });

        // Make the entire header row clickable (excluding remember toggle)
        const header = acc.querySelector('.adv-acc-header');
        if (header) {
            header.style.cursor = 'pointer';
            header.addEventListener('click', (e) => {
                if (e.target.closest('.remember-toggle')) return;
                if (e.target.closest('.adv-acc-trigger')) return; // already handled by trigger
                toggleAccordion();
            });
        }
    });

    document.querySelectorAll('.remember-check').forEach(chk => {
        if (chk.dataset.rememberBound) return;
        chk.dataset.rememberBound = 'true';
        const cat = chk.getAttribute('data-category');
        if (cat && localStorage.getItem(`remember_${cat}`) === 'true') chk.checked = true;
        chk.addEventListener('change', () => {
            if (cat) localStorage.setItem(`remember_${cat}`, chk.checked);
        });
    });
}

// ═══════════════════════════════════════════════════════════════════════════════
// Main search logic
// ═══════════════════════════════════════════════════════════════════════════════
function bindSearchLogic(catContext) {
    const searchForm = document.getElementById("advancedSearchForm");
    const makeSelect = document.getElementById("make");
    const modelSelect = document.getElementById("model");
    const variantSelect = document.getElementById("variant");
    const linijaSelect = document.getElementById("linija");
    const linijaGroup = document.getElementById("linijaGroup");
    const addVehicleBtn = document.getElementById("addVehicleBtn");
    const excludeVehicleBtn = document.getElementById("excludeVehicleBtn");
    const vehicleCardsEl = document.getElementById("vehicleCards");
    const excludedVehicleCardsEl = document.getElementById("excludedVehicleCards");
    const excludedVehiclesSection = document.getElementById("excludedVehiclesSection");
    const brandLimitNote = document.getElementById("brandLimitNote");
    const tabBtns = document.querySelectorAll('.tabs-glass .tab-btn, .tabs .tab-btn');
    const bodyTypeHidden = document.getElementById('bodyTypeHidden');
    const allBodyTypeCards = document.querySelectorAll('.body-type-card');
    const yearFromSelect = document.getElementById("year-from");
    const yearToSelect = document.getElementById("year-to");

    if (!searchForm || !makeSelect) return;

    let activeTab = catContext.cat || 'avto';
    let vehicles = [];
    let excludedVehicles = [];
    let activePowerUnit = 'kw';
    const initialParams = normalizeSearchParams(parseHashParams());
    let restoringSearch = false;
    const openingSubmittedSearch = initialParams.get('advanced') === '1';
    let motoFacets = null;
    let syncMotoControls = () => {};
    let restoreMotoCylinders = () => {};

    function readSavedCylinderFilters() {
        try {
            const filters = JSON.parse(initialParams.get('cylFilters') || '[]');
            if (Array.isArray(filters) && filters.length) return filters.filter(item => item && !item.exclude);
        } catch { /* Older links may only carry cylinders and cylinderLayout. */ }
        const cylinders = initialParams.get('cylinders');
        return cylinders ? [{ cylinders, layout: initialParams.get('cylinderLayout') }] : [];
    }

    function readVehicleEntries(key) {
        try {
            const entries = JSON.parse(initialParams.get(key) || '[]');
            return Array.isArray(entries) ? entries.filter(entry => entry?.make).slice(0, MAX_VEHICLES) : [];
        } catch {
            return [];
        }
    }

    function searchParamsFromForm() {
        const params = serializeAdvancedForm(searchForm, {
            activeTab, vehicles, excludedVehicles, cylFilters: window._cylFilters || [], powerUnit: activePowerUnit,
        });
        if (initialParams.has('sort')) params.set('sort', initialParams.get('sort'));
        if (initialParams.has('region') && !searchForm.elements.namedItem('region') && params.get('country') === initialParams.get('country')) {
            params.set('region', initialParams.get('region'));
        }
        return params;
    }
    const MAX_VEHICLES = 5;

    let currentSeatsRange = { min: 1, max: 9 };

    // ── Helper: toggle block visibility and disabled state ──
    function setSectionVisible(el, visible, opts = {}) {
        if (!el) return;
        const showDisplay = opts.display ?? '';
        el.style.display = visible ? showDisplay : 'none';
        if (visible) delete el.dataset.specHidden;
        else el.dataset.specHidden = '1';
        if (opts.skipDisable) return;
        el.querySelectorAll('input, select').forEach(inp => {
            if (inp.classList.contains('remember-check')) return;
            if (!visible) {
                inp.disabled = true;
            } else if (!inp.closest('[data-spec-hidden="1"]') && !inp.closest('[hidden]')) {
                inp.disabled = false;
            }
        });
    }

    // ── Dynamic dimension / weight / capacity fields from categoryFilters.js ──
    function renderDynamicDimensionFields(spec) {
        const acc = document.getElementById('acc-dimensions');
        const container = document.getElementById('dynamicDimensionsContainer');
        if (!acc || !container) return;

        const fieldIds = (spec.dimensionFields || []).filter(id => DIMENSION_FIELD_DEFS[id]);
        if (!fieldIds.length) {
            setSectionVisible(acc, false);
            return;
        }
        setSectionVisible(acc, true, { display: 'block', skipDisable: true });

        const sig = fieldIds.join(',');
        if (container.dataset.sig === sig) {
            container.querySelectorAll('input, select').forEach(el => { el.disabled = false; });
            return;
        }

        // Preserve any values for fields that carry over across sub-profiles
        const prevValues = new Map();
        const prevChecked = new Map();
        container.querySelectorAll('input[name], select[name]').forEach(el => {
            if (el.type === 'checkbox' || el.type === 'radio') {
                if (el.checked) {
                    if (!prevChecked.has(el.name)) prevChecked.set(el.name, new Set());
                    prevChecked.get(el.name).add(el.value);
                }
            } else if (el.value) {
                prevValues.set(el.name, el.value);
            }
        });

        const esc = (s) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

        container.innerHTML = fieldIds.map(id => {
            const def = DIMENSION_FIELD_DEFS[id];
            const iconHref = def.icon || '#i-sliders';
            const unitHtml = def.unit ? `<span style="margin-left:auto;color:#5a6b83">${esc(def.unit)}</span>` : '';

            if (def.type === 'range') {
                const presetsHtml = def.presets?.length
                    ? `<div class="chips" style="margin-bottom:8px;">${def.presets.map(p =>
                        `<button type="button" class="chip sm" data-dim-preset-from="${esc(p.from)}" data-dim-preset-to="${esc(p.to)}" data-dim-target-from="${esc(def.paramFrom)}" data-dim-target-to="${esc(def.paramTo)}">${esc(p.label)}</button>`
                    ).join('')}</div>`
                    : '';
                return `<div class="fg" data-spec-field="${esc(def.id)}">
                    <div class="fl"><svg class="i"><use href="${esc(iconHref)}"></use></svg><span>${esc(def.label)}</span></div>
                    ${presetsHtml}
                    <div style="display:flex;gap:10px;">
                        <div style="flex:1">
                            <div class="lbl">Od</div>
                            <div class="fld num sm">
                                <input type="number" name="${esc(def.paramFrom)}" min="0" step="${def.step || 1}" placeholder="${esc(def.placeholderFrom || '0')}" value="" class="fld-raw">
                                ${unitHtml}
                            </div>
                        </div>
                        <div style="flex:1">
                            <div class="lbl">Do</div>
                            <div class="fld num sm">
                                <input type="number" name="${esc(def.paramTo)}" min="0" step="${def.step || 1}" placeholder="${esc(def.placeholderTo || 'Brez omejitve')}" value="" class="fld-raw">
                                ${unitHtml}
                            </div>
                        </div>
                    </div>
                </div>`;
            }

            if (def.type === 'min' || def.type === 'max') {
                return `<div class="fg" data-spec-field="${esc(def.id)}">
                    <div class="fl"><svg class="i"><use href="${esc(iconHref)}"></use></svg><span>${esc(def.label)}</span></div>
                    <div class="fld num sm">
                        <input type="number" name="${esc(def.param)}" min="0" step="${def.step || 1}" placeholder="${esc(def.placeholder || 'Brez omejitve')}" value="" class="fld-raw">
                        ${unitHtml}
                    </div>
                </div>`;
            }

            if (def.type === 'chips') {
                const chipsHtml = (def.options || []).map(opt =>
                    `<label class="chip sm"><input type="checkbox" name="${esc(def.param)}" value="${esc(opt.value)}">${esc(opt.label)}</label>`
                ).join('');
                return `<div class="fg" data-spec-field="${esc(def.id)}">
                    <div class="fl"><svg class="i"><use href="${esc(iconHref)}"></use></svg><span>${esc(def.label)}</span></div>
                    <div class="chips">${chipsHtml}</div>
                </div>`;
            }

            return '';
        }).join('');

        container.dataset.sig = sig;

        // Restore carried-over values
        container.querySelectorAll('input[name], select[name]').forEach(el => {
            if (el.type === 'checkbox' || el.type === 'radio') {
                if (prevChecked.get(el.name)?.has(el.value)) el.checked = true;
            } else if (prevValues.has(el.name)) {
                el.value = prevValues.get(el.name);
            }
        });

        // Wire inputs, chips & presets
        bindDynamicChipListeners(container, () => {
            if (document.querySelector('.remember-check[data-category="dimenzije"]')?.checked) {
                saveRememberSection('dimenzije');
            }
            updateLiveCount();
        });
        container.querySelectorAll('input[type="number"], input[type="text"], select').forEach(inp => {
            const onVal = () => {
                if (document.querySelector('.remember-check[data-category="dimenzije"]')?.checked) {
                    saveRememberSection('dimenzije');
                }
                updateLiveCount();
            };
            inp.addEventListener('input', onVal);
            inp.addEventListener('change', onVal);
        });
        container.querySelectorAll('[data-dim-target-from]').forEach(btn => {
            btn.addEventListener('click', () => {
                const fromInp = container.querySelector(`input[name="${btn.dataset.dimTargetFrom}"]`);
                const toInp = container.querySelector(`input[name="${btn.dataset.dimTargetTo}"]`);
                const already = btn.classList.contains('on');
                btn.closest('.chips')?.querySelectorAll('button').forEach(b => b.classList.remove('on', 'active'));
                if (already) {
                    if (fromInp) fromInp.value = '';
                    if (toInp) toInp.value = '';
                } else {
                    btn.classList.add('on', 'active');
                    if (fromInp) fromInp.value = btn.dataset.dimPresetFrom || '';
                    if (toInp) toInp.value = btn.dataset.dimPresetTo || '';
                }
                updateLiveCount();
            });
        });

        if (localStorage.getItem('avto_lang') === 'en') {
            translateAdvancedSearchPage(container);
        }
    }

    // ── Category odometer (km vs operating hours) ──
    function currentVrsta() {
        const hv = document.getElementById('hiddenVType');
        return hv ? hv.value : '';
    }
    function applyOdometerUnit(spec = null) {
        const resolved = spec || resolveFilterSpec(activeTab, currentVrsta(), getActiveBodyTypes());
        const kmBlock = document.getElementById('odometerKmBlock');
        const hoursBlock = document.getElementById('odometerHoursBlock');
        const odo = resolved.odometer;
        const showKm = odo === 'km' || odo === 'km_and_hours' || odo === 'km_or_hours';
        const showHours = odo === 'hours' || odo === 'km_and_hours' || odo === 'km_or_hours';
        setSectionVisible(kmBlock, showKm);
        setSectionVisible(hoursBlock, showHours);
        // Clear hidden unit's inputs so stale values never leak into filters
        if (!showKm) {
            const mf = document.querySelector('input[name="mileageFrom"]');
            const mt = document.querySelector('input[name="mileageTo"]');
            if (mf) mf.value = '';
            if (mt) mt.value = '';
        }
        if (!showHours) {
            const hf = document.querySelector('input[name="engineHoursFrom"]');
            const ht = document.querySelector('input[name="engineHoursTo"]');
            if (hf) hf.value = '';
            if (ht) ht.value = '';
        }
    }

    // ── Master spec application (all 4 Carcommerce tabs + every vrsta & subtype) ──
    function applyCategoryFilterSpec() {
        const spec = resolveFilterSpec(activeTab, currentVrsta(), getActiveBodyTypes());
        const ef = spec.engineFields || {};
        const isMoto = activeTab === 'moto';

        // 1. Basic section: year label, conditions, odometer (km / hours / both / none)
        const yearLbl = document.getElementById('yearFilterLabel');
        if (yearLbl && spec.yearLabel) yearLbl.textContent = spec.yearLabel;
        applyChipGroup('condition', spec.conditions?.length ? new Set(spec.conditions) : null);
        applyOdometerUnit(spec);

        // 2. Dynamic dimensions / weight / capacity accordion
        renderDynamicDimensionFields(spec);

        // 3. Engine accordion & every sub-field inside it
        const engineAcc = document.getElementById('acc-engine');
        if (engineAcc) {
            engineAcc.classList.toggle('is-moto-engine', isMoto);
            setSectionVisible(engineAcc, spec.showEngine, { display: 'block', skipDisable: true });
        }
        const dispTicks = document.getElementById('dispSliderTicks');
        if (dispTicks) {
            dispTicks.innerHTML = isMoto
                ? '<span>50</span><span>250</span><span>600</span><span>1.000</span><span>1.800+ ccm</span>'
                : '<span>500</span><span>1.000</span><span>1.600</span><span>2.000</span><span>3.000</span><span>5.000+ ccm</span>';
        }
        document.getElementById('dispSlider')?.dispatchEvent(new CustomEvent('sl:sync'));

        if (engineAcc) {
            if (!spec.showEngine) {
                engineAcc.querySelectorAll('input, select').forEach(el => {
                    if (!el.classList.contains('remember-check')) el.disabled = true;
                });
            } else {
                setSectionVisible(document.getElementById('fuelFieldGroup'), Boolean(ef.fuel));
                setSectionVisible(document.getElementById('fuelDivider'), Boolean(ef.fuel));
                setSectionVisible(document.getElementById('powerFieldGroup'), Boolean(ef.power));
                setSectionVisible(document.getElementById('displacementFieldGroup'), Boolean(ef.displacement));
                setSectionVisible(document.getElementById('transmissionFieldGroup'), Boolean(ef.transmission));
                setSectionVisible(document.getElementById('a2FieldGroup'), Boolean(ef.motoA2));
                setSectionVisible(document.getElementById('consumptionFieldGroup'), Boolean(ef.consumption));
                setSectionVisible(document.getElementById('euroFieldGroup'), Boolean(ef.euro));

                // Toggle Euro 4–7 (road) vs Stage IIIA–V (off-road machinery)
                if (ef.euro) {
                    const useStage = activeTab === 'gospodarska' && ['Gradbena', 'Kmetijska'].includes(currentVrsta());
                    document.querySelectorAll('#euroChips [data-euro-group]').forEach(lbl => {
                        const ok = lbl.dataset.euroGroup === (useStage ? 'machinery' : 'road');
                        lbl.style.display = ok ? '' : 'none';
                        const inp = lbl.querySelector('input');
                        if (inp) {
                            inp.disabled = !ok;
                            if (!ok && inp.checked) {
                                inp.checked = false;
                                lbl.classList.remove('on', 'active');
                            }
                        }
                    });
                }

                const motoEngineWrap = engineAcc.querySelector('[data-moto-engine]');
                setSectionVisible(motoEngineWrap, Boolean(ef.motoEngine));
                if (ef.motoEngine) {
                    setSectionVisible(document.getElementById('motoStrokeField'), Boolean(ef.motoStroke));
                    setSectionVisible(document.getElementById('motoCylField'), Boolean(ef.motoCylinders));
                    setSectionVisible(document.getElementById('motoDrivetrainField'), Boolean(ef.motoDrivetrain));
                    setSectionVisible(document.getElementById('motoDrivetrainDivider'), Boolean(ef.motoDrivetrain));
                }

                setSectionVisible(document.getElementById('carEngineConfigSection'), Boolean(ef.engineConfig));
                setSectionVisible(document.getElementById('carEngineConfigDivider'), Boolean(ef.engineConfig));
                if (ef.engineConfig) {
                    applyChipGroup('engineConfig', spec.engineConfigs === 'none' ? new Set() : spec.engineConfigs);
                }
                setSectionVisible(document.getElementById('drivetrainFieldGroup'), Boolean(ef.drivetrain));
            }
        }

        // 4. Color accordion & paintwork finish
        const accColor = document.getElementById('acc-color');
        setSectionVisible(accColor, Boolean(spec.color?.visible), { display: 'block' });
        if (spec.color?.visible) {
            setSectionVisible(document.getElementById('paintworkGroup'), Boolean(spec.color.paintwork));
            setSectionVisible(document.getElementById('paintworkDivider'), Boolean(spec.color.paintwork));
        }

        // 5. Exterior accordion (doors, tow bar, towing capacity)
        const accExterior = document.getElementById('acc-exterior');
        setSectionVisible(accExterior, Boolean(spec.exterior?.visible), { display: 'block' });
        if (spec.exterior?.visible) {
            setSectionVisible(document.getElementById('doorsField'), Boolean(spec.exterior.doors));
            setSectionVisible(document.getElementById('towBarField'), Boolean(spec.exterior.towBar));
            setSectionVisible(document.getElementById('towingKgField'), Boolean(spec.exterior.towingKg));
        }

        // 6. Interior accordion (seats with dynamic min/max, upholstery, AC, parking, airbags, cruise)
        const accInterior = document.getElementById('acc-interior');
        setSectionVisible(accInterior, Boolean(spec.interior?.visible), { display: 'block' });
        if (spec.interior?.visible) {
            const hasSeats = Boolean(spec.interior.seats);
            const hasUph = Boolean(spec.interior.upholstery);
            const hasAc = Boolean(spec.interior.ac);
            const hasPark = Boolean(spec.interior.parking);
            const hasAirbags = Boolean(spec.interior.airbags);
            const hasCruise = Boolean(spec.interior.cruise);

            setSectionVisible(document.getElementById('seatsField'), hasSeats);
            setSectionVisible(document.getElementById('upholsteryField'), hasUph);
            setSectionVisible(document.getElementById('interiorTopRow'), hasSeats || hasUph, { display: 'grid', skipDisable: true });
            setSectionVisible(document.getElementById('interiorMidDivider'), (hasSeats || hasUph) && (hasAc || hasPark || hasAirbags || hasCruise));
            setSectionVisible(document.getElementById('acField'), hasAc);
            setSectionVisible(document.getElementById('parkingField'), hasPark);
            setSectionVisible(document.getElementById('airbagsField'), hasAirbags);
            setSectionVisible(document.getElementById('cruiseField'), hasCruise);
            setSectionVisible(document.getElementById('interiorBottomRow'), hasPark || hasAirbags || hasCruise, { display: 'grid', skipDisable: true });

            if (hasSeats && typeof spec.interior.seats === 'object') {
                const { min, max } = spec.interior.seats;
                if (currentSeatsRange.min !== min || currentSeatsRange.max !== max) {
                    currentSeatsRange = { min, max };
                    const sf = document.getElementById('seatsFromInput');
                    const st = document.getElementById('seatsToInput');
                    const ticks = document.getElementById('seatsTicks');
                    if (sf) { sf.min = String(min); sf.max = String(max); sf.placeholder = String(min); }
                    if (st) { st.min = String(min); st.max = String(max); st.placeholder = String(max); }
                    if (ticks) {
                        const mid1 = Math.round(min + (max - min) / 3);
                        const mid2 = Math.round(min + ((max - min) * 2) / 3);
                        ticks.innerHTML = `<span>${min}</span><span>${mid1}</span><span>${mid2}</span><span>${max}</span>`;
                    }
                    document.getElementById('seatsSlider')?.dispatchEvent(new Event('sl:sync'));
                }
            }
        }

        // 7. Equipment accordion (car-only vs moto-only block + exact category equipment groups)
        const accEq = document.getElementById('acc-equipment');
        if (accEq) {
            const carEqBlock = accEq.querySelector('.car-only-field');
            const motoEqBlock = document.getElementById('moto-equipment');
            setSectionVisible(carEqBlock, !isMoto, { display: 'block' });
            setSectionVisible(motoEqBlock, isMoto, { display: 'block' });
            populateEquipmentChips(spec, activeTab, () => updateLiveCount());
        }

        // 8. Warranty & history accordion (hide NonSmoker on moto/trailers/machinery, etc.)
        const accWarranty = document.getElementById('acc-warranty');
        const historyGroup = document.getElementById('historyChipsGroup');
        const w = spec.warranty || {};
        setSectionVisible(accWarranty, w.visible !== false, { display: 'block', skipDisable: true });
        if (w.visible !== false) {
            [accWarranty, historyGroup].filter(Boolean).forEach(scope => {
                scope.querySelectorAll('[data-warranty-field]').forEach(el => {
                    const fieldKey = el.dataset.warrantyField;
                    const ok = Boolean(w[fieldKey]);
                    setSectionVisible(el, ok);
                    if (!ok) {
                        el.querySelectorAll('input[type="checkbox"]').forEach(chk => {
                            if (chk.checked) {
                                chk.checked = false;
                                chk.closest('.chip')?.classList.remove('on', 'active');
                                chk.closest('.sw')?.classList.remove('on');
                                chk.closest('.sw')?.setAttribute('aria-checked', 'false');
                            }
                        });
                        el.querySelectorAll('select').forEach(sel => {
                            if (sel.value) {
                                sel.value = '';
                                sel._syncCustomSelect?.();
                            }
                        });
                    }
                });
            });
            const anyHistoryChip = Boolean(w.firstOwner || w.slovenianOrigin || w.garaged);
            setSectionVisible(historyGroup, anyHistoryChip, { skipDisable: true });
            const anySwitch = Boolean(w.serviceBook || w.warranty || w.nonSmoker);
            setSectionVisible(document.getElementById('warrantySwitchesRow'), anySwitch, { display: 'grid', skipDisable: true });
        }

        if (spec.fuels === null) applyChipGroup('fuel', null);
        else if (spec.fuels instanceof Set) applyChipGroup('fuel', spec.fuels);

        syncHybridSubGroups();
        return spec;
    }

    // ── Dynamic Field Visibility ──
    function toggleVehicleSpecificFields(tab) {
        activeTab = tab || activeTab;
        applyCategoryFilterSpec();
    }

    // Collapse/expand the hybrid sub-option groups to match the live selection.
    function syncHybridSubGroups() {
        const hibridCheck = document.getElementById('fuelHibridCheck');
        const typeGroup   = document.getElementById('hybridTypeGroup');
        const engineGroup = document.getElementById('hybridEngineGroup');
        const isHibrid = Boolean(hibridCheck && hibridCheck.checked && !hibridCheck.disabled);
        if (typeGroup) typeGroup.style.display = isHibrid ? 'flex' : 'none';
        if (engineGroup) engineGroup.style.display = isHibrid ? 'block' : 'none';
    }
    toggleVehicleSpecificFields(activeTab);
    showGridForTab(activeTab);

    // ── Cascading relevance ───────────────────────────────────────────────────
    // Narrows downstream filter options to what the upstream selection supports:
    //   • moto: brand/model → Takt, Valji, layout, Prenos moči (from JSON data)
    //   • gospodarska: vrsta → Vrsta goriva (from curated COMMERCIAL_FUEL_MAP)
    // Called on every selection change that can affect the available options.

    // Rebuild a <select>'s options to the allowed subset, preserving the current
    // value when it is still valid. The customSelect MutationObserver re-syncs the
    // visible dropdown automatically. Returns true if the selected value changed.
    function rebuildSelectOptions(selectEl, placeholder, optionDefs, allowedSet) {
        if (!selectEl) return false;
        const prev = selectEl.value;
        const shown = optionDefs.filter(o => !allowedSet || allowedSet.has(o.v));
        selectEl.innerHTML = `<option value="">${placeholder}</option>` +
            shown.map(o => `<option value="${o.v}">${o.l}</option>`).join('');
        const stillValid = prev && shown.some(o => o.v === prev);
        selectEl.value = stillValid ? prev : '';
        return prev !== selectEl.value;
    }

    // Show/hide the .adv-chip labels of a checkbox group based on allowed values.
    // Unchecks any chip that becomes hidden. allowedSet null = show all.
    function applyChipGroup(name, allowedSet) {
        let visibleCount = 0;
        document.querySelectorAll(`input[name="${name}"]`).forEach(inp => {
            const label = inp.closest('.adv-chip, .chip');
            if (!label) return;
            const ok = !allowedSet || allowedSet.has(inp.value);
            label.style.display = ok ? '' : 'none';
            if (ok) visibleCount++;
            else if (inp.checked) inp.checked = false;
        });
        return visibleCount;
    }

    // Rebuild the cylinder-layout <select> for the chosen cylinder count, narrowed
    // to the engine codes still possible given the other engine choices.
    function rebuildLayoutOptions(facets) {
        const cylSel = document.getElementById('moto-cylinders');
        const layoutSel = document.getElementById('moto-cylinder-layout');
        const layoutGroup = document.getElementById('cylinder-layout-group');
        if (!cylSel || !layoutSel || !layoutGroup) return;

        const base = MOTO_LAYOUTS[cylSel.value];
        if (!base) {
            layoutGroup.style.display = 'none';
            layoutSel.innerHTML = '';
            return;
        }
        const codes = facets && facets.engineCodes;
        let shown = (codes && codes.size)
            ? base.filter(o => [...codes].some(c => codeMatchesLayout(c, o.v)))
            : base;
        if (shown.length === 0) shown = base; // never strand the user with nothing

        const prev = layoutSel.value;
        layoutGroup.style.display = 'block';
        layoutSel.innerHTML = '<option value="">Vse konfiguracije</option>' +
            shown.map(o => `<option value="${o.v}">${o.l}</option>`).join('');
        layoutSel.value = (prev && shown.some(o => o.v === prev)) ? prev : '';
    }

    function applyRelevance() {
        const spec = resolveFilterSpec(activeTab, currentVrsta(), getActiveBodyTypes());
        const selections = [...vehicles];
        if (makeSelect.value) selections.push({ make: makeSelect.value, model: modelSelect.value, variant: variantSelect.value });
        const catalog = window._brandModelData;
        const variantsFor = (lookup, selection) => {
            const variants = lookup(catalog, [selection]);
            if (!selection.variant) return variants;
            return variants.filter(variant => variant.trim === selection.variant);
        };
        let availableFuels = null;
        if (activeTab === 'avto' && selections.length) {
            const groups = selections.map(selection => variantsFor(getAvtoVariants, selection));
            if (groups.every(group => group.length && group.every(variant => variant.fuel_type))) {
                availableFuels = new Set(groups.flat().map(variant => normalizeSearchFuel(variant.fuel_type)));
            }
        }
        const checkedFuels = Array.from(searchForm.querySelectorAll('input[name="fuel"]:checked'), input => normalizeSearchFuel(input.value));
        const hybridAvailable = availableFuels && [...availableFuels].some(fuel => ['Hibrid', 'Priključni hibrid', 'Blagi hibrid'].includes(fuel));
        const knownOnly = (fuel) => availableFuels?.size === 1 && availableFuels.has(fuel);
        const pluginSelected = searchForm.querySelector('input[name="hybridType"][value="Plug-in hibrid"]')?.checked && checkedFuels.includes('Hibrid');
        const carElectric = activeTab !== 'moto' && (checkedFuels.includes('Elektrika') || knownOnly('Elektrika'));
        const carPlugin = activeTab !== 'moto' && (pluginSelected || knownOnly('Priključni hibrid'));
        const motoTypes = (document.getElementById('bodyTypeHidden')?.value || '').split(',').filter(Boolean);
        const motoGroups = activeTab === 'moto' ? selections.map(selection => variantsFor(getMotoVariants, selection)) : [];
        const motoVariants = motoGroups.length && motoGroups.every(group => group.length) ? motoGroups.flat() : [];
        const isElectricMotoVariant = variant => variant.stroke === 'Električni' || normalizeSearchFuel(variant.fuel_type) === 'Elektrika';
        const motoElectric = activeTab === 'moto' && ((motoTypes.length && motoTypes.every(type => MOTO_ELECTRIC_TYPES.has(type)))
            || (motoVariants.length && motoVariants.every(isElectricMotoVariant)));
        const electricOnly = motoElectric || (carElectric && (knownOnly('Elektrika')
            || (checkedFuels.length === 1 && checkedFuels[0] === 'Elektrika')));
        searchForm.querySelectorAll('[data-combustion-filter]').forEach(group => { group.hidden = Boolean(electricOnly); });
        for (const id of ['dispFromInput', 'dispToInput']) {
            const input = document.getElementById(id);
            if (input) {
                const hiddenBySpec = !spec.showEngine || !spec.engineFields?.displacement;
                input.disabled = Boolean(electricOnly || hiddenBySpec);
            }
        }
        const displacementScope = document.getElementById('displacementScope');
        if (displacementScope) displacementScope.hidden = electricOnly || !(carElectric || carPlugin || motoTypes.some(type => MOTO_ELECTRIC_TYPES.has(type)) || motoVariants.some(isElectricMotoVariant));
        const electricMotoSearch = motoElectric || motoTypes.some(type => MOTO_ELECTRIC_TYPES.has(type)) || motoVariants.some(isElectricMotoVariant);
        const evMode = spec.engineFields?.evMode || 'car';
        const evSection = document.getElementById('electricSubSection');
        if (evSection) {
            const isLightEv = evMode === 'light_ev';
            const showEv = spec.showEngine && evMode !== 'none' && (isLightEv || carElectric || carPlugin || electricMotoSearch);
            evSection.hidden = !showEv;
            const evRange = document.getElementById('evRangeGroup');
            const phevRange = document.getElementById('phevRangeGroup');
            const evBattKwh = document.getElementById('evBatteryKwhGroup');
            const evCharge = document.getElementById('evChargeTimeGroup');
            const evSoh = document.getElementById('evBatteryHealthGroup');
            if (evRange) {
                evRange.hidden = !(isLightEv || carElectric || electricMotoSearch);
                const label = evRange.querySelector('label');
                if (label) {
                    label.textContent = isLightEv
                        ? 'Doseg z enim polnjenjem od'
                        : (activeTab === 'moto' ? 'Električni motor · doseg od' : 'Električni avto · doseg (WLTP)');
                }
            }
            if (phevRange) phevRange.hidden = !carPlugin || isLightEv;
            if (evBattKwh) evBattKwh.hidden = isLightEv;
            if (evCharge) evCharge.hidden = isLightEv;
            if (evSoh) evSoh.hidden = isLightEv;
            evSection.querySelectorAll('[data-car-ev-plug]').forEach(el => {
                el.style.display = isLightEv ? 'none' : '';
                const chk = el.querySelector('input');
                if (chk) { chk.disabled = isLightEv; if (isLightEv && chk.checked) { chk.checked = false; el.classList.remove('on', 'active'); } }
            });
            evSection.querySelectorAll('[data-light-ev-plug]').forEach(el => {
                el.style.display = isLightEv ? '' : 'none';
                const chk = el.querySelector('input');
                if (chk) { chk.disabled = !isLightEv; if (!isLightEv && chk.checked) { chk.checked = false; el.classList.remove('on', 'active'); } }
            });
            evSection.querySelectorAll('input[type="number"], input[type="hidden"]').forEach(input => {
                input.disabled = Boolean(input.closest('[hidden]'));
            });
        }

        const radius = document.getElementById('search-radius');
        if (radius) {
            const enabled = Boolean(document.getElementById('cityInput')?.value.trim());
            radius.disabled = !enabled;
            const group = radius.closest('.fg');
            if (group) group.hidden = !enabled;
        }
        const regionSel = document.getElementById('vendor-region');
        if (regionSel) {
            const countryVal = document.getElementById('vendor-country')?.value || '';
            syncRegionSelectForCountry(regionSel, countryVal);
        }

        // ── Moto engine cascade (faceted, data-driven) ──
        if (activeTab === 'moto') {
            const strokeSel = document.getElementById('strokeSelect');
            const cylSel = document.getElementById('moto-cylinders');
            const combustionVariants = motoVariants.filter(variant => !isElectricMotoVariant(variant));
            const constraints = {
                stroke: strokeSel?.value || '',
                drivetrains: Array.from(searchForm.querySelectorAll('input[name="motoDrivetrain"]:checked'), input => input.value),
            };
            motoFacets = combustionVariants.length ? computeMotoFacets(combustionVariants, constraints) : null;
            if (motoFacets && combustionVariants.some(v => !v.cylinders && v.engine_type !== 'Wankel' && !/^(?:V8|I1)(?:\b|\s)/.test(v.engine_code || ''))) {
                motoFacets.cylinders = new Set(MOTO_CYLINDER_OPTIONS.map(option => option.v));
            }
            rebuildSelectOptions(strokeSel, 'Vsi takti', MOTO_STROKE_OPTIONS, motoFacets?.strokes.size ? motoFacets.strokes : null);
            rebuildSelectOptions(cylSel, 'Valji', MOTO_CYLINDER_OPTIONS, motoFacets?.cylinders.size ? motoFacets.cylinders : null);
            rebuildLayoutOptions(motoFacets);
            const driveFacets = motoVariants.length ? computeMotoFacets(motoVariants, { stroke: constraints.stroke, cylinders: cylSel?.value || '' }) : null;
            applyChipGroup('motoDrivetrain', driveFacets?.drivetrains.size ? driveFacets.drivetrains : null);
            if (!motoElectric) syncMotoControls();
        }

        // ── Fuel narrowing per category / vrsta ──
        const fuelGroup = document.getElementById('fuelFieldGroup');
        if (activeTab === 'gospodarska') {
            const allowed = spec.fuels instanceof Set ? spec.fuels : null;
            const visible = applyChipGroup('fuel', allowed);
            if (fuelGroup) fuelGroup.style.display = (!spec.engineFields?.fuel || (allowed && visible === 0)) ? 'none' : '';
            syncHybridSubGroups();
        } else if (activeTab === 'prosti-cas') {
            applyChipGroup('fuel', spec.fuels instanceof Set ? spec.fuels : LEISURE_FUELS);
            if (fuelGroup) fuelGroup.style.display = spec.engineFields?.fuel ? '' : 'none';
            syncHybridSubGroups();
        } else if (activeTab === 'avto') {
            const allowed = availableFuels && new Set(
                Array.from(searchForm.querySelectorAll('input[name="fuel"]'))
                    .filter(input => availableFuels.has(normalizeSearchFuel(input.value))
                        || normalizeSearchFuel(input.value) === 'Hibrid' && hybridAvailable)
                    .map(input => input.value),
            );
            applyChipGroup('fuel', allowed?.size ? allowed : null);
            syncHybridSubGroups();
            if (fuelGroup) fuelGroup.style.display = '';
        }
    }

    // ── Vehicle Lines Data ──
    let _vehicleLinesData = null;
    function loadVehicleLines() {
        if (_vehicleLinesData) return Promise.resolve(_vehicleLinesData);
        return fetch('/json/vehicle_lines.json')
            .then(r => r.ok ? r.json() : {})
            .then(d => { _vehicleLinesData = d; return d; })
            .catch(() => { _vehicleLinesData = {}; return {}; });
    }

    function updateLinijaDropdown(make) {
        if (!linijaSelect || !linijaGroup) return;
        linijaSelect.innerHTML = '<option value="">Linija</option>';
        linijaSelect.value = '';
        const lines = (_vehicleLinesData || {})[make] || [];
        if (lines.length) {
            lines.forEach(l => {
                const o = document.createElement('option'); o.value = l; o.textContent = l;
                linijaSelect.appendChild(o);
            });
            linijaGroup.style.display = '';
        } else {
            linijaGroup.style.display = 'none';
        }
    }

    loadVehicleLines();

    // ── Approved custom equipment per brand ──
    let _customEquipCache = {};
    async function loadCustomEquipmentForBrand(brand) {
        if (!brand) { injectCustomEquipChips([]); return; }
        if (_customEquipCache[brand] !== undefined) { injectCustomEquipChips(_customEquipCache[brand]); return; }
        try {
            const proposals = await getApprovedProposalsForBrand(brand);
            const equipment = proposals.filter(p => p.type === 'equipment');
            _customEquipCache[brand] = equipment;
            injectCustomEquipChips(equipment);
        } catch { injectCustomEquipChips([]); }
    }

    function injectCustomEquipChips(proposals) {
        // Remove any previously injected custom chips
        document.querySelectorAll('.adv-chip--custom').forEach(el => el.remove());
        if (!proposals.length) return;
        // Group by category and append to matching adv-chip-group sections
        const byCat = {};
        proposals.forEach(p => { (byCat[p.category] = byCat[p.category] || []).push(p); });
        Object.entries(byCat).forEach(([cat, items]) => {
            // Find the section header whose text contains the category group id
            // Sections use data-eq-group attribute set during render, or we match by id
            const groupEl = document.querySelector(`.adv-chip-group[data-eq-group="${cat}"]`);
            if (!groupEl) return;
            items.forEach(item => {
                const escaped = item.value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
                const label = document.createElement('label');
                label.className = 'chip adv-chip--custom';
                label.title = 'Lastna oprema za to znamko';
                label.innerHTML = `<input type="checkbox" name="customEquipment" value="${escaped}" data-cat="${cat}"> ${escaped}`;
                groupEl.appendChild(label);
            });
        });
    }

    // ── Leisure (prosti-cas) type filtering ──
    // The prosti-cas taxonomy bundles all 5 vrsta-vozila types in one file; each
    // model carries a `type` matching the body-type-card data-value. Selecting a
    // card narrows the brand/model lists to that type (union if several selected).
    function getSelectedLeisureTypes() {
        const grid = document.getElementById('grid-leisure');
        if (!grid) return [];
        return Array.from(grid.querySelectorAll('.body-type-card.active'))
            .map(c => c.getAttribute('data-value'))
            .filter(Boolean);
    }

    function filterLeisureData(data, types) {
        if (!types || !types.length) return data;
        const out = {};
        for (const [brand, models] of Object.entries(data || {})) {
            const kept = {};
            for (const [model, info] of Object.entries(models || {})) {
                if (info && types.includes(info.type)) kept[model] = info;
            }
            if (Object.keys(kept).length) out[brand] = kept;
        }
        return out;
    }

    // Build the make dropdown from a (possibly filtered) brand→model map.
    function populateMakeSelect(data, category) {
        const prevMake = makeSelect.value;
        makeSelect.innerHTML = '<option value="">Znamka</option>';
        const sorted = Object.keys(data).sort();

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
                if (brand === prevMake) o.selected = true;
                makeSelect.appendChild(o);
            });
            const sep = document.createElement('option');
            sep.value = ''; sep.textContent = '──────────────';
            sep.disabled = true; sep.dataset.popularLabel = 'true';
            makeSelect.appendChild(sep);
        }

        sorted.forEach(brand => {
            const o1 = document.createElement("option"); o1.value = brand; o1.textContent = brand;
            if (brand === prevMake) o1.selected = true;
            makeSelect.appendChild(o1);
        });
        if (!data[prevMake]) {
            modelSelect.innerHTML = '<option value="">Model</option>'; modelSelect.disabled = true;
            variantSelect.innerHTML = '<option value="">Različica</option>'; variantSelect.disabled = true;
        }
        if (PLATFORM.id === 'avto' && searchMode === 'oglasi') void showBrandInventory(makeSelect, category);
        // The custom-select wrapper auto-syncs via its MutationObserver on <option> changes.
    }

    // Re-filter the already-loaded leisure brand data after a card toggle.
    function refreshLeisureBrandFilter() {
        if (activeTab !== 'prosti-cas') return;
        const raw = window._brandModelDataRaw || {};
        const view = filterLeisureData(raw, getSelectedLeisureTypes());
        window._brandModelData = view;
        populateMakeSelect(view, 'prosti-cas');
        makeSelect.dispatchEvent(new Event('change'));
        applyRelevance();
    }

    // ── Dynamic Brand Data Loading ──
    function fetchBrandData(category) {
        const jsonFile = brandsFileFor(category);

        return fetch(jsonFile)
            .then(r => r.ok ? r.json() : {})
            .then(data => {
                if (category !== activeTab || !searchForm.isConnected) return;
                window._brandModelDataRaw = data;
                if (category === 'prosti-cas') {
                    data = filterLeisureData(data, getSelectedLeisureTypes());
                }
                window._brandModelData = data;
                populateMakeSelect(data, category);

                const saved = new URLSearchParams(localStorage.getItem(`avto_advanced_${activeTab}_osnovni`) || '');
                const selection = restoringSearch && (openingSubmittedSearch || initialParams.has('make')) ? initialParams : saved;
                const selectedMake = selection.get('make');
                if (selectedMake) {
                    if (!data[selectedMake] && selection === initialParams) makeSelect.add(new Option(selectedMake, selectedMake));
                    makeSelect.value = selectedMake;
                    makeSelect._syncCustomSelect?.();
                    makeSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    const selectedModel = selection.get('model');
                    if (selectedModel) {
                        if (selection === initialParams && !Array.from(modelSelect.options).some(option => option.value === selectedModel)) {
                            modelSelect.add(new Option(selectedModel, selectedModel));
                            modelSelect.disabled = false;
                        }
                        modelSelect.value = selectedModel;
                        modelSelect._syncCustomSelect?.();
                        modelSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    const selectedVariant = selection.get('variant');
                    if (selectedVariant) {
                        if (!Array.from(variantSelect.options).some(option => option.value === selectedVariant)) {
                            variantSelect.add(new Option(selectedVariant, selectedVariant));
                            variantSelect.disabled = false;
                        }
                        variantSelect.value = selectedVariant;
                        variantSelect._syncCustomSelect?.();
                    }
                }

                return data;
            });
    }

    function clearFormInputsForTab() {
        searchForm.querySelectorAll('input:not(.remember-check), select').forEach(el => {
            if (['cat', 'sub', 'searchType', 'najem', 'vtype'].includes(el.name)) return;
            if (el.type === 'checkbox' || el.type === 'radio') {
                el.checked = false;
                el.closest('.chip')?.classList.remove('on', 'active');
            } else {
                el.value = '';
            }
        });
        const dmgDefault = searchForm.querySelector('input[name="damaged"][value=""]');
        if (dmgDefault) {
            dmgDefault.checked = true;
            dmgDefault.closest('.seg')?.querySelectorAll('button').forEach(b => b.classList.remove('on'));
            dmgDefault.closest('.seg-btn')?.querySelector('button')?.classList.add('on');
        }
        const chargeSeg = document.getElementById('chargeTimeSeg');
        if (chargeSeg) {
            chargeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.val || '') === ''));
            const ctInp = document.getElementById('chargeTimeToInput');
            if (ctInp) ctInp.value = '';
            const ctSum = document.getElementById('chargeTimeSummary');
            if (ctSum) ctSum.textContent = 'Vse';
        }
        searchForm.querySelectorAll('.remember-check').forEach(chk => {
            chk.checked = false;
            chk.closest('.remember-toggle')?.classList.remove('on');
            chk.closest('.sw')?.classList.remove('on');
            chk.closest('.sw')?.setAttribute('aria-checked', 'false');
        });
        searchForm.querySelectorAll('.sw2').forEach(s => s.classList.remove('on'));
        allBodyTypeCards.forEach(c => {
            c.classList.remove('active');
            c.classList.remove('on');
        });
        sliderResetters.forEach(fn => fn());
        if (bodyTypeHidden) bodyTypeHidden.value = '';
        if (motoGroupSelector) motoGroupSelector.reset();
        if (commercialSelector) commercialSelector.reset();
        vehicles = [];
        excludedVehicles = [];
        renderVehicleCards();
        renderExcludedCards();
    }

    // ── Tabs ──
    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            tabBtns.forEach(b => {
                b.classList.remove('active');
                b.classList.remove('on');
            });
            btn.classList.add('active');
            btn.classList.add('on');
            
            activeTab = btn.dataset.tab;
            try {
                const url = new URL(window.location.href);
                url.search = new URLSearchParams({ cat: activeTab }).toString();
                window.history.replaceState(window.history.state, '', url.toString());
            } catch {}

            clearFormInputsForTab();
            showGridForTab(activeTab);
            toggleVehicleSpecificFields(activeTab);
            fetchBrandData(activeTab).then(applyRelevance);

            catContext.cat = activeTab;
            catContext.sub = '';
            injectRentalToggle(catContext);

            // Ensure non-persistent accordions (e.g. Motor in pogon) stay closed on tab switch
            document.querySelectorAll('.adv-accordion').forEach(a => {
                if (!a.classList.contains('persistent-open')) {
                    const trig = a.querySelector('.adv-acc-trigger');
                    const b = a.querySelector('.adv-acc-body');
                    if (trig) trig.setAttribute('aria-expanded', 'false');
                    a.setAttribute('aria-expanded', 'false');
                    a.classList.remove('open');
                    a.classList.add('closed');
                    if (b) b.style.display = 'none';
                    const chv = a.querySelector('.adv-acc-chevron use');
                    if (chv) chv.setAttribute('href', '#i-down');
                }
            });

            syncAllRemember();
            updateLiveCount();
        });
    });

    // ── Exhaust Brand Tag Input ──
    const exhaustCheck      = document.getElementById('sport-exhaust-check');
    const exhaustTagsRow    = document.getElementById('exhaust-tags-row');
    const exhaustTagsList   = document.getElementById('exhaust-tags-list');
    const exhaustBrandSelect = document.getElementById('exhaust-brand-select');

    if (exhaustCheck && exhaustTagsRow && exhaustBrandSelect) {
        function addExhaustTag(brand) {
            if (!brand) return;
            if ([...exhaustTagsList.querySelectorAll('.exhaust-tag')].some(t => t.dataset.value === brand)) return;
            const tag = document.createElement('span');
            tag.className = 'adv-chip exhaust-tag';
            tag.dataset.value = brand;
            tag.style.cssText = 'display:inline-flex;align-items:center;gap:0.25rem;';
            const hidden = document.createElement('input');
            hidden.type = 'hidden'; hidden.name = 'exhaustBrand'; hidden.value = brand;
            const removeBtn = document.createElement('button');
            removeBtn.type = 'button'; removeBtn.className = 'exhaust-tag-remove'; removeBtn.textContent = '×';
            removeBtn.addEventListener('click', () => { tag.remove(); updateLiveCount(); });
            tag.append(document.createTextNode(brand), removeBtn, hidden);
            exhaustTagsList.appendChild(tag);
            updateLiveCount();
        }

        fetch('/json/exhaust_brands.json')
            .then(r => r.json())
            .then(brands => {
                brands.forEach(b => {
                    const o = document.createElement('option');
                    o.value = b; o.textContent = b;
                    exhaustBrandSelect.appendChild(o);
                });
                createCustomSelect(exhaustBrandSelect);
                // Size the container to fit-content instead of full-width
                const csc = exhaustBrandSelect.previousElementSibling;
                if (csc && csc.classList.contains('custom-select-container')) {
                    csc.style.cssText = 'width:auto; min-width:160px; position:relative;';
                }
                exhaustBrandSelect.addEventListener('change', () => {
                    const val = exhaustBrandSelect.value;
                    if (!val) return;
                    addExhaustTag(val);
                    // Reset select back to placeholder
                    exhaustBrandSelect.selectedIndex = 0;
                    const valueSpan = csc?.querySelector('.custom-select-value');
                    if (valueSpan) valueSpan.textContent = 'Znamka izpuha';
                });
            })
            .catch(() => {});

        exhaustCheck.addEventListener('change', () => {
            exhaustTagsRow.style.display = exhaustCheck.checked ? 'inline-flex' : 'none';
            if (!exhaustCheck.checked) exhaustTagsList.innerHTML = '';
            updateLiveCount();
        });
    }

    const cylindersSelect = document.getElementById('moto-cylinders');
    const layoutGroup = document.getElementById('cylinder-layout-group');
    const layoutSelect = document.getElementById('moto-cylinder-layout');
    if (cylindersSelect) {
        // Cylinders / layout / drivetrain all cross-filter each other, so re-run the
        // faceted relevance pass on any engine change (it rebuilds the layout list).
        cylindersSelect.addEventListener('change', () => { applyRelevance(); updateLiveCount(); });
        if (layoutSelect) layoutSelect.addEventListener('change', () => { applyRelevance(); updateLiveCount(); });
        const strokeSelect = document.querySelector('select[name="stroke"]');
        if (strokeSelect) strokeSelect.addEventListener('change', () => { applyRelevance(); updateLiveCount(); });
        document.querySelectorAll('input[name="motoDrivetrain"]').forEach(chk =>
            chk.addEventListener('change', () => { applyRelevance(); updateLiveCount(); }));

        // ── Dodaj / Odstrani buttons for cylinder filters ──
        // cylFilters: [{ cylinders, layout, label, key, exclude: bool }]
        let cylFilters = [];
        const cylChipsEl   = document.getElementById('cylFilterChips');
        const cylAddBtn    = document.getElementById('cylAddBtn');
        const cylRemoveBtn = document.getElementById('cylRemoveBtn');

        function buildCylEntry(exclude) {
            const cyl = cylindersSelect.value;
            if (!cyl) return null;
            const layout = layoutSelect ? layoutSelect.value : '';
            const cylLabel = cylindersSelect.options[cylindersSelect.selectedIndex]?.text || cyl;
            const layoutLabel = layout ? (layoutSelect.options[layoutSelect.selectedIndex]?.text || layout) : '';
            const label = layoutLabel ? `${cylLabel} · ${layoutLabel}` : cylLabel;
            const key = (exclude ? 'x|' : 'i|') + cyl + '|' + layout;
            if (cylFilters.some(f => f.key === key)) return null;
            return { cylinders: cyl, layout, label, key, exclude };
        }

        function resetCylDropdowns() {
            cylindersSelect.value = '';
            cylindersSelect._syncCustomSelect?.();
            if (layoutGroup) layoutGroup.style.display = 'none';
            if (layoutSelect) {
                layoutSelect.innerHTML = '';
                layoutSelect._syncCustomSelect?.();
            }
        }

        function renderCylChips() {
            if (!cylChipsEl) return;
            cylChipsEl.innerHTML = '';
            cylFilters.forEach((f, i) => {
                const chip = document.createElement('span');
                chip.className = f.exclude ? 'cyl-filter-chip cyl-filter-chip-exclude' : 'cyl-filter-chip';
                const btn = document.createElement('button');
                btn.type = 'button'; btn.textContent = '×';
                btn.addEventListener('click', () => { cylFilters.splice(i, 1); renderCylChips(); updateLiveCount(); });
                chip.append(document.createTextNode(f.exclude ? '≠ ' + f.label : f.label), btn);
                cylChipsEl.appendChild(chip);
            });
        }

        if (cylAddBtn) {
            cylAddBtn.addEventListener('click', () => {
                const entry = buildCylEntry(false);
                if (!entry) return;
                cylFilters.push(entry);
                resetCylDropdowns();
                renderCylChips();
                updateLiveCount();
            });
        }

        if (cylRemoveBtn) {
            cylRemoveBtn.addEventListener('click', () => {
                const entry = buildCylEntry(true);
                if (!entry) return;
                cylFilters.push(entry);
                resetCylDropdowns();
                renderCylChips();
                updateLiveCount();
            });
        }

        // Expose cylFilters so matchesFilters can read them
        window._cylFilters = cylFilters;
    }

    // ── Bind Motorcycle Interactive Controls (VecFiltrovMoto 1:1) ──
    bindMotoInteractiveControls();

    function bindMotoInteractiveControls() {
        // 1. Moč motorja unit toggle & slider
        const powerUnitToggle = document.getElementById('advPowerUnitToggle');
        const powerFrom = document.getElementById('powerFromInput');
        const powerTo = document.getElementById('powerToInput');
        const powerNote = document.getElementById('powerNote');
        const powerUnitSuffixFrom = document.getElementById('powerUnitSuffixFrom');
        const powerUnitSuffixTo = document.getElementById('powerUnitSuffixTo');

        const updatePowerUI = () => {
            const pFrom = parseFloat(powerFrom?.value) || 0;
            const pTo = parseFloat(powerTo?.value);
            const isKM = activePowerUnit === 'km';
            const unitStr = isKM ? 'KM' : 'kW';
            if (powerUnitSuffixFrom) powerUnitSuffixFrom.textContent = unitStr;
            if (powerUnitSuffixTo) powerUnitSuffixTo.textContent = unitStr;

            if (powerNote) {
                if (pFrom > 0 && !isNaN(pTo)) {
                    powerNote.textContent = isKM
                        ? `${pFrom} – ${pTo} KM (${Math.round(pFrom / 1.36)} – ${Math.round(pTo / 1.36)} kW)`
                        : `${pFrom} – ${pTo} kW (${Math.round(pFrom * 1.36)} – ${Math.round(pTo * 1.36)} KM)`;
                } else if (pFrom > 0) {
                    powerNote.textContent = isKM
                        ? `od ${pFrom} KM (${Math.round(pFrom / 1.36)} kW)`
                        : `od ${pFrom} kW (${Math.round(pFrom * 1.36)} KM)`;
                } else if (!isNaN(pTo)) {
                    powerNote.textContent = isKM
                        ? `do ${pTo} KM (${Math.round(pTo / 1.36)} kW)`
                        : `do ${pTo} kW (${Math.round(pTo * 1.36)} KM)`;
                } else {
                    powerNote.textContent = 'Vse moči';
                }
            }
        };

        if (powerUnitToggle) {
            powerUnitToggle.querySelectorAll('.unit-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    powerUnitToggle.querySelectorAll('.unit-btn').forEach(b => b.classList.remove('on', 'active'));
                    btn.classList.add('on', 'active');
                    activePowerUnit = btn.dataset.unit || 'kw';
                    updatePowerUI();
                    document.getElementById('powerSlider')?.dispatchEvent(new Event('sl:sync'));
                    updateLiveCount();
                });
            });
        }
        if (powerFrom) powerFrom.addEventListener('input', () => { updatePowerUI(); updateLiveCount(); });
        if (powerTo) powerTo.addEventListener('input', () => { updatePowerUI(); updateLiveCount(); });
        updatePowerUI();

        // 2. Prostornina motorja slider & inputs
        const dispFrom = document.getElementById('dispFromInput');
        const dispTo = document.getElementById('dispToInput');
        const dispNote = document.getElementById('dispNote');

        const updateDispUI = () => {
            const dFrom = parseFloat(dispFrom?.value) || 0;
            const dTo = parseFloat(dispTo?.value);
            if (dispNote) {
                if (dFrom > 0 && !isNaN(dTo)) {
                    dispNote.textContent = `${dFrom.toLocaleString('sl-SI', { useGrouping: 'always' })} – ${dTo.toLocaleString('sl-SI', { useGrouping: 'always' })} ccm`;
                } else if (dFrom > 0) {
                    dispNote.textContent = `od ${dFrom.toLocaleString('sl-SI', { useGrouping: 'always' })} ccm`;
                } else if (!isNaN(dTo)) {
                    dispNote.textContent = `do ${dTo.toLocaleString('sl-SI', { useGrouping: 'always' })} ccm`;
                } else {
                    dispNote.textContent = 'Vse prostornine';
                }
            }
        };
        if (dispFrom) dispFrom.addEventListener('input', () => { updateDispUI(); updateLiveCount(); });
        if (dispTo) dispTo.addEventListener('input', () => { updateDispUI(); updateLiveCount(); });
        updateDispUI();

        // 3. Menjalnik segmented toggle
        const transSeg = document.getElementById('advTransmissionSeg');
        const transSelect = document.getElementById('transmissionSelect');
        if (transSeg) {
            transSeg.querySelectorAll('button').forEach(btn => {
                btn.addEventListener('click', () => {
                    transSeg.querySelectorAll('button').forEach(b => b.classList.remove('on', 'active'));
                    btn.classList.add('on', 'active');
                    if (transSelect) transSelect.value = btn.dataset.val || '';
                    updateLiveCount();
                });
            });
        }

        // 4. A2 izpit segmented toggle
        const a2Toggle = document.getElementById('advA2Toggle');
        const a2Input = document.getElementById('a2EligibleInput');
        if (a2Toggle) {
            a2Toggle.querySelectorAll('button').forEach(btn => {
                btn.addEventListener('click', () => {
                    a2Toggle.querySelectorAll('button').forEach(b => b.classList.remove('on', 'active'));
                    btn.classList.add('on', 'active');
                    if (a2Input) a2Input.value = btn.dataset.a2 === 'yes' ? 'yes' : '';
                    updateLiveCount();
                });
            });
        }

        // 5. Takt motorja segmented toggle
        const strokeSeg = document.getElementById('advStrokeSeg');
        const strokeSelect = document.getElementById('strokeSelect');
        if (strokeSeg) {
            strokeSeg.querySelectorAll('button').forEach(btn => {
                btn.addEventListener('click', () => {
                    strokeSeg.querySelectorAll('button').forEach(b => b.classList.remove('on', 'active'));
                    btn.classList.add('on', 'active');
                    if (strokeSelect) {
                        strokeSelect.value = btn.dataset.stroke || '';
                        strokeSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    applyRelevance();
                    updateLiveCount();
                });
            });
        }

        // 6. Število valjev chips & dynamic layout (multi-select)
        const cylChips = document.getElementById('motoCylChips');
        const cylSelect = document.getElementById('moto-cylinders');
        const cylSummary = document.getElementById('motoCylSummary');
        const layoutSub = document.getElementById('motoLayoutSub');
        const layoutChipsContainer = document.getElementById('motoLayoutChips');
        const layoutCylLabel = document.getElementById('motoLayoutCylLabel');
        const layoutBadge = document.getElementById('motoLayoutChosenBadge');

        const selectedLayouts = new Map(); // key: `${cyl}:${layoutVal}` -> { cyl, val, label }

        const formatCylLabel = (c) => {
            if (c === '1') return '1 valj';
            if (c === '2') return '2 valja';
            if (c === '3') return '3 valji';
            if (c === '4') return '4 valji';
            if (c === '6') return '6 valjev';
            if (c === '8') return '8 valjev';
            if (c === 'Wankel') return 'Wankel';
            return `${c} valjev`;
        };

        const syncLayoutBadgeAndFilters = (activeCyls) => {
            const chosen = Array.from(selectedLayouts.values());
            if (layoutBadge) {
                layoutBadge.textContent = chosen.length > 0 ? chosen.map(item => item.label).join(', ') : '';
            }

            const newFilters = [];
            activeCyls.forEach(c => {
                const layoutsForC = chosen.filter(item => item.cyl === c);
                if (layoutsForC.length > 0) {
                    layoutsForC.forEach(item => {
                        newFilters.push({
                            cylinders: c,
                            layout: item.val,
                            label: item.label,
                            key: 'i|' + c + '|' + item.val,
                            exclude: false
                        });
                    });
                } else {
                    newFilters.push({
                        cylinders: c,
                        layout: '',
                        label: formatCylLabel(c),
                        key: 'i|' + c + '|',
                        exclude: false
                    });
                }
            });
            window._cylFilters = newFilters;

            const layoutSelect = document.getElementById('moto-cylinder-layout');
            if (layoutSelect) {
                layoutSelect.value = chosen.length === 1 ? chosen[0].val : '';
            }
        };

        const renderLayoutChips = (activeCyls) => {
            if (!layoutChipsContainer || !layoutSub) return;

            // Remove layouts for cylinders that are no longer active
            for (const [key, item] of selectedLayouts.entries()) {
                if (!activeCyls.includes(item.cyl)) {
                    selectedLayouts.delete(key);
                }
            }

            const cylsWithLayouts = activeCyls.filter(c => MOTO_LAYOUTS[c] && MOTO_LAYOUTS[c].length > 0);
            if (cylsWithLayouts.length === 0) {
                layoutSub.style.display = 'none';
                syncLayoutBadgeAndFilters(activeCyls);
                return;
            }

            layoutSub.style.display = 'flex';
            layoutSub.style.flexDirection = 'column';
            layoutSub.style.gap = '8px';

            if (layoutCylLabel) {
                layoutCylLabel.textContent = cylsWithLayouts.map(formatCylLabel).join(', ');
            }

            const availableLayouts = c => (MOTO_LAYOUTS[c] || []).filter(layout =>
                !motoFacets?.engineCodes.size || Array.from(motoFacets.engineCodes).some(code => codeMatchesLayout(code, layout.v)));
            for (const [key, item] of selectedLayouts) {
                if (!availableLayouts(item.cyl).some(layout => layout.v === item.val)) selectedLayouts.delete(key);
            }
            if (cylsWithLayouts.length === 1) {
                const c = cylsWithLayouts[0];
                const layouts = availableLayouts(c);
                layoutChipsContainer.innerHTML = layouts.map(l => {
                    const key = `${c}:${l.v}`;
                    const isSelected = selectedLayouts.has(key);
                    return `<button type="button" class="chip sm ${isSelected ? 'on active' : ''}" data-cyl="${c}" data-layout="${l.v}" data-label="${l.l}"><span>${l.l}</span></button>`;
                }).join('');
            } else {
                layoutChipsContainer.innerHTML = cylsWithLayouts.map(c => {
                    const layouts = availableLayouts(c);
                    const chipsHtml = layouts.map(l => {
                        const key = `${c}:${l.v}`;
                        const isSelected = selectedLayouts.has(key);
                        return `<button type="button" class="chip sm ${isSelected ? 'on active' : ''}" data-cyl="${c}" data-layout="${l.v}" data-label="${l.l}"><span>${l.l}</span></button>`;
                    }).join('');
                    return `<div class="moto-layout-row" style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; width:100%;">
                        <span style="font-size:11px; font-weight:700; color:#64748b; text-transform:uppercase; margin-right:4px;">${formatCylLabel(c)}:</span>
                        ${chipsHtml}
                    </div>`;
                }).join('');
            }

            layoutChipsContainer.querySelectorAll('button').forEach(btn => {
                btn.addEventListener('click', () => {
                    const c = btn.dataset.cyl;
                    const lay = btn.dataset.layout;
                    const lbl = btn.dataset.label || btn.querySelector('span')?.textContent.trim() || lay;
                    const key = `${c}:${lay}`;
                    if (selectedLayouts.has(key)) {
                        selectedLayouts.delete(key);
                        btn.classList.remove('on', 'active');
                    } else {
                        selectedLayouts.set(key, { cyl: c, val: lay, label: lbl });
                        btn.classList.add('on', 'active');
                    }
                    syncLayoutBadgeAndFilters(activeCyls);
                    updateLiveCount();
                });
            });

            syncLayoutBadgeAndFilters(activeCyls);
        };

        syncMotoControls = () => {
            strokeSeg?.querySelectorAll('[data-stroke]').forEach(button => {
                const value = button.dataset.stroke;
                button.hidden = Boolean(value && motoFacets?.strokes.size && !motoFacets.strokes.has(value));
                button.classList.toggle('on', value === (strokeSelect?.value || ''));
                button.classList.toggle('active', value === (strokeSelect?.value || ''));
            });
            const active = [];
            cylChips?.querySelectorAll('[data-cyl]').forEach(button => {
                const value = button.dataset.cyl;
                button.hidden = Boolean(motoFacets?.cylinders.size && !motoFacets.cylinders.has(value));
                if (button.hidden) button.classList.remove('on', 'active');
                if (button.classList.contains('on')) active.push(value);
            });
            if (cylSelect) cylSelect.value = active.length === 1 ? active[0] : '';
            if (cylSummary) cylSummary.textContent = active.length ? active.map(formatCylLabel).join(', ') : 'Vsi';
            renderLayoutChips(active);
        };

        restoreMotoCylinders = entries => {
            if (activeTab !== 'moto') return;
            const active = new Set(entries.map(entry => String(entry.cylinders)));
            cylChips?.querySelectorAll('[data-cyl]').forEach(button => {
                button.classList.toggle('on', active.has(button.dataset.cyl));
                button.classList.toggle('active', active.has(button.dataset.cyl));
            });
            for (const entry of entries) {
                const cyl = String(entry.cylinders);
                const option = MOTO_LAYOUTS[cyl]?.find(layout => layout.v === entry.layout);
                if (option) selectedLayouts.set(`${cyl}:${option.v}`, { cyl, val: option.v, label: option.l });
            }
            syncMotoControls();
        };

        window._resetMotoCylFilters = () => {
            selectedLayouts.clear();
            if (cylSummary) cylSummary.textContent = 'Vsi';
            if (layoutSub) layoutSub.style.display = 'none';
            if (layoutBadge) layoutBadge.textContent = '';
            window._cylFilters = [];
            if (cylSelect) cylSelect.value = '';
            const layoutSelect = document.getElementById('moto-cylinder-layout');
            if (layoutSelect) layoutSelect.value = '';
        };

        if (cylChips) {
            cylChips.querySelectorAll('button').forEach(btn => {
                btn.addEventListener('click', () => {
                    btn.classList.toggle('on');
                    btn.classList.toggle('active');

                    const activeBtns = Array.from(cylChips.querySelectorAll('button.on'));
                    const activeCyls = activeBtns.map(b => b.dataset.cyl).filter(Boolean);

                    if (cylSelect) {
                        cylSelect.value = activeCyls.length === 1 ? activeCyls[0] : '';
                        cylSelect.dispatchEvent(new Event('change', { bubbles: true }));
                    }

                    if (cylSummary) {
                        if (activeCyls.length === 0) {
                            cylSummary.textContent = 'Vsi';
                        } else if (activeCyls.length === 1) {
                            cylSummary.textContent = formatCylLabel(activeCyls[0]);
                        } else {
                            cylSummary.textContent = activeCyls.join(', ') + ' valji';
                        }
                    }

                    renderLayoutChips(activeCyls);
                    applyRelevance();
                    updateLiveCount();
                });
            });
        }

        // 7. Prenos moči chips
        const dtGroup = document.getElementById('motoDrivetrainGroup');
        if (dtGroup) {
            dtGroup.querySelectorAll('label.chip').forEach(label => {
                const chk = label.querySelector('input[type="checkbox"]');
                const icon = label.querySelector('.chk-icon');
                if (!chk) return;
                const sync = () => {
                    label.classList.toggle('on', chk.checked);
                    label.classList.toggle('active', chk.checked);
                    if (icon) icon.style.display = chk.checked ? 'inline-block' : 'none';
                };
                sync();
                chk.addEventListener('change', () => {
                    sync();
                    applyRelevance();
                    updateLiveCount();
                });
            });
        }

        // 8. 6-osni IMU switch
        const imuSwitchBtn = document.getElementById('imu-switch-btn');
        const imuTrigger = document.getElementById('imu-trigger-checkbox');
        const imuSubRow = document.getElementById('imuSubRow');
        const imuSubs = document.querySelectorAll('.imu-sub');
        if (imuSwitchBtn && imuTrigger) {
            const syncIMU = (checked) => {
                imuSwitchBtn.classList.toggle('on', checked);
                imuSwitchBtn.setAttribute('aria-checked', String(checked));
                if (imuSubRow) imuSubRow.style.display = checked ? 'flex' : 'none';
                imuSubs.forEach(cb => {
                    cb.checked = checked;
                    cb.closest('.chip')?.classList.toggle('on', checked);
                    cb.closest('.chip')?.classList.toggle('active', checked);
                });
            };
            imuTrigger.addEventListener('change', () => {
                syncIMU(imuTrigger.checked);
                updateLiveCount();
            });
            imuSwitchBtn.addEventListener('click', (e) => {
                if (e.target !== imuTrigger) {
                    imuTrigger.checked = !imuTrigger.checked;
                    imuTrigger.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
            syncIMU(imuTrigger.checked);
        }

        // 9. Sport exhaust
        const exhaustLabel = document.getElementById('sport-exhaust-label');
        const exhaustCheck = document.getElementById('sport-exhaust-check');
        const exhaustRow = document.getElementById('exhaust-tags-row');
        if (exhaustLabel && exhaustCheck) {
            const syncEx = () => {
                exhaustLabel.classList.toggle('on', exhaustCheck.checked);
                exhaustLabel.classList.toggle('active', exhaustCheck.checked);
                if (exhaustRow) exhaustRow.style.display = exhaustCheck.checked ? 'flex' : 'none';
            };
            exhaustCheck.addEventListener('change', () => {
                syncEx();
                updateLiveCount();
            });
            syncEx();
        }

        // 10. Quick City chips
        const cityChips = document.getElementById('quickCityChips');
        const cityInput = document.getElementById('cityInput');
        if (cityChips && cityInput) {
            cityChips.querySelectorAll('button').forEach(btn => {
                btn.addEventListener('click', () => {
                    cityChips.querySelectorAll('button').forEach(b => b.classList.remove('on', 'active'));
                    btn.classList.add('on', 'active');
                    cityInput.value = btn.dataset.city || '';
                    cityInput.dispatchEvent(new Event('input', { bubbles: true }));
                    updateLiveCount();
                });
            });
        }

        // 11. Garancija stikala (.trow .sw)
        document.querySelectorAll('#acc-warranty .trow .sw').forEach(swBtn => {
            const chk = swBtn.querySelector('input[type="checkbox"]');
            if (!chk) return;
            const syncSW = () => {
                swBtn.classList.toggle('on', chk.checked);
                swBtn.setAttribute('aria-checked', String(chk.checked));
            };
            chk.addEventListener('change', () => {
                syncSW();
                updateLiveCount();
            });
            swBtn.addEventListener('click', (e) => {
                if (e.target !== chk) {
                    chk.checked = !chk.checked;
                    chk.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
            syncSW();
        });

        // 12. Polnjenje 0–80 % segmented buttons -> hidden chargeTimeTo input
        const chargeTimeSeg = document.getElementById('chargeTimeSeg');
        const chargeTimeInput = document.getElementById('chargeTimeToInput');
        const chargeTimeSummary = document.getElementById('chargeTimeSummary');
        if (chargeTimeSeg && chargeTimeInput) {
            chargeTimeSeg.querySelectorAll('button').forEach(btn => {
                btn.addEventListener('click', () => {
                    const val = btn.dataset.val || '';
                    chargeTimeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === btn));
                    chargeTimeInput.value = val;
                    if (chargeTimeSummary) chargeTimeSummary.textContent = val ? `do ${val} min` : 'Vse';
                    updateLiveCount();
                });
            });
        }
    }

    // ── 6-axis IMU Logic ──
    const imuTrigger = document.getElementById('imu-trigger-checkbox');
    const imuSubs = document.querySelectorAll('.imu-sub');
    if (imuTrigger) {
        imuTrigger.addEventListener('change', () => {
            const isChecked = imuTrigger.checked;
            imuSubs.forEach(cb => {
                cb.checked = isChecked;
            });
            updateLiveCount();
        });
    }

    makeSelect.addEventListener("change", () => {
        const data = window._brandModelData;
        const val = makeSelect.value;
        const osnovniChk = document.querySelector(`.remember-check[data-category="osnovni"]`);
        if (osnovniChk && osnovniChk.checked) {
            saveRememberSection('osnovni');
        }
        modelSelect.innerHTML = '<option value="">Model</option>';
        variantSelect.innerHTML = '<option value="">Različica</option>';
        modelSelect.disabled = true; variantSelect.disabled = true;
        if (val && data && data[val]) {
            const { popular, rest } = appendModelOptions(modelSelect, val, data[val], {
                popularLabel: t('ah_popular_models', 'Priljubljeni in najnovejši modeli'),
                restLabel: t('ah_other_models', 'Ostali modeli (A–Ž)'),
            });
            if (popular.length || rest.length) modelSelect.disabled = false;
        }
        loadVehicleLines().then(() => updateLinijaDropdown(val));
        loadCustomEquipmentForBrand(val);
        applyRelevance();
    });

    modelSelect.addEventListener("change", () => {
        const data = window._brandModelData;
        const mk = makeSelect.value, md = modelSelect.value;
        const osnovniChk = document.querySelector(`.remember-check[data-category="osnovni"]`);
        if (osnovniChk && osnovniChk.checked) {
            saveRememberSection('osnovni');
        }
        variantSelect.innerHTML = '<option value="">Različica</option>';
        variantSelect.disabled = true;
        variantSelect.closest('.form-group')?.classList.remove('adv-hidden');
        if (mk && md && data && data[mk]) {
            const variants = getModelVariants(data[mk][md]);
            const trimmed = variants.map(v => typeof v === 'string' ? v : (v && v.trim) ? v.trim : '').filter(Boolean);
            if (trimmed.length === 1) {
                // Only one variant — auto-select it and hide the dropdown
                variantSelect.innerHTML = `<option value="${trimmed[0]}">${trimmed[0]}</option>`;
                variantSelect.value = trimmed[0];
                variantSelect.closest('.form-group')?.classList.add('adv-hidden');
                variantSelect.dispatchEvent(new Event('change'));
            } else {
                trimmed.forEach(trim => {
                    const o = document.createElement("option"); o.value = trim; o.textContent = trim;
                    variantSelect.appendChild(o);
                });
                if (trimmed.length) variantSelect.disabled = false;
            }
        }
        // Auto-select the body-type card from the taxonomy (cars only)
        // Model picked → narrow engine options to that model (moto)
        applyRelevance();
    });
    
    variantSelect.addEventListener("change", () => {
        const make = makeSelect.value;
        const model = modelSelect.value;
        const variant = variantSelect.value;
        applyRelevance();
        if (make && model && variant && !restoringSearch) {
            const lines = (_vehicleLinesData || {})[make] || [];
            if (!lines.length && addVehicleBtn) {
                addVehicleBtn.click();
            }
        }
    });

    if (linijaSelect) {
        linijaSelect.addEventListener("change", () => {
            const make = makeSelect.value;
            const model = modelSelect.value;
            const variant = variantSelect.value;
            const linija = linijaSelect.value;
            if (make && linija && addVehicleBtn) {
                addVehicleBtn.click();
            }
        });
    }

    // ── Auto-select the matching VRSTA VOZILA card when a known model is chosen ──
    function resetSelectors() {
        makeSelect.value = '';
        modelSelect.innerHTML = '<option value="">Model</option>'; modelSelect.disabled = true;
        variantSelect.innerHTML = '<option value="">Različica</option>'; variantSelect.disabled = true;
        if (linijaSelect) linijaSelect.innerHTML = '<option value="">Linija</option>';
        if (linijaGroup) linijaGroup.style.display = 'none';
        makeSelect.dispatchEvent(new Event('change'));
        modelSelect.dispatchEvent(new Event('change'));
        variantSelect.dispatchEvent(new Event('change'));
    }

    if (addVehicleBtn) {
        addVehicleBtn.addEventListener('click', () => {
            const make = makeSelect.value;
            if (!make) return;
            if (vehicles.length >= MAX_VEHICLES) return;
            const model = modelSelect.value || '';
            const variant = variantSelect.value || '';
            const linija = (linijaSelect && linijaSelect.value) || '';
            vehicles.push({ make, model, variant, linija });
            resetSelectors();
            renderVehicleCards();
            applyRelevance();
            updateLiveCount();
        });
    }

    if (excludeVehicleBtn) {
        excludeVehicleBtn.addEventListener('click', () => {
            const make = makeSelect.value;
            if (!make) return;
            if (excludedVehicles.length >= MAX_VEHICLES) return;
            const model = modelSelect.value || '';
            const variant = variantSelect.value || '';
            const linija = (linijaSelect && linijaSelect.value) || '';
            excludedVehicles.push({ make, model, variant, linija });
            resetSelectors();
            renderExcludedCards();
            updateLiveCount();
        });
    }

    function makeCardHTML(v, i, zone) {
        const parts = [v.make];
        if (v.model) parts.push(v.model);
        if (v.variant) parts.push(v.variant);
        if (v.linija) parts.push(v.linija);
        const cls = zone === 'exclude' ? 'vehicle-entry-card vec-excluded' : 'vehicle-entry-card';
        const logoUrl = v.make ? getBrandLogo(String(v.make).trim()) : null;
        const logoHtml = logoUrl ? `<span class="vec-logo-wrap"><img class="vec-logo" src="${escHtml(logoUrl)}" alt="${escHtml(v.make)}" onerror="this.parentElement.style.display='none'"></span>` : '';
        return `<div class="${cls}" draggable="true" data-idx="${i}" data-zone="${zone}">
            <div class="vec-info">${logoHtml}${parts.map(p => `<span>${escHtml(p)}</span>`).join('<span class="vec-sep">›</span>')}</div>
            <button type="button" class="vec-remove" data-idx="${i}" data-zone="${zone}">&times;</button>
        </div>`;
    }

    // Touch-dragging variables
    let touchDragging = false;
    let touchStartTimeout = null;
    let touchDraggingCard = null;
    let touchStartData = null;
    let touchStartX = 0;
    let touchStartY = 0;
    let touchClone = null;
    let touchOffsetX = 0;
    let touchOffsetY = 0;

    function handleTouchStart(e, card) {
        if (e.target.closest('.vec-remove')) return;

        const touch = e.touches[0];
        touchStartX = touch.clientX;
        touchStartY = touch.clientY;
        touchDraggingCard = card;
        touchDragging = false;
        detachTouchDragListeners();
        attachTouchDragListeners();

        const cardRect = card.getBoundingClientRect();
        touchOffsetX = touch.clientX - cardRect.left;
        touchOffsetY = touch.clientY - cardRect.top;

        touchStartTimeout = setTimeout(() => {
            if (!card.isConnected || !touchDraggingCard) return;
            touchDragging = true;
            if (navigator.vibrate) navigator.vibrate(20);

            touchStartData = {
                idx: +card.dataset.idx,
                zone: card.dataset.zone
            };

            touchClone = card.cloneNode(true);
            touchClone.classList.add('vec-dragging-clone');
            Object.assign(touchClone.style, {
                position: 'fixed',
                left: `${cardRect.left}px`,
                top: `${cardRect.top}px`,
                width: `${cardRect.width}px`,
                height: `${cardRect.height}px`,
                opacity: '0.9',
                pointerEvents: 'none',
                zIndex: '9999',
                margin: '0',
                boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
                transform: 'scale(1.05)',
                transition: 'transform 0.1s ease',
                backgroundColor: 'rgba(15, 23, 42, 0.95)',
                borderRadius: '8px',
                border: '1px solid rgba(255, 255, 255, 0.15)'
            });
            document.body.appendChild(touchClone);
            card.classList.add('vec-dragging');
            setDragTargetZoneVisible(touchStartData.zone, true);
        }, 250);
    }

    function handleTouchMove(e) {
        if (!touchDraggingCard) return;
        const touch = e.touches[0];

        if (!touchDragging) {
            const dx = touch.clientX - touchStartX;
            const dy = touch.clientY - touchStartY;
            if (Math.sqrt(dx * dx + dy * dy) > 10) {
                clearTimeout(touchStartTimeout);
                touchDraggingCard = null;
                detachTouchDragListeners();
            }
            return;
        }

        e.preventDefault();

        const x = touch.clientX - touchOffsetX;
        const y = touch.clientY - touchOffsetY;
        if (touchClone) {
            touchClone.style.left = `${x}px`;
            touchClone.style.top = `${y}px`;
        }

        const rectInclude = vehicleCardsEl ? vehicleCardsEl.getBoundingClientRect() : null;
        const rectExclude = excludedVehicleCardsEl ? excludedVehicleCardsEl.getBoundingClientRect() : null;
        const cx = touch.clientX;
        const cy = touch.clientY;

        if (rectInclude && cx >= rectInclude.left && cx <= rectInclude.right && cy >= rectInclude.top && cy <= rectInclude.bottom) {
            vehicleCardsEl.classList.add('vec-drag-over');
            if (excludedVehicleCardsEl) excludedVehicleCardsEl.classList.remove('vec-drag-over');
        } else if (rectExclude && cx >= rectExclude.left && cx <= rectExclude.right && cy >= rectExclude.top && cy <= rectExclude.bottom) {
            excludedVehicleCardsEl.classList.add('vec-drag-over');
            if (vehicleCardsEl) vehicleCardsEl.classList.remove('vec-drag-over');
        } else {
            if (vehicleCardsEl) vehicleCardsEl.classList.remove('vec-drag-over');
            if (excludedVehicleCardsEl) excludedVehicleCardsEl.classList.remove('vec-drag-over');
        }
    }

    function handleTouchEnd(e) {
        clearTimeout(touchStartTimeout);

        if (!touchDraggingCard) return;

        if (touchDragging) {
            e.preventDefault();
            const touch = e.changedTouches[0];
            const cx = touch.clientX;
            const cy = touch.clientY;

            const rectInclude = vehicleCardsEl ? vehicleCardsEl.getBoundingClientRect() : null;
            const rectExclude = excludedVehicleCardsEl ? excludedVehicleCardsEl.getBoundingClientRect() : null;

            let targetZone = null;
            if (rectInclude && cx >= rectInclude.left && cx <= rectInclude.right && cy >= rectInclude.top && cy <= rectInclude.bottom) {
                targetZone = 'include';
            } else if (rectExclude && cx >= rectExclude.left && cx <= rectExclude.right && cy >= rectExclude.top && cy <= rectExclude.bottom) {
                targetZone = 'exclude';
            }

            if (touchClone) {
                touchClone.remove();
                touchClone = null;
            }
            touchDraggingCard.classList.remove('vec-dragging');

            if (vehicleCardsEl) vehicleCardsEl.classList.remove('vec-drag-over');
            if (excludedVehicleCardsEl) excludedVehicleCardsEl.classList.remove('vec-drag-over');
            setDragTargetZoneVisible(null, false);

            if (targetZone && targetZone !== touchStartData.zone) {
                const { idx, zone: fromZone } = touchStartData;
                const srcArr = fromZone === 'include' ? vehicles : excludedVehicles;
                const dstArr = targetZone === 'include' ? vehicles : excludedVehicles;
                if (dstArr.length < MAX_VEHICLES) {
                    const [item] = srcArr.splice(idx, 1);
                    dstArr.push(item);
                    renderVehicleCards();
                    renderExcludedCards();
                    updateLiveCount();
                }
            }
        }

        touchDraggingCard = null;
        touchDragging = false;
        touchStartData = null;
        setDragTargetZoneVisible(null, false);
        detachTouchDragListeners();
    }

    // Document-level touch listeners are attached only while a card press is in progress
    // (passive:false would otherwise block scrolling for the whole page) and removed afterwards.
    function attachTouchDragListeners() {
        document.addEventListener('touchmove', handleTouchMove, { passive: false });
        document.addEventListener('touchend', handleTouchEnd);
        document.addEventListener('touchcancel', handleTouchEnd);
    }
    function detachTouchDragListeners() {
        document.removeEventListener('touchmove', handleTouchMove);
        document.removeEventListener('touchend', handleTouchEnd);
        document.removeEventListener('touchcancel', handleTouchEnd);
    }

    function setDragTargetZoneVisible(fromZone, active) {
        if (active && fromZone === 'include' && vehicles.length > 0) {
            if (excludedVehiclesSection) {
                excludedVehiclesSection.classList.add('vec-drop-target-visible');
                excludedVehiclesSection.style.display = 'block';
            }
            if (excludedVehicleCardsEl) {
                excludedVehicleCardsEl.classList.add('vec-drop-target-visible');
            }
        } else if (active && fromZone === 'exclude' && excludedVehicles.length > 0) {
            if (vehicleCardsEl) {
                vehicleCardsEl.classList.add('vec-drop-target-visible');
            }
        } else {
            if (excludedVehiclesSection) excludedVehiclesSection.classList.remove('vec-drop-target-visible');
            if (excludedVehicleCardsEl) excludedVehicleCardsEl.classList.remove('vec-drop-target-visible');
            updateExcludedSectionVisibility();
        }
    }

    function bindCardDrag(el) {
        el.querySelectorAll('[draggable]').forEach(card => {
            card.addEventListener('dragstart', e => {
                e.dataTransfer.setData('text/plain', JSON.stringify({ idx: +card.dataset.idx, zone: card.dataset.zone }));
                e.dataTransfer.effectAllowed = 'move';
                setDragTargetZoneVisible(card.dataset.zone, true);
                setTimeout(() => card.classList.add('vec-dragging'), 0);
            });
            card.addEventListener('dragend', () => {
                card.classList.remove('vec-dragging');
                setDragTargetZoneVisible(null, false);
            });

            card.addEventListener('touchstart', (e) => handleTouchStart(e, card), { passive: true });
        });
    }

    function setupDropZone(el, zone) {
        el.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; el.classList.add('vec-drag-over'); });
        el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('vec-drag-over'); });
        el.addEventListener('drop', e => {
            e.preventDefault();
            el.classList.remove('vec-drag-over');
            let data;
            try { data = JSON.parse(e.dataTransfer.getData('text/plain')); } catch { return; }
            const { idx, zone: fromZone } = data;
            if (fromZone === zone) return;
            const srcArr = fromZone === 'include' ? vehicles : excludedVehicles;
            const dstArr = zone === 'include' ? vehicles : excludedVehicles;
            if (dstArr.length >= MAX_VEHICLES) return;
            const [item] = srcArr.splice(idx, 1);
            dstArr.push(item);
            renderVehicleCards();
            renderExcludedCards();
            setDragTargetZoneVisible(null, false);
            updateLiveCount();
        });
    }

    if (vehicleCardsEl) setupDropZone(vehicleCardsEl, 'include');
    if (excludedVehicleCardsEl) setupDropZone(excludedVehicleCardsEl, 'exclude');

    function renderVehicleCards() {
        if (!vehicleCardsEl) return;
        vehicleCardsEl.innerHTML = vehicles.map((v, i) => makeCardHTML(v, i, 'include')).join('');
        vehicleCardsEl.querySelectorAll('.vec-remove').forEach(btn => btn.addEventListener('click', () => {
            clearTimeout(touchStartTimeout);
            touchDraggingCard = null;
            touchDragging = false;
            vehicles.splice(+btn.dataset.idx, 1);
            setDragTargetZoneVisible(null, false);
            renderVehicleCards();
            updateLiveCount();
        }));
        bindCardDrag(vehicleCardsEl);
        const atLimit = vehicles.length >= MAX_VEHICLES;
        if (addVehicleBtn) addVehicleBtn.style.display = atLimit ? 'none' : 'flex';
        if (brandLimitNote) brandLimitNote.textContent = atLimit ? `Dodano: ${MAX_VEHICLES}/${MAX_VEHICLES}` : vehicles.length > 0 ? `Dodano: ${vehicles.length}/${MAX_VEHICLES}` : '';
        updateExcludedSectionVisibility();
    }

    function updateExcludedSectionVisibility() {
        const draggingToExclude = excludedVehiclesSection?.classList.contains('vec-drop-target-visible');
        if (excludedVehiclesSection) {
            excludedVehiclesSection.style.display = (excludedVehicles.length > 0 || draggingToExclude) ? 'block' : 'none';
        }
        if (vehicleCardsEl) {
            vehicleCardsEl.classList.toggle('vec-drop-target-visible', vehicles.length === 0 && excludedVehicles.length > 0);
        }
    }

    function renderExcludedCards() {
        if (!excludedVehicleCardsEl) return;
        excludedVehicleCardsEl.innerHTML = excludedVehicles.map((v, i) => makeCardHTML(v, i, 'exclude')).join('');
        excludedVehicleCardsEl.querySelectorAll('.vec-remove').forEach(btn => btn.addEventListener('click', () => {
            clearTimeout(touchStartTimeout);
            touchDraggingCard = null;
            touchDragging = false;
            excludedVehicles.splice(+btn.dataset.idx, 1);
            setDragTargetZoneVisible(null, false);
            renderExcludedCards();
            updateLiveCount();
        }));
bindCardDrag(excludedVehicleCardsEl);
        updateExcludedSectionVisibility();
        if (window.lucide) window.lucide.createIcons();
    }

    const standardBodyCards = document.querySelectorAll(
        '#grid-cars .body-type-card, #motoMainGrid .body-type-card:not([data-group]), #grid-leisure .body-type-card'
    );

    function getActiveBodyTypes() {
        if (activeTab === 'moto') {
            const mainActive = Array.from(document.querySelectorAll('#motoMainGrid .body-type-card.active:not([data-group])'))
                .map(c => c.getAttribute('data-value'))
                .filter(Boolean);
            const subActive = Array.from(document.querySelectorAll('#motoSubGrid .body-type-card.active'))
                .map(c => c.getAttribute('data-value'))
                .filter(Boolean);
            return [...mainActive, ...subActive];
        }
        if (activeTab === 'gospodarska') {
            return bodyTypeHidden ? bodyTypeHidden.value.split(',').filter(Boolean) : [];
        }
        if (activeTab === 'prosti-cas') {
            return Array.from(document.querySelectorAll('#grid-leisure .body-type-card.active'))
                .map(c => c.getAttribute('data-value'))
                .filter(Boolean);
        }
        // Default 'avto'
        return Array.from(document.querySelectorAll('#grid-cars .body-type-card.active'))
            .map(c => c.getAttribute('data-value'))
            .filter(Boolean);
    }

    // Sync bodyTypeHidden on init
    if (bodyTypeHidden) {
        const activeTypes = getActiveBodyTypes();
        if (activeTypes.length > 0) {
            bodyTypeHidden.value = activeTypes.join(',');
        } else if (catContext.vtype) {
            bodyTypeHidden.value = catContext.vtype;
        }
    }

    standardBodyCards.forEach(card => card.addEventListener('click', () => {
        if (card.dataset.group) return; // group cards are handled by their own selector
        card.classList.toggle('active');
        card.classList.toggle('on', card.classList.contains('active'));
        if (bodyTypeHidden) bodyTypeHidden.value = getActiveBodyTypes().join(',');
        if (activeTab === 'prosti-cas') {
            refreshLeisureBrandFilter();
        }
        applyCategoryFilterSpec();
        applyRelevance();
        updateLiveCount();
    }));

    // ── Moto 4/3-wheel group drill-down ──
    const motoGroupSelector = setupMotoGroupSelector({
        bodyTypeHidden,
        getActiveTab: () => activeTab,
        onChange: () => { applyCategoryFilterSpec(); applyRelevance(); updateLiveCount(); },
    });

    // ── Commercial (Gospodarska) two-level drill-down: Vrsta → Kategorije ──
    const hiddenVType = document.getElementById('hiddenVType');
    const commercialSelector = setupCommercialSelector({
        bodyTypeHidden,
        hiddenVType,
        getActiveTab: () => activeTab,
        onChange: () => { applyCategoryFilterSpec(); applyRelevance(); updateLiveCount(); },
    });
    // Pre-select a vrsta or category if the URL carried one (e.g. ?vtype=Kmetijska or ?vtype=Dostavna)
    if (activeTab === 'gospodarska' && catContext.vtype) {
        const rawTypes = catContext.vtype.split(',').map(s => s.trim()).filter(Boolean);
        for (const raw of rawTypes) {
            if (COMMERCIAL_BY_KEY[raw]) {
                commercialSelector.drillInto(raw);
                break;
            }
            const matchingVrsta = COMMERCIAL_TAXONOMY.find(v =>
                v.categories.some(c => (typeof c === 'object' ? c.value : c) === raw)
            );
            if (matchingVrsta) {
                commercialSelector.drillInto(matchingVrsta.key);
                const catCard = document.querySelector(`.commercial-cat-card[data-value="${raw}"]`);
                if (catCard && !catCard.classList.contains('active')) {
                    catCard.click();
                }
                break;
            }
        }
    }
    if (activeTab === 'moto' && catContext.vtype) {
        const rawTypes = catContext.vtype.split(',').map(s => s.trim()).filter(Boolean);
        if (rawTypes.some(t => ['ATV', 'UTV', 'Trikolesnik', 'Gocart'].includes(t))) {
            motoGroupSelector.drillInto();
        }
    }

    // ── Power Unit Toggle Logic ──
    const powerUnitToggle = document.getElementById('advPowerUnitToggle');
    const powerFromInput = document.getElementById('powerFromInput');
    const powerToInput = document.getElementById('powerToInput');
    const powerFromLabel = document.getElementById('powerFromLabel');
    const powerToLabel = document.getElementById('powerToLabel');

    if (powerUnitToggle && powerFromInput && powerToInput) {
        const btns = powerUnitToggle.querySelectorAll('.unit-btn');
        btns.forEach(btn => {
            btn.addEventListener('click', () => {
                const newUnit = btn.dataset.unit;
                if (newUnit === activePowerUnit) return;

                btns.forEach(b => b.classList.remove('active', 'on'));
                btn.classList.add('active', 'on');

                // Convert current values
                const valFrom = parseFloat(powerFromInput.value);
                const valTo = parseFloat(powerToInput.value);

                if (newUnit === 'km') {
                    // kW -> KM (multiply by 1.35962)
                    if (!isNaN(valFrom)) powerFromInput.value = Math.round(valFrom * 1.35962);
                    if (!isNaN(valTo)) powerToInput.value = Math.round(valTo * 1.35962);
                    
                    // Update Labels and placeholders
                    if (powerFromLabel) powerFromLabel.textContent = 'Moč motorja od (KM)';
                    if (powerToLabel) powerToLabel.textContent = 'Moč motorja do (KM)';
                    powerFromInput.placeholder = '0 KM';
                    powerToInput.placeholder = 'Brez omejitve';
                } else {
                    // KM -> kW (divide by 1.35962)
                    if (!isNaN(valFrom)) powerFromInput.value = Math.round(valFrom / 1.35962);
                    if (!isNaN(valTo)) powerToInput.value = Math.round(valTo / 1.35962);

                    // Update Labels and placeholders
                    if (powerFromLabel) powerFromLabel.textContent = 'Moč motorja od (kW)';
                    if (powerToLabel) powerToLabel.textContent = 'Moč motorja do (kW)';
                    powerFromInput.placeholder = '0 kW';
                    powerToInput.placeholder = 'Brez omejitve';
                }

                activePowerUnit = newUnit;
                document.getElementById('powerSlider')?.dispatchEvent(new Event('sl:sync'));
                updateLiveCount();
            });
        });
    }

    // ── A2 Izpit Toggle Logic ──
    const a2Toggle = document.getElementById('advA2Toggle');
    const a2Input = document.getElementById('a2EligibleInput');
    if (a2Toggle && a2Input) {
        a2Toggle.querySelectorAll('.unit-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                a2Toggle.querySelectorAll('.unit-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                a2Input.value = btn.dataset.a2 === 'yes' ? 'yes' : '';
                updateLiveCount();
            });
        });
    }

    const pFrom = document.querySelector('input[name="priceFrom"]');
    const pTo = document.querySelector('input[name="priceTo"]');
    function validatePriceRange() {
        if (!pFrom || !pTo) return;
        const vFrom = parseFormattedNumber(pFrom.value);
        const vTo = parseFormattedNumber(pTo.value);
        if (vFrom && vTo && vFrom > vTo) {
            pFrom.setCustomValidity('Cena od ne more biti višja od cene do');
        } else {
            pFrom.setCustomValidity('');
        }
    }
    pFrom?.addEventListener('input', validatePriceRange);
    pFrom?.addEventListener('change', validatePriceRange);
    pTo?.addEventListener('input', validatePriceRange);
    pTo?.addEventListener('change', validatePriceRange);

    const rememberPrefix = searchMode === 'drazbe' ? 'avto_advanced_drazbe' : 'avto_advanced';
    const REMEMBER_NUMERIC_FIELDS = new Set([
        'priceFrom', 'priceTo', 'startPriceFrom', 'startPriceTo',
        'bidPriceFrom', 'bidPriceTo', 'mileageFrom', 'mileageTo'
    ]);

    function syncRememberToggleUi(chk, checked) {
        if (!chk) return;
        chk.checked = checked;
        const toggle = chk.closest('.remember-toggle');
        if (toggle) {
            toggle.classList.toggle('on', checked);
            toggle.setAttribute('aria-checked', String(checked));
        }
    }

    function saveRememberSection(category) {
        const key = `${rememberPrefix}_${activeTab}_${category}`;
        const chk = document.querySelector(`.remember-check[data-category="${category}"]`);
        if (!chk || !chk.checked) {
            localStorage.removeItem(key);
            return;
        }
        const section = chk.closest('.adv-accordion') || chk.closest('.card') || document;
        const params = new URLSearchParams();
        section.querySelectorAll('input:not(.remember-check), select').forEach(el => {
            if (!el.name || el.disabled) return;
            if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) return;
            if (el.value !== '' && el.value != null) {
                const rawVal = REMEMBER_NUMERIC_FIELDS.has(el.name)
                    ? String(parseFormattedNumber(el.value) || '')
                    : el.value;
                if (!rawVal) return;
                if (el.type === 'checkbox') {
                    params.append(el.name, rawVal);
                } else {
                    params.set(el.name, rawVal);
                }
            }
        });
        if (category === 'osnovni') {
            if (makeSelect.value) params.set('make', makeSelect.value);
            if (modelSelect.value) params.set('model', modelSelect.value);
            if (vehicles.length > 0) params.set('vehicles', JSON.stringify(vehicles));
        }
        localStorage.setItem(key, params.toString());
    }

    function restoreRememberSection(category) {
        const key = `${rememberPrefix}_${activeTab}_${category}`;
        const saved = localStorage.getItem(key);
        const chk = document.querySelector(`.remember-check[data-category="${category}"]`);
        if (!chk) return;
        if (saved === null) {
            syncRememberToggleUi(chk, false);
            return;
        }
        syncRememberToggleUi(chk, true);
        const params = new URLSearchParams(saved);
        const section = chk.closest('.adv-accordion') || chk.closest('.card') || document;
        const seenNames = new Set();
        params.forEach((_, name) => seenNames.add(name));

        seenNames.forEach(name => {
            const vals = params.getAll(name);
            const val = vals[0];
            if (name === 'make') {
                if (makeSelect.querySelector(`option[value="${val}"]`)) {
                    makeSelect.value = val;
                    makeSelect._syncCustomSelect?.();
                    makeSelect.dispatchEvent(new Event('change', { bubbles: true }));
                }
                return;
            }
            if (name === 'model') {
                if (modelSelect.querySelector(`option[value="${val}"]`)) {
                    modelSelect.value = val;
                    modelSelect._syncCustomSelect?.();
                    modelSelect.dispatchEvent(new Event('change', { bubbles: true }));
                }
                return;
            }
            if (name === 'vehicles') {
                try {
                    vehicles = JSON.parse(val);
                    renderVehicleCards();
                } catch {}
                return;
            }
            if (name === 'bodyType' && bodyTypeHidden) {
                const selectedBodies = new Set(String(val || '').split(',').filter(Boolean));
                bodyTypeHidden.value = [...selectedBodies].join(',');
                section.querySelectorAll('.body-type-card[data-value]').forEach(card => {
                    const active = selectedBodies.has(card.dataset.value);
                    card.classList.toggle('active', active);
                    card.classList.toggle('on', active);
                });
                return;
            }
            const valSet = new Set(vals);
            const inputs = section.querySelectorAll(`[name="${CSS.escape(name)}"]`);
            inputs.forEach(inp => {
                if (inp.type === 'checkbox') {
                    const isOn = valSet.has(inp.value);
                    inp.checked = isOn;
                    inp.closest('.chip')?.classList.toggle('on', isOn);
                    inp.closest('.chip')?.classList.toggle('active', isOn);
                    const sw = inp.closest('.sw');
                    if (sw) {
                        sw.classList.toggle('on', isOn);
                        sw.setAttribute('aria-checked', String(isOn));
                    }
                    inp.dispatchEvent(new Event('change', { bubbles: true }));
                } else if (inp.type === 'radio') {
                    const isOn = valSet.has(inp.value);
                    inp.checked = isOn;
                    inp.closest('.chip')?.classList.toggle('on', isOn);
                    inp.closest('.chip')?.classList.toggle('active', isOn);
                    if (isOn) inp.dispatchEvent(new Event('change', { bubbles: true }));
                } else {
                    inp.value = val;
                    inp._syncCustomSelect?.();
                    inp.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
        });
    }

    const REMEMBER_CATEGORIES = ['drazba_parametri', 'osnovni', 'dimenzije', 'motor', 'barva', 'zunanjost', 'notranjost', 'oprema', 'ponudnik', 'garancija', 'prodajalec', 'stanje'];

    function syncAllRemember() {
        REMEMBER_CATEGORIES.forEach(cat => {
            restoreRememberSection(cat);
        });
    }

    if (!openingSubmittedSearch) syncAllRemember();

    document.querySelectorAll('.remember-check').forEach(chk => {
        const cat = chk.getAttribute('data-category');
        if (!cat) return;
        chk.addEventListener('change', () => {
            syncRememberToggleUi(chk, chk.checked);
            saveRememberSection(cat);
        });
        const section = chk.closest('.adv-accordion') || chk.closest('.card');
        if (section) {
            section.addEventListener('change', () => {
                if (chk.checked) saveRememberSection(cat);
            });
            section.addEventListener('input', () => {
                if (chk.checked) saveRememberSection(cat);
            });
        }
    });

    searchForm.addEventListener('reset', () => {
        REMEMBER_CATEGORIES.forEach(cat => {
            localStorage.removeItem(`${rememberPrefix}_${activeTab}_${cat}`);
            localStorage.removeItem(`${rememberPrefix}_avto_${cat}`);
            localStorage.removeItem(`${rememberPrefix}_moto_${cat}`);
            localStorage.removeItem(`${rememberPrefix}_gospodarska_${cat}`);
            localStorage.removeItem(`${rememberPrefix}_prosti-cas_${cat}`);
            const chk = document.querySelector(`.remember-check[data-category="${cat}"]`);
            syncRememberToggleUi(chk, false);
        });
        setTimeout(() => {
            searchForm.querySelectorAll('.chip').forEach(chip => {
                const inp = chip.querySelector('input');
                if (!inp) return;
                chip.classList.toggle('on', inp.checked);
                chip.classList.toggle('active', inp.checked);
            });
            searchForm.querySelectorAll('select').forEach(sel => sel._syncCustomSelect?.());
            updateLiveCount();
        }, 0);
    });

    const curYear = new Date().getFullYear();
    for (let y = curYear; y >= 1980; y--) {
        const o1 = document.createElement("option"); o1.value = y; o1.textContent = y; yearFromSelect.appendChild(o1);
        const o2 = document.createElement("option"); o2.value = y; o2.textContent = y; yearToSelect.appendChild(o2);
    }

    // Hide the previous count while the new selection is being calculated.
    function updateLiveCount() {
        clearTimeout(updateLiveCount._timer);
        runLiveCount._seq = (runLiveCount._seq || 0) + 1;
        if (searchMode === 'oglasi') {
            const label = localStorage.getItem('avto_lang') === 'en' ? 'Show results' : 'Prikaži rezultate';
            updateResultLabel(label);
        }
        updateLiveCount._timer = setTimeout(runLiveCount, searchMode === 'oglasi' ? 100 : 250);
    }

    function updateResultLabel(label, count) {
        const btn = document.getElementById('searchBtnText');
        const text = count == null ? label : `${label} · ${count}`;
        if (btn) btn.textContent = text;
        const stickyBtn = document.getElementById('advStickySubmit');
        if (stickyBtn) stickyBtn.textContent = text;
    }

    async function runLiveCount() {
        const seq = (runLiveCount._seq = (runLiveCount._seq || 0) + 1);
        try {
            applyRelevance();
            if (searchMode === 'oglasi') {
                const params = searchParamsFromForm();
                const count = await countOffers(params);
                if (seq !== runLiveCount._seq || !searchForm.isConnected) return;
                updateResultLabel(localStorage.getItem('avto_lang') === 'en' ? 'Show results' : 'Prikaži rezultate', count);
                updateAccordionBadges();
                return;
            }
            const fd = new FormData(searchForm);
            const selectedBodyTypes = bodyTypeHidden ? (bodyTypeHidden.value ? bodyTypeHidden.value.split(',') : []) : [];
            
            let powerFromVal = parseFloat(fd.get('powerFrom')) || 0;
            let powerToVal = parseFloat(fd.get('powerTo')) || Infinity;
            if (activePowerUnit === 'km') {
                if (powerFromVal > 0) powerFromVal = Math.round(powerFromVal / 1.35962);
                if (powerToVal !== Infinity) powerToVal = Math.round(powerToVal / 1.35962);
            }

            const hashParams = parseHashParams();
            const cityVal = hashParams.get('city') || fd.get('city') || '';
            const radiusVal = hashParams.get('radius') || fd.get('radius') || '';
            const regionVal = hashParams.get('region') || fd.get('region') || '';

            const filters = {
                vehicles,
                excludedVehicles,
                city: cityVal,
                radius: radiusVal,
                region: regionVal,
                make: fd.get('make') || '',
                model: fd.get('model') || '',
                variant: fd.get('variant') || '',
                linija: fd.get('linija') || '',
                bodyTypes: selectedBodyTypes,
                conditions: fd.getAll('condition'), damaged: fd.get('damaged'),
                fuels: fd.getAll('fuel').filter(Boolean), gears: fd.getAll('transmission').filter(Boolean), drivetrain: fd.getAll('drivetrain'),
                engineConfigs: fd.getAll('engineConfig').filter(Boolean),
                hybridTypes: fd.getAll('hybridType').filter(Boolean),
                hybridEngines: fd.getAll('hybridEngine').filter(Boolean),
                displacementFrom: parseFormattedNumber(fd.get('displacementFrom')),
                displacementTo: parseFormattedNumber(fd.get('displacementTo')) || Infinity,
                stroke: fd.get('stroke'), cylinders: fd.get('cylinders'), cylinderLayout: fd.get('cylinderLayout'),
                cylFilters: window._cylFilters || [],
                motoDrivetrain: fd.getAll('motoDrivetrain'),
                a2Eligible: fd.get('a2Eligible') || '',
                features: fd.getAll('features'),
                customEquipment: fd.getAll('customEquipment'),
                exhaustBrands: fd.getAll('exhaustBrand'),
                exhaustTypes: fd.getAll('exhaustType'),
                colors: fd.getAll('color').filter(Boolean),
                paintwork: fd.getAll('paintwork').filter(Boolean),
                priceFrom: parseFormattedNumber(fd.get('priceFrom')), priceTo: parseFormattedNumber(fd.get('priceTo')) || Infinity,
                includeCallForPrice: fd.get('includeCallForPrice') === '1',
                yearFrom: Number(fd.get('yearFrom')) || 0, yearTo: Number(fd.get('yearTo')) || Infinity,
                mileageFrom: parseFormattedNumber(fd.get('mileageFrom')), mileageTo: parseFormattedNumber(fd.get('mileageTo')) || Infinity,
                engineHoursFrom: parseFormattedNumber(fd.get('engineHoursFrom')), engineHoursTo: parseFormattedNumber(fd.get('engineHoursTo')) || Infinity,
                powerFrom: powerFromVal, powerTo: powerToVal,
                rangeKmFrom: fd.get('rangeKmFrom') || '',
                batteryKwhFrom: fd.get('batteryKwhFrom') || '',
                aucType: fd.get('aucType') || '',
                aucStatus: fd.get('aucStatus') || '',
                aucReserve: fd.get('aucReserve') || '',
                startPriceFrom: parseFormattedNumber(fd.get('startPriceFrom')),
                startPriceTo: parseFormattedNumber(fd.get('startPriceTo')),
                bidPriceFrom: parseFormattedNumber(fd.get('bidPriceFrom')),
                bidPriceTo: parseFormattedNumber(fd.get('bidPriceTo')),
                aucBinding: fd.get('aucBinding') || '',
                aucCash: fd.get('aucCash') || '',
                aucTimeframe: fd.get('aucTimeframe') || '',
                searchMode,
                cat: catContext.cat, sub: catContext.sub, searchType: catContext.searchType, vtype: catContext.vtype, najem: catContext.najem, activeTab
            };

            let count = 0;
            const currentLang = localStorage.getItem('avto_lang') || 'sl';
            // Preferred: Typesense count (per_page:0). Falls back to client-side matching
            // when the filters aren't expressible in the index or Typesense is unreachable.
            let typesenseCount = null;
            const filterBy = buildCountFilter(filters);
            if (filterBy) {
                const { countListings } = await import('../lib/search.js');
                typesenseCount = await countListings({ filterBy });
            }
            if (seq !== runLiveCount._seq) return;
            const all = typesenseCount === null ? await getListings() : [];
            if (seq !== runLiveCount._seq) return;
            if (typesenseCount !== null) {
                count = typesenseCount;
                const label = searchMode === 'drazbe'
                    ? (currentLang === 'en' ? 'Show auctions · ' : 'Prikaži dražbe · ')
                    : (currentLang === 'en' ? 'Show results · ' : 'Prikaži rezultate · ');
                const btn = document.getElementById("searchBtnText");
                if (btn) btn.textContent = `${label}${count}`;
                const stickyBtn = document.getElementById("advStickySubmit");
                if (stickyBtn) stickyBtn.textContent = `${label}${count}`;
            } else if (searchMode === 'drazbe') {
                const auctionListings = all.filter(l => l.entryType === 'auction');
                count = auctionListings.filter(l => matchesFilters(l, filters)).length;
                const badge = document.getElementById("auctionCountBadge");
                if (badge) badge.textContent = `${auctionListings.length} aktivnih`;
                const btn = document.getElementById("searchBtnText");
                const label = currentLang === 'en' ? 'Show auctions · ' : 'Prikaži dražbe · ';
                if (btn) btn.textContent = `${label}${count}`;
                const stickyBtn = document.getElementById("advStickySubmit");
                if (stickyBtn) stickyBtn.textContent = `${label}${count}`;
            } else {
                const regularListings = all.filter(l => l.entryType !== 'auction');
                count = regularListings.filter(l => matchesFilters(l, filters)).length;
                const btn = document.getElementById("searchBtnText");
                const label = currentLang === 'en' ? 'Show results · ' : 'Prikaži rezultate · ';
                if (btn) btn.textContent = `${label}${count}`;
                const stickyBtn = document.getElementById("advStickySubmit");
                if (stickyBtn) stickyBtn.textContent = `${label}${count}`;
            }
            updateAccordionBadges();
        } catch (e) {
            if (seq === runLiveCount._seq && searchForm.isConnected) {
                updateResultLabel(localStorage.getItem('avto_lang') === 'en' ? 'Show results' : 'Prikaži rezultate', null);
            }
            console.warn("Live count error:", e);
        }
    }

    function updateAccordionBadges() {
        document.querySelectorAll('.adv-accordion').forEach(acc => {
            const badge = acc.querySelector('.acc-t .cnt');
            if (!badge) return;
            const body = acc.querySelector('.adv-acc-body');
            if (!body) return;
            let count = 0;
            count += body.querySelectorAll('.body-type-card.active, .body-type-card.on').length;
            body.querySelectorAll('input[type="checkbox"]:checked, input[type="radio"]:checked').forEach(inp => {
                if (inp.disabled) return;
                if (inp.name === 'aucStatus' && inp.value === 'active') return;
                if (!inp.classList.contains('remember-check') && inp.value && inp.value !== 'exclude') {
                    count++;
                }
            });
            body.querySelectorAll('input[type="text"], input[type="number"], input[type="hidden"], select').forEach(inp => {
                if (inp.disabled) return;
                if (inp.type === 'hidden' && inp.name !== 'chargeTimeTo' && inp.name !== 'a2Eligible') return;
                if (inp.value && inp.value !== '' && inp.name !== 'bodyType' && inp.name !== 'cat' && inp.name !== 'sub' && inp.name !== 'searchType' && inp.name !== 'najem' && inp.name !== 'vtype') {
                    if (inp.name === 'country' && inp.value === detectDefaultMarket({ ignoreSaved: true })) return;
                    if (inp.name === 'radius' && !body.querySelector('#cityInput')?.value?.trim()) return;
                    count++;
                }
            });
            count += body.querySelectorAll('.sw2.on').length;
            badge.textContent = String(count);
        });
    }

    // Smooth gliding pill indicator on all segmented controls & category tabs
    searchForm.querySelectorAll('.seg').forEach(seg => {
        attachTabGlider(seg, { activeSelector: 'button.on, button.active', variant: 'seg-pill', observe: true });
    });
    const advCatTabs = document.getElementById('vehicleTypeTabs');
    if (advCatTabs) {
        attachTabGlider(advCatTabs, { activeSelector: '.tab-btn.active, .tab-btn.on', variant: 'surface-pill', observe: true });
    }

    // ── Bind Chips & Swatches ──
    searchForm.querySelectorAll('.chip').forEach(chip => {
        const inp = chip.querySelector('input');
        if (!inp) return;
        const syncChip = () => {
            chip.classList.toggle('on', inp.checked);
            chip.classList.toggle('active', inp.checked);
        };
        inp.addEventListener('change', () => {
            if (inp.type === 'radio' && inp.name) {
                searchForm.querySelectorAll(`input[type="radio"][name="${CSS.escape(inp.name)}"]`).forEach(sibling => {
                    const sibChip = sibling.closest('.chip');
                    if (sibChip) {
                        sibChip.classList.toggle('on', sibling.checked);
                        sibChip.classList.toggle('active', sibling.checked);
                    }
                });
            } else {
                syncChip();
            }
            updateLiveCount();
        });
        syncChip();
    });

    searchForm.querySelectorAll('.swt').forEach(swt => {
        const btn = swt.querySelector('.sw2');
        const inp = swt.querySelector('input[name="color"]');
        if (!btn || !inp) return;
        const syncSw = () => {
            btn.classList.toggle('on', inp.checked);
        };
        inp.addEventListener('change', () => {
            syncSw();
            updateLiveCount();
        });
        syncSw();
    });

    searchForm.querySelectorAll('.seg').forEach(seg => {
        seg.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                seg.querySelectorAll('button').forEach(b => b.classList.remove('on'));
                btn.classList.add('on');
                const inp = btn.closest('.seg-btn')?.querySelector('input') || btn.parentElement.querySelector('input');
                if (inp) {
                    inp.checked = true;
                    inp.dispatchEvent(new Event('change', { bubbles: true }));
                }
            });
        });
    });

    // ── Setup Dual Sliders ──
    // Pointer Events + setPointerCapture (mouse, touch, pen). Handles have a 44px hit area
    // (CSS), tapping the track moves the nearest handle, arrow keys nudge the value.
    // `max` may be a function (the power slider switches between kW and KM).
    // `single: true` → only the min handle is used (WLTP range, battery capacity).
    // Min/max extremes clear the bound ("no limit") instead of writing the edge value.
    const sliderResetters = [];
    function setupDualSlider({ sliderId, inputFromId, inputToId, min, max, step = 1, unit = '', formatNum = false, summaryId, single = false, ticks = null }) {
        const slider = document.getElementById(sliderId);
        if (!slider) return;
        const inputFrom = inputFromId ? document.getElementById(inputFromId) : null;
        const inputTo = inputToId ? document.getElementById(inputToId) : null;
        const summary = summaryId ? document.getElementById(summaryId) : null;
        const fill = slider.querySelector('.sl-f');
        const handles = slider.querySelectorAll('.handle');
        if (!fill || handles.length < (single ? 1 : 2)) return;
        if (slider.dataset.slBound) return;
        slider.dataset.slBound = '1';

        // Tick labels sit at their true value position (not evenly spaced), so they always match the handles.
        const tickEl = ticks && slider.nextElementSibling && slider.nextElementSibling.classList.contains('tk') ? slider.nextElementSibling : null;
        if (tickEl) {
            const mn0 = typeof min === 'function' ? min() : min;
            const mx0 = typeof max === 'function' ? max() : max;
            tickEl.style.cssText += ';display:block;position:relative;height:16px';
            tickEl.innerHTML = '';
            ticks.forEach((t) => {
                const pct = ((t.v - mn0) / (mx0 - mn0)) * 100;
                const s = document.createElement('span');
                s.textContent = t.label;
                const pos = pct <= 0 ? 'left:0' : pct >= 100 ? 'right:0' : `left:${pct}%;transform:translateX(-50%)`;
                s.style.cssText = `position:absolute;top:0;white-space:nowrap;${pos}`;
                tickEl.appendChild(s);
            });
        }

        const handleMin = handles[0];
        const handleMax = single ? null : handles[1];
        if (single && handles[1]) handles[1].style.display = 'none';
        const getMin = () => (typeof min === 'function' ? min() : min);
        const getMax = () => (typeof max === 'function' ? max() : max);
        const getStep = () => (typeof step === 'function' ? step() : step);
        const fmt = (v) => (formatNum ? v.toLocaleString('sl-SI', { useGrouping: 'always' }) : String(v));
        let pMin = 0;
        let pMax = 100;

        const valToPct = (val) => {
            if (val == null || isNaN(val) || val === '') return null;
            const mn = getMin();
            const mx = getMax();
            return ((Math.max(mn, Math.min(mx, Number(val))) - mn) / (mx - mn)) * 100;
        };
        const pctToVal = (pct) => {
            const mn = getMin();
            const mx = getMax();
            const stp = getStep();
            const stepped = Math.round((mn + (pct / 100) * (mx - mn)) / stp) * stp;
            return Math.max(mn, Math.min(mx, stepped));
        };

        function render() {
            handleMin.style.left = `${pMin}%`;
            fill.style.left = `${pMin}%`;
            if (handleMax) handleMax.style.left = `${pMax}%`;
            fill.style.right = `${100 - pMax}%`;
            const setAria = (h, pct) => {
                h.setAttribute('role', 'slider');
                h.setAttribute('aria-valuemin', String(getMin()));
                h.setAttribute('aria-valuemax', String(getMax()));
                h.setAttribute('aria-valuenow', String(pctToVal(pct)));
            };
            setAria(handleMin, pMin);
            if (handleMax) setAria(handleMax, pMax);
            if (!summary) return;
            const vMin = pctToVal(pMin);
            const vMax = pctToVal(pMax);
            const u = unit ? ` ${unit}` : '';
            if (pMin <= 0 && pMax >= 100) summary.textContent = 'Vse';
            else if (pMin <= 0) summary.textContent = `do ${fmt(vMax)}${u}`;
            else if (pMax >= 100) summary.textContent = `od ${fmt(vMin)}${u}`;
            else summary.textContent = `${fmt(vMin)} – ${fmt(vMax)}${u}`;
        }

        function syncFromInputs() {
            const read = (inp) => (inp && inp.value !== '' ? (formatNum ? parseFormattedNumber(inp.value) : Number(inp.value)) : null);
            const vMin = read(inputFrom);
            const vMax = read(inputTo);
            pMin = vMin ? (valToPct(vMin) ?? 0) : 0;
            pMax = single ? 100 : (vMax ? (valToPct(vMax) ?? 100) : 100);
            if (pMin > pMax) [pMin, pMax] = [pMax, pMin];
            render();
        }

        function writeInput(inp, pct, isMin) {
            if (!inp) return;
            const atEdge = isMin ? pct <= 0 : pct >= 100;
            inp.value = atEdge ? '' : fmt(pctToVal(pct));
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            inp.dispatchEvent(new Event('change', { bubbles: true }));
        }

        function pctFromEvent(e) {
            const rect = slider.getBoundingClientRect();
            return Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
        }

        function apply(which, pct) {
            if (which === 'min') {
                pMin = single ? pct : Math.min(pct, pMax);
                writeInput(inputFrom, pMin, true);
            } else {
                pMax = Math.max(pct, pMin);
                writeInput(inputTo, pMax, false);
            }
            render();
        }

        function bindHandle(h, which) {
            let dragging = false;
            let startPct = 0;
            let resolved = which; // when both handles overlap, the direction of the first move decides
            h.style.touchAction = 'none';
            h.addEventListener('pointerdown', (e) => {
                if (e.button != null && e.button > 0) return;
                e.preventDefault();
                e.stopPropagation();
                dragging = true;
                startPct = pctFromEvent(e);
                resolved = which;
                try { h.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                h.classList.add('dragging');
            });
            h.addEventListener('pointermove', (e) => {
                if (!dragging) return;
                const pct = pctFromEvent(e);
                if (!single && pMin === pMax && Math.abs(pct - startPct) > 0.5) {
                    resolved = pct < pMin ? 'min' : 'max';
                }
                apply(resolved, pct);
            });
            const end = (e) => {
                if (!dragging) return;
                dragging = false;
                h.classList.remove('dragging');
                try { h.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
            };
            h.addEventListener('pointerup', end);
            h.addEventListener('pointercancel', end);
            h.addEventListener('keydown', (e) => {
                const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0);
                if (!dir) return;
                e.preventDefault();
                const cur = which === 'min' ? pMin : pMax;
                const stepPct = (getStep() / (getMax() - getMin())) * 100;
                apply(which, Math.max(0, Math.min(100, cur + dir * stepPct)));
            });
        }
        bindHandle(handleMin, 'min');
        if (handleMax) bindHandle(handleMax, 'max');

        // Tap on the track → move the nearest handle (click does not fire on scroll gestures).
        slider.addEventListener('click', (e) => {
            if (e.target.closest('.handle')) return;
            const pct = pctFromEvent(e);
            const which = single || Math.abs(pct - pMin) <= Math.abs(pct - pMax) ? 'min' : 'max';
            apply(which, pct);
        });

        [inputFrom, inputTo].forEach(inp => {
            if (!inp) return;
            inp.addEventListener('change', syncFromInputs);
            inp.addEventListener('input', syncFromInputs);
        });
        slider.addEventListener('sl:sync', syncFromInputs);

        syncFromInputs();
        sliderResetters.push(() => { pMin = 0; pMax = 100; render(); });
    }

    setupDualSlider({ sliderId: 'priceSlider', inputFromId: 'priceFromInput', inputToId: 'priceToInput', min: 0, max: 100000, step: 1000, unit: '€', formatNum: true, summaryId: 'priceRangeSummary', ticks: [{ v: 0, label: '0' }, { v: 25000, label: '25.000' }, { v: 50000, label: '50.000' }, { v: 75000, label: '75.000' }, { v: 100000, label: '100.000+ €' }] });
    setupDualSlider({ sliderId: 'yearSlider', inputFromId: 'year-from', inputToId: 'year-to', min: 2000, max: curYear, step: 1, summaryId: 'yearRangeSummary', ticks: [{ v: 2000, label: '2000' }, { v: 2010, label: '2010' }, { v: 2020, label: '2020' }, { v: curYear, label: String(curYear) }] });
    setupDualSlider({ sliderId: 'kmSlider', inputFromId: 'mileageFromInput', inputToId: 'mileage-to', min: 0, max: 150000, step: 5000, unit: 'km', formatNum: true, summaryId: 'mileageRangeSummary', ticks: [{ v: 0, label: '0' }, { v: 50000, label: '50.000' }, { v: 100000, label: '100.000' }, { v: 150000, label: '150.000+' }] });
    setupDualSlider({ sliderId: 'powerSlider', inputFromId: 'powerFromInput', inputToId: 'powerToInput', min: 0, max: () => (activePowerUnit === 'km' ? 200 : 150), step: 5 });
    setupDualSlider({ sliderId: 'dispSlider', inputFromId: 'dispFromInput', inputToId: 'dispToInput', min: () => (activeTab === 'moto' ? 50 : 500), max: () => (activeTab === 'moto' ? 1800 : 5000), step: () => (activeTab === 'moto' ? 50 : 100) });
    setupDualSlider({ sliderId: 'seatsSlider', inputFromId: 'seatsFromInput', inputToId: 'seatsToInput', min: () => currentSeatsRange.min, max: () => currentSeatsRange.max, step: 1, summaryId: 'seatsRangeSummary' });
    setupDualSlider({ sliderId: 'wltpSlider', inputFromId: 'rangeKmFromInput', min: 100, max: 700, step: 10, unit: 'km', summaryId: 'wltpSummary', single: true });
    setupDualSlider({ sliderId: 'batterySlider', inputFromId: 'batteryKwhFromInput', min: 20, max: 130, step: 5, unit: 'kWh', summaryId: 'batterySummary', single: true, ticks: [{ v: 20, label: '20' }, { v: 60, label: '60' }, { v: 100, label: '100' }, { v: 130, label: '130+ kWh' }] });
    setupDualSlider({ sliderId: 'consumptionSlider', inputToId: 'consumptionToInput', min: 0, max: 15, step: 0.5, unit: 'L/100 km', summaryId: 'consumptionSummary', ticks: [{ v: 0, label: '0' }, { v: 5, label: '5' }, { v: 10, label: '10' }, { v: 15, label: '15+ L/100 km' }] });

    searchForm.querySelectorAll('input, select').forEach(el => {
        el.addEventListener('change', updateLiveCount);
        el.addEventListener('input', updateLiveCount);
    });
    searchForm.addEventListener('change', event => {
        if (event.target.matches?.('input[name="fuel"], input[name="hybridType"]')) applyRelevance();
    });
    async function restoreSearchFromUrl() {
        restoringSearch = true;
        applyCategoryFilterSpec();
        if (initialParams.has('vehicles')) vehicles = readVehicleEntries('vehicles');
        if (initialParams.has('excludedVehicles')) excludedVehicles = readVehicleEntries('excludedVehicles');
        renderVehicleCards();
        renderExcludedCards();
        const fuels = (initialParams.get('fuel') || '').split(',');
        const hybridTypes = (initialParams.get('hybridType') || '').split(',');
        const legacyPlugin = !fuels.includes('Elektrika') && (fuels.includes('Priključni hibrid') ||
            hybridTypes.some(value => normalizeSearchFuel(value) === 'Priključni hibrid'));
        if (legacyPlugin && initialParams.has('rangeKmFrom') && !initialParams.has('phevRangeKmFrom')) {
            initialParams.set('phevRangeKmFrom', initialParams.get('rangeKmFrom'));
            initialParams.delete('rangeKmFrom');
        }
        const displacementDraft = window.history.state?.vehicleSearchDisplacement;
        for (const key of ['displacementFrom', 'displacementTo']) {
            const value = displacementDraft?.[key];
            const field = searchForm.elements.namedItem(key);
            if (value && field && !initialParams.has(key)) field.value = value;
        }
        const selectedFuel = fuels.map(fuel => ['Priključni hibrid', 'Blagi hibrid'].includes(fuel) ? 'Hibrid' : fuel);
        if (fuels.includes('Priključni hibrid') && !hybridTypes.includes('Plug-in hibrid')) hybridTypes.push('Plug-in hibrid');
        if (fuels.includes('Blagi hibrid') && !hybridTypes.includes('Blagi hibrid')) hybridTypes.push('Blagi hibrid');
        for (const field of searchForm.elements) {
            const key = field.name;
            if (!key || ['cat', 'make', 'model', 'variant', 'bodyType', 'cylinderLayout', 'cylinders'].includes(key)) continue;
            const keyInUrl = key === 'chargingPlug' ? 'connector' : key;
            if (key === 'hybridType' ? !hybridTypes.some(Boolean) : !initialParams.has(keyInUrl)) continue;
            const values = key === 'fuel' ? selectedFuel : key === 'hybridType' ? hybridTypes : initialParams.getAll(keyInUrl).flatMap(value => value.split(','));
            if (field.type === 'checkbox' || field.type === 'radio') {
                field.checked = values.includes(key === 'fuel' ? normalizeSearchFuel(field.value) : field.value);
                field.closest('.chip')?.classList.toggle('on', field.checked);
                field.closest('.chip')?.classList.toggle('active', field.checked);
            } else {
                const value = initialParams.get(keyInUrl);
                if (key === 'radius' && /^\d+$/.test(value) && Number(value) > 0
                    && !Array.from(field.options).some(option => option.value === value)) {
                    field.add(new Option(`Do ${value} km`, value));
                }
                if (key === 'country') {
                    syncRegionSelectForCountry(document.getElementById('vendor-region'), value);
                }
                field.value = value;
                if (field.matches('.js-format-number')) field.dispatchEvent(new Event('input'));
            }
            field._syncCustomSelect?.();
        }
        if (!initialParams.has('country')) {
            const countrySel = document.getElementById('vendor-country');
            const defaultMarket = detectDefaultMarket();
            if (countrySel && defaultMarket && Array.from(countrySel.options).some(o => o.value === defaultMarket)) {
                countrySel.value = defaultMarket;
                countrySel._syncCustomSelect?.();
                syncRegionSelectForCountry(document.getElementById('vendor-region'), defaultMarket);
            }
        }
        try {
            await fetchBrandData(activeTab);
            if (!searchForm.isConnected) return;
            const configs = document.querySelectorAll('#carEngineConfigSection .sub');
            configs.forEach(group => {
                if (group.querySelector('input:checked')) {
                    const parentIds = { carVEngineSub: 'cfgVEngine', carInlineSub: 'cfgInline', carBoxerSub: 'cfgBoxer', carWEngineSub: 'cfgWEngine' };
                    const parent = document.getElementById(parentIds[group.id]);
                    if (parent) parent.checked = true;
                }
            });
            searchForm.querySelectorAll('input:checked, select, input:not([type="hidden"])[name]').forEach(field => {
                if (field.type === 'checkbox' || field.type === 'radio' || field.value) field.dispatchEvent(new Event('change', { bubbles: true }));
            });
            const chargeVal = initialParams.get('chargeTimeTo') || '';
            if (chargeVal) {
                const ctInp = document.getElementById('chargeTimeToInput');
                if (ctInp) ctInp.value = chargeVal;
                const ctSum = document.getElementById('chargeTimeSummary');
                if (ctSum) ctSum.textContent = `do ${chargeVal} min`;
                document.querySelectorAll('#chargeTimeSeg button').forEach(b => b.classList.toggle('on', (b.dataset.val || '') === chargeVal));
            }
            const initialCylinders = readSavedCylinderFilters();
            restoreMotoCylinders(initialCylinders);
            applyCategoryFilterSpec();
            applyRelevance();
        } catch (error) {
            console.warn('Search catalog could not be restored', error);
        } finally {
            restoringSearch = false;
            updateLiveCount();
        }
    }

    restoreSearchFromUrl();

    searchForm.addEventListener('reset', () => {
        if (searchMode === 'oglasi') {
            window.history.replaceState({ ...window.history.state, vehicleSearchDisplacement: null }, '', `${window.location.pathname}?${new URLSearchParams({ cat: activeTab })}`);
        }
        setTimeout(() => {
            vehicles = [];
            excludedVehicles = [];
            renderVehicleCards();
            renderExcludedCards();
            makeSelect.value = '';
            modelSelect.innerHTML = '<option value="">Model</option>'; modelSelect.disabled = true;
            variantSelect.innerHTML = '<option value="">Različica</option>'; variantSelect.disabled = true;
            if (linijaSelect) linijaSelect.innerHTML = '<option value="">Linija</option>';
            if (linijaGroup) linijaGroup.style.display = 'none';

            makeSelect.dispatchEvent(new Event('change'));
            modelSelect.dispatchEvent(new Event('change'));
            variantSelect.dispatchEvent(new Event('change'));

            if (exhaustTagsList) exhaustTagsList.innerHTML = '';
            if (exhaustTagsRow) exhaustTagsRow.style.display = 'none';

            allBodyTypeCards.forEach(c => {
                c.classList.remove('active');
                c.classList.remove('on');
            });
            searchForm.querySelectorAll('.chip').forEach(c => {
                c.classList.remove('on');
                c.classList.remove('active');
            });
            searchForm.querySelectorAll('.sw2').forEach(s => s.classList.remove('on'));
            sliderResetters.forEach(fn => fn());

            bodyTypeHidden.value = '';
            if (motoGroupSelector) motoGroupSelector.reset();
            if (commercialSelector) commercialSelector.reset();
            window._resetMotoCylFilters?.();
            const chargeSeg = document.getElementById('chargeTimeSeg');
            if (chargeSeg) {
                chargeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.val || '') === ''));
                const ctInp = document.getElementById('chargeTimeToInput');
                if (ctInp) ctInp.value = '';
                const ctSum = document.getElementById('chargeTimeSummary');
                if (ctSum) ctSum.textContent = 'Vse';
            }
            // Collapse non-persistent accordions on reset so only Osnovni podatki is open
            document.querySelectorAll('.adv-accordion').forEach(a => {
                if (!a.classList.contains('persistent-open')) {
                    const trig = a.querySelector('.adv-acc-trigger');
                    const b = a.querySelector('.adv-acc-body');
                    if (trig) trig.setAttribute('aria-expanded', 'false');
                    a.setAttribute('aria-expanded', 'false');
                    a.classList.remove('open');
                    a.classList.add('closed');
                    if (b) b.style.display = 'none';
                }
            });
            const countrySelReset = document.getElementById('vendor-country');
            const defaultMarketReset = detectDefaultMarket({ ignoreSaved: true });
            if (countrySelReset) {
                countrySelReset.value = defaultMarketReset && Array.from(countrySelReset.options).some(o => o.value === defaultMarketReset)
                    ? defaultMarketReset
                    : '';
                countrySelReset._syncCustomSelect?.();
                countrySelReset.dispatchEvent(new Event('change'));
            }
            const regionSelReset = document.getElementById('vendor-region');
            if (regionSelReset) {
                regionSelReset.value = '';
                syncRegionSelectForCountry(regionSelReset, countrySelReset?.value || '');
                regionSelReset.dispatchEvent(new Event('change'));
            }
            applyCategoryFilterSpec();
            applyRelevance();
            updateLiveCount();
        }, 0);
    });

    searchForm.addEventListener("submit", e => {
        e.preventDefault();
        applyRelevance();
        if (searchMode === 'oglasi') {
            const params = searchParamsFromForm();
            // The browser's Back action restores the search the buyer just submitted.
            const vehicleSearchDisplacement = {};
            for (const key of ['displacementFrom', 'displacementTo']) {
                const value = searchForm.elements.namedItem(key)?.value;
                if (value && !params.has(key)) vehicleSearchDisplacement[key] = value;
            }
            window.history.replaceState({ ...window.history.state, vehicleSearchDisplacement }, '', `${window.location.pathname}?${params}`);
            navigateTo(`/oglasi?${params}`);
            return;
        }
        // Set category to current active tab
        const params = new URLSearchParams();
        params.set('cat', activeTab);
        if (activeTab === catContext.cat) {
            if (catContext.sub) params.set('sub', catContext.sub);
            if (catContext.searchType) params.set('searchType', catContext.searchType);
            if (catContext.vtype) params.set('vtype', catContext.vtype);
            if (catContext.najem) params.set('najem', catContext.najem);
        }

        if (vehicles.length > 0) {
            params.set('vehicles', JSON.stringify(vehicles));
        } else {
            const make = makeSelect.value;
            const model = modelSelect.value;
            const variant = variantSelect.value;
            if (make) params.set('make', make);
            if (model) params.set('model', model);
            if (variant) params.set('variant', variant);
        }
        if (excludedVehicles.length > 0) {
            params.set('excludedVehicles', JSON.stringify(excludedVehicles));
        }

        // Collect selected body types
        const selectedBT = bodyTypeHidden.value;
        if (selectedBT) params.set('bodyType', selectedBT);

        const fd = new FormData(searchForm);

        // Price From/To
        const priceFrom = parseFormattedNumber(fd.get('priceFrom'));
        const priceTo = parseFormattedNumber(fd.get('priceTo'));
        if (priceFrom) params.set('priceFrom', priceFrom);
        if (priceTo) params.set('priceTo', priceTo);

        // Year From/To
        const yearFrom = fd.get('yearFrom');
        const yearTo = fd.get('yearTo');
        if (yearFrom) params.set('yearFrom', yearFrom);
        if (yearTo) params.set('yearTo', yearTo);

        // Mileage From/To
        const mileageFrom = parseFormattedNumber(fd.get('mileageFrom'));
        const mileageTo = parseFormattedNumber(fd.get('mileageTo'));
        if (mileageFrom) params.set('mileageFrom', mileageFrom);
        if (mileageTo) params.set('mileageTo', mileageTo);

        // Displacement From/To
        const displacementFrom = parseFormattedNumber(fd.get('displacementFrom'));
        const displacementTo = parseFormattedNumber(fd.get('displacementTo'));
        if (displacementFrom) params.set('displacementFrom', displacementFrom);
        if (displacementTo) params.set('displacementTo', displacementTo);

        // Engine Config & Layouts (V6, V8, etc.)
        const engineConfigs = fd.getAll('engineConfig').filter(Boolean);
        if (engineConfigs.length > 0) params.set('engineConfig', engineConfigs.join(','));

        // Hybrid Type & Hybrid Engine
        const hybridTypes = fd.getAll('hybridType').filter(Boolean);
        if (hybridTypes.length > 0) params.set('hybridType', hybridTypes.join(','));
        const hybridEngines = fd.getAll('hybridEngine').filter(Boolean);
        if (hybridEngines.length > 0) params.set('hybridEngine', hybridEngines.join(','));

        // Operating hours From/To (machinery)
        const engineHoursFrom = parseFormattedNumber(fd.get('engineHoursFrom'));
        const engineHoursTo = parseFormattedNumber(fd.get('engineHoursTo'));
        if (engineHoursFrom) params.set('engineHoursFrom', engineHoursFrom);
        if (engineHoursTo) params.set('engineHoursTo', engineHoursTo);

        // Fuel
        const fuels = fd.getAll('fuel').filter(Boolean);
        if (fuels.length > 0) {
            params.set('fuel', fuels.join(','));
        }

        // Transmission
        const transmission = fd.get('transmission');
        if (transmission) {
            params.set('transmission', transmission);
        }

        // Moto: Prenos moči
        const motoDrivetrains = fd.getAll('motoDrivetrain').filter(Boolean);
        if (motoDrivetrains.length > 0) params.set('motoDrivetrain', motoDrivetrains.join(','));

        // Condition, features, powerFrom/To, a2Eligible, rangeKmFrom, batteryKwhFrom
        const conditions = fd.getAll('condition').filter(Boolean);
        if (conditions.length > 0) params.set('condition', conditions.join(','));

        const features = fd.getAll('features').filter(Boolean);
        if (features.length > 0) params.set('features', features.join(','));

        const powerFrom = fd.get('powerFrom');
        const powerTo = fd.get('powerTo');
        if (powerFrom) params.set('powerFrom', powerFrom);
        if (powerTo) params.set('powerTo', powerTo);

        const a2Eligible = fd.get('a2Eligible');
        if (a2Eligible) params.set('a2Eligible', a2Eligible);

        const rangeKmFrom = fd.get('rangeKmFrom');
        const batteryKwhFrom = fd.get('batteryKwhFrom');
        if (rangeKmFrom) params.set('rangeKmFrom', rangeKmFrom);
        if (batteryKwhFrom) params.set('batteryKwhFrom', batteryKwhFrom);

        // Moto specific parameters
        const stroke = fd.get('stroke');
        if (stroke) params.set('stroke', stroke);
        const cylinders = fd.get('cylinders');
        if (cylinders) params.set('cylinders', cylinders);
        const cylinderLayout = fd.get('cylinderLayout');
        if (cylinderLayout) params.set('cylinderLayout', cylinderLayout);
        if (window._cylFilters && window._cylFilters.length > 0) {
            params.set('cylFilters', JSON.stringify(window._cylFilters));
        }

        // Color & Paintwork
        const colors = fd.getAll('color').filter(Boolean);
        if (colors.length > 0) params.set('color', colors.join(','));
        const paintworks = fd.getAll('paintwork').filter(Boolean);
        if (paintworks.length > 0) params.set('paintwork', paintworks.join(','));

        // Emission class, consumption, EV health / charge time, and dynamic dimension specs
        const emissionClasses = fd.getAll('emissionClass').filter(Boolean);
        if (emissionClasses.length > 0) params.set('emissionClass', emissionClasses.join(','));
        const consumptionTo = fd.get('consumptionTo');
        if (consumptionTo) params.set('consumptionTo', consumptionTo);
        const batteryHealthFrom = fd.get('batteryHealthFrom');
        if (batteryHealthFrom) params.set('batteryHealthFrom', batteryHealthFrom);
        const chargeTimeTo = fd.get('chargeTimeTo');
        if (chargeTimeTo) params.set('chargeTimeTo', chargeTimeTo);
        for (const def of Object.values(DIMENSION_FIELD_DEFS)) {
            if (def.type === 'range') {
                const vFrom = fd.get(def.paramFrom);
                const vTo = fd.get(def.paramTo);
                if (vFrom) params.set(def.paramFrom, vFrom);
                if (vTo) params.set(def.paramTo, vTo);
            } else if (def.type === 'min' || def.type === 'max') {
                const v = fd.get(def.param);
                if (v) params.set(def.param, v);
            } else if (def.type === 'chips') {
                const vals = fd.getAll(def.param).filter(Boolean);
                if (vals.length > 0) params.set(def.param, vals.join(','));
            }
        }

        params.set('advanced', '1');

        if (searchMode === 'drazbe') {
            const aucType = fd.get('aucType');
            const aucStatus = fd.get('aucStatus');
            const aucReserve = fd.get('aucReserve');
            const startPriceFrom = parseFormattedNumber(fd.get('startPriceFrom'));
            const startPriceTo = parseFormattedNumber(fd.get('startPriceTo'));
            const bidPriceFrom = parseFormattedNumber(fd.get('bidPriceFrom'));
            const bidPriceTo = parseFormattedNumber(fd.get('bidPriceTo'));
            const aucBinding = fd.get('aucBinding');
            const aucCash = fd.get('aucCash');
            const aucTimeframe = fd.get('aucTimeframe');

            if (aucType) params.set('aucType', aucType);
            if (aucStatus) params.set('aucStatus', aucStatus);
            if (aucReserve) params.set('aucReserve', aucReserve);
            if (startPriceFrom) params.set('startPriceFrom', startPriceFrom);
            if (startPriceTo) params.set('startPriceTo', startPriceTo);
            if (bidPriceFrom) params.set('bidPriceFrom', bidPriceFrom);
            if (bidPriceTo) params.set('bidPriceTo', bidPriceTo);
            if (aucBinding) params.set('aucBinding', aucBinding);
            if (aucCash) params.set('aucCash', aucCash);
            if (aucTimeframe) params.set('aucTimeframe', aucTimeframe);
            params.set('advanced', '1');
        }

        if (activeTab) params.set('cat', activeTab);
        const hashParams = parseHashParams();
        const city = hashParams.get('city') || fd.get('city');
        const radius = hashParams.get('radius') || fd.get('radius');
        const region = hashParams.get('region') || fd.get('region');
        if (city) params.set('city', city);
        if (city && radius) params.set('radius', radius);
        if (region) params.set('region', region);

        const paramStr = params.toString();
        const target = searchMode === 'drazbe' ? '/drazbe' : '/oglasi';
        navigateTo(`${target}${paramStr ? '?' + paramStr : ''}`);
    });
}

const cityPoints = {
    'ljubljana': [46.0569, 14.5058],
    'maribor': [46.5547, 15.6459],
    'celje': [46.2397, 15.2677],
    'koper': [45.5481, 13.7302],
    'kranj': [46.2389, 14.3556],
    'novo mesto': [45.803, 15.1689]
};

function distanceKm(a, b) {
    const rad = v => v * Math.PI / 180;
    const dlat = rad(b[0] - a[0]);
    const dlng = rad(b[1] - a[1]);
    const h = Math.sin(dlat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dlng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// ═══════════════════════════════════════════════════════════════════════════════
// Filter matching logic — determines if a listing matches all active filters
// This is the core filtering engine used by both live count and results page.
// When category-specific brand/model data is added later, the vehicleType
// filter here will automatically only show matching vehicles.
// ═══════════════════════════════════════════════════════════════════════════════
function matchesFilters(l, filters) {
    // Parts & tires are listed separately under "Gume in deli" — never show them
    // in the regular vehicle search.
    if (l.itemType && l.itemType !== 'vehicle') return false;

    // Region filter
    if (filters.region) {
        const reg = String(l.location?.region || l.data?.location?.region || l.region || '').trim();
        if (reg !== filters.region) return false;
    }

    // City and radius filter
    if (filters.city) {
        const cityKey = filters.city.split(',')[0].trim().toLowerCase();
        const origin = cityPoints[cityKey];
        const location = l.location || l.data?.location || {};
        const lat = location.lat ?? location.latitude;
        const lng = location.lng ?? location.longitude;
        const radius = Number(filters.radius) || 0;
        if (origin && radius && lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
            if (distanceKm(origin, [Number(lat), Number(lng)]) > radius) return false;
        } else if (!String(location.city || l.city || l.data?.city || '').toLowerCase().includes(cityKey)) {
            return false;
        }
    }

    // Auction mode vs regular listings mode
    const isAuctionMode = (filters.searchMode === 'drazbe' || searchMode === 'drazbe');
    if (isAuctionMode) {
        if (l.entryType !== 'auction') return false;

        // aucType: 'live', 'prebid', 'silent'
        if (filters.aucType) {
            const rowType = l.auctionType || l.auction_type || l.data?.auctionType;
            if (rowType !== filters.aucType) return false;
        }

        // aucStatus: 'active', 'endingSoon', 'upcoming', 'ended'
        if (filters.aucStatus) {
            const now = Date.now();
            const endsAtVal = l.endsAt || l.ends_at || l.data?.endsAt;
            const endsAt = endsAtVal ? new Date(endsAtVal).getTime() : null;
            if (filters.aucStatus === 'active') {
                if (endsAt && endsAt <= now) return false;
            } else if (filters.aucStatus === 'endingSoon') {
                if (!endsAt || endsAt <= now || (endsAt - now) > 24 * 3600 * 1000) return false;
            } else if (filters.aucStatus === 'upcoming') {
                const startsAtVal = l.startsAt || l.starts_at || l.data?.startsAt;
                const startsAt = startsAtVal ? new Date(startsAtVal).getTime() : null;
                if (!startsAt || startsAt <= now) return false;
            } else if (filters.aucStatus === 'ended') {
                if (!endsAt || endsAt > now) return false;
            }
        }

        // aucReserve: 'noReserve', 'hasReserve', 'met'
        if (filters.aucReserve) {
            const reserveEur = l.reservePriceEur || l.reserve_price_eur || l.data?.reservePriceEur || 0;
            const hasReserve = !!(reserveEur > 0 || l.hasReserve || l.data?.hasReserve);
            const currentBid = l.currentBidEur || l.current_bid_eur || l.data?.currentBidEur || l.price || 0;
            const isMet = !!(l.reserveMet || l.data?.reserveMet || (hasReserve && currentBid >= reserveEur));
            if (filters.aucReserve === 'noReserve' && hasReserve) return false;
            if (filters.aucReserve === 'hasReserve' && !hasReserve) return false;
            if (filters.aucReserve === 'met' && !isMet) return false;
        }

        // startPriceFrom, startPriceTo
        const startPrice = parseFloat(l.startPriceEur || l.start_price_eur || l.data?.startPriceEur || l.startPrice || 0);
        if (filters.startPriceFrom && startPrice < parseFloat(filters.startPriceFrom)) return false;
        if (filters.startPriceTo && startPrice > parseFloat(filters.startPriceTo)) return false;

        // bidPriceFrom, bidPriceTo
        const currentBid = parseFloat(l.currentBidEur || l.current_bid_eur || l.data?.currentBidEur || l.price || 0);
        if (filters.bidPriceFrom && currentBid < parseFloat(filters.bidPriceFrom)) return false;
        if (filters.bidPriceTo && currentBid > parseFloat(filters.bidPriceTo)) return false;

        // aucBinding
        if (filters.aucBinding === 'yes') {
            const isBinding = !!(l.bindingContract || l.binding_contract || l.data?.bindingContract || l.auctionBinding || l.data?.auctionBinding);
            if (!isBinding) return false;
        }

        // aucCash
        if (filters.aucCash === 'yes') {
            const isCash = !!(l.cashAllowed || l.cash_allowed || l.data?.cashAllowed || l.auctionCash || l.data?.auctionCash);
            if (!isCash) return false;
        }

        // aucTimeframe: 'today', '24h', '3d', '7d'
        if (filters.aucTimeframe) {
            const now = Date.now();
            const endsAtVal = l.endsAt || l.ends_at || l.data?.endsAt;
            const endsAt = endsAtVal ? new Date(endsAtVal).getTime() : null;
            if (!endsAt || endsAt <= now) return false;
            const diffHours = (endsAt - now) / (3600 * 1000);
            if (filters.aucTimeframe === 'today' && diffHours > 24) return false;
            if (filters.aucTimeframe === '24h' && diffHours > 24) return false;
            if (filters.aucTimeframe === '3d' && diffHours > 72) return false;
            if (filters.aucTimeframe === '7d' && diffHours > 168) return false;
        }
    } else {
        if (l.entryType === 'auction') return false;
    }

    // Category-level filtering
    if (filters.activeTab) {
        const carCat = (l.category === 'motor' || l.category === 'moto') ? 'moto' : l.category;
        const filterCat = (filters.activeTab === 'motor' || filters.activeTab === 'moto') ? 'moto' : filters.activeTab;
        if (carCat && carCat !== filterCat) return false;
    }

    // Excluded vehicles (AND: listing must not match any excluded entry)
    if (filters.excludedVehicles && filters.excludedVehicles.length > 0) {
        const isExcluded = filters.excludedVehicles.some(v => {
            if (v.make && l.make !== v.make) return false;
            if (v.model && l.model !== v.model) return false;
            if (v.variant && l.title && !l.title.includes(v.variant)) return false;
            if (v.linija && l.linija !== v.linija) return false;
            return true;
        });
        if (isExcluded) return false;
    }

    // Vehicle multi-match (OR between entries)
    if (filters.vehicles && filters.vehicles.length > 0) {
        const match = filters.vehicles.some(v => {
            if (v.make && l.make !== v.make) return false;
            if (v.model && l.model !== v.model) return false;
            if (v.variant && l.title && !l.title.includes(v.variant)) return false;
            if (v.linija && l.linija !== v.linija) return false;
            return true;
        });
        if (!match) return false;
    } else {
        // Single vehicle matching
        if (filters.make && l.make !== filters.make) return false;
        if (filters.model && l.model !== filters.model) return false;
        if (filters.variant && l.title && !l.title.includes(filters.variant)) return false;
        if (filters.linija && l.linija !== filters.linija) return false;
    }

    // Body Types (OR between tiles)
    if (filters.bodyTypes.length > 0) {
        const typeMatch = filters.bodyTypes.some(type => {
            const bt = l.bodyType || l.data?.bodyType || l.vehicleType || l.data?.vehicleType;
            if (type === 'Damaged') return l.isDamaged || l.condition === 'Poškodovano' || l.damaged === 'only';
            if (type === 'Oldtimer') return (l.condition || l.data?.condition) === 'Starodobnik' || (l.year && l.year < 1995);
            if (type === 'EVozila') return ['EMoto', 'ESkiro', 'EKolo'].includes(bt);
            return bt === type;
        });
        if (!typeMatch) return false;
    }

    // Motorcycle Specifics
    if (filters.activeTab === 'moto') {
        const stroke = filters.stroke;
        const cylinders = filters.cylinders;
        const layout = filters.cylinderLayout;
        if (stroke && l.stroke !== stroke) return false;
        // Cylinder filter — cylFilters (multi, OR) takes priority over single dropdowns
        const cf = filters.cylFilters && filters.cylFilters.length > 0 ? filters.cylFilters : [];
        const includeFilters = cf.filter(f => !f.exclude);
        const excludeFilters = cf.filter(f => f.exclude);

        function cylMatch(f, l) {
            const cyl = f.cylinders; const lay = f.layout || '';
            if (cyl === 'Wankel') return (l.engine_type || l.engineType || l.stroke || '') === 'Wankel';
            if (l.cylinders !== cyl && String(l.cylinders) !== cyl) return false;
            if (lay) {
                const ec = l.engine_code || l.engineCode || l.cylinder_layout || l.cylinderLayout || '';
                if (lay.endsWith('(vsi)')) {
                    const prefix = lay.replace(' (vsi)', '');
                    return ec === prefix || ec.startsWith(prefix + ' ') || ec.startsWith(prefix);
                }
                return ec === lay || codeMatchesLayout(ec, lay);
            }
            return true;
        }

        // If no chip filters, fall back to single dropdown values
        if (includeFilters.length === 0 && cf.length === 0 && cylinders) {
            includeFilters.push({ cylinders, layout: layout || '' });
        }
        if (includeFilters.length > 0 && !includeFilters.some(f => cylMatch(f, l))) return false;
        if (excludeFilters.some(f => cylMatch(f, l))) return false;
        // Prenos moči (drivetrain) — OR between checked chips
        if (filters.motoDrivetrain && filters.motoDrivetrain.length > 0) {
            const dt = l.drivetrain || '';
            if (!filters.motoDrivetrain.includes(dt)) return false;
        }
        if (filters.a2Eligible === 'yes' && !l.a2Eligible) return false;
    }

    // Condition chips
    const itemCondition = l.condition || l.data?.condition;
    if (filters.conditions.length > 0 && !filters.conditions.includes(itemCondition)) return false;

    // Damaged radio
    if (filters.damaged === 'only' && !l.isDamaged && l.damaged !== 'only') return false;
    if (filters.damaged === 'exclude' && (l.isDamaged || l.damaged === 'only')) return false;

    // Price, Year, Mileage
    const isCallForPrice = l.callForPrice || (!l.priceEur && !l.price);
    if (isCallForPrice) {
        if (!filters.includeCallForPrice) return false;
    } else {
        const price = l.priceEur || l.price || 0;
        if (price < filters.priceFrom || (filters.priceTo !== Infinity && price > filters.priceTo)) return false;
    }
    if (l.year < filters.yearFrom || (filters.yearTo !== Infinity && l.year > filters.yearTo)) return false;
    // Mileage (km) — only applied when a km range is actually set (road vehicles).
    if (filters.mileageFrom > 0 || filters.mileageTo !== Infinity) {
        const km = l.mileage ?? l.data?.mileageKm ?? l.mileageKm ?? l.mileage_km ?? 0;
        if (km < filters.mileageFrom || (filters.mileageTo !== Infinity && km > filters.mileageTo)) return false;
    }
    // Operating hours — applied when an hours range is set (machinery). Only
    // listings that actually record engineHours can match; km-only vehicles never do.
    if (filters.engineHoursFrom > 0 || filters.engineHoursTo !== Infinity) {
        if (l.engineHours == null) return false;
        const hrs = Number(l.engineHours) || 0;
        if (hrs < filters.engineHoursFrom || (filters.engineHoursTo !== Infinity && hrs > filters.engineHoursTo)) return false;
    }

    // Power (kW) filter
    const power = l.powerKw ?? l.data?.powerKw ?? l.power_kw ?? l.data?.power_kw;
    if (power !== undefined) {
        if (power < filters.powerFrom || (filters.powerTo !== Infinity && power > filters.powerTo)) return false;
    } else if (filters.powerFrom > 0) {
        return false;
    }

    // Fuel, Transmission, Drivetrain, Engine Configuration
    const fuel = l.fuel || l.data?.fuel;
    if (filters.fuels.length > 0) {
        const matchesFuel = filters.fuels.some(f => {
            if (f === fuel) return true;
            if ((f === 'Dizel' || f === 'Diesel') && (fuel === 'Dizel' || fuel === 'Diesel')) return true;
            if ((f === 'Petrol' || f === 'Bencin') && (fuel === 'Petrol' || fuel === 'Bencin')) return true;
            if ((f === 'Elektrika' || f === 'Electric') && (fuel === 'Elektrika' || fuel === 'Electric')) return true;
            if ((f === 'Hibrid' || f === 'Hybrid') && (fuel === 'Hibrid' || fuel === 'Hybrid')) return true;
            return false;
        });
        if (!matchesFuel) return false;
    }
    // Displacement (ccm) matching
    if (filters.displacementFrom > 0 || (filters.displacementTo !== Infinity && filters.displacementTo > 0)) {
        const cc = Number(l.engineCc ?? l.data?.engineCc ?? l.displacement ?? l.data?.displacement ?? 0);
        if (filters.displacementFrom > 0 && cc < filters.displacementFrom) return false;
        if (filters.displacementTo !== Infinity && filters.displacementTo > 0 && cc > filters.displacementTo) return false;
    }

    // Hybrid type matching
    if (filters.hybridTypes && filters.hybridTypes.length > 0) {
        const carHType = ((l.hybridType || '') + ' ' + (l.subtitle || '') + ' ' + (l.variant || '') + ' ' + (l.title || '')).toLowerCase();
        const matchesHType = filters.hybridTypes.some(ht => {
            const htl = ht.toLowerCase();
            if (htl.includes('plug-in') || htl.includes('phev')) {
                return carHType.includes('plug-in') || carHType.includes('phev') || carHType.includes('plugin');
            }
            if (htl.includes('blagi') || htl.includes('mhev')) {
                return carHType.includes('blagi') || carHType.includes('mhev') || carHType.includes('mild');
            }
            if (htl.includes('klasični') || htl.includes('hev')) {
                return carHType.includes('klasični') || carHType.includes('hev') || (!carHType.includes('plug-in') && !carHType.includes('phev'));
            }
            return carHType.includes(htl);
        });
        if (!matchesHType) return false;
    }

    // Hybrid engine matching
    if (filters.hybridEngines && filters.hybridEngines.length > 0) {
        const carText = ((l.fuel || '') + ' ' + (l.subtitle || '') + ' ' + (l.variant || '') + ' ' + (l.title || '')).toLowerCase();
        const matchesHEngine = filters.hybridEngines.some(he => {
            const hel = he.toLowerCase();
            if (hel.includes('bencin')) return carText.includes('bencin') || carText.includes('petrol') || carText.includes('tsi') || carText.includes('tfsi') || carText.includes('v8') || carText.includes('v6');
            if (hel.includes('dizel')) return carText.includes('dizel') || carText.includes('diesel') || carText.includes('tdi');
            return carText.includes(hel);
        });
        if (!matchesHEngine) return false;
    }

    const transmission = l.transmission || l.data?.transmission;
    if (filters.gears.length > 0 && !filters.gears.includes(transmission)) return false;
    const drivetrain = l.drivetrain || l.data?.drivetrain;
    if (filters.drivetrain.length > 0 && !filters.drivetrain.includes(drivetrain)) return false;

    // Engine configuration & specific layout (V6, V8, R4, Boxer-6, etc.) matching
    if (filters.engineConfigs && filters.engineConfigs.length > 0) {
        const carLayout = ((l.engineLayout || '') + ' ' + (l.engineConfig || '') + ' ' + (l.subtitle || '') + ' ' + (l.variant || '') + ' ' + (l.title || '')).toLowerCase();
        const matchesAnyCfg = filters.engineConfigs.some(cfg => {
            const c = cfg.toLowerCase();
            if (c === 'v-engine' || c === 'v-motor') return carLayout.includes('v6') || carLayout.includes('v8') || carLayout.includes('v10') || carLayout.includes('v12') || carLayout.includes('v-');
            if (c === 'inline' || c === 'vrstni') return carLayout.includes('r3') || carLayout.includes('r4') || carLayout.includes('r5') || carLayout.includes('r6') || carLayout.includes('i3') || carLayout.includes('i4') || carLayout.includes('i5') || carLayout.includes('i6') || carLayout.includes('vrstni') || carLayout.includes('inline') || carLayout.includes('tdi') || carLayout.includes('tsi');
            if (c === 'boxer' || c === 'bokser') return carLayout.includes('boxer') || carLayout.includes('bokser') || carLayout.includes('b4') || carLayout.includes('b6');
            if (c === 'w-engine' || c === 'w-motor') return carLayout.includes('w12') || carLayout.includes('w16') || carLayout.includes('w-');
            if (c === 'rotary' || c === 'wankel') return carLayout.includes('rotary') || carLayout.includes('wankel');
            if (c === 'electric') return carLayout.includes('elektr') || l.fuel === 'Elektrika' || l.fuel === 'Electric';
            if (c.startsWith('v')) return carLayout.includes(c);
            if (c.startsWith('r')) return carLayout.includes(c) || carLayout.includes('i' + c.slice(1));
            if (c.startsWith('boxer-')) return carLayout.includes(c) || carLayout.includes('b' + c.slice(6));
            return carLayout.includes(c);
        });
        if (!matchesAnyCfg) return false;
    }

    // Features (Equipment)
    if (filters.features && filters.features.length > 0) {
        const itemFeatures = l.features || l.data?.features || [];
        if (!Array.isArray(itemFeatures)) return false;
        // Listing must have ALL selected features
        const hasAll = filters.features.every(f => itemFeatures.includes(f));
        if (!hasAll) return false;
    }

    // Electric filters (Range, Battery capacity)
    if (filters.rangeKmFrom && Number(filters.rangeKmFrom) > 0) {
        const range = Number(l.rangeKm ?? l.data?.rangeKm ?? l.range_km ?? l.data?.range_km ?? 0);
        if (range < Number(filters.rangeKmFrom)) return false;
    }
    if (filters.batteryKwhFrom && Number(filters.batteryKwhFrom) > 0) {
        const battery = Number(l.batteryKwh ?? l.data?.batteryKwh ?? l.battery_kwh ?? l.data?.battery_kwh ?? 0);
        if (battery < Number(filters.batteryKwhFrom)) return false;
    }

    // Custom equipment (brand-specific, approved proposals)
    if (filters.customEquipment && filters.customEquipment.length > 0) {
        const listingCustom = Array.isArray(l.customEquipment) ? l.customEquipment.map(ce => ce.value) : [];
        const hasAll = filters.customEquipment.every(v => listingCustom.includes(v));
        if (!hasAll) return false;
    }

    // Exhaust sub-filters (only applied when SportExhaust is also selected)
    if (filters.features && filters.features.includes('SportExhaust')) {
        if (filters.exhaustBrands && filters.exhaustBrands.length > 0 && !filters.exhaustBrands.includes(l.exhaustBrand)) return false;
        if (filters.exhaustTypes && filters.exhaustTypes.length > 0 && !filters.exhaustTypes.includes(l.exhaustType)) return false;
    }

    // Color & Paintwork
    if (filters.colors && filters.colors.length > 0) {
        const col = l.color || l.colour || l.data?.color || '';
        if (!filters.colors.includes(col)) return false;
    }
    if (filters.paintwork && filters.paintwork.length > 0) {
        const pw = l.paintwork || l.colorType || l.data?.paintwork || '';
        if (!filters.paintwork.includes(pw)) return false;
    }

    // Rental filter
    if (filters.najem === '1' && !l.isRental) return false;

    return true;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Moto 4/3-wheel group selector — drill-down from group card into sub-types
// ═══════════════════════════════════════════════════════════════════════════════
function setupMotoGroupSelector({ bodyTypeHidden, getActiveTab, onChange }) {
    const mainGrid = document.getElementById('motoMainGrid');
    const subGrid = document.getElementById('motoSubGrid');
    const header = document.getElementById('motoDrillHeader');
    const title = document.getElementById('motoDrillTitle');
    const backBtn = document.getElementById('motoBackBtn');
    const groupCard = document.querySelector('.moto-group-card[data-group="4in3kolesa"]');
    if (!mainGrid || !subGrid || !groupCard) return { reset() {}, drillInto() {} };

    const selected = new Set();

    // Check initially active cards
    subGrid.querySelectorAll('.body-type-card.active').forEach(card => {
        if (card.dataset.value) selected.add(card.dataset.value);
    });
    if (selected.size > 0) {
        groupCard.classList.add('active');
    }

    function writeFilter() {
        if (!bodyTypeHidden) return;
        const tab = getActiveTab ? getActiveTab() : '';
        if (tab !== 'moto') return;
        const existing = bodyTypeHidden.value
            ? bodyTypeHidden.value.split(',').filter(v => !['ATV','UTV','Trikolesnik','Gocart'].includes(v))
            : [];
        const combined = [...existing, ...selected];
        bodyTypeHidden.value = combined.join(',');
    }

    let isDrilled = false;
    let pushedHistory = false;

    function showSub({ fromHistory = false } = {}) {
        mainGrid.classList.add('is-hidden');
        mainGrid.style.setProperty('display', 'none', 'important');
        subGrid.classList.remove('is-hidden');
        subGrid.style.removeProperty('display');
        subGrid.style.removeProperty('justify-content');
        if (header) {
            header.classList.remove('is-hidden');
            header.style.setProperty('display', 'flex', 'important');
        }
        if (title) title.textContent = '4 in 3 kolesna vozila';
        if (!fromHistory && !isDrilled) {
            history.pushState({ ...(history.state || {}), ahDrill: 'moto' }, '', location.href);
            pushedHistory = true;
        }
        isDrilled = true;
        if (window.lucide) window.lucide.createIcons();
    }

    function showMain() {
        isDrilled = false;
        pushedHistory = false;
        subGrid.classList.add('is-hidden');
        subGrid.style.setProperty('display', 'none', 'important');
        if (header) {
            header.classList.add('is-hidden');
            header.style.setProperty('display', 'none', 'important');
        }
        mainGrid.classList.remove('is-hidden');
        mainGrid.style.removeProperty('display');
        mainGrid.style.justifyContent = 'center';
        const grp = document.querySelector('.moto-group-card[data-group="4in3kolesa"]');
        if (grp) {
            if (selected.size > 0) grp.classList.add('active', 'on');
            else grp.classList.remove('active', 'on');
        }
        writeFilter();
        if (onChange) onChange();
    }

    const prevMotoPop = window.__ahHandlePopstate;
    const handleMotoPop = (e) => {
        if (isDrilled && e?.state?.ahDrill !== 'moto') {
            showMain();
            return true;
        }
        return typeof prevMotoPop === 'function' ? prevMotoPop(e) : false;
    };
    window.__ahHandlePopstate = handleMotoPop;
    document.addEventListener('beforeRouteChange', () => {
        if (window.__ahHandlePopstate === handleMotoPop) window.__ahHandlePopstate = prevMotoPop;
    }, { once: true });

    function reset() {
        isDrilled = false;
        pushedHistory = false;
        selected.clear();
        subGrid.querySelectorAll('.body-type-card').forEach(c => c.classList.remove('active', 'on'));
        const grp = document.querySelector('.moto-group-card[data-group="4in3kolesa"]');
        if (grp) grp.classList.remove('active', 'on');
        subGrid.classList.add('is-hidden');
        subGrid.style.setProperty('display', 'none', 'important');
        if (header) {
            header.classList.add('is-hidden');
            header.style.setProperty('display', 'none', 'important');
        }
        mainGrid.classList.remove('is-hidden');
        mainGrid.style.removeProperty('display');
        writeFilter();
    }

    groupCard.addEventListener('click', (e) => {
        e.preventDefault();
        showSub();
    });

    subGrid.querySelectorAll('.body-type-card').forEach(card => {
        card.addEventListener('click', (e) => {
            e.preventDefault();
            const val = card.dataset.value;
            if (selected.has(val)) {
                selected.delete(val);
                card.classList.remove('active', 'on');
            } else {
                selected.add(val);
                card.classList.add('active', 'on');
            }
            const grp = document.querySelector('.moto-group-card[data-group="4in3kolesa"]');
            if (grp) {
                if (selected.size > 0) grp.classList.add('active', 'on');
                else grp.classList.remove('active', 'on');
            }
            writeFilter();
            if (onChange) onChange();
        });
    });

    if (backBtn) backBtn.addEventListener('click', (e) => {
        e.preventDefault();
        if (pushedHistory && history.state?.ahDrill === 'moto') {
            history.back();
        } else {
            showMain();
        }
    });

    return { reset, drillInto: showSub };
}

// ═══════════════════════════════════════════════════════════════════════════════
// Commercial vehicle selector — two-level drill-down (Vrsta → Kategorije)
// Level 1 shows the vrsta cards. Clicking one drills down in place to that
// vrsta's kategorije, with a back button. Selecting kategorije toggles them as
// active filters; with none selected the vrsta itself is used as the filter.
// ═══════════════════════════════════════════════════════════════════════════════
function setupCommercialSelector({ bodyTypeHidden, hiddenVType, getActiveTab, onChange }) {
    const grid = document.getElementById('commercialGrid');
    const header = document.getElementById('commercialDrillHeader');
    const title = document.getElementById('commercialDrillTitle');
    const backBtn = document.getElementById('commercialBackBtn');
    if (!grid) return { renderVrste() {}, drillInto() {}, reset() {} };

    let currentVrsta = null;
    const selected = new Set();

    function refreshIcons() {
        if (window.lucide) window.lucide.createIcons();
    }

    function writeFilter() {
        if (!bodyTypeHidden) return;
        const tab = getActiveTab ? getActiveTab() : '';
        if (tab !== 'gospodarska') return;
        if (selected.size > 0) {
            bodyTypeHidden.value = [...selected].join(',');
        } else if (currentVrsta) {
            bodyTypeHidden.value = currentVrsta;
        } else {
            bodyTypeHidden.value = '';
        }
        if (hiddenVType) hiddenVType.value = currentVrsta || '';
    }

    function renderVrste() {
        currentVrsta = null;
        pushedCommHistory = false;
        selected.clear();
        grid.style.display = 'flex';
        grid.style.justifyContent = 'center';
        if (header) header.style.display = 'none';
        grid.innerHTML = COMMERCIAL_TAXONOMY.map(v => {
            let iconHtml = `<i class="${v.icon}"></i>`;
            if (v.icon) {
                if (v.icon.startsWith('custom-svg:')) {
                    iconHtml = `<svg class="custom-v-icon"><use href="icons/vehicles-custom.svg${v.icon.slice(11)}"></use></svg>`;
                } else if (v.icon.startsWith('svg:')) {
                    iconHtml = `<svg class="custom-v-icon"><use href="icons/vehicles.svg${v.icon.slice(4)}"></use></svg>`;
                }
            }
            return `
            <button type="button" class="body-type-card commercial-vrsta-card" data-key="${v.key}">
                ${iconHtml}<span>${v.label}</span>
            </button>`;
        }).join('');
        grid.querySelectorAll('.commercial-vrsta-card').forEach(card => {
            card.addEventListener('click', () => drillInto(card.dataset.key));
        });
        translateAdvancedSearchPage(grid);
        writeFilter();
        refreshIcons();
    }

    let pushedCommHistory = false;

    const prevCommPop = window.__ahHandlePopstate;
    const handleCommPop = (e) => {
        if (currentVrsta && e?.state?.ahDrill !== 'commercial') {
            pushedCommHistory = false;
            renderVrste();
            if (onChange) onChange();
            return true;
        }
        return typeof prevCommPop === 'function' ? prevCommPop(e) : false;
    };
    window.__ahHandlePopstate = handleCommPop;
    document.addEventListener('beforeRouteChange', () => {
        if (window.__ahHandlePopstate === handleCommPop) window.__ahHandlePopstate = prevCommPop;
    }, { once: true });

    function drillInto(key) {
        const vrsta = COMMERCIAL_BY_KEY[key];
        if (!vrsta) return;
        const wasDrilled = Boolean(currentVrsta);
        currentVrsta = key;
        if (!wasDrilled) {
            history.pushState({ ...(history.state || {}), ahDrill: 'commercial', key }, '', location.href);
            pushedCommHistory = true;
        }
        selected.clear();
        grid.style.display = 'flex';
        grid.style.justifyContent = 'center';
        if (header) header.style.display = 'flex';
        if (title) title.textContent = vrsta.label;
        grid.innerHTML = vrsta.categories.map(cat => {
            let catValue = typeof cat === 'object' ? cat.value : cat;
            let catLabel = typeof cat === 'object' ? cat.label : cat;
            let catIcon = typeof cat === 'object' && cat.icon ? cat.icon : vrsta.icon;

            let iconHtml = `<i class="${catIcon}"></i>`;
            if (catIcon) {
                if (catIcon.startsWith('custom-svg:')) {
                    iconHtml = `<svg class="custom-v-icon"><use href="icons/vehicles-custom.svg${catIcon.slice(11)}"></use></svg>`;
                } else if (catIcon.startsWith('svg:')) {
                    iconHtml = `<svg class="custom-v-icon"><use href="icons/vehicles.svg${catIcon.slice(4)}"></use></svg>`;
                }
            }
            return `
            <button type="button" class="body-type-card commercial-cat-card" data-value="${catValue}">
                ${iconHtml}<span>${catLabel}</span>
            </button>`;
        }).join('');
        grid.querySelectorAll('.commercial-cat-card').forEach(card => {
            card.addEventListener('click', () => {
                const val = card.dataset.value;
                if (selected.has(val)) { selected.delete(val); card.classList.remove('active'); }
                else { selected.add(val); card.classList.add('active'); }
                writeFilter();
                if (onChange) onChange();
            });
        });
        writeFilter();
        if (onChange) onChange();
        translateAdvancedSearchPage(grid);
        refreshIcons();
    }

    if (backBtn) backBtn.addEventListener('click', () => {
        if (pushedCommHistory && history.state?.ahDrill === 'commercial') {
            history.back();
        } else {
            renderVrste();
            if (onChange) onChange();
        }
    });

    renderVrste();

    return { renderVrste, drillInto, reset: renderVrste };
}

// ── Hybrid sub-option cascades ────────────────────────────────────────────────
function bindHybridSubOptions() {
    const hibridCheck = document.getElementById('fuelHibridCheck');
    const typeGroup   = document.getElementById('hybridTypeGroup');
    const engineGroup = document.getElementById('hybridEngineGroup');
    if (!hibridCheck || !typeGroup) return;

    hibridCheck.addEventListener('change', () => {
        const show = hibridCheck.checked;
        typeGroup.style.display = show ? 'flex' : 'none';
        if (!show) {
            typeGroup.querySelectorAll('input[type=checkbox]').forEach(c => c.checked = false);
            if (engineGroup) {
                engineGroup.style.display = 'none';
                engineGroup.querySelectorAll('input[type=checkbox]').forEach(c => c.checked = false);
            }
        } else if (engineGroup) {
            engineGroup.style.display = 'block';
        }
        const form = hibridCheck.closest('form');
        form?.dispatchEvent(new Event('change', { bubbles: true }));
    });

    typeGroup.querySelectorAll('input[type=checkbox]').forEach(c => {
        c.addEventListener('change', () => {
                const form = hibridCheck.closest('form');
            form?.dispatchEvent(new Event('change', { bubbles: true }));
        });
    });


}

// ── Car Engine Configuration Sub-options (V6, V8, R4, Boxer-6...) ─────────────
function bindCarEngineSubOptions() {
    const configs = [
        { checkId: 'cfgVEngine', subId: 'carVEngineSub' },
        { checkId: 'cfgInline', subId: 'carInlineSub' },
        { checkId: 'cfgBoxer', subId: 'carBoxerSub' },
        { checkId: 'cfgWEngine', subId: 'carWEngineSub' },
    ];
    configs.forEach(({ checkId, subId }) => {
        const check = document.getElementById(checkId);
        const sub = document.getElementById(subId);
        if (check && sub) {
            check.addEventListener('change', () => {
                sub.style.display = check.checked ? 'flex' : 'none';
                if (!check.checked) {
                    sub.querySelectorAll('input[type=checkbox]').forEach(c => c.checked = false);
                }
                const form = check.closest('form');
                form?.dispatchEvent(new Event('change', { bubbles: true }));
            });
            sub.querySelectorAll('input[type=checkbox]').forEach(c => {
                c.addEventListener('change', () => {
                    const form = check.closest('form');
                    form?.dispatchEvent(new Event('change', { bubbles: true }));
                });
            });
        }
    });
}

export function initAdvancedSearchAuctionsPage() {
    initAdvancedSearchPage({ isAuctions: true });
}

// Export for use by oglasi.js if needed
export { matchesFilters, parseHashParams, bindPaintworkColorDynamics };
