// Write every symbol of public/icons/vehicles-custom.svg to its own file in
// public/icons/vehicles/, so a page downloads only the icons it shows. The
// sprite stays the source: edit it, then run `node scripts/split-vehicle-icons.mjs`.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const icons = new URL('../public/icons/', import.meta.url);

export function vehicleIcons() {
    const sprite = readFileSync(new URL('vehicles-custom.svg', icons), 'utf8').replace(/\r\n/g, '\n');
    return new Map([...sprite.matchAll(/<symbol\b[^>]*\bid="([a-z0-9-]+)"[\s\S]*?<\/symbol>/g)]
        .map(([symbol, id]) => [`${id}.svg`, `<svg xmlns="http://www.w3.org/2000/svg">${symbol}</svg>\n`]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const target = new URL('vehicles/', icons);
    mkdirSync(target, { recursive: true });
    const files = vehicleIcons();
    for (const name of readdirSync(target)) if (!files.has(name)) rmSync(new URL(name, target));
    for (const [name, svg] of files) writeFileSync(new URL(name, target), svg);
    console.log(`${files.size} icons written`);
}
