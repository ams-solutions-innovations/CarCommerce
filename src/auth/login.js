// Sign-in page of MojaNavtika. The account calls are shared with CarCommerce (accounts.autohub.js).
import { signInAccount, signInGoogle, safeAccountReturn, storePendingAccount } from '../services/accountFlowService.js';
import { navigateTo } from '../router.js';
import { t } from '../core/i18n.js';
import { withTurnstile } from '../lib/turnstile.js';
import { initPasswordToggles } from '../utils/passwordToggle.js';
import { authCallbackReason } from '../lib/authCallback.js';
import { signInProblem } from '../lib/authErrors.js';

export function initLoginPage() {
    const form = document.getElementById('loginForm');
    const errorEl = document.getElementById('error-message');
    const googleBtn = document.getElementById('googleLoginBtn');
    const next = new URLSearchParams(window.location.search).get('next');

    if (next) document.querySelector('.auth-switch a').search = `next=${encodeURIComponent(next)}`;
    initPasswordToggles();
    const callback = {
        access_denied: t('ac_google_cancelled', 'Prijava z Googlom je bila preklicana. Poskusite znova.'),
        oauth_failed: t('ac_google_failed', 'Prijava z Googlom ni uspela. Poskusite znova ali uporabite e-pošto.'),
        link_expired: t('ac_expired', 'Povezava ni veljavna oziroma je potekla. Zahtevajte novo povezavo.'),
    }[authCallbackReason(window.location.search, window.location.hash)];
    if (callback && errorEl) errorEl.textContent = callback;

    // ── Google ───────────────────────────────────────────────────────────────
    googleBtn?.addEventListener('click', async () => {
        errorEl.textContent = '';
        googleBtn.disabled = true;
        try {
            await signInGoogle({ returnTo: next ? `/zacetek?next=${encodeURIComponent(safeAccountReturn(next))}` : '/zacetek' });
        } catch (error) {
            errorEl.textContent = signInProblem(error);
        } finally {
            googleBtn.disabled = false;
        }
    });

    // ── Email / Password ─────────────────────────────────────────────────────
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        errorEl.textContent = '';
        const email = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;

        const submitBtn = form.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.textContent = t('login_btn_loading', 'Prijavljam...');

        try {
            await withTurnstile(form, 'login', token => signInAccount(email, password, true, token));
            await navigateTo(safeAccountReturn(next));
        } catch (error) {
            errorEl.textContent = signInProblem(error);
            if (error.code === 'email_not_confirmed') {
                storePendingAccount({ email });
                const link = Object.assign(document.createElement('a'), { href: '/potrdi-eposto', textContent: t('ac_check_email', 'Preverite svojo e-pošto') });
                errorEl.append(' ', link);
            }
            submitBtn.disabled = false;
            submitBtn.textContent = t('login_title', 'Prijava');
        }
    });
}
