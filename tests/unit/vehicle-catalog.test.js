import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeCatalog } from '../../src/data/catalogMerge.js';
import { planTaxonomyImport } from '../../src/services/taxonomyImport.js';

const cars = { BMW: { X5: ['30d', { trim: '40i', fuel_type: 'Petrol' }], X3: [] }, Audi: { A4: ['1.9 TDI'] } };

test('administrator changes add, replace and hide bundled vehicles', () => {
    const merged = mergeCatalog(cars, [
        ['BMW', 'X5', '40i', { fuel_type: 'Diesel' }, false], ['BMW', 'X5', '30d', {}, true], ['BMW', 'X3', '', {}, true],
        ['Audi', '', '', {}, true], ['Nova', 'One', 'Base', {}, false], ['constructor', '', '', {}, false],
    ], 'avto');
    assert.deepEqual(merged.BMW, { X5: [{ trim: '40i', fuel_type: 'Diesel' }] });
    assert.equal('Audi' in merged, false);
    assert.deepEqual(merged.Nova, { One: [{ trim: 'Base' }] });
    assert.ok(Object.hasOwn(merged, 'constructor'));
    assert.equal(cars.BMW.X5.length, 2, 'the bundled list is not changed');
});

test('typed vehicles, lines and brand lists keep their own shapes', () => {
    assert.deepEqual(mergeCatalog({}, [['Bali', '4.2', '', { type: 'Jadrnice', category: 'Katamaran' }, false], ['Bali', '4.2', 'Bali 4.2', {}, false]], 'plovila'),
        { Bali: { 4.2: { type: 'Jadrnice', category: 'Katamaran', variants: [{ trim: 'Bali 4.2' }] } } });
    assert.deepEqual(mergeCatalog({ Audi: ['S line'], Seat: ['FR'] }, [['Audi', 'RS', '', {}, false], ['Seat', 'FR', '', {}, true]], 'linije'), { Audi: ['S line', 'RS'] });
    assert.deepEqual(mergeCatalog(['Arrow', 'Remus'], [['Remus', '', '', {}, true], ['Akrapovič', '', '', {}, false]], 'izpuhi'), ['Akrapovič', 'Arrow']);
    assert.equal(mergeCatalog(cars, null, 'avto'), cars);
});

test('an import reuses existing names, reports bad rows and skips repeats', () => {
    const plan = planTaxonomyImport([
        { category: 'avto', brand: 'bmw', model: 'x5', variant: '40i', fuel_type: 'Diesel' },
        { category: 'avto', brand: 'BMW', model: 'X5', variant: '30d' },
        { category: 'avto', brand: 'BMW', model: 'X7', variant: '50i', fuel_type: 'Kerosene' },
        { category: 'avto', brand: '', model: 'X7' }, { category: 'ladje', brand: 'X' },
        { category: 'moto', brand: 'Ducati', model: 'V4', variant: 'S', vrsta: 'SportniMotor', displacement_cc: 1103, stroke: '4T' },
    ], { avto: cars, moto: {} });
    assert.deepEqual([...plan.entries.get('avto').values()], [['BMW', 'X5', '40i', { trim: '40i', fuel_type: 'Diesel' }, false]]);
    assert.deepEqual([...plan.entries.get('moto').values()], [
        ['Ducati', '', '', {}, false], ['Ducati', 'V4', '', { type: 'SportniMotor' }, false],
        ['Ducati', 'V4', 'S', { displacement_cc: 1103, stroke: '4T', trim: 'S' }, false],
    ]);
    assert.equal(plan.errors.length, 3);
    assert.equal(plan.skipped, 1);
});
