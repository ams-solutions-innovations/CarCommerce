// Paywall — Carcommerce
// The pilot has no checkout. Keep the existing quota reminder informational.
import { openModal } from './modal.js';
import { key } from '../config/storageKeys.js';

// Default free-tier limit. Overridable (e.g. by admin/site-settings) via a
// platform-scoped localStorage key, so the number isn't hard-baked.
const DEFAULT_FREE_LIMIT = 5;

/** Resolve the active free-tier active-listing limit. */
export function getListingLimit() {
    try {
        const override = Number(localStorage.getItem(key('listing_limit')));
        if (Number.isFinite(override) && override > 0) return override;
    } catch { /* ignore */ }
    return DEFAULT_FREE_LIMIT;
}

/**
 * Returns true when the user is allowed to proceed; false (and shows the paywall)
 * when the quota is reached.
 * @param {{ used: number }} args  number of active listings the user already has
 * @returns {boolean}
 */
export function enforceListingQuota({ used } = {}) {
    const limit = getListingLimit();
    if (typeof used !== 'number' || used < limit) return true;
    showPaywall({ limit, used });
    return false;
}

export function showPaywall() {
    openModal({
        title: 'Doseženo število brezplačnih oglasov',
        bodyHtml: '<p class="ui-modal__text">Preverite obstoječe oglase in zaključite že prodane. Plačljivi paketi trenutno niso na voljo.</p>',
        actions: [{ labelKey: 'paywall_dismiss', variant: 'ghost' }],
    });
}
