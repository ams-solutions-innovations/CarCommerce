// schema.org Product data in <script type="application/ld+json"> blocks.
import type { RawProduct } from './types.js';

type Node = Record<string, unknown>;
const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : value == null ? [] : [value]);
const text = (value: unknown): string | undefined => {
  const first = list(value)[0];
  if (typeof first === 'string') return decodeEntities(first).trim() || undefined;
  if (typeof first === 'number') return String(first);
  return isNode(first) ? text(first.name ?? first.url ?? first['@id'] ?? first['@value']) : undefined;
};
const isType = (node: Node, type: string) => list(node['@type']).some((t) => String(t).replace(/^.*[/#:]/, '') === type);

/** Shops often put HTML entities inside JSON strings. */
function decodeEntities(value: string): string {
  const named: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return value.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w{2,6}));/gi, (all, dec, hex, name) => {
    const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
    if (code) return code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
    return named[String(name).toLowerCase()] ?? all;
  });
}

function blocks(html: string): unknown[] {
  const found: unknown[] = [];
  const lower = html.toLowerCase();
  for (let at = lower.indexOf('<script'); at >= 0 && found.length < 50; at = lower.indexOf('<script', at)) {
    const open = lower.indexOf('>', at);
    if (open < 0) break;
    const close = lower.indexOf('</script', open);
    if (close < 0) break;
    if (lower.slice(at, open).includes('application/ld+json')) {
      const body = html.slice(open + 1, close).trim().replace(/^<!--|-->$/g, '').replace(/^(?:\/\/)?<!\[CDATA\[|(?:\/\/)?\]\]>$/g, '');
      try { found.push(JSON.parse(body)); } catch { /* A broken block is ignored. */ }
    }
    at = close;
  }
  return found;
}

function collectProducts(value: unknown, found: Node[], depth = 0): void {
  if (depth > 6 || found.length > 200) return;
  if (Array.isArray(value)) { for (const item of value) collectProducts(item, found, depth + 1); return; }
  if (!isNode(value)) return;
  if (isType(value, 'Product')) { found.push(value); return; }
  // Lists of related products are deliberately not followed.
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'hasVariant']) if (value[key]) collectProducts(value[key], found, depth + 1);
}

function sameUrl(a: string | undefined, page: URL): boolean {
  try { const url = new URL(a ?? '', page); return !!a && url.host === page.host && url.pathname.replace(/\/$/, '') === page.pathname.replace(/\/$/, ''); } catch { return false; }
}

/** The price only when the page offers exactly one. */
function offerOf(product: Node): Partial<RawProduct> {
  const offers = list(product.offers).filter(isNode).flatMap((offer) => (isType(offer, 'AggregateOffer') && list(offer.offers).some(isNode) ? list(offer.offers).filter(isNode) : [offer]));
  const read = offers.map((offer) => {
    const spec = list(offer.priceSpecification).filter(isNode).find((s) => s.price != null);
    const range = isType(offer, 'AggregateOffer') && offer.price == null;
    const price = range ? (text(offer.lowPrice) === (text(offer.highPrice) ?? (Number(offer.offerCount) === 1 ? text(offer.lowPrice) : undefined)) ? text(offer.lowPrice) : undefined)
      : text(offer.price) ?? text(spec?.price);
    return { price, currency: text(offer.priceCurrency) ?? text(spec?.priceCurrency), availability: text(offer.availability), condition: text(offer.itemCondition) };
  });
  const first = read[0];
  if (!first || read.some((offer) => offer.price !== first.price || offer.currency !== first.currency)) return {};
  return { ...first, availability: read.find((offer) => /InStock/i.test(offer.availability ?? ''))?.availability ?? first.availability };
}

/** The product a page is about, or null when there is none or it is unclear. */
export function readProductPage(html: string, page: URL): RawProduct | null {
  const products: Node[] = [];
  for (const block of blocks(html)) collectProducts(block, products);
  const own = products.filter((p) => sameUrl(text(p.url) ?? text(p['@id']), page));
  const product = products.length === 1 ? products[0]! : own.length === 1 ? own[0]! : null;
  if (!product) return null;
  const extra: Record<string, string> = {};
  for (const property of list(product.additionalProperty).filter(isNode).slice(0, 50)) {
    const name = text(property.name)?.toLowerCase();
    const value = text(property.value);
    if (name && value) extra[name] = value;
  }
  const image = list(product.image)[0];
  return {
    id: text(product.sku) ?? text(product.productID), title: text(product.name), description: text(product.description)?.slice(0, 2000),
    brand: text(product.brand) ?? text(product.manufacturer), url: page.href,
    image: isNode(image) ? text(image.url ?? image.contentUrl) : text(image), mpn: text(product.mpn),
    gtin: text(product.gtin13) ?? text(product.gtin) ?? text(product.gtin14) ?? text(product.gtin12) ?? text(product.gtin8),
    category: list(product.category).map((c) => text(c)).filter(Boolean).join(' > '), extra, ...offerOf(product),
  };
}
