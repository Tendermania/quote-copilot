// AI layer. Optional: the app works without it (offline brief reader).
// Pick any of: Claude API, any OpenAI-compatible API (OpenAI, Gemini, DeepSeek, Groq, ...),
// a LOCAL model (Ollama / LM Studio / llama.cpp server, no key needed), or your Claude Code login.
import { spawn } from "node:child_process";
import os from "node:os";
import { studio } from "./store.js";

export const PROVIDERS = {
  claude:     { label: "Claude (Anthropic API)", kind: "anthropic", model: "claude-sonnet-5-5", help: "https://console.anthropic.com/settings/keys", needsKey: true },
  openai:     { label: "OpenAI (ChatGPT)", base: "https://api.openai.com/v1", model: "gpt-4o-mini", help: "https://platform.openai.com/api-keys", needsKey: true },
  gemini:     { label: "Google Gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.0-flash", help: "https://aistudio.google.com/apikey", needsKey: true },
  deepseek:   { label: "DeepSeek", base: "https://api.deepseek.com", model: "deepseek-v4-flash", help: "https://platform.deepseek.com/api_keys", needsKey: true, note: "Per DeepSeek's privacy policy, what you send is processed on servers in China." },
  openrouter: { label: "OpenRouter (any model)", base: "https://openrouter.ai/api/v1", model: "openrouter/auto", help: "https://openrouter.ai/keys", needsKey: true },
  groq:       { label: "Groq", base: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile", help: "https://console.groq.com/keys", needsKey: true },
  mistral:    { label: "Mistral", base: "https://api.mistral.ai/v1", model: "mistral-small-latest", help: "https://console.mistral.ai/api-keys", needsKey: true },
  xai:        { label: "xAI (Grok)", base: "https://api.x.ai/v1", model: "grok-3-mini", help: "https://console.x.ai", needsKey: true },
  ollama:     { label: "Ollama (local, free, private)", base: "http://localhost:11434/v1", model: "", local: true, help: "https://ollama.com/download", note: "Runs on your computer. Install Ollama, run `ollama pull llama3.1` (or any model), and pick it here. No key, nothing leaves your machine." },
  lmstudio:   { label: "LM Studio (local)", base: "http://localhost:1234/v1", model: "", local: true, help: "https://lmstudio.ai", note: "Start LM Studio's local server (Developer tab) and load a model." },
  custom:     { label: "Custom OpenAI-compatible endpoint", base: "", model: "", note: "Any server speaking the OpenAI chat API (llama.cpp, vLLM, Together, Azure...). Key optional.", local: true },
};
const ORDER = ["claude", "openai", "gemini", "deepseek", "openrouter", "groq", "mistral", "xai", "ollama", "lmstudio", "custom"];
const envName = (id) => (id === "claude" ? "ANTHROPIC" : id.toUpperCase());

export function cfg(id) {
  const a = studio().ai || {}, P = PROVIDERS[id];
  return {
    id, ...P,
    key: ((a.keys || {})[id] || process.env[`${envName(id)}_API_KEY`] || "").trim(),
    model: (((a.models || {})[id]) || process.env[`${envName(id)}_MODEL`] || P.model || "").trim(),
    base: String(((a.bases || {})[id]) || process.env[`${envName(id)}_BASE_URL`] || P.base || "").replace(/\/$/, ""),
  };
}
const ready = (id) => { const c = cfg(id); return PROVIDERS[id].local ? !!(c.base && c.model) : !!c.key; };

// ---- Claude Code CLI login (no key)
let cliOk = null;
function runCli(args, input, timeout = 130000) {
  return new Promise((resolve, reject) => {
    let out = "", err = "", done = false;
    const p = spawn("claude", args, { shell: process.platform === "win32", cwd: os.tmpdir(), windowsHide: true });
    const t = setTimeout(() => { if (!done) { try { p.kill(); } catch { /* */ } reject(new Error("Claude CLI timed out")); } }, timeout);
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => { done = true; clearTimeout(t); reject(new Error(e.code === "ENOENT" ? "Claude CLI not found" : e.message)); });
    p.on("close", (c) => { done = true; clearTimeout(t); c === 0 ? resolve(out.trim()) : reject(new Error((err || out || "Claude CLI failed").trim().slice(0, 300))); });
    if (input != null) { p.stdin.on("error", () => {}); p.stdin.end(input); }
  });
}
async function cliAvailable() { if (cliOk !== null) return cliOk; try { await runCli(["--version"], null, 8000); cliOk = true; } catch { cliOk = false; } return cliOk; }

export async function status() {
  const choice = (studio().ai || {}).provider || "auto";
  if (cliOk === null) cliAvailable();
  let pick = null;
  if (choice === "cli") pick = cliOk ? { cli: true } : null;
  else if (PROVIDERS[choice]) pick = ready(choice) ? { id: choice } : null;
  else { const id = ORDER.find(ready); pick = id ? { id } : cliOk ? { cli: true } : null; }
  const providers = ORDER.map((id) => { const c = cfg(id); return { id, label: c.label, help: c.help || "", note: c.note || "", local: !!c.local, needsKey: !!c.needsKey, model: c.model, defaultModel: PROVIDERS[id].model || "", base: c.base, hasKey: !!c.key, ready: ready(id) }; });
  const base = { choice, providers, cli: cliOk === true };
  if (!pick) return { ...base, ready: false, label: "", model: "" };
  if (pick.cli) return { ...base, ready: true, label: "Claude Code login", model: "" };
  const c = cfg(pick.id);
  return { ...base, ready: true, id: pick.id, label: c.label, model: c.model, local: !!c.local };
}

/** Look for local model servers (Ollama / LM Studio / a custom endpoint) and list their models. */
export async function detectLocal() {
  const out = [];
  for (const id of ["ollama", "lmstudio", "custom"]) {
    const c = cfg(id);
    if (!c.base) continue;
    try {
      const r = await fetch(`${c.base}/models`, { signal: AbortSignal.timeout(2000), headers: c.key ? { authorization: `Bearer ${c.key}` } : {} });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      const models = (j.data || j.models || []).map((m) => m.id || m.name).filter(Boolean);
      out.push({ id, label: c.label, base: c.base, running: true, models });
    } catch { out.push({ id, label: c.label, base: c.base, running: false, models: [] }); }
  }
  return out;
}

export async function complete({ system, user, maxTokens = 3000, json = false }) {
  const st = await status();
  if (!st.ready) throw new Error("No AI connected. Open Settings > AI: add a key, or point it at a local model (Ollama / LM Studio), or sign in to Claude Code.");
  if (!st.id) return runCli(["-p", "--output-format", "text"], `${system}\n\n---\n\n${user}\n\nRespond with only the requested output. Do not use any tools.`);
  const c = cfg(st.id);
  if (c.kind === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", headers: { "content-type": "application/json", "x-api-key": c.key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: c.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }), signal: AbortSignal.timeout(180000),
    }).catch(() => { throw new Error("Couldn't reach Anthropic. Check your internet connection."); });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message || `Claude request failed (${r.status})`);
    return (j.content || []).map((x) => x.text || "").join("").trim();
  }
  let tokenField = "max_tokens", useJson = json && !c.local;
  for (let attempt = 0; attempt < 3; attempt++) {
    let r;
    try {
      r = await fetch(`${c.base}/chat/completions`, {
        method: "POST", headers: { "content-type": "application/json", ...(c.key ? { authorization: `Bearer ${c.key}` } : {}) },
        body: JSON.stringify({ model: c.model, [tokenField]: maxTokens, messages: [{ role: "system", content: system }, { role: "user", content: user }], ...(useJson ? { response_format: { type: "json_object" } } : {}) }),
        signal: AbortSignal.timeout(c.local ? 600000 : 180000),
      });
    } catch { throw new Error(c.local ? `Couldn't reach ${c.label} at ${c.base}. Is it running?` : `Couldn't reach ${c.label}. Check your internet connection.`); }
    if (r.ok) { const j = await r.json(); const t = j.choices?.[0]?.message?.content; if (!t) throw new Error(`${c.label} returned an empty answer. Try again.`); return String(t).trim(); }
    let msg = ""; try { msg = (await r.json()).error?.message || ""; } catch { /* */ }
    if (/max_completion_tokens/i.test(msg) && tokenField === "max_tokens") { tokenField = "max_completion_tokens"; continue; }
    if (useJson && /response_format|json/i.test(msg)) { useJson = false; continue; }
    throw new Error(`${c.label}: ${msg || r.status}`);
  }
  throw new Error("AI request failed.");
}

export function extractJson(text) {
  const t = String(text).replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try { return JSON.parse(t); } catch { /* fall through */ }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* */ } }
  throw new Error("The AI's answer wasn't valid JSON. Try again, or use a stronger model.");
}

const BRIEF_SYSTEM = `You are an expert producer at a motion-design freelance studio. You read a client's brief and produce a structured scope for a quote.
Return ONLY one JSON object, no prose, with this exact shape:
{
 "client": {"name":"", "company":"", "email":""},
 "project": {"title":"", "summary":"2-3 professional sentences describing what will be made and why", "objectives":"", "audience":"", "usage":"internal|web|social|paid|broadcast|perpetual", "usageTerm":"e.g. 12 months", "deadlineText":"", "deadlineDays": number of days from today or null, "budgetHint": number or 0, "rush": null},
 "deliverables": [{"title":"", "description":"one client-friendly sentence", "qty":1, "days": working days of YOUR time per unit, "complexity":1, "phase":"pre|design|animation|audio|finishing|other", "assumed": true if you inferred it}],
 "assumptions": ["..."], "exclusions": ["..."], "questions": ["questions the designer should ask the client"], "notes": ["private notes for the designer, e.g. client budget hints, red flags"]
}
Rules:
- Break the work into phases or deliverables the way a professional studio would: pre-production (script/storyboard), design (style frames), animation, sound, finishing/exports, plus separate lines for cutdowns, versions, lower thirds, loops, etc.
- Realistic day estimates for one motion designer: 2D animation about 2-3 days per 15s, 3D about 4-6 days per 15s, character animation about 4-5 days per 15s, kinetic type about 1.5 days per 15s; style frames 1-3 days; storyboard 0.5-2 days; sound/mix 0.5-1.5 days; exports 0.5-1 day; each cutdown/aspect version 0.5-1 day.
- Fill blanks sensibly and mark those lines assumed:true. Never invent client names, emails or budgets: leave empty if absent.
- Do not put the client's budget in the summary. Put it in budgetHint and notes.
- Keep wording professional and free of hype.`;

export async function analyzeBrief(text) {
  const raw = await complete({ system: BRIEF_SYSTEM, user: `Today is ${new Date().toISOString().slice(0, 10)}.\n\nCLIENT BRIEF:\n"""\n${text.slice(0, 12000)}\n"""`, maxTokens: 4000, json: true });
  return extractJson(raw);
}

export async function polish({ text, kind = "text", instruction = "" }) {
  const sys = `You edit text inside a professional motion-design quote. Keep facts, numbers, names and meaning exactly. Make it clear, concise, confident and client-friendly. No emojis, no hype. Return only the revised text.${kind === "terms" ? " Keep contract-style wording plain English. Keep any {placeholders} intact." : ""}`;
  return complete({ system: sys, user: `${instruction ? `Instruction: ${instruction}\n\n` : ""}TEXT:\n${text}`, maxTokens: 1200 });
}
