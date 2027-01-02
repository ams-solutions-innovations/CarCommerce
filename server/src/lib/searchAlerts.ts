// E-mail alerts for new listings, CarCommerce only. The portal's own search rules
// decide what matches (search/matcher.gen.ts); the database keeps the searches,
// the listings still to be compared and what was already sent.
import { alertMatcher } from '../search/matcher.gen.js';
import { supabaseAdmin } from './supabase.js';

export const ALERT_PLATFORM = 'avto';

type Log = { info: (data: object, message: string) => void; warn: (data: object, message: string) => void };
type Row = Record<string, unknown> & { id: string; owner_id: string };
type Matches = (row: Row) => boolean;
export interface SearchAlert { id: string; name: string; query: string; active: boolean; created_at: string }

/** Rule violations carry a Slovenian text for the user; anything else is a fault. */
export async function alertRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabaseAdmin.rpc(name, args);
  if (!error) return data as T;
  const status = Number(/^PT(4\d\d)$/.exec(error.code ?? '')?.[1]);
  if (status) throw Object.assign(new Error(error.message), { statusCode: status });
  throw Object.assign(new Error(`Alert database call failed: ${name} ${error.code ?? ''}`), { statusCode: 500 });
}

// One listing or search that cannot be read must not stop all the others.
function matcher(query: string, log?: Log, alert?: string): Matches {
  try {
    const matches = alertMatcher(query);
    return (row) => {
      try {
        return matches(row);
      } catch {
        log?.warn({ alert, listing: row.id }, 'A listing could not be compared with an alert');
        return false;
      }
    };
  } catch {
    log?.warn({ alert }, 'An alert could not be read');
    return () => false;
  }
}

const COLUMNS = 'id,owner_id,platform,item_type,status,title,description,brand,model,year,price,data,created_at,updated_at';

/** The listings that match now. A new or changed alert does not send these. */
export async function matchingListings(query: string): Promise<string[]> {
  const matches = matcher(query);
  const ids: string[] = [];
  for (let after = ''; ;) {
    let page = supabaseAdmin.from('listings').select(COLUMNS)
      .eq('platform', ALERT_PLATFORM).eq('status', 'active').eq('item_type', 'vehicle').order('id').limit(500);
    if (after) page = page.gt('id', after);
    const { data, error } = await page;
    if (error) throw error;
    const rows = (data ?? []) as Row[];
    for (const row of rows) if (matches(row)) ids.push(row.id);
    if (rows.length < 500) return ids;
    after = rows[rows.length - 1]!.id;
  }
}

async function activeAlerts() {
  const all: { id: string; user_id: string; query: string }[] = [];
  for (let after: string | null = null; ;) {
    const page: typeof all = await alertRpc('active_search_alerts', { p_platform: ALERT_PLATFORM, p_after: after, p_limit: 500 });
    all.push(...page);
    if (page.length < 500) return all;
    after = page[page.length - 1]!.id;
  }
}

/** Compares the listings published or changed since the last run with every alert. */
export async function compareListings(log: Log): Promise<number> {
  const size = 100;
  let added = 0;
  for (let round = 0; round < 10; round++) {
    const waiting = await alertRpc<{ mark: number; listing: Row }[]>('pending_alert_listings', { p_limit: size });
    if (!waiting.length) break;
    const pairs: { alert_id: string; listing_id: string }[] = [];
    for (const alert of await activeAlerts()) {
      const matches = matcher(alert.query, log, alert.id);
      for (const { listing } of waiting) {
        if (listing.owner_id !== alert.user_id && matches(listing)) pairs.push({ alert_id: alert.id, listing_id: listing.id });
      }
    }
    added += await alertRpc<number>('finish_alert_listings', {
      p_listings: waiting.map(({ mark, listing }) => ({ id: listing.id, mark })), p_matches: pairs,
    });
    if (waiting.length < size) break;
  }
  return added;
}
