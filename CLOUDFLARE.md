# Deploy Secure Share to Cloudflare Workers (`snappro.app`)

This app runs on Cloudflare Workers with:

- **vinext** for the Next.js 16 App Router UI and route handlers
- **SQLite-backed Durable Objects** (`ShareDurableObject`, one object per share token)
- **R2** for encrypted 8 MB file chunks
- **Workers Rate Limiting** for create, upload, and reveal requests
- **Workers Analytics Engine** for anonymous server-side usage metrics

Do not put share tokens, URL paths, decryption keys, filenames, IP addresses, or secret content in analytics.

Project configuration lives in `cloudflare.config.ts` and is deployed with the Cloudflare CLI (`cf`). Commands below were checked against `cf` 1.3.0 `--help` output.

## Prerequisites

1. A Cloudflare account.
2. The `snappro.app` zone added to Cloudflare DNS (the zone must be active on the account that will own the Worker).
3. Node.js 20+ and npm.
4. `cf` authenticated locally when you are ready to create resources. This repository change does **not** create buckets or deploy.

```bash
npm install
npx cf auth login
npx cf auth whoami
```

## One-time resource setup

Create the R2 bucket that stores encrypted chunks:

```bash
npx cf r2 buckets create --name snappasspro-shares
```

Confirm `cloudflare.config.ts` still binds:

- `SHARES_BUCKET` → `snappasspro-shares`
- `SHARES` → `ShareDurableObject` (`exports.durableObject({ storage: "sqlite" })`, Workers Free plan compatible)
- `CREATE_RATE_LIMITER` → 10 share creations / 60 seconds
- `UPLOAD_RATE_LIMITER` → 300 chunk uploads / 60 seconds
- `REVEAL_RATE_LIMITER` → 10 reveals / 60 seconds
- `ANALYTICS` → dataset `snappro_events`
- custom domains `snappro.app` and `www.snappro.app`

Analytics Engine datasets are created automatically the first time the Worker writes a data point. No separate create command is required.

This Worker currently declares no secrets. If a secret is added later, set it with:

```bash
npx cf workers secrets update SECRET_NAME --worker snappasspro --type secret_text
```

## Build and deploy

```bash
npm install
npm run build:vinext
npx cf deploy --dry-run
npx cf deploy
```

`npm run deploy:vinext` runs `cf deploy`. Deploy only after `snappro.app` is on Cloudflare DNS. `cf deploy` attaches the custom domains declared in `cloudflare.config.ts`.

Local production-like preview (does not deploy):

```bash
npm run build:vinext
npm run start:vinext
```

Local vinext development:

```bash
npm run dev:vinext
```

Generate Worker types after binding changes:

```bash
npm run cf-typegen
```

`npm run cf-typegen` writes `worker-configuration.d.ts` from `cloudflare.config.ts`.

## Tests

`@cloudflare/vitest-plugin` loads `cloudflare.config.ts` through its `config` option, so tests do not need Wrangler or a `wrangler.jsonc` file. The suite uses `cloudflare.test.config.ts` so the test Worker entry stays `tests/worker.ts` instead of the vinext UI handler.

## Architecture notes

- Browsers still encrypt with AES-256-GCM. The key stays in the URL `#fragment` and is never sent to the Worker.
- `POST /api/shares` creates a Durable Object named with the share token (`getByName(token)` / `idFromName(token)`).
- Encrypted chunks are stored at `shares/{token}/{fileIndex}/{chunk}` in R2 and streamed through the Worker so 1 GB files stay within Workers request and memory limits.
- Reveal is atomic inside the Durable Object: the first successful reveal consumes the share; a second reveal returns 404.
- File shares keep a 6-hour download ticket in the same Durable Object.
- Each share object schedules `alarm()` at share or download expiry. The alarm deletes the share's R2 objects and then purges Durable Object storage.

## Query Analytics Engine

Create an API token with **Account Analytics Read**, then query the `snappro_events` dataset.

Data point layout:

| Field | Meaning |
| --- | --- |
| `index1` / `blob1` | Event name: `share_created`, `share_completed`, `share_revealed`, `share_expired_cleaned`, `file_downloaded` |
| `blob2` | Share type: `text` or `file` |
| `blob3` | TTL bucket: `1h`, `1d`, `1w`, or `unknown` |
| `blob4` | Approximate size bucket: `none`, `lt_1mb`, `lt_10mb`, `lt_100mb`, `lt_1gb` |
| `blob5` | Coarse country code from `request.cf.country`, or `unknown` |
| `double1` | File count |

Example: event counts for the last 7 days, accounting for sampling:

```sql
SELECT
  blob1 AS event,
  blob2 AS share_type,
  SUM(_sample_interval) AS events
FROM snappro_events
WHERE timestamp > NOW() - INTERVAL '7' DAY
GROUP BY event, share_type
ORDER BY events DESC
```

```bash
curl "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/analytics_engine/sql" \
  --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  --data "SELECT blob1 AS event, blob2 AS share_type, SUM(_sample_interval) AS events FROM snappro_events WHERE timestamp > NOW() - INTERVAL '7' DAY GROUP BY event, share_type ORDER BY events DESC"
```

## Evaluation: vinext vs OpenNext

This repository uses **vinext**. `npx vinext check` reported 100% compatibility for this App Router app (`next/font`, `next/script`, route handlers, Tailwind). vinext exposes Durable Object and R2 bindings through `cloudflare:workers`. SQLite Durable Object storage is declared in `cloudflare.config.ts` with `exports.durableObject({ storage: "sqlite" })`.

Production CSP drops `'unsafe-eval'`. The theme bootstrap is served from `/theme.js`. `'unsafe-inline'` remains on `script-src` because vinext injects per-request inline bootstrap scripts whose contents are not stable enough to hash.
