// Compares new and changed listings with the saved alerts and sends what is due.
// The database guards every step, so any number of servers may run this and a
// crash only delays the next run.
import type { FastifyInstance } from 'fastify';
import { env } from '../config/env.js';
import { emailAvailable } from './email.js';
import { sendSearchAlertMail } from './searchAlertMail.js';
import { ALERT_PLATFORM, compareListings } from './searchAlerts.js';

const INTERVAL_MS = 60_000;

export async function runSearchAlertJobs(log: FastifyInstance['log']) {
  const matched = await compareListings(log);
  const sent = emailAvailable(ALERT_PLATFORM) ? await sendSearchAlertMail(log) : 0;
  return { matched, sent };
}

export function startSearchAlertJobs(app: FastifyInstance) {
  if (!env.SEARCH_ALERTS_ENABLED) return false;
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void runSearchAlertJobs(app.log)
      .catch((error) => app.log.error({ reason: error?.code ?? error?.message }, 'Search alert jobs failed'))
      .finally(() => { running = false; });
  }, INTERVAL_MS);
  timer.unref();
  app.addHook('onClose', async () => { clearInterval(timer); });
  return true;
}
