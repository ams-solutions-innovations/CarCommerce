// b2bUi.js — formatting and messages shared by the B2B workspace pages
import { t } from '../core/i18n.js';
import { escHtml } from './escHtml.js';
import { mapError } from './errorMap.js';
import { showToast } from './toast.js';

/** 49.5 → "49,50 €", 1240 → "1.240 €" */
export function formatEur(value) {
    const n = Number(value) || 0;
    const whole = Number.isInteger(n);
    return new Intl.NumberFormat('sl-SI', {
        useGrouping: 'always', style: 'currency', currency: 'EUR',
        minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2,
    }).format(n);
}

export function servicePriceLabel(s) {
    if (s.priceType === 'quote' || s.price == null) return 'Po ogledu';
    return (s.priceType === 'from' ? 'od ' : '') + formatEur(s.price);
}

/** "2026-12-24" → "24. 12. 2026"; anything else is returned unchanged. */
export function formatYmd(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''));
    return m ? `${Number(m[3])}. ${Number(m[2])}. ${m[1]}` : String(value ?? '');
}

/** Slovenian count form: plural(3, 'dan', 'dneva', 'dnevi', 'dni') */
export function plural(n, one, two, few, many) {
    const r = Math.abs(n) % 100;
    return r === 1 ? one : r === 2 ? two : r === 3 || r === 4 ? few : many;
}

// Messages the services already write for the user; everything else is technical.
const USER_MESSAGES = new Set([
    'Ime storitve je obvezno.',
    'Najprej shranite profil podjetja.',
    'Največ 10 MB na fotografijo.',
    'Nalaganje fotografije ni uspelo.',
    'Vnosa ni mogoče izbrisati.',
    'VIN je obvezen.',
    'Dražbe trenutno niso na voljo.',
]);

/** Text of an error for a business user (never the raw database/English message). */
export function errorText(err) {
    const msg = String(err?.message || '');
    if (USER_MESSAGES.has(msg)) return msg;
    if (/unsupported image type/i.test(msg)) return t('b2b_err_image_type', 'Ta vrsta slike ni podprta. Uporabite JPG, PNG ali WebP.');
    if (/sign in|jwt|not authenticated/i.test(msg)) return t('err_auth_msg');
    if (/access denied|permission denied|row-level security/i.test(msg)) return t('err_forbidden_msg');
    if (/failed to fetch|networkerror|load failed/i.test(msg)) return t('err_network_msg');
    const mapped = mapError(err);
    return mapped.messageKey === 'err_server_msg' ? t('b2b_err_generic', 'Prišlo je do napake. Poskusite znova.')
        : mapped.messageKey === 'err_generic_msg' ? t('b2b_err_generic', 'Prišlo je do napake. Poskusite znova.')
            : t(mapped.messageKey);
}

export function notifyError(err) {
    console.error('[b2b]', err);
    showToast(escHtml(errorText(err)), 'alert-triangle');
}

export function notify(message, icon = 'check-circle') {
    showToast(escHtml(message), icon);
}

/** Error block with a retry button inside a page container. */
export function renderLoadError(root, err, onRetry) {
    if (!root) return;
    console.error('[b2b]', err);
    root.innerHTML = `<div class="b2b-empty" role="alert"><i data-lucide="alert-triangle"></i><p>${escHtml(errorText(err))}</p><button type="button" class="btn b2b-btn-secondary btn-sm" data-b2b-retry>${escHtml(t('ui_retry', 'Poskusi znova'))}</button></div>`;
    root.querySelector('[data-b2b-retry]').addEventListener('click', onRetry);
    if (window.lucide) window.lucide.createIcons();
}
