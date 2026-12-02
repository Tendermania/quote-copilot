// JSON-file store in data/, settings with env fallbacks, tiny .env loader.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATA = process.env.QUOTE_DATA_DIR ? path.resolve(process.env.QUOTE_DATA_DIR) : path.join(ROOT, "data");
fs.mkdirSync(DATA, { recursive: true });

// .env (values saved in Settings win)
try {
  for (const line of fs.readFileSync(path.join(ROOT, ".env"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*(?:#.*)?$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch { /* no .env */ }

const file = (k) => path.join(DATA, `${k.replace(/[^a-z0-9_-]/gi, "")}.json`);

export function read(key, fallback) {
  try { return JSON.parse(fs.readFileSync(file(key), "utf8")); } catch { return fallback; }
}
export function write(key, value) {
  const f = file(key), tmp = f + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, f);
  return value;
}

/** Studio defaults. Everything here is editable in the app. */
export const DEFAULT_STUDIO = {
  // who you are
  name: "", studio: "", tagline: "Motion design & animation", email: "", phone: "", website: "", address: "", taxId: "",
  // brand
  brand: { accent: "#6d4aff", ink: "#161a28", soft: "#f1eefe", logo: "", font: "Helvetica", about: "", sourceUrl: "" },
  // money
  currency: "USD", currencySymbol: "$",
  experience: { level: "mid", years: 5 },
  dayRate: 0,                      // 0 = use the rate for your experience level
  levelRates: { junior: 300, mid: 500, senior: 750, lead: 1000 },
  minDayRate: 350,                 // your floor: the app warns when a quote dips under it
  minProjectFee: 1500,
  goal: { mode: "project", amount: 0, monthly: 0, perMonth: 2 }, // amount = target total for one project (pre-tax)
  tiers: {
    low:  { label: "Lowball",  rateMult: 0.85, padding: 0.05, rounds: 1, usageMult: 0.5, pmPct: 0.05, note: "Lean scope, tight schedule, fewer included rounds." },
    mid:  { label: "Midball",  rateMult: 1.0,  padding: 0.15, rounds: 2, usageMult: 1.0, pmPct: 0.08, note: "Fair market price with a sensible buffer." },
    high: { label: "Highball", rateMult: 1.3,  padding: 0.25, rounds: 3, usageMult: 1.5, pmPct: 0.12, note: "Premium: priority slot, extra rounds, full buffer." },
  },
  rush: { thresholdDays: 14, pct: 0.25, extremeDays: 5, extremePct: 0.5 },
  overheadPct: 0.08,               // software, render, storage, insurance
  extraRound: { mode: "pct", pct: 0.10, flat: 0, dayFraction: 0.5 }, // price of each extra revision round
  usage: { // licensing uplift as a share of the production fee (scaled by each tier's usageMult)
    internal: 0, web: 0.05, social: 0.05, paid: 0.20, broadcast: 0.35, perpetual: 0.5,
  },
  itemizeOverhead: false, showDays: false,
  taxPct: 0, taxLabel: "Tax",
  rounding: 25,
  quote: { prefix: "Q", next: 1, validDays: 30 },
  terms: {
    depositPct: 50, paymentNet: 14,
    payment: "50% deposit due on approval to secure the schedule; balance due {net} days after final delivery. Work begins once the deposit is received.",
    revisions: "Price includes {rounds} consolidated round(s) of revisions at each review stage. Feedback should come from a single point of contact. Additional rounds, or changes after sign-off on storyboard or style frames, are billed at {extraRound}.",
    usage: "On final payment, the client receives a licence to use the delivered work for the stated usage and term. Source project files remain the property of the studio unless a buy-out is agreed in writing.",
    cancellation: "If the project is cancelled after kickoff, the deposit is non-refundable and work completed beyond the deposit is billed at the agreed day rate.",
    assets: "Delays in feedback, script, brand assets or approvals move the delivery date by the same amount. Fonts, stock, music and voiceover licences are billed at cost unless listed as included.",
    credit: "The studio may show the finished work in its portfolio and on social channels unless an NDA says otherwise.",
  },
  ai: { provider: "auto", keys: {}, models: {}, baseUrl: "", search: {} },
};

export function studio() {
  const s = read("studio", {});
  return deepMerge(structuredClone(DEFAULT_STUDIO), s);
}
export function saveStudio(patch) {
  const next = deepMerge(studio(), patch);
  write("studio", next);
  return next;
}
export function deepMerge(a, b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) return b === undefined ? a : b;
  const out = Array.isArray(a) ? [...a] : { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) && a && typeof a[k] === "object" && !Array.isArray(a[k]) ? deepMerge(a[k], v) : v;
  }
  return out;
}

export function nextQuoteNumber(commit = false) {
  const s = studio();
  const n = s.quote.next || 1;
  const label = `${s.quote.prefix || "Q"}-${new Date().getFullYear()}-${String(n).padStart(3, "0")}`;
  if (commit) saveStudio({ quote: { next: n + 1 } });
  return label;
}

export const quotes = {
  list: () => read("quotes", []),
  get: (id) => read("quotes", []).find((q) => q.id === id),
  save(q) {
    const all = read("quotes", []);
    const i = all.findIndex((x) => x.id === q.id);
    q.updatedAt = new Date().toISOString();
    if (i >= 0) all[i] = q; else all.unshift(q);
    write("quotes", all);
    return q;
  },
  remove(id) { write("quotes", read("quotes", []).filter((q) => q.id !== id)); },
};
