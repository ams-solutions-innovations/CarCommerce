import { getListingsPaged, sortByPromotion } from './listingService.js';

let inventory;
let validUntil = 0;

async function loadInventory() {
    const listings = new Map();
    let cursor = null;
    do {
        const page = await getListingsPaged({ lastDoc: cursor, pageSize: 200, strict: true });
        for (const listing of page.listings) {
            if (!listing.itemType || listing.itemType === 'vehicle') {
                if (!listings.has(listing.id)) listings.set(listing.id, listing);
            }
        }
        cursor = page.hasMore ? page.lastDoc : null;
    } while (cursor !== null);
    return sortByPromotion([...listings.values()]);
}

// Home, the advanced form and results share the same inventory while navigating.
export function getVehicleSearchInventory() {
    if (!inventory || Date.now() >= validUntil) {
        validUntil = Infinity;
        inventory = loadInventory().then(listings => {
            validUntil = Date.now() + 30_000;
            return listings;
        }).catch(error => {
            inventory = null;
            throw error;
        });
    }
    return inventory;
}
