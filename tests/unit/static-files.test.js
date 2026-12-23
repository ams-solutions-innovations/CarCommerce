import assert from 'node:assert/strict';
import test from 'node:test';

test('a view falls back to its source file when the hashed name is gone', async () => {
    globalThis.__STATIC_FILES__ = { 'views/home.html': 'assets/views/home-1.txt' };
    const asked = [];
    let hashed = () => new Response('hashed', { headers: { 'content-type': 'text/plain' } });
    globalThis.fetch = async url => {
        asked.push(url.split('?')[0]);
        return url.startsWith('assets/') ? hashed() : new Response('source');
    };
    const { fetchStatic } = await import('../../src/core/staticFiles.js');
    const read = async path => (await fetchStatic(path)).text();

    assert.equal(await read('views/home.html'), 'hashed');
    assert.deepEqual(asked, ['assets/views/home-1.txt']);
    hashed = () => new Response('', { status: 404 });
    assert.equal(await read('views/home.html'), 'source');
    hashed = () => new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
    assert.equal(await read('views/home.html'), 'source');
    assert.equal(await read('views/faq.html'), 'source');
});
