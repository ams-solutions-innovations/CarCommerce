import { supabase } from '../lib/supabase.js';
import { ENV } from '../lib/env.js';
import { PLATFORM } from '../config/platform.js';
import { normalizeListingRow } from './listingService.js';
import { getVehicleSearchInventory } from './vehicleSearchInventory.js';
import { getEquivalentModels, makesMatch, matchesVehicleOffer } from './advancedSearchFilters.js';
import { t } from '../core/i18n.js';

const common = ['make','model','cat','sort','yearFrom','yearTo','priceFrom','priceTo','region','advanced','najem'];
const marine = PLATFORM.id === 'navtika';
const supported = new Set([...common, ...(marine ? ['prodaja','lengthFrom','lengthTo']
    : ['mileageFrom','mileageTo','country','showNoPrice','includeCallForPrice'])]);
const sorts = ['', 'price-asc', 'price-desc', 'year-desc', ...(marine ? ['length-asc'] : ['km-asc','power-desc'])];

// Only delegate filters whose semantics match the database. Specialist filters
// still use the complete inventory, never just the first page of candidates.
function filtersFor(params) {
    if (!sorts.includes(params.get('sort') || '')) return null;
    const filters = {};
    for (const [key,value] of params) {
        if (!supported.has(key) || !value || params.getAll(key).length > 1) return null;
        if (key === 'make' || key === 'model') {
            const values = value.split(',').map(s => s.trim()).filter(Boolean);
            if (!values.length) return null;
            if (marine) filters[key] = values;
            else {
                const aliases = ['BMW','BMW Motorrad','VW','Volkswagen'];
                const names = key === 'model' ? values.flatMap(getEquivalentModels)
                    : [...values, ...aliases.filter(name => values.some(v => makesMatch(v,name)))];
                filters[key] = [...new Set(names.map(s => s.toLowerCase()))];
            }
        } else if (/(From|To)$/.test(key)) {
            if (!/^\d{1,9}(\.\d{1,2})?$/.test(value) || (key.startsWith('year') && !Number.isInteger(Number(value)))) return null;
            filters[key] = Number(value);
        } else if (marine && key === 'region' && value === 'Hrvaška') filters.country = 'HR';
        else if (['sort','cat','region','country'].includes(key)) filters[key] = value;
    }
    const rent = params.get('najem') === '1';
    if (!marine || !rent || params.get('prodaja') !== '1') filters.rental = rent;
    if (params.get('showNoPrice') === 'false') filters.unpriced = false;
    else if (params.get('includeCallForPrice') === '1') filters.unpriced = true;
    return filters;
}

export async function searchPage(params, cursor = null, size = 24) {
    const filters = filtersFor(params);
    if (!filters || ENV.useMockData || ENV.supabaseUrl === 'https://placeholder.supabase.co') return null;
    const { data, error } = await supabase.rpc('marketplace_page', {
        p_platform: PLATFORM.id, p_filters: filters, p_cursor: cursor, p_size: size,
    });
    if (error?.code === 'PGRST202' || data?.legacy) return null;
    if (error) throw error;
    if (!Array.isArray(data?.items) || !Number.isInteger(data.total)) throw new Error('Invalid search response');
    return { ...data, items: data.items.map(normalizeListingRow) };
}

export async function countOffers(params, inventory) {
    const page = await searchPage(params, null, 0);
    if (page) return page.total;
    return (inventory ?? await getVehicleSearchInventory()).filter(car => matchesVehicleOffer(car, params)).length;
}

// Scope each response to the current query AND mounted view. Navigating away
// or applying another filter must not let an older response replace new cards.
export function createResultFeed() {
    let revision = 0;
    let refresh;
    return async function search(params, render, fallback) {
        const container = document.getElementById('carListingsContainer');
        if (!container) return;
        const request = ++revision;
        refresh?.abort();
        refresh = new AbortController();
        const signal = refresh.signal;
        const refreshVisible = () => {
            if (container.isConnected && !document.hidden) search(params, render, fallback);
        };
        document.addEventListener('visibilitychange', refreshVisible, { signal });
        window.addEventListener('pageshow', event => { if (event.persisted) refreshVisible(); }, { signal });
        document.addEventListener('beforeRouteChange', () => refresh.abort(), { signal, once: true });
        const current = () => revision === request && container.isConnected;
        document.getElementById('vehicleResultsMore')?.remove();
        const cards = new Map();
        let distribution;
        const more = document.createElement('button');
        more.id = 'vehicleResultsMore';
        more.className = 'ah-pill';
        more.type = 'button';
        more.hidden = true;
        more.textContent = t('search_load_more', 'Naloži več oglasov');
        container.after(more);
        async function load(cursor) {
            if (!current()) return;
            more.disabled = true;
            container.setAttribute('aria-busy','true');
            try {
                const page = params && await searchPage(params, cursor);
                if (!current()) return;
                if (!page) {
                    const inventory = await getVehicleSearchInventory();
                    if (!current()) return;
                    more.remove();
                    fallback(inventory);
                    return;
                }
                for (const item of page.items) cards.set(item.id, item);
                distribution ??= page.distribution;
                render([...cards.values()], page.total, distribution, page.available);
                delete more.dataset.retryInventory;
                more.hidden = !page.next;
                more.textContent = t('search_load_more', 'Naloži več oglasov');
                more.onclick = () => load(page.next);
            } catch {
                if (!current()) return;
                if (!cursor) {
                    const alert = document.createElement('div');
                    alert.setAttribute('role','alert');
                    alert.className = 'ah-search-empty';
                    const heading = document.createElement('h2');
                    heading.textContent = t('search_load_failed', 'Oglasov trenutno ni mogoče naložiti');
                    alert.append(heading);
                    container.replaceChildren(alert);
                }
                more.hidden = false;
                more.dataset.retryInventory = '';
                more.textContent = t('ui_retry', 'Poskusi znova');
                more.onclick = () => load(cursor);
            } finally {
                if (current()) {
                    more.disabled = false;
                    container.removeAttribute('aria-busy');
                }
            }
        }
        await load(null);
    };
}
