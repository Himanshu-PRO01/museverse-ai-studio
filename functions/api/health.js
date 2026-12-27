import { json, providerBaseUrl, providerConfigured } from "./_provider.js";
export function onRequestGet({ env }) {
  const resolved = providerBaseUrl(env); return json({ ok: true, providerConfigured: providerConfigured(env), provider: "inferway", providerBaseUrl: resolved.url, baseUrlIgnored: resolved.ignored, message: "MuseVerse Cloudflare Pages Function is running" });
}
