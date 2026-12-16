import test from 'node:test';
import assert from 'node:assert/strict';
import { authRedirect } from '../../src/lib/authRedirect.js';

test('Auth links preserve portal path, callback route and encoded query', () => {
  const origin = 'https://portal.example';
  for (const base of ['/', '/CarCommerce/', '/CarCommerce/navtika/']) {
    const url = path => authRedirect(path, base, origin);
    assert.equal(url('/ponastavi-geslo'), origin + base + 'ponastavi-geslo');
    assert.equal(url('/zacetek?next=%2Fprofil'), origin + base + 'zacetek?next=%2Fprofil');
    assert.equal(url('/'), origin + base);
    assert.throws(() => url('https://outside.example/'));
  }
  assert.throws(() => authRedirect('../elsewhere', '/CarCommerce/', origin));
});
