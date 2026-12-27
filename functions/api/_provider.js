/**
 * Cloudflare Pages provider adapter (server-side only).
 * Secrets come from Pages env: AI_API_KEY, AI_API_BASE_URL,
 * AI_IMAGE_ENDPOINT, AI_VIDEO_ENDPOINT. Never put keys in code.
 * Generic JSON adapter mirroring server/provider.js — adjust body,
 * headers, async job handling and response parsing to the chosen
 * provider's official API docs.
 */
export async function generateWithProvider(env, input) {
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

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
