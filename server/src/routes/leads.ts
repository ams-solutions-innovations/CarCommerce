// Leads + contact-reveal — the most abuse-prone endpoints on a classifieds site
// (spam lead floods, contact-scraping bots). Defense in depth:
//   honeypot → Turnstile → per-IP rate limit → idempotency → strict Zod (.strip).
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { supabaseAdmin } from '../lib/supabase.js';
import { boundedText, phoneField, emailField, LIMITS } from '../lib/validation.js';
import { requireTurnstile } from '../lib/turnstile.js';
import { honeypotGuard } from '../lib/honeypot.js';
import { requireIdempotency } from '../lib/idempotency.js';
import { reserve } from '../lib/abuse.js';
import { enforceIpLimit, ipEmailLimiter, contactUserLimiter, enforceContactLimit } from '../plugins/rateLimit.js';
import { revealLimiter, revealUserLimiter } from '../plugins/rateLimit.js';

const leadBody = z
  .object({
    businessId: z.string().uuid(),
    name: boundedText(2, 60),
    contactEmail: emailField.optional(),
    contactPhone: phoneField.optional(),
    message: boundedText(10, LIMITS.message),
    turnstileToken: z.string().max(2048).optional(),
    // honeypot fields are accepted (then checked by honeypotGuard) but stripped:
  })
  .strip();

export const leadRoutes: FastifyPluginAsync = async (app) => {
  // Submit a lead to a business. Auth required + full anti-abuse stack.
  app.post(
    '/leads',
    { preHandler: [app.requireAuth, honeypotGuard, requireTurnstile('lead'), requireIdempotency()] },
    async (req) => {
      await enforceIpLimit(ipEmailLimiter, req.ip); // throws 429
      const body = leadBody.parse(req.body);
      await enforceContactLimit(contactUserLimiter, req.user!.id);

      // Resolve the target business's owner = the provider who receives the lead.
      const { data: biz } = await supabaseAdmin
        .from('businesses')
        .select('owner_id')
        .eq('id', body.businessId)
        .maybeSingle();
      if (!biz) throw Object.assign(new Error('Podjetje ne obstaja'), { statusCode: 404 });

      const release=await reserve('duplicate-lead',[JSON.stringify([req.user!.id,body.businessId,body.message.normalize('NFKC').toLowerCase().replace(/\s+/g,' ')])],1,300);
      const { data, error } = await supabaseAdmin
        .from('leads')
        .insert({
          provider_id: biz.owner_id,
          from_user: req.user!.id,
          status: 'new',
          data: {
            name: body.name,
            message: body.message,
            contactEmail: req.user!.email,
            contactPhone: body.contactPhone ?? null,
          },
        })
        .select('id')
        .single();
      if (error) {await release().catch(()=>{});throw Object.assign(new Error('Povpraševanja ni bilo mogoče oddati.'), { statusCode: 400 });}
      return { id: data.id };
    },
  );

  // The owner can recover their own saved number for editing, without exposing it in a feed.
  app.get('/listings/:id/own-phone', {preHandler:app.requireAuth},async(req,reply)=>{
    reply.header('Cache-Control','no-store');
    const {id}=z.object({id:z.string().uuid()}).parse(req.params);
    const {data,error}=await supabaseAdmin.from('listing_contact_vault').select('phone')
      .eq('listing_id',id).eq('owner_id',req.user!.id).maybeSingle();
    if(error) throw Object.assign(Error('Contact unavailable'),{statusCode:503});
    return {phone:data?.phone ?? null};
  });

  // Reveal only the contact actually published for this listing. Never
  // substitute the account's sign-in address or private profile phone.
  app.post(
    '/listings/:id/contact',
    { preHandler: [app.requireAuth, requireTurnstile('reveal_contact')] },
    async (req) => {
      if(req.user!.isAnonymous) throw Object.assign(Error('Authentication required'),{statusCode:401});
      await enforceIpLimit(revealLimiter, req.ip);
      await enforceIpLimit(revealUserLimiter, 'account:' + req.user!.id);
      const { id } = z.object({ id: z.string().uuid() }).strip().parse(req.params);

      const { data: listing, error: listingError } = await supabaseAdmin
        .from('listings')
        .select('owner_id, status, data')
        .eq('id', id)
        .maybeSingle();
      if (listingError) throw Object.assign(new Error('Contact unavailable'), { statusCode: 503 });
      if (!listing || listing.status !== 'active') {
        throw Object.assign(new Error('Ni najdeno'), { statusCode: 404 });
      }
      const { data: owner, error: ownerError } = await supabaseAdmin
        .from('profiles')
        .select('prefs')
        .eq('id', listing.owner_id)
        .single();

      if (ownerError || !owner) throw Object.assign(new Error('Contact unavailable'), { statusCode: 503 });
      const prefs = (owner?.prefs ?? {}) as { hideEmail?: boolean; hidePhone?: boolean };
      const {data:saved,error:readError}=await supabaseAdmin.from('listing_contact_vault')
        .select('phone,email').eq('listing_id',id).eq('owner_id',listing.owner_id).maybeSingle();
      if(readError) throw Object.assign(new Error('Contact unavailable'),{statusCode:503});
      const contact = listing.data?.contact;
      return {
        phone: !prefs.hidePhone && contact?.showPhone === true && typeof saved?.phone === 'string' ? saved.phone : null,
        email: !prefs.hideEmail && contact?.showEmail === true && typeof saved?.email === 'string' ? saved.email : null,
      };
    },
  );
};
