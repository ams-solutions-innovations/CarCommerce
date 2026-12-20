const pages = {
  '/': ['Zasebni avtomobilski oglasi', 'Nakup in prodaja avtomobilov med zasebnimi uporabniki.'],
  '/oglasi': ['Avtomobili', 'Preiščite zasebne oglase po znamki, modelu in ceni.'],
  '/kontakt': ['Kontakt', 'Pišite podpori, prijavite vsebino ali vložite ugovor.'],
  '/pravno-obvestilo': ['Pogoji uporabe', 'Pravila za objavo, prijave in ugovore.'],
  '/zasebnost': ['Zasebnost', 'Obdelava podatkov in vaše pravice.'],
  '/piskotki': ['Piškotki', 'Nastavitve piškotkov in lokalne shrambe.'],
};
const origin = 'https://carcommerce.net';

export async function support(request, env) {
  const reply = (status, id) => Response.json({ id }, { status, headers: { 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return reply(405);
  if (request.headers.get('Origin') !== origin ||
      request.headers.get('Content-Type') !== 'application/json') return reply(403);
  const size = Number(request.headers.get('Content-Length'));
  if (!size || size > 16000) return reply(413);
  try {
    const key = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!(await env.SUPPORT_LIMIT.limit({ key })).success) return reply(429);
    const input = await request.json().catch(() => null);
    const { email, message, topic, website } = input || {};
    if (website !== '' || typeof email !== 'string' || email.length > 254 ||
        !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ||
        typeof message !== 'string' || message.trim().length < 10 || message.length > 3000 ||
        !['support','report','appeal','privacy'].includes(topic)) return reply(400);
    const id = crypto.randomUUID();
    await env.CC_SUPPORT.put(id, JSON.stringify({
      email, topic, message, received: new Date().toISOString(),
    }), { expirationTtl: 30 * 86400 });
    return reply(201, id);
  } catch { return reply(503); }
}

export async function sitemap(fetchPublic = fetch) {
  const paths = new Set(Object.keys(pages));
  try {
    for (let offset = 0; ; offset += 50) {
      const result = await fetchPublic('https://api.carcommerce.net/api/listings?platform=avto&itemType=vehicle&limit=50&offset=' + offset,
        { signal: AbortSignal.timeout(4500), redirect: 'manual' });
      if (!result.ok) throw Error();
      const { items, total } = await result.json();
      if (!Array.isArray(items) || !Number.isInteger(total) || total < 0 || total > 10000) throw Error();
      for (const row of items) {
        if (row.platform === 'avto' && row.status === 'active' && row.item_type === 'vehicle' &&
            /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.id))
          paths.add('/oglas?id=' + row.id);
      }
      if (offset + items.length >= total) break;
      if (items.length !== 50) throw Error();
    }
    const entries = [...paths].map(path => '<url><loc>' + origin + path + '</loc></url>').join('');
    return new Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries + '</urlset>',
      { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch { return new Response(null, { status: 503, headers: { 'Retry-After': '60' } }); }
}

export async function carPage(request, env, path) {
  if (path === '/api/support') return support(request, env);
  if (path === '/sitemap.xml') return sitemap();
  if (path === '/robots.txt') return new Response('User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n');
  if (!Object.hasOwn(pages, path)) return env.ASSETS.fetch(request);
  const shell = await env.ASSETS.fetch(request);
  if (!shell.ok) return shell;
  if (!shell.headers.get('content-type')?.includes('text/html')) return shell;
  const [title, description] = pages[path];
  const html = (await shell.text()).replace(/<meta name="description"[^>]*>/i, '')
    .replace(/<title>[^<]*<\/title>/i, `<title>${title} | CarCommerce.net</title>
    <link rel="canonical" href="${origin}${path}">
    <meta name="description" content="${description}">
    <meta property="og:url" content="${origin}${path}">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">`);
  const headers = new Headers(shell.headers);
  for (const key of ['content-length','content-encoding','etag','last-modified','content-range']) headers.delete(key);
  return new Response(request.method === 'HEAD' ? null : html, { headers });
}
