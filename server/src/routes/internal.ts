import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import { env } from '../config/env.js';
import { importEnabled, importer } from '../catalog/run.js';
import { runAuctionJobs } from '../lib/auctionJobs.js';
import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { r2 } from '../lib/r2.js';
import { redis } from '../lib/redis.js';
import { supabaseAdmin } from '../lib/supabase.js';
import { emailAvailable } from '../lib/email.js';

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
};

export const internalRoutes: FastifyPluginAsync = async (app) => {
  // This is a non-destructive, authenticated diagnostic, separate from the
  // load balancer's readiness probe. A provider accepting a request is not a
  // delivery confirmation. Send-only keys cannot read account information.
  app.get('/dependencies', async (req, reply) => {
    if (!requireCronSecret(req, reply)) return;
    const [redisOk, databaseOk, storageOk] = await Promise.all([
      dependencyChecks.redis(), dependencyChecks.supabase(), dependencyChecks.r2(),
    ]);
    const checks = { redis: redisOk, supabase: databaseOk, r2: storageOk,
      avtoMailConfigured: emailAvailable('avto'), navtikaMailConfigured: emailAvailable('navtika') };
    const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
    if (failed.length) req.log.warn({ dependencies: failed }, 'Dependency diagnostic requires attention');
    return reply.code(failed.length ? 503 : 200).send({ status: failed.length ? 'degraded' : 'ok', checks, note: 'Provider delivery and sending-only permissions require an end-to-end test.' });
  });

  // The same work the in-process timer does; safe to run alongside it.
  app.post('/cron/close-auctions', async (req, reply) => {
    if (!requireCronSecret(req, reply)) return;
    if (!env.AUCTIONS_ENABLED) return reply.send({ ok: true, enabled: false });
    const result = await runAuctionJobs(req.log);
    req.log.info(result, 'cron close-auctions');
    return reply.send({ ok: true, ...result });
  });

  // Collect prices from approved shops that were not read today. Works in the
  // background; results are in public.scraping_runs.
  app.post('/cron/scrape-catalog', async (req, reply) => {
    if (!requireCronSecret(req, reply)) return;
    if (!importEnabled()) return reply.send({ ok: true, enabled: false });
    void importer.runDue().then((started) => req.log.info({ started }, 'cron scrape-catalog'), (err) => req.log.error({ err }, 'cron scrape-catalog failed'));
    return reply.code(202).send({ ok: true, enabled: true });
  });
};
