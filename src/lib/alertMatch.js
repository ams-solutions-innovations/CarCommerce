// E-mail alerts: which listings a saved search finds, by the rules of the results
// page (/oglasi). The API runs a built copy of this, server/src/search/matcher.gen.ts:
// after a change here or in anything it imports, run `npm run build:matcher`.
import { matchesVehicleOffer, normalizeSearchParams } from '../services/advancedSearchFilters.js';
import { normalizeListingRow } from './listingRow.js';

// The order, the open form, one seller and rentals are not part of an alert.
const NOT_KEPT = ['sort', 'advanced', 'seller', 'najem', 'id', 'mode', 'sub', 'searchType', 'odjavaObvestila'];
// These say how to search, not what for.
const NOT_FILTERS = new Set(['cat', 'vtype', 'showNoPrice', 'includeCallForPrice']);

function alertParams(query) {
    const params = normalizeSearchParams(new URLSearchParams(query));
    for (const key of NOT_KEPT) params.delete(key);
    return params;
}

/** The search as it is kept. */
export const alertQuery = query => alertParams(query).toString();

/** Whether the search narrows anything. Without that, every new listing would be sent. */
export const hasAlertFilter = query =>
    [...alertParams(query)].some(([key, value]) => !NOT_FILTERS.has(key) && value !== '' && value !== '[]');

/** Reads the search once and answers for any number of listing rows. */
export function alertMatcher(query) {
    const params = alertParams(query);
    return row => matchesVehicleOffer(normalizeListingRow(row), params);
}
