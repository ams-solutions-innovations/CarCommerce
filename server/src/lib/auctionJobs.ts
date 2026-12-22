// Closes due auctions, expires unpaid ones, queues reminders and sends mail.
// All state changes happen in the database under row locks, so any number of
// servers may run this at once and a crash only delays the next run.
import type { FastifyInstance } from 'fastify';
import { env } from '../config/env.js';
import { sendAuctionMail } from './auctionMail.js';
import { supabaseAdmin } from './supabase.js';

const INTERVAL_MS = 30_000;

export async function runAuctionJobs(log: FastifyInstance['log']) {
  const { data, error } = await supabaseAdmin.rpc('run_auction_jobs');
  if (error) throw error;
  if ((data as { failed?: number })?.failed) log.error(data, 'Some auctions could not be closed');
  const mail = await sendAuctionMail(log);
  return { ...(data as Record<string, number>), ...mail };
}

export function startAuctionJobs(app: FastifyInstance) {
  if (!env.AUCTIONS_ENABLED) return false;
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void runAuctionJobs(app.log)
      .catch((error) => app.log.error({ reason: error?.code ?? error?.message }, 'Auction jobs failed'))
      .finally(() => { running = false; });
  }, INTERVAL_MS);
  timer.unref();
  app.addHook('onClose', async () => { clearInterval(timer); });
  return true;
}
