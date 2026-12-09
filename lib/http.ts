import { NextResponse } from "next/server";

const noStore = { "Cache-Control": "no-store" };

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: noStore });
}

export function jsonOk(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: noStore });
}
