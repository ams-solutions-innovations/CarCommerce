// Route by trusted listing platform. Both brands can share one verified sender.
import { Resend } from 'resend';
import { env } from '../config/env.js';

const resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
const usesBrevo = (platform: Platform) => platform === 'avto' || env.NAVTIKA_EMAIL_PROVIDER === 'brevo';
export const emailAvailable = (platform: Platform) => usesBrevo(platform) ? Boolean(env.BREVO_API_KEY) : resend !== null;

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
  timeoutMs?: number;
}) {
  if (usesBrevo(opts.platform)) {
    if (!env.BREVO_API_KEY) throw new Error('Brevo is not configured');
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10000),
      headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: opts.platform === 'navtika' ? 'MojaNavtika.si' : 'CarCommerce', email: env.BREVO_FROM_EMAIL },
        to: (Array.isArray(opts.to) ? opts.to : [opts.to]).map((email) => ({ email })),
        subject: opts.subject,
        htmlContent: opts.html,
        ...(opts.replyTo ? { replyTo: { email: opts.replyTo } } : {}),
      }),
    });
    if (!response.ok) return { data: null, error: { name: 'BrevoError' } };
    const result = await response.json() as { messageId?: string };
    if (!result.messageId) return { data: null, error: { name: 'BrevoInvalidResponse' } };
    return { data: { id: result.messageId }, error: null };
  }
  if (!resend) throw new Error('Transactional email is not configured');
  return resend.emails.send({
    from: fromAddress(opts.platform),
    to: opts.to,
    subject: opts.subject,
    html: opts.html,
    ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
  });
}
