// The API stores vessels and outboard engines as vehicle rows. Older
// Navtika listings use separate vessel and engine types.
export function isMarineListing(listing) {
    if (listing.platform && listing.platform !== 'navtika') return false;
    return listing.itemType === 'plovilo' || listing.itemType === 'motor'
        || (listing.platform === 'navtika' && listing.itemType === 'vehicle');
}

/** True when a company sells. The form stores 'business', the sample listings say 'dealer'. */
export const isBusinessListing = listing => ['business', 'dealer'].includes(listing.sellerType) || Boolean(listing.dealerDetails);

const clean = value => String(value ?? '').trim();
const words = text => ` ${text.toLowerCase()} `;
/** The text without a name that it starts with: "Polestar 6" of a Polestar is the 6. */
const after = (name, text) => name && words(text).startsWith(words(name)) ? text.slice(name.length).trim() : text;

/** Whether the variant names the model itself: "Electrified G80", "500C" of a 500, "TTS" of a TT. */
function namesModel(variant, model) {
    const [name, start] = [variant.toLowerCase(), model.toLowerCase()];
    if (!start) return false;
    if (start.length > 1 && /\p{L}/u.test(start) && words(name).includes(words(start))) return true;
    if (!name.startsWith(start)) return false;
    const rest = name.slice(start.length);
    // "3.0 V6" is an engine of the 3 and "Kabrio" a body of the KA: neither is the model's name.
    return /\d$/.test(start) ? !/^[.,]?\d/.test(rest) : /[\s\d]/.test(start) || !/^\p{L}{2}/u.test(rest);
}

/** The variant without the words that the model ends with: "GT V8" of a Continental GT is the V8. */
function afterModel(model, variant) {
    const [last, first] = [model, variant].map(text => text.split(/\s+/));
    for (let count = Math.min(last.length, first.length); count; count--) {
        if (words(last.slice(-count).join(' ')) === words(first.slice(0, count).join(' '))) return first.slice(count).join(' ');
    }
    return variant;
}

/** Make, model and variant without repeated names: catalogues list the GLC 220 d under the model GLC. */
export function vehicleName({ make, model, variant } = {}) {
    const brand = clean(make);
    const [series, version] = [model, variant].map(part => after(brand, clean(part)));
    return [brand, ...(namesModel(version, series) ? [version] : [series, afterModel(series, version)])].filter(Boolean).join(' ');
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
        title: listing.title || vehicleName({ make: listing.make, model: listing.model }),
        price: price || '',
        priceEur: price || null,
        image: coverFirst(listing)[0] || listing.image || '',
        savedAt: new Date().toISOString(),
    };
}
