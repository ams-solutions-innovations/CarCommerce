import { getListingsPaged, sortByPromotion } from './listingService.js';

import { isMarineListing } from '../lib/listingDisplay.js';

async function loadInventory() {
    const listings = new Map();
    let cursor = null;
    do {
        const page = await getListingsPaged({ lastDoc: cursor, pageSize: 200, strict: true });
        for (const listing of page.listings) {
            if (!listing.itemType || listing.itemType === 'vehicle' || isMarineListing(listing)) {
                if (!listings.has(listing.id)) listings.set(listing.id, listing);
            }
        }
        cursor = page.hasMore ? page.lastDoc : null;
    } while (cursor !== null);
    return sortByPromotion([...listings.values()]);
}

// Share concurrent reads only. A later navigation must see sales, edits,
// changes in visibility and newly published listings from other sessions.
let pending;
export function getVehicleSearchInventory() {
    pending ??= loadInventory().finally(() => { pending = undefined; });
    return pending;
}
