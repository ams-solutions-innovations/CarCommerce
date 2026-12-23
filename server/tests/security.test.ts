import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { boundedText, phoneField, signupPasswordField, validDetails } from '../src/lib/validation.js';
Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fixture', SUPABASE_ANON_KEY: 'fixture', UPSTASH_REDIS_REST_URL: 'https://redis.example.test', UPSTASH_REDIS_REST_TOKEN: 'fixture', R2_ACCOUNT_ID: 'fixture', R2_ACCESS_KEY_ID: 'fixture', R2_SECRET_ACCESS_KEY: 'fixture', R2_BUCKET: 'fixture', R2_PUBLIC_BASE_URL: 'https://assets.example.test', BREVO_API_KEY: 'fixture', TURNSTILE_SECRET_KEY: 'fixture', TURNSTILE_HOSTNAMES: 'fixture.example.test' });
const {cleanImage}=await import('../src/lib/r2.js');
test('trimmed bounds, unicode, phone and structured fields',()=>{
  const text=boundedText(10,120);
  for (const n of [10,120]) assert.ok(text.safeParse('x'.repeat(n)).success);
  for (const s of ['    ','123456789 ','x'.repeat(121),'1234567890\u202e','1234567890<script>']) assert.ok(!text.safeParse(s).success);
  assert.ok(!validDetails({equipment:['a'.repeat(5001)]}));
  assert.ok(!validDetails(JSON.parse('{"__proto__":{}}')));
  assert.ok(phoneField.safeParse('+386 40 123 456').success);
  assert.ok(!phoneField.safeParse('1234').success);
  assert.ok(!signupPasswordField.safeParse('a'.repeat(11)).success);
  assert.ok(signupPasswordField.safeParse('ž'.repeat(36)).success);
  assert.ok(!signupPasswordField.safeParse('ž'.repeat(37)).success);
});
test('image contents verified, metadata and GPS removed',async()=>{
  const source=await sharp({create:{width:12,height:8,channels:3,background:'red'}})
    .withExif({IFD0:{Artist:'Private'},IFD3:{GPSLatitudeRef:'N',GPSLatitude:'46/1 0/1 0/1'}}).jpeg().toBuffer();
  assert.ok((await sharp(source).metadata()).exif);
  const output=await sharp(await cleanImage(source,'image/jpeg')).metadata();
  assert.equal(output.format,'webp');
  assert.equal(output.exif,undefined);
  await assert.rejects(cleanImage(source,'image/png'));
  await assert.rejects(cleanImage(Buffer.from('not an image'),'image/jpeg'));
});

test('login reserves five slots per e-mail and thirty per IP, releases on success, never proxies refresh credentials',async t=>{
  const {default:Fastify}=await import('fastify');
  const {quotaStore}=await import('../src/lib/abuse.js');
  const {authGate}=await import('../src/routes/authGate.js');
  const app=Fastify();
  await app.register(authGate);
  let released=0;
  t.mock.method(quotaStore,'run',async(keys:string[],args:unknown[])=>{
    assert.equal(keys.length,2);
    assert.ok(!keys.join('').includes('user@example.test'));
    assert.deepEqual([args[0],...args.slice(2)],[900000,30,5]);
    return 0;
  });
  t.mock.method(quotaStore,'remove',async()=>{released++;return 1;});
  let status=400;
  t.mock.method(globalThis,'fetch',async(url:URL,opts:RequestInit)=>{
    assert.equal(url.href,'https://fixture.supabase.co/auth/v1/token?grant_type=password');
    assert.equal(JSON.parse(String(opts.body)).refresh_token,undefined);
    return Response.json({ok:status===200},{status});
  });
  for(status of [400,200]){
    const response=await app.inject({method:'POST',url:'/auth/token',payload:{email:'user@example.test',password:'example',refresh_token:'ignored'}});
    assert.equal(response.statusCode,status);
    assert.equal(released,status===200?2:0);
  }
  await app.close();
});

test('nested auth routes inherit validation and retry responses', async t => {
  const { buildApp } = await import('../src/app.js');
  const { quotaStore } = await import('../src/lib/abuse.js');
  const app = await buildApp();
  t.after(() => app.close());
  // The portal can only read the error code when this header reaches it.
  const { env } = await import('../src/config/env.js');
  const origin = env.CORS_ORIGINS.split(',')[0].trim();
  const run = t.mock.method(quotaStore, 'run', async () => 0);
  const upstream = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 'email_not_confirmed', message: 'Email not confirmed' }, { status: 400 }));
  const refused = await app.inject({ method: 'POST', url: '/api/auth/token', headers: { origin }, payload: { email: 'user@example.test', password: 'example' } });
  assert.equal(refused.statusCode, 400);
  assert.equal(refused.json().code, 'email_not_confirmed');
  assert.equal(refused.headers['x-supabase-api-version'], '2024-01-01');
  assert.match(String(refused.headers['access-control-expose-headers']), /X-Supabase-Api-Version/i);
  upstream.mock.restore();
  run.mock.restore();
  const invalid = await app.inject({ method: 'POST', url: '/api/auth/signup', payload: {} });
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.json().issues[0].path, 'email');
  t.mock.method(quotaStore, 'run', async () => {
    throw Object.assign(new Error('Limited'), { statusCode: 429, retryAfter: 30 });
  });
  const limited = await app.inject({
    method: 'POST', url: '/api/auth/token',
    payload: { email: 'user@example.test', password: 'example' },
  });
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.headers['retry-after'], '30');
});
