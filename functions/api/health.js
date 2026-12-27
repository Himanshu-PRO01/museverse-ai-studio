import { json, providerConfigured } from "./_provider.js";
export function onRequestGet({ env }) {
  return json({ ok: true, providerConfigured: providerConfigured(env), provider: "inferway", message: "MuseVerse Cloudflare Pages Function is running" });
}
