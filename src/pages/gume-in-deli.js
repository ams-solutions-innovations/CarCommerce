// ═══════════════════════════════════════════════════════════════════════════════
// Boat equipment on MojaNavtika: sellers' listings and the shops' price list in one
// search. CarCommerce has its own page for tyres and parts (parts.autohub.js).
// ═══════════════════════════════════════════════════════════════════════════════
import { t } from '../core/i18n.js';
import { loadCatalog } from '../data/brandFiles.js';
import { getPartGroups, getPartTypes } from '../data/partTypes.js';
import { brandOptionsHtml } from '../data/popularBrands.js';
import { askingPrice, coverFirst } from '../lib/listingDisplay.js';
import { navigateTo } from '../router.js';
import { compactCode, getCatalogProducts, getLowestPrice } from '../services/catalogService.js';
import { getPartsListings } from '../services/listingService.js';
import { countLabel } from '../utils/countLabels.js';
import { initCustomSelects } from '../utils/customSelect.js';
import { mapError } from '../utils/errorMap.js';
import { escHtml } from '../utils/escHtml.js';
import { parseFormattedNumber, setupNumericFormatter } from '../utils/inputFormatters.js';
import { conditionLabel, conditionOf, formatPrice, priceLabel } from '../utils/listingFacts.js';
import { filterPill, initFilterSheet } from '../utils/resultFilters.js';
import { renderError, renderLoading } from '../utils/uiState.js';

const CATEGORY = 'colni';
const GROUPS = getPartGroups(CATEGORY);
const CONDITIONS = ['Novo', 'Rabljeno'];

// The address holds the search, so that links, reload and Back from a listing agree.
const FILTERS = ['partGroup', 'partType', 'brand', 'oem', 'priceFrom', 'priceTo', 'condition', 'source', 'sort'];
let filters = {};
let items = [];
let brands = [];
let failed = null;

export async function initGumeInDeliPage() {
    const root = document.getElementById('gd-root');
    if (!root) return;
    const params = new URLSearchParams(window.location.search);
    filters = Object.fromEntries(FILTERS.map(name => [name, params.get(name) || '']));
    if (FILTERS.some(name => params.has(name))) await openResults(root);
    else openSearchForm(root);
}

const plain = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const brandOptions = selected => brandOptionsHtml(brands, 'oprema_navtika', { selected, emptyLabel: t('all_brands', 'Vse znamke') });
const options = (list, selected) => list.map(({ value, label }) => `<option value="${value}" ${selected === value ? 'selected' : ''}>${escHtml(label)}</option>`).join('');

const typeOptions = () => `<option value="">${t('gd_all_types', 'Vse vrste')}</option>${options(getPartTypes(CATEGORY, filters.partGroup), filters.partType)}`;

// ── Search form ───────────────────────────────────────────────────────────────
function openSearchForm(root) {
    root.innerHTML = `
        <div class="search-box-container" style="margin-top:2rem;margin-bottom:4rem;">
            <form id="navOpremaForm" class="search-box compact glass-card main-search-card card-squircle">
                <style>
                    #navOpremaForm .nh-row { display:flex; gap:1rem; align-items:flex-end; margin-bottom:1.25rem; flex-wrap:wrap; }
                    #navOpremaForm .nh-field { display:flex; flex-direction:column; gap:0.35rem; flex:1; min-width:140px; }
                    #navOpremaForm .nh-field label { font-size:0.78rem; font-weight:600; color:var(--text-muted,#64748b); letter-spacing:0.02em; text-align:center; width:100%; }
                    #navOpremaForm .nh-section-label { font-size:0.78rem; font-weight:600; color:var(--text-muted,#64748b); letter-spacing:0.02em; text-align:center; margin-bottom:0.6rem; text-transform:uppercase; }
                    #navOpremaForm .nh-actions { display:flex; gap:1rem; align-items:center; justify-content:center; margin-top:0.75rem; flex-wrap:wrap; }
                    @media (max-width:600px) {
                        #navOpremaForm .nh-row { flex-direction:column; align-items:stretch; }
                        #navOpremaForm .pill-select-wrapper { width: 100% !important; }
                    }
                </style>
                <div style="display:flex;align-items:center;gap:0.6rem;margin-bottom:1.25rem;">
                    <i data-lucide="anchor" style="width:20px;height:20px;color:var(--color-primary,#2563eb);flex-shrink:0;"></i>
                    <h1 style="font-size:1rem;font-weight:700;margin:0;">${t('cat_boat_equipment', 'Oprema za plovila')}</h1>
                </div>
                <div style="margin-bottom:1.25rem;">
                    <div class="nh-section-label" id="navCatLabel">Vrsta opreme</div>
                    <div class="nav-oprema-cat-grid" role="group" aria-labelledby="navCatLabel">
                        ${GROUPS.map(({ value, label, icon }) => `
                            <button type="button" class="nav-oprema-cat-btn" data-cat="${value}" aria-pressed="false">
                                <i data-lucide="${icon}" style="width:26px;height:26px;margin-bottom:0.3rem;"></i>
                                <span>${label}</span>
                            </button>`).join('')}
                    </div>
                </div>
                <div class="nh-row">
                    <div class="nh-field">
                        <label for="navBrand">${t('form_make', 'Znamka')}</label>
                        <div class="pill-select-wrapper"><select id="navBrand" name="brand" class="pill-input">${brandOptions('')}</select></div>
                    </div>
                    <div class="nh-field">
                        <label for="navPriceFrom">${t('gd_price_from', 'Cena od')} (€)</label>
                        <input type="number" id="navPriceFrom" name="priceFrom" class="pill-input" placeholder="0 €" min="0" inputmode="numeric">
                    </div>
                    <div class="nh-field">
                        <label for="navPriceTo">${t('gd_price_to', 'Cena do')} (€)</label>
                        <input type="number" id="navPriceTo" name="priceTo" class="pill-input" placeholder="${t('gd_no_limit', 'Brez omejitve')}" min="0" inputmode="numeric">
                    </div>
                </div>
                <div class="nh-actions">
                    <button type="reset" class="pill-btn secondary" style="flex:1;min-width:140px;max-width:220px;justify-content:center;gap:0.4rem;">
                        <i data-lucide="refresh-cw" style="width:16px;height:16px;"></i> ${t('sidebar_reset', 'Ponastavi')}
                    </button>
                    <button type="submit" class="pill-btn primary search-submit-btn" id="navOpremaSearch" style="flex:1;min-width:140px;max-width:340px;justify-content:center;gap:0.5rem;">
                        <i data-lucide="search" style="width:16px;height:16px;"></i> Išči opremo
                    </button>
                </div>
            </form>
        </div>`;
    window.lucide?.createIcons();
    initCustomSelects();

    const form = root.querySelector('form');
    const brand = form.elements.brand;
    const tiles = [...form.querySelectorAll('.nav-oprema-cat-btn')];
    const choose = chosen => tiles.forEach(tile => {
        tile.classList.toggle('active', tile === chosen);
        tile.setAttribute('aria-pressed', String(tile === chosen));
    });
    tiles.forEach(tile => tile.addEventListener('click', () => choose(tile.classList.contains('active') ? null : tile)));

    loadCatalog('oprema_navtika').then(list => {
        brands = list;
        brand.innerHTML = brandOptions('');
        brand._syncCustomSelect?.();
    }).catch(() => {}); // the search works without the list

    form.addEventListener('reset', () => {
        choose(null);
        setTimeout(() => brand._syncCustomSelect?.()); // the values change after this event
    });
    form.addEventListener('submit', event => {
        event.preventDefault();
        const search = new URLSearchParams({ partGroup: tiles.find(tile => tile.classList.contains('active'))?.dataset.cat || '' });
        for (const [name, value] of new FormData(form)) if (value) search.set(name, value);
        navigateTo(`/gume-in-deli?${search}`);
    });
}

// ── Results ───────────────────────────────────────────────────────────────────
async function openResults(root) {
    items = [];
    root.innerHTML = `
        <div class="oglasi-layout">
            <aside class="oglasi-sidebar">
                <div class="mobile-sheet-header">
                    <span class="mobile-sheet-title">${t('sidebar_filters_title', 'Filtri')}</span>
                    <button type="button" class="mobile-sheet-close" id="filterSheetClose" aria-label="Zapri filtre"><i data-lucide="x"></i></button>
                </div>
                <div class="oglasi-sidebar-card glass-card" id="gdFilters"></div>
                <div class="mobile-filter-footer">
                    <button type="button" class="mobile-filter-footer-apply" id="filterSheetApply">Prikaži rezultate</button>
                </div>
            </aside>
            <div class="mobile-sheet-backdrop" id="filterSheetBackdrop"></div>
            <main class="oglasi-main">
                <div class="results-header">
                    <h1>${t('cat_boat_equipment', 'Oprema za plovila')}</h1>
                    <button type="button" id="mobileFilterToggle" class="mobile-filter-toggle" aria-haspopup="dialog">
                        <i data-lucide="sliders-horizontal"></i> <span>${t('sidebar_filters_title', 'Filtri')}</span>
                    </button>
                    <div class="sort-wrap">
                        <span class="sort-label">Razvrsti:</span>
                        <div class="pill-select-wrapper">
                            <select class="pill-input" id="gdSort" aria-label="Razvrsti" data-no-search="true">
                                ${options([{ value: '', label: 'Priporočeno' }, { value: 'price-asc', label: 'Najnižja cena' }, { value: 'price-desc', label: 'Najvišja cena' }, { value: 'newest', label: 'Najnovejše' }], filters.sort)}
                            </select>
                        </div>
                    </div>
                </div>
                <div class="gd-results-header">
                    <div class="gd-source-toggle" id="gdSource">
                        ${[['', t('gd_source_all', 'Vse')], ['peer', t('all_listings', 'Vsi oglasi')], ['catalog', t('gd_source_catalog', 'Cenik trgovin')]]
        .map(([source, label]) => `<button type="button" class="gd-source-btn" data-source="${source}">${label} <span></span></button>`).join('')}
                    </div>
                    <span class="gd-count" id="gdCount" aria-live="polite"></span>
                </div>
                <div class="sidebar-active-pills" id="activeExtraFilters"></div>
                <div id="gdLoadError"></div>
                <div class="gd-results-grid" id="gdResults"></div>
            </main>
        </div>`;
    renderFilters();
    initFilterSheet();
    document.getElementById('gdSort').addEventListener('change', event => change({ sort: event.target.value }));
    document.getElementById('gdSource').addEventListener('click', event => {
        const button = event.target.closest('[data-source]');
        if (button) change({ source: button.dataset.source });
    });
    await loadItems();
}

async function loadItems() {
    const grid = document.getElementById('gdResults');
    const notice = document.getElementById('gdLoadError');
    notice.innerHTML = '';
    renderLoading(grid);
    // One source may be unavailable without hiding the other.
    const [listings, products, list] = await Promise.allSettled([
        getPartsListings(), getCatalogProducts({ vehicleCategory: CATEGORY }), loadCatalog('oprema_navtika'),
    ]);
    if (!grid.isConnected) return;
    items = [...(listings.value || []).map(fromListing), ...(products.value || []).map(fromProduct)];
    failed = listings.reason || products.reason || null;
    // Sellers type the brand themselves, so the list alone does not cover every listing.
    const names = new Map();
    for (const name of [...(list.value || []), ...items.map(({ brand }) => brand)]) if (name && !names.has(plain(name))) names.set(plain(name), name);
    brands = [...names.values()];
    renderFilters();
    showResults();
    if (failed) {
        console.error('[Equipment]', failed);
        renderError(notice, { mapped: mapError(failed), onRetry: loadItems });
    }
}

const fromListing = listing => ({
    source: 'peer',
    href: `/oglas?id=${encodeURIComponent(listing.id)}`,
    title: listing.title,
    image: coverFirst(listing)[0],
    brand: listing.brand,
    partGroup: listing.partGroup,
    partType: listing.partType,
    details: [listing.brand, listing.partTypeLabel, listing.oemNumber],
    oem: listing.oemNumber,
    condition: conditionOf(listing),
    price: askingPrice(listing),
    date: listing.createdAt?.toMillis?.() || 0,
    badge: conditionLabel(listing),
    priceText: priceLabel(listing),
    note: listing.location?.region,
});

function fromProduct(product) {
    const { partGroup, partType, oemNumber, condition } = product.attributes;
    const price = getLowestPrice(product) || 0;
    return {
        source: 'catalog',
        href: `/katalog?id=${encodeURIComponent(product.id)}`,
        title: product.title,
        image: product.imageUrl,
        brand: product.brand,
        partGroup,
        partType,
        details: [product.brand, oemNumber],
        oem: oemNumber,
        condition: conditionOf({ condition }) || 'Novo',
        price,
        date: Date.parse(product.created_at) || 0,
        badge: t('gd_source_catalog', 'Cenik trgovin'),
        priceText: price ? t('gd_from_price', { price: price.toLocaleString('sl-SI', { useGrouping: 'always', minimumFractionDigits: Number.isInteger(price) ? 0 : 2 }) }) : '',
        note: countLabel(product.offers.length, 'offers'),
    };
}

/** Writes the changed filters to the address and shows what matches them. */
function change(changes) {
    Object.assign(filters, changes);
    // The group stays even when empty: without it the page would open the search form.
    const search = new URLSearchParams(Object.entries(filters).filter(([name, value]) => value || name === 'partGroup'));
    history.replaceState(history.state, '', `${window.location.pathname}?${search}`);
    showResults();
}

function renderFilters() {
    const box = document.getElementById('gdFilters');
    const chosen = filters.condition.split(',');
    const price = name => (Number(filters[name]) > 0 ? formatPrice(Number(filters[name])) : '');
    box.innerHTML = `
        <div class="gd-filter-header">
            <h3>${t('sidebar_filters_title', 'Filtri')}</h3>
            <button type="button" id="gdReset" class="gd-reset">${t('sidebar_reset', 'Ponastavi')}</button>
        </div>
        <div class="gd-filter-group">
            <label class="gd-flabel" for="fGroup">${t('gd_part_group', 'Sklop')}</label>
            <select class="glass-select" id="fGroup"><option value="">${t('gd_all_groups', 'Vsi sklopi')}</option>${options(GROUPS, filters.partGroup)}</select>
        </div>
        <div class="gd-filter-group">
            <label class="gd-flabel" for="fType">Vrsta opreme</label>
            <select class="glass-select" id="fType" ${filters.partGroup ? '' : 'disabled'}>${typeOptions()}</select>
        </div>
        <div class="gd-filter-group">
            <label class="gd-flabel" for="fPartBrand">${t('gd_part_brand', 'Znamka / proizvajalec')}</label>
            <select class="glass-select" id="fPartBrand">${brandOptions(filters.brand)}</select>
        </div>
        <div class="gd-filter-group">
            <label class="gd-flabel" for="fOemText">${t('gd_oem_number', 'OEM številka')}</label>
            <input type="text" class="pill-input" id="fOemText" value="${escHtml(filters.oem)}" placeholder="npr. 4XE-45728-00">
        </div>
        <div class="gd-filter-group">
            <span class="gd-flabel">${t('gd_price', 'Cena (€)')}</span>
            <div class="gd-dim-row">
                <input type="text" inputmode="numeric" class="pill-input" id="fPriceFrom" value="${price('priceFrom')}" placeholder="${t('gd_from', 'od')}" aria-label="${t('gd_price_from', 'Cena od')}">
                <input type="text" inputmode="numeric" class="pill-input" id="fPriceTo" value="${price('priceTo')}" placeholder="${t('gd_to', 'do')}" aria-label="${t('gd_price_to', 'Cena do')}">
            </div>
        </div>
        <div class="gd-filter-group" role="group" aria-label="${t('cl_condition', 'Stanje')}">
            <span class="gd-flabel">${t('cl_condition', 'Stanje')}</span>
            <div class="adv-chip-group gd-chips">
                ${CONDITIONS.map(value => `<label class="adv-chip ${chosen.includes(value) ? 'checked' : ''}"><input type="checkbox" value="${value}" ${chosen.includes(value) ? 'checked' : ''}> ${conditionLabel({ condition: value })}</label>`).join('')}
            </div>
        </div>`;
    window.lucide?.createIcons();
    initCustomSelects();

    const on = (id, event, changes) => box.querySelector(id).addEventListener(event, ({ target }) => change(changes(target)));
    box.querySelector('#fGroup').addEventListener('change', ({ target }) => {
        change({ partGroup: target.value, partType: '' }); // types belong to a group
        const type = box.querySelector('#fType');
        type.innerHTML = typeOptions();
        type.disabled = !target.value;
        type._syncCustomSelect?.();
    });
    on('#fType', 'change', ({ value }) => ({ partType: value }));
    on('#fPartBrand', 'change', ({ value }) => ({ brand: value }));
    on('#fOemText', 'input', ({ value }) => ({ oem: value.trim() }));
    for (const [id, name] of [['#fPriceFrom', 'priceFrom'], ['#fPriceTo', 'priceTo']]) {
        setupNumericFormatter(box.querySelector(id));
        on(id, 'input', ({ value }) => ({ [name]: String(parseFormattedNumber(value) || '') }));
    }
    const conditions = [...box.querySelectorAll('.gd-chips input')];
    conditions.forEach(input => input.addEventListener('change', () => {
        input.closest('.adv-chip').classList.toggle('checked', input.checked);
        change({ condition: conditions.filter(({ checked }) => checked).map(({ value }) => value).join(',') });
    }));
    box.querySelector('#gdReset').addEventListener('click', reset);
}

function reset() {
    change(Object.fromEntries(FILTERS.filter(name => !['source', 'sort'].includes(name)).map(name => [name, ''])));
    renderFilters();
}

function matches(item) {
    const { partGroup, partType, brand, oem, condition } = filters;
    const [priceFrom, priceTo] = [Number(filters.priceFrom), Number(filters.priceTo)];
    if (partGroup && item.partGroup !== partGroup) return false;
    if (partType && item.partType !== partType) return false;
    if (brand && !plain(item.brand).includes(plain(brand))) return false;
    if (oem && !compactCode(item.oem).includes(compactCode(oem))) return false;
    if (condition && !condition.split(',').includes(item.condition)) return false;
    // An item without a price is in no price range.
    if ((priceFrom > 0 || priceTo > 0) && !item.price) return false;
    return !(priceFrom > 0 && item.price < priceFrom) && !(priceTo > 0 && item.price > priceTo);
}

const ORDERS = {
    // Items without a price come last either way.
    'price-asc': (a, b) => !a.price - !b.price || a.price - b.price,
    'price-desc': (a, b) => !a.price - !b.price || b.price - a.price,
    newest: (a, b) => b.date - a.date,
};

function showResults() {
    const found = items.filter(matches);
    const shown = found.filter(({ source }) => !filters.source || source === filters.source);
    if (ORDERS[filters.sort]) shown.sort(ORDERS[filters.sort]);

    document.getElementById('gdCount').textContent = countLabel(shown.length, 'results');
    document.querySelectorAll('#gdSource [data-source]').forEach(button => {
        const { source } = button.dataset;
        button.classList.toggle('active', source === filters.source);
        button.setAttribute('aria-pressed', String(source === filters.source));
        button.querySelector('span').textContent = source ? found.filter(item => item.source === source).length : found.length;
    });
    document.getElementById('activeExtraFilters').replaceChildren(...chosenFilters().map(([label, changes]) => filterPill(label, () => {
        change(changes);
        renderFilters();
    })));

    const grid = document.getElementById('gdResults');
    grid.innerHTML = shown.map(card).join('');
    if (!shown.length && !failed) {
        grid.innerHTML = `
            <div class="gd-empty">
                <i data-lucide="search-x"></i>
                <h3>${t('gd_no_results', 'Ni zadetkov.')}</h3>
                <p>Odstranite katerega od filtrov ali poskusite z drugo vrsto opreme.</p>
                <button type="button" class="pill-btn secondary">Počisti filtre</button>
            </div>`;
        grid.querySelector('button').addEventListener('click', reset);
    }
    window.lucide?.createIcons();
}

/** [label, what changes when it is removed] */
function chosenFilters() {
    const { partGroup, partType, brand, oem, priceFrom, priceTo, condition } = filters;
    const name = (list, value) => list.find(entry => entry.value === value)?.label || value;
    const conditions = condition.split(',').filter(Boolean);
    return [
        partGroup && [name(GROUPS, partGroup), { partGroup: '', partType: '' }],
        partType && [name(getPartTypes(CATEGORY, partGroup), partType), { partType: '' }],
        brand && [brand, { brand: '' }],
        oem && [`OEM ${oem}`, { oem: '' }],
        Number(priceFrom) > 0 && [`${t('gd_from', 'od')} ${formatPrice(Number(priceFrom))}`, { priceFrom: '' }],
        Number(priceTo) > 0 && [`${t('gd_to', 'do')} ${formatPrice(Number(priceTo))}`, { priceTo: '' }],
        ...conditions.map(value => [conditionLabel({ condition: value }), { condition: conditions.filter(other => other !== value).join(',') }]),
    ].filter(Boolean);
}

const card = item => `
    <a href="${item.href}" class="gd-card">
        <div class="gd-card-img">
            ${item.image ? `<img src="${escHtml(item.image)}" alt="" loading="lazy">` : '<i data-lucide="wrench"></i>'}
            ${item.badge ? `<span class="gd-badge gd-badge--${item.source}">${escHtml(item.badge)}</span>` : ''}
        </div>
        <div class="gd-card-body">
            <div class="gd-card-title">${escHtml(item.title)}</div>
            <div class="gd-card-sub">${escHtml(item.details.filter(Boolean).join(' · '))}</div>
            <div class="gd-card-foot">
                <span class="gd-card-price">${escHtml(item.priceText)}</span>
                ${item.note ? `<span class="gd-card-loc">${item.source === 'peer' ? '<i data-lucide="map-pin"></i> ' : ''}${escHtml(item.note)}</span>` : ''}
            </div>
        </div>
    </a>`;
