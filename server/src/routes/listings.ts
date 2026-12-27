// Listings — the core marketplace resource. Reads are public; writes require
// auth and are mirrored into the Typesense search index. This is a thin
// scaffold: business rules (boost expiry, auction close) will move here from the
// existing client-side logic during migration.
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { supabaseAdmin, supabaseForUser, supabasePublic } from '../lib/supabase.js';
import { indexListing, removeListingFromIndex } from '../lib/typesense.js';
import { enforceContactLimit, enforceIpLimit, ipUploadLimiter, writeLimiter } from '../plugins/rateLimit.js';
import { assertOwner } from '../lib/ownership.js';
import { is3dFile, removeUnusedFiles, urlsOf3d, urlsOfPhotos } from '../lib/listingFiles.js';
import { audit } from '../lib/audit.js';
import { claimView } from '../lib/abuse.js';
import { requireTurnstile } from '../lib/turnstile.js';
import { boundedText, LIMITS, phoneField, validDetails } from '../lib/validation.js';
import { env, isProd } from '../config/env.js';

// Image addresses end up in HTML attributes and social previews on both portals.
const imageUrl = z.string().max(2048).url().refine(
  v => /^https?:\/\//i.test(v) && !/["'<>`\\\s]/.test(v), 'Neveljaven naslov slike');
const imageUrls = z.array(imageUrl).max(40);

// `.strip()` drops unknown keys (#10 — blocks prototype-pollution / mass-assign).
export const listingInput = z
  .object({
    platform: z.enum(['avto', 'navtika']),
    requestId: z.string().uuid().optional(),
    itemType: z.enum(['vehicle', 'parts', 'auction', 'oprema']).default('vehicle'),
    title: boundedText(10, LIMITS.listingTitle),
    description: boundedText(30, LIMITS.listingDescription),
    brand: boundedText(1, 60).optional(),
    model: boundedText(1, 60).optional(),
    year: z.number().int().min(1900).max(2100).optional(),
    price: z.number().nonnegative().max(100_000_000).optional(),
    images: imageUrls.default([]),
    data: z.record(z.string(), z.unknown()).refine(v => validDetails(v) && Buffer.byteLength(JSON.stringify(v)) <= 131072)
      .refine(v => z.object({ contact: z.object({ phone: phoneField.optional(), name: boundedText(2, 60).optional() }).optional(),
        images: z.object({ exterior: imageUrls.optional(), interior: imageUrls.optional() }).nullish() }).safeParse(v).success)
      .default({}), // category-specific fields
  })
  .strip();

// Both parts are always named, so leaving one out by mistake cannot remove it.
export const view3dInput = z
  .object({
    exterior: z.object({ frames: z.array(z.string().max(2048)).min(8).max(48) }).strip().nullable(),
    interior: z.object({ url: z.string().max(2048), lowest: z.number().min(-90).max(0), highest: z.number().min(0).max(90) }).strip().nullable(),
  })
  .strip();

// Metrics, payment grants and ownership are maintained by their server flows.
export function listingData(input: Record<string, unknown>) {
  const data = { ...input };
  for (const key of ['promotion', 'isPremium', 'viewDaily', 'viewCount', 'favoriteCount', 'contactCount', 'authorId', 'endsAt', 'currentBid', 'owner_id', 'status']) delete data[key];
  return data;
}

// Build the flat document Typesense indexes from a listing row.
function toSearchDoc(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    platform: row.platform,
    itemType: row.item_type,
    title: row.title,
    description: row.description ?? '',
    brand: row.brand ?? '',
    model: row.model ?? '',
    year: row.year ?? 0,
    price: row.price ?? 0,
    status: row.status ?? 'active',
    createdAt: row.created_at ? Math.floor(new Date(row.created_at as string).getTime() / 1000) : 0,
  };
}

/** Files that no listing shows any more. They are not worth failing a finished change for: the account's deletion removes them too. */
async function cleanFiles(req: FastifyRequest, urls: unknown[]) {
  try {
    await removeUnusedFiles(req.user!.id, urls);
  } catch (err) {
    req.log.warn({ err }, 'Could not delete unused listing files');
  }
}

async function syncSearchIndex(req: FastifyRequest, listingId: string, update: Promise<unknown>) {
  try {
    await update;
  } catch {
    // Supabase already accepted the write. A search outage must not report it as failed.
    req.log.warn({ listingId }, 'Could not update the listing search index');
  }
}

export const listingRoutes: FastifyPluginAsync = async (app) => {
  // Public: paginated list of active listings (newest first).
  app.get('/listings', async (req) => {
    const q = z
      .object({
        platform: z.enum(['avto', 'navtika']).optional(),
        itemType: z.enum(['vehicle', 'parts', 'auction', 'oprema']).optional(),
        limit: z.coerce.number().int().min(1).max(50).default(20),
        offset: z.coerce.number().int().min(0).max(10_000).default(0),
      })
      .parse(req.query);
    let query = supabaseAdmin
      .from('listings')
      .select('*', { count: 'exact' })
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .range(q.offset, q.offset + q.limit - 1);
    if (q.platform) query = query.eq('platform', q.platform);
    if (q.itemType) query = query.eq('item_type', q.itemType);
    const { data, error, count } = await query;
    if (error) throw error;
    return { items: data ?? [], total: count ?? 0, limit: q.limit, offset: q.offset };
  });

  // Public: single listing.
  app.get('/listings/:id', async (req, reply) => {
    const { id } = z.object({ id: z.string() }).parse(req.params);
    // RLS allows active listings publicly and inactive listings only to the
    // owner or an administrator. The service-role client would bypass that.
    const db = req.accessToken ? supabaseForUser(req.accessToken) : supabasePublic;
    const { data, error } = await db
      .from('listings')
      .select('*')
      .eq('id', id)
      .single();
    if (error || !data) return reply.code(404).send({ error: 'Not found', statusCode: 404 });
    return data;
  });

  // Count a visit and return the listing's real totals. Repeat visits from the
  // same address within a day and the owner's own visits are not counted.
  app.post('/listings/:id/view', async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).strip().parse(req.params);
    const { data, error } = await supabaseAdmin.rpc('record_listing_view', {
      p_listing: id, p_viewer: req.user?.id ?? null, p_new: await claimView(id, req.ip),
    });
    if (error) return reply.code(503).send({ error: 'View statistics unavailable', statusCode: 503 });
    if (!data) return reply.code(404).send({ error: 'Not found', statusCode: 404 });
    return data;
  });

  // Create a listing (auth). Writes to Supabase, then indexes for search.
  app.post('/listings', { preHandler: app.requireAuth }, async (req, reply) => {
    if (isProd) {
      const { success } = await writeLimiter.limit(req.user!.id);
      if (!success) return reply.code(429).send({ error: 'Too many requests', statusCode: 429 });
    }
    const input = listingInput.parse(req.body);
    if (input.itemType === 'auction' || input.data?.entryType === 'auction' || input.data?.auctionType) {
      return reply.code(403).send({ error: 'Auction listings are unavailable during the pilot', statusCode: 403 });
    }
    const db = supabaseForUser(req.accessToken!); // RLS enforces owner_id = auth.uid()
    let { data, error } = await db
      .from('listings')
      .insert({
        ...(input.requestId ? { id: input.requestId } : {}),
        owner_id: req.user!.id,
        platform: input.platform,
        item_type: input.itemType,
        title: input.title,
        description: input.description,
        brand: input.brand,
        model: input.model,
        year: input.year,
        price: input.price,
        images: input.images,
        data: listingData(input.data),
        status: 'active',
      })
      .select('*')
      .single();
    if (error?.code === '23505' && input.requestId) {
      const { data: existing } = await db.from('listings').select('*').eq('id', input.requestId).eq('owner_id', req.user!.id).maybeSingle();
      if (!existing || existing.status !== 'active') return reply.code(409).send({ error: 'The request cannot be repeated for this listing', statusCode: 409 });
      const retried = await db.from('listings').update({ title: input.title, description: input.description, brand: input.brand, model: input.model, year: input.year, price: input.price, images: input.images, data: { ...existing.data, ...listingData(input.data) } }).eq('id', input.requestId).eq('owner_id', req.user!.id).select('*').single();
      data = retried.data; error = retried.error;
    }
    if (error?.code === 'P0429') return reply.code(429).send({error:'Največ pet objav na uro.'});
    if (error) return reply.code(400).send({ error: 'Preverite podatke ali podvojen oglas.', statusCode: 400 });
    await syncSearchIndex(req, data.id, indexListing(toSearchDoc(data)));
    return reply.code(201).send(data);
  });

  // Updates and deletes share the per-account write budget.
  app.put('/listings/:id', { preHandler: app.requireAuth }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).strip().parse(req.params);
    // partial() keeps the defaults: an empty default here would erase the photos when only the price changes.
    const input = listingInput.partial().extend({ images: imageUrls.optional(), status: z.literal('sold').optional() }).strip().parse(req.body);
    if (input.itemType === 'auction' || input.data?.entryType === 'auction' || input.data?.auctionType) {
      return reply.code(403).send({ error: 'Auction listings are unavailable during the pilot', statusCode: 403 });
    }
    if(isProd) await enforceContactLimit(writeLimiter,req.user!.id);
    await assertOwner('listings', id, req.user!.id);
    const db = supabaseForUser(req.accessToken!);
    const { data: existing, error: readError } = await db.from('listings').select('*').eq('id', id).eq('owner_id', req.user!.id).single();
    if (readError || !existing) return reply.code(404).send({ error: 'Listing not found', statusCode: 404 });
    const columns: Record<string, unknown> = {};
    for (const key of ['title', 'description', 'brand', 'model', 'year', 'price', 'images'] as const) if (input[key] !== undefined) columns[key] = input[key];
    columns.data = { ...existing.data, ...listingData(input.data || {}) };
    if (input.status === 'sold') { columns.status = 'sold'; columns.data = { ...columns.data as Record<string, unknown>, soldAt: new Date().toISOString() }; }
    const { data, error } = await db.from('listings').update(columns).eq('id', id).eq('owner_id', req.user!.id).select('*').single();
    if (error || !data) return reply.code(400).send({ error: error?.message || 'Update failed', statusCode: 400 });
    const indexUpdate = data.status === 'active' ? indexListing(toSearchDoc(data)) : removeListingFromIndex(id);
    await syncSearchIndex(req, id, indexUpdate);
    await audit({ actorId: req.user!.id, action: 'listing.update', targetType: 'listing', targetId: id });
    return data;
  });

  // The 3D view of a car: replaced as a whole, removed when both parts are null.
  app.put('/listings/:id/3d', { preHandler: app.requireAuth }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).strip().parse(req.params);
    const view = view3dInput.parse(req.body);
    const uid = req.user!.id;
    const urls = [...(view.exterior?.frames ?? []), ...(view.interior ? [view.interior.url] : [])];
    if (!urls.every(url => is3dFile(url, uid))) return reply.code(400).send({ error: 'Neveljaven naslov slike', statusCode: 400 });
    if (isProd) await enforceContactLimit(writeLimiter, uid);
    const listing = await assertOwner('listings', id, uid);
    if (listing.platform !== 'avto' || listing.item_type !== 'vehicle') return reply.code(400).send({ error: '3D ogled je na voljo le za vozila.', statusCode: 400 });
    if (listing.status !== 'active') return reply.code(409).send({ error: 'Oglas ni aktiven.', statusCode: 409 });

    const { data: before, error: readError } = await supabaseAdmin.from('listing_3d').select('exterior,interior').eq('listing_id', id).maybeSingle();
    if (readError) throw readError;
    const { error } = urls.length
      ? await supabaseAdmin.from('listing_3d').upsert({ listing_id: id, ...view, updated_at: new Date().toISOString() })
      : await supabaseAdmin.from('listing_3d').delete().eq('listing_id', id);
    if (error) throw error;
    if (before) await cleanFiles(req, urlsOf3d(before));
    await audit({ actorId: uid, action: 'listing.update', targetType: 'listing', targetId: id });
    return reply.code(204).send();
  });

  app.delete('/listings/:id', { preHandler: app.requireAuth }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).strip().parse(req.params);
    if(isProd) await enforceContactLimit(writeLimiter,req.user!.id);
    const listing = await assertOwner('listings', id, req.user!.id); // throws 403/404
    // The row of the 3D view goes with the listing, so its files are noted before.
    const { data: view } = listing.platform === 'avto'
      ? await supabaseAdmin.from('listing_3d').select('exterior,interior').eq('listing_id', id).maybeSingle() : { data: null };

    const db = supabaseForUser(req.accessToken!);
    const { error } = await db.from('listings').delete().eq('id', id);
    if (error) return reply.code(400).send({error:'Izbris ni uspel.'});
    if (listing.platform === 'avto') await cleanFiles(req, [...urlsOfPhotos(listing), ...urlsOf3d(view)]);
    await syncSearchIndex(req, id, removeListingFromIndex(id));
    await audit({ actorId: req.user!.id, action: 'listing.delete', targetType: 'listing', targetId: id });
    return reply.code(204).send();
  });

  // Server-side Gemini proxy so GEMINI_API_KEY never reaches the browser bundle.
  const aiParseBody = z
    .object({
      text: boundedText(10, 15000),
      turnstileToken: z.string().max(2048).optional(),
    })
    .strip();

  const AI_PARSE_SYSTEM_PROMPT = `Pretvori surovo besedilo oglasa za vozilo v izključno en veljaven JSON objekt.
Pravila:
- Vrni SAMO dejansko prisotne podatke brez izmišljanja ali ugibanja.
- Uporabi polna imena znamk (npr. "Volkswagen", "Mercedes-Benz").
- Enote: prostornina v cm3 (engineCc), moč v kW (powerKw), prevoženi kilometri (mileageKm), poraba v L/100km.
- Prva registracija: "YYYY-MM" (firstRegistration).
- Polja: category ("avto"|"moto"|"gospodarska"|"mehanizacija"|"prosti-cas"), bodyType, make, model, variant, linija, year, firstRegistration, mileageKm, condition ("Novo"|"Rabljeno"|"Karambolirano"|"Poškodovano"|"Za dele"|"Oldtimer"), color, colorType ("solid"|"metallic"|"matte"|"pearl"), doorsCount, seatsCount, fuel ("Petrol"|"Dizel"|"Hibrid"|"Elektrika"|"LPG"|"CNG"|"Vodik"), transmission ("Ročni"|"Avtomatski"|"Polavtomatski"), driveType, engineCc, engineConfig, powerKw, co2, emissionClass, fuelL100kmCombined, fuelL100kmCity, fuelL100kmHighway, batteryKwh, rangeKm, towingKg, description, priceEur, priceNegotiable, priceInclVat, location ({ "region": "..." }), equipment (seznam kod npr. ["ABS","ESP","LED","Navigation"]), customEquipment ([{ "category": "varnost"|"udobje"|"multimedija"|"asistenti"|"zunanjost"|"drugo", "value": "..." }]).`;

  app.post(
    '/listings/ai-parse',
    { preHandler: [app.requireAuth, requireTurnstile('ai_import')] },
    async (req, reply) => {
      await enforceIpLimit(ipUploadLimiter, req.ip);
      if (!env.GEMINI_API_KEY) {
        return reply.code(503).send({
          error: 'AI uvoz na strežniku trenutno ni konfiguriran.',
          statusCode: 503,
        });
      }

      const body = aiParseBody.parse(req.body);
      const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

      const gemRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY,
        },
        signal: AbortSignal.timeout(25_000),
        body: JSON.stringify({
          system_instruction: { parts: [{ text: AI_PARSE_SYSTEM_PROMPT }] },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Pretvori naslednje neobdelano besedilo oglasa v strukturiran JSON po navodilih:\n\n${body.text}`,
                },
              ],
            },
          ],
          generationConfig: {
            response_mime_type: 'application/json',
            temperature: 0.1,
            maxOutputTokens: 2048,
          },
        }),
      });

      if (!gemRes.ok) {
        req.log.warn({ status: gemRes.status, model }, 'Gemini upstream call failed');
        return reply.code(502).send({
          error: 'AI obdelava besedila trenutno ni uspela. Poskusite znova.',
          statusCode: 502,
        });
      }

      const gemJson = (await gemRes.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const candidateText = gemJson?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!candidateText) {
        return reply.code(502).send({
          error: 'AI ni vrnil nobenih podatkov o vozilu.',
          statusCode: 502,
        });
      }

      await audit({
        actorId: req.user!.id,
        action: 'listing.ai_parse',
        targetType: 'listing',
        metadata: { model, inputLength: body.text.length },
      });

      return { text: candidateText, model };
    },
  );
};
