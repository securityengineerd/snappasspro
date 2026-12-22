import handler from "vinext/server/fetch-handler";

import { withNoStore } from "../lib/http";

export { ShareDurableObject } from "../durable-objects/share";

const worker = {
  async fetch(request: Request, env: CloudflareEnv, ctx: ExecutionContext) {
    const response = await handler.fetch(request, env, ctx);
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/") || pathname.startsWith("/s/")) {
      return withNoStore(response);
    }
    const headers = new Headers(response.headers);
    headers.set("Referrer-Policy", "no-referrer");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};

export default worker;
