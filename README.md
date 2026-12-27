# MuseVerse AI Studio

A responsive AI image/video creation workspace with prompt controls, character-reference upload, an identity-lock toggle, gallery, and a server-side provider adapter.

## Important: API provider integration

This project is a working UI + secure backend scaffold. **It is not connected to a specific AI provider yet.** Providers use different authentication, payload schemas, model IDs, asynchronous job polling, and output formats. Do not assume the generic adapter matches your provider. Share the provider name or official API docs and adapt `server/provider.js` to its exact contract.

## Run locally

1. Install Node.js 20 or newer.
2. Copy `.env.example` to `.env`.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open the Vite URL printed in the terminal (usually http://localhost:5173).

The API server runs on port 8787.

## Where to put the API key

For local development, put the key in `.env`:

```env
AI_PROVIDER=your-provider
AI_API_KEY=your_secret_key
AI_API_BASE_URL=https://provider-api.example
AI_IMAGE_ENDPOINT=/your/image/endpoint
AI_VIDEO_ENDPOINT=/your/video/endpoint
PORT=8787
```

Never commit `.env`. It is ignored by `.gitignore`. Never paste secrets into frontend React code, GitHub source files, issues, or chat.

For deployment, the GitHub repository should contain source code only. Set the values above in your backend host's **Environment Variables / Secrets** settings (for example Render). GitHub Pages only serves static files and cannot safely run this Express backend or keep a private API key. Deploy the full app to a Node-compatible host, or deploy the frontend to GitHub Pages and the API server separately.

## Deploy options

### Recommended: one Node host (Render, Railway, etc.)
- Push this repository to GitHub.
- Create a Node web service from the repository.
- Build command: `npm install && npm run build`
- Start command: `npm start`
- Add environment variables in the host dashboard.
- Set `ALLOWED_ORIGIN` to your deployed site origin if you want to restrict CORS.

### GitHub Pages
GitHub Pages cannot host this Express API. To use Pages, host the React `dist` output on Pages and deploy the Express API separately. Configure a Vite API base URL/proxy strategy for your separate backend before deploying. Do not put the API key in GitHub Actions frontend build variables because Vite-exposed values become public client-side code.

## Character identity lock

The UI lets you upload a reference image and send it to the backend with `identityLock`. Actual identity consistency requires a provider/model that supports image references, character references, LoRA, or a similar feature. The uploaded image is currently held in browser memory for the current session and is not persisted to cloud storage.

## Safety

Designed for fictional adult characters and lawful creative content. Do not use it to create sexual content involving minors, non-consensual intimate imagery, or sexual deepfakes of real people.

## Production checklist

- Implement the exact provider request and response schema in `server/provider.js`.
- Add provider-specific async job polling/webhooks if required.
- Add authentication, rate limiting, quotas, durable job storage, and private object storage before public launch.
- Add file validation and moderation appropriate to the chosen provider and applicable law.
- Restrict CORS to your frontend origin.
- Add privacy policy and terms before accepting public users.

## Cloudflare Pages deploy

- Build: `npm run build` → `dist/` + `functions/` (Pages Functions mirror the Express API).
- Upload the deploy zip (dist contents + `functions/`) via Workers & Pages → Create → Pages → Upload assets, or connect this repo with build command `npm run build` and output directory `dist`.
- Add secrets in Pages project → Settings → Variables and Secrets: `AI_API_KEY`, `AI_API_BASE_URL`, `AI_IMAGE_ENDPOINT`, `AI_VIDEO_ENDPOINT`. Keys stay server-side in the Function; never commit them.
- `/api/health` reports whether the provider is configured; `/api/generate` returns 503 until secrets are set.
