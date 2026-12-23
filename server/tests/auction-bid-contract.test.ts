import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { ZodError } from 'zod';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test' });
const listingId = '33333333-2222-4333-a444-555555555555';
const calls: unknown[] = [];
globalThis.fetch = async (input, init) => {
  assert.equal(new URL(String(input)).pathname, '/rest/v1/rpc/place_auction_bid');
  calls.push(JSON.parse(String(init?.body)));
  return Response.json({ id: listingId, current_bid: 250 });
};
const { env } = await import('../src/config/env.js');
const { auctionRoutes } = await import('../src/routes/auctions.js');
env.AUCTIONS_ENABLED = true;
const app = Fastify();
app.setErrorHandler((error, _req, reply) => reply.code(error instanceof ZodError ? 400 : 500).send({ error: 'invalid request' }));
app.decorate('requireAuth', async (req: any) => { req.user = { id: 'sender' }; req.accessToken = 'fixture'; });
await app.register(auctionRoutes, { prefix: '/api' });
const send = (payload: unknown) => app.inject({ method: 'POST', url: `/api/auctions/${listingId}/bids`, payload });
test('accepts both the current and previously deployed client contracts', async () => {
  for (const payload of [{ amount: 250, accepted: true }, { amountEur: 250, accepted: true }]) {
    const res = await send(payload);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.at(-1), { p_user: 'sender', p_auction: listingId, p_amount: 250, p_accepted: true, p_signature: null, p_notify_outbid: null, p_threshold: null });
  }
});
test('rejects invalid and ambiguous amounts before calling the database', async () => {
  const count = calls.length;
  for (const payload of [{}, { amount: 0 }, { amount: -1 }, { amount: 100_000_001 }, { amount: 250.001 }, { amount: 250, amountEur: 500 }]) {
    assert.equal((await send({ ...payload, accepted: true })).statusCode, 400);
  }
  for (const accepted of [undefined, false, 'true']) assert.equal((await send({ amount: 250, accepted })).statusCode, 400);
  assert.equal(calls.length, count);
});
test.after(async () => { await app.close(); });

test('the switch is off by default and rejects creation and both bid contracts before database access', async () => {
  env.AUCTIONS_ENABLED = false;
  const pilot = Fastify();
  pilot.decorate('requireAuth', async (req: any) => { req.user = { id: 'sender' }; });
  await pilot.register(auctionRoutes);
  const count = calls.length;
  for (const [url, payload] of [
    ['/auctions', { listingId, startPrice: 100 }],
    ['/auctions/' + listingId + '/bids', { amount: 250 }],
    ['/auctions/' + listingId + '/bids', { amountEur: 250 }],
  ] as const) {
    assert.equal((await pilot.inject({ method: 'POST', url, payload })).statusCode, 403);
  }
  assert.equal(calls.length, count);
  await pilot.close();
});
