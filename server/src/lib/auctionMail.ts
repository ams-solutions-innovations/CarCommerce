// Turns queued auction messages into e-mail. The database decides who gets what
// and guarantees one row per message; this file only words and delivers it.
import { env, isProduction } from '../config/env.js';
import { emailAvailable, sendEmail, type Platform } from './resend.js';
import { supabaseAdmin } from './supabase.js';

export interface QueuedMail {
  id: number;
  ticket: string;
  kind: string;
  platform: Platform;
  auction_id: string | null;
  title: string | null;
  recipient: string | null;
  unsubscribe: string | null;
  payload: Record<string, unknown>;
}
type Log = { info: (data: object, message: string) => void; warn: (data: object, message: string) => void };

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (value: unknown) => new Intl.NumberFormat('sl-SI', { style: 'currency', currency: 'EUR' }).format(Number(value) || 0);
const date = (value: unknown) => new Intl.DateTimeFormat('sl-SI', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Ljubljana' }).format(new Date(String(value)));
export const portalUrl = (platform: Platform) => (platform === 'navtika' ? env.PORTAL_URL_NAVTIKA : env.PORTAL_URL_AVTO).replace(/\/+$/, '');

export function auctionMail(mail: QueuedMail): { subject: string; html: string } | null {
  const brand = mail.platform === 'navtika' ? 'MojaNavtika.si' : 'CarCommerce';
  const base = portalUrl(mail.platform);
  const p = mail.payload;
  const title = escape(mail.title ?? 'Dražba');
  const button = (text: string, href = `${base}/drazba?id=${encodeURIComponent(mail.auction_id ?? '')}`) =>
    `<p><a href="${escape(href)}">${text}</a></p>`;
  const until = p.ends_at ? `<p>Dražba se zaključi ${date(p.ends_at)}. Ponudba v zadnjih dveh minutah jo podaljša.</p>` : '';
  const test = p.test ? '<p><strong>Testno okolje: plačilo ni bilo izvedeno.</strong></p>' : '';

  const texts: Record<string, () => [string, string]> = {
    outbid: () => ['Nekdo je ponudil več', `<p>Pri dražbi <strong>${title}</strong> vaša ponudba ni več najvišja. Trenutna ponudba je <strong>${money(p.amount)}</strong>.</p>${until}${button('Odpri dražbo')}`],
    threshold: () => ['Dražba je dosegla vašo mejo', `<p>Ponudba za <strong>${title}</strong> je dosegla <strong>${money(p.amount)}</strong>. Vaša nastavljena meja je ${money(p.threshold)}.</p>${until}${button('Odpri dražbo')}`],
    ending: () => [Number(p.hours) === 1 ? 'Dražba se zaključi v manj kot eni uri' : 'Dražba se zaključi v manj kot 24 urah',
      `<p>Dražba <strong>${title}</strong> se kmalu zaključi.${p.amount ? ` Trenutna ponudba je <strong>${money(p.amount)}</strong>.` : ''}</p>${until}${button('Odpri dražbo')}`],
    winner: () => ['Zmagali ste na dražbi', `<p>Vaša ponudba <strong>${money(p.amount)}</strong> za <strong>${title}</strong> je zmagovalna.</p>
      <p>Kupčeva provizija je <strong>${money(p.premium)}</strong>. Plačate jo na strani dražbe, kjer so po prijavi tudi kontaktni podatki prodajalca.</p>
      <p>Kupnino plačate neposredno prodajalcu. Platforma kupnine ne prejme in je ne hrani.</p>${button('Plačaj provizijo in odpri kontakt')}`],
    sold: () => ['Dražba je uspešno zaključena', `<p>Dražba <strong>${title}</strong> je zaključena. Zmagovalna ponudba je <strong>${money(p.amount)}</strong>.</p>
      <p>Kontakt kupca je po prijavi na strani dražbe. Za plačilo in prevzem se dogovorite neposredno.</p>${button('Odpri rezultat')}`],
    unsold: () => ['Dražba je zaključena brez prodaje', `<p>Dražba <strong>${title}</strong> je zaključena. ${p.had_bids ? 'Nobena ponudba ni dosegla minimalne prodajne cene.' : 'Ponudb ni bilo.'}</p>${button('Odpri dražbo')}`],
    listing_fee: () => ['Dražba je objavljena', `${test}<p>Dražba <strong>${title}</strong> je objavljena do ${date(p.ends_at)}.</p>
      <p>${p.test ? 'Cena objave (ni bila zaračunana)' : 'Prejeto plačilo objave'}: <strong>${money(p.amount)}</strong>. To sporočilo ni račun.</p>${button('Odpri dražbo')}`],
    premium_paid: () => ['Potrditev plačila provizije', `${test}<p>${p.test ? 'Provizija (ni bila zaračunana)' : 'Prejeli smo plačilo provizije'} za <strong>${title}</strong>: <strong>${money(p.amount)}</strong>. To sporočilo ni račun.</p>${button('Odpri dražbo')}`],
    cancelled: () => ['Dražba je preklicana', `<p>Dražba <strong>${title}</strong> je preklicana. Vaše ponudbe ne veljajo več.</p>${button('Odpri dražbe', `${base}/drazbe`)}`],
    digest: () => {
      const items = Array.isArray(p.items) ? p.items as Array<{ id: string; title: string; price: number }> : [];
      return ['Nove dražbe', `<p>Nove dražbe na portalu ${brand}:</p><ul>${items.map((i) =>
        `<li><a href="${escape(`${base}/drazba?id=${encodeURIComponent(i.id)}`)}">${escape(i.title)}</a>, izklicna cena ${money(i.price)}</li>`).join('')}</ul>
        <p><a href="${escape(`${base}/drazbe?odjava=${encodeURIComponent(mail.unsubscribe ?? '')}`)}">Odjava od obvestil o novih dražbah</a></p>`];
    },
  };
  const text = texts[mail.kind];
  if (!text) return null;
  const [subject, body] = text();
  return {
    subject: `${isProduction ? '' : '[TEST] '}${brand}: ${subject}`,
    html: `<h2>${brand}</h2>${body}<p>Vprašanja: info@carcommerce.net</p>`,
  };
}

/** Outside production only listed addresses may get mail. */
export function mayReceive(address: string, list = env.AUCTION_EMAIL_ALLOWLIST) {
  return isProduction || list.split(',').map((a) => a.trim().toLowerCase()).filter(Boolean).includes(address.toLowerCase());
}

export async function sendAuctionMail(log: Log) {
  const platforms = (['avto', 'navtika'] as const).filter(emailAvailable);
  if (!platforms.length) return { sent: 0 };
  const { data, error } = await supabaseAdmin.rpc('claim_auction_mail', { p_limit: 20, p_platforms: platforms });
  if (error) throw error;
  let sent = 0;
  for (const mail of (data ?? []) as QueuedMail[]) {
    const result = await deliver(mail, log);
    if (result === 'sent') sent++;
    const saved = await supabaseAdmin.rpc('finish_auction_mail', { p_id: mail.id, p_ticket: mail.ticket, p_result: result });
    // Unsaved results become "uncertain" later and are not sent again.
    if (saved.error) log.warn({ mail: mail.id }, 'Auction mail result was not saved');
  }
  return { sent };
}

async function deliver(mail: QueuedMail, log: Log): Promise<'sent' | 'skipped' | 'retry' | 'uncertain'> {
  const content = auctionMail(mail);
  if (!content || !mail.recipient || (mail.kind === 'digest' && !mail.unsubscribe)) return 'skipped';
  if (!mayReceive(mail.recipient)) {
    log.info({ mail: mail.id, kind: mail.kind, auction: mail.auction_id }, 'Auction mail not sent: recipient is not on the test list');
    return 'skipped';
  }
  try {
    const { data, error } = await sendEmail({ platform: mail.platform, to: mail.recipient, ...content });
    if (data?.id) return 'sent';
    // These mean the request may have arrived, so a retry could be a second copy.
    if (!error || ['BrevoInvalidResponse', 'application_error', 'internal_server_error'].includes(error.name)) return 'uncertain';
    log.warn({ mail: mail.id, reason: error.name }, 'Auction mail was refused');
    return 'retry';
  } catch {
    log.warn({ mail: mail.id }, 'Auction mail got no answer');
    return 'uncertain';
  }
}
