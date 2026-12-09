# Secure Share

A Snappass-inspired web application for one-time, zero-knowledge sharing of credentials, credit card details, and files.

## Features

- **Zero-knowledge encryption** — Data is encrypted in the browser with AES-256-GCM before upload. The decryption key lives in the URL fragment (`#key`) and is never sent to the server.
- **One-time reveal** — Recipients must click "Reveal secret" to fetch content. The link works once. File downloads stay available for 6 hours after that.
- **Notes and files** — A secret note, up to 10 files, or both. Files can total 1 GB.
- **TTL expiry** — Unopened links expire after 1 hour, 1 day, or 1 week. After a file share is opened, the files can be downloaded for 6 hours.

## Quick start

### Prerequisites

- Node.js 20+
- Redis (local or via Docker)

### Local development

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Docker

The Docker stack runs the app, Redis, and an HAProxy TLS proxy. Before starting it:

1. Set `APP_HOSTNAME` in `.env.local` to the public hostname you serve from (for example `snappass.example.com`). HAProxy only answers requests for that `Host` header and returns `421` for anything else.
2. Put your certificate and private key at `certs/server.pem` and `certs/server-key.pem` (the `certs/` folder is git-ignored).
3. Start the stack, passing `.env.local` so Compose can read `APP_HOSTNAME`:

```bash
docker compose --env-file .env.local up --build -d
```

If `APP_HOSTNAME` is missing, Compose stops with an error instead of starting. Use the same `--env-file .env.local` flag on later `docker compose` commands that change or recreate services (or `export COMPOSE_ENV_FILES=.env.local` once per shell).

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `REDIS_URL` | — | Redis connection URL (overrides host/port) |
| `REDIS_HOST` | `localhost` | Redis host |
| `REDIS_PORT` | `6379` | Redis port |
| `REDIS_DB` | `0` | Redis database number |
| `STORAGE_DIR` | `./storage` | Directory for encrypted file blobs |
| `APP_URL` | — | Public app URL (optional) |
| `APP_HOSTNAME` | — | Docker only: public hostname HAProxy serves, no scheme or port (required by `docker-compose.yml`) |

## Security model

1. Sender's browser generates a random AES-256-GCM key and encrypts the note.
2. Each file is encrypted in 8 MB chunks (12-byte IV plus ciphertext). Only ciphertext is uploaded. File names stay inside the encrypted note; the server stores sizes so it can enforce the 10-file, 1 GB limit.
3. The share link is `{origin}/s/{token}#{key}` — the fragment is not sent to the server per RFC 3986.
4. Recipient clicks reveal → the server returns the encrypted note once and deletes the share record. File ciphertext is streamed with a short-lived download ticket and removed after 6 hours.
5. Recipient's browser decrypts locally using the key from the URL fragment.

## API

### `POST /api/shares`

Create a note. JSON body: `type` (`note`), `ciphertext`, `iv`, `ttl`, and optional `files` (`[{ "size": number }]`, at most 10 files totaling 1 GB). A share with files stays incomplete until every chunk is stored.

### `PUT /api/shares/:token/files/:index/chunks/:chunk`

Upload one encrypted chunk as `application/octet-stream`. The body is a 12-byte IV followed by AES-256-GCM ciphertext for at most 8 MB of plaintext.

### `POST /api/shares/:token/complete`

Mark an upload ready once every chunk is present. The share link is only shown after this succeeds.

### `DELETE /api/shares/:token`

Discard an in-progress upload and its chunks.

### `POST /api/shares/:token/reveal`

Return the encrypted note and burn the one-time link. File shares also return `downloadTicket` and the byte size of each file.

### `GET /api/shares/:token/files/:index`

Stream one encrypted file. Send the ticket in the `X-Download-Ticket` header. The browser decrypts the stream locally.

## Disclaimer

This tool is for secure one-time handoff of sensitive information. It is not a password manager or payment processor. Use responsibly and only share with intended recipients.
