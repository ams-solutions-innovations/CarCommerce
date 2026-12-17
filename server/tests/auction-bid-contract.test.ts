import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { ZodError } from 'zod';

Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test' });
const listingId = '33333333-2222-4333-a444-555555555555';
const calls: unknown[] = [];
globalThis.fetch = async (input, init) => {
  assert.equal(new URL(String(input)).pathname, '/rest/v1/rpc/place_bid');
  calls.push(JSON.parse(String(init?.body)));
  return Response.json({ id: listingId, current_bid: 250 });
};
const { auctionRoutes } = await import('../src/routes/auctions.js');
const app = Fastify();
app.setErrorHandler((error, _req, reply) => reply.code(error instanceof ZodError ? 400 : 500).send({ error: 'invalid request' }));
app.decorate('requireAuth', async (req: any) => { req.user = { id: 'sender' }; req.accessToken = 'fixture'; });
await app.register(auctionRoutes, { prefix: '/api', allowAuctionWrites: true });
const send = (payload: unknown) => app.inject({ method: 'POST', url: `/api/auctions/${listingId}/bids`, payload });
test('accepts both the current and previously deployed client contracts', async () => {
  for (const payload of [{ amount: 250 }, { amountEur: 250 }]) {
    const res = await send(payload);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(calls.at(-1), { p_auction: listingId, p_amount: 250 });
  }
});
test('rejects invalid and ambiguous amounts before calling the database', async () => {
  const count = calls.length;
  for (const payload of [{}, { amount: 0 }, { amount: -1 }, { amount: 100_000_001 }, { amount: 250, amountEur: 500 }]) {
    assert.equal((await send(payload)).statusCode, 400);
  }
  assert.equal(calls.length, count);
});
test.after(async () => { await app.close(); });

test('pilot rejects creation and both bid contracts before database access', async () => {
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
