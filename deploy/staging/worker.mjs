export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol !== 'https:') {
      url.protocol = 'https:';
      return Response.redirect(url.href, 308);
    }

    // The VPC binding fixes the destination to Next.js on the tunnel host.
    // Keep the public host for redirects. Never follow an upstream redirect with user cookies.
    url.protocol = 'http:';
    const upstream = new Request(url, request);
    const ip = request.headers.get('cf-connecting-ip');
    for (const header of ['forwarded', 'x-real-ip', 'x-forwarded-for', 'x-forwarded-port']) {
      upstream.headers.delete(header);
    }
    if (ip) {
      upstream.headers.set('x-real-ip', ip);
      upstream.headers.set('x-forwarded-for', ip);
    }
    upstream.headers.set('x-forwarded-host', url.host);
    upstream.headers.set('x-forwarded-proto', 'https');
    try {
      return await env.WEB.fetch(upstream, { redirect: 'manual' });
    } catch {
      return new Response('WhaleDEX staging unavailable', {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
  },
};
