import test from 'node:test';
import assert from 'node:assert/strict';
import { sortByPromotion } from '../../src/lib/promotion.js';

test('only three sponsored results move to the front, all other IDs survive', () => {
    const rows = Array.from({ length: 205 }, (_, id) => ({
        id, createdAt: { toMillis: () => 205 - id },
        promotion: { tier: id ? 'sponsored' : 'free' },
    }));
    assert.deepEqual(sortByPromotion(rows.slice(0, 5)).map(r => r.id), [1, 2, 3, 0, 4]);
    rows[1].promotion.expiresAt = 0;
    rows[2].promotion.expiresAt = 'invalid';
    const result = sortByPromotion(rows);
    assert.deepEqual(result.slice(0, 6).map(r => r.id), [3, 4, 5, 0, 1, 2]);
    assert.deepEqual(result.slice(199).map(r => r.id), [199, 200, 201, 202, 203, 204]);
    assert.equal(new Set(result.map(r => r.id)).size, rows.length);
});
