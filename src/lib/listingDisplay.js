// The API stores vessels and outboard engines as vehicle rows. Older
// Navtika listings use separate vessel and engine types.
export function isMarineListing(listing) {
    if (listing.platform && listing.platform !== 'navtika') return false;
    return listing.itemType === 'plovilo' || listing.itemType === 'motor'
        || (listing.platform === 'navtika' && listing.itemType === 'vehicle');
}

export function coverFirst(listing) {
    const images = Array.isArray(listing.images) ? listing.images : listing.images?.exterior || [];
    const index = Number(listing.coverIndex);
    if (!Array.isArray(images)) return [];
    if (!Number.isInteger(index) || index < 1 || index >= images.length) return images;
    return [images[index], ...images.slice(0, index), ...images.slice(index + 1)];
}
