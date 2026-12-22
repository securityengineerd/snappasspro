const noStore = {
  "Cache-Control": "no-store",
  "CDN-Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: noStore });
}

export function jsonOk(body: unknown, status = 200) {
  return Response.json(body, { status, headers: noStore });
}

export function withNoStore(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("CDN-Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
