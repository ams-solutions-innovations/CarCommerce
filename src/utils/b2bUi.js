// b2bUi.js — formatting and messages shared by the B2B workspace pages
import { t } from '../core/i18n.js';
import { escHtml } from './escHtml.js';
import { failureText } from './errorMap.js';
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

export function notifyError(err) {
    console.error('[b2b]', err);
    showToast(failureText(err), 'alert-triangle');
}

export function notify(message, icon = 'check-circle') {
    showToast(message, icon);
}

/** Error block with a retry button inside a page container. */
export function renderLoadError(root, err, onRetry) {
    if (!root) return;
    console.error('[b2b]', err);
    root.innerHTML = `<div class="b2b-empty" role="alert"><i data-lucide="alert-triangle"></i><p>${escHtml(failureText(err))}</p><button type="button" class="btn b2b-btn-secondary btn-sm" data-b2b-retry>${escHtml(t('ui_retry', 'Poskusi znova'))}</button></div>`;
    root.querySelector('[data-b2b-retry]').addEventListener('click', onRetry);
    if (window.lucide) window.lucide.createIcons();
}
