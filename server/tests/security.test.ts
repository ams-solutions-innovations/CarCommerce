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
