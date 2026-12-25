// ═══════════════════════════════════════════════════════════════════════════════
// Advanced Search — MojaNavtika (vessels & outboard engines)
// Self-contained controller for the boat search view (advanced-search.navtika.html).
// Kept separate from the car search so neither platform's logic interferes.
//
// The form and the address of the results use the same names, so the choices are
// kept as an address everywhere: searchParams() reads the form, fillForm() fills it.
// ═══════════════════════════════════════════════════════════════════════════════
import { escHtml as escapeHtml } from '../utils/escHtml.js';
import { navigateTo } from '../router.js';
import { MAIN_CATEGORIES } from '../data/categories.js';
import { brandsFileFor, loadCatalog } from '../data/brandFiles.js';
import { appendBrandOptions } from '../data/popularBrands.js';
import { appendModelOptions } from '../data/popularModels.js';
import { t } from '../core/i18n.js';
import { initCustomSelects } from '../utils/customSelect.js';
import { setupNumericFormatter, parseFormattedNumber } from '../utils/inputFormatters.js';
import { getModelVariants } from '../utils/bodyType.js';
import { renderEquipmentChipsHtml } from '../data/equipment.js';
import { resolveNavtikaFilterSpec } from '../data/categoryFilters.js';
import { listed, vehicleList } from '../services/vesselSearch.js';

const ENGINE_CAT = 'izvenkrmni-motorji';
const MAX_VEHICLES = 3;
const VEHICLE = ['make', 'model', 'variant'];
// Equipment is not a kind of vessel; it is listed and searched on its own page.
const SEARCH_CATS = Object.values(MAIN_CATEGORIES).filter(c => c.slug !== 'oprema');

let vehicles = [];
let excludedVehicles = [];
let showVehicles = () => {}; // draws both lists again; set by setupMultiVehicleSelector()

const byId = id => document.getElementById(id);
const searchForm = () => byId('advancedSearchForm');

export function initAdvancedSearchAuctionsPage() { initNavtikaSearchPage({ isAuctions: true }); }
export function initAdvancedSearchPage() {
    initNavtikaSearchPage();
}

// Search target: 'oglasi' (normal listings) | 'drazbe' (auctions).
let searchMode = 'oglasi';

export function initNavtikaSearchPage(options = {}) {
    const params = new URLSearchParams(window.location.search);
    // Older links to the equipment search still lead here.
    if (params.get('cat') === 'oprema') return navigateTo('/gume-in-deli', { replace: true });
    initCustomSelects();

    const leaving = new AbortController();
    document.addEventListener('beforeRouteChange', () => leaving.abort(), { once: true });

    searchMode = (options.isAuctions || window.location.pathname.endsWith('/iskanje-drazbe') || params.get('mode') === 'drazbe') ? 'drazbe' : 'oglasi';
    const ctx = {
        cat: (SEARCH_CATS.find(c => c.slug === params.get('cat')) || SEARCH_CATS[0]).slug,
        sub: params.get('sub') || '',
        najem: params.get('najem') || '',
        prodaja: params.get('prodaja') || '',
        chosen: new Map(), // kind of vessel → what was chosen for it during this visit
    };

    setupRentalToggle(ctx);
    renderCategoryTabs(ctx);
    setupMultiVehicleSelector(leaving.signal);
    document.querySelectorAll('.js-format-number').forEach(i => setupNumericFormatter(i));
    bindAccordions();
    bindForm(ctx);

    applyCategory(ctx);
    // Choices in the address (from the home page, or the Back button) go before the remembered ones.
    const start = withRemembered(ctx, new URLSearchParams());
    if ([...VEHICLE, 'vehicles'].some(name => params.has(name))) [...VEHICLE, 'vehicles'].forEach(name => start.delete(name));
    params.forEach((value, name) => start.set(name, value));
    fillForm(ctx, start);

    if (window.lucide) window.lucide.createIcons();
    searchForm().dataset.ready = 'true';
}

// ── The form as an address ───────────────────────────────────────────────────────

/** Choices in a part of the form. Fields that do not apply to the vessel are disabled and left out. */
function readFields(root) {
    const params = new URLSearchParams();
    for (const field of root.querySelectorAll('input[name], select[name]')) {
        if (field.disabled || VEHICLE.includes(field.name) || (field.type === 'checkbox' && !field.checked)) continue;
        const value = field.classList.contains('js-format-number') ? String(parseFormattedNumber(field.value)) : field.value;
        if (value && value !== '0') params.set(field.name, [params.get(field.name), value].filter(Boolean).join(','));
    }
    return params;
}

/** Everything the buyer has chosen, as the address of the results page. */
function searchParams(ctx) {
    const params = readFields(searchForm());
    if (ctx.sub) params.set('sub', ctx.sub);
    // A make that is chosen but not yet added to the list counts as well.
    const chosen = Object.fromEntries(VEHICLE.map(name => [name, byId(name).value]));
    const wanted = chosen.make && vehicles.length < MAX_VEHICLES ? [...vehicles, chosen] : vehicles;
    // One vehicle is an ordinary filter, which the results page shows in its sidebar.
    if (wanted.length > 1) params.set('vehicles', JSON.stringify(wanted));
    else for (const name of VEHICLE) if (wanted[0]?.[name]) params.set(name, wanted[0][name]);
    if (excludedVehicles.length) params.set('excludedVehicles', JSON.stringify(excludedVehicles));
    // Engines are only sold; the switches for sale and rental are not shown for them.
    if (byId('rentalModeToggle').style.display === 'none') ['prodaja', 'najem'].forEach(name => params.delete(name));
    return params;
}

/** The reverse of searchParams(): what `params` does not name is emptied. */
function fillForm(ctx, params) {
    chooseTypes(ctx, listed(params.get('vtype'))); // first, because the types decide which fields there are
    const single = Object.fromEntries(VEHICLE.map(name => [name, params.get(name) || '']));
    vehicles = params.get('vehicles') ? vehicleList(params, 'vehicles') : single.make ? [single] : [];
    excludedVehicles = vehicleList(params, 'excludedVehicles');
    clearVehicleSelects();
    showVehicles();

    for (const field of searchForm().querySelectorAll('input[name]:not([type="hidden"]), select[name]')) {
        if (VEHICLE.includes(field.name)) continue;
        const value = params.get(field.name) || '';
        if (field.type === 'checkbox') { field.checked = listed(value).includes(field.value); continue; }
        // The makers of engines may still be loading; the chosen one is an option from the start.
        if (field.tagName === 'SELECT' && ![...field.options].some(option => option.value === value)) field.add(new Option(value, value));
        field.value = value;
        if (field.classList.contains('js-format-number')) field.dispatchEvent(new Event('input')); // adds dots and €
        field._syncCustomSelect?.();
    }
    // A closed section would hide filters that are in force.
    document.querySelectorAll('#advancedSearchForm .adv-accordion').forEach(section => {
        if (readFields(section).toString()) openSection(section, true);
    });
}

// ── "Zapomni": sections whose choices stay on this device, for each kind of vessel ───

const REMEMBERED = 'navtika_advanced_';
const rememberChecks = () => [...document.querySelectorAll('#advancedSearchForm .remember-check[data-category]')];
const rememberKey = (ctx, check) => `${REMEMBERED}${ctx.cat}_${check.dataset.category}`;

/** Names of the choices in a section. The first one also has the types and the makes. */
function namesIn(check) {
    const names = new Set([...check.closest('.adv-accordion').querySelectorAll('[name]')].map(field => field.name));
    return names.has('make') ? [...names, 'vtype', 'vehicles', 'excludedVehicles'] : [...names];
}

function saveRemembered(ctx) {
    const all = searchParams(ctx);
    for (const check of rememberChecks().filter(c => c.checked)) {
        const own = new URLSearchParams(namesIn(check).filter(name => all.has(name)).map(name => [name, all.get(name)]));
        localStorage.setItem(rememberKey(ctx, check), own.toString());
    }
}

/** Puts the remembered sections in place of the same choices in `params`. */
function withRemembered(ctx, params) {
    for (const check of rememberChecks()) {
        const saved = localStorage.getItem(rememberKey(ctx, check));
        check.checked = saved !== null;
        if (saved === null) continue;
        namesIn(check).forEach(name => params.delete(name));
        new URLSearchParams(saved).forEach((value, name) => params.set(name, value));
    }
    return params;
}

function forgetRemembered() {
    Object.keys(localStorage).filter(key => key.startsWith(REMEMBERED)).forEach(key => localStorage.removeItem(key));
}

// ── Equipment chips — dynamically tailored per nautical category (colni, jadrnice,
// gumenjaki, jet-ski) so jet-skis never show yacht dishwashers/sanitation.
function populateEquipmentChips(categories = ['colni']) {
    const el = document.getElementById('boat-equipment-chips');
    if (!el) return;
    const cats = Array.isArray(categories) ? categories : [categories];
    const key = cats.join(',');
    if (el.dataset.cat === key) return;
    el.dataset.cat = key;
    if (!cats.length) {
        el.innerHTML = '';
        return;
    }
    el.innerHTML = renderEquipmentChipsHtml(cats, t, {
        name: 'extraEquipment',
        skipGroups: ['garancija', 'drugo'],
    });
    el.dataset.filled = '1';
    if (window.lucide) window.lucide.createIcons();
}

function setNavBlock(id, visible) {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.display = visible ? '' : 'none';
    el.querySelectorAll('input, select').forEach(inp => {
        if (inp.classList.contains('remember-check')) return;
        inp.disabled = !visible;
    });
}

function applyNavtikaSpec(ctx) {
    const activeSubs = (document.getElementById('bodyTypeHidden')?.value || '').split(',').filter(Boolean);
    const spec = resolveNavtikaFilterSpec(ctx.cat, activeSubs);

    const rentalToggle = document.getElementById('rentalModeToggle');
    if (rentalToggle) rentalToggle.style.display = spec.showRentalToggle ? '' : 'none';

    setNavBlock('navLengthGroup', spec.showLength);
    setNavBlock('navBeamDraftGroup', spec.showBeamDraft);
    setNavBlock('navQuickChecksGroup', spec.showLength || spec.showJetSkiFields);

    setNavBlock('navEngineAccordion', spec.showEngineAccordion);
    if (spec.showEngineAccordion) {
        setNavBlock('navEngineHoursGroup', spec.showEngineHours);
        setNavBlock('navEngineMakeGroup', spec.showEngineMake);
        setNavBlock('navEngineCountGroup', spec.showLength && !spec.showJetSkiFields);
        setNavBlock('navEngineMountGroup', spec.showEngineMount);
        setNavBlock('navSailOnlyChip', spec.allowSailOption);
        setNavBlock('navOutboardGroup', spec.showOutboardFields);
        setNavBlock('navJetSkiGroup', spec.showJetSkiFields);
    }

    setNavBlock('navHullAccordion', spec.showHullAccordion);
    if (spec.showHullAccordion) {
        setNavBlock('navHullMaterialGroup', spec.hullMaterials === 'vessel');
        setNavBlock('navInflatableGroup', spec.showInflatableFields);
        setNavBlock('navSailGroup', spec.showSailFields);
        setNavBlock('navCabinsBerthsGroup', spec.showCabinsBerths);
    }

    setNavBlock('navEquipmentAccordion', spec.showEquipmentAccordion);
    if (spec.showEquipmentAccordion) {
        populateEquipmentChips(spec.equipmentCategories);
    }
}

// ── Inline Prodaja / Najem toggle ───────────────────────────────────────────────
function setupRentalToggle(ctx) {
    const sale = byId('searchProdajaToggle'), rental = byId('searchNajemToggle');
    if (ctx.prodaja || ctx.najem) {
        sale.checked = ctx.prodaja === '1';
        rental.checked = ctx.najem === '1';
    }
    const update = () => {
        byId('hiddenProdaja').value = sale.checked ? '1' : '';
        byId('hiddenNajem').value = rental.checked ? '1' : '';
    };
    sale.addEventListener('change', update);
    rental.addEventListener('change', update);
    update();
    ctx.resetOffers = () => { sale.checked = true; rental.checked = false; update(); };
}

// ── Category tabs (built from the platform taxonomy) ─────────────────────────────
function renderCategoryTabs(ctx) {
    const tabs = document.getElementById('boatCategoryTabs');
    if (!tabs) return;
    tabs.innerHTML = SEARCH_CATS.map(cat => `
        <button type="button" class="tab-btn ${cat.slug === ctx.cat ? 'active' : ''}" data-cat="${cat.slug}" title="${t(cat.label)}" aria-label="${t(cat.label)}" aria-pressed="${cat.slug === ctx.cat}" style="flex:1; justify-content:center;">
            <i data-lucide="${cat.icon}"></i>
            <span class="hidden-md">${t(cat.label)}</span>
        </button>`).join('');

    tabs.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const previous = ctx.cat;
            if (btn.dataset.cat === previous) return;
            const current = searchParams(ctx);
            ctx.chosen.set(previous, new URLSearchParams(current));
            tabs.querySelectorAll('.tab-btn').forEach(b => {
                b.classList.toggle('active', b === btn);
                b.setAttribute('aria-pressed', String(b === btn));
            });
            ctx.cat = btn.dataset.cat;
            ctx.sub = '';
            applyCategory(ctx);

            // The first time, what both kinds of vessel share (price, year ...) stays chosen.
            const shared = current;
            const otherMakes = brandsFileFor(previous) !== brandsFileFor(ctx.cat);
            ['vtype', 'sub', ...(otherMakes ? [...VEHICLE, 'vehicles', 'excludedVehicles'] : [])].forEach(name => shared.delete(name));
            fillForm(ctx, withRemembered(ctx, ctx.chosen.get(ctx.cat) || shared));
        });
    });
}

// Collect vessel/engine types for the active main category (across subcategories).
function typesForCategory(catSlug) {
    const cat = Object.values(MAIN_CATEGORIES).find(c => c.slug === catSlug);
    if (!cat) return [];
    if (Array.isArray(cat.vehicleTypes)) return cat.vehicleTypes;          // flat (jet-ski)
    if (cat.subcategories) {
        return Object.values(cat.subcategories).flatMap(s => s.vehicleTypes || []);
    }
    return [];
}

/** Marks the chosen types and shows the fields that go with them. */
function chooseTypes(ctx, types) {
    const cards = [...document.querySelectorAll('#boatTypeGrid .body-type-card')];
    cards.forEach(card => {
        card.classList.toggle('active', types.includes(card.dataset.value));
        card.setAttribute('aria-pressed', String(types.includes(card.dataset.value)));
    });
    byId('bodyTypeHidden').value = cards.map(card => card.dataset.value).filter(type => types.includes(type)).join(',');
    applyNavtikaSpec(ctx);
}

function applyCategory(ctx) {
    document.getElementById('hiddenCat').value = ctx.cat;

    const isEngine = ctx.cat === ENGINE_CAT;

    // Accordion title + icon
    const titleEl = document.getElementById('searchAccordionTitle');
    if (titleEl) {
        if (isEngine) { titleEl.innerHTML = `<i data-lucide="cog"></i> ${t('cat_outboard_engines', 'Izvenkrmni motorji')}`; }
        else { titleEl.innerHTML = `<i data-lucide="sailboat"></i> ${t('navtika_basic_info', 'Osnovni podatki')}`; }
    }
    // Grid type label
    const label = document.getElementById('bodyTypeLabel');
    if (label) {
        if (ctx.cat === 'colni') label.textContent = t('navtika_boat_types', 'Vrsta čolnov');
        else if (ctx.cat === 'jadrnice') label.textContent = t('navtika_sailboat_types', 'Vrsta jadrnic');
        else if (ctx.cat === 'gumenjaki') label.textContent = t('navtika_inflatable_types', 'Vrsta gumenjakov');
        else if (ctx.cat === 'jet-ski') label.textContent = t('navtika_pwc_types', 'Vrsta vodnih skuterjev');
        else if (isEngine) label.textContent = t('navtika_engine_class', 'Razred motorja');
        else label.textContent = t('navtika_vessel_type', 'Vrsta plovila');
    }

    // Render type grid
    const grid = document.getElementById('boatTypeGrid');
    if (grid) {
        const types = typesForCategory(ctx.cat);
        const icon = isEngine ? 'cog' : 'sailboat';
        grid.innerHTML = types.map(vt => {
            let iconHtml = `<i data-lucide="${icon}"></i>`;
            if (vt.icon) {
                if (vt.icon.startsWith('custom-svg:')) {
                    iconHtml = `<svg class="custom-v-icon"><use href="icons/vehicles/${vt.icon.slice(12)}.svg${vt.icon.slice(11)}"></use></svg>`;
                } else if (vt.icon.startsWith('svg:')) {
                    iconHtml = `<svg class="custom-v-icon"><use href="icons/vehicles.svg${vt.icon.slice(4)}"></use></svg>`;
                }
            }
            return `
            <button type="button" class="body-type-card" data-value="${vt.value}" aria-pressed="false">
                ${iconHtml}
                <span>${t(vt.label)}</span>
            </button>`;
        }).join('');
        grid.querySelectorAll('.body-type-card').forEach(card => {
            card.addEventListener('click', () => {
                const chosen = listed(byId('bodyTypeHidden').value), type = card.dataset.value;
                chooseTypes(ctx, chosen.includes(type) ? chosen.filter(other => other !== type) : [...chosen, type]);
                formChanged();
            });
        });
    }

    loadMakes(ctx.cat);
    loadEngineMakes();
    if (window.lucide) window.lucide.createIcons();
}

// ── Makes, models and variants ──────────────────────────────────────────────────
let catalog = {}; // makes and models for the chosen kind of vessel

function fillSelect(select, placeholder, addOptions) {
    select.replaceChildren(new Option(placeholder, ''));
    addOptions(select);
    select.disabled = select.options.length < 2;
    select._syncCustomSelect?.();
}

function showMakes(category) {
    fillSelect(byId('make'), t('make', 'Znamka'), select => appendBrandOptions(select, Object.keys(catalog), category, { popularLabel: t('ah_popular_brands', 'Priljubljene znamke') }));
    showModels();
}

function showModels() {
    const make = byId('make').value;
    fillSelect(byId('model'), t('model', 'Model'), select => appendModelOptions(select, make, catalog[make] || {}));
    showVariants();
}

function showVariants() {
    const entry = catalog[byId('make').value]?.[byId('model').value];
    const variants = [...new Set(getModelVariants(entry).map(v => (typeof v === 'object' ? v.trim : v)).filter(Boolean))].sort();
    // Most boats have a single variant that repeats the name of the model.
    fillSelect(byId('variant'), t('variant', 'Različica'), select => {
        if (variants.length > 1) variants.forEach(variant => select.add(new Option(variant, variant)));
    });
}

function clearVehicleSelects() {
    byId('make').value = '';
    byId('make')._syncCustomSelect?.();
    showModels();
}

async function loadMakes(category) {
    const select = byId('make'), file = brandsFileFor(category);
    if (select.dataset.file === file) return;
    select.dataset.file = file;
    catalog = {}; // not the makes of the previous category while the list loads
    showMakes(category);
    try {
        const list = await loadCatalog(file);
        if (!select.isConnected || select.dataset.file !== file) return;
        catalog = list;
        showMakes(category);
    } catch (err) {
        delete select.dataset.file; // the next change of category tries again
        console.error('[AdvancedSearch] brand list load failed:', category, err);
    }
}

async function loadEngineMakes() {
    const select = byId('advEngineMake');
    if (!select || select.dataset.file) return;
    select.dataset.file = 'izvenkrmni';
    try {
        const makes = Object.keys(await loadCatalog('izvenkrmni')), chosen = select.value;
        select.length = 1; // "Vse znamke"
        appendBrandOptions(select, makes, 'izvenkrmni', { selected: chosen, popularLabel: t('ah_popular_brands', 'Priljubljene znamke') });
        if (select.value !== chosen) select.add(new Option(chosen, chosen, true, true));
        select._syncCustomSelect?.();
    } catch (err) {
        delete select.dataset.file;
        console.error('[AdvancedSearch] engine list load failed:', err);
    }
}

// ── Accordions (reuse the existing styling) ──────────────────────────────────────
function openSection(section, open) {
    const body = section.querySelector('.adv-acc-body');
    section.setAttribute('aria-expanded', String(open));
    section.querySelector('.adv-acc-trigger')?.setAttribute('aria-expanded', String(open));
    if (body) body.style.display = open ? 'flex' : 'none';
}

function bindAccordions() {
    document.querySelectorAll('.adv-accordion').forEach(section => {
        // Only persistent accordions (Osnovni podatki) start open and stay open.
        const persistent = section.classList.contains('persistent-open');
        openSection(section, persistent);
        const header = section.querySelector('.adv-acc-header');
        if (persistent || !header) return;
        header.style.cursor = 'pointer';
        header.addEventListener('click', e => {
            if (!e.target.closest('.remember-toggle')) openSection(section, section.getAttribute('aria-expanded') !== 'true');
        });
    });
}

// ── Search ───────────────────────────────────────────────────────────────────────
/** For choices that are not form fields: the types and the chosen makes. */
const formChanged = () => searchForm()?.dispatchEvent(new Event('change'));

function bindForm(ctx) {
    const form = searchForm();
    form.addEventListener('submit', e => {
        e.preventDefault();
        const address = `?${searchParams(ctx)}`;
        // Back from the results opens the form as it was submitted.
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${address}`);
        navigateTo(`${searchMode === 'drazbe' ? '/drazbe' : '/oglasi'}${address}`);
    });

    form.addEventListener('input', () => saveRemembered(ctx));
    form.addEventListener('change', e => {
        if (e.target.matches('.remember-check') && !e.target.checked) localStorage.removeItem(rememberKey(ctx, e.target));
        saveRemembered(ctx);
    });

    // The browser empties the fields after this event; the rest follows.
    form.addEventListener('reset', () => {
        forgetRemembered();
        ctx.chosen.clear();
        ctx.sub = '';
        setTimeout(() => {
            ctx.resetOffers();
            fillForm(ctx, new URLSearchParams());
        });
    });
}

function setupMultiVehicleSelector(signal) {
    const makeSelect = byId('make');
    const modelSelect = byId('model');
    const variantSelect = byId('variant');
    const addVehicleBtn = document.getElementById("addVehicleBtn");
    const excludeVehicleBtn = document.getElementById("excludeVehicleBtn");
    const vehicleCardsEl = document.getElementById("vehicleCards");
    const excludedVehicleCardsEl = document.getElementById("excludedVehicleCards");
    const excludedVehiclesSection = document.getElementById("excludedVehiclesSection");
    const brandLimitNote = document.getElementById("brandLimitNote");

    /** Moves the chosen make to the list of wanted or unwanted vessels. */
    function addTo(list) {
        const make = makeSelect.value;
        if (!make || list.length >= MAX_VEHICLES) return;
        list.push({ make, model: modelSelect.value, variant: variantSelect.value });
        clearVehicleSelects();
        showVehicles();
        formChanged();
    }

    makeSelect.addEventListener('change', showModels);
    modelSelect.addEventListener('change', showVariants);
    variantSelect.addEventListener('change', () => { if (variantSelect.value) addTo(vehicles); });
    addVehicleBtn?.addEventListener('click', () => addTo(vehicles));
    excludeVehicleBtn?.addEventListener('click', () => addTo(excludedVehicles));

    function makeCardHTML(v, i, zone) {
        const parts = [v.make, v.model, v.variant !== v.model && v.variant].filter(Boolean).map(escapeHtml);
        const cls = zone === 'exclude' ? 'vehicle-entry-card vec-excluded' : 'vehicle-entry-card';
        return `<div class="${cls}" draggable="true" data-idx="${i}" data-zone="${zone}">
            <div class="vec-info">${parts.map(p => `<span>${p}</span>`).join('<span class="vec-sep">›</span>')}</div>
            <button type="button" class="vec-remove" data-idx="${i}" data-zone="${zone}" aria-label="${escapeHtml(t('remove', 'Odstrani'))}: ${parts.join(' ')}">&times;</button>
        </div>`;
    }

    /** A card dropped on the other list. */
    function move(idx, fromZone, toZone) {
        const [from, to] = fromZone === 'include' ? [vehicles, excludedVehicles] : [excludedVehicles, vehicles];
        if (fromZone === toZone || to.length >= MAX_VEHICLES || !from[idx]) return;
        to.push(...from.splice(idx, 1));
        showVehicles();
        formChanged();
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

        const cardRect = card.getBoundingClientRect();
        touchOffsetX = touch.clientX - cardRect.left;
        touchOffsetY = touch.clientY - cardRect.top;

        touchStartTimeout = setTimeout(() => {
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

            if (targetZone) move(touchStartData.idx, touchStartData.zone, targetZone);
        }

        touchDraggingCard = null;
        touchDragging = false;
        touchStartData = null;
    }

    document.addEventListener('touchmove', handleTouchMove, { passive: false, signal });
    document.addEventListener('touchend', handleTouchEnd, { passive: false, signal });
    document.addEventListener('touchcancel', handleTouchEnd, { passive: false, signal });

    function bindCardDrag(el) {
        el.querySelectorAll('[draggable]').forEach(card => {
            card.addEventListener('dragstart', e => {
                e.dataTransfer.setData('text/plain', JSON.stringify({ idx: +card.dataset.idx, zone: card.dataset.zone }));
                e.dataTransfer.effectAllowed = 'move';
                setTimeout(() => card.classList.add('vec-dragging'), 0);
            });
            card.addEventListener('dragend', () => card.classList.remove('vec-dragging'));

            card.addEventListener('touchstart', (e) => handleTouchStart(e, card), { passive: false });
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
            move(data.idx, data.zone, zone);
        });
    }

    function drawCards(el, list, zone) {
        if (!el) return;
        el.innerHTML = list.map((v, i) => makeCardHTML(v, i, zone)).join('');
        el.querySelectorAll('.vec-remove').forEach(btn => btn.addEventListener('click', () => {
            list.splice(+btn.dataset.idx, 1);
            showVehicles();
            formChanged();
        }));
        bindCardDrag(el);
    }

    showVehicles = () => {
        drawCards(vehicleCardsEl, vehicles, 'include');
        drawCards(excludedVehicleCardsEl, excludedVehicles, 'exclude');
        const atLimit = vehicles.length >= MAX_VEHICLES;
        if (addVehicleBtn) addVehicleBtn.style.display = atLimit ? 'none' : 'flex';
        if (brandLimitNote) brandLimitNote.textContent = atLimit ? 'Omejitev dosežena (3).' : vehicles.length > 0 ? `Dodano: ${vehicles.length}/${MAX_VEHICLES}` : '';
        if (excludedVehiclesSection) {
            excludedVehiclesSection.style.display = (vehicles.length > 0 || excludedVehicles.length > 0) ? 'block' : 'none';
        }
        vehicleCardsEl?.classList.toggle('vec-drop-target-visible', vehicles.length === 0 && excludedVehicles.length > 0);
    };

    if (vehicleCardsEl) setupDropZone(vehicleCardsEl, 'include');
    if (excludedVehicleCardsEl) setupDropZone(excludedVehicleCardsEl, 'exclude');
}
