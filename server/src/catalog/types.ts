// Shared shapes of the price importer. An adapter only finds products on one
// kind of source; checking, matching and saving are the same for all of them.
import type { ShopClient } from './fetcher.js';

export type SourceKind = 'feed' | 'sitemap';

/** Settings returned by public.catalog_start_run. */
export interface SourceConfig {
  runId: string | null;
  sourceId: string;
  domain: string;
  name: string;
  kind: SourceKind;
  sourceUrl: string;
  urlContains: string;
  category: 'oboje' | 'deli' | 'gume';
  vehicleCategory: string;
  useImages: boolean;
  maxItems: number;
  maxPages: number;
  delayMs: number;
}

/** A product exactly as the shop describes it, still unchecked. */
export interface RawProduct {
  id?: string;
  title?: string;
  description?: string;
  brand?: string;
  url?: string;
  image?: string;
  price?: string;
  currency?: string;
  availability?: string;
  condition?: string;
  gtin?: string;
  mpn?: string;
  category?: string;
  /** Extra named values, such as tyre width or season. Keys are lower case. */
  extra?: Record<string, string>;
}

export interface CatalogItem {
  externalId: string;
  url: string;
  title: string;
  brand: string;
  imageUrl: string;
  price: number;
  inStock: boolean | null;
  itemType: 'tire' | 'part';
  vehicleCategory: string;
  attributes: Record<string, string | number | boolean>;
}

export type Found = { product: RawProduct } | { skipped: string };

export interface AdapterResult {
  /** False when something was cut off or failed, so missing products mean nothing. */
  complete: boolean;
  note?: string;
}

/**
 * One way of reading a shop. To support a shop that needs special handling, add
 * an adapter and register it by domain in run.ts. It must only use `client`,
 * which enforces the approval, robots.txt, delays and limits.
 */
export interface CatalogAdapter {
  collect(source: SourceConfig, client: ShopClient): AsyncGenerator<Found, AdapterResult>;
}

/** Ends the whole run. `message` is shown to the administrator, in Slovenian. */
export class StopRun extends Error {
  constructor(message: string, readonly status: 'failed' | 'stopped' | 'interrupted' = 'failed', readonly retryAt: Date | null = null) {
    super(message);
  }
}

/** One page could not be read; the run may continue without it. */
export class PageError extends Error {}
