// Listing images can be written directly through the database API, so treat the
// addresses as untrusted before any template places them in an attribute.
const allowed = /^(?:https?:|blob:|data:image\/)/i;
const unsafe = /["'<>`\s]/;

export function imageUrls(list) {
    if (!Array.isArray(list)) return [];
    return list.flatMap(item => {
        if (typeof item !== 'string' || !item) return [];
        try {
            const { href } = new URL(item, globalThis.location?.href || 'https://carcommerce.net');
            if (!allowed.test(href)) return [];
            if (!unsafe.test(item)) return [item];
            return [href.replace(/["'<>`\s]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))];
        } catch { return []; }
    });
}
