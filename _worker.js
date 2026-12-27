/**
 * MuseVerse AI Studio - Cloudflare Pages advanced-mode worker.
 * Dashboard direct uploads don't compile functions/, so this _worker.js
 * handles /api/* (Inferway Interactions) and serves static assets.
 * Only secret required: AI_API_KEY (AI_API_BASE_URL optional).
 */
/**
 * Inferway provider adapter (server-side only).
 * Docs: https://inferway.ai/docs/image and https://inferway.ai/docs/video
 * Only AI_API_KEY is required; AI_API_BASE_URL defaults to Inferway.
 * Optional overrides: AI_IMAGE_MODEL, AI_VIDEO_MODEL, AI_VIDEO_DURATION_SECONDS.
 * Never put keys in code.
 */
const DEFAULT_BASE_URL = "https://api.inferway.ai/v1";
const IMAGE_MODELS = { Standard: "google/nano-banana-3-1k", High: "google/nano-banana-3-2k", Ultra: "google/nano-banana-3-4k" };
const DEFAULT_VIDEO_MODEL = "minimax/h3-2k";
const TERMINAL = new Set(["succeeded", "failed", "cancelled", "expired", "recovery_required"]);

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
function parseDataUrl(value) {
  if (!value) return null;
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(value));
  if (!m) throw fail("Reference image must be a JPEG, PNG or WebP file.", 400);
  const binary = atob(m[2]);
  if (binary.length > 10 * 1024 * 1024) throw fail("Reference image must be 10 MB or smaller.", 400);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { contentType: m[1], bytes };
}
async function uploadReference(env, referenceImage) {
  const parsed = parseDataUrl(referenceImage);
  if (!parsed) return null;
  const ticket = await api(env, { op: "prepare_upload", purpose: "ref_image", content_type: parsed.contentType, content_length: parsed.bytes.length });
  if (!ticket.upload_url) throw fail("Inferway did not return a reference upload URL.", 502);
  const uploadUrl = ticket.upload_url.startsWith("http") ? ticket.upload_url
    : ticket.upload_url.startsWith("/") ? new URL(ticket.upload_url, new URL(baseUrl(env)).origin).href
    : `${baseUrl(env)}/${ticket.upload_url.replace(/^\/+/, "")}`;
  let put;
  try {
    put = await fetch(uploadUrl, { method: "PUT", headers: { Authorization: `Bearer ${env.AI_API_KEY}`, "Content-Type": parsed.contentType }, body: parsed.bytes });
  } catch (error) {
    const reason = safeDetail(error?.cause?.code || error?.code || error?.name || error?.message || "network error", env);
    throw fail(`Could not reach Inferway reference upload${reason ? ` (${reason})` : ""}. Try again.`, 502);
  }
  const receiptText = await put.text().catch(() => "");
  let receipt = {};
  try { receipt = receiptText ? JSON.parse(receiptText) : {}; } catch { receipt = {}; }
  if (!put.ok) throw providerError(put.status, receipt, env, receiptText);
  const uploadId = receipt.upload_id || receipt.id || ticket.upload_id;
  if (!uploadId) throw fail("Inferway reference upload did not return an upload ID.", 502);
  return uploadId;
}
function buildPrompt(input) {
  let prompt = input.prompt;
  if (input.negativePrompt) prompt += `\nAvoid: ${input.negativePrompt}`;
  if (input.referenceImage && input.identityLock) prompt += "\nKeep the same fictional character identity, face and appearance as the reference image.";
  if (input.mode === "video" && input.aspectRatio) prompt += `\nFrame the video in ${input.aspectRatio} aspect ratio.`;
  return prompt.slice(0, 4000);
}
async function generateWithProvider(env, input) {
  const model = input.mode === "image"
    ? (env.AI_IMAGE_MODEL || IMAGE_MODELS[input.quality] || IMAGE_MODELS.High)
    : (env.AI_VIDEO_MODEL || DEFAULT_VIDEO_MODEL);
  const body = { op: "create", mode: "background", model, prompt: buildPrompt(input) };
  if (input.mode === "image") {
    if (model.startsWith("inferway/image-")) {
      const sizes = { "1:1": [1024, 1024], "3:2": [1024, 768], "4:5": [768, 1024], "9:16": [720, 1280], "16:9": [1280, 720] };
      const [width, height] = sizes[input.aspectRatio] || sizes["9:16"];
      body.width = width; body.height = height;
    } else body.aspect_ratio = input.aspectRatio || "9:16";
  } else {
    const duration = Number(env.AI_VIDEO_DURATION_SECONDS || 4);
    body.duration_seconds = Number.isInteger(duration) && duration > 0 ? duration : 4;
  }
  if (input.referenceImage) body.ref_image_1 = await uploadReference(env, input.referenceImage);
  const data = await api(env, body, { "Idempotency-Key": crypto.randomUUID() });
  const id = data.id || data.interaction_id;
  if (!id) throw fail("Inferway accepted the request but returned no job ID.", 502);
  return { id, status: data.state || data.status || "queued", mode: input.mode, model, outputUrl: null, message: `${input.mode === "image" ? "Image" : "Video"} generation started. Checking status automatically...` };
}
async function getGenerationStatus(env, id, mode) {
  const data = await api(env, { op: "get", interaction_id: id });
  const state = data.state || data.status || "running";
  const outputUrl = data.result?.download_url || data.download_url || null;
  let message = state === "queued" ? (data.queue?.position ? `Queued - position ${data.queue.position}.` : "Queued...")
    : state === "running" ? "Generating..."
    : state === "succeeded" ? "Generation complete."
    : `Generation ${state}.`;
  if (TERMINAL.has(state) && state !== "succeeded" && data.failure?.message) message += ` ${data.failure.message}`;
  return { id, status: state, mode: mode || null, outputUrl: state === "succeeded" ? outputUrl : null, terminal: TERMINAL.has(state), message };
}
function providerConfigured(env) { return Boolean(env.AI_API_KEY); }

async function handleGenerate(request, env) {
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
  const { mode, prompt, negativePrompt, aspectRatio, quality, referenceImage, identityLock } = body || {};
  if (!["image", "video"].includes(mode)) return json({ error: "Mode must be image or video." }, 400);
  if (typeof prompt !== "string" || prompt.trim().length < 3 || prompt.length > 4000) return json({ error: "Enter a prompt between 3 and 4000 characters." }, 400);
  try {
    return json(await generateWithProvider(env, { mode, prompt: prompt.trim(), negativePrompt: String(negativePrompt || "").slice(0, 2000), aspectRatio, quality, referenceImage, identityLock }));
  } catch (error) { return json({ error: error?.publicMessage || "Generation failed. Check provider settings." }, error?.status || 502); }
}
async function handleStatus(request, env, url) {
  if (request.method !== "GET") return json({ error: "Use GET." }, 405);
  const id = url.searchParams.get("id");
  if (!id) return json({ error: "Missing job id." }, 400);
  try { return json(await getGenerationStatus(env, id, url.searchParams.get("mode"))); }
  catch (error) { return json({ error: error?.publicMessage || "Could not check generation status." }, error?.status || 502); }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") {
      if (request.method !== "GET") return json({ error: "Use GET." }, 405);
      const resolved = resolveBaseUrl(env); return json({ ok: true, providerConfigured: providerConfigured(env), provider: "inferway", providerBaseUrl: resolved.url, baseUrlIgnored: resolved.ignored, message: "MuseVerse Cloudflare worker is running" });
    }
    if (url.pathname === "/api/generate") return handleGenerate(request, env);
    if (url.pathname === "/api/status") return handleStatus(request, env, url);
    if (url.pathname.startsWith("/api/")) return json({ error: "Not found." }, 404);
    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404) return assetResponse;
    const accept = request.headers.get("Accept") || "";
    const looksLikeFile = /\.[a-z0-9]+$/i.test(url.pathname);
    if (request.method === "GET" && !looksLikeFile && accept.includes("text/html")) {
      return env.ASSETS.fetch(new Request(new URL("/index.html", url.origin), request));
    }
    return assetResponse;
  },
};
