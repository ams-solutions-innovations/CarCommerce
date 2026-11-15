// Cookie Management Platform (CMP) — ZEKom-2, GDPR & IP RS compliant.
// Manages explicit opt-in consent categories before initializing analytics,
// error session replays, or guest local personalization.

import { key } from '../config/storageKeys.js';
import { t } from '../core/i18n.js';
import { initAnalytics, resetAnalytics } from './analytics.js';
import { enableMonitoringReplay } from './monitoring.js';

export const CONSENT_VERSION = '2026-11';

const BANNER_ID = 'ccCookieBanner';
const MODAL_ID = 'ccCookieModal';

function storageKey() {
  return key('cookie_consent');
}

function defaultPrefs(partial = {}) {
  return {
    version: CONSENT_VERSION,
    updatedAt: new Date().toISOString(),
    necessary: true,
    functional: Boolean(partial.functional),
    analytics: Boolean(partial.analytics),
    marketing: Boolean(partial.marketing),
  };
}

/** Returns stored consent object if valid & current version, otherwise null. */
export function getConsent() {
  try {
    const raw = localStorage.getItem(storageKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== CONSENT_VERSION || parsed.necessary !== true) {
      return null;
    }
    return {
      version: parsed.version,
      updatedAt: parsed.updatedAt || null,
      necessary: true,
      functional: Boolean(parsed.functional),
      analytics: Boolean(parsed.analytics),
      marketing: Boolean(parsed.marketing),
    };
  } catch {
    return null;
  }
}

/** Returns true if the given consent category is permitted. */
export function hasConsent(category) {
  if (category === 'necessary') return true;
  const consent = getConsent();
  return Boolean(consent?.[category]);
}

function applySideEffects(consent) {
  if (consent.analytics) {
    initAnalytics();
    enableMonitoringReplay(true);
  } else {
    resetAnalytics();
    enableMonitoringReplay(false);
  }

  if (!consent.functional && !window.__currentUser) {
    try {
      localStorage.removeItem(key('recent_guest'));
      localStorage.removeItem(`${key('recent_guest')}_enabled`);
    } catch { /* ignore storage errors */ }
  }
}

/** Persists consent choices, closes UI, and activates/revokes gated trackers. */
export function saveConsent(partial = {}) {
  const payload = defaultPrefs(partial);
  try {
    localStorage.setItem(storageKey(), JSON.stringify(payload));
  } catch { /* ignore storage errors */ }

  removeBanner();
  closeConsentModal();
  applySideEffects(payload);
  window.dispatchEvent(new CustomEvent('consentChanged', { detail: payload }));
  return payload;
}

function removeBanner() {
  document.getElementById(BANNER_ID)?.remove();
}

export function closeConsentModal() {
  const modal = document.getElementById(MODAL_ID);
  if (modal) modal.remove();
}

function renderBanner() {
  removeBanner();
  const banner = document.createElement('aside');
  banner.id = BANNER_ID;
  banner.className = 'cookie-banner';
  banner.setAttribute('role', 'dialog');
  banner.setAttribute('aria-modal', 'false');
  banner.setAttribute('aria-label', t('cookie_banner_title', 'Nastavitve piškotkov'));

  banner.innerHTML = `
    <div class="cookie-banner-inner">
      <div class="cookie-banner-copy">
        <p class="cookie-banner-title">${t('cookie_banner_title', 'Uporaba piškotkov')}</p>
        <p class="cookie-banner-desc">
          ${t('cookie_banner_desc', 'Za varno delovanje spletne strani {brand} uporabljamo nujne piškotke. Funkcionalne in analitične piškotke (PostHog EU, Sentry Session Replay) pa uporabljamo le z vašo izrecno privolitvijo.')}
          <a href="/piskotki" class="cookie-banner-link">${t('cookie_policy_link', 'Politika piškotkov')}</a>
        </p>
      </div>
      <div class="cookie-banner-actions">
        <button type="button" class="cookie-btn cookie-btn-secondary" data-cookie-reject>${t('cookie_reject_all', 'Samo nujni')}</button>
        <button type="button" class="cookie-btn cookie-btn-tertiary" data-cookie-settings>${t('cookie_customize', 'Nastavitve')}</button>
        <button type="button" class="cookie-btn cookie-btn-primary" data-cookie-accept>${t('cookie_accept_all', 'Sprejmi vse')}</button>
      </div>
    </div>
  `;

  banner.querySelector('[data-cookie-reject]').addEventListener('click', () => {
    saveConsent({ functional: false, analytics: false, marketing: false });
  });
  banner.querySelector('[data-cookie-accept]').addEventListener('click', () => {
    saveConsent({ functional: true, analytics: true, marketing: true });
  });
  banner.querySelector('[data-cookie-settings]').addEventListener('click', () => {
    openConsentModal();
  });
  banner.querySelector('.cookie-banner-link')?.addEventListener('click', () => {
    // Allow navigation cleanly without trapping focus
  });

  document.body.appendChild(banner);
}

/** Opens the granular cookie preferences modal. */
export function openConsentModal() {
  closeConsentModal();
  const current = getConsent() || { functional: false, analytics: false, marketing: false };

  const backdrop = document.createElement('div');
  backdrop.id = MODAL_ID;
  backdrop.className = 'cookie-modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'ccCookieModalTitle');

  backdrop.innerHTML = `
    <div class="cookie-modal">
      <div class="cookie-modal-header">
        <div>
          <h2 id="ccCookieModalTitle" class="cookie-modal-title">${t('cookie_modal_title', 'Nastavitve zasebnosti in piškotkov')}</h2>
          <p class="cookie-modal-subtitle">${t('cookie_modal_subtitle', 'Svojo izbiro lahko kadar koli spremenite ali prekličete. Izbira velja za to napravo in brskalnik.')}</p>
        </div>
        <button type="button" class="cookie-modal-close" aria-label="${t('close', 'Zapri')}" data-cookie-close>&times;</button>
      </div>

      <div class="cookie-modal-body">
        <div class="cookie-cat-card">
          <div class="cookie-cat-head">
            <div>
              <strong class="cookie-cat-title">${t('cookie_cat_necessary', 'Nujni piškotki')}</strong>
              <p class="cookie-cat-desc">${t('cookie_cat_necessary_desc', 'Omogočajo prijavo, varnostno zaščito pred zlorabami (Cloudflare Turnstile), shranjevanje te privolitve in osnovno delovanje portala. Teh ni mogoče izklopiti.')}</p>
            </div>
            <span class="cookie-cat-always">${t('cookie_always_active', 'Vedno aktivno')}</span>
          </div>
        </div>

        <label class="cookie-cat-card cookie-cat-toggle" for="ccCatFunctional">
          <div class="cookie-cat-head">
            <div>
              <strong class="cookie-cat-title">${t('cookie_cat_functional', 'Funkcionalni piškotki in lokalna shramba')}</strong>
              <p class="cookie-cat-desc">${t('cookie_cat_functional_desc', 'Ohranja zgodovino nedavno ogledanih vozil/plovil za neprijavljene obiskovalce (30 dni) in izboljšano uporabniško izkušnjo.')}</p>
            </div>
            <span class="cookie-switch">
              <input type="checkbox" id="ccCatFunctional" ${current.functional ? 'checked' : ''} />
              <span class="cookie-switch-slider"></span>
            </span>
          </div>
        </label>

        <label class="cookie-cat-card cookie-cat-toggle" for="ccCatAnalytics">
          <div class="cookie-cat-head">
            <div>
              <strong class="cookie-cat-title">${t('cookie_cat_analytics', 'Analitični piškotki in diagnostika')}</strong>
              <p class="cookie-cat-desc">${t('cookie_cat_analytics_desc', 'PostHog (EU strežniki) za merjenje obiskanosti ter Sentry posnetki napak za odpravljanje tehničnih težav (maskirani vnosi).')}</p>
            </div>
            <span class="cookie-switch">
              <input type="checkbox" id="ccCatAnalytics" ${current.analytics ? 'checked' : ''} />
              <span class="cookie-switch-slider"></span>
            </span>
          </div>
        </label>

        <label class="cookie-cat-card cookie-cat-toggle" for="ccCatMarketing">
          <div class="cookie-cat-head">
            <div>
              <strong class="cookie-cat-title">${t('cookie_cat_marketing', 'Trženjski piškotki')}</strong>
              <p class="cookie-cat-desc">${t('cookie_cat_marketing_desc', 'Trenutno niso v uporabi. Ko bodo uvedeni za personalizirano oglaševanje, bodo aktivni le ob vaši privolitvi.')}</p>
            </div>
            <span class="cookie-switch">
              <input type="checkbox" id="ccCatMarketing" ${current.marketing ? 'checked' : ''} />
              <span class="cookie-switch-slider"></span>
            </span>
          </div>
        </label>

        <p class="cookie-modal-links">
          <a href="/piskotki" data-cookie-nav>${t('cookie_policy_link', 'Politika piškotkov')}</a> ·
          <a href="/zasebnost" data-cookie-nav>${t('footer_privacy', 'Varstvo osebnih podatkov')}</a>
        </p>
      </div>

      <div class="cookie-modal-footer">
        <button type="button" class="cookie-btn cookie-btn-secondary" data-cookie-modal-reject>${t('cookie_reject_all', 'Samo nujni')}</button>
        <button type="button" class="cookie-btn cookie-btn-tertiary" data-cookie-modal-save>${t('cookie_save_prefs', 'Shrani nastavitve')}</button>
        <button type="button" class="cookie-btn cookie-btn-primary" data-cookie-modal-accept>${t('cookie_accept_all', 'Sprejmi vse')}</button>
      </div>
    </div>
  `;

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      closeConsentModal();
      document.removeEventListener('keydown', onKeyDown);
    }
  };
  document.addEventListener('keydown', onKeyDown);

  const close = () => {
    document.removeEventListener('keydown', onKeyDown);
    closeConsentModal();
  };

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });
  backdrop.querySelector('[data-cookie-close]').addEventListener('click', close);
  backdrop.querySelectorAll('[data-cookie-nav]').forEach((a) => {
    a.addEventListener('click', close);
  });

  backdrop.querySelector('[data-cookie-modal-reject]').addEventListener('click', () => {
    document.removeEventListener('keydown', onKeyDown);
    saveConsent({ functional: false, analytics: false, marketing: false });
  });
  backdrop.querySelector('[data-cookie-modal-accept]').addEventListener('click', () => {
    document.removeEventListener('keydown', onKeyDown);
    saveConsent({ functional: true, analytics: true, marketing: true });
  });
  backdrop.querySelector('[data-cookie-modal-save]').addEventListener('click', () => {
    document.removeEventListener('keydown', onKeyDown);
    saveConsent({
      functional: backdrop.querySelector('#ccCatFunctional').checked,
      analytics: backdrop.querySelector('#ccCatAnalytics').checked,
      marketing: backdrop.querySelector('#ccCatMarketing').checked,
    });
  });

  document.body.appendChild(backdrop);
  backdrop.querySelector('[data-cookie-close]')?.focus();
}

/** Initializes consent UI & activates previously consented trackers. */
export function initConsent() {
  window.openCookieSettings = openConsentModal;

  const consent = getConsent();
  if (!consent) {
    renderBanner();
  } else {
    applySideEffects(consent);
  }

  if (!window.__consentLangBound) {
    window.__consentLangBound = true;
    document.addEventListener('langChanged', () => {
      if (document.getElementById(BANNER_ID)) renderBanner();
      if (document.getElementById(MODAL_ID)) openConsentModal();
    });
  }
}
