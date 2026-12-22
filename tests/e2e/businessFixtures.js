// Verified businesses as the database returns them. Register after other Supabase fixtures.
const id = n => `5e55aaaa-0000-4000-8000-00000000000${n}`;
const row = (n, name, role, city, brands, extra = {}) => ({ id: id(n), owner_id: id(n), platform: 'avto', name, role, tier: 'verified',
    logo_url: null, cover_url: null, data: { businessTypes: [role === 'mechanic' ? 'service' : role], brands, location: { city }, contact: { address: 'Testna 1', phone: '+386 1 000 000', email: 'servis@example.invalid' }, ...extra } });
export const businesses = [
    row(1, 'Servis Ena', 'mechanic', 'Ljubljana', 'BMW, Toyota', { workingHours: { monday: '08:00 - 17:00', saturday: 'Zaprto', sunday: 'Zaprto' }, website: 'servis-ena.example' }),
    row(2, 'Avtohiša Dva', 'dealer', 'Ljubljana', 'Toyota'),
    row(3, 'Avtohiša Tri', 'dealer', 'Maribor', 'BMW'),
    row(4, 'Pralnica Neznani Kraj', 'carwash', 'Zakotje', ''),
];
export const services = [
    { id: 'svc-oil', provider_id: id(1), name: 'Menjava olja', category: 'Servis', price_type: 'from', price: 49, duration_min: 30, icon: 'droplets', active: true, sort_order: 0 },
    { id: 'svc-check', provider_id: id(1), name: 'Pregled vozila', category: 'Servis', price_type: 'quote', price: null, icon: 'wrench', active: true, sort_order: 1 },
];
export async function mockBusinesses(page, { list = businesses, extra = {} } = {}) {
    await page.route(/supabase\.co\/rest\/v1\/(businesses|services|reviews|bookings|rpc\/business_\w+)/, async route => {
        const request = route.request();
        const url = new URL(request.url());
        const name = url.pathname.replace('/rest/v1/', '');
        if (extra[name]) return route.fulfill({ json: await extra[name](request, url) ?? [] });
        const wanted = url.searchParams.get('id')?.replace('eq.', '');
        const json = { businesses: list.filter(b => wanted ? b.id === wanted : b.tier === 'verified'), services, 'rpc/business_ratings': [{ business_id: id(1), rating: 4.7, reviews: 3 }] }[name] || [];
        return route.fulfill({ json });
    });
}
