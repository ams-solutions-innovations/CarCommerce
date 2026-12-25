// Reminder about a listing left unfinished (MojaNavtika; CarCommerce shows the draft on its dashboard).
// The mark lives in localStorage for a day, the draft itself only in its own tab.

import { key } from '../config/storageKeys.js';
import { confirmModal } from './modal.js';
import { t } from '../core/i18n.js';
import { navigateTo } from '../router.js';
import { peekSellerDraft } from '../services/sellerDraftService.js';

const MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24h

// The form asks about the draft itself; signing in and registering must not be interrupted.
const QUIET = /\/(novi-oglas|prijava|login|registracija|register|potrdi-eposto|pozabljeno-geslo|ponastavi-geslo|zacetek)\/?$/;

/** Persist an intent (overwrites any existing one of the same kind). */
export function markIntent(kind, payload = {}) {
    try {
        localStorage.setItem(key('intent', kind), JSON.stringify({ ts: Date.now(), payload }));
    } catch { /* ignore quota */ }
}

/** Read a fresh intent, or null if missing/expired. */
export function getIntent(kind) {
    try {
        const raw = localStorage.getItem(key('intent', kind));
        if (!raw) return null;
        const entry = JSON.parse(raw);
        if (!entry || Date.now() - entry.ts > MAX_AGE_MS) { clearIntent(kind); return null; }
        return entry;
    } catch {
        return null;
    }
}

/** Remove an intent (call on success/cancel). */
export function clearIntent(kind) {
    try { localStorage.removeItem(key('intent', kind)); } catch { /* ignore */ }
}

/** Asks once after the page loads whether the person wants to continue the draft of this tab. */
export async function promptResume() {
    if (QUIET.test(window.location.pathname) || !getIntent('create_listing') || !peekSellerDraft()) return;
    const ok = await confirmModal({
        icon: '↩️',
        title: t('abandon_resume_title'),
        message: t('abandon_resume_msg_create_listing'),
        confirmKey: 'abandon_resume_yes',
        cancelKey: 'abandon_resume_no',
    });
    if (ok) navigateTo('/novi-oglas?nadaljuj=1');
    else clearIntent('create_listing');
}
