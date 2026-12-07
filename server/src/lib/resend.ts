// Resend — transactional email (outbid / won / sold notifications, booking
// confirmations, business verification). Per-platform sender so Carcommerce and
// MojaNavtika mail come from the right domain.
import { Resend } from 'resend';
import { env } from '../config/env.js';

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
export const emailAvailable = resend !== null;

export type Platform = 'avto' | 'navtika';

function fromAddress(platform: Platform) {
  return platform === 'navtika' ? env.RESEND_FROM_NAVTIKA : env.RESEND_FROM_AVTO;
}

export async function sendEmail(opts: {
  platform: Platform;
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string;
}) {
  if (!resend) throw new Error('Transactional email is not configured');
  return resend.emails.send({
    from: fromAddress(opts.platform),
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
  });
}
