import { json, providerBaseUrl, providerConfigured, providerModel, providerName } from "./_provider.js";
export function onRequestGet({ env }) {
  const resolved = providerBaseUrl(env); const provider = providerName(env);
  return json({ ok: true, providerConfigured: providerConfigured(env), provider, model: providerModel(env), workersAiBinding: provider === "cloudflare-workers-ai" ? "AI" : null, providerBaseUrl: resolved.url, baseUrlIgnored: resolved.ignored, message: "MuseVerse Cloudflare Pages Function is running" });
}
