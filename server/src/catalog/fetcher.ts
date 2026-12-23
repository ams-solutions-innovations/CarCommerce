// The only way the importer reaches a shop. Every request, redirects included,
// must be https on the approved domain, resolve to a public address, be allowed
// by robots.txt and wait its turn. No cookies, no login, no scripts.
import { lookup } from 'node:dns/promises';
import https from 'node:https';
import type { IncomingMessage } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { pipeline } from 'node:stream';
import { createGunzip } from 'node:zlib';
import { isPrivateIp } from '../lib/ssrf.js';
import { PageError, StopRun } from './types.js';
import { parseRobots, ROBOTS_ALLOW_ALL, ROBOTS_DENY_ALL, type Robots } from './robots.js';

export const AGENT_NAME = 'CarcommerceBot';
export const USER_AGENT = `${AGENT_NAME}/1.0 (price comparison import with shop permission)`;

const MB = 1024 * 1024;
export const LIMITS = { robots: 512 * 1024, page: 4 * MB, sitemap: 50 * MB, feed: 60 * MB };
const REDIRECTS = 3;
const MAX_CRAWL_DELAY_MS = 120_000;
const HEADERS_MS = 20_000;
const BODY_MS = 120_000;
const DEFAULT_RETRY_MS = 60 * 60_000;
const MAX_RETRY_MS = 7 * 24 * 60 * 60_000;

export interface Network {
  resolve(host: string): Promise<{ address: string; family: number }[]>;
  /** Connects to exactly this address, so a second DNS answer cannot redirect us. */
  request(url: URL, address: { address: string; family: number }, headers: Record<string, string>, signal: AbortSignal): Promise<IncomingMessage>;
}

export const internet: Network = {
  resolve: (host) => lookup(host, { all: true }),
  request: (url, address, headers, signal) => new Promise((done, fail) => {
    https.get(url, {
      headers, signal, agent: false,
      lookup: (_host, options, callback) => {
        if (options.all) (callback as unknown as (e: null, a: typeof address[]) => void)(null, [address]);
        else callback(null, address.address, address.family);
      },
    }, done).on('error', fail);
  }),
};

export interface ClientOptions {
  domain: string;
  delayMs: number;
  network?: Network;
  /** Checks the approval again; a returned text ends the run. */
  mayContinue: () => Promise<string | null>;
  signal?: AbortSignal;
}

export interface Fetched { url: URL; body: Buffer; contentType: string }

export function onDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith('.' + domain);
}

/** An address found in a feed or sitemap, or null when it may not be opened. */
export function shopUrl(raw: string, domain: string): URL | null {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !onDomain(url.hostname, domain)) return null;
  url.hash = '';
  return url;
}

export function retryTime(header: string | undefined, now = Date.now()): Date {
  const seconds = Number(header);
  const date = header && !Number.isFinite(seconds) ? Date.parse(header) : NaN;
  const wait = header && Number.isFinite(seconds) ? seconds * 1000 : Number.isFinite(date) ? date - now : DEFAULT_RETRY_MS;
  return new Date(now + Math.min(MAX_RETRY_MS, Math.max(60_000, wait)));
}

export class ShopClient {
  requests = 0;
  private robots = new Map<string, Robots>();
  private lastRequest = 0;
  private busy = false;
  private readonly network: Network;

  constructor(private readonly options: ClientOptions) {
    this.network = options.network ?? internet;
  }

  accepts(raw: string): URL | null {
    return shopUrl(raw, this.options.domain);
  }

  async get(raw: string | URL, maxBytes: number, accept: string): Promise<Fetched> {
    // One request at a time per shop, whatever an adapter does.
    if (this.busy) throw new Error('Parallel requests to a shop are not allowed');
    this.busy = true;
    try {
      let url = this.accepts(String(raw));
      if (!url) throw new PageError('Naslov ni na odobreni domeni.');
      for (let hop = 0; hop <= REDIRECTS; hop++) {
        const robots = await this.robotsFor(url);
        if (robots === ROBOTS_DENY_ALL) throw new PageError('Datoteke robots.txt ni bilo mogoče prebrati.');
        if (!robots.allowed(url.pathname + url.search)) throw new PageError(ROBOTS_DENIED);
        const result = await this.once(url, maxBytes, accept, robots.crawlDelayMs);
        if (!('location' in result)) return result;
        const next = this.accepts(new URL(result.location, url).href);
        if (!next) throw new PageError('Stran preusmerja na drugo domeno.');
        url = next;
      }
      throw new PageError('Preveč preusmeritev.');
    } finally {
      this.busy = false;
    }
  }

  private async robotsFor(url: URL): Promise<Robots> {
    const known = this.robots.get(url.host);
    if (known) return known;
    let robots = ROBOTS_DENY_ALL;
    let target: URL | null = new URL('/robots.txt', url);
    try {
      for (let hop = 0; hop <= REDIRECTS && target; hop++) {
        const result: Fetched | { location: string } = await this.once(target, LIMITS.robots, 'text/plain', 0);
        if (!('location' in result)) { robots = parseRobots(result.body.toString('utf8'), AGENT_NAME); break; }
        target = this.accepts(new URL(result.location, target).href);
      }
    } catch (error) {
      if (!(error instanceof PageError)) throw error;
      // No file means no rules. A file that cannot be read means "do not enter".
      if (error.message === NOT_FOUND) robots = ROBOTS_ALLOW_ALL;
    }
    this.robots.set(url.host, robots);
    return robots;
  }

  private async once(url: URL, maxBytes: number, accept: string, crawlDelayMs: number): Promise<Fetched | { location: string }> {
    const { signal } = this.options;
    const pause = Math.max(this.options.delayMs, Math.min(crawlDelayMs, MAX_CRAWL_DELAY_MS)) - (Date.now() - this.lastRequest);
    if (this.lastRequest && pause > 0) await sleep(pause, undefined, { signal }).catch(() => {});
    if (signal?.aborted) throw new StopRun('Zajem je bil prekinjen.', 'interrupted');
    const blocked = await this.options.mayContinue();
    if (blocked) throw new StopRun(blocked, 'stopped');

    const timeout = AbortSignal.timeout(HEADERS_MS + BODY_MS);
    const done = new AbortController();
    const both = AbortSignal.any([timeout, done.signal, ...(signal ? [signal] : [])]);
    this.requests++;
    try {
      const addresses = await this.network.resolve(url.hostname);
      if (!addresses.length || addresses.some((a) => isPrivateIp(a.address))) throw new StopRun('Naslov trgovine ne vodi na javni strežnik.');
      const headers = { 'User-Agent': USER_AGENT, Accept: accept, 'Accept-Encoding': 'gzip', 'Accept-Language': 'sl' };
      const headersLate = AbortSignal.timeout(HEADERS_MS);
      const response = await Promise.race([
        this.network.request(url, addresses[0]!, headers, both),
        new Promise<never>((_, fail) => headersLate.addEventListener('abort', () => fail(new PageError('Trgovina ne odgovarja.')), { once: true })),
      ]);
      const status = response.statusCode ?? 0;
      if (status !== 200) response.destroy();
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) return { location: response.headers.location };
      if (status === 401 || status === 403) throw new StopRun(`Trgovina je zavrnila dostop (${status}).`, 'stopped', retryTime(response.headers['retry-after']));
      if (status === 429 || (status === 503 && response.headers['retry-after'])) {
        throw new StopRun(`Trgovina je prosila za premor (${status}).`, 'stopped', retryTime(response.headers['retry-after']));
      }
      if (status === 404 || status === 410) throw new PageError(NOT_FOUND);
      if (status !== 200) throw new PageError(`Trgovina je vrnila napako ${status}.`);
      const body = await readBody(response, maxBytes);
      return { url, body, contentType: String(response.headers['content-type'] ?? '').toLowerCase() };
    } catch (error) {
      if (error instanceof StopRun || error instanceof PageError) throw error;
      if (signal?.aborted) throw new StopRun('Zajem je bil prekinjen.', 'interrupted');
      throw new PageError(timeout.aborted ? 'Prenos je trajal predolgo.' : 'Povezava s trgovino ni uspela.');
    } finally {
      done.abort();
      this.lastRequest = Date.now();
    }
  }
}

export const NOT_FOUND = 'Stran ne obstaja.';
export const ROBOTS_DENIED = 'Datoteka robots.txt ne dovoli branja tega naslova.';

/** Reads at most maxBytes, counted after decompression. */
async function readBody(response: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const encoding = String(response.headers['content-encoding'] ?? '').toLowerCase();
  if (encoding && !['gzip', 'x-gzip', 'identity'].includes(encoding)) { response.destroy(); throw new PageError('Neznano stiskanje podatkov.'); }
  // pipeline passes a broken connection on, so a cut-off file is never taken as complete.
  let body = await collect(encoding.includes('gzip') ? pipeline(response, createGunzip(), () => {}) : response, maxBytes);
  // Files such as sitemap.xml.gz arrive compressed without saying so.
  if (body[0] === 0x1f && body[1] === 0x8b) {
    const gunzip = createGunzip();
    gunzip.end(body);
    body = await collect(gunzip, maxBytes);
  }
  return body;
}

async function collect(stream: AsyncIterable<Buffer>, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  // Leaving the loop early closes the stream and with it the connection.
  for await (const chunk of stream) {
    size += chunk.length;
    if (size > maxBytes) throw new PageError('Datoteka je prevelika.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

/** Decodes text by the declared charset; Slovenian shops still use windows-1250. */
export function decode({ body, contentType }: Fetched): string {
  const head = body.subarray(0, 1024).toString('latin1');
  const label = /charset=["']?([\w-]+)/.exec(contentType)?.[1] ?? /^\s*<\?xml[^>]*encoding=["']([\w-]+)/.exec(head)?.[1]
    ?? /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8';
  try { return new TextDecoder(label).decode(body); } catch { return new TextDecoder().decode(body); }
}
