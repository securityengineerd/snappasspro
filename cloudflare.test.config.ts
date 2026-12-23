import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "snappasspro-test",
    compatibilityDate: "2026-12-22",
    entrypoint: "./tests/worker.ts",
    env: {
      ANALYTICS: bindings.analyticsEngineDataset({
        name: "snappro_events",
      }),
      SHARES_BUCKET: bindings.r2({
        name: "snappasspro-shares-test",
      }),
      SHARES: bindings.durableObject({
        worker: "snappasspro-test",
        exportName: "ShareDurableObject",
      }),
      CREATE_RATE_LIMITER: bindings.rateLimit({
        namespace: "1002",
        simple: {
          limit: 10,
          period: 60,
        },
      }),
      UPLOAD_RATE_LIMITER: bindings.rateLimit({
        namespace: "1003",
        simple: {
          limit: 300,
          period: 60,
        },
      }),
      REVEAL_RATE_LIMITER: bindings.rateLimit({
        namespace: "1001",
        simple: {
          limit: 10,
          period: 60,
        },
      }),
    },
    exports: {
      ShareDurableObject: exports.durableObject({
        storage: "sqlite",
      }),
    },
  },
});
