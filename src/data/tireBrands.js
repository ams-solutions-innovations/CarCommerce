// Comprehensive list of passenger, SUV, 4x4, light truck & performance tire brands
// Shared across garage vehicle form, parts/tires catalog, and create-listing wizard.

export const POPULAR_TIRE_BRANDS = [
  'Michelin',
  'Continental',
  'Bridgestone',
  'Goodyear',
  'Pirelli',
  'Dunlop',
  'Hankook',
  'Nokian',
  'Sava',
  'Vredestein',
  'Falken',
  'Nexen',
  'Kumho',
  'BFGoodrich'
];

// Verified official vector/transparent brand logo filenames, RGB tints, and monochrome flags.
export const TIRE_BRAND_SPECS = [
  { name: 'Michelin', slug: 'michelin', rgb: '0, 75, 141', file: 'tire-michelin.svg' },
  { name: 'Continental', slug: 'continental', rgb: '217, 119, 6', file: 'tire-continental.svg', mono: true },
  { name: 'Bridgestone', slug: 'bridgestone', rgb: '224, 34, 42', file: 'tire-bridgestone.svg', mono: true },
  { name: 'Goodyear', slug: 'goodyear', rgb: '0, 61, 165', file: 'tire-goodyear.svg' },
  { name: 'Pirelli', slug: 'pirelli', rgb: '214, 28, 39', file: 'tire-pirelli.svg' },
  { name: 'Dunlop', slug: 'dunlop', rgb: '234, 179, 8', file: 'tire-dunlop.svg' },
  { name: 'Hankook', slug: 'hankook', rgb: '234, 88, 12', file: 'tire-hankook.svg' },
  { name: 'Nokian', slug: 'nokian', rgb: '0, 122, 61', file: 'tire-nokian.svg', mono: true },
  { name: 'Yokohama', slug: 'yokohama', rgb: '210, 35, 42', file: 'tire-yokohama.svg' },
  { name: 'Sava', slug: 'sava', rgb: '22, 163, 74', file: 'tire-sava.svg' },
  { name: 'Vredestein', slug: 'vredestein', rgb: '190, 18, 60', file: 'tire-vredestein.svg' },
  { name: 'Falken', slug: 'falken', rgb: '0, 132, 199', file: 'tire-falken.svg' },
  { name: 'Nexen', slug: 'nexen', rgb: '109, 40, 217', file: 'tire-nexen.svg' },
  { name: 'Kumho', slug: 'kumho', rgb: '220, 38, 38', file: 'tire-kumho.svg', mono: true },
  { name: 'BFGoodrich', slug: 'bfgoodrich', rgb: '30, 64, 175', file: 'tire-bfgoodrich.svg' },
  { name: 'Toyo', slug: 'toyo', rgb: '2, 132, 199', file: 'tire-toyo.svg' },
  { name: 'Kleber', slug: 'kleber', rgb: '37, 99, 235', file: 'tire-kleber.svg' },
  { name: 'Uniroyal', slug: 'uniroyal', rgb: '220, 38, 38', file: 'tire-uniroyal.svg' },
  { name: 'Firestone', slug: 'firestone', rgb: '185, 28, 28', file: 'tire-firestone.svg' },
  { name: 'Semperit', slug: 'semperit', rgb: '202, 138, 4', file: 'tire-semperit.svg' },
  { name: 'Fulda', slug: 'fulda', rgb: '51, 65, 85', file: 'tire-fulda.svg' },
  { name: 'Barum', slug: 'barum', rgb: '202, 138, 4', file: 'tire-barum.svg' },
  { name: 'Matador', slug: 'matador', rgb: '185, 28, 28', file: 'tire-matador.svg' },
  { name: 'Cooper', slug: 'cooper', rgb: '30, 58, 138', file: 'tire-cooper.svg' },
  { name: 'General Tire', slug: 'general-tire', rgb: '220, 38, 38', file: 'tire-general-tire.svg' },
  { name: 'Maxxis', slug: 'maxxis', rgb: '234, 88, 12', file: 'tire-maxxis.svg' },
  { name: 'Giti', slug: 'giti', rgb: '217, 119, 6', file: 'tire-giti.svg' },
  { name: 'GT Radial', slug: 'gt-radial', rgb: '37, 99, 235', file: 'tire-gt-radial.svg' },
  { name: 'Laufenn', slug: 'laufenn', rgb: '225, 29, 72', file: 'tire-laufenn.webp' },
  { name: 'Lassa', slug: 'lassa', rgb: '220, 38, 38', file: 'tire-lassa.webp' },
  { name: 'Avon', slug: 'avon', rgb: '30, 64, 175', file: 'tire-avon.svg' },
  { name: 'Debica', slug: 'debica', rgb: '2, 132, 199', file: 'tire-debica.webp' },
  { name: 'Riken', slug: 'riken', rgb: '3, 105, 161', file: 'tire-riken.svg', mono: true },
  { name: 'Kormoran', slug: 'kormoran', rgb: '22, 163, 74', file: 'tire-kormoran.svg', mono: true },
  { name: 'Tigar', slug: 'tigar', rgb: '234, 88, 12', file: 'tire-tigar.svg' },
  { name: 'Taurus', slug: 'taurus', rgb: '185, 28, 28', file: 'tire-taurus.webp' },
  { name: 'Mitas', slug: 'mitas', rgb: '21, 128, 61', file: 'tire-mitas.svg' },
  { name: 'Apollo', slug: 'apollo', rgb: '109, 40, 217', file: 'tire-apollo.svg' },
  { name: 'Sailun', slug: 'sailun', rgb: '3, 105, 161', file: 'tire-sailun.webp' },
  { name: 'Linglong', slug: 'linglong', rgb: '2, 132, 199', file: 'tire-linglong.svg' },
  { name: 'Nankang', slug: 'nankang', rgb: '220, 38, 38', file: 'tire-nankang.svg' },
  { name: 'Petlas', slug: 'petlas', rgb: '2, 132, 199', file: 'tire-petlas.webp' },
  { name: 'Imperial', slug: 'imperial', rgb: '180, 130, 20', file: 'tire-imperial.webp' },
  { name: 'Minerva', slug: 'minerva', rgb: '202, 138, 4', file: 'tire-minerva.webp' },
  { name: 'Landsail', slug: 'landsail', rgb: '14, 116, 144', file: 'tire-landsail.svg' },
  { name: 'Triangle', slug: 'triangle', rgb: '0, 77, 162', file: 'tire-triangle.svg' },
  { name: 'Westlake', slug: 'westlake', rgb: '29, 78, 216', file: 'tire-westlake.webp' },
  { name: 'Goodride', slug: 'goodride', rgb: '234, 88, 12', file: 'tire-goodride.webp' },
  { name: 'Tracmax', slug: 'tracmax', rgb: '220, 38, 38', file: 'tire-tracmax.webp', mono: true },
  { name: 'Rotalla', slug: 'rotalla', rgb: '51, 65, 85', file: 'tire-rotalla.webp', mono: true },
  { name: 'Marshal', slug: 'marshal', rgb: '217, 119, 6', file: 'tire-marshal.webp' },
  { name: 'Starmaxx', slug: 'starmaxx', rgb: '2, 132, 199', file: 'tire-starmaxx.webp' },
  { name: 'Viking', slug: 'viking', rgb: '37, 99, 235', file: 'tire-viking.svg' },
  { name: 'Nitto', slug: 'nitto', rgb: '220, 38, 38', file: 'tire-nitto.webp', mono: true },
  { name: 'Sumitomo', slug: 'sumitomo', rgb: '30, 64, 175', file: 'tire-sumitomo.svg' },
  { name: 'Federal', slug: 'federal', rgb: '202, 138, 4', file: 'tire-federal.webp' },
  { name: 'Austone', slug: 'austone', rgb: '2, 132, 199', file: 'tire-austone.webp' },
  { name: 'Nordexx', slug: 'nordexx', rgb: '234, 88, 12', file: 'tire-nordexx.webp' },
  { name: 'Tourador', slug: 'tourador', rgb: '147, 51, 234', file: 'tire-tourador.webp' },
  { name: 'Wanli', slug: 'wanli', rgb: '220, 38, 38', file: 'tire-wanli.svg' },
];

export const TIRE_BRANDS = [
  ...TIRE_BRAND_SPECS.map(b => b.name).sort((a, b) => a.localeCompare(b, 'sl')),
  'Ostalo',
];

export function tireBrandOptionsHtml(selected = '', emptyLabel = 'Izberi znamko', popularLabel = 'Priljubljene znamke') {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const popularSet = new Set(POPULAR_TIRE_BRANDS);
  const sortedRest = TIRE_BRANDS.filter(b => !popularSet.has(b));
  const opts = [`<option value="">${esc(emptyLabel)}</option>`];

  opts.push(`<option value="" disabled data-popular-label="true">${esc(popularLabel)}</option>`);
  for (const name of POPULAR_TIRE_BRANDS) {
    opts.push(`<option value="${esc(name)}" data-popular="true" ${selected === name ? 'selected' : ''}>${esc(name)}</option>`);
  }
  for (const name of sortedRest) {
    opts.push(`<option value="${esc(name)}" ${selected === name ? 'selected' : ''}>${esc(name)}</option>`);
  }
  return opts.join('');
}
