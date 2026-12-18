// Rate limiting backed by Upstash Redis (distributed — works across multiple
// container instances, unlike in-memory limiting). A sliding window per client IP.
// Authenticated users are keyed by user id; everyone else by IP.
import fp from 'fastify-plugin';
import type { FastifyPluginAsync } from 'fastify';
import { Ratelimit } from '@upstash/ratelimit';
import { redis } from '../lib/redis.js';
import { alertBlock } from '../lib/abuse.js';
import { isBanned } from '../lib/honeypot.js';
import { isProd } from '../config/env.js';

// Global default limiter. Tighter per-route limiters can be created the same way
// and applied as a route preHandler (e.g. email/upload endpoints).
const globalLimiter = new Ratelimit({
  redis, timeout:0,
  limiter: Ratelimit.slidingWindow(120, '1 m'), // 120 req / minute / client
  analytics: true,
  prefix: 'rl:global',
});

export const writeLimiter = new Ratelimit({
  redis, timeout:0,
  limiter: Ratelimit.slidingWindow(20, '1 m'), // mutations: 20 / minute
  prefix: 'rl:write',
});

// ── IP-keyed limiters (NOT account-keyed) ────────────────────────────────────
// Abuse-prone endpoints are throttled by IP so an attacker can't bypass the cap
// by spinning up many accounts. Sending/contact/lead flows use these.
export const ipEmailLimiter = new Ratelimit({
  redis, timeout:0,
  limiter: Ratelimit.slidingWindow(5, '1 h'), // 5 outbound messages / hour / IP
  prefix: 'rl:email-ip',
});

// Independent distributed caps prevent rotating IPs or listing IDs from
// bypassing the contact endpoint's hourly quota.
export const contactUserLimiter = new Ratelimit({ redis, timeout:0, limiter: Ratelimit.slidingWindow(10, '1 h'), prefix: 'rl:contact-user' });
export const contactListingLimiter = new Ratelimit({ redis, timeout:0, limiter: Ratelimit.slidingWindow(20, '1 h'), prefix: 'rl:contact-listing' });
export const contactOwnerLimiter = new Ratelimit({ redis, timeout:0, limiter: Ratelimit.slidingWindow(30, '1 h'), prefix: 'rl:contact-owner' });

export async function enforceContactLimit(limiter: Ratelimit, key: string) {
  const { success } = await limiter.limit(key);
  if (!success) throw Object.assign(new Error('Preveč zahtevkov, poskusite kasneje'), { statusCode: 429 });
}

export const revealLimiter = new Ratelimit({redis,limiter:Ratelimit.slidingWindow(5,'1 h'),prefix:'rl:reveal',timeout:0});
export const ipUploadLimiter = new Ratelimit({
  redis, timeout:0,
  limiter: Ratelimit.slidingWindow(15, '1 m'), // 15 image requests / minute / IP
  prefix: 'rl:upload-ip',
});

/**
 * Enforce a limiter keyed by client IP. Throws a 429 (statusCode set) on limit.
 * Always on (even in dev) so the IP throttle is testable; callers gate per-env.
 */
export async function enforceIpLimit(limiter: Ratelimit, ip: string) {
  const { success, reset } = await limiter.limit(`ip:${ip}`);
  if (!success) {
    await alertBlock('IP', ip, Math.max(1,Math.ceil((reset-Date.now())/1000))).catch(()=>{});
    throw Object.assign(new Error('Preveč zahtevkov, poskusite kasneje'), {
      statusCode: 429, retryAfter: Math.max(1, Math.ceil((reset - Date.now()) / 1000)),
    });
  }
}

function clientKey(req: { ip: string; user: { id: string } | null }) {
  return req.user?.id ?? req.ip;
}

const plugin: FastifyPluginAsync = async (app) => {
  // Skip rate limiting in non-prod so local dev isn't throttled.
  if (!isProd) return;

  app.addHook('onRequest', async (req, reply) => {
    if (req.url === '/healthz' || req.url === '/readyz') return;
    // Honeypot-banned IPs are blocked cheaply before any further work.
    if (await isBanned(req.ip)) {
      return reply.code(403).send({ error: 'Forbidden', statusCode: 403 });
    }
    const { success, limit, remaining, reset } = await globalLimiter.limit(clientKey(req));
    reply.header('X-RateLimit-Limit', limit);
    reply.header('X-RateLimit-Remaining', remaining);
    reply.header('X-RateLimit-Reset', reset);
    if (!success) {
      const seconds = Math.max(1, Math.ceil((reset-Date.now())/1000));
      reply.header('Retry-After',seconds);
      await alertBlock(req.user ? 'account':'IP',clientKey(req),seconds).catch(()=>{});
      reply.code(429).send({ error: 'Too many requests', statusCode: 429 });
    }
  });
};

export const rateLimitPlugin = fp(plugin, { name: 'rate-limit', dependencies: ['auth'] });
