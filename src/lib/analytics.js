// PostHog — product analytics, heatmaps & session replay for UI/UX issues.
// Safe no-op when VITE_POSTHOG_KEY is unset or analytics consent is not granted.
// Lazy-imported so the SDK isn't in the critical bundle until consented.
import { ENV } from './env.js';
import { hasConsent } from './consent.js';

let ph = null;

export async function initAnalytics() {
  if (!ENV.posthogKey || ph || !hasConsent('analytics')) return;
  const { default: posthog } = await import('posthog-js');
  posthog.init(ENV.posthogKey, {
    api_host: ENV.posthogHost,
    person_profiles: 'identified_only',
    respect_dnt: true,
    capture_pageview: true,
    autocapture: true,
    session_recording: { maskAllInputs: true }, // GDPR: never record raw input
  });
  posthog.register({ platform: ENV.platform }); // tag every event with avto|navtika
  ph = posthog;
}

export function trackEvent(name, props) {
  if (!hasConsent('analytics')) return;
  ph?.capture(name, props);
}

export function identifyUser(userId, traits) {
  if (!hasConsent('analytics')) return;
  ph?.identify(userId, traits);
}

export function resetAnalytics() {
  try {
    ph?.opt_out_capturing?.();
    ph?.reset?.();
  } catch { /* ignore */ }
  ph = null;
  try {
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith('ph_')) localStorage.removeItem(k);
    });
  } catch { /* ignore storage errors */ }
}
