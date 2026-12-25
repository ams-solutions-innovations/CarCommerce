// Error taxonomy — Carcommerce
// Not all errors are equal. mapError() turns any thrown error (from apiClient,
// fetch, Supabase, or a plain Error) into a user-facing descriptor: a severity,
// an i18n title/message key, a recommended action, and (where present) the
// server's field-level issues[] or 500 errorId.
//
// Server contract (server/src/app.ts):
//   { error, statusCode, issues?: [{path, message}], errorId? }
// apiClient (src/lib/apiClient.js) throws Error with .status + .data = that body.
//
// Usage:
//   import { mapError } from '../utils/errorMap.js';
//   const mapped = mapError(err);
//   renderError(container, { mapped, onRetry: load });

import { t } from '../core/i18n.js';

/**
 * @typedef {Object} MappedError
 * @property {'info'|'warning'|'error'} severity
 * @property {string} titleKey      i18n key for the heading
 * @property {string} messageKey    i18n key for the body
 * @property {'retry'|'login'|'support'|'dismiss'|'none'} action
 * @property {Array<{path:string,message:string}>=} issues  validation field errors
 * @property {string=} errorId      server error id (500), shown so users can quote it
 * @property {number=} status       raw HTTP status, if any
 */

/**
 * Map any error to a user-facing descriptor.
 * @param {any} err
 * @returns {MappedError}
 */
export function mapError(err) {
    // Network / offline / aborted fetch — no HTTP status reached us.
    if (isNetworkError(err)) {
        return { severity: 'warning', titleKey: 'err_network_title', messageKey: 'err_network_msg', action: 'retry' };
    }

    const status = errStatus(err);
    const data = err && typeof err === 'object' ? err.data : null;

    switch (status) {
        case 400:
            return {
                severity: 'info',
                titleKey: 'err_validation_title',
                messageKey: 'err_validation_msg',
                action: 'dismiss',
                issues: Array.isArray(data?.issues) ? data.issues : undefined,
                status,
            };
        case 401:
            return { severity: 'warning', titleKey: 'err_auth_title', messageKey: 'err_auth_msg', action: 'login', status };
        case 402: // payment required — paywall/quota (forward-compatible with backend enforcement)
            return { severity: 'info', titleKey: 'err_paywall_title', messageKey: 'err_paywall_msg', action: 'dismiss', status };
        case 403:
            return { severity: 'error', titleKey: 'err_forbidden_title', messageKey: 'err_forbidden_msg', action: 'dismiss', status };
        case 404:
            return { severity: 'info', titleKey: 'err_notfound_title', messageKey: 'err_notfound_msg', action: 'dismiss', status };
        case 409:
            return { severity: 'warning', titleKey: 'err_conflict_title', messageKey: 'err_conflict_msg', action: 'dismiss', status };
        case 429:
            return { severity: 'warning', titleKey: 'err_ratelimit_title', messageKey: 'err_ratelimit_msg', action: 'retry', status };
    }

    if (status >= 500) {
        return {
            severity: 'error',
            titleKey: 'err_server_title',
            messageKey: data?.errorId ? 'err_server_msg' : 'err_generic_msg',
            action: 'support',
            errorId: typeof data?.errorId === 'string' ? data.errorId : undefined,
            status,
        };
    }

    // Unknown / client-side thrown Error with no status.
    return { severity: 'error', titleKey: 'err_generic_title', messageKey: 'err_generic_msg', action: 'support' };
}

// The API and the database answer people in Slovenian; browsers, programs and the sign-in service answer in English.
const FOR_PEOPLE = /[čšž]|\b(ni|niso|ne|na|se|je|lahko|mora|ali|stanje)\b|neveljav|neznan|zavrnjen|izberite|predlagajte/i;

/**
 * What a person reads about a failure: the sentence written for people when there is one, never a technical one.
 * @param {any} err
 * @param {string=} fallback  what could not be done, when nothing more is known
 */
export function failureText(err, fallback) {
    const message = typeof err?.message === 'string' ? err.message.trim() : '';
    if (/failed to fetch|fetch failed|networkerror|load failed/i.test(message)) return t('err_network_msg', 'Preverite internetno povezavo in poskusite znova.');
    if (/\bjwt\b|sign in required|not authenticated|session missing/i.test(message)) return t('err_auth_msg', 'Za nadaljevanje se prijavite v vaš račun.');
    if (/row-level security|permission denied|access denied/i.test(message)) return t('err_forbidden_msg', 'Za to dejanje nimate dovoljenja.');
    // An unexpected failure of the server carries a code that support can look up.
    if (err?.data?.errorId) return `${t('err_server_title', 'Prišlo je do napake')}. ${t('err_server_msg', { errorId: err.data.errorId })}`;
    // An error without a status and a code is a sentence of the portal itself.
    const technical = err instanceof TypeError || err instanceof SyntaxError || err?.status || err?.code || err?.hint;
    if (message && (!technical || FOR_PEOPLE.test(message))) return message;
    const { messageKey } = mapError(err);
    return /generic|server/.test(messageKey) ? fallback || t('b2b_err_generic', 'Prišlo je do napake. Poskusite znova.') : t(messageKey);
}

function errStatus(err) {
    if (!err || typeof err !== 'object') return 0;
    // apiClient sets .status; Supabase/PostgREST errors expose numeric-string .code/.status
    const s = err.status ?? err.statusCode ?? err.data?.statusCode;
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
}

function isNetworkError(err) {
    if (!err) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    // fetch() rejects with a TypeError ("Failed to fetch") when the request never
    // reached the server. Aborted requests surface as AbortError.
    if (err.name === 'AbortError') return true;
    if (err instanceof TypeError && /fetch|network/i.test(err.message || '')) return true;
    return false;
}
