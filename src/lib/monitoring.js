// Sentry — frontend error & performance monitoring ("crashlytics").
// No-op when VITE_SENTRY_DSN is unset. Lazy-imported to keep it out of the
// first paint path. Session replay stays disabled unless analytics consent is granted.
import { ENV } from './env.js';

let sentry = null;
let replayEnabled = false;
let replayAdded = false;

export async function initMonitoring({ allowReplay = false } = {}) {
  replayEnabled = Boolean(allowReplay);
  if (!ENV.sentryDsn || sentry) return;
  const Sentry = await import('@sentry/browser');
  Sentry.init({
    dsn: ENV.sentryDsn,
    environment: ENV.isDev ? 'development' : 'production',
    tracesSampleRate: 0.1,
    replaysOnErrorSampleRate: replayEnabled ? 1.0 : 0.0,
    replaysSessionSampleRate: 0.0,
    initialScope: { tags: { platform: ENV.platform } },
  });
  sentry = Sentry;
}

export async function enableMonitoringReplay(enabled) {
  replayEnabled = Boolean(enabled);
  if (!sentry) return;
  try {
    const client = sentry.getClient?.();
    const opts = client?.getOptions?.();
    if (opts) opts.replaysOnErrorSampleRate = replayEnabled ? 1.0 : 0.0;
    if (
      replayEnabled &&
      !replayAdded &&
      typeof sentry.replayIntegration === 'function' &&
      typeof sentry.addIntegration === 'function'
    ) {
      const hasReplay = Boolean(client?.getIntegrationByName?.('Replay'));
      if (!hasReplay) {
        sentry.addIntegration(sentry.replayIntegration({ maskAllInputs: true, blockAllMedia: true }));
      }
      replayAdded = true;
    }
  } catch { /* non-fatal */ }
}

export function captureError(error, context) {
  if (sentry) sentry.captureException(error, context ? { extra: context } : undefined);
  else console.error(error);
}

export function setMonitoringUser(user) {
  // Never attach PII such as email; internal user UUID is pseudonymous.
  sentry?.setUser(user ? { id: user.id } : null);
}
