import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { vehicleIcons } from '../../scripts/split-vehicle-icons.mjs';

const root = new URL('../../', import.meta.url);

test('the single vehicle icon files match the sprite', () => {
    const icons = vehicleIcons();
    const folder = new URL('public/icons/vehicles/', root);
    assert.deepEqual(readdirSync(folder).sort(), [...icons.keys()].sort());
    for (const [name, svg] of icons) {
        assert.equal(readFileSync(new URL(name, folder), 'utf8').replace(/\r\n/g, '\n'), svg, `${name}: run node scripts/split-vehicle-icons.mjs`);
    }
});

test('pages point at icon files that exist', () => {
    const icons = vehicleIcons();
    const folder = new URL('public/views/', root);
    for (const view of readdirSync(folder)) {
        const html = readFileSync(new URL(view, folder), 'utf8');
        assert.ok(!html.includes('vehicles-custom.svg'), `${view} still loads the whole sprite`);
        for (const [, file, id] of html.matchAll(/icons\/vehicles\/([^#"]+)#([^"]+)"/g)) {
            assert.ok(icons.has(file) && file === `${id}.svg`, `${view}: ${file}#${id}`);
        }
    }
});
