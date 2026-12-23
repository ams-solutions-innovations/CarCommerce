import assert from 'node:assert/strict';
import test from 'node:test';
import { countLabel, decimalLabel } from '../../src/utils/countLabels.js';

test('Slovenian counters use the final two digits for singular, dual and plural', () => {
    const expected = new Map([
        [0, ['0 oglasov', '0 map', '0 vozil']],
        [1, ['1 oglas', '1 mapa', '1 vozilo']],
        [2, ['2 oglasa', '2 mapi', '2 vozili']],
        [3, ['3 oglasi', '3 mape', '3 vozila']],
        [4, ['4 oglasi', '4 mape', '4 vozila']],
        [5, ['5 oglasov', '5 map', '5 vozil']],
        [11, ['11 oglasov', '11 map', '11 vozil']],
        [101, ['101 oglas', '101 mapa', '101 vozilo']],
        [102, ['102 oglasa', '102 mapi', '102 vozili']],
        [103, ['103 oglasi', '103 mape', '103 vozila']],
        [111, ['111 oglasov', '111 map', '111 vozil']],
    ]);
    for (const [number, labels] of expected) {
        assert.deepEqual(['listings', 'folders', 'vehicles'].map(kind => countLabel(number, kind, 'sl')), labels);
    }
    assert.equal(countLabel(1, 'savedListings', 'sl'), '1 shranjen oglas');
    assert.equal(countLabel(2, 'selectedListings', 'sl'), '2 izbrana oglasa');
    assert.equal(countLabel(4, 'savedListings', 'sl'), '4 shranjeni oglasi');
});

test('English counters use singular only for one', () => {
    assert.equal(countLabel(1, 'listings', 'en'), '1 listing');
    assert.equal(countLabel(2, 'listings', 'en'), '2 listings');
    assert.equal(countLabel(1, 'folders', 'en'), '1 folder');
    assert.equal(countLabel(0, 'folders', 'en'), '0 folders');
});

test('reviews, results and decimals follow the language', () => {
    assert.deepEqual([1, 2, 3, 5].map(n => countLabel(n, 'reviews', 'sl')), ['1 ocena', '2 oceni', '3 ocene', '5 ocen']);
    assert.deepEqual([1, 2, 4, 5, 101].map(n => countLabel(n, 'results', 'sl')), ['1 rezultat', '2 rezultata', '4 rezultati', '5 rezultatov', '101 rezultat']);
    assert.equal(decimalLabel(4.7, 1, 'sl'), '4,7');
    assert.equal(decimalLabel(5, 1, 'en'), '5.0');
});
