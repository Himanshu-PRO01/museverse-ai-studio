import { generateWithProvider, json } from "./_provider.js";

export async function onRequestPost({ request, env }) {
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

export function onRequestGet() {
  return json({ error: "Use POST." }, 405);
}
