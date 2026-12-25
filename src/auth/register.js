// Registration page of MojaNavtika. The account calls are shared with CarCommerce (accounts.autohub.js).
import { createAccount, finishBusinessSignup, safeAccountReturn, signInGoogle } from '../services/accountFlowService.js';
import { navigateTo } from '../router.js';
import { t } from '../core/i18n.js';
import { withTurnstile } from '../lib/turnstile.js';
import { initPasswordToggles } from '../utils/passwordToggle.js';
import { icon } from '../components/autohub/icons.js';
import { signInProblem } from '../lib/authErrors.js';

export function initRegisterPage() {
    // ── Private form elements ─────────────────────────────────────────────────
    const form = document.getElementById('registerForm');
    const errorEl = document.getElementById('error-message');
    const passwordInput = document.getElementById('password');
    const strengthBar = document.getElementById('strength-bar');
    const googleBtn = document.getElementById('googleRegisterBtn');
    const next = new URLSearchParams(window.location.search).get('next');
    if (next) document.querySelector('.auth-switch a').search = `next=${encodeURIComponent(next)}`;

    // ── Tab switching ─────────────────────────────────────────────────────────
    const tabs = document.querySelectorAll('.auth-tab');
    const panelPrivate = document.getElementById('panel-private');
    const panelBusiness = document.getElementById('panel-business');

    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => { t.classList.remove('active'); t.setAttribute('aria-selected', 'false'); });
            tab.classList.add('active');
            tab.setAttribute('aria-selected', 'true');

            if (tab.dataset.type === 'business') {
                panelPrivate.hidden = true;
                panelBusiness.hidden = false;
            } else {
                panelPrivate.hidden = false;
                panelBusiness.hidden = true;
            }
        });
    });

    // ── Private: Password strength ────────────────────────────────────────────
    passwordInput?.addEventListener('input', () => updateStrength(passwordInput.value, strengthBar));

    // ── Private: Google ───────────────────────────────────────────────────────
    googleBtn?.addEventListener('click', async () => {
        errorEl.textContent = '';
        googleBtn.disabled = true;
        try {
            await signInGoogle({ returnTo: next ? `/zacetek?next=${encodeURIComponent(safeAccountReturn(next))}` : '/zacetek' });
        } catch (err) {
            errorEl.textContent = signInProblem(err);
        } finally {
            googleBtn.disabled = false;
        }
    });

    // ── Private: Email submit ─────────────────────────────────────────────────
    form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorEl.textContent = '';

        const fullname = document.getElementById('fullname').value.trim();
        const email = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;
        const confirmPassword = document.getElementById('confirmPassword').value;
        const region = document.getElementById('region').value;

        if (password !== confirmPassword) { errorEl.textContent = t('register_err_password_mismatch', 'Gesli se ne ujemata.'); return; }
        if (password.length < 12) { errorEl.textContent = t('register_err_password_short', 'Geslo mora imeti vsaj 12 znakov.'); return; }
        if (!document.getElementById('regTerms')?.checked) { errorEl.textContent = t('register_err_terms', 'Za registracijo se morate strinjati s pogoji uporabe in politiko zasebnosti.'); return; }

        const submitBtn = form.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        submitBtn.textContent = t('register_btn_loading', 'Registriram...');

        try {
            const { session } = await withTurnstile(form, 'signup', token => createAccount({ name: fullname, email, password, region, next, captchaToken: token }));
            // Without a session the person first confirms the e-mail address.
            await navigateTo(session ? safeAccountReturn(next) : '/potrdi-eposto');
        } catch (err) {
            errorEl.textContent = signInProblem(err);
            submitBtn.disabled = false;
            submitBtn.textContent = t('register_title', 'Ustvari račun');
        }
    });

    // ── Business wizard state ─────────────────────────────────────────────────
    let bizStep = 1;

    const bizProgressBar = document.getElementById('wizardProgressBar');
    const bizStepLabel = document.getElementById('wizardStepLabel');
    const bizSteps = [
        document.getElementById('biz-step-1'),
        document.getElementById('biz-step-2'),
        document.getElementById('biz-step-3'),
    ];

    const bizPasswordInput = document.getElementById('biz-password');
    const bizStrengthBar = document.getElementById('biz-strength-bar');
    bizPasswordInput?.addEventListener('input', () => updateStrength(bizPasswordInput.value, bizStrengthBar));

    initPasswordToggles();

    function setWizardStep(step) {
        bizStep = step;
        bizSteps.forEach((el, i) => { el.hidden = i !== step - 1; });
        const pct = step === 3 ? 100 : step === 2 ? 66 : 33;
        bizProgressBar.style.width = pct + '%';
        bizStepLabel.textContent = step < 3 ? t('register_step_of', { step, total: 3 }) : t('register_completed', 'Registracija zaključena');
    }

    // Step 1 → 2
    document.getElementById('bizNext1')?.addEventListener('click', () => {
        const err = document.getElementById('biz-error-1');
        err.textContent = '';

        const fullname = document.getElementById('biz-fullname').value.trim();
        const email = document.getElementById('biz-email').value.trim();
        const password = document.getElementById('biz-password').value;
        const confirm = document.getElementById('biz-confirm-password').value;
        const companyName = document.getElementById('biz-company-name').value.trim();
        const taxId = document.getElementById('biz-tax-id').value.trim();
        const address = document.getElementById('biz-address').value.trim();

        for(const field of document.querySelectorAll('#biz-fullname,#biz-email,#biz-password,#biz-confirm-password,#biz-company-name,#biz-tax-id,#biz-address')) if(!field.reportValidity()) return;
        if (!fullname) { err.textContent = t('register_err_name', 'Vnesite ime in priimek.'); return; }
        if (!email || !email.includes('@')) { err.textContent = t('register_err_email', 'Vnesite veljaven e-mail.'); return; }
        if (password.length < 12) { err.textContent = t('register_err_password_short', 'Geslo mora imeti vsaj 12 znakov.'); return; }
        if (password !== confirm) { err.textContent = t('register_err_password_mismatch', 'Gesli se ne ujemata.'); return; }
        if (!document.getElementById('bizTerms')?.checked) { err.textContent = t('register_err_terms', 'Za registracijo se morate strinjati s pogoji uporabe in politiko zasebnosti.'); return; }
        if (!companyName) { err.textContent = t('register_err_company', 'Vnesite ime podjetja.'); return; }
        if (!taxId) { err.textContent = t('register_err_tax', 'Vnesite davčno številko.'); return; }
        if (!address) { err.textContent = t('register_err_address', 'Vnesite naslov podjetja.'); return; }

        setWizardStep(2);
    });

    // Step 2 → 1
    document.getElementById('bizBack2')?.addEventListener('click', () => setWizardStep(1));

    // Step 2 → submit → Step 3
    document.getElementById('bizSubmit')?.addEventListener('click', async () => {
        const err = document.getElementById('biz-error-2');
        err.textContent = '';

        const selectedRoles = [...document.querySelectorAll('.role-checkbox:checked')].map(cb => cb.value);
        if (selectedRoles.length === 0) {
            err.textContent = t('register_err_roles', 'Izberite vsaj eno dejavnost.');
            return;
        }

        const submitBtn = document.getElementById('bizSubmit');
        const submitLabel = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.textContent = t('register_btn_loading', 'Registriram...');

        const payload = {
            name: document.getElementById('biz-fullname').value.trim(),
            email: document.getElementById('biz-email').value.trim(),
            password: document.getElementById('biz-password').value,
            kind: 'business',
            company: {
                name: document.getElementById('biz-company-name').value.trim(),
                taxId: document.getElementById('biz-tax-id').value.trim(),
                address: document.getElementById('biz-address').value.trim(),
                roles: selectedRoles,
            },
        };

        try {
            const { user, session } = await withTurnstile(document.getElementById('biz-step-2'), 'signup', token => createAccount({ ...payload, captchaToken: token }));
            // Without a session the person first confirms the e-mail address; the company waits with the account.
            if (!session) return await navigateTo('/potrdi-eposto?kind=business');
            await finishBusinessSignup(user);
            renderUnlockedFeatures(selectedRoles);
            setWizardStep(3);
            // Business users default to the B2B app once they leave the success step.
            // The manual nav button on step 3 goes to /dashboard, but the router
            // auto-redirects business users to /b2b when they hit /dashboard.
        } catch (e) {
            err.textContent = signInProblem(e);
            submitBtn.disabled = false;
            submitBtn.innerHTML = submitLabel;
        }
    });

    function renderUnlockedFeatures(roles) {
        const featureMap = {
            dealer: { icon: 'tag', label: t('register_unlock_dealer', 'Objava oglasov za plovila') },
            mechanic: { icon: 'wrench', label: t('register_unlock_mechanic', 'Prejemanje rezervacij in urejanje cenika servisa') },
            vulcanizer: { icon: 'anchor', label: t('register_unlock_marina', 'Prejemanje povpraševanj in rezervacij za marino') },
        };
        const container = document.getElementById('unlockedFeatures');
        container.innerHTML = `<p class="unlocked-title">${icon('unlock', 'ico')} ` + t('register_unlocked_title', 'Odklenjene funkcije:') + '</p>' +
            roles.map(r => featureMap[r] ? `<div class="unlocked-item">${icon(featureMap[r].icon, 'ico')}<span>${featureMap[r].label}</span></div>` : '').join('');
    }
}

function updateStrength(pass, bar) {
    let strength = 0;
    if (pass.length >= 12) strength++;
    if (pass.match(/[a-z]/) && pass.match(/[A-Z]/)) strength++;
    if (pass.match(/\d/)) strength++;
    if (pass.match(/[^a-zA-Z\d]/)) strength++;
    bar.style.width = (strength * 25) + '%';
    const colours = ['#ef4444', '#ef4444', '#f59e0b', '#22c55e', '#16a34a'];
    bar.style.backgroundColor = colours[strength];
}
