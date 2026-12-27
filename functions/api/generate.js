import { generateWithProvider, json, resolveIdempotencyKey } from "./_provider.js";

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }
  const { prompt, negativePrompt, aspectRatio, quality, referenceImage, identityLock } = body || {};
  const idempotencyKey = resolveIdempotencyKey(request, body);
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
