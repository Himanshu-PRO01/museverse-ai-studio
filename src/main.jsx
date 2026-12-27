import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Aperture, Image as ImageIcon, Layers, Settings, LockKeyhole,
  Upload, WandSparkles, Download, Clock3, Plus, Menu, X, Sparkles,
  ChevronDown, ShieldCheck, CircleHelp, AlertCircle, CheckCircle2
} from "lucide-react";
import "./styles.css";

function App() {
  const [section, setSection] = useState("create");
  const [prompt, setPrompt] = useState("");
  const [negative, setNegative] = useState("");
  const [ratio, setRatio] = useState("9:16");
  const [quality, setQuality] = useState("High");
  const [lock, setLock] = useState(true);
  const [reference, setReference] = useState("");
  const [referenceName, setReferenceName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState("info");
  const [health, setHealth] = useState(null);
  const [results, setResults] = useState([]);
  const [savedRetry, setSavedRetry] = useState(null);
  const [mobileNav, setMobileNav] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const checkHealth = async () => {
      try {
        const response = await fetch(`/api/health?t=${Date.now()}`, { cache: "no-store", headers: { Accept: "application/json" } });
        const data = await response.json();
        if (!cancelled) setHealth({ ...data, providerConfigured: data.providerConfigured === true || data.providerConfigured === "true" || data.configured === true || data.connected === true });
      } catch { if (!cancelled) setHealth({ ok: false, providerConfigured: false }); }
    };
    checkHealth();
    const timer = setInterval(checkHealth, 30000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const notify = (message, type = "info") => { setNotice(message); setNoticeType(type); };
  const onReference = (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return notify("Please choose an image file.", "error");
    if (file.size > 10 * 1024 * 1024) return notify("Reference image must be smaller than 10 MB.", "error");
    const reader = new FileReader();
    reader.onload = () => { setReference(reader.result); setReferenceName(file.name); };
    reader.readAsDataURL(file);
  };

  async function pollStatus(item) {
    const deadline = Date.now() + 15 * 60 * 1000;
    let current = item;
    while (Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 5000));
      try {
        const response = await fetch(`/api/status?id=${encodeURIComponent(item.id)}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Status check failed.");
        current = { ...current, ...data };
        setResults(old => old.map(r => r.id === item.id ? current : r));
        if (data.status === "succeeded" && data.outputUrl) { notify("Generation complete.", "success"); return; }
        if (data.terminal) { notify(data.message || `Generation ${data.status}.`, "error"); return; }
        notify(data.message || "Generating...", "info");
      } catch (e) { notify(e.message || "Status check failed, retrying...", "error"); }
    }
    notify("Still generating. Do not submit again - check Gallery later.", "info");
  }

  async function submitGeneration(saved) {
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": saved.idempotencyKey },
        body: JSON.stringify({ ...saved.payload, idempotencyKey: saved.idempotencyKey })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Generation failed.");
      setSavedRetry(null);
      const item = { ...data, prompt: saved.payload.prompt, createdAt: new Date().toLocaleString() };
      setResults(old => [item, ...old]);
      notify(data.message || "Generation started.", "success");
      setBusy(false);
      if (item.id && !item.outputUrl) pollStatus(item);
    } catch (e) {
      setSavedRetry(saved);
      notify(e.message || "Could not reach the generation server.", "error");
      setBusy(false);
    }
  }
  async function generate() {
    if (!prompt.trim()) return notify("Write a prompt before generating.", "error");
    const saved = {
      idempotencyKey: crypto.randomUUID(),
      payload: { prompt, negativePrompt: negative, aspectRatio: ratio, quality, referenceImage: reference || undefined, identityLock: lock }
    };
    setSavedRetry(saved);
    await submitGeneration(saved);
  }

  const nav = [
    { id: "create", label: "Create", icon: WandSparkles },
    { id: "models", label: "Model library", icon: Layers },
    { id: "gallery", label: "Gallery", icon: ImageIcon },
    { id: "settings", label: "Settings", icon: Settings }
  ];

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-mark"><Aperture size={21}/></div><div><b>MUSEVERSE</b><span>AI STUDIO</span></div><button className="mobile-close" onClick={() => setMobileNav(false)}><X/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{nav.map(n => <button key={n.id} className={`nav-item ${section === n.id ? "active" : ""}`} onClick={() => {setSection(n.id); setMobileNav(false);}}><n.icon size={18}/>{n.label}{n.id === "gallery" && results.length > 0 && <span className="nav-count">{results.length}</span>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="usage-card"><div className="usage-icon"><Sparkles size={16}/></div><b>Your creative space</b><p>Cloudflare Workers AI free image generation.</p><span className={`status-dot ${health?.providerConfigured ? "online" : ""}`}></span><small>{health?.providerConfigured ? "Provider configured" : "Provider not connected"}</small></div>
        <div className="profile"><div className="avatar">MV</div><div><b>Creator workspace</b><span>Personal studio</span></div><ChevronDown size={16}/></div>
      </div>
    </aside>

    <main className="main">
      <header className="topbar"><button className="mobile-menu" onClick={() => setMobileNav(true)}><Menu/></button><div className="crumb">Workspace <span>/</span> <b>{nav.find(n => n.id === section)?.label}</b></div><div className="top-actions"><span className={`connection ${health?.providerConfigured ? "connected" : ""}`}><i/> {health?.providerConfigured ? "Provider connected" : "Not connected"}</span><button className="icon-btn" title="Settings" onClick={() => setSection("settings")}><Settings size={18}/></button></div></header>

      {section === "create" && <div className="content">
        <section className="hero"><div className="hero-glow"></div><div className="hero-copy"><div className="eyebrow"><span className="eyebrow-dot"></span> YOUR CREATIVE PLAYGROUND</div><h1>Imagine it.<br/><em>Bring it to life.</em></h1><p>A focused studio for creating consistent fictional AI characters and images.</p><div className="hero-meta"><span><ShieldCheck size={15}/> Private by design</span><span><Aperture size={15}/> Creative control</span></div></div><div className="hero-art"><div className="orbit orbit-one"></div><div className="orbit orbit-two"></div><div className="hero-sphere"><Aperture size={72} strokeWidth={1}/></div><div className="float-chip chip-top"><Sparkles size={14}/> Creative mode</div><div className="float-chip chip-bottom"><LockKeyhole size={14}/> Identity lock</div></div></section>

        <div className="section-heading"><div><div className="eyebrow muted">STUDIO WORKSPACE</div><h2>Create something new</h2></div><span className="subtle">01 / GENERATOR</span></div>
        <div className="studio-grid">
          <section className="panel generator-panel">
            <div className="tabs"><button className="selected"><ImageIcon size={17}/> Image</button><span className="beta">AI GENERATION</span></div>
            <div className="field-block"><label>YOUR PROMPT <span>Be descriptive and specific</span></label><textarea value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Describe your fictional adult AI model, the scene, lighting, wardrobe, camera angle and visual style..." rows={5}/><div className="field-foot"><span>{prompt.length}/4000</span><button onClick={() => setPrompt("A fictional adult fashion model in a cinematic editorial photoshoot, soft studio lighting, detailed natural textures, elegant composition.")}><Sparkles size={13}/> Use sample prompt</button></div></div>
            <div className="field-block"><label>NEGATIVE PROMPT <span>Optional</span></label><input value={negative} onChange={e => setNegative(e.target.value)} placeholder="Unwanted elements, artifacts, blur..."/></div>
            <div className="control-grid"><div className="field-block"><label>ASPECT RATIO</label><select value={ratio} onChange={e => setRatio(e.target.value)}><option>9:16</option><option>1:1</option><option>4:5</option><option>3:2</option><option>16:9</option></select></div><div className="field-block"><label>QUALITY</label><select value={quality} onChange={e => setQuality(e.target.value)}><option>Standard</option><option>High</option><option>Ultra</option></select></div></div>
            <div className="reference-box"><div className="reference-head"><div><label>CHARACTER REFERENCE</label><p>Use a reference to help maintain visual consistency.</p></div><label className="switch"><input type="checkbox" checked={lock} onChange={e => setLock(e.target.checked)}/><span></span></label></div><div className="reference-upload">{reference ? <><img src={reference} alt="Character reference"/><div className="ref-info"><b>{referenceName}</b><span>{lock ? "Identity lock enabled" : "Reference only"}</span></div><button className="remove-ref" onClick={() => {setReference("");setReferenceName("");}}>Remove</button></> : <label className="upload-label"><Upload size={18}/><span><b>Upload reference image</b><small>PNG, JPG or WebP · up to 10 MB</small></span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => onReference(e.target.files?.[0])}/></label>}</div><small className="hint">Reference helps prompt wording only; Cloudflare FLUX text-to-image does not take reference-image input.</small></div>
            <button className="generate-btn" onClick={generate} disabled={busy}>{busy ? <><span className="spinner"></span> Sending request...</> : <><WandSparkles size={18}/> Generate image <span>→</span></>}</button>
            <p className="safety-note"><ShieldCheck size={14}/> For fictional adult characters only. No minors or non-consensual intimate imagery.</p>
          </section>

          <section className="panel preview-panel"><div className="panel-title"><div><span className="eyebrow muted">OUTPUT CANVAS</span><h3>Preview</h3></div><span className="preview-status"><i/> {results[0] && !results[0].outputUrl ? String(results[0].status || "GENERATING").toUpperCase() : "READY"}</span></div><div className="preview-canvas">{results[0]?.outputUrl ? <div className="result-preview"><img src={results[0].outputUrl} alt="Generated result"/><a href={results[0].outputUrl} target="_blank" rel="noreferrer" className="download-btn"><Download size={15}/> Open output</a></div> : results[0] ? <><div className="preview-rings"><div><span className="spinner"></span></div></div><b>{results[0].message || "Generating..."}</b><p>Status updates automatically. Job {results[0].id}</p></> : <><div className="preview-rings"><div><Aperture size={43}/></div></div><b>Your next creation starts here</b><p>Your generated image will appear in this space.</p><span className="canvas-tag"><LockKeyhole size={12}/> PRIVATE WORKSPACE</span></>}</div><div className="preview-footer"><div><Clock3 size={15}/> <span>{results.length ? `${results.length} request${results.length > 1 ? "s" : ""} this session` : "No generations yet"}</span></div><span>Output preview</span></div></section>
        </div>
        {savedRetry && !busy && <div className="notice error"><span><AlertCircle size={17}/></span>Exact request saved for safe retry.<button onClick={() => submitGeneration(savedRetry)}>Retry same request</button></div>}
        {notice && <div className={`notice ${noticeType}`}><span>{noticeType === "error" ? <AlertCircle size={17}/> : noticeType === "success" ? <CheckCircle2 size={17}/> : <CircleHelp size={17}/>}</span>{notice}<button onClick={() => setNotice("")}>Dismiss</button></div>}
      </div>}

      {section === "models" && <div className="content simple-page"><div className="eyebrow muted">CHARACTER MANAGEMENT</div><h1>Model library</h1><p className="page-lead">Keep your fictional character references organized in one place.</p><div className="empty-card"><div className="empty-icon"><Layers size={28}/></div><h3>Your model library is waiting</h3><p>Upload a character reference in Create to start building a consistent model workflow. Persistent cloud storage can be added when you choose a backend.</p><button className="secondary-btn" onClick={() => setSection("create")}><Plus size={16}/> Create a model</button></div></div>}

      {section === "gallery" && <div className="content simple-page"><div className="eyebrow muted">YOUR OUTPUTS</div><h1>Gallery</h1><p className="page-lead">Generation requests from this browser session.</p>{results.length ? <div className="gallery-grid">{results.map((r,i)=><article className="gallery-card" key={r.id || i}>{r.outputUrl ? <img src={r.outputUrl} alt="Generated output"/> : <div className="gallery-placeholder"><Aperture size={30}/><span>{r.message || r.status}</span></div>}<div className="gallery-card-info"><b>IMAGE · {r.status}</b><p>{r.prompt}</p><small>{r.createdAt}</small>{r.outputUrl && <a href={r.outputUrl} target="_blank" rel="noreferrer"><Download size={14}/> Open output</a>}</div></article>)}</div> : <div className="empty-card"><div className="empty-icon"><ImageIcon size={28}/></div><h3>No creations yet</h3><p>Your generation history will appear here.</p><button className="secondary-btn" onClick={() => setSection("create")}>Start creating</button></div>}</div>}

      {section === "settings" && <div className="content simple-page"><div className="eyebrow muted">CONFIGURATION</div><h1>Studio settings</h1><p className="page-lead">Connect your AI provider securely through your server environment.</p><div className="settings-card"><div className="settings-icon"><LockKeyhole/></div><div className="settings-copy"><h3>API credentials</h3><p>For safety, this app does not collect or save API keys in the browser. Add a Workers AI binding named AI in Cloudflare Pages Settings &gt; Bindings for free image generation. Inferway AI_API_KEY is only a fallback if the AI binding is missing.</p><div className="env-list"><code>AI binding (Workers AI, free)</code><code>AI_API_KEY (Inferway fallback)</code><code>AI_API_BASE_URL (optional)</code></div><div className="config-status"><span className={`status-dot ${health?.providerConfigured ? "online" : ""}`}></span>{health?.providerConfigured ? "Server reports provider credentials are configured." : "No provider credentials detected by server."}</div></div></div><div className="settings-card"><div className="settings-icon"><CircleHelp/></div><div className="settings-copy"><h3>Cloudflare Workers AI (free)</h3><p>Image generation uses the Workers AI binding AI with FLUX.1 schnell on the free daily allowance, completing synchronously. Without that binding it falls back to Inferway polling.</p><a className="docs-link" href="https://developers.cloudflare.com/workers-ai/models/flux-1-schnell/" target="_blank" rel="noreferrer">Cloudflare FLUX docs</a></div></div></div>}
      <footer className="footer"><span>© 2026 MUSEVERSE AI STUDIO</span><span>CREATE RESPONSIBLY · BUILT FOR IMAGINATION</span></footer>
    </main>
  </div>;
}

createRoot(document.getElementById("root")).render(<App/>);
