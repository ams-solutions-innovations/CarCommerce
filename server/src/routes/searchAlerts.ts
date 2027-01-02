// A person's saved searches with e-mail alerts (CarCommerce). A search is kept as
// the address of the results page, which the portal and the app both write.
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { env, isProd } from '../config/env.js';
import { ALERT_PLATFORM, alertRpc, matchingListings, type SearchAlert } from '../lib/searchAlerts.js';
import { alertQuery, hasAlertFilter } from '../search/matcher.gen.js';
import { enforceContactLimit, writeLimiter } from '../plugins/rateLimit.js';

const name = z.string().trim().min(1).max(80).regex(/^[^\p{Cc}]*$/u);
const query = z.string().min(1).max(4000);
const created = z.object({ name, query }).strip();
const changed = z.object({ name: name.optional(), query: query.optional(), active: z.boolean().optional() }).strip();
const idParam = (req: FastifyRequest) => z.object({ id: z.string().uuid() }).parse(req.params).id;
const refuse = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });

// What is kept: readable by the matcher and narrow enough not to send everything.
function kept(source: string): string {
  const result: string = alertQuery(source);
  if (!hasAlertFilter(result)) throw refuse('Za obvestilo izberite vsaj en filter.');
  if (result.length > 4000) throw refuse('Filtrov je preveč za eno obvestilo.');
  return result;
}

export const searchAlertRoutes: FastifyPluginAsync = async (app) => {
  const whenOn = async (_req: FastifyRequest, reply: FastifyReply) => {
    if (!env.SEARCH_ALERTS_ENABLED) return reply.code(404).send({ error: 'Not found', statusCode: 404 });
  };
  const read = { preHandler: [app.requireAuth, whenOn] };
  const write = {
    preHandler: [app.requireAuth, whenOn, async (req: FastifyRequest) => {
      if (isProd) await enforceContactLimit(writeLimiter, `search-alert:${req.user!.id}`);
    }],
  };
  const list = (req: FastifyRequest) =>
    alertRpc<SearchAlert[]>('list_search_alerts', { p_user: req.user!.id, p_platform: ALERT_PLATFORM });
  const save = (req: FastifyRequest, id: string | null, values: { name?: string; query?: string; active?: boolean }, seen: string[] | null) =>
    alertRpc<SearchAlert>('save_search_alert', {
      p_user: req.user!.id, p_platform: ALERT_PLATFORM, p_id: id,
      p_name: values.name ?? null, p_query: values.query ?? null, p_active: values.active ?? null, p_seen: seen,
    });

  app.get('/search-alerts/config', async () => ({ enabled: env.SEARCH_ALERTS_ENABLED }));

  // The link in the mail opens a portal page with a button, so mail scanners that
  // follow links do not switch anything off. Works with the switch off too.
  app.post('/search-alerts/unsubscribe', async (req) => {
    const { token } = z.object({ token: z.string().uuid() }).parse(req.body);
    await alertRpc('stop_search_alert', { p_token: token });
    return { ok: true };
  });

  app.get('/search-alerts', read, async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    return list(req);
  });

  app.post('/search-alerts', write, async (req, reply) => {
    const input = created.parse(req.body);
    const search = kept(input.query);
    const alert = await save(req, null, { name: input.name, query: search }, await matchingListings(search));
    return reply.code(201).send(alert);
  });

  app.put('/search-alerts/:id', write, async (req) => {
    const id = idParam(req);
    const input = changed.parse(req.body);
    const current = (await list(req)).find((alert) => alert.id === id);
    if (!current) throw refuse('Obvestilo ne obstaja več.', 404);
    const search = input.query === undefined ? undefined : kept(input.query);
    // New filters and the end of a pause start from what is listed now.
    const restarts = (search !== undefined && search !== current.query) || (input.active === true && !current.active);
    const seen = restarts ? await matchingListings(search ?? current.query) : null;
    return save(req, id, { ...input, query: search }, seen);
  });

  app.delete('/search-alerts/:id', write, async (req, reply) => {
    await alertRpc('delete_search_alert', { p_user: req.user!.id, p_id: idParam(req) });
    return reply.code(204).send();
  });
};
