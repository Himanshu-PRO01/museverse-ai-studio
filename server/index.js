import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateWithProvider, getGenerationStatus } from "./provider.js";

const app = express();
const port = Number(process.env.PORT || 8787);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use(cors({ origin: process.env.ALLOWED_ORIGIN || true }));
app.use(express.json({ limit: "12mb" }));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    providerConfigured: Boolean(process.env.AI_API_KEY), provider: "inferway",
    message: "MuseVerse server is running"
  });
});

app.post("/api/generate", async (req, res) => {
  try {
    const { mode, prompt, negativePrompt, aspectRatio, quality, referenceImage, identityLock } = req.body || {};
    if (!["image", "video"].includes(mode)) return res.status(400).json({ error: "Mode must be image or video." });
    if (typeof prompt !== "string" || prompt.trim().length < 3 || prompt.length > 4000) {
      return res.status(400).json({ error: "Enter a prompt between 3 and 4000 characters." });
    }
    const result = await generateWithProvider({
      mode, prompt: prompt.trim(), negativePrompt: String(negativePrompt || "").slice(0, 2000),
      aspectRatio, quality, referenceImage, identityLock
    });
    res.json(result);
  } catch (error) {
    console.error("Generation request failed:", error?.message || "Unknown error");
    res.status(error?.status || 502).json({ error: error?.publicMessage || "The provider request failed. Check server logs and provider settings." });
  }
});

app.get("/api/status", async (req, res) => {
  if (!req.query.id) return res.status(400).json({ error: "Missing job id." });
  try { res.json(await getGenerationStatus(String(req.query.id), req.query.mode)); }
  catch (error) { res.status(error?.status || 502).json({ error: error?.publicMessage || "Could not check generation status." }); }
});
const clientDist = path.resolve(__dirname, "../dist");
app.use(express.static(clientDist));
app.get("*", (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
app.listen(port, () => console.log(`MuseVerse server listening on ${port}`));