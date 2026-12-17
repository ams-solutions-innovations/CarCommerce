import test from 'node:test';
import assert from 'node:assert/strict';
import { createUploadQueue, createPresignGate } from '../../src/lib/uploadQueue.js';

const opts = { scope: 'listing', ownerId: 'owner' };

test('40 photos share three slots and keep order across two groups and throttling', async () => {
  let active = 0, peak = 0, attempts = 0;
  const waits = [];
  const upload = createUploadQueue(async file => {
    if (++attempts % 15 === 0) throw Object.assign(new Error(), { status: 429, retryAfter: 3 });
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return file.id;
  }, async ms => waits.push(ms));
  const files = Array.from({ length: 40 }, (_, id) => ({ id }));
  const groups = await Promise.all([files.slice(0, 20), files.slice(20)].map(group =>
    Promise.all(group.map(file => upload(file, opts)))));
  assert.deepEqual(groups.flat(), files.map(file => file.id));
  assert.equal(peak, 3);
  assert.deepEqual(waits, [3250, 3250]);
});

test('retry reuses successful uploads only within the same owner and scope', async () => {
  let calls = 0;
  const upload = createUploadQueue(async () => {
    if (++calls === 2) throw new Error('failed PUT');
    return calls;
  });
  const a = {}, b = {};
  await assert.rejects(Promise.all([upload(a, opts), upload(b, opts)]), /failed PUT/);
  assert.deepEqual(await Promise.all([upload(a, opts), upload(b, opts)]), [1, 3]);
  assert.equal(await upload(a, { ...opts, ownerId: 'other' }), 4);
  assert.equal(await upload(b, { ...opts, scope: 'avatar' }), 5);
});

test('two sellers share 15 signatures per minute at 1, 15, 16 and 40 images', async () => {
  let time = 0;
  const reserve = createPresignGate(() => time, async ms => { time += ms; });
  const starts = [];
  for (let i = 0; i < 80; i++) {
    await reserve();
    starts.push(time);
  }
  assert.deepEqual([0, 14, 15, 39, 79].map(i => starts[i]), [0, 0, 60250, 120500, 301250]);
  for (let i = 15; i < starts.length; i++) assert.ok(starts[i] - starts[i - 15] > 60000);
});
