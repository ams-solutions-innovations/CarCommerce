// Each request gets a fresh token. Keep its widget until the protected request
// completes, then remove it so a retry cannot reuse the previous response.
import { ENV } from './env.js';

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise;

function captchaError() {
  return Object.assign(new Error('Varnostno preverjanje ni uspelo. Poskusite znova.'), { code: 'captcha_failed' });
}

function loadScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timeout = window.setTimeout(() => { script.remove(); reject(captchaError()); }, 15000);
      script.src = SCRIPT_SRC;
      script.async = true;
      script.onload = () => { window.clearTimeout(timeout); window.turnstile ? resolve(window.turnstile) : reject(captchaError()); };
      script.onerror = () => { window.clearTimeout(timeout); script.remove(); reject(captchaError()); };
      document.head.appendChild(script);
    }).catch(error => { scriptPromise = undefined; throw error; });
  }
  return scriptPromise;
}

/** Execute an existing request with a fresh Turnstile token, when configured. */
export async function withTurnstile(container, action, send) {
  if (!ENV.turnstileSiteKey) return send(undefined);
  if (!container || !/^[a-zA-Z0-9_-]{1,32}$/.test(action)) throw captchaError();
  const turnstile = await loadScript();
  const mount = document.createElement('div');
  mount.className = 'turnstile-challenge';
  container.appendChild(mount);
  let widgetId;
  let timeout;
  try {
    const token = await new Promise((resolve, reject) => {
      timeout = window.setTimeout(() => reject(captchaError()), 120000);
      widgetId = turnstile.render(mount, {
        sitekey: ENV.turnstileSiteKey,
        action,
        callback: value => value ? resolve(value) : reject(captchaError()),
        'error-callback': () => { reject(captchaError()); return true; },
        'expired-callback': () => reject(captchaError()),
        'timeout-callback': () => reject(captchaError()),
      });
    });
    return await send(token);
  } finally {
    window.clearTimeout(timeout);
    // The form may have disappeared while a challenge was pending.
    try { if (widgetId !== undefined) turnstile.remove(widgetId); } catch { /* already removed */ }
    mount.remove();
  }
}
