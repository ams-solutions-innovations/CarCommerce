import { supabase } from '../lib/supabase.js';
import { makesMatch } from './advancedSearchFilters.js';

// Totals describe active vehicles for sale in the category, before user filters.
export async function showBrandInventory(select, category) {
    const first = select.options[0];
    try {
        const { data, error } = await supabase.rpc('avto_brand_inventory', { p_category: category });
        if (error || !data || Array.isArray(data) || !select.isConnected || first !== select.options[0]) return;
        const counts = Object.entries(data).filter(([, n]) => Number.isSafeInteger(n) && n > 0);
        if (!counts.length) return;
        for (const option of select.options) {
            if (!option.value || option.disabled) continue;
            let total = 0;
            for (const [brand, n] of counts) if (makesMatch(brand, option.value)) total += n;
            if (total) option.dataset.count = total.toLocaleString('sl-SI', { useGrouping: 'always' });
        }
        select._syncCustomSelect?.();
    } catch {
        // Search remains usable when inventory is unavailable.
    }
}
