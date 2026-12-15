// Cloudflare Turnstile server-side verification. Use on endpoints a bot could
// abuse (contact-seller, lead submission). Auth login/register use Supabase's
// NATIVE captcha integration instead (token passed to supabase-js) — see
// src/lib/auth.js — so they aren't verified here.
//
// No-op (returns true) when TURNSTILE_SECRET_KEY is unset, so local dev works.
import type { FastifyRequest, FastifyReply } from 'fastify';
import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import { redis } from './redis.js';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export const turnstileReplay = {
  async claim(tokenHash: string): Promise<boolean> {
    return await redis.set(`turnstile:used:${tokenHash}`, '1', { nx: true, ex: 300 }) === 'OK';
  },
};

export async function verifyTurnstile(token: string | undefined, action: string, ip?: string): Promise<boolean> {
  if (!env.TURNSTILE_SECRET_KEY) return true; // disabled (dev)
  const hostnames = new Set((env.TURNSTILE_HOSTNAMES ?? '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean));
  if (!token || token.length > 2048 || !hostnames.size) return false;
  // Cloudflare's replay detection is eventually consistent. Claim a hash of
  // the response atomically across API instances before calling Siteverify.
  const tokenHash = createHash('sha256').update(token).digest('hex');
  try {
    if (!await turnstileReplay.claim(tokenHash)) return false;
  } catch {
    return false;
  }
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
  if (ip) body.append('remoteip', ip);
  try {
    const res = await fetch(VERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean; action?: string; hostname?: string };
    return data.success === true && data.action === action && typeof data.hostname === 'string' && hostnames.has(data.hostname.toLowerCase());
  } catch {
    return false; // fail closed
  }
}

/** preHandler: rejects the request unless a valid Turnstile token is present. */
export function requireTurnstile(action: string) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const token = (req.body as { turnstileToken?: string } | undefined)?.turnstileToken;
    if (!await verifyTurnstile(token, action, req.ip)) {
      reply.code(403).send({ error: 'Preverjanje (captcha) ni uspelo', statusCode: 403 });
    }
  };
}
