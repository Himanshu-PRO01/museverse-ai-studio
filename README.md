# MuseVerse AI Studio

Responsive AI image creation workspace with prompt controls, character-reference upload, identity-lock toggle, gallery, and server-side Inferway integration.

## Inferway integration

Image generation uses the Inferway Interactions API (`POST /v1/interactions`, background jobs):

- Create: `op=create`, `mode=background`, `Idempotency-Key` header.
- Poll: `op=get` with `interaction_id` — the app polls `/api/status` automatically (every 5s) until `succeeded`/`failed`/`cancelled`/`expired`.
- Result: `result.download_url` (time-limited; refresh by polling again).
- Reference image: `op=prepare_upload` (`purpose=ref_image`, JPEG/PNG/WebP, max 10 MiB), raw-byte PUT to the returned `upload_url`, then `ref_image_1=<upload_id>` on create.
- Default image models by quality: Standard `google/nano-banana-3-1k`, High `google/nano-banana-3-2k`, Ultra `google/nano-banana-3-4k` (sent with `aspect_ratio`). If `AI_IMAGE_MODEL=inferway/image-2.1-uncensored`, supported `width`/`height` sizes are sent instead.

Docs: https://inferway.ai/docs/image

## Secrets (only one required)

In Cloudflare Pages → project → Settings → Variables and Secrets:

- `AI_API_KEY` — required. Your Inferway API key.
- `AI_API_BASE_URL` — optional, defaults to `https://api.inferway.ai/v1`. A malformed or non-Inferway value is ignored automatically and the default is used; `/api/health` reports `providerBaseUrl` and `baseUrlIgnored` for diagnosis.
- `AI_IMAGE_MODEL` — optional override.

No `AI_IMAGE_ENDPOINT` variable is needed. Never commit `.env` or keys; never paste keys into frontend code, GitHub, or chat.

## Cloudflare Pages deploy

Dashboard direct uploads do not compile `functions/`, so the deploy zip contains the built site plus `_worker.js` at the root, which handles `/api/health`, `/api/generate`, `/api/status` and SPA fallback. `functions/api/` mirrors the same adapter for Git-connected Pages builds.

1. `npm install && npm run build`
2. Zip `dist/` contents + `_worker.js` (this is `museverse-deploy.zip`).
3. Workers & Pages → project → Create deployment → Upload assets.
4. Add `AI_API_KEY` secret, redeploy, verify `/api/health` shows `providerConfigured:true`.

## Run locally

1. Node.js 20+, `npm install`, copy `.env.example` to `.env`, set `AI_API_KEY`.
2. `npm run dev` — Vite client plus Express API on port 8787 (same Inferway adapter).

## Safety

For fictional adult characters and lawful creative content only. No minors, non-consensual intimate imagery, or sexual deepfakes of real people. Add authentication, rate limiting and quotas before public launch.
