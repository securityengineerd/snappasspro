const noStore = { "Cache-Control": "no-store" };

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: noStore });
}

export function jsonOk(body: unknown, status = 200) {
  return Response.json(body, { status, headers: noStore });
}
