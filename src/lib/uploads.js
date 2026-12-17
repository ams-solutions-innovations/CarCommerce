// Image uploads → Cloudflare R2 via presigned URLs minted by the API.
// Flow: ask the API for a URL → PUT the file straight to R2 → use the returned
// public CDN URL. Bytes never pass through our server.
import { api } from './apiClient.js';
import { createUploadQueue, createPresignGate } from './uploadQueue.js';

const reserveSignature = createPresignGate();

async function receiptKey(file, ownerId, requestId) {
  if (!requestId || !crypto.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  return ['listing-upload', ownerId, requestId, file.type, hash].join(':');
}

const EXT_BY_TYPE = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

/**
 * Upload one image file.
 * @param {File} file
 * @param {{ scope: 'listing'|'business'|'avatar', ownerId: string }} opts
 * @returns {Promise<string>} the public CDN URL of the uploaded image
 */
async function putImage(file, { scope, ownerId, requestId }) {
  const ext = EXT_BY_TYPE[file.type];
  if (!ext) throw new Error(`Unsupported image type: ${file.type}`);

  const key = await receiptKey(file, ownerId, requestId);
  if (key) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(key));
      if (cached?.expires > Date.now() && new URL(cached.url).protocol === 'https:') return cached.url;
    } catch { /* Continue without session storage. */ }
  }

  await reserveSignature();
  const { uploadUrl, publicUrl } = await api.post('/api/uploads/image', {
    scope,
    ownerId,
    contentType: file.type,
    ext,
  });

  const put = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    body: file,
  });
  if (!put.ok) throw new Error('Upload to storage failed');

  if (key) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ url: publicUrl, expires: Date.now() + 600000 }));
    } catch { /* The in-memory queue can still reuse the result. */ }
  }
  return publicUrl;
}

export const uploadImage = createUploadQueue(putImage);

/** Upload many images, preserving order. */
export function uploadImages(files, opts) {
  return Promise.all(Array.from(files).map((f) => uploadImage(f, opts)));
}
