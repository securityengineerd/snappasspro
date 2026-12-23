import path from "node:path";
import { fileURLToPath } from "node:url";

import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    cloudflareTest({
      // @cloudflare/vitest-plugin loads cloudflare.config.ts through `config`.
      // Tests use a dedicated Worker entry so they do not boot the vinext UI handler.
      config: "./cloudflare.test.config.ts",
    }),
  ],
  resolve: {
    alias: {
      "@": root,
    },
  },
});
