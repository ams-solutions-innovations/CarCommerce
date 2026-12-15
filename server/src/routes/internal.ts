import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import { env } from '../config/env.js';
import { runCloseDueAuctions } from '../jobs/closeAuctions.js';
import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { r2 } from '../lib/r2.js';
import { redis } from '../lib/redis.js';
import { supabaseAdmin } from '../lib/supabase.js';

function requireCronSecret(req: FastifyRequest, reply: FastifyReply): boolean {
  if (!env.CRON_SECRET) {
    reply.code(503).send({ error: 'Cron not configured', statusCode: 503 });
    return false;
  }
  const header = req.headers['x-cron-secret'];
  if (header !== env.CRON_SECRET) {
    reply.code(401).send({ error: 'Invalid cron secret', statusCode: 401 });
    return false;
  }
  return true;
}

export const dependencyChecks = {
  redis: () => redis.ping().then(() => true).catch(() => false),
  supabase: () => supabaseAdmin.from('listings').select('id').limit(1).then(({ error }) => !error, () => false),
  r2: () => r2.send(new HeadBucketCommand({ Bucket: env.R2_BUCKET }), { abortSignal: AbortSignal.timeout(5000) }).then(() => true).catch(() => false),
  brevo: () => env.BREVO_API_KEY
    ? fetch('https://api.brevo.com/v3/account', { headers: { 'api-key': env.BREVO_API_KEY }, signal: AbortSignal.timeout(5000) }).then(r => r.ok).catch(() => false)
    : Promise.resolve(false),
};

export const internalRoutes: FastifyPluginAsync = async (app) => {
  // This is a non-destructive, authenticated diagnostic, separate from the
  // load balancer's readiness probe. A provider accepting a request is not a
  // delivery confirmation; Resend sending-only keys cannot list domains.
  app.get('/dependencies', async (req, reply) => {
    if (!requireCronSecret(req, reply)) return;
    const [redisOk, databaseOk, storageOk, brevoOk] = await Promise.all([
      dependencyChecks.redis(), dependencyChecks.supabase(), dependencyChecks.r2(), dependencyChecks.brevo(),
    ]);
    const checks = { redis: redisOk, supabase: databaseOk, r2: storageOk, brevo: brevoOk, resendConfigured: Boolean(env.RESEND_API_KEY) };
    const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
    if (failed.length) req.log.warn({ dependencies: failed }, 'Dependency diagnostic requires attention');
    return reply.code(failed.length ? 503 : 200).send({ status: failed.length ? 'degraded' : 'ok', checks, note: 'Provider delivery and sending-only permissions require an end-to-end test.' });
  });

  // Close due auctions + flip pre-bid windows into their live phase.
  app.post('/cron/close-auctions', async (req, reply) => {
    if (!requireCronSecret(req, reply)) return;
    const result = await runCloseDueAuctions();
    req.log.info(result, 'cron close-auctions');
    return reply.send({ ok: true, ...result });
  });
};
