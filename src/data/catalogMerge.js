// Applies an administrator's changes (public.vehicle_catalog) to a bundled list.
// Each entry is [brand, model, variant, specs, hidden]. The bundled shapes are:
//   avto                     { Brand: { Model: [variant] } }
//   other vehicles, vessels  { Brand: { Model: { type, category, variants } } }
//   linije                   { Brand: [line] }        (the line is in `model`)
//   izpuhi, oprema           [brand]

export const LIST_CATEGORIES = ['izpuhi', 'oprema', 'oprema_navtika'];

export const trimOf = variant => (typeof variant === 'string' ? variant : variant?.trim) || '';
export const variantsOf = model => (Array.isArray(model) ? model : model?.variants) || [];

export function mergeCatalog(base, entries, category) {
    if (!Array.isArray(entries) || !entries.length) return base;
    // Hidden rows first: a brand can be removed and then rebuilt from other rows.
    const ordered = [...entries.filter(e => e[4]), ...entries.filter(e => !e[4])];

    if (LIST_CATEGORIES.includes(category)) {
        const names = new Set(base);
        for (const [brand, , , , hidden] of ordered) hidden ? names.delete(brand) : names.add(brand);
        return [...names].sort((a, b) => a.localeCompare(b, 'sl'));
    }

    const result = structuredClone(base);
    const own = (object, key) => (Object.hasOwn(object, key) ? object[key] : undefined);
    for (const [brand, model, variant, specs, hidden] of ordered) {
        if (category === 'linije') {
            const lines = own(result, brand) || [];
            if (hidden) {
                const left = model ? lines.filter(line => line !== model) : [];
                if (left.length) result[brand] = left; else delete result[brand];
            } else if (model && !lines.includes(model)) result[brand] = [...lines, model];
            continue;
        }
        if (hidden) {
            const models = own(result, brand);
            if (!models) continue;
            if (!model) delete result[brand];
            else if (!variant) delete models[model];
            else if (Array.isArray(own(models, model))) models[model] = models[model].filter(v => trimOf(v) !== variant);
            else if (own(models, model)) models[model].variants = variantsOf(models[model]).filter(v => trimOf(v) !== variant);
            continue;
        }
        const models = own(result, brand) || (result[brand] = {});
        if (!model) continue;
        if (!own(models, model)) models[model] = category === 'avto' ? [] : { type: null, variants: [] };
        if (!variant) {
            if (category !== 'avto') {
                if (specs?.type) models[model].type = specs.type;
                if (specs?.category) models[model].category = specs.category;
            }
            continue;
        }
        const list = category === 'avto' ? models[model] : (models[model].variants ||= []);
        const at = list.findIndex(v => trimOf(v) === variant);
        const value = { ...specs, trim: variant };
        if (at < 0) list.push(value); else list[at] = value;
    }
    return result;
}
