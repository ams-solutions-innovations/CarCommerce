import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test', BREVO_API_KEY: 'fixture', TURNSTILE_SECRET_KEY: 'fixture', TURNSTILE_HOSTNAMES: 'fixture.example.test' });
import Fastify from 'fastify';
const {supabaseAdmin} = await import('../src/lib/supabase.js');
const {authPlugin} = await import('../src/plugins/auth.js');

test('staff endpoint requires the caller token to pass database AAL and role checks', async t=>{
  const app = Fastify();
  await app.register(authPlugin);
  app.get('/staff',{preHandler:app.requireAdmin},async()=>({ok:true}));
  t.mock.method(supabaseAdmin.auth,'getUser',async()=>({data:{user:{id:'fixture',app_metadata:{is_admin:true}}}}));
  t.mock.method(globalThis,'fetch',async (url:string, init:RequestInit)=>{
    assert.match(String(url),/\/rpc\/is_admin$/);
    const token = new Headers(init.headers).get('authorization');
    if (token==='Bearer down') return Response.json({}, {status:403});
    return Response.json(token==='Bearer staff-aal2');
  });
  assert.equal((await app.inject('/staff')).statusCode,401);
  for (const token of ['staff-aal1','user-aal2','down','staff-aal2']) {
    const res = await app.inject({url:'/staff',headers:{authorization:'Bearer '+token}});
    assert.equal(res.statusCode,token==='staff-aal2'?200:403,token);
  }
  await app.close();
});

test('one generic review email, no case details, acknowledge only after acceptance',async t=>{
  const {reviewDigest} = await import('../src/lib/reviewDigest.js');
  const calls:string[] = [];
  t.mock.method(supabaseAdmin,'rpc',async (name:string)=>{
    calls.push(name);
    return {data:[{ticket:'private-ticket',recipient:'fixture@example.invalid'}]};
  });
  let accept=false;
  t.mock.method(globalThis,'fetch',async (_url:string,init:RequestInit)=>{
    assert.doesNotMatch(String(init.body),/private-ticket/);
    return Response.json({messageId:'ok'},{status:accept?201:400});
  });
  await assert.rejects(reviewDigest());
  accept=true;
  await reviewDigest();
  assert.deepEqual(calls,['claim_digest','claim_digest','finish_digest']);
});
