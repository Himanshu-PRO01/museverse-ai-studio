/**
 * MuseVerse AI Studio - Cloudflare Pages advanced-mode worker.
 * Dashboard direct uploads don't compile functions/, so this _worker.js
 * handles /api/* (Inferway Interactions) and serves static assets.
 * Free path: Workers AI binding named AI. Inferway AI_API_KEY is fallback only.
 */
/**
 * Inferway provider adapter (server-side only).
 * Docs: https://inferway.ai/docs/image
 * Only AI_API_KEY is required; AI_API_BASE_URL defaults to Inferway.
 * Optional override: AI_IMAGE_MODEL.
 * Never put keys in code.
 */
const DEFAULT_BASE_URL = "https://api.inferway.ai/v1";
const IMAGE_MODELS = { Standard: "inferway/image-2.1-uncensored", High: "inferway/image-2.1-uncensored", Ultra: "inferway/image-2.1-uncensored" };
// Only the exact model from Inferway image docs example is trusted.
// Nano Banana orders returned 503 "Video creation is temporarily paused" live.
const ALLOWED_IMAGE_MODELS = new Set(["inferway/image-2.1-uncensored"]);
const TERMINAL = new Set(["succeeded", "failed", "cancelled", "expired", "recovery_required"]);


const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Cached/older frontends may omit the key. Never reject for that: use the
// exact client key when valid (retry stays idempotent), else mint one here.
function resolveIdempotencyKey(request, body) {
  const supplied = request.headers.get("Idempotency-Key") || body?.idempotencyKey || "";
  return UUID_RE.test(supplied) ? supplied : crypto.randomUUID();
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
function resolveBaseUrl(env) {
  const raw = String(env?.AI_API_BASE_URL || "").trim().replace(/^["']|["']$/g, "").trim();
  if (!raw) return { url: DEFAULT_BASE_URL, ignored: false };
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    // Only trust an https Inferway host. Anything else (swapped name/value,
    // missing scheme, typo, another service) is ignored rather than breaking
    // generation; the documented default is used instead.
    if (parsed.protocol !== "https:" || !(host === "inferway.ai" || host.endsWith(".inferway.ai"))) {
      return { url: DEFAULT_BASE_URL, ignored: true };
    }
    if (host === "inferway.ai" || host === "www.inferway.ai") return { url: DEFAULT_BASE_URL, ignored: false };
    let path = parsed.pathname.replace(/\/+$/, "");
    if (!path) path = "/v1";
    if (path.endsWith("/interactions")) path = path.slice(0, -"/interactions".length) || "/v1";
    return { url: `${parsed.origin}${path}`, ignored: false };
  } catch {
    return { url: DEFAULT_BASE_URL, ignored: true };
  }
}
function baseUrl(env) { return resolveBaseUrl(env).url; }
function safeDetail(value, env) {
  let text = typeof value === "string" ? value : "";
  const key = String(env?.AI_API_KEY || "");
  if (key) text = text.split(key).join("[redacted]");
  return text.replace(/Bearer\s+[^\s"']+/gi, "Bearer [redacted]").replace(/\s+/g, " ").trim().slice(0, 300);
}
function fail(message, status = 502, code) { const e = new Error(message); e.publicMessage = message; e.status = status; e.code = code; return e; }
function providerError(status, data, env, rawText = "") {
  const err = data?.error && typeof data.error === "object" ? data.error : {};
  const detail = safeDetail(err.message || data?.message || data?.detail || rawText || "", env);
  const code = safeDetail(err.code || data?.code || "", env);
  if (status === 401 || status === 403) return fail(`Inferway rejected the API key (${status})${detail ? `: ${detail}` : ""}. Check AI_API_KEY in Cloudflare secrets.`, 502, code);
  if (status === 402) return fail(`Inferway needs paid funds/credits for this generation (${status})${detail ? `: ${detail}` : "."}`, 402, code);
  if (status === 503) return fail("Inferway is temporarily unavailable (503). Your exact request is saved — use Retry same request; it will reuse the same Idempotency-Key and will not create a duplicate order.", 503, code);
  if (status === 429) return fail(`Inferway rate limit reached (${status})${detail ? `: ${detail}` : ""}. Wait a bit and try again.`, 429, code);
  return fail(`Inferway rejected the request (${status})${detail ? `: ${detail}` : ". Check model, prompt and account limits."}`, status >= 400 && status < 500 ? status : 502, code);
}
async function api(env, body, extraHeaders = {}) {
  if (!env.AI_API_KEY) throw fail("Provider is not configured yet. Add AI_API_KEY in Cloudflare Pages Settings > Variables and Secrets.", 503);
  let response;
  try {
    response = await fetch(`${baseUrl(env)}/interactions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.AI_API_KEY}`, "Content-Type": "application/json", ...extraHeaders },
      body: JSON.stringify(body),
    });
  } catch (error) {
    const reason = safeDetail(error?.cause?.code || error?.code || error?.name || error?.message || "network error", env);
    const host = new URL(baseUrl(env)).host;
    throw fail(`Could not reach Inferway at ${host}${reason ? ` (${reason})` : ""}. Try again; AI_API_BASE_URL is validated automatically.`, 502);
  }
  const rawText = await response.text().catch(() => "");
  let data = {};
  try { data = rawText ? JSON.parse(rawText) : {}; } catch { data = {}; }
  if (!response.ok) throw providerError(response.status, data, env, rawText);
  return data;
}
function buildPrompt(input) {
  let prompt = input.prompt;
  if (input.negativePrompt) prompt += `\nAvoid: ${input.negativePrompt}`;
  if (input.referenceImage && input.identityLock) prompt += "\nKeep the same fictional character identity, face and appearance as the reference image.";
  return prompt.slice(0, 4000);
}
const CLOUDFLARE_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
function hasCloudflareAI(env) { return Boolean(env?.AI && typeof env.AI.run === "function"); }
function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}
async function cloudflareImageToDataUrl(result) {
  // Workers AI FLUX.1 schnell returns { image: "<base64 JPEG>" }.
  if (result && typeof result.image === "string" && result.image) {
    return result.image.startsWith("data:") ? result.image : `data:image/jpeg;base64,${result.image}`;
  }
  if (result instanceof Uint8Array) return `data:image/jpeg;base64,${bytesToBase64(result)}`;
  if (result instanceof ArrayBuffer) return `data:image/jpeg;base64,${bytesToBase64(new Uint8Array(result))}`;
  if (result && typeof result.arrayBuffer === "function") {
    const bytes = new Uint8Array(await result.arrayBuffer());
    if (bytes.length) return `data:image/jpeg;base64,${bytesToBase64(bytes)}`;
  }
  throw fail("Cloudflare Workers AI returned no image. Retry same request.", 502);
}
async function generateWithCloudflare(env, input, idempotencyKey) {
  const ratioHint = input.aspectRatio ? `\nComposition: ${input.aspectRatio} aspect ratio.` : "";
  const prompt = (buildPrompt(input) + ratioHint).slice(0, 2048);
  let result;
  try {
    result = await env.AI.run(CLOUDFLARE_IMAGE_MODEL, { prompt, steps: 4 });
  } catch (error) {
    const detail = safeDetail(error?.message || error?.name || "", env);
    throw fail(`Cloudflare Workers AI generation failed${detail ? `: ${detail}` : ""}. Your exact request is saved — use Retry same request.`, 502);
  }
  const outputUrl = await cloudflareImageToDataUrl(result);
  return {
    id: `cloudflare-${idempotencyKey}`,
    status: "succeeded",
    terminal: true,
    provider: "cloudflare-workers-ai",
    model: CLOUDFLARE_IMAGE_MODEL,
    outputUrl,
    message: "Generation complete with Cloudflare Workers AI (free daily allowance).",
  };
}
async function generateWithProvider(env, input, idempotencyKey) {
  if (hasCloudflareAI(env)) return generateWithCloudflare(env, input, idempotencyKey);
  // Only documented image models are trusted. A video/unknown AI_IMAGE_MODEL
  // override is ignored: Inferway routes by model + fields, and a video model
  // (or video-only ref_image_* fields) returns "Video creation is paused".
  const requested = String(env.AI_IMAGE_MODEL || "").trim();
  const model = ALLOWED_IMAGE_MODELS.has(requested) ? requested : (IMAGE_MODELS[input.quality] || IMAGE_MODELS.High);
  const body = { op: "create", mode: "background", model, prompt: buildPrompt(input) };
  if (model.startsWith("inferway/image-")) {
    const sizes = { "1:1": [1024, 1024], "3:2": [1024, 768], "4:5": [768, 1024], "9:16": [720, 1280], "16:9": [1280, 720] };
    const [width, height] = sizes[input.aspectRatio] || sizes["9:16"];
    body.width = width; body.height = height;
  } else body.aspect_ratio = input.aspectRatio || "9:16";
  // NOTE: no ref_image_* / first_frame / duration_seconds here. Those are
  // video-only fields in Inferway docs and route the order to video creation.
  // Image docs support text prompt only; reference stays a prompt hint.
  const data = await api(env, body, { "Idempotency-Key": idempotencyKey });
  const id = data.id || data.interaction_id;
  if (!id) throw fail("Inferway accepted the request but returned no job ID.", 502);
  return { id, status: data.state || data.status || "queued", model, outputUrl: null, message: "Image generation started. Checking status automatically..." };
}
async function getGenerationStatus(env, id) {
  if (String(id).startsWith("cloudflare-")) return { id, status: "succeeded", outputUrl: null, terminal: true, provider: "cloudflare-workers-ai", message: "Generation complete." };
  const data = await api(env, { op: "get", interaction_id: id });
  const state = data.state || data.status || "running";
  const outputUrl = data.result?.download_url || data.download_url || null;
  let message = state === "queued" ? (data.queue?.position ? `Queued - position ${data.queue.position}.` : "Queued...")
    : state === "running" ? "Generating..."
    : state === "succeeded" ? "Generation complete."
    : `Generation ${state}.`;
  if (TERMINAL.has(state) && state !== "succeeded" && data.failure?.message) message += ` ${data.failure.message}`;
  return { id, status: state, outputUrl: state === "succeeded" ? outputUrl : null, terminal: TERMINAL.has(state), message };
}
function providerConfigured(env) { return hasCloudflareAI(env) || Boolean(env.AI_API_KEY); }
function providerName(env) { return hasCloudflareAI(env) ? "cloudflare-workers-ai" : "inferway"; }

async function handleGenerate(request, env) {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
  const { prompt, negativePrompt, aspectRatio, quality, referenceImage, identityLock } = body || {};
  const idempotencyKey = resolveIdempotencyKey(request, body);

  if (typeof prompt !== "string" || prompt.trim().length < 3 || prompt.length > 4000) return json({ error: "Enter a prompt between 3 and 4000 characters." }, 400);
  try {
    return json(await generateWithProvider(env, { prompt: prompt.trim(), negativePrompt: String(negativePrompt || "").slice(0, 2000), aspectRatio, quality, referenceImage, identityLock }, idempotencyKey));
  } catch (error) { return json({ error: error?.publicMessage || "Generation failed. Check provider settings." }, error?.status || 502); }
}
async function handleStatus(request, env, url) {
  if (request.method !== "GET") return json({ error: "Use GET." }, 405);
  const id = url.searchParams.get("id");
  if (!id) return json({ error: "Missing job id." }, 400);
  try { return json(await getGenerationStatus(env, id)); }
  catch (error) { return json({ error: error?.publicMessage || "Could not check generation status." }, error?.status || 502); }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      if (request.method !== "GET") return json({ error: "Use GET." }, 405);
      const resolved = resolveBaseUrl(env); return json({ ok: true, providerConfigured: providerConfigured(env), provider: providerName(env), model: hasCloudflareAI(env) ? CLOUDFLARE_IMAGE_MODEL : IMAGE_MODELS.High, workersAiBinding: hasCloudflareAI(env) ? "AI" : null, providerBaseUrl: resolved.url, baseUrlIgnored: resolved.ignored, message: "MuseVerse Cloudflare worker is running" });
    }
    if (url.pathname === "/api/generate") return handleGenerate(request, env);
    if (url.pathname === "/api/status") return handleStatus(request, env, url);
    if (url.pathname.startsWith("/api/")) return json({ error: "Not found." }, 404);
    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404) {
      const type = assetResponse.headers.get("Content-Type") || "";
      if (type.includes("text/html") || type.includes("javascript") || /\.m?js$/i.test(url.pathname)) {
        const headers = new Headers(assetResponse.headers);
        headers.set("Cache-Control", "no-store");
        return new Response(assetResponse.body, { status: assetResponse.status, headers });
      }
      return assetResponse;
    }
    const accept = request.headers.get("Accept") || "";
    const looksLikeFile = /\.[a-z0-9]+$/i.test(url.pathname);
    if (request.method === "GET" && !looksLikeFile && accept.includes("text/html")) {
      const fallback = await env.ASSETS.fetch(new Request(new URL("/index.html", url.origin), request));
      const headers = new Headers(fallback.headers);
      headers.set("Cache-Control", "no-store");
      return new Response(fallback.body, { status: fallback.status, headers });
    }
    return assetResponse;
  },
};
