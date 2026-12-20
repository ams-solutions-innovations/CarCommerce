import { supabase } from '../lib/supabase.js';
import { makesMatch } from './advancedSearchFilters.js';

// Badges describe the active inventory in the category, before user filters.
// Never extrapolate totals from a page of results or an incomplete response.
export async function showBrandInventory(select, category) {
    const first = select.options[0];
    try {
        const { data, count, error } = await supabase.from('listings')
            .select('brand,category:data->>category,entry:data->>entryType', { count: 'exact' })
            .eq('platform', 'avto').eq('status', 'active').eq('item_type', 'vehicle')
            .limit(1000);
        if (error || !data || count !== data.length || !select.isConnected || first !== select.options[0]) return;
        const totals = new Map();
        for (const row of data) {
            if (!row.brand || (row.category || 'avto') !== category || row.entry === 'auction') continue;
            totals.set(row.brand, (totals.get(row.brand) || 0) + 1);
        }
        for (const option of select.options) {
            if (!option.value || option.disabled) continue;
            let total = 0;
            for (const [brand, n] of totals) if (makesMatch(brand, option.value)) total += n;
            if (total) option.dataset.count = total.toLocaleString('sl-SI');
        }
        select._syncCustomSelect?.();
    } catch {
        // Search remains usable when inventory is unavailable.
    }
}
