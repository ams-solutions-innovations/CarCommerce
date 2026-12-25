// Sign-in window over any page; resolves with the signed-in user, rejects when the person closes it.
//   const user = await showAuthGate({ icon: '❤️', title: '...', message: '...' });

import { currentUser } from '../lib/currentUser.js';
import { signInProblem } from '../lib/authErrors.js';
import { withTurnstile } from '../lib/turnstile.js';
import { createAccount, signInAccount, signInGoogle, storePendingAccount } from '../services/accountFlowService.js';
import { openDialogFocus } from './dialogFocus.js';
import { t } from '../core/i18n.js';

let closeOpenGate = null;

const GOOGLE_SVG = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
  <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
  <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" fill="#34A853"/>
  <path d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
  <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z" fill="#EA4335"/>
</svg>`;

export function showAuthGate(options = {}) {
    if (currentUser()) return Promise.resolve(currentUser());
    closeOpenGate?.();

    return new Promise((resolve, reject) => {
        const google = `<button class="auth-gate-google-btn" data-google type="button">${GOOGLE_SVG} ${t('ac_google', 'Nadaljuj z Google')}</button>
            <div class="auth-gate-divider"><span>${t('ac_or_email', 'ali z e-pošto')}</span></div>`;
        const field = (name, label, attributes) =>
            `<input class="auth-gate-input" name="${name}" placeholder="${label}" aria-label="${label}" required ${attributes}>`;
        const email = field('email', t('ac_email', 'E-pošta'), 'type="email" autocomplete="email" maxlength="254"');

        const overlay = document.createElement('div');
        overlay.className = 'auth-gate-overlay';
        overlay.style.zIndex = '10050';
        overlay.innerHTML = `
            <div class="auth-gate-card">
                <button type="button" class="auth-gate-close" aria-label="${t('close', 'Zapri')}">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                </button>
                <div class="auth-gate-header">
                    ${options.icon ? `<div class="auth-gate-icon-wrap" aria-hidden="true">${options.icon}</div>` : ''}
                    <h3 class="auth-gate-title">${options.title || t('err_auth_title', 'Prijava je potrebna')}</h3>
                    <p class="auth-gate-msg">${options.message || t('err_auth_msg', 'Za nadaljevanje se prijavite v vaš račun.')}</p>
                </div>
                <div class="auth-gate-tabs" role="group">
                    <button type="button" class="auth-gate-tab active" data-tab="login" aria-pressed="true">${t('login_title', 'Prijava')}</button>
                    <button type="button" class="auth-gate-tab" data-tab="register" aria-pressed="false">${t('register_button', 'Registracija')}</button>
                </div>
                <div class="auth-gate-pane" data-pane="login">
                    ${google}
                    <form data-form="login">
                        ${email}
                        ${field('password', t('ac_password', 'Geslo'), 'type="password" autocomplete="current-password"')}
                        <p class="auth-gate-err" role="alert"></p>
                        <button class="auth-gate-submit" type="submit">${t('login_title', 'Prijava')}</button>
                    </form>
                </div>
                <div class="auth-gate-pane" data-pane="register" hidden>
                    ${google}
                    <form data-form="register">
                        ${field('name', t('ac_fullname', 'Ime in priimek'), 'autocomplete="name" minlength="2" maxlength="60"')}
                        ${email}
                        ${field('password', `${t('ac_password', 'Geslo')} (${t('ac_password_hint', 'Vsaj 12 znakov')})`, 'type="password" autocomplete="new-password" minlength="12" maxlength="72"')}
                        <label class="auth-gate-consent"><input type="checkbox" name="terms" required>
                            <span>${t('ac_accept_terms', 'Strinjam se s pogoji uporabe in politiko zasebnosti.')}
                            <a href="/pravno-obvestilo" target="_blank" rel="noopener noreferrer">${t('ac_terms', 'Pogoji')}</a> ·
                            <a href="/zasebnost" target="_blank" rel="noopener noreferrer">${t('ac_privacy', 'Zasebnost')}</a></span></label>
                        <p class="auth-gate-err" role="alert"></p>
                        <button class="auth-gate-submit" type="submit">${t('ac_create', 'Ustvari račun')}</button>
                    </form>
                </div>
            </div>`;

        const card = overlay.querySelector('.auth-gate-card');
        const pane = name => overlay.querySelector(`[data-pane="${name}"]`);
        document.body.appendChild(overlay);
        requestAnimationFrame(() => overlay.classList.add('active'));

        let open = true, release;
        const close = user => {
            if (!open) return;
            open = false;
            closeOpenGate = null;
            release();
            overlay.classList.remove('active');
            setTimeout(() => overlay.remove(), 300);
            if (user) resolve(user); else reject(new Error('cancelled'));
        };
        closeOpenGate = () => close();
        release = openDialogFocus(card, {
            onClose: () => close(),
            label: overlay.querySelector('.auth-gate-title').textContent.trim(),
            initial: pane('login').querySelector('[name="email"]'),
        });

        overlay.querySelector('.auth-gate-close').addEventListener('click', () => close());
        overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
        overlay.querySelectorAll('.auth-gate-tab').forEach(tab => tab.addEventListener('click', () => {
            overlay.querySelectorAll('.auth-gate-tab').forEach(other => {
                other.classList.toggle('active', other === tab);
                other.setAttribute('aria-pressed', String(other === tab));
                pane(other.dataset.tab).hidden = other !== tab;
            });
        }));

        const goTo = async path => { close(); (await import('../router.js')).navigateTo(path); };
        const showProblem = (form, error) => {
            const area = form.querySelector('.auth-gate-err');
            area.textContent = signInProblem(error);
            if (error.code !== 'email_not_confirmed') return;
            storePendingAccount({ email: form.elements.email.value });
            const link = Object.assign(document.createElement('button'), { type: 'button', className: 'auth-gate-link', textContent: t('ac_check_email', 'Preverite svojo e-pošto') });
            link.onclick = () => goTo('/potrdi-eposto');
            area.append(' ', link);
        };

        overlay.querySelectorAll('[data-google]').forEach(button => button.addEventListener('click', async () => {
            const here = window.location.pathname + window.location.search;
            try {
                await signInGoogle({ returnTo: `/zacetek?next=${encodeURIComponent(here)}` });
            } catch (error) {
                showProblem(button.closest('.auth-gate-pane').querySelector('form'), error);
            }
        }));

        overlay.querySelectorAll('form').forEach(form => form.addEventListener('submit', async e => {
            e.preventDefault();
            const submit = form.querySelector('[type="submit"]');
            if (submit.disabled) return;
            submit.disabled = true;
            form.querySelector('.auth-gate-err').textContent = '';
            const values = Object.fromEntries(new FormData(form));
            const register = form.dataset.form === 'register';
            try {
                const { user, session } = await withTurnstile(form, register ? 'signup' : 'login', captchaToken => register
                    ? createAccount({ ...values, captchaToken })
                    : signInAccount(values.email, values.password, true, captchaToken));
                // A new account without a session first confirms its e-mail address.
                if (session) close(user); else await goTo('/potrdi-eposto');
            } catch (error) {
                showProblem(form, error);
            } finally {
                submit.disabled = false;
            }
        }));
    });
}
