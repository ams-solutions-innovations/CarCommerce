// Turns a shop's own description into a checked catalog item, or says why not.
// Anything uncertain is left empty; nothing is guessed.
import { createHash } from 'node:crypto';
import { shopUrl } from './fetcher.js';
import { classifyPart } from './partRules.js';
import type { CatalogItem, RawProduct, SourceConfig } from './types.js';

export const normal = (value: string | undefined) => (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
const clean = (value: string | undefined, max: number) => (value ?? '').replace(/<[^<>]{0,500}>/g, ' ').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();

/** A decimal amount, or null when the text could mean two different numbers. */
export function parsePrice(raw: string | undefined, currency?: string): { amount: number } | 'currency' | null {
  const value = (raw ?? '').replace(/[\s\u00a0\u202f]+/g, ' ').trim();
  const match = /^(€|[a-z]{3})? ?(\d[\d., ]*?) ?(€|[a-z]{3})?$/i.exec(value);
  if (!match) return null;
  const symbols = [match[1], match[3], currency?.trim()].filter(Boolean).map((c) => (c === '€' ? 'EUR' : c!.toUpperCase()));
  if (!symbols.length || symbols.some((c) => c !== 'EUR')) return 'currency';
  let digits = match[2]!;
  const last = Math.max(digits.lastIndexOf(','), digits.lastIndexOf('.'));
  if (last < 0) digits = /^\d{1,3}( \d{3})*$|^\d+$/.test(digits) ? digits.replace(/ /g, '') : '';
  else {
    const mark = digits[last]!;
    const whole = digits.slice(0, last);
    const decimals = digits.slice(last + 1);
    const other = mark === ',' ? '.' : ',';
    if (!/^\d+$/.test(decimals) || whole.includes(mark)) {
      // 1.234.567 has no decimals
      digits = new RegExp(`^\\d{1,3}(\\${mark}\\d{3}){2,}$`).test(digits) ? digits.replaceAll(mark, '') : '';
    } else if (/[., ]/.test(whole)) {
      digits = decimals.length <= 2 && new RegExp(`^\\d{1,3}([\\${other} ]\\d{3})+$`).test(whole) ? `${whole.replace(/[., ]/g, '')}.${decimals}` : '';
    } else {
      // "1.234" may be a thousand or a little more than one.
      digits = decimals.length === 3 && whole !== '0' ? '' : `${whole}.${decimals}`;
    }
  }
  const amount = Math.round(Number(digits) * 100) / 100;
  return digits && Number.isFinite(amount) ? { amount } : null;
}

export function parseStock(raw: string | undefined): boolean | null {
  const value = normal(raw).replace(/^.*schema\.org\//, '').replace(/[\s_-]+/g, '');
  if (/^(instock|instoreonly|limitedavailability|nazalogi|dobavljivo|da|yes|true)$/.test(value) || (/^\d+$/.test(value) && Number(value) > 0)) return true;
  if (/^(outofstock|soldout|discontinued|ninazalogi|nizaloge|razprodano|ne|no|false|0)$/.test(value)) return false;
  return null;
}

export function parseGtin(raw: string | undefined): string | null {
  const digits = (raw ?? '').replace(/[\s-]/g, '');
  if (!/^(\d{8}|\d{12,14})$/.test(digits) || /^0+$/.test(digits)) return null;
  const sum = [...digits.slice(0, -1)].reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1)) ? digits : null;
}

const SIZE = /(?<!\d)(\d{3})\s*\/\s*(\d{2})\s*(?:z?r|b|-)?\s*f?\s*(\d{2}(?:[.,]\d)?)(?!\d)\s*(c\b)?/;
export function parseTire(title: string): Record<string, string | number | boolean> | null {
  const text = normal(title);
  const size = SIZE.exec(text);
  if (!size) return null;
  const [width, aspect, rim] = [Number(size[1]), Number(size[2]), Number(size[3]!.replace(',', '.'))];
  if (width < 60 || width > 455 || aspect < 20 || rim < 8 || rim > 26) return null;
  const index = /\b(\d{2,3}(?:\/\d{2,3})?)\s?([a-z])\b/.exec(text.replace(size[0], ' '));
  return {
    size: `${width}/${aspect} R${rim}${size[4] ? 'C' : ''}`, width, aspect, rim,
    ...(index && Number(index[1]!.split('/')[0]) >= 20 ? { loadIndex: index[1]!, speedRating: index[2]!.toUpperCase() } : {}),
    ...(/\b(xl|extra load|reinforced)\b/.test(text) ? { xl: true } : {}),
    ...(/\b(rft|run ?flat|run-flat|rof|ssr|zp|emt)\b/.test(text) ? { runFlat: true } : {}),
    ...(/\b3pmsf\b/.test(text) ? { snow3PMSF: true } : {}),
  };
}

export function parseSeason(...sources: (string | undefined)[]): string | null {
  for (const source of sources) {
    const text = normal(source);
    const found = new Set<string>();
    if (/celoletn|all[ -]?season|4[ -]?season|allwetter/.test(text)) found.add('celoletne');
    if (/zimsk|winter/.test(text)) found.add('zimske');
    if (/\bletn|summer/.test(text)) found.add('letne');
    if (found.size === 1) return [...found][0]!;
  }
  return null;
}

const NOT_TIRE = /verig|zracnic|platisc|felg|prevlek|vrec|ventil|pokrov|tpms|obroc|inner tube|\brims?\b|\bwheels?\b|\bchains?\b/;
const TIRE_WORD = /pnevmatik|\bgum[aeio]?\b|\btyres?\b|\btires?\b/;
const LIMITS = { tire: [10, 5000], part: [0.5, 20000] } as const;

export function normalizeProduct(raw: RawProduct, source: SourceConfig): { item: CatalogItem } | { skipped: string } {
  const title = clean(raw.title, 200);
  if (title.length < 3) return { skipped: 'no_title' };
  const url = shopUrl(raw.url ?? '', source.domain);
  if (!url || url.href.length > 1000) return { skipped: 'bad_url' };
  if (/used|refurbished|damaged|rabljen|obnovljen/.test(normal(raw.condition))) return { skipped: 'not_new' };
  const price = parsePrice(raw.price, raw.currency);
  if (price === 'currency') return { skipped: 'not_eur' };
  if (!price) return { skipped: 'bad_price' };

  const words = normal(`${title} ${clean(raw.category, 500)}`);
  const extra = raw.extra ?? {};
  const tire = NOT_TIRE.test(normal(title)) ? null : parseTire(title) ?? parseTire(extra.size ?? extra.dimenzija ?? '');
  const isTire = !!tire && (source.category === 'gume' || TIRE_WORD.test(words) || !!tire.loadIndex);
  if (source.category === 'gume' && !isTire) return { skipped: 'not_tire' };
  if (source.category === 'deli' && isTire) return { skipped: 'not_part' };
  // A tyre without a readable size, or a size on something else.
  if (!isTire && (tire || (TIRE_WORD.test(normal(title)) && !NOT_TIRE.test(normal(title))))) return { skipped: 'unclear_type' };
  const itemType = isTire ? 'tire' : 'part';
  const [min, max] = LIMITS[itemType];
  if (price.amount < min || price.amount > max) return { skipped: 'bad_price' };

  const attributes: CatalogItem['attributes'] = {};
  const gtin = parseGtin(raw.gtin);
  if (gtin) attributes.gtin = gtin;
  if (isTire) {
    Object.assign(attributes, tire);
    const season = parseSeason(extra.season ?? extra.sezona, title, raw.category);
    if (season) attributes.season = season;
  } else {
    const code = clean(extra['oem_number'] ?? extra.oem ?? extra['oem številka'] ?? raw.mpn, 60);
    if (code && code.replace(/\D/g, '') !== gtin) attributes.oemNumber = code;
    Object.assign(attributes, classifyPart(source.vehicleCategory, normal(title)));
  }
  let brand = clean(raw.brand, 80);
  if (/^(n\/?a|brez|unknown|neznano|ostalo|generic|no ?name|-+)$/.test(normal(brand))) brand = '';
  let imageUrl = '';
  if (source.useImages && raw.image) {
    try { const image = new URL(raw.image, url); if (image.protocol === 'https:' && image.href.length <= 1000) imageUrl = image.href; } catch { /* no picture */ }
  }
  const id = clean(raw.id, 200);
  return { item: {
    externalId: id || 'url:' + createHash('sha256').update(url.href).digest('hex'),
    url: url.href, title, brand, imageUrl, price: price.amount, inStock: parseStock(raw.availability), itemType, vehicleCategory: source.vehicleCategory, attributes,
  } };
}
