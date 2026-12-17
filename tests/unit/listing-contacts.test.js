import assert from 'node:assert/strict';
import test from 'node:test';
import { publicListingData } from '../../src/lib/listingContacts.js';

const alias = { phone: 'secret-number', email: 'secret-mail', name: 'Test' };
const payload = {
    ...alias, seller: alias, dealerDetails: alias, contact: alias,
    contactPhone: alias.phone, sellerPhone: alias.phone,
    contactEmail: alias.email, sellerEmail: alias.email,
};
test('public data removes structured aliases unless explicitly allowed', () => {
    for (const flag of [false, undefined, 'true', 1, null]) {
        const safe = publicListingData({ ...payload, contact: { ...alias, showPhone: flag, showEmail: flag } });
        assert.ok(!JSON.stringify(safe).includes('secret-'));
        assert.equal(safe.contact.name, 'Test');
        assert.equal(safe.seller.name, 'Test');
    }
    assert.equal(alias.phone, 'secret-number');
});
test('consent is independent and an inactive or stale copy cannot reveal either field', () => {
    const listing = { ...payload, contact: { ...alias, showPhone: true, showEmail: false } };
    const safe = publicListingData(listing);
    assert.equal(safe.contact.phone, alias.phone);
    assert.ok(!JSON.stringify(safe).includes('secret-mail'));
    assert.ok(!JSON.stringify(publicListingData(listing, false)).includes('secret-'));
});
