// Sitemap and the schema.org product data on each listed page.
import { decode, LIMITS, NOT_FOUND, ROBOTS_DENIED } from './fetcher.js';
import type { ShopClient } from './fetcher.js';
import { readProductPage } from './jsonld.js';
import { readXml } from './xml.js';
import { PageError, StopRun, type CatalogAdapter, type Found, type SourceConfig } from './types.js';

const MAX_SITEMAPS = 50;
const MAX_FAILURES_IN_ROW = 5;

async function productPages(source: SourceConfig, client: ShopClient): Promise<{ pages: string[]; complete: boolean }> {
  const pages = new Set<string>();
  const queue = [source.sourceUrl];
  const seen = new Set(queue);
  let complete = true;
  for (let i = 0; i < queue.length; i++) {
    if (i >= MAX_SITEMAPS) { complete = false; break; }
    let xml: string;
    try {
      xml = decode(await client.get(queue[i]!, LIMITS.sitemap, 'application/xml, text/xml'));
    } catch (error) {
      if (!(error instanceof PageError)) throw error;
      if (i === 0) throw new StopRun(error.message);
      complete = false;
      continue;
    }
    try {
      readXml(xml, ['url', 'sitemap'], (kind, fields) => {
        const url = client.accepts(fields.loc?.[0] ?? '');
        if (!url) return true;
        if (kind === 'sitemap') { if (!seen.has(url.href)) { seen.add(url.href); queue.push(url.href); } return true; }
        if (source.urlContains && !url.href.includes(source.urlContains)) return true;
        if (pages.size >= source.maxPages && !pages.has(url.href)) { complete = false; return false; }
        pages.add(url.href);
        return true;
      });
    } catch (error) {
      if (i === 0) throw new StopRun((error as Error).message);
      complete = false;
    }
    if (pages.size >= source.maxPages && !complete) break;
  }
  return { pages: [...pages], complete };
}

export const sitemapAdapter: CatalogAdapter = {
  async *collect(source, client): AsyncGenerator<Found, { complete: boolean; note?: string }> {
    const { pages, complete: listed } = await productPages(source, client);
    let failed = 0;
    let inRow = 0;
    let found = 0;
    for (const page of pages) {
      let result;
      try {
        result = await client.get(page, LIMITS.page, 'text/html');
        inRow = 0;
      } catch (error) {
        if (!(error instanceof PageError)) throw error;
        // A page that no longer exists is an answer, not a failure.
        if (error.message === NOT_FOUND) { yield { skipped: 'gone' }; continue; }
        if (error.message === ROBOTS_DENIED) { yield { skipped: 'robots' }; continue; }
        failed++;
        if (++inRow >= MAX_FAILURES_IN_ROW) throw new StopRun(`Zaporedoma ni bilo mogoče prebrati ${inRow} strani. Zadnja napaka: ${error.message}`);
        yield { skipped: 'page_failed' };
        continue;
      }
      const product = readProductPage(decode(result), result.url);
      if (!product) { yield { skipped: 'no_product' }; continue; }
      if (found++ >= source.maxItems) return { complete: false, note: `Dosežena je omejitev ${source.maxItems} izdelkov, zato seznam ni popoln.` };
      yield { product };
    }
    if (failed) return { complete: false, note: `Strani, ki jih ni bilo mogoče prebrati: ${failed}.` };
    return listed ? { complete: true } : { complete: false, note: `Dosežena je omejitev ${source.maxPages} strani ali del zemljevida strani ni bil dosegljiv.` };
  },
};
