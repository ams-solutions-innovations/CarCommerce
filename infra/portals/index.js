import { carPage } from './car.js';
const sites = {
  'carcommerce.net': { platform: 'avto', name: 'CarCommerce.net' },
  'navtika.carcommerce.net': { platform: 'navtika', name: 'MojaNavtika.si' },
};
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const escapeHtml = text => String(text).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

function cover(row) {
  const images = row.data?.images?.exterior || row.images;
  if (!Array.isArray(images)) return null;
  try {
    const url = new URL(images[row.data?.coverIndex] || images[0]);
    if (url.origin !== 'https://cdn.carcommerce.net' || url.username || url.password) return null;
    return url.origin + url.pathname;
  } catch { return null; }
}

function metadata(row, site, canonical) {
  const label = String(row.title || [row.brand, row.model].filter(Boolean).join(' ') || site.name)
    .replace(/\s+/g,' ').trim().slice(0,120);
  const title = escapeHtml(label + ' | ' + site.name);
  const price = Number(row.data?.salePriceEur || row.price);
  const priced = !row.data?.callForPrice && price > 0 && Number.isFinite(price);
  const description = escapeHtml([label, row.year, priced ? price + ' EUR' : 'Cena po dogovoru', site.name]
    .filter(Boolean).join(' · '));
  const image = cover(row);
  return `<title>${title}</title>
  <link rel="canonical" href="${canonical}">
  <meta name="description" content="${description}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="sl_SI">
  <meta property="og:site_name" content="${site.name}">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${canonical}">
  <meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
  ${image ? '<meta property="og:image" content="' + escapeHtml(image) + '">' : ''}`;
}

// Use the anonymous API for every viewer. Never forward cookies, authorization
// or preview parameters to the API, or cache a sold listing as still active.
async function lookup(id, site, fetchPublic) {
  if (!uuid.test(id)) return { status: 404 };
  try {
    const response = await fetchPublic('https://api.carcommerce.net/api/listings/' + id, {
      // Workers supports manual redirects without a compatibility flag.
      // Treat any 3xx as unavailable instead of following it to another host.
      signal: AbortSignal.timeout(4500), redirect: 'manual',
    });
    if (response.status === 404) return { status: 404 };
    if (!response.ok) return { status: 503 };
    const row = await response.json();
    if (row.id !== id || row.platform !== site.platform || row.status !== 'active') return { status: 404 };
    return { status: 200, row };
  } catch { return { status: 503 }; }
}

export async function listingResponse(request, assets, fetchPublic = fetch) {
  const url = new URL(request.url);
  const site = sites[url.hostname];
  const id = (url.searchParams.get('id') || '').toLowerCase();
  const [shell, { status, row }] = await Promise.all([
    assets.fetch(new Request(url.origin + '/')), lookup(id, site, fetchPublic),
  ]);
  if (!shell.ok) return shell;
  const headers = new Headers(shell.headers);
  for (const name of ['content-length','content-encoding','etag','last-modified','content-range']) headers.delete(name);
  headers.set('Cache-Control', 'no-store');
  headers.set('Content-Type', 'text/html; charset=utf-8');
  if (status !== 200 || url.searchParams.has('preview')) headers.set('X-Robots-Tag', 'noindex');
  if (status === 503) headers.set('Retry-After', '60');
  const head = row ? metadata(row, site, url.origin + '/oglas?id=' + id)
    : '<title>' + (status === 404 ? 'Oglas ni na voljo' : 'Začasna napaka') + ' | ' + site.name + '</title>';
  const html = (await shell.text()).replace(/<meta name="description"[^>]*>/i, '')
    .replace(/<title>[^<]*<\/title>/i, () => head);
  return new Response(request.method === 'HEAD' ? null : html, { status, headers });
}

// A missing file is answered with the page shell and status 200. Under a file
// address a browser would keep that HTML instead of the script or picture.
async function staticFile(request, assets) {
  const response = await assets.fetch(request);
  if (response.status !== 200 || !response.headers.get('content-type')?.includes('text/html')) return response;
  return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.protocol === 'http:' || url.hostname === 'www.carcommerce.net') {
      url.protocol = 'https:';
      if (url.hostname === 'www.carcommerce.net') url.hostname = 'carcommerce.net';
      return Response.redirect(url.href, 308);
    }
    if (sites[url.hostname] && /^\/oglas\/?$/.test(url.pathname) && ['GET','HEAD'].includes(request.method)) {
      return listingResponse(request, env.ASSETS);
    }
    if (/^\/(assets|images|icons|brand)\//.test(url.pathname)) return staticFile(request, env.ASSETS);
    if (url.hostname === 'carcommerce.net') return carPage(request, env, url.pathname, ctx);
    return env.ASSETS.fetch(request);
  },
};
