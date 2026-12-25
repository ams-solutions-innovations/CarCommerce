// ═══════════════════════════════════════════════════════════════════════════════
// Resolve the brands/models JSON file for a given category, per platform.
// Centralized so the home search form and advanced search stay in sync.
//   avto:    avto→global, motor→moto, gospodarska + mehanizacija→gospodarska
//   navtika: vessels→plovila, izvenkrmni_motorji→izvenkrmni
// ═══════════════════════════════════════════════════════════════════════════════

import { PLATFORM } from '../config/platform.js';
import { supabase } from '../lib/supabase.js';
import { mergeCatalog } from './catalogMerge.js';

// Bundled list → category of the administrator's changes (public.vehicle_catalog).
export const CATALOG_FILES = {
    avto: 'brands_models_global', moto: 'brands_models_moto', gospodarska: 'brands_models_gospodarska',
    prosti_cas: 'brands_models_prosti_cas', plovila: 'brands_models_plovila', izvenkrmni: 'brands_models_izvenkrmni',
    izpuhi: 'exhaust_brands', oprema: 'equipment_brands', oprema_navtika: 'equipment_brands_navtika', linije: 'vehicle_lines',
};
const changes = new Map();

/** Rejects if the database does not answer. Kept for the lifetime of the page. */
export function catalogChanges(category) {
    if (!changes.has(category)) {
        const request = Promise.resolve(supabase.rpc('vehicle_catalog_entries', { p_category: category }))
            .then(({ data, error }) => { if (error) throw error; return Array.isArray(data) ? data : []; });
        request.catch(() => changes.delete(category));
        changes.set(category, request);
    }
    return changes.get(category);
}
export const forgetCatalogChanges = category => changes.delete(category);

export async function bundledCatalog(category, options) {
    const response = await fetch(`/json/${CATALOG_FILES[category]}.json`, options);
    if (!response.ok) throw new Error(`Seznama ${CATALOG_FILES[category]} ni mogoče naložiti.`);
    return response.json();
}

/**
 * A bundled list with the administrator's changes. `file` is a path from
 * brandsFileFor() or a category. The bundled list is used alone when the
 * database is slow or unavailable, so a form never waits for it.
 */
export async function loadCatalog(file, options) {
    const name = file.replace(/^.*\/|\.json$/g, '');
    const category = Object.keys(CATALOG_FILES).find(key => key === name || CATALOG_FILES[key] === name);
    const [base, entries] = await Promise.all([
        bundledCatalog(category, options),
        Promise.race([catalogChanges(category), new Promise(resolve => setTimeout(resolve, 2500, []))]).catch(() => []),
    ]);
    return mergeCatalog(base, entries, category);
}

export function brandsFileFor(category) {
    if (PLATFORM.id === 'navtika') {
        if (category === 'izvenkrmni-motorji' || category === 'izvenkrmni_motorji') {
            return 'json/brands_models_izvenkrmni.json';
        }
        // colni, jadrnice, gumenjaki, jet-ski all share the vessel builders list
        return 'json/brands_models_plovila.json';
    }
    // avto platform
    if (category === 'motor' || category === 'moto') return 'json/brands_models_moto.json';
    if (category === 'gospodarska' || category === 'mehanizacija') return 'json/brands_models_gospodarska.json';
    if (category === 'prosti-cas' || category === 'prosti_cas') return 'json/brands_models_prosti_cas.json';
    return 'json/brands_models_global.json';
}
