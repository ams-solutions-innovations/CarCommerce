// The API stores vessels and outboard engines as vehicle rows. Older
// Navtika listings use separate vessel and engine types.
export function isMarineListing(listing) {
    if (listing.platform && listing.platform !== 'navtika') return false;
    return listing.itemType === 'plovilo' || listing.itemType === 'motor'
        || (listing.platform === 'navtika' && listing.itemType === 'vehicle');
}

/** How many owners the vehicle has had, or null when the listing does not say. */
export function previousOwnersOf(listing) {
    const count = Number.parseInt(listing.previousOwnersCount ?? listing.owners ?? listing.ownerCount ?? listing.previousOwners, 10);
    return count >= 0 ? count : null;
}

/** What a buyer pays in euros, or 0 when the listing does not state a price. */
export function askingPrice(listing) {
    if (listing.callForPrice) return 0;
    return Number(listing.salePriceEur || listing.priceEur || listing.priceRaw || listing.price) || 0;
}

export function coverFirst(listing) {
    const images = Array.isArray(listing.images) ? listing.images : listing.images?.exterior || [];
    const index = Number(listing.coverIndex);
    if (!Array.isArray(images)) return [];
    if (!Number.isInteger(index) || index < 1 || index >= images.length) return images;
    return [images[index], ...images.slice(0, index), ...images.slice(index + 1)];
}

/** What is kept of a saved listing: enough to show it when it is gone and to notice a lower price. */
export function savedListing(listing) {
    const price = askingPrice(listing);
    return {
        listingId: String(listing.id),
        title: listing.title || [listing.make, listing.model].filter(Boolean).join(' '),
        price: price || '',
        priceEur: price || null,
        image: coverFirst(listing)[0] || listing.image || '',
        savedAt: new Date().toISOString(),
    };
}
