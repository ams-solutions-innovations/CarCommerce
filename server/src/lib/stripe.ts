// Stripe Checkout for the two things the platform charges for an auction: the
// seller's listing fee and the buyer's 3 % premium. Card data is entered on
// Stripe's page only. The vehicle price is settled between buyer and seller; the
// platform never receives, holds or forwards it.
import Stripe from 'stripe';
import { env, isProduction } from '../config/env.js';

export type AuctionFlow = 'listing_fee' | 'premium_only';

/**
 * stripe       — real Checkout pages (test keys outside production)
 * test         — no provider outside production: nothing is charged
 * unavailable  — nothing can be started or paid
 */
export function paymentMode(): 'stripe' | 'test' | 'unavailable' {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) return isProduction ? 'unavailable' : 'test';
  const allowed = isProduction ? /^[rs]k_live_/ : /^[rs]k_test_/;
  return allowed.test(key) && env.STRIPE_WEBHOOK_SECRET ? 'stripe' : 'unavailable';
}

let client: Stripe | null = null;
function getStripe(): Stripe {
  if (paymentMode() !== 'stripe') throw Object.assign(new Error('Plačila trenutno niso na voljo.'), { statusCode: 503 });
  return client ??= new Stripe(env.STRIPE_SECRET_KEY!, { httpClient: Stripe.createFetchHttpClient(), timeout: 15_000, maxNetworkRetries: 1 });
}

/** Listing fee in EUR. The binding contract is always included. */
export const listingFee = (durationDays: number) => (durationDays >= 10 ? 54.98 : 49.99);

export const toCents = (amount: number) => Math.round(amount * 100);

export async function createCheckout(opts: {
  paymentId: string;
  attempt: number;
  startedAt: string;
  auctionId: string;
  flow: AuctionFlow;
  amount: number;
  currency: string;
  title: string;
  email: string | null;
  returnUrl: string;
}): Promise<{ id: string; url: string }> {
  const metadata = { kind: 'auction_payment', paymentId: opts.paymentId, auctionId: opts.auctionId, flow: opts.flow };
  const back = (result: string) => {
    const url = new URL(opts.returnUrl);
    url.searchParams.set('placilo', result);
    return url.href;
  };
  const session = await getStripe().checkout.sessions.create(
    {
      mode: 'payment',
      payment_method_types: ['card'],
      locale: 'sl',
      client_reference_id: opts.paymentId,
      ...(opts.email ? { customer_email: opts.email } : {}),
      line_items: [{
        quantity: 1,
        price_data: {
          currency: opts.currency,
          unit_amount: toCents(opts.amount),
          product_data: { name: `${opts.flow === 'listing_fee' ? 'Objava dražbe' : 'Kupčeva provizija 3 %'}: ${opts.title}`.slice(0, 250) },
        },
      }],
      metadata,
      payment_intent_data: { metadata },
      success_url: back('uspeh'),
      cancel_url: back('preklic'),
      // Fixed for the attempt, so a repeated request has identical content.
      expires_at: Math.floor(new Date(opts.startedAt).getTime() / 1000) + 3600,
    },
    // Two clicks give one page.
    { idempotencyKey: `auction:${opts.paymentId}:${opts.attempt}` },
  );
  if (!session.url) throw new Error('Checkout page has no address');
  return { id: session.id, url: session.url };
}

/** After a cancellation the open page must not take a payment any more. */
export async function expireCheckout(sessionId: string) {
  if (paymentMode() === 'stripe') await getStripe().checkout.sessions.expire(sessionId);
}
