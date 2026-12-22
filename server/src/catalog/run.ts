// Runs an import from start to finish, in the background of the API process.
import { env } from '../config/env.js';
import { sentryErrorHandler } from '../lib/sentry.js';
import { feedAdapter } from './feed.js';
import { ShopClient, type Network } from './fetcher.js';
import { normalizeProduct } from './normalize.js';
import { sitemapAdapter } from './sitemap.js';
import { blockMessage, catalogStore, CatalogRefusal, type CatalogStore, type Counters, type FinishStatus } from './store.js';
import { StopRun, type CatalogAdapter, type CatalogItem, type SourceConfig } from './types.js';

const BATCH = 100;
const PREVIEW_ITEMS = 5;
const PREVIEW_PAGES = 8;

/** Shops that need their own way of reading, by approved domain. */
const SPECIAL: Record<string, CatalogAdapter> = {};
const adapterFor = (source: SourceConfig) => SPECIAL[source.domain] ?? (source.kind === 'sitemap' ? sitemapAdapter : feedAdapter);

export interface ImporterOptions { store?: CatalogStore; network?: Network; log?: (message: string, details: object) => void }
export interface Preview { items: CatalogItem[]; skipped: Record<string, number>; pages: number; error: string | null }

export function createImporter({ store = catalogStore, network, log = (message, details) => console.log(JSON.stringify({ msg: message, ...details })) }: ImporterOptions = {}) {
  const active = new Map<string, { stop: AbortController; done: Promise<void> }>();
  const previewing = new Set<string>();
  let scheduling: Promise<number> | null = null;
  let closing = false;

  async function work(source: SourceConfig, signal: AbortSignal): Promise<void> {
    const runId = source.runId!;
    const skipped: Record<string, number> = {};
    const totals = { found: 0, saved: 0, created: 0, matched: 0, updated: 0 };
    let status: FinishStatus = 'ok';
    let message: string | null = null;
    let retryAt: Date | null = null;
    let batch: CatalogItem[] = [];
    const client = new ShopClient({ domain: source.domain, delayMs: source.delayMs, network, signal,
      mayContinue: async () => { const code = await store.heartbeat(runId, counters()); return code && blockMessage(code); } });
    const counters = (): Counters => ({ ...totals, pages: client.requests, skipped });
    const flush = async () => {
      if (!batch.length) return;
      if (signal.aborted) throw new StopRun('Zajem je bil prekinjen.', 'interrupted');
      const saved = await store.save(runId, batch);
      totals.created += saved.created; totals.matched += saved.matched; totals.updated += saved.updated;
      totals.saved += batch.length;
      batch = [];
    };
    try {
      const products = adapterFor(source).collect(source, client);
      for (;;) {
        const next = await products.next();
        if (next.done) {
          await flush();
          if (!next.value.complete) { status = 'partial'; message = next.value.note ?? null; }
          break;
        }
        const result = 'product' in next.value ? normalizeProduct(next.value.product, source) : next.value;
        if ('product' in next.value) totals.found++;
        if ('skipped' in result) { skipped[result.skipped] = (skipped[result.skipped] ?? 0) + 1; continue; }
        batch.push(result.item);
        if (batch.length >= BATCH) await flush();
      }
    } catch (error) {
      if (error instanceof StopRun) { status = error.status; message = error.message; retryAt = error.retryAt; }
      else if (error instanceof CatalogRefusal) { status = 'stopped'; message = error.message; }
      else { status = 'failed'; message = 'Nepričakovana napaka na strežniku.'; sentryErrorHandler(error); log('Catalog import failed', { runId, reason: (error as Error).message }); }
      // What was already read is still valid, unless the shop is no longer allowed.
      if (status === 'failed' && totals.saved + batch.length > 0) {
        await flush().catch(() => {});
        if (totals.saved) status = 'partial';
      }
    }
    const result = await store.finish(runId, status, message, counters(), retryAt);
    log('Catalog import finished', { runId, domain: source.domain, status: result.status, ...totals });
  }

  function launch(source: SourceConfig): void {
    const stop = new AbortController();
    const done = work(source, stop.signal)
      .catch((error) => { sentryErrorHandler(error); log('Catalog import could not be closed', { runId: source.runId, reason: (error as Error).message }); })
      .finally(() => active.delete(source.runId!));
    active.set(source.runId!, { stop, done });
  }

  async function schedule(): Promise<number> {
    await store.expire();
    let started = 0;
    // One shop after another keeps the load on the API and database low.
    for (const sourceId of await store.due()) {
      if (closing) break;
      if (previewing.has(sourceId)) continue;
      let source: SourceConfig;
      try { source = await store.start(sourceId, 'schedule', null); }
      catch (error) { if (error instanceof CatalogRefusal) continue; throw error; }
      launch(source);
      started++;
      await active.get(source.runId!)?.done;
    }
    return started;
  }

  return {
    /** Starts now and returns immediately; the result is in the run history. */
    async start(sourceId: string, actorId: string): Promise<string> {
      if (previewing.has(sourceId)) throw new CatalogRefusal('running');
      const source = await store.start(sourceId, 'manual', actorId);
      launch(source);
      return source.runId!;
    },
    /** Reads a few products with the same rules and saves nothing. */
    async preview(sourceId: string, signal?: AbortSignal): Promise<Preview> {
      if (previewing.has(sourceId)) throw new CatalogRefusal('running');
      const settings = await store.start(sourceId, 'preview', null);
      previewing.add(sourceId);
      const source = { ...settings, maxItems: 200, maxPages: PREVIEW_PAGES };
      const client = new ShopClient({ domain: source.domain, delayMs: Math.min(source.delayMs, 3000), network, signal,
        mayContinue: () => store.start(sourceId, 'preview', null).then(() => null, (error) => { if (error instanceof CatalogRefusal) return error.message; throw error; }) });
      const preview: Preview = { items: [], skipped: {}, pages: 0, error: null };
      try {
        for await (const found of adapterFor(source).collect(source, client)) {
          const result = 'product' in found ? normalizeProduct(found.product, source) : found;
          if ('skipped' in result) preview.skipped[result.skipped] = (preview.skipped[result.skipped] ?? 0) + 1;
          else if (preview.items.push(result.item) >= PREVIEW_ITEMS) break;
        }
      } catch (error) {
        if (!(error instanceof StopRun)) throw error;
        preview.error = error.message;
      } finally {
        previewing.delete(sourceId);
      }
      preview.pages = client.requests;
      return preview;
    },
    /** Starts everything that is due. A second call joins the one in progress. */
    runDue: () => (scheduling ??= schedule().finally(() => { scheduling = null; })),
    isActive: (runId: string) => active.has(runId),
    idle: async () => { while (active.size) await Promise.all([...active.values()].map((run) => run.done)); },
    async close(): Promise<void> {
      closing = true;
      for (const run of active.values()) run.stop.abort();
      await Promise.race([Promise.all([...active.values()].map((run) => run.done)), new Promise((done) => setTimeout(done, 8000).unref())]);
    },
  };
}

export const importer = createImporter();
export const importEnabled = () => env.CATALOG_IMPORT_ENABLED;
