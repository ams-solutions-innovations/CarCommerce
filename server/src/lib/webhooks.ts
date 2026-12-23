// Webhook signature verification (#15). External events (Supabase auth e-mail,
// Stripe payments) MUST be cryptographically verified before we act on them.
// Otherwise anyone who knows the URL can forge "payment succeeded".
//
// Supabase signs like Svix (Standard Webhooks): an HMAC-SHA256 over
// `${id}.${timestamp}.${body}` keyed by the (base64) part of a `whsec_...`
// secret, compared in constant time.
import crypto from 'node:crypto';

function timingSafeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

/**
 * Verify a Svix-style webhook (Supabase auth hook).
 * @param secret  the `whsec_...` signing secret
 * @param headers webhook-id / webhook-timestamp / webhook-signature
 * @param rawBody the EXACT received body bytes
 */
export function verifySvixSignature(
  secret: string,
  headers: { id?: string; timestamp?: string; signature?: string },
  rawBody: Buffer | string,
): boolean {
  const { id, timestamp, signature } = headers;
  if (!secret || !id || !timestamp || !signature) return false;

  // Reject stale events (replay protection): 5-minute tolerance.
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;

  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const signed = `${id}.${timestamp}.${typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', key).update(signed).digest('base64');

  // The header may carry multiple space-separated `v1,<sig>` entries.
  return signature
    .split(' ')
    .map((part) => part.split(',')[1] ?? part)
    .some((sig) => timingSafeEqual(sig, expected));
}

/**
 * Verify a Stripe webhook signature (the `Stripe-Signature` header). Same shape
 * as Stripe's SDK does internally: HMAC-SHA256 of `${t}.${body}` keyed by the
 * `whsec_...` endpoint secret, constant-time compared, with a replay window.
 */
export function verifyStripeSignature(
  secret: string,
  header: string | undefined,
  rawBody: Buffer | string,
  toleranceSeconds = 300,
): boolean {
  if (!secret || !header) return false;
  const parts = header.split(',').map((kv) => kv.trim().split('=') as [string, string]);
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  // While a secret is being rotated the header has one signature per secret.
  const signatures = parts.filter(([k, v]) => k === 'v1' && v).map(([, v]) => v);
  if (!Number.isFinite(t) || !signatures.length) return false;
  if (Math.abs(Date.now() / 1000 - t) > toleranceSeconds) return false;

  const body = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  return signatures.some((v1) => timingSafeEqual(v1, expected));
}
