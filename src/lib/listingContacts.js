// Older API responses and saved comparisons may still include legacy contact
// fields. Do not retain them if the listing does not grant explicit consent.
export function publicListingData(source, active = true) {
    const data = { ...source };
    const visible = {
        phone: active && data.contact?.showPhone === true,
        email: active && data.contact?.showEmail === true,
    };
    for (const section of ['contact', 'dealerDetails', 'seller']) {
        if (!data[section] || typeof data[section] !== 'object') continue;
        const copy = { ...data[section] };
        if (!visible.phone) delete copy.phone;
        if (!visible.email) delete copy.email;
        data[section] = copy;
    }
    if (!visible.phone) for (const key of ['phone', 'contactPhone', 'sellerPhone']) delete data[key];
    if (!visible.email) for (const key of ['email', 'contactEmail', 'sellerEmail']) delete data[key];
    return data;
}
