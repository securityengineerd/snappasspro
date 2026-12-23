import { describe, expect, it } from "vitest";

import {
  canonicalHostRedirect,
  shouldNoindex,
  withNoindex,
} from "../lib/seo";

describe("www to apex canonical redirect", () => {
  it("301-redirects www.snappro.app to https://snappro.app, keeping path and query", () => {
    const response = canonicalHostRedirect(
      new URL("https://www.snappro.app/s/abc123?x=1&y=two"),
    );
    expect(response).not.toBeNull();
    expect(response?.status).toBe(301);
    expect(response?.headers.get("Location")).toBe("https://snappro.app/s/abc123?x=1&y=two");
  });

  it("redirects the www homepage and upgrades http to https", () => {
    expect(canonicalHostRedirect(new URL("https://www.snappro.app/"))?.headers.get("Location")).toBe(
      "https://snappro.app/",
    );
    expect(canonicalHostRedirect(new URL("http://www.snappro.app/robots.txt"))?.headers.get("Location")).toBe(
      "https://snappro.app/robots.txt",
    );
  });

  it("does not redirect the apex, workers.dev, or look-alike hosts", () => {
    expect(canonicalHostRedirect(new URL("https://snappro.app/"))).toBeNull();
    expect(canonicalHostRedirect(new URL("https://snappasspro.joshua-a-marcum.workers.dev/"))).toBeNull();
    expect(canonicalHostRedirect(new URL("https://www.snappro.app.example.com/"))).toBeNull();
  });
});

describe("X-Robots-Tag noindex", () => {
  it("flags workers.dev hosts and /s/* share links", () => {
    expect(shouldNoindex(new URL("https://snappasspro.joshua-a-marcum.workers.dev/"))).toBe(true);
    expect(shouldNoindex(new URL("https://snappro.app/s/abc123"))).toBe(true);
    expect(shouldNoindex(new URL("https://snappro.app/s/abc123/extra"))).toBe(true);
  });

  it("leaves the apex homepage and other pages indexable", () => {
    expect(shouldNoindex(new URL("https://snappro.app/"))).toBe(false);
    expect(shouldNoindex(new URL("https://snappro.app/robots.txt"))).toBe(false);
    expect(shouldNoindex(new URL("https://snappro.app/sitemap.xml"))).toBe(false);
  });

  it("adds the header only when required and preserves status and body", async () => {
    const share = withNoindex(
      new Response("share", { status: 200, headers: { "Cache-Control": "no-store" } }),
      new URL("https://snappro.app/s/abc123"),
    );
    expect(share.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(share.headers.get("Cache-Control")).toBe("no-store");
    expect(await share.text()).toBe("share");

    const missing = withNoindex(new Response("gone", { status: 404 }), new URL("https://snappro.app/s/zzz"));
    expect(missing.status).toBe(404);
    expect(missing.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");

    const home = withNoindex(new Response("home"), new URL("https://snappro.app/"));
    expect(home.headers.get("X-Robots-Tag")).toBeNull();
  });
});
