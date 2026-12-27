import { generateWithProvider, json } from "./_provider.js";

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }
  const { prompt, negativePrompt, aspectRatio, quality, referenceImage, identityLock } = body || {};
  const idempotencyKey = request.headers.get("Idempotency-Key") || body?.idempotencyKey || "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) return json({ error: "Missing or invalid Idempotency-Key. Start a new generation." }, 400);
  if (typeof prompt !== "string" || prompt.trim().length < 3 || prompt.length > 4000) {
    return json({ error: "Enter a prompt between 3 and 4000 characters." }, 400);
  }
  try {
    const result = await generateWithProvider(env, {
      prompt: prompt.trim(),
      negativePrompt: String(negativePrompt || "").slice(0, 2000),
      aspectRatio,
      quality,
      referenceImage,
      identityLock,
    }, idempotencyKey);
    return json(result);
  } catch (error) {
    return json(
      { error: error?.publicMessage || "The provider request failed. Check provider settings." },
      error?.status || 502
    );
  }
}

export function onRequestGet() {
  return json({ error: "Use POST." }, 405);
}
