// Auctions. The database functions decide every rule under a row lock; these
// routes check input, limits and the AUCTIONS_ENABLED switch, and open Stripe's
// page. Nothing here marks a fee as paid except the test mode outside production.
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { corsOrigins, env, isProd } from '../config/env.js';
import { portalUrl } from '../lib/auctionMail.js';
import { createCheckout, expireCheckout, listingFee, paymentMode, type AuctionFlow } from '../lib/stripe.js';
import { supabaseAdmin } from '../lib/supabase.js';
import { enforceContactLimit, writeLimiter } from '../plugins/rateLimit.js';
import { listingData, listingInput } from './listings.js';

const signature = z.object({
  type: z.enum(['drawn', 'typed', 'confirmed']),
  image: z.string().max(200_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/).optional(),
}).strip();
const accepted = z.literal(true, { message: 'Potrdite zavezujočo pogodbo.' });
const cents = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
const money = z.number().finite().positive().max(100_000_000).refine(cents, 'Največ dve decimalni mesti');

const createInput = z.object({
  requestId: z.string().uuid(),
  listing: listingInput,
  auction: z.object({
    type: z.enum(['silent', 'prebid', 'live']),
    startPrice: money.min(50, 'Izklicna cena mora biti vsaj 50 €.'),
    reservePrice: money.optional(),
    durationDays: z.union([z.literal(7), z.literal(10)]).default(7),
    cashAllowed: z.boolean().default(false),
    accepted,
    signature,
  }).strip(),
}).strip();

const bidInput = z.object({
  amount: money.optional(), amountEur: money.optional(), accepted, signature: signature.optional(),
  notifyOutbid: z.boolean().optional(), threshold: money.optional(),
}).strip()
  .refine((v) => v.amount !== undefined || v.amountEur !== undefined, { message: 'Znesek je obvezen' })
  .refine((v) => v.amount === undefined || v.amountEur === undefined || v.amount === v.amountEur, { message: 'Zneska se ne ujemata' })
  .transform(({ amount, amountEur, ...rest }) => ({ ...rest, amount: amount ?? amountEur! }));

const platform = z.enum(['avto', 'navtika']);
const idParam = (req: FastifyRequest) => z.object({ id: z.string().uuid() }).parse(req.params).id;

/** Rule violations carry a Slovenian text for the user; anything else is a fault. */
export async function auctionRpc<T = Record<string, unknown>>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabaseAdmin.rpc(name, args);
  if (!error) return data as T;
  const status = error.code === 'P0001' ? 400 : Number(/^PT(4\d\d)$/.exec(error.code ?? '')?.[1]);
  if (status) throw Object.assign(new Error(error.message), { statusCode: status });
  throw Object.assign(new Error(`Auction database call failed: ${name} ${error.code ?? ''}`), { statusCode: 500 });
}

export const auctionRoutes: FastifyPluginAsync = async (app) => {
  // One switch for the server and both portals.
  app.get('/auctions/config', async () => ({
    enabled: env.AUCTIONS_ENABLED,
    payments: env.AUCTIONS_ENABLED ? paymentMode() : 'unavailable',
  }));

  const off = (reply: FastifyReply) => reply.code(403).send({ error: 'Auctions are read-only during the pilot', statusCode: 403 });
  const whenOn = async (_req: FastifyRequest, reply: FastifyReply) => { if (!env.AUCTIONS_ENABLED) return off(reply); };
  const read = { preHandler: [app.requireAuth, whenOn] };
  const write = {
    preHandler: [app.requireAuth, whenOn, async (req: FastifyRequest) => {
      if (isProd) await enforceContactLimit(writeLimiter, `auction:${req.user!.id}`);
    }],
  };

  app.get('/auctions', { preHandler: whenOn }, async (req) => {
    const q = z.object({ platform, limit: z.coerce.number().int().min(1).max(100).default(60), offset: z.coerce.number().int().min(0).max(10_000).default(0) }).parse(req.query);
    return auctionRpc('list_auctions', { p_platform: q.platform, p_limit: q.limit, p_offset: q.offset });
  });

  app.get('/auctions/mine', read, async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    return auctionRpc('my_auctions', { p_user: req.user!.id });
  });

  app.get('/auctions/alerts', read, async (req) =>
    auctionRpc('get_auction_alert', { p_user: req.user!.id, p_platform: platform.parse((req.query as { platform?: string }).platform) }));

  app.put('/auctions/alerts', write, async (req) => {
    const body = z.object({ platform, active: z.boolean(), interest: z.enum(['', 'avto', 'moto', 'gospodarska', 'prosti-cas', 'mehanizacija', 'plovila']).default('') }).parse(req.body);
    return auctionRpc('set_auction_alert', { p_user: req.user!.id, p_platform: body.platform, p_active: body.active, p_interest: body.interest });
  });

  // The link in the mail opens a portal page with a button, so mail scanners
  // that follow links do not unsubscribe anyone. Works with the switch off too.
  app.post('/auctions/alerts/unsubscribe', async (req) => {
    const { token } = z.object({ token: z.string().uuid() }).parse(req.body);
    await auctionRpc('stop_auction_alert', { p_token: token });
    return { ok: true };
  });

  // Public state plus what concerns the signed-in viewer only.
  app.get('/auctions/:id', async (req, reply) => {
    const data = await auctionRpc<unknown>('auction_view', { p_auction: idParam(req), p_viewer: req.user?.id ?? null });
    if (!data) return reply.code(404).send({ error: 'Not found', statusCode: 404 });
    reply.header('Cache-Control', 'no-store');
    return data;
  });

  app.post('/auctions', write, async (req, reply) => {
    if (paymentMode() === 'unavailable') return reply.code(503).send({ error: 'Plačila trenutno niso na voljo.', statusCode: 503 });
    const { requestId, listing, auction } = createInput.parse(req.body);
    if (!listing.brand || !listing.model) return reply.code(400).send({ error: 'Vpišite znamko in model.', statusCode: 400 });
    const created = await auctionRpc('create_auction', {
      p_user: req.user!.id,
      p_id: requestId,
      p_listing: { platform: listing.platform, title: listing.title, description: listing.description, brand: listing.brand,
        model: listing.model, year: listing.year, images: listing.images, data: listingData(listing.data) },
      p_auction: { type: auction.type, startPrice: auction.startPrice, reservePrice: auction.reservePrice ?? null,
        durationDays: auction.durationDays, cashAllowed: auction.cashAllowed, fee: listingFee(auction.durationDays), signature: auction.signature },
    });
    return reply.code(201).send(created);
  });

  // Returns { url } of Stripe's page, or { auction, test: true } where nothing
  // is charged.
  app.post('/auctions/:id/pay', write, async (req, reply) => {
    const id = idParam(req);
    // The mobile app sets app, so that Stripe returns to a page that leads back to it.
    const { flow, app: fromApp } = z.object({ flow: z.enum(['listing_fee', 'premium_only']), app: z.boolean().optional() }).parse(req.body) as { flow: AuctionFlow; app?: boolean };
    const mode = paymentMode();
    if (mode === 'unavailable') return reply.code(503).send({ error: 'Plačila trenutno niso na voljo.', statusCode: 503 });
    const who = { p_user: req.user!.id, p_auction: id, p_flow: flow };
    if (mode === 'test') return { test: true, auction: await auctionRpc('test_auction_payment', who) };

    const pay = await auctionRpc<{ payment_id: string; attempt: number; url: string | null; started_at: string; amount: number; currency: string; platform: 'avto' | 'navtika'; title: string }>('begin_auction_checkout', who);
    if (pay.url) return { url: pay.url };
    const origin = req.headers.origin;
    const base = origin && corsOrigins.includes(origin) ? origin : portalUrl(pay.platform);
    let session;
    try {
      session = await createCheckout({
        paymentId: pay.payment_id, attempt: pay.attempt, startedAt: pay.started_at, auctionId: id, flow, amount: Number(pay.amount),
        currency: pay.currency, title: pay.title, email: req.user!.email, returnUrl: `${base}/${fromApp && pay.platform === 'avto' ? 'app-placilo' : 'drazba'}?id=${id}`,
      });
    } catch (error) {
      req.log.error({ auction: id, reason: (error as { type?: string }).type ?? 'unknown' }, 'Checkout page was not created');
      return reply.code(502).send({ error: 'Plačilne strani ni bilo mogoče odpreti. Poskusite znova čez nekaj minut.', statusCode: 502 });
    }
    await auctionRpc('save_auction_checkout', { p_payment: pay.payment_id, p_attempt: pay.attempt, p_session: session.id, p_url: session.url });
    return { url: session.url };
  });

  app.post('/auctions/:id/bids', write, async (req) => {
    const id = idParam(req);
    const body = bidInput.parse(req.body);
    return auctionRpc('place_auction_bid', {
      p_user: req.user!.id, p_auction: id, p_amount: body.amount, p_accepted: body.accepted, p_signature: body.signature ?? null,
      p_notify_outbid: body.notifyOutbid ?? null, p_threshold: body.threshold ?? null,
    });
  });

  app.put('/auctions/:id/notifications', write, async (req) => {
    const body = z.object({ outbid: z.boolean(), ending: z.boolean(), threshold: money.nullable().default(null) }).parse(req.body);
    return auctionRpc('set_auction_notifications', { p_user: req.user!.id, p_auction: idParam(req), p_outbid: body.outbid, p_ending: body.ending, p_threshold: body.threshold });
  });

  app.post('/auctions/:id/cancel', write, async (req) => {
    const { auction, session } = await auctionRpc<{ auction: unknown; session: string | null }>('cancel_auction', { p_user: req.user!.id, p_auction: idParam(req) });
    if (session) await expireCheckout(session).catch(() => req.log.warn('An open checkout page could not be closed'));
    return auction;
  });
};
