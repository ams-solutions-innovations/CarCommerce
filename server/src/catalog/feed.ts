// Product feed: Google Merchant XML (RSS or Atom), similar plain XML, or CSV.
import { decode, LIMITS } from './fetcher.js';
import { readCsv } from './csv.js';
import { readXml } from './xml.js';
import { PageError, StopRun, type CatalogAdapter, type Found, type RawProduct } from './types.js';

type Fields = (name: string) => string | undefined;

/** Google's names first, then the names common in simple feeds. */
function toProduct(get: Fields, all: Record<string, string>): RawProduct {
  const pick = (...names: string[]) => { for (const name of names) { const value = get(name); if (value) return value; } return undefined; };
  let price = pick('price', 'cena');
  const sale = pick('sale_price');
  if (sale && saleIsActive(get('sale_price_effective_date'))) price = sale;
  return {
    id: pick('id', 'sku'), title: pick('title', 'name', 'naziv'), description: pick('description', 'opis')?.slice(0, 2000),
    brand: pick('brand', 'manufacturer', 'znamka', 'proizvajalec'), url: pick('link', 'url', 'povezava'), image: pick('image_link', 'image', 'slika'),
    price, currency: pick('currency', 'valuta'), availability: pick('availability', 'stock', 'zaloga'), condition: pick('condition'),
    gtin: pick('gtin', 'ean', 'barcode'), mpn: pick('mpn', 'oem', 'oem_number', 'part_number'),
    category: [pick('product_type', 'category', 'kategorija'), pick('google_product_category')].filter(Boolean).join(' > '), extra: all,
  };
}

function saleIsActive(range: string | undefined, now = Date.now()): boolean {
  if (!range) return true;
  const [from, to] = range.split('/').map((value) => Date.parse(value));
  return Number.isFinite(from) && Number.isFinite(to) && from! <= now && now <= to!;
}

export function readFeed(text: string, limit: number): { products: RawProduct[]; complete: boolean } {
  const products: RawProduct[] = [];
  let complete = true;
  const add = (get: Fields, all: Record<string, string>) => {
    if (products.length >= limit) { complete = false; return false; }
    products.push(toProduct(get, all));
    return true;
  };
  if (/^\s*(?:\uFEFF)?\s*</.test(text.slice(0, 200))) {
    const root = readXml(text.replace(/^\uFEFF/, ''), ['item', 'entry', 'product', 'izdelek'], (_name, fields) => {
      const all = Object.fromEntries(Object.entries(fields).map(([key, values]) => [key, values[0] ?? '']));
      return add((name) => all[name] || undefined, all);
    });
    if (root === 'html') throw new PageError('Naslov vrača spletno stran, ne seznama izdelkov.');
  } else {
    for (const row of readCsv(text)) if (!add((name) => row[name] || undefined, row)) break;
  }
  return { products, complete };
}

export const feedAdapter: CatalogAdapter = {
  async *collect(source, client): AsyncGenerator<Found, { complete: boolean; note?: string }> {
    let result;
    try {
      const file = await client.get(source.sourceUrl, LIMITS.feed, 'application/xml, text/xml, text/csv, text/plain;q=0.9, */*;q=0.1');
      result = readFeed(decode(file), source.maxItems);
    } catch (error) {
      if (error instanceof PageError) throw new StopRun(error.message);
      throw error;
    }
    for (const product of result.products) yield { product };
    return result.complete ? { complete: true }
      : { complete: false, note: `Dosežena je omejitev ${source.maxItems} izdelkov, zato seznam ni popoln.` };
  },
};
