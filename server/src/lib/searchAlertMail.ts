// Turns waiting matches into one e-mail per person. The database decides who is
// due and guarantees one message per alert and listing.
import { isProduction } from '../config/env.js';
import { mayReceive, portalUrl } from './auctionMail.js';
import { sendEmail } from './email.js';
import { alertRpc, ALERT_PLATFORM } from './searchAlerts.js';

/** More matches of one alert are counted and linked. */
const LISTED = 10;

export interface AlertItem {
  id: string;
  title: string;
  year: number | null;
  price: number | null;
  sale_price: string | null;
  call_for_price: string | null;
  mileage: string | null;
}
export interface AlertMail {
  ticket: string;
  recipient: string | null;
  alerts: { name: string; query: string; token: string; items: AlertItem[] }[];
}
type Log = { info: (data: object, message: string) => void; warn: (data: object, message: string) => void };

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (value: number) => new Intl.NumberFormat('sl-SI', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(value);
const number = (value: unknown) => (/^\d{1,9}(\.\d+)?$/.test(String(value ?? '')) ? Number(value) : 0);

// The price a buyer sees, as on the results page.
const price = (item: AlertItem) => {
  const amount = number(item.sale_price) || Number(item.price) || 0;
  return item.call_for_price === 'true' || !amount ? 'Cena po dogovoru' : money(amount);
};

export function alertMail(mail: AlertMail): { subject: string; html: string } {
  const base = portalUrl(ALERT_PLATFORM);
  const link = (path: string, text: string) => `<a href="${escape(base + path)}">${text}</a>`;
  const [first] = mail.alerts;
  const count = mail.alerts.reduce((sum, alert) => sum + alert.items.length, 0);
  const subject = mail.alerts.length === 1
    ? `${count === 1 ? 'Nov oglas' : 'Novi oglasi'} za »${first!.name.replace(/\s+/g, ' ')}«`
    : 'Novi oglasi po vaših filtrih';
  const sections = mail.alerts.map((alert) => {
    const rest = alert.items.length - LISTED;
    const items = alert.items.slice(0, LISTED).map((item) => {
      const facts = [price(item), item.year, number(item.mileage) ? `${new Intl.NumberFormat('sl-SI').format(number(item.mileage))} km` : null];
      return `<li>${link(`/oglas?id=${encodeURIComponent(item.id)}`, escape(item.title))}<br>${escape(facts.filter(Boolean).join(' · '))}</li>`;
    }).join('');
    return `<h3>${escape(alert.name)}</h3><ul>${items}</ul>${rest > 0 ? `<p>In še ${rest}.</p>` : ''}`
      + `<p>${link(`/oglasi?${alert.query}`, 'Vsi zadetki')} · ${link(`/oglasi?odjavaObvestila=${encodeURIComponent(alert.token)}`, 'Odjava od tega obvestila')}</p>`;
  }).join('');
  return {
    subject: `${isProduction ? '' : '[TEST] '}CarCommerce: ${subject}`,
    html: `<h2>CarCommerce</h2><p>Na portalu so oglasi, ki ustrezajo vašim filtrom.</p>${sections}`
      + `<p>${link('/profil?tab=settings', 'Uredi obvestila')}</p><p>Vprašanja: info@carcommerce.net</p>`,
  };
}

export async function sendSearchAlertMail(log: Log) {
  const claimed = await alertRpc<AlertMail[]>('claim_alert_mail', { p_limit: 20 });
  let sent = 0;
  for (const mail of claimed) {
    const result = await deliver(mail, log);
    if (result === 'sent') sent++;
    // Unsaved results become "uncertain" later and are not sent again.
    await alertRpc('finish_alert_mail', { p_ticket: mail.ticket, p_result: result })
      .catch(() => log.warn({ ticket: mail.ticket }, 'Alert mail result was not saved'));
  }
  return sent;
}

async function deliver(mail: AlertMail, log: Log): Promise<'sent' | 'skipped' | 'retry' | 'uncertain'> {
  if (!mail.recipient || !mail.alerts?.length) return 'skipped';
  if (!mayReceive(mail.recipient)) {
    log.info({ ticket: mail.ticket }, 'Alert mail not sent: recipient is not on the test list');
    return 'skipped';
  }
  try {
    const { data, error } = await sendEmail({ platform: ALERT_PLATFORM, to: mail.recipient, ...alertMail(mail) });
    if (data?.id) return 'sent';
    // Accepted without a message ID: a retry could be a second copy.
    if (!error || error.name === 'BrevoInvalidResponse') return 'uncertain';
    log.warn({ ticket: mail.ticket, reason: error.name }, 'Alert mail was refused');
    return 'retry';
  } catch {
    log.warn({ ticket: mail.ticket }, 'Alert mail got no answer');
    return 'uncertain';
  }
}
