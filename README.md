# Secure Share

A Snappass-inspired web application for one-time, zero-knowledge sharing of credentials, credit card details, and files.

## Features

- **Zero-knowledge encryption** — Data is encrypted in the browser with AES-256-GCM before upload. The decryption key lives in the URL fragment (`#key`) and is never sent to the server.
- **One-time reveal** — Recipients must click "Reveal secret" to fetch content. The link works once. File downloads stay available for 6 hours after that.
- **Notes and files** — A secret note, up to 10 files, or both. Files can total 1 GB.
- **TTL expiry** — Unopened links expire after 1 hour, 1 day, or 1 week. After a file share is opened, the files can be downloaded for 6 hours.

## Cloudflare Workers (`snappro.app`)

Production is designed to run on Cloudflare Workers with SQLite Durable Objects and R2. See [CLOUDFLARE.md](./CLOUDFLARE.md) for `cf` CLI bucket creation, deploy commands, and Analytics Engine queries.

```bash
npm install
npm run dev:vinext
```

Open [http://localhost:3001](http://localhost:3001).

```bash
npm run typecheck
npm test
npm run build:vinext
```

Create the R2 bucket and deploy only after `snappro.app` is on Cloudflare DNS:

```bash
npx cf auth login
npx cf r2 buckets create --name snappasspro-shares
npm run build:vinext
npx cf deploy --dry-run
npx cf deploy
```

## Legacy Docker

The Docker stack remains in the tree for the previous Redis + local-disk layout. New development should use the Workers path above.

## Security model

1. Sender's browser generates a random AES-256-GCM key and encrypts the note with AAD `snappro|v2|note`.
2. Each file is encrypted in 8 MB chunks (12-byte IV plus ciphertext) with AAD `snappro|v2|chunk|{fileIndex}|{chunkIndex}|{chunkCount}`. Only ciphertext is uploaded. File names stay inside the encrypted note; the server stores sizes so it can enforce the 10-file, 1 GB limit. File uploads also require the one-time `X-Upload-Secret` returned at creation.
3. The share link is `{origin}/s/{token}#{key}` — the fragment is not sent to the server per RFC 3986.
4. The recipient page checks that the fragment is a 32-byte key before calling reveal, so a truncated link does not burn the share.
5. Recipient clicks reveal → the server returns the encrypted note once and deletes the share record. File ciphertext is streamed with a short-lived download ticket and removed after 6 hours.
6. Recipient's browser decrypts locally using the key from the URL fragment, then clears the fragment from the address bar.

Anonymous usage metrics are written on the server to Workers Analytics Engine. They never include share tokens, URL paths, keys, filenames, IPs, cookies, or secret content.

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
