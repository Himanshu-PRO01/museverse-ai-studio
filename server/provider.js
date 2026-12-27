/**
 * Provider adapter boundary.
 *
 * Different AI services use different request schemas, auth headers, job polling,
 * and output formats. Do not guess these details. Once you identify your provider,
 * implement this adapter from its official API documentation.
 *
 * Required environment variables:
 * AI_API_KEY, AI_API_BASE_URL
 * Optional endpoint paths: AI_IMAGE_ENDPOINT, AI_VIDEO_ENDPOINT
 */
export async function generateWithProvider(input) {
  const endpoint = input.mode === "image"
    ? process.env.AI_IMAGE_ENDPOINT
    : process.env.AI_VIDEO_ENDPOINT;

  if (!endpoint) {
    const error = new Error("Provider endpoint is not configured.");
    error.publicMessage = `Set ${input.mode === "image" ? "AI_IMAGE_ENDPOINT" : "AI_VIDEO_ENDPOINT"} after choosing your provider.`;
    throw error;
  }

  // Generic JSON adapter placeholder. Adjust body, headers, async job handling,
  // and response parsing to match your provider's official API.
  const url = new URL(endpoint, process.env.AI_API_BASE_URL);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.AI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      prompt: input.prompt,
      negative_prompt: input.negativePrompt,
      aspect_ratio: input.aspectRatio,
      quality: input.quality,
      reference_image: input.referenceImage || undefined,
      identity_lock: input.identityLock
    })
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    const error = new Error(`Provider returned ${response.status}: ${detail.slice(0, 300)}`);
    error.publicMessage = `Provider rejected the request (${response.status}). Check its API schema, model access, and account limits.`;
    throw error;
  }

  const data = await response.json();
  // Normalize your provider's response to { id, status, outputUrl, message }.
  return {
    id: data.id || data.job_id || `job-${Date.now()}`,
    status: data.status || "submitted",
    outputUrl: data.output_url || data.url || data.image_url || data.video_url || null,
    message: data.message || "Request accepted. If your provider uses asynchronous jobs, add polling here."
  };
}