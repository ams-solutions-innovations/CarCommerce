// Transactional e-mail for both portals through Brevo. The brands share one
// verified sender address and differ in the sender name.
import { env } from '../config/env.js';

export type Platform = 'avto' | 'navtika';

export const emailAvailable = (_platform: Platform) => Boolean(env.BREVO_API_KEY);

// RFC 2606 reserves .invalid, so no mailbox can exist there. Test accounts use
// it, and every attempt would count as a bounce against the sender domain.
const undeliverable = (address: string) => /\.invalid$/i.test(address.trim());

/** Rejects when no answer came; the message may still have been accepted. */
export async function sendEmail(opts: {
  platform: Platform;
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string;
  timeoutMs?: number;
}) {
  if (!env.BREVO_API_KEY) throw new Error('Brevo is not configured');
  const to = (Array.isArray(opts.to) ? opts.to : [opts.to]).filter((email) => !undeliverable(email));
  // Reported as handled, so that callers neither fail nor try again.
  if (!to.length) return { data: { id: 'not-sent-reserved-address' }, error: null };
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    signal: AbortSignal.timeout(opts.timeoutMs ?? 10000),
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: opts.platform === 'navtika' ? 'MojaNavtika.si' : 'CarCommerce', email: env.BREVO_FROM_EMAIL },
      to: to.map((email) => ({ email })),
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
