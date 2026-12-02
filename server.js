// Quote Copilot: local HTTP server + JSON API (no framework). Listens on 127.0.0.1 only.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { ROOT, studio, saveStudio, quotes, nextQuoteNumber } from "./lib/store.js";
import { parseBrief, normalizeDraft, defaultAddOns, uid } from "./lib/brief.js";
import { priceAll, priceQuote, goalTarget, suggestLevel, baseDayRate, LEVELS, USAGE, PHASES } from "./lib/pricing.js";
import { renderQuotePdf } from "./lib/pdf.js";
import * as ai from "./lib/ai.js";
import { importBrand } from "./lib/site.js";
import { IS_SEA, embedded } from "./lib/paths.js";
import { spawn } from "node:child_process";

const PORT = +process.env.PORT || 5421;
const PUB = path.join(ROOT, "public");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

const mask = (k) => (k ? (k.length > 10 ? `${k.slice(0, 4)}••••${k.slice(-4)}` : "••••") : "");
const publicStudio = () => {
  const s = studio();
  return { ...s, ai: { ...s.ai, keys: Object.fromEntries(Object.entries(s.ai.keys || {}).map(([k, v]) => [k, mask(v)])) } };
};
const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
const readBody = (req, limit = 8_000_000) => new Promise((resolve, reject) => {
  let n = 0; const chunks = [];
  req.on("data", (c) => { n += c.length; if (n > limit) { reject(new Error("Request too large")); req.destroy(); } else chunks.push(c); });
  req.on("end", () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch { reject(new Error("Bad JSON")); } });
  req.on("error", reject);
});

/** A new quote draft from a brief (offline or via AI), with studio defaults applied. */
async function draftFromBrief(text, useAi) {
  let raw, usedAi = false, aiError = "";
  if (useAi) {
    try { raw = await ai.analyzeBrief(text); raw.source = "ai"; usedAi = true; } catch (e) { aiError = e.message; }
  }
  if (!raw) raw = parseBrief(text);
  const offline = parseBrief(text);
  if (usedAi) { // fill anything the AI left blank from the offline pass
    raw.client = { ...offline.client, ...Object.fromEntries(Object.entries(raw.client || {}).filter(([, v]) => v)) };
    if (!raw.deliverables?.length) raw.deliverables = offline.deliverables;
    if (raw.project?.deadlineDays == null) { raw.project = { ...raw.project, deadlineDays: offline.project.deadlineDays, deadlineText: raw.project?.deadlineText || offline.project.deadlineText }; }
  }
  raw.brief = text;
  const d = normalizeDraft(raw);
  const s = studio();
  d.addOns = defaultAddOns(s);
  d.tier = null; d.date = new Date().toISOString().slice(0, 10);
  d.terms = {}; d.sections = {}; d.text = {}; d.tierOverrides = {};
  d.discountPct = 0; d.fitGoal = false; d.allowBelowFloor = false;
  return { draft: d, usedAi, aiError };
}

async function api(req, res, url) {
  const m = req.method, p = url.pathname;
  if (m === "GET" && p === "/api/status") {
    const s = studio();
    return json(res, 200, { studio: publicStudio(), ai: await ai.status(), meta: { LEVELS, USAGE, PHASES }, goal: goalTarget(s), baseRate: baseDayRate(s), quotes: quotes.list().length });
  }
  if (p === "/api/studio") {
    if (m === "GET") return json(res, 200, publicStudio());
    if (m === "PUT") {
      const b = await readBody(req);
      if (b.ai?.keys) for (const k of Object.keys(b.ai.keys)) if (String(b.ai.keys[k]).includes("••")) delete b.ai.keys[k];
      if (b.brand?.logo && !/^data:image\/(png|jpe?g);base64,/.test(b.brand.logo) && b.brand.logo !== "") delete b.brand.logo;
      saveStudio(b);
      return json(res, 200, publicStudio());
    }
  }
  if (m === "POST" && p === "/api/brand/import") { const b = await readBody(req); return json(res, 200, await importBrand(String(b.url || ""))); }
  if (m === "POST" && p === "/api/brief/analyze") {
    const b = await readBody(req);
    const text = String(b.text || "").trim();
    if (text.length < 15) return json(res, 400, { error: "Paste a bit more of the brief first." });
    const r = await draftFromBrief(text, b.useAi !== false);
    return json(res, 200, { ...r, priced: priceAll(r.draft, studio()), suggestedLevel: suggestLevel(studio().experience.years) });
  }
  if (m === "POST" && p === "/api/price") {
    const b = await readBody(req); const s = { ...studio(), ...(b.studioOverride || {}) };
    const d = { ...normalizeDraft(b.draft), tier: b.draft.tier, tierOverrides: b.draft.tierOverrides, fitGoal: b.draft.fitGoal, goal: b.draft.goal, discountPct: b.draft.discountPct, discountLabel: b.draft.discountLabel, allowBelowFloor: b.draft.allowBelowFloor, taxPct: b.draft.taxPct, terms: b.draft.terms };
    return json(res, 200, { priced: priceAll(d, s), goal: goalTarget(s, d) });
  }
  if (m === "POST" && p === "/api/pdf") {
    const b = await readBody(req);
    const d = { ...b.draft, ...normalizeDraft(b.draft), tier: b.draft.tier, tierOverrides: b.draft.tierOverrides, fitGoal: b.draft.fitGoal, goal: b.draft.goal, discountPct: b.draft.discountPct, discountLabel: b.draft.discountLabel, allowBelowFloor: b.draft.allowBelowFloor, taxPct: b.draft.taxPct, terms: b.draft.terms, sections: b.draft.sections, text: b.draft.text, customTerms: b.draft.customTerms, number: b.draft.number, date: b.draft.date, validDays: b.draft.validDays, showDays: b.draft.showDays };
    if (!["low", "mid", "high"].includes(d.tier)) return json(res, 400, { error: "Choose a price tier (low, mid or high) before generating the PDF." });
    const buf = await renderQuotePdf(d, studio(), { watermark: b.preview ? "PREVIEW" : "" });
    const fname = `${(d.number || "quote").replace(/[^\w.-]+/g, "_")}_${(d.client.company || d.client.name || "client").replace(/[^\w.-]+/g, "_")}.pdf`;
    res.writeHead(200, { "content-type": "application/pdf", "content-disposition": `${b.download ? "attachment" : "inline"}; filename="${fname}"`, "cache-control": "no-store" });
    return res.end(buf);
  }
  if (p === "/api/quotes" && m === "GET") return json(res, 200, quotes.list().map((q) => ({ id: q.id, number: q.draft.number, title: q.draft.project.title, client: q.draft.client.company || q.draft.client.name, tier: q.draft.tier, status: q.status, total: q.total, updatedAt: q.updatedAt, createdAt: q.createdAt })));
  if (p === "/api/quotes" && m === "POST") {
    const b = await readBody(req); const s = studio();
    const d = { ...b.draft, ...normalizeDraft(b.draft) };
    for (const k of ["tier", "tierOverrides", "fitGoal", "goal", "discountPct", "discountLabel", "allowBelowFloor", "taxPct", "terms", "sections", "text", "customTerms", "number", "date", "validDays", "showDays"]) d[k] = b.draft[k];
    const existing = b.id ? quotes.get(b.id) : null;
    if (!d.number) d.number = existing?.draft.number || nextQuoteNumber(true);
    const total = ["low", "mid", "high"].includes(d.tier) ? priceQuote(d, s, d.tier).total : null;
    const q = quotes.save({ id: existing?.id || randomUUID(), createdAt: existing?.createdAt || new Date().toISOString(), status: b.status || existing?.status || "draft", draft: d, total });
    return json(res, 200, q);
  }
  let mm = p.match(/^\/api\/quotes\/([\w-]+)$/);
  if (mm) {
    const q = quotes.get(mm[1]);
    if (!q) return json(res, 404, { error: "Quote not found" });
    if (m === "GET") return json(res, 200, q);
    if (m === "PATCH") { const b = await readBody(req); if (b.status) q.status = b.status; return json(res, 200, quotes.save(q)); }
    if (m === "DELETE") { quotes.remove(q.id); return json(res, 200, { ok: true }); }
  }
  if (m === "POST" && p === "/api/ai/polish") { const b = await readBody(req); return json(res, 200, { text: await ai.polish({ text: String(b.text || ""), kind: b.kind, instruction: b.instruction }) }); }
  if (m === "GET" && p === "/api/ai/local") return json(res, 200, await ai.detectLocal());
  if (m === "POST" && p === "/api/ai/test") { const t = await ai.complete({ system: "Reply with the single word: ok", user: "ping", maxTokens: 20 }); return json(res, 200, { reply: t.slice(0, 80) }); }
  return json(res, 404, { error: "Not found" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  // localhost only, and refuse requests that come from other websites
  const host = (req.headers.host || "").split(":")[0];
  if (!["127.0.0.1", "localhost", "[::1]"].includes(host)) { res.writeHead(403); return res.end("Forbidden"); }
  if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) { res.writeHead(403); return res.end("Forbidden"); }
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (IS_SEA && req.method === "GET") { // single-file build: pages are embedded in the executable
      const name = url.pathname === "/" ? "index.html" : url.pathname === "/shared/pricing.js" ? "pricing.js" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const data = embedded(name);
      if (!data) { res.writeHead(404); return res.end("Not found"); }
      res.writeHead(200, { "content-type": MIME[path.extname(name)] || "application/octet-stream", "cache-control": "no-cache" });
      return res.end(data);
    }
    if (url.pathname === "/shared/pricing.js") { res.writeHead(200, { "content-type": MIME[".js"], "cache-control": "no-cache" }); return fs.createReadStream(path.join(ROOT, "lib", "pricing.js")).pipe(res); }
    const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const f = path.resolve(PUB, rel);
    if (!f.startsWith(PUB + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream", "cache-control": "no-cache" });
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: e.message || "Server error" });
  }
});
server.requestTimeout = 15 * 60 * 1000; // AI calls (especially local models) can run for minutes
function openBrowser(u) {
  if (process.env.OPEN_BROWSER !== "1" && !(IS_SEA && process.env.NO_OPEN !== "1")) return; // the .exe opens your browser itself
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", u]] : process.platform === "darwin" ? ["open", [u]] : ["xdg-open", [u]];
  try { spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: true }).unref(); } catch { /* the URL is printed either way */ }
}
const APP_URL = `http://localhost:${PORT}`;
server.on("error", async (e) => {
  if (e.code !== "EADDRINUSE") throw e;
  const ours = await fetch(`http://127.0.0.1:${PORT}/api/status`).then((r) => r.ok, () => false);
  if (ours) { console.log(`Quote Copilot is already running at ${APP_URL}. Opening it.`); openBrowser(APP_URL); process.exit(0); }
  console.error(`Port ${PORT} is used by another program. Close it, or start with a different PORT (e.g. PORT=5422).`);
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => { console.log(`Quote Copilot running at ${APP_URL}`); openBrowser(APP_URL); });
