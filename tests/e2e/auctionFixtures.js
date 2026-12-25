const auctionTypes = ['live', 'prebid', 'silent'];

export async function mockAuctions(page) {
    const listings = auctionTypes.map((auctionType, index) => ({
        id: index === 0 ? 'auction-car-porsche-gt3' : `auction-${auctionType}`,
        platform: 'avto',
        status: 'active',
        item_type: 'vehicle',
        brand: 'Porsche',
        model: '911',
        title: 'Porsche 911 GT3',
        year: 2023,
        price: 187500,
        created_at: '2026-10-13T08:00:00Z',
        data: {
            category: 'avto',
            entryType: 'auction',
            auctionType,
            mileageKm: 12000,
            powerKw: 375,
            fuel: 'Bencin',
            transmission: 'Avtomatski',
            ...(index === 0 && { firstRegistration: '2023-05', engineConfig: 'Bokser', previousOwnersCount: 1, driveType: 'Zadnji', engineCc: 3996 }),
            images: { exterior: Array(4).fill('/brand/autohub/33fcc153d1461b1858fc0ed2282bfe1d.jpg'), interior: [] },
        },
    }));

    await page.route(/supabase\.co/, route =>
        route.fulfill({ contentType: 'application/json', body: JSON.stringify(
            new URL(route.request().url()).pathname === '/rest/v1/listings' ? listings : [],
        ) }));
    await page.route(/\/api\/listings\//, route =>
        route.fulfill({ contentType: 'application/json', body: JSON.stringify(listings[0]) }));
    await page.route(/\/api\/auctions\//, route => {
        const id = new URL(route.request().url()).pathname.split('/')[3];
        const listing = listings.find(item => item.id === id);
        const auction = {
            id,
            status: 'active',
            starting_bid: 160000,
            current_bid: 187500,
            ends_at: new Date(Date.now() + 3600000).toISOString(),
            data: { auctionType: listing?.data.auctionType || 'live', bidCount: 5, bindingContract: true },
            bids: [187500, 180000, 172000, 165000, 160000].map((amount, index) => ({
                amount, created_at: new Date(Date.now() - (index + 1) * 3600000).toISOString(), label: `Ponudnik ${5 - index}`, is_mine: false,
            })),
        };
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify(auction) });
    });
}
