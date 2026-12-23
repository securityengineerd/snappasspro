import handler from "vinext/server/fetch-handler";

import { withNoStore } from "../lib/http";
import { canonicalHostRedirect, withNoindex } from "../lib/seo";

export { ShareDurableObject } from "../durable-objects/share";

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);

    const redirect = canonicalHostRedirect(url);
    if (redirect) return redirect;

    const response = await handler.fetch(request, env, ctx);
    const { pathname } = url;
    if (pathname.startsWith("/api/") || pathname.startsWith("/s/")) {
      return withNoindex(withNoStore(response), url);
    }
    const headers = new Headers(response.headers);
    headers.set("Referrer-Policy", "no-referrer");
    return withNoindex(
      new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      }),
      url,
    );
  },
};

export default worker;
