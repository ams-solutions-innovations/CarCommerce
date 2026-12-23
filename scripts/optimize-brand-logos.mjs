// Create a small WebP next to every PNG brand logo. Logos are shown at up to
// about 100 px, so 384 px stays sharp on high-density screens. The PNG files
// remain the originals. Run after adding a logo, then use the .webp name in
// src/data/brandLogosMap.js or src/data/tireBrands.js:
//   npm ci --prefix server && node scripts/optimize-brand-logos.mjs
import { createRequire } from 'node:module';
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const sharp = createRequire(new URL('../server/package.json', import.meta.url))('sharp');
const dir = fileURLToPath(new URL('../public/images/brand-logos/', import.meta.url));
let before = 0;
let after = 0;
const files = readdirSync(dir).filter(name => name.endsWith('.png'));
for (const name of files) {
  const { size } = await sharp(dir + name)
    .resize(384, 384, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 88, alphaQuality: 100 })
    .toFile(dir + name.replace(/\.png$/, '.webp'));
  before += statSync(dir + name).size;
  after += size;
}
console.log(`${files.length} logos: ${(before / 1048576).toFixed(1)} MB PNG, ${(after / 1048576).toFixed(1)} MB WebP`);
