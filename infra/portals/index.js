// Keep deep links and auth callbacks intact when canonicalizing the URL.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol === 'http:' || url.hostname === 'www.carcommerce.net') {
      url.protocol = 'https:';
      if (url.hostname === 'www.carcommerce.net') url.hostname = 'carcommerce.net';
      return Response.redirect(url.href, 308);
    }
    return env.ASSETS.fetch(request);
  },
};
