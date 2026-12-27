// Authenticated image upload. Only re-encoded WebP is published.
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { storeImage } from '../lib/r2.js';
import { store3dImage } from '../lib/listingFiles.js';
import { assertOwner } from '../lib/ownership.js';
import { enforceIpLimit, ipUploadLimiter } from '../plugins/rateLimit.js';

const imageBody = z
  .object({
    scope: z.enum(['listing', 'business', 'avatar']),
    ownerId: z.string().uuid(),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
    image: z.string().min(4).max(13981016).base64(),
  })
  .strip(); // drop any unexpected keys (incl. __proto__ vectors)

const images3dBody = z
  .object({
    images: z.array(z.object({
      contentType: z.enum(['image/jpeg', 'image/webp']),
      image: z.string().min(4).max(8_000_000).base64(),
    }).strip()).min(1).max(12),
  })
  .strip();

export const uploadRoutes: FastifyPluginAsync = async (app) => {
  // Public image upload → R2. Auth + low per-IP limit + ownership.
  app.post('/uploads/image', { bodyLimit: 14_000_000, onRequest: app.requireAuth }, async (req) => {
    if(req.user!.isAnonymous) throw Object.assign(Error('Authentication required'),{statusCode:401});
    await enforceIpLimit(ipUploadLimiter, req.ip);
    await enforceIpLimit(ipUploadLimiter,'account:'+req.user!.id); // throws 429 on limit
    const { scope, ownerId, contentType, image } = imageBody.parse(req.body);
    const uid = req.user!.id;

    // The caller must own the thing they're uploading for.
    // Photos are uploaded before the listing row exists, so the client passes its
    // own user id: that only ever writes into the caller's own namespace.
    if (scope === 'listing') {
      if (ownerId !== uid) await assertOwner('listings', ownerId, uid);
    }
    else if (scope === 'business') await assertOwner('businesses', ownerId, uid);
    else if (ownerId !== uid) {
      throw Object.assign(new Error('Dostop zavrnjen'), { statusCode: 403 }); // avatar
    }

    const key = `${scope}s/${ownerId}/${randomUUID()}.webp`;
    const bytes = Buffer.from(image, 'base64');
    if (bytes.length > 10 * 1024 * 1024) throw Object.assign(new Error('Največ 10 MB.'), {statusCode:413});
    return storeImage(key, bytes, contentType);
  });

  // The 3D view of a listing has up to 37 images. They come in batches, so an
  // interrupted upload continues with the next one.
  app.post('/uploads/3d', { bodyLimit: 14_000_000, onRequest: app.requireAuth }, async (req) => {
    if (req.user!.isAnonymous) throw Object.assign(new Error('Authentication required'), { statusCode: 401 });
    await enforceIpLimit(ipUploadLimiter, req.ip);
    await enforceIpLimit(ipUploadLimiter, 'account:' + req.user!.id);
    const { images } = images3dBody.parse(req.body);
    const urls: string[] = [];
    // One at a time: a decoded panorama takes 32 MB.
    for (const { image, contentType } of images) urls.push(await store3dImage(req.user!.id, Buffer.from(image, 'base64'), contentType));
    return { urls };
  });

};
