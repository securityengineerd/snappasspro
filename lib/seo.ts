/**
 * Host canonicalization and crawler directives applied by the Worker entry point.
 */

export const CANONICAL_HOST = "snappro.app";
export const WWW_HOST = "www.snappro.app";
export const NOINDEX_HEADER_VALUE = "noindex, nofollow";

/**
 * Redirect `www.snappro.app` to the apex host with a 301, keeping the path and query.
 * Returns `null` for every other host.
 */
export function canonicalHostRedirect(url: URL): Response | null {
  if (url.hostname.toLowerCase() !== WWW_HOST) return null;
  const target = new URL(url.toString());
  target.protocol = "https:";
  target.hostname = CANONICAL_HOST;
  target.port = "";
  return new Response(null, {
    status: 301,
    headers: {
      Location: target.toString(),
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

/** The workers.dev preview host and one-time share links must never be indexed. */
export function shouldNoindex(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return host.endsWith(".workers.dev") || url.pathname === "/s" || url.pathname.startsWith("/s/");
}

export function withNoindex(response: Response, url: URL): Response {
  if (!shouldNoindex(url)) return response;
  const headers = new Headers(response.headers);
  headers.set("X-Robots-Tag", NOINDEX_HEADER_VALUE);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
