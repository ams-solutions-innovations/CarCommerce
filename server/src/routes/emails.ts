import { reserve } from '../lib/abuse.js';
// Email endpoints. Most transactional mail will be triggered internally (e.g.
// by an auction-close job), but this exposes a guarded endpoint for flows the
// frontend initiates (e.g. "contact seller").
//
// Hardening: Turnstile (anti-bot) + IP-keyed rate limit (NOT account-keyed, so
// multi-account abuse can't bypass it) + bounded, emoji-free message body.
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { emailAvailable, sendEmail } from '../lib/resend.js';
import { boundedText, LIMITS } from '../lib/validation.js';
import { requireTurnstile } from '../lib/turnstile.js';
import { contactListingLimiter, contactOwnerLimiter, contactUserLimiter, enforceContactLimit, enforceIpLimit, ipEmailLimiter } from '../plugins/rateLimit.js';
import { supabaseAdmin } from '../lib/supabase.js';

const contactBody = z.object({
  // Legacy platform and toEmail are stripped and never used for routing.
  listingId: z.string().uuid(),
  message: boundedText(10, LIMITS.message),
  turnstileToken: z.string().max(2048).optional(),
});

export const emailRoutes: FastifyPluginAsync = async (app) => {
  // Contact the seller of a listing. Auth + Turnstile + per-IP throttle.
  app.post(
    '/emails/contact-seller',
    { preHandler: [app.requireAuth, requireTurnstile('contact_seller')] },
    async (req, reply) => {
      if (req.user!.isAnonymous) return reply.code(401).send({ error: 'Authentication required', statusCode: 401 });
      await enforceIpLimit(ipEmailLimiter, req.ip); // throws 429 on limit
      const body = contactBody.parse(req.body);
      await enforceContactLimit(contactUserLimiter, req.user!.id);
      const { data: listing, error: listingError } = await supabaseAdmin.from('listings')
        .select('owner_id,status,platform').eq('id', body.listingId).maybeSingle();
      if (listingError) return reply.code(503).send({ error: 'Contact service unavailable' });
      if (!listing || listing.status !== 'active' || !listing.owner_id || !['avto', 'navtika'].includes(listing.platform)) {
        return reply.code(404).send({ error: 'Oglas ni na voljo' });
      }
      if (listing.owner_id === req.user!.id) return reply.code(403).send({ error: 'Lastnega oglasa ni mogoče kontaktirati' });
      await enforceContactLimit(contactListingLimiter, body.listingId);
      await enforceContactLimit(contactOwnerLimiter, listing.owner_id);
      const { data: owner, error: ownerError } = await supabaseAdmin.auth.admin.getUserById(listing.owner_id);
      if (ownerError || !owner.user?.email || !owner.user.email_confirmed_at) {
        return reply.code(404).send({ error: 'Oglas ni na voljo' });
      }
      if (!emailAvailable(listing.platform)) return reply.code(503).send({ error: 'Transactional email is not configured' });
      const release = await reserve('duplicate-message',[JSON.stringify([req.user!.id,body.listingId,body.message.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')])],1,300);
      const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
      try {
        const result = await sendEmail({
          platform: listing.platform,
          to: owner.user.email,
          replyTo: req.user!.email ?? undefined,
          subject: `Novo povpraševanje za oglas ${body.listingId}`,
          html: `<p>${escapeHtml(body.message)}</p><p>— Pošiljatelj: ${escapeHtml(req.user!.email ?? 'neznan')}</p>`,
        });
        if (result.error || !result.data?.id) throw new Error('Email provider rejected the request');
        try {
          const receipt = await supabaseAdmin.rpc('record_contact',{b:req.user!.id,s:listing.owner_id});
          if (receipt.error) throw receipt.error;
        } catch { req.log.warn('Rating eligibility unavailable'); }
        return { id: result.data.id };
      } catch {
        await release().catch(()=>{});
        // Do not log provider exceptions: they may contain request payloads or credentials.
        req.log.warn('Transactional email could not be sent');
        return reply.code(502).send({ error: 'Could not send transactional email' });
      }
    },
  );
};
