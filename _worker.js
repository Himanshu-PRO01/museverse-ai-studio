/**
 * MuseVerse AI Studio — Cloudflare Pages advanced-mode worker.
 * Dashboard direct uploads don't compile functions/, so this single
 * _worker.js at the deploy root handles /api/* and serves static
 * assets via env.ASSETS with SPA fallback.
 * Secrets come from Pages env only: AI_API_KEY, AI_API_BASE_URL,
 * AI_IMAGE_ENDPOINT, AI_VIDEO_ENDPOINT. Never put keys in code.
 */

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function generateWithProvider(env, input) {
  const endpoint = input.mode === "image" ? env.AI_IMAGE_ENDPOINT : env.AI_VIDEO_ENDPOINT;
  if (!endpoint) {
    const error = new Error("Provider endpoint is not configured.");
    error.publicMessage = `Set ${input.mode === "image" ? "AI_IMAGE_ENDPOINT" : "AI_VIDEO_ENDPOINT"} in Cloudflare Pages secrets after choosing your provider.`;
    error.status = 503;
    throw error;
  }
  const url = new URL(endpoint, env.AI_API_BASE_URL);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.AI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt: input.prompt,
      negative_prompt: input.negativePrompt,
      aspect_ratio: input.aspectRatio,
      quality: input.quality,
      reference_image: input.referenceImage || undefined,
      identity_lock: input.identityLock,
    }),
  });
  if (!response.ok) {
    await response.text().catch(() => "");
    const error = new Error(`Provider returned ${response.status}`);
    error.publicMessage = `Provider rejected the request (${response.status}). Check its API schema, model access, and account limits.`;
    error.status = 502;
    throw error;
  }
  const data = await response.json().catch(() => ({}));
  return {
    id: data.id || data.job_id || `job-${Date.now()}`,
    status: data.status || "submitted",
    outputUrl: data.output_url || data.url || data.image_url || data.video_url || null,
    message: data.message || "Request accepted. If your provider uses asynchronous jobs, add polling here.",
  };
}

async function handleGenerate(request, env) {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }
  const { mode, prompt, negativePrompt, aspectRatio, quality, referenceImage, identityLock } = body || {};
  if (!["image", "video"].includes(mode)) return json({ error: "Mode must be image or video." }, 400);
  if (typeof prompt !== "string" || prompt.trim().length < 3 || prompt.length > 4000) {
    return json({ error: "Enter a prompt between 3 and 4000 characters." }, 400);
  }
  if (!env.AI_API_KEY || !env.AI_API_BASE_URL) {
    return json(
      { error: "Provider is not configured yet. Add AI_API_KEY and AI_API_BASE_URL in Cloudflare Pages Settings → Variables and Secrets." },
      503
    );
  }
  try {
    const result = await generateWithProvider(env, {
      mode,
      prompt: prompt.trim(),
      negativePrompt: String(negativePrompt || "").slice(0, 2000),
      aspectRatio,
      quality,
      referenceImage,
      identityLock,
    });
    return json(result);
  } catch (error) {
    return json(
      { error: error?.publicMessage || "The provider request failed. Check provider settings." },
      error?.status || 502
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") return json({ error: "Use GET." }, 405);
      return json({
        ok: true,
        providerConfigured: Boolean(env.AI_API_KEY && env.AI_API_BASE_URL),
        message: "MuseVerse Cloudflare worker is running",
      });
    }
    if (url.pathname === "/api/generate") return handleGenerate(request, env);
    if (url.pathname.startsWith("/api/")) return json({ error: "Not found." }, 404);

    // Static assets, with SPA fallback for client-side routes.
    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404) return assetResponse;
    const accept = request.headers.get("Accept") || "";
    const looksLikeFile = /\.[a-z0-9]+$/i.test(url.pathname);
    if (request.method === "GET" && !looksLikeFile && accept.includes("text/html")) {
      const indexUrl = new URL("/index.html", url.origin);
      return env.ASSETS.fetch(new Request(indexUrl, request));
    }
    return assetResponse;
  },
};
