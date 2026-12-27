import { getGenerationStatus, json } from "./_provider.js";
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) return json({ error: "Missing job id." }, 400);
  try { return json(await getGenerationStatus(env, id, url.searchParams.get("mode"))); }
  catch (error) { return json({ error: error?.publicMessage || "Could not check generation status." }, error?.status || 502); }
}
