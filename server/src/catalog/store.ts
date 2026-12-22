// Database side of the importer. Everything goes through service_role functions
// that check the approval again (supabase/migrations/20261224100000_catalog_ingest.sql).
import { supabaseAdmin } from '../lib/supabase.js';
import type { CatalogItem, SourceConfig } from './types.js';

export type Counters = Record<string, number | Record<string, number>>;
export type FinishStatus = 'ok' | 'partial' | 'failed' | 'stopped' | 'interrupted';

const MESSAGES: Record<string, string> = {
  not_found: 'Vir ne obstaja več.',
  not_approved: 'Vir ni odobren ali pa se je njegov naslov spremenil.',
  paused: 'Vir je na pavzi.',
  no_permission: 'Manjka opomba o pisnem dovoljenju.',
  no_url: 'Manjka naslov seznama izdelkov.',
  running: 'Zajem za ta vir že poteka.',
  retry_later: 'Trgovina je prosila za premor. Poskusite pozneje.',
  not_due: 'Vir je bil danes že zajet.',
  closed: 'Zajem je bil že zaključen.',
};
export const blockMessage = (code: string) => MESSAGES[code] ?? 'Zajem ni dovoljen.';

/** A refusal with a known reason, such as a missing approval. */
export class CatalogRefusal extends Error {
  readonly statusCode: number;
  constructor(readonly code: string) {
    super(blockMessage(code));
    this.statusCode = code === 'not_found' ? 404 : 409;
  }
}

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabaseAdmin.rpc(name, args);
  if (!error) return data as T;
  const code = /^catalog:([a-z_]+)$/.exec(error.message)?.[1];
  if (code && MESSAGES[code]) throw new CatalogRefusal(code);
  throw new Error(`${name} failed: ${error.code ?? ''} ${error.message}`);
}

export const catalogStore = {
  due: () => call<string[]>('catalog_due_sources', {}),
  start: (sourceId: string, trigger: 'manual' | 'schedule' | 'preview', actorId: string | null) =>
    call<SourceConfig>('catalog_start_run', { p_source: sourceId, p_trigger: trigger, p_actor: actorId }),
  heartbeat: (runId: string, counters: Counters) => call<string | null>('catalog_run_heartbeat', { p_run: runId, p_counters: counters }),
  save: (runId: string, items: CatalogItem[]) =>
    call<{ created: number; matched: number; updated: number }>('catalog_ingest_batch', { p_run: runId, p_items: items }),
  finish: (runId: string, status: FinishStatus, error: string | null, counters: Counters, retryAt: Date | null) =>
    call<{ status: string; error: string | null; removed: number }>('catalog_finish_run', {
      p_run: runId, p_status: status, p_error: error, p_counters: counters, p_retry_at: retryAt?.toISOString() ?? null }),
  expire: () => call<number>('catalog_expire_offers', {}),
};
export type CatalogStore = typeof catalogStore;
