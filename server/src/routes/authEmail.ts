import type { FastifyPluginAsync } from 'fastify';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { env } from '../config/env.js';
import { redis } from '../lib/redis.js';
import { sendEmail } from '../lib/resend.js';
import { verifySvixSignature } from '../lib/webhooks.js';

const eventSchema = z.object({
  user: z.object({ email: z.string().email(), new_email: z.string().nullish() }),
  email_data: z.object({
    email_action_type: z.string(), redirect_to: z.string().nullish(),
    token_hash: z.string().nullish(), token_hash_new: z.string().nullish(), token: z.string().nullish(),
  }),
});
const actions = new Map([
  ['signup', 'Potrdite e-poštni naslov'], ['invite', 'Sprejmite povabilo'],
  ['recovery', 'Ponastavite geslo'], ['magiclink', 'Prijavite se'],
  ['email', 'Potrdite prijavo'], ['email_change', 'Potrdite spremembo e-poštnega naslova'],
  ['reauthentication', 'Potrdite svojo identiteto'],
]);
const notifications = new Map([
  ['password_changed_notification', 'Geslo je bilo spremenjeno'],
  ['email_changed_notification', 'E-poštni naslov je bil spremenjen'],
  ['phone_changed_notification', 'Telefonska številka je bila spremenjena'],
  ['identity_linked_notification', 'Dodana je bila možnost prijave'],
  ['identity_unlinked_notification', 'Odstranjena je bila možnost prijave'],
  ['mfa_factor_enrolled_notification', 'Dodano je bilo dodatno preverjanje prijave'],
  ['mfa_factor_unenrolled_notification', 'Odstranjeno je bilo dodatno preverjanje prijave'],
]);

export function authMessages(input: unknown) {
  const { user, email_data: data } = eventSchema.parse(input);
  const type = data.email_action_type;
  const redirect = data.redirect_to ? new URL(data.redirect_to) : null;
  const nav = redirect?.hostname === 'navtika.carcommerce.net' || redirect?.hostname === 'mojanavtika.si' || redirect?.hostname === 'www.mojanavtika.si'
    || redirect?.pathname.startsWith('/CarCommerce/navtika/');
  const platform = nav ? 'navtika' as const : 'avto' as const;
  const brand = nav ? 'MojaNavtika.si' : 'CarCommerce';
  const title = actions.get(type) ?? notifications.get(type);
  if (!title) throw new Error('Unsupported auth email');
  const subject = (env.APP_ENV === 'development' ? '[TEST] ' : '') + brand + ' – ' + title;
  const message = (to: string, content: string) => ({
    to, subject, platform, timeoutMs: 3500,
    html: `<h2>${brand}</h2><p>${title}.</p>${content}<p>Če dejanja niste zahtevali, se obrnite na podporo na info@carcommerce.net.</p>`,
  });
  if (notifications.has(type)) return [message(user.email, '')];
  if (type === 'reauthentication') {
    if (!data.token || !/^\d{4,12}$/.test(data.token)) throw new Error('Missing OTP');
    return [message(user.email, `<p>Vaša enkratna koda je <strong>${data.token}</strong>.</p>`)];
  }
  const link = (to: string, hash?: string | null) => {
    if (!hash) throw new Error('Missing token hash');
    const url = new URL('/auth/v1/verify', env.SUPABASE_URL);
    url.searchParams.set('token', hash);
    url.searchParams.set('type', type);
    if (redirect) url.searchParams.set('redirect_to', redirect.href);
    return message(to, `<p><a href="${url.href.replaceAll('&', '&amp;')}">${title}</a></p>`);
  };
  if (type !== 'email_change') return [link(user.email, data.token_hash)];
  // Supabase pairs the current address with token_hash_new for secure changes.
  const next = link(z.string().email().parse(user.new_email), data.token_hash);
  return data.token_hash_new ? [link(user.email, data.token_hash_new), next] : [next];
}

export const authDelivery = {
  claim: (key: string) => redis.set(key, 'sending', { nx: true, ex: 15 }),
  status: (key: string) => redis.get<string>(key),
  retry: (key: string) => redis.del(key),
  complete: (key: string) => redis.set(key, 'sent', { ex: 660 }),
};

export const authEmailHook: FastifyPluginAsync = async app => {
  app.post('/auth-email', { config: { rawBody: true } }, async (req, reply) => {
    const failure = (status: number) => reply.code(status).send({ error: { http_code: status, message: 'Email unavailable' } });
    const secret = env.AUTH_EMAIL_HOOK_SECRET;
    if (!secret || !env.BREVO_API_KEY || env.NAVTIKA_EMAIL_PROVIDER !== 'brevo') return failure(503);
    const id = req.headers['webhook-id'], timestamp = req.headers['webhook-timestamp'], signature = req.headers['webhook-signature'];
    if (typeof id !== 'string' || typeof timestamp !== 'string' || typeof signature !== 'string' ||
        !/^v1,/.test(signature) || !req.rawBody ||
        !verifySvixSignature(secret.slice(3), { id, timestamp, signature }, req.rawBody)) return failure(401);
    try {
      const messages = authMessages(req.body);
      await Promise.all(messages.map(async (mail, index) => {
        const key = 'auth-email:' + createHash('sha256').update(env.SUPABASE_URL + ':' + id + ':' + index).digest('hex');
        if (await authDelivery.claim(key) !== 'OK') {
          if (await authDelivery.status(key) === 'sent') return;
          throw new Error('Busy');
        }
        try {
          const result = await sendEmail(mail);
          if (result.error || !result.data?.id) throw new Error('Rejected');
        } catch {
          await authDelivery.retry(key);
          throw new Error('Unavailable');
        }
        await authDelivery.complete(key);
      }));
      return reply.code(200).send({});
    } catch {
      // Never log addresses, codes, signed headers or the provider's error body.
      req.log.warn('Auth email failed');
      return failure(502);
    }
  });
};
