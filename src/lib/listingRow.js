// Flattens a Supabase listings row (with data jsonb) into the flat shape the
// rendering code expects (car.make, car.priceEur, car.images.exterior, etc.).
// Without browser-only imports: the API matches e-mail alerts with it too.
import { publicListingData } from './listingContacts.js';
import { imageUrls } from './imageUrls.js';

export function normalizeListingRow(row) {
    const d = publicListingData(row.data, !row.status || row.status === 'active');
    const ts = row.created_at ? new Date(row.created_at).getTime() : 0;
    const updTs = row.updated_at ? new Date(row.updated_at).getTime() : ts;
    return {
        ...d,
        // Indexed columns win over anything in data
        id: row.id,
        ownerId: row.owner_id,
        status: row.status,
        platform: row.platform,
        itemType: row.item_type==='parts' ? d.itemType||'part' : row.item_type ?? d.itemType ?? 'vehicle',
        title: row.title ?? d.title ?? '',
        description: row.description ?? d.description ?? '',
        make: row.brand ?? d.make ?? '',
        brand: row.brand ?? d.brand ?? d.make ?? '',
        model: row.model ?? d.model ?? '',
        // Older parts and tyres carry the year in which they were published.
        year: ['parts', 'oprema'].includes(row.item_type) ? undefined : row.year ?? d.year,
        priceEur: row.price ?? d.priceEur ?? 0,
        price: row.price ?? d.price ?? d.priceEur ?? 0,
        priceRaw: row.price ?? d.priceRaw ?? d.priceEur ?? 0,
        images: Array.isArray(d.images?.exterior)
            ? { ...d.images, exterior: imageUrls(d.images.exterior), interior: imageUrls(d.images.interior) }
            : { exterior: imageUrls(row.images), interior: [] },
        // Views are counted by the API; older rows may hold numbers a client wrote.
        viewCount: undefined,
        viewDaily: undefined,
        promotion: row.promotion ?? d.promotion ?? { tier: 'free' },
        // Only an administrator confirms a seller; a listing cannot vouch for its own.
        sellerVerified: undefined,
        createdAt: { toMillis: () => ts },
        updatedAt: { toMillis: () => updTs },
    };
}
