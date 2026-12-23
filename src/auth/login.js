// Login page logic — Carcommerce
import { loginWithEmail, loginWithGoogle } from '../auth/auth.js';
import { navigateTo } from '../router.js';
import { t } from '../core/i18n.js';
import { PLATFORM } from '../config/platform.js';
import { withTurnstile } from '../lib/turnstile.js';
import { initPasswordToggles } from '../utils/passwordToggle.js';
import { authCallbackReason } from '../lib/authCallback.js';

export function initLoginPage() {
    if (PLATFORM.id === 'avto') return import('../pages/accounts.autohub.js').then(m => m.initAutoHubAccountsPage('login'));
    const form = document.getElementById('loginForm');
    const errorEl = document.getElementById('error-message');
    const googleBtn = document.getElementById('googleLoginBtn');

    initPasswordToggles();
    const callback = {
        access_denied: t('ac_google_cancelled', 'Prijava z Googlom je bila preklicana. Poskusite znova.'),
        oauth_failed: t('ac_google_failed', 'Prijava z Googlom ni uspela. Poskusite znova ali uporabite e-pošto.'),
        link_expired: t('ac_expired', 'Povezava ni veljavna oziroma je potekla. Zahtevajte novo povezavo.'),
    }[authCallbackReason(window.location.search, window.location.hash)];
    if (callback && errorEl) errorEl.textContent = callback;

    // ── Google ────────────────────────────────────────────────────────────────
    googleBtn?.addEventListener('click', async () => {
        try {
            googleBtn.disabled = true;
            googleBtn.innerHTML = `<i class="fab fa-google"></i> ${t('login_btn_loading', 'Prijavljam...')}`;
            await loginWithGoogle();
            navigateTo('/dashboard');
        } catch (err) {
            errorEl.textContent = err.message;
            googleBtn.disabled = false;
            googleBtn.innerHTML = `<i class="fab fa-google"></i> ${t('login_google', 'Prijava z Google')}`;
        }
    });

    // ── Email / Password ─────────────────────────────────────────────────────
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorEl.textContent = '';
        const email = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;

        const submitBtn = form.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.textContent = t('login_btn_loading', 'Prijavljam...');

        try {
            await withTurnstile(form, 'login', token => loginWithEmail(email, password, token));
            navigateTo('/dashboard');
        } catch (err) {
            const msgs = {
                'auth/user-not-found': t('login_err_invalid', 'Napačen e-mail ali geslo.'),
                'auth/wrong-password': t('login_err_invalid', 'Napačen e-mail ali geslo.'),
                'auth/invalid-credential': t('login_err_invalid', 'Napačen e-mail ali geslo.'),
                'auth/too-many-requests': t('login_err_too_many', 'Preveč poskusov. Počakajte in poskusite znova.'),
            };
            errorEl.textContent = err.code === 'captcha_failed' ? err.message : (msgs[err.code] || t('login_err_invalid', 'Napačen e-mail ali geslo.'));
            submitBtn.disabled = false;
            submitBtn.textContent = t('login_title', 'Prijava');
        }
    });
}
