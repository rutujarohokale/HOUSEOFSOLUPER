const HOP_BY_HOP_REQUEST_HEADERS = [
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'expect',
];

const CLOUDFLARE_EDGE_REQUEST_HEADERS = [
  'cf-connecting-ip',
  'cf-ipcountry',
  'cf-ray',
  'cf-visitor',
  'cf-ew-via',
  'cf-worker',
  'cdn-loop',
  'true-client-ip',
];

const HOP_BY_HOP_RESPONSE_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'content-encoding',
  'cf-ray',
  'cf-cache-status',
  'cdn-loop',
];

const RENDER_HOSTNAME_REGEX =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.onrender\.com$/i;

const NO_STORE_CACHE_CONTROL = 'no-store, no-cache, must-revalidate, private';

/**
 * Return true strictly for `/api` and `/api/*` request paths.
 */
export function isApiPath(pathname) {
  return pathname === '/api' || pathname.startsWith('/api/');
}

/**
 * Validate `RENDER_ORIGIN` so the Worker can never be used as an open proxy or SSRF pivot.
 * In production, only HTTPS origins hosted on `*.onrender.com` (without path, query, or credentials) are allowed.
 */
export function validateRenderOrigin(rawOrigin, { allowLocalhostHttp = false } = {}) {
  const trimmed = typeof rawOrigin === 'string' ? rawOrigin.trim() : '';
  if (!trimmed || /YOUR-RENDER-SERVICE/i.test(trimmed)) {
    return { valid: false, reason: 'missing_or_placeholder' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'invalid_url' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'credentials_not_allowed' };
  }

  if (parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
    return { valid: false, reason: 'origin_only_allowed' };
  }

  const hostname = parsed.hostname.toLowerCase();
  const isLocalTestHost = hostname === '127.0.0.1' || hostname === 'localhost';

  if (allowLocalhostHttp && parsed.protocol === 'http:' && isLocalTestHost) {
    return {
      valid: true,
      origin: parsed.origin,
      host: parsed.host,
      hostname,
    };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'https_required' };
  }

  if (!RENDER_HOSTNAME_REGEX.test(hostname)) {
    return { valid: false, reason: 'untrusted_host' };
  }

  return {
    valid: true,
    origin: parsed.origin,
    host: parsed.host,
    hostname,
  };
}

/**
 * Construct upstream request headers while stripping Host/hop-by-hop/Cloudflare internal headers
 * and preserving Cookie, Content-Type, Origin, and forwarding metadata.
 */
export function buildUpstreamHeaders(incomingHeaders, incomingUrl) {
  const headers = new Headers(incomingHeaders);
  const clientIp = headers.get('cf-connecting-ip');

  for (const name of HOP_BY_HOP_REQUEST_HEADERS) {
    headers.delete(name);
  }
  for (const name of CLOUDFLARE_EDGE_REQUEST_HEADERS) {
    headers.delete(name);
  }

  if (clientIp) {
    const existing = headers.get('x-forwarded-for');
    headers.set('x-forwarded-for', existing ? `${existing}, ${clientIp}` : clientIp);
  }

  headers.set('x-forwarded-host', incomingUrl.host);
  headers.set('x-forwarded-proto', incomingUrl.protocol.replace(/:$/, '') || 'https');
  return headers;
}

/**
 * Extract all `Set-Cookie` headers safely across both Cloudflare Workers (`getAll`)
 * and Node/standard Fetch (`getSetCookie`).
 */
export function getSetCookieValues(headers) {
  if (typeof headers.getAll === 'function') {
    return headers.getAll('Set-Cookie');
  }
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie();
  }
  const single = headers.get('Set-Cookie');
  return single ? [single] : [];
}

/**
 * Ensure upstream cookies stay host-only on the official frontend domain by stripping
 * any Render `Domain=` attribute (`*.onrender.com` or upstream hostname) without weakening
 * HttpOnly, Secure, SameSite, Path, or expiry attributes.
 */
export function sanitizeSetCookieHeader(rawCookie, upstreamHostname = '') {
  if (typeof rawCookie !== 'string' || !rawCookie.includes(';')) {
    return rawCookie;
  }

  const normalizedUpstream = upstreamHostname.trim().toLowerCase();
  const segments = rawCookie.split(';');
  const filtered = [segments[0]];

  for (let i = 1; i < segments.length; i += 1) {
    const segment = segments[i];
    const trimmed = segment.trim();
    if (!trimmed) continue;

    if (/^domain=/i.test(trimmed)) {
      const domainVal = trimmed.slice(7).trim().replace(/^\./, '').toLowerCase();
      if (
        domainVal === 'onrender.com' ||
        domainVal.endsWith('.onrender.com') ||
        (normalizedUpstream && domainVal === normalizedUpstream)
      ) {
        continue;
      }
    }

    filtered.push(` ${trimmed}`);
  }

  return filtered.join(';');
}

function appendVaryCookie(headers) {
  const existing = headers.get('vary');
  if (!existing) {
    headers.set('Vary', 'Cookie');
    return;
  }
  const tokens = existing
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (!tokens.some((part) => part.toLowerCase() === 'cookie')) {
    tokens.push('Cookie');
    headers.set('Vary', tokens.join(', '));
  }
}

/**
 * Copy upstream response headers cleanly, preserve multiple `Set-Cookie` headers,
 * prevent `.onrender.com` cookie domain leakage, and enforce no-store caching on `/api/*`.
 */
export function buildProxyResponseHeaders(upstreamHeaders, upstreamHostname = '') {
  const headers = new Headers();

  for (const [key, value] of upstreamHeaders.entries()) {
    const lower = key.toLowerCase();
    if (lower === 'set-cookie' || HOP_BY_HOP_RESPONSE_HEADERS.includes(lower)) {
      continue;
    }
    headers.append(key, value);
  }

  for (const cookie of getSetCookieValues(upstreamHeaders)) {
    headers.append('Set-Cookie', sanitizeSetCookieHeader(cookie, upstreamHostname));
  }

  headers.set('Cache-Control', NO_STORE_CACHE_CONTROL);
  headers.set('Pragma', 'no-cache');
  headers.set('Expires', '0');
  appendVaryCookie(headers);

  return headers;
}

function jsonErrorResponse(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': NO_STORE_CACHE_CONTROL,
      Pragma: 'no-cache',
      Expires: '0',
    },
  });
}

/**
 * Create the Worker `fetch` handler. Production exports this with strict HTTPS `*.onrender.com`
 * origin validation; tests can supply a custom `fetchImpl` or local HTTP test origin explicitly.
 */
export function createWorkerHandler({
  fetchImpl = fetch,
  allowLocalhostHttp = false,
} = {}) {
  return {
    async fetch(request, env) {
      const incomingUrl = new URL(request.url);

      if (!isApiPath(incomingUrl.pathname)) {
        if (env?.ASSETS && typeof env.ASSETS.fetch === 'function') {
          return env.ASSETS.fetch(request);
        }
        return new Response('Static assets binding (ASSETS) is not configured.', { status: 500 });
      }

      const validatedOrigin = validateRenderOrigin(env?.RENDER_ORIGIN, { allowLocalhostHttp });
      if (!validatedOrigin.valid) {
        return jsonErrorResponse(503, 'Backend origin (RENDER_ORIGIN) is not properly configured.');
      }

      const upstreamUrl = new URL(`${incomingUrl.pathname}${incomingUrl.search}`, validatedOrigin.origin);
      if (upstreamUrl.origin !== validatedOrigin.origin) {
        return jsonErrorResponse(400, 'Invalid API request path.');
      }

      const method = request.method.toUpperCase();
      const hasBody = method !== 'GET' && method !== 'HEAD';
      const upstreamHeaders = buildUpstreamHeaders(request.headers, incomingUrl);

      const requestInit = {
        method,
        headers: upstreamHeaders,
        redirect: 'manual',
        cf: {
          cacheTtl: 0,
          cacheEverything: false,
        },
        ...(hasBody && request.body ? { body: request.body, duplex: 'half' } : {}),
      };

      let upstreamResponse;
      try {
        upstreamResponse = await fetchImpl(upstreamUrl.toString(), requestInit);
      } catch {
        console.error('API proxy request to Render backend failed.');
        return jsonErrorResponse(502, 'Backend service temporarily unavailable.');
      }

      const responseHeaders = buildProxyResponseHeaders(
        upstreamResponse.headers,
        validatedOrigin.hostname,
      );

      const isNullBodyResponse =
        upstreamResponse.status === 204 ||
        upstreamResponse.status === 205 ||
        upstreamResponse.status === 304 ||
        method === 'HEAD';

      return new Response(isNullBodyResponse ? null : upstreamResponse.body, {
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        headers: responseHeaders,
      });
    },
  };
}

export default createWorkerHandler();
