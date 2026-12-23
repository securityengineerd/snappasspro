import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "snappasspro",
    compatibilityDate: "2026-12-22",
    entrypoint: "./worker/index.ts",
    workersDev: true,
    observability: {
      enabled: true,
      logs: {
        enabled: true,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.05,
      },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    domains: ["snappro.app", "www.snappro.app"],
    env: {
      ANALYTICS: bindings.analyticsEngineDataset({
        name: "snappro_events",
      }),
      SHARES_BUCKET: bindings.r2({
        name: "snappasspro-shares",
      }),
      // Keep the SHARES binding: application code reads env.SHARES.
      SHARES: bindings.durableObject({
        worker: "snappasspro",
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
      ASSETS: bindings.assets(),
    },
    exports: {
      ShareDurableObject: exports.durableObject({
        storage: "sqlite",
      }),
    },
  },
});
