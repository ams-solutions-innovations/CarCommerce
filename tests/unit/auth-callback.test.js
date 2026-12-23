import test from 'node:test';
import assert from 'node:assert/strict';
import { authCallbackReason, authCallbackPath } from '../../src/lib/authCallback.js';

test('a cancelled Google sign-in and an expired link are told apart', () => {
  assert.equal(authCallbackReason('?next=%2Fdashboard', ''), '');
  assert.equal(authCallbackReason('?error=access_denied', '#error=access_denied&sb='), 'access_denied');
  assert.equal(authCallbackReason('', '#error=access_denied&error_code=otp_expired'), 'link_expired');
  assert.equal(authCallbackReason('?error=access_denied&error_code=signup_disabled'), 'oauth_failed');
  assert.equal(authCallbackReason('?error=server_error&error_code=unexpected_failure'), 'oauth_failed');
  for (const reason of ['access_denied', 'oauth_failed', 'link_expired']) assert.equal(authCallbackReason(`?error=${reason}`), reason);
});

test('the person returns to the form they started from', () => {
  assert.equal(authCallbackPath('?kind=business'), '');
  assert.equal(authCallbackPath('?error=access_denied&kind=business'), '/registracija?error=access_denied&kind=business');
  assert.equal(authCallbackPath('?error=access_denied&next=%2Fb2b'), '/prijava?error=access_denied&next=%2Fb2b');
  assert.equal(authCallbackPath('?kind=private', '#error=access_denied&error_code=otp_expired'), '/potrdi-eposto?error=link_expired&kind=private');
  assert.equal(authCallbackPath('?next=%2Fprofil', '#error=access_denied&error_code=otp_expired'), '/prijava?error=link_expired&next=%2Fprofil');
  assert.equal(authCallbackPath('?error=access_denied&kind=evil'), '/prijava?error=access_denied');
});
