import { reviewDigest } from './lib/reviewDigest.js';
// Entry point. Builds the Fastify app and starts listening on 0.0.0.0:PORT
// (0.0.0.0 is required so the container is reachable from outside).
import { buildApp } from './app.js';
import { env } from './config/env.js';
import { importEnabled, importer } from './catalog/run.js';
import { initSentry, flushSentry } from './lib/sentry.js';
import { shutdownPosthog } from './lib/posthog.js';
import { startAuctionJobs } from './lib/auctionJobs.js';
import { startSearchAlertJobs } from './lib/searchAlertJobs.js';

initSentry();

const app = await buildApp();
if (startAuctionJobs(app)) app.log.info('Auctions are enabled');
if (startSearchAlertJobs(app)) app.log.info('Search alerts are enabled');
if (env.APP_ENV === 'production' && env.BREVO_API_KEY) {
  const timer = setInterval(() => {
    void reviewDigest().catch(() => app.log.warn('Review notification pending'));
  }, 60000);
  timer.unref();
  app.addHook('onClose',async () => { clearInterval(timer); });
}

// Looks for shops that were not read today. The database decides what is due and
// allows one run per shop, so several servers can do this at once.
if (importEnabled()) {
  const timer = setInterval(() => {
    void importer.runDue().catch((err) => app.log.error({ err }, 'Price collection failed'));
  }, 10 * 60_000);
  timer.unref();
  app.addHook('onClose', async () => { clearInterval(timer); });
}

const shutdown = async (signal: string) => {
  app.log.info({ signal }, 'shutting down');
  try {
    await app.close();
    await shutdownPosthog();
    await flushSentry();
  } finally {
    process.exit(0);
  }
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

try {
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
