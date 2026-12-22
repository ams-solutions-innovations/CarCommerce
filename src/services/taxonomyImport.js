// Checks a spreadsheet of vehicles and works out what it would change.
import { trimOf } from '../data/catalogMerge.js';

const ALLOWED_FUEL_TYPES    = ['Petrol','Diesel','Electric','Hybrid','Plug-in Hybrid','LPG','CNG','Hydrogen','Steam'];
const ALLOWED_ENGINE_TYPES  = ['4-stroke','2-stroke','Electric','Rotary'];
const ALLOWED_ENGINE_CONFIGS = ['Single','Parallel Twin','V-Twin','Triple','Inline-4','Boxer','V4'];
const ALLOWED_MOTO_STROKE     = ['2T','4T','Električni','Wankel'];
const ALLOWED_MOTO_DRIVETRAIN = ['veriga','zobati jermen','jekleni jermen','kardan'];

function validateTrimSpecs(row, rowLabel) {
    const errs = [];
    const specs = {};
    const navCat = (row.category || '').toLowerCase();
    if (navCat === 'plovila') {
        if (row.vrsta) specs.vrsta = String(row.vrsta);
        if (row.kategorija) specs.kategorija = String(row.kategorija);
        return { valid: true, specs, errors: errs };
    }
    if (navCat === 'izvenkrmni') {
        if (row.horsepower_km !== '' && row.horsepower_km != null) {
            const km = parseInt(row.horsepower_km, 10);
            if (isNaN(km) || km < 1 || km > 2000) errs.push(`${rowLabel}: KM "${row.horsepower_km}" mora biti celo število 1–2000 (ali prazno)`);
            else specs.horsepower_km = km;
        }
        return { valid: errs.length === 0, specs, errors: errs };
    }
    if ((row.category || '').toLowerCase() === 'moto') {
        if (row.displacement_cc !== '' && row.displacement_cc != null) {
            const cc = parseInt(row.displacement_cc, 10);
            if (isNaN(cc) || cc < 20 || cc > 3000) errs.push(`${rowLabel}: prostornina "${row.displacement_cc}" mora biti 20–3000`);
            else specs.displacement_cc = cc;
        }
        if (row.stroke) { if (!ALLOWED_MOTO_STROKE.includes(row.stroke)) errs.push(`${rowLabel}: takt "${row.stroke}" ni veljaven`); else specs.stroke = row.stroke; }
        if (row.drivetrain) { if (!ALLOWED_MOTO_DRIVETRAIN.includes(row.drivetrain)) errs.push(`${rowLabel}: prenos "${row.drivetrain}" ni veljaven`); else specs.drivetrain = row.drivetrain; }
        if (row.engine_type) specs.engine_type = String(row.engine_type);
        if (row.engine_code) specs.engine_code = String(row.engine_code);
        if (row.cylinders) specs.cylinders = String(row.cylinders);
        if (row.cylinder_layout) specs.cylinder_layout = String(row.cylinder_layout);
        if (row.sub_type) specs.sub_type = String(row.sub_type);
        return { valid: errs.length === 0, specs, errors: errs };
    }
    if (row.engine_capacity_cc !== '' && row.engine_capacity_cc != null) {
        const cc = parseInt(row.engine_capacity_cc, 10);
        if (isNaN(cc) || cc < 50 || cc > 10000) errs.push(`${rowLabel}: engine_capacity_cc must be 50–10000`);
        else specs.engine_capacity_cc = cc;
    }
    if (row.fuel_type) { if (!ALLOWED_FUEL_TYPES.includes(row.fuel_type)) errs.push(`${rowLabel}: fuel_type "${row.fuel_type}" not allowed`); else specs.fuel_type = row.fuel_type; }
    const parseC = (val, label) => { if (val === '' || val == null) return null; const f = parseFloat(val); if (isNaN(f) || f < 0.1 || f > 99.9) { errs.push(`${rowLabel}: ${label} must be 0.1–99.9`); return undefined; } return f; };
    ['fuel_consumption_city','fuel_consumption_highway','fuel_consumption_combined','fuel_consumption'].forEach(k => { const v = parseC(row[k], k); if (v !== undefined && v !== null) specs[k] = v; });
    if (row.electric_range_km !== '' && row.electric_range_km != null) { const r = parseInt(row.electric_range_km, 10); if (isNaN(r) || r < 1 || r > 2000) errs.push(`${rowLabel}: electric_range_km must be 1–2000`); else specs.electric_range_km = r; }
    if (row.engine_type) { if (!ALLOWED_ENGINE_TYPES.includes(row.engine_type)) errs.push(`${rowLabel}: engine_type not allowed`); else specs.engine_type = row.engine_type; }
    if (row.engine_configuration) { if (!ALLOWED_ENGINE_CONFIGS.includes(row.engine_configuration)) errs.push(`${rowLabel}: engine_configuration not allowed`); else specs.engine_configuration = row.engine_configuration; }
    if (row.capacity) { if (String(row.capacity).length > 20) errs.push(`${rowLabel}: capacity exceeds 20 chars`); else specs.capacity = String(row.capacity); }
    return { valid: errs.length === 0, specs, errors: errs };
}

export const IMPORT_CATEGORIES = ['avto', 'moto', 'gospodarska', 'prosti_cas', 'plovila', 'izvenkrmni'];

const normalize = value => value.toLowerCase().trim();
export const categoryOf = row => String(row.category || 'avto').trim().toLowerCase().replace('-', '_');

/** What an import would change, given the current lists by category. */
export function planTaxonomyImport(rows, catalogs) {
    const plan = { entries: new Map(), brands: 0, models: 0, variants: 0, skipped: 0, errors: [] };
    const find = (names, wanted) => names.find(name => normalize(name) === normalize(wanted));
    const work = structuredClone(catalogs);
    rows.forEach((row, index) => {
        const label = `Vrstica ${index + 1}`;
        const category = categoryOf(row);
        if (!IMPORT_CATEGORIES.includes(category) || !work[category]) { plan.errors.push(`${label}: neznana kategorija "${category}"`); return; }
        const brandName = String(row.brand || '').trim(), modelName = String(row.model || '').trim();
        const variantName = String(row.variant || '').trim();
        if (!brandName) { plan.errors.push(`${label}: manjka znamka`); return; }
        if (variantName && !modelName) { plan.errors.push(`${label}: različica nima modela`); return; }
        if (brandName.length > 80 || modelName.length > 120 || variantName.length > 160) { plan.errors.push(`${label}: ime je predolgo`); return; }
        const { valid, specs, errors } = validateTrimSpecs({ ...row, category }, `${label} (${[brandName, modelName, variantName].filter(Boolean).join(' / ')})`);
        plan.errors.push(...errors);
        if (!valid) return;

        const list = work[category];
        if (!plan.entries.has(category)) plan.entries.set(category, new Map());
        const add = (brand, model = '', variant = '', values = {}) => {
            const key = JSON.stringify([brand, model, variant]);
            plan.entries.get(category).set(key, [brand, model, variant, values, false]);
        };
        let changed = false;
        const brand = find(Object.keys(list), brandName) || brandName;
        if (!Object.hasOwn(list, brand)) { list[brand] = {}; add(brand); plan.brands++; changed = true; }
        if (modelName) {
            const model = find(Object.keys(list[brand]), modelName) || modelName;
            const isNew = !Object.hasOwn(list[brand], model);
            const type = row.vrsta || null, group = category === 'plovila' ? row.kategorija || null : null;
            if (isNew) list[brand][model] = category === 'avto' ? [] : { type: null, variants: [] };
            const current = list[brand][model];
            const retyped = category !== 'avto' && ((type && type !== current.type) || (group && group !== current.category));
            if (retyped) { if (type) current.type = type; if (group) current.category = group; }
            if (isNew || retyped) {
                add(brand, model, '', category === 'avto' ? {} : { ...(current.type && { type: current.type }), ...(current.category && { category: current.category }) });
                if (isNew) plan.models++;
                changed = true;
            }
            if (variantName) {
                const variants = Array.isArray(current) ? current : (current.variants ||= []);
                const at = variants.findIndex(v => normalize(trimOf(v)) === normalize(variantName));
                const old = at < 0 ? null : typeof variants[at] === 'string' ? { trim: variants[at] } : variants[at];
                const { vrsta: _type, kategorija: _group, ...values } = specs;
                const next = { ...old, ...values, trim: old?.trim || variantName };
                if (!old || Object.keys(values).some(key => old[key] !== values[key])) {
                    if (old) variants[at] = next; else variants.push(next);
                    add(brand, model, next.trim, next);
                    plan.variants++;
                    changed = true;
                }
            }
        }
        if (!changed) plan.skipped++;
    });
    return plan;
}
