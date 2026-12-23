// Signed webhook receivers (#15). These run OUTSIDE /api, use the raw body
// (config.rawBody) so the signature verifies over exact bytes, and are anonymous
// (no JWT) — trust comes from the cryptographic signature, nothing else.
import type { FastifyPluginAsync } from 'fastify';
import { verifySvixSignature, verifyStripeSignature } from '../lib/webhooks.js';
import { z } from 'zod';
import { env, isProduction } from '../config/env.js';
import { authEmailHook } from './authEmail.js';
import { auctionRpc } from './auctions.js';

export const webhookRoutes: FastifyPluginAsync = async (app) => {
  await app.register(authEmailHook);
  // Resend delivery/bounce/complaint events.
  app.post('/resend', { config: { rawBody: true } }, async (req, reply) => {
    if (!env.RESEND_WEBHOOK_SECRET) {
      return reply.code(503).send({ error: 'Webhook not configured', statusCode: 503 });
    }
    const ok = verifySvixSignature(
      env.RESEND_WEBHOOK_SECRET,
      {
        id: req.headers['svix-id'] as string | undefined,
        timestamp: req.headers['svix-timestamp'] as string | undefined,
        signature: req.headers['svix-signature'] as string | undefined,
      },
      (req.rawBody as Buffer) ?? Buffer.from(''),
    );
    if (!ok) return reply.code(401).send({ error: 'Invalid signature', statusCode: 401 });

    const event = JSON.parse((req.rawBody as Buffer).toString('utf8')) as { type?: string };
    req.log.info({ type: event.type }, 'resend webhook');
    // TODO: update delivery status (bounce → flag email, complaint → suppress).
    return reply.code(200).send({ received: true });
  });

  // Stripe. A signed event is the only thing that marks an auction fee as paid.
  // The database checks the amount and currency and remembers event IDs. A fault
  // answers 500, so Stripe tries again.
  app.post('/stripe', { config: { rawBody: true } }, async (req, reply) => {
    const secret = env.STRIPE_WEBHOOK_SECRET;
    if (!secret) {
      return reply.code(503).send({ error: 'Stripe not configured', statusCode: 503 });
    }
    const raw = (req.rawBody as Buffer) ?? Buffer.from('');
    if (!verifyStripeSignature(secret, req.headers['stripe-signature'] as string | undefined, raw)) {
      return reply.code(401).send({ error: 'Invalid signature', statusCode: 401 });
    }
    const parsed = stripeEvent.safeParse(JSON.parse(raw.toString('utf8')));
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid event', statusCode: 400 });
    const event = parsed.data;
    const object = event.data.object;
    // Test payments never count in production and live ones never elsewhere.
    if (event.livemode !== isProduction) {
      req.log.warn({ type: event.type, id: event.id }, 'Stripe event from the wrong mode ignored');
      return { received: true };
    }
    const paymentId = z.string().uuid().safeParse(object.metadata?.paymentId);
    let result: unknown = 'ignored';
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)
        && object.metadata?.kind === 'auction_payment' && object.payment_status === 'paid' && paymentId.success) {
      result = await auctionRpc('confirm_auction_payment', {
        p_event: event.id, p_type: event.type, p_payment: paymentId.data, p_session: object.id ?? null,
        p_intent: object.payment_intent ?? null, p_amount_cents: object.amount_total ?? null, p_currency: object.currency ?? null,
      });
    } else if (event.type === 'checkout.session.expired' && object.metadata?.kind === 'auction_payment' && object.id) {
      await auctionRpc('release_auction_checkout', { p_session: object.id });
      result = 'released';
    } else if (event.type === 'charge.refunded' && object.refunded === true && object.payment_intent) {
      await auctionRpc('refund_auction_payment', { p_event: event.id, p_intent: object.payment_intent });
      result = 'refunded';
    }
    const problem = ['mismatch', 'unknown', 'second_payment', 'late_payment'].includes(String(result));
    req.log[problem ? 'error' : 'info']({ type: event.type, id: event.id, result }, 'stripe webhook');
    return { received: true };
  });
};

const stripeEvent = z.object({
  id: z.string().min(1),
  type: z.string(),
  livemode: z.boolean(),
  data: z.object({ object: z.object({
    id: z.string().optional(),
    payment_intent: z.string().nullish(),
    payment_status: z.string().nullish(),
    amount_total: z.number().int().nullish(),
    currency: z.string().nullish(),
    refunded: z.boolean().nullish(),
    metadata: z.record(z.string(), z.string()).nullish(),
  }) }),
});

// fastify-raw-body augments the request with rawBody when config.rawBody is set.
declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: Buffer | string;
  }
  interface FastifyContextConfig {
    rawBody?: boolean;
  }
}
