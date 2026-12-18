// Cloudflare terminates TLS. Only this fixed HTTPS origin receives credentials.
const hostname = 'api.carcommerce.net';
const origin = 'carcommerce-production.up.railway.app';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== hostname) return new Response(null, { status: 404 });
    url.port = '';
    if (url.protocol !== 'https:') {
      url.protocol = 'https:';
      return Response.redirect(url.href, 308);
    }
    if (!['/readyz', '/healthz'].includes(url.pathname) &&
        !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/webhooks/')) {
      return new Response(null, { status: 404 });
    }

    url.hostname = origin;
    const headers = new Headers(request.headers);
    const ip = headers.get('cf-connecting-ip');
    for (const name of ['host', 'forwarded', 'x-forwarded-host', 'x-forwarded-for',
      'x-forwarded-proto', 'x-real-ip', 'x-cron-secret', 'x-cc-ip', 'x-cc-gateway']) headers.delete(name);
    if (!ip || !env.GATEWAY_SECRET) return new Response(null, { status: 503 });
    headers.set('x-cc-ip', ip);
    headers.set('x-cc-gateway', env.GATEWAY_SECRET);

    try {
      const upstream = await fetch(url.href, {
        method: request.method, headers, body: request.body, redirect: 'manual', cache: 'no-store',
      });
      const response = new Response(upstream.body, upstream);
      response.headers.set('Cache-Control', 'private, no-store');
      response.headers.set('Strict-Transport-Security', 'max-age=31536000');
      if (upstream.status >= 500) console.error({ event: 'upstream_status', status: upstream.status });
      return response;
    } catch {
      console.error({ event: 'origin_unreachable' });
      return Response.json({ error: 'API unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
