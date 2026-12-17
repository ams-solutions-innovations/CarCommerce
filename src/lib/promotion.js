const SPONSORED_MAX = 3;

function isActiveBoost(listing) {
    const tier = listing.promotion?.tier;
    if (!tier || tier === 'free') return false;
    const exp = listing.promotion?.expiresAt;
    if (exp == null) return true;
    const ms = exp?.toMillis?.() ?? (typeof exp === 'number' ? exp : null) ?? (typeof exp === 'string' ? new Date(exp).getTime() : null);
    return ms !== null && ms > Date.now();
}

export function sortByPromotion(listings) {
    const sponsored = listings.filter(l => l.promotion?.tier === 'sponsored' && isActiveBoost(l)).slice(0, SPONSORED_MAX);
    const pinned = new Set(sponsored.map(l => l.id));
    const rest = listings
        .filter(l => !pinned.has(l.id))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
    return [...sponsored, ...rest];
}
