import test from 'node:test';
import assert from 'node:assert/strict';
import { auctionMode, bidsLabel, countdown, eur, parseEuro, pollDelay } from '../../src/utils/auctionView.js';
import { buildAuctionContract, contractScenario, contractSignature } from '../../src/utils/auctionContract.js';

test('amounts are read the Slovenian way and nonsense is refused', () => {
    assert.equal(parseEuro('12.500'), 12500);
    assert.equal(parseEuro('12.500,50 €'), 12500.5);
    assert.equal(parseEuro('1.234.567'), 1234567);
    assert.equal(parseEuro('12500.5'), 12500.5);
    for (const bad of ['', '-5', '1,234', '12a', '1e5', null]) assert.equal(parseEuro(bad), null, String(bad));
    assert.match(eur(12500), /^12\.500 €$/);
    assert.match(eur(49.99), /^49,99 €$/);
});

test('the page state follows the server status and clock', () => {
    const end = '2026-12-24T10:00:00Z';
    const at = Date.parse(end);
    assert.equal(auctionMode({ status: 'awaiting_payment', ends_at: end }), 'payment');
    assert.equal(auctionMode({ status: 'active', ends_at: end }, at - 1), 'open');
    assert.equal(auctionMode({ status: 'active', ends_at: end }, at), 'closing');
    assert.equal(auctionMode({ status: 'ended', ends_at: end }, at - 1), 'ended');
    assert.deepEqual(countdown(end, at - 90_061_000), { left: 90_061_000, days: 1, hours: 1, mins: 1, secs: 1 });
    assert.equal(countdown(end, at + 5).left, 0);
});

test('polling gets faster near the end and stops afterwards', () => {
    assert.equal(pollDelay('open', 3_600_000), 15_000);
    assert.equal(pollDelay('open', 60_000), 5000);
    assert.equal(pollDelay('closing', 0), 3000);
    assert.equal(pollDelay('ended', 0), null);
    assert.equal(pollDelay('ended', 0, true), 2500);
});

test('the bid count is declined', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 11, 101, 102].map(bidsLabel), [
        '0 ponudb', '1 ponudba', '2 ponudbi', '3 ponudbe', '4 ponudbe', '5 ponudb', '11 ponudb', '101 ponudba', '102 ponudbi']);
});

test('the contract mentions cash only where the seller accepts it', () => {
    assert.equal(contractScenario({ cashAllowed: true }), 'cash');
    assert.equal(contractScenario({ cashAllowed: false }), 'binding');
    const text = scenario => buildAuctionContract({ scenario, party: 'buyer' }).lines.join('\n');
    assert.match(text('cash'), /GOTOVINA/);
    assert.doesNotMatch(text('binding'), /GOTOVINA/);
    assert.deepEqual(contractSignature({ type: 'sign', signatureData: 'data:x' }), { type: 'drawn', image: 'data:x' });
    assert.deepEqual(contractSignature({ type: 'print' }), { type: 'confirmed' });
});
