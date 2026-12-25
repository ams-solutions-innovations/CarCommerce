import test from 'node:test';
import assert from 'node:assert/strict';
import { failureText } from '../../src/utils/errorMap.js';
import { signInProblem } from '../../src/lib/authErrors.js';

const service = (message, more) => Object.assign(new Error(message), more);

test('a sentence written for people is shown as it is', () => {
    assert.equal(failureText(new Error('Ime mora vsebovati od 1 do 80 znakov.')), 'Ime mora vsebovati od 1 do 80 znakov.');
    assert.equal(failureText(new Error('Enter the name of the company.')), 'Enter the name of the company.');
    for (const message of ['Oglas ni na voljo', 'Neveljaven vnos', 'Neveljavna fotografija.', 'Dostop zavrnjen', 'Emoji znaki niso dovoljeni', 'Preverite podatke ali podvojen oglas.', 'Ponovno se prijavite.']) assert.equal(failureText(service(message, { status: 400 })), message);
    for (const message of ['Dražba je zaprta', 'Ponudba mora biti vsaj 120 EUR', 'Neveljaven znesek', 'Nezadostno stanje', 'Izberite termin.', 'Predlagajte od 1 do 10 terminov.', 'Podjetje lahko doda samo blokiran termin.']) assert.equal(failureText({ code: 'P0001', hint: null, message }), message);
});

test('technical messages never reach a person', () => {
    // How the browsers and the database client name a lost connection.
    for (const message of ['Failed to fetch', 'TypeError: Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) assert.match(failureText({ code: '', message }), /internetno povezavo/);
    assert.match(failureText({ code: 'PGRST301', message: 'JWT expired' }), /prijavite/);
    assert.match(failureText({ code: '42501', message: 'new row violates row-level security policy for table "listings"' }), /nimate dovoljenja/);
    const unknown = [{ code: '57014', message: 'canceling statement due to statement timeout' }, service('API 502', { status: 502 }), new SyntaxError('Unexpected token < in JSON'), new TypeError("Cannot read properties of null (reading 'id')"), null];
    for (const failure of unknown) assert.equal(failureText(failure, 'Shranjevanje ni uspelo.'), 'Shranjevanje ni uspelo.');
    assert.doesNotMatch(failureText(service('Too many requests', { status: 429 })), /requests/);
    // The server asks people to quote a code; the sentence alone would not tell which.
    assert.match(failureText(service('Prišlo je do napake. Navedite to kodo ob prijavi težave.', { status: 500, data: { errorId: 'a1' } })), /err_server_msg/);
});

test('refusals of the sign-in service say what a person can do', () => {
    assert.match(signInProblem(service('Invalid TOTP code entered', { code: 'mfa_verification_failed', status: 422 })), /Koda ni pravilna/);
    assert.match(signInProblem(service('New password should be different from the old password.', { code: 'same_password', status: 422 })), /drugačno/);
    assert.match(signInProblem(service('For security purposes, you can only request this after 43 seconds.', { code: 'over_email_send_rate_limit', status: 429 })), /Preveč poskusov/);
    assert.doesNotMatch(signInProblem(service('Database error querying schema', { code: 'unexpected_failure', status: 500 })), /Database/);
});
