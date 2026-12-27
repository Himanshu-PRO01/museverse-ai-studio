import { json } from "./_provider.js";

export function onRequestGet({ env }) {
  return json({
    ok: true,
    providerConfigured: Boolean(env.AI_API_KEY && env.AI_API_BASE_URL),
    message: "MuseVerse Cloudflare Pages Function is running",
  });
}
