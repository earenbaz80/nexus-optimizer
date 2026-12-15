/**
 * Origin policy for the local API.
 *
 * The API is protected by a session cookie, but a cookie alone is not enough:
 * any other page served from `127.0.0.1` (another dev server, a local tool with
 * an XSS) is *same-site* with respect to this one, so its requests would carry
 * the cookie. These helpers make the decision based on the origin of the
 * request instead of only on the cookie.
 *
 * Rules:
 * - A state-changing request is accepted only when it demonstrably comes from
 *   this exact origin (scheme+host+port), never from `same-site` but a
 *   different port. Non-browser clients (no Origin / no Sec-Fetch-* at all)
 *   are allowed: they cannot be driven by a third-party page.
 * - The session cookie is handed out only on a top-level same-origin document
 *   navigation of the app shell, never to a fetch/subresource request.
 *
 * Kept as plain ESM + JSDoc so `server.ts` and the tests share one implementation.
 */

/** Hostnames that count as loopback for this server. */
export const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

/**
 * @param {unknown} value
 * @returns {string}
 */
function headerString(value) {
  return typeof value === 'string' ? value : '';
}

/**
 * True only when `origin` is a loopback origin whose host *and port* match the
 * Host header of the request being served.
 * @param {unknown} origin
 * @param {unknown} hostHeader
 * @returns {boolean}
 */
export function isSameRequestOrigin(origin, hostHeader) {
  const rawOrigin = headerString(origin).trim();
  const rawHost = headerString(hostHeader).trim().toLowerCase();
  if (!rawOrigin || !rawHost) return false;

  let url;
  try {
    url = new URL(rawOrigin);
  } catch {
    return false;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (!LOOPBACK_HOSTNAMES.has(url.hostname)) return false;
  return url.host.toLowerCase() === rawHost;
}

/**
 * Decides whether a non-GET/HEAD request may proceed.
 * @param {{ origin?: unknown, host?: unknown, secFetchSite?: unknown }} request
 * @returns {boolean}
 */
export function isMutationAllowed(request) {
  const origin = headerString(request.origin).trim();
  const secFetchSite = headerString(request.secFetchSite).trim().toLowerCase();

  if (secFetchSite) {
    // `same-site` (another port on 127.0.0.1) and `cross-site` are both refused.
    if (secFetchSite !== 'same-origin') return false;
    return origin ? isSameRequestOrigin(origin, request.host) : true;
  }

  // No fetch metadata: the request was not issued by a browser, so no page can
  // be behind it. Still require the origin to match when one is present.
  if (origin) return isSameRequestOrigin(origin, request.host);
  return true;
}

/**
 * Decides whether the session cookie may be set on this response.
 * @param {{ method?: unknown, accept?: unknown, origin?: unknown, host?: unknown, secFetchMode?: unknown, secFetchSite?: unknown }} request
 * @returns {boolean}
 */
export function shouldIssueSessionCookie(request) {
  if (headerString(request.method).toUpperCase() !== 'GET') return false;
  if (!headerString(request.accept).includes('text/html')) return false;

  const secFetchMode = headerString(request.secFetchMode).trim().toLowerCase();
  const secFetchSite = headerString(request.secFetchSite).trim().toLowerCase();

  // A real top-level navigation carries both headers. A local process can send
  // Accept: text/html without them, so their absence gets no cookie.
  if (secFetchMode !== 'navigate') return false;
  if (secFetchSite !== 'none' && secFetchSite !== 'same-origin') return false;

  const origin = headerString(request.origin).trim();
  if (origin) return isSameRequestOrigin(origin, request.host);
  return true;
}
