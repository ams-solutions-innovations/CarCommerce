import { authGate } from './routes/authGate.js';
import { activeBlocks } from './lib/abuse.js';
import { timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
// Builds and configures the Fastify instance. Kept separate from index.ts so it
// can be imported by tests without binding a port.
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import cookie from '@fastify/cookie';
import rawBody from 'fastify-raw-body';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import { env, corsOrigins, isProd } from './config/env.js';
import { authPlugin } from './plugins/auth.js';
import { typesense } from './lib/typesense.js';
import { rateLimitPlugin } from './plugins/rateLimit.js';
import { sentryErrorHandler } from './lib/sentry.js';
import { healthRoutes } from './routes/health.js';
import { uploadRoutes } from './routes/uploads.js';
import { searchRoutes } from './routes/search.js';
import { listingRoutes } from './routes/listings.js';
import { auctionRoutes } from './routes/auctions.js';
import { searchAlertRoutes } from './routes/searchAlerts.js';
import { leadRoutes } from './routes/leads.js';
import { emailRoutes } from './routes/emails.js';
import { webhookRoutes } from './routes/webhooks.js';
import { internalRoutes } from './routes/internal.js';
import { catalogRoutes } from './routes/catalog.js';
import { importer } from './catalog/run.js';
import { accountRoutes } from './routes/account.js';
import { retryAccountCleanups } from './lib/accountCleanup.js';

// (#4) Secure defaults for any cookie we set. Sessions are Bearer-token based,
// but anything cookie-borne (CSRF token, SSR session) MUST carry these.
export const SECURE_COOKIE = {
  httpOnly: true,
  secure: true, // HTTPS only
  sameSite: 'strict' as const,
  path: '/',
};

// (#11) Strict Content Security Policy. Allow-list only the origins we actually
// call. connect-src is derived from configured services so it stays in sync.
function buildCsp() {
  const supabase = env.SUPABASE_URL;
  const posthog = env.POSTHOG_HOST;
  return {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"], // anti-clickjacking
      formAction: ["'self'"],
      scriptSrc: ["'self'", 'https://challenges.cloudflare.com'], // Turnstile
      frameSrc: ['https://challenges.cloudflare.com'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:', env.R2_PUBLIC_BASE_URL, supabase],
      connectSrc: [
        "'self'",
        supabase,
        `wss://${supabase.replace(/^https?:\/\//, '')}`, // Supabase realtime
        ...(typesense ? [`${env.TYPESENSE_PROTOCOL}://${env.TYPESENSE_HOST}`] : []),
        posthog,
        'https://*.ingest.sentry.io',
        'https://*.ingest.de.sentry.io',
      ],
      upgradeInsecureRequests: isProd ? [] : null,
    },
  };
}

export async function buildApp() {
  const app = Fastify({
    // The readable log is printed by a thread that at times kept a finished test from ending on Linux.
    logger: env.NODE_ENV === 'test' ? false : isProd
      ? { level: 'info' }
      : { level: 'debug', transport: { target: 'pino-pretty' } },
    trustProxy: false,
    bodyLimit: 2 * 1024 * 1024,
  });

  // ── Security headers + CORS ──────────────────────────────────────────
  // Only the authenticated edge can supply the client address. Never trust a client XFF chain.
  app.addHook('onRequest', async (req, reply) => {
    const supplied = Buffer.from(String(req.headers['x-cc-gateway'] ?? ''));
    delete req.headers['x-cc-gateway'];
    if (!env.GATEWAY_SECRET || ['/readyz','/healthz'].includes(req.url) || req.url.startsWith('/internal/')) return;
    const secret = Buffer.from(env.GATEWAY_SECRET);
    const ip = req.headers['x-cc-ip'];
    if (typeof ip !== 'string' || !isIP(ip) || supplied.length !== secret.length || !timingSafeEqual(secret, supplied)) {
      return reply.code(403).send({ error: 'Forbidden' });
    }
    Object.defineProperty(req, 'ip', { value: ip });
  });
  await app.register(helmet, {
    contentSecurityPolicy: buildCsp(),
    hsts: isProd ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
    crossOriginResourcePolicy: { policy: 'same-site' },
    referrerPolicy: { policy: 'no-referrer' },
  });
  await app.register(cors, { origin: corsOrigins, credentials: true, exposedHeaders: ['Retry-After', 'X-Supabase-Api-Version'] });
  await app.register(cookie, { parseOptions: SECURE_COOKIE });

  // (#15) Raw body (opt-in per route) so webhook signatures verify over the exact
  // received bytes, not a re-serialized object.
  await app.register(rawBody, { field: 'rawBody', global: false, encoding: false });

  // ── Cross-cutting plugins ────────────────────────────────────────────
  // Order matters: auth decorates request.user, which the rate limiter keys on.
  await app.register(authPlugin);
  await app.register(rateLimitPlugin);
  const cleanupTimer = setInterval(() => { void retryAccountCleanups().catch(error => app.log.error({ err: error }, 'Account cleanup scan failed')); }, 60000);
  cleanupTimer.unref();
  app.addHook('onClose', async () => { clearInterval(cleanupTimer); await importer.close(); });

  // Register before child plugins inherit the parent error handler.
  // ── Error handling (#17) ─────────────────────────────────────────────
  // Validation → 400 with field issues. Everything else → generic message + an
  // error UUID the user can quote; the full error (incl. any DB detail / stack)
  // goes ONLY to Sentry + server logs, never to the client.
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: 'Neveljaven vnos',
        statusCode: 400,
        issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }

    const status = (error as { statusCode?: number }).statusCode ?? 500;
    const message = error instanceof Error ? error.message : 'Napaka';
    if (status < 500) {
      const retryAfter = (error as { retryAfter?: number }).retryAfter;
      if (status === 429 && retryAfter) reply.header('Retry-After', retryAfter);
      // Expected client errors (401/403/404/429): safe message, no UUID noise.
      return reply.code(status).send({ error: message, statusCode: status });
    }

    const errorId = randomUUID();
    sentryErrorHandler(error, request, errorId);
    request.log.error({ err: error, errorId }, 'unhandled error');
    return reply.code(500).send({
      error: 'Prišlo je do napake. Navedite to kodo ob prijavi težave.',
      errorId,
      statusCode: 500,
    });
  });

  // ── Routes ───────────────────────────────────────────────────────────
  await app.register(healthRoutes); // /healthz, /readyz — unprefixed for the ALB
  await app.register(webhookRoutes, { prefix: '/webhooks' }); // raw-body, signed
  await app.register(internalRoutes, { prefix: '/internal' }); // cron-secret guarded
  await app.register(
    async (api) => {
      api.get('/admin/security', {preHandler:api.requireAdmin},async (_req, reply) => {
        reply.header('Cache-Control','no-store');
        return { blocks: await activeBlocks() };
      });
      api.addHook('onResponse',async (req,reply)=>{
        if(reply.statusCode===429) req.log.warn({ route:req.routeOptions.url, status:429 },'Request limited');
      });
      await api.register(authGate);
      await api.register(uploadRoutes);
      await api.register(searchRoutes);
      await api.register(listingRoutes);
      await api.register(auctionRoutes);
      await api.register(searchAlertRoutes);
      await api.register(leadRoutes);
      await api.register(emailRoutes);
      await api.register(accountRoutes);
      await api.register(catalogRoutes);
    },
    { prefix: '/api' },
  );

  return app;
}
