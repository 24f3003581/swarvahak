export const onRequest: PagesFunction = async (context) => {
  const { request, next } = context;
  const url = new URL(request.url);

  // Block sensitive/hidden file probes
  if (
    url.pathname.includes('/.') ||
    url.pathname.endsWith('.sql') ||
    url.pathname.endsWith('.toml') ||
    url.pathname.endsWith('.jsonc') ||
    url.pathname.startsWith('/db/') ||
    url.pathname.startsWith('/vault-masters/')
  ) {
    return new Response('Not Found', { status: 404 });
  }

  // Strict CSRF Origin + Sec-Fetch-Site verification on state-changing API routes (excluding signed webhooks)
  if (
    url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/api/webhooks/') &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method.toUpperCase())
  ) {
    const origin = request.headers.get('Origin');
    const secFetchSite = request.headers.get('Sec-Fetch-Site');
    if (origin && origin !== url.origin) {
      return new Response(JSON.stringify({ error: 'Cross-origin request blocked' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (secFetchSite && secFetchSite === 'cross-site') {
      return new Response(JSON.stringify({ error: 'Cross-site request blocked' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  }

  const response = await next();
  const resHeaders = new Headers(response.headers);
  resHeaders.set('X-Content-Type-Options', 'nosniff');
  resHeaders.set('X-Frame-Options', 'DENY');
  resHeaders.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  resHeaders.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  resHeaders.set('X-Permitted-Cross-Domain-Policies', 'none');
  if (!resHeaders.has('Permissions-Policy')) {
    resHeaders.set('Permissions-Policy', 'serial=(self), microphone=(self)');
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: resHeaders,
  });
};
