// Append-only audit trail (#16). Writes admin actions and deletions to
// private.audit_log via public.write_audit, which only the service role may call
// (the private schema is not exposed to the API). The table is INSERT-only at the
// DB level (see supabase/security.sql) — even a compromised app role cannot
// rewrite history; only the service role reads it.
import { sentryErrorHandler } from './sentry.js';
import { supabaseAdmin } from './supabase.js';

export async function audit(entry: {
  actorId: string | null;
  action: string; // e.g. 'listing.delete', 'business.verify'
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    const { error } = await supabaseAdmin.rpc('write_audit', {
      p_actor: entry.actorId,
      p_action: entry.action,
      p_target_type: entry.targetType ?? null,
      p_target_id: entry.targetId ?? null,
      p_metadata: entry.metadata ?? {},
    });
    if (error) throw new Error(`Audit write failed: ${error.code ?? 'unknown'}`);
  } catch (error) {
    // Auditing must never break the request, but a missing trail must be visible.
    console.error(JSON.stringify({ level: 'error', msg: 'Audit write failed', action: entry.action, reason: error instanceof Error ? error.message : 'unknown' }));
    sentryErrorHandler(error);
  }
}
