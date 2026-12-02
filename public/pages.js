import { S, h, api, toast, inp, area, sel, field, chk, fmt, saveStudioSoon, saveStudioNow, debounce } from "./ui.js";
import { go, refreshStatus } from "./app.js";
import { openDraft } from "./wizard.js";

// ---------------------------------------------------------------- QUOTES
export async function renderQuotes(root) {
  root.append(h("h1", {}, "Quotes"));
  const list = await api("/quotes").catch((e) => { toast(e.message, true); return []; });
  if (!list.length) return root.append(h("div", { class: "card" }, h("p", { class: "muted" }, "No saved quotes yet. Finish a quote and press Save, and it shows up here."), h("button", { class: "btn primary", onclick: () => go("new") }, "Start a quote")));
  const decided = list.filter((q) => q.status === "won" || q.status === "lost");
  const stat = (t) => { const x = decided.filter((q) => q.tier === t); const w = x.filter((q) => q.status === "won").length; return x.length ? `${w}/${x.length} won` : "no results yet"; };
  root.append(h("div", { class: "card" }, h("h3", {}, "How your price points perform"), h("div", { class: "grid g3" }, ["low", "mid", "high"].map((t) => h("div", {}, h("h4", {}, S.studio.tiers[t].label), h("div", {}, stat(t))))), h("p", { class: "muted small" }, "Mark quotes Won or Lost and this tells you whether you can afford to price higher.")));
  const rows = list.map((q) => {
    const st = h("select", { "aria-label": "Status", onchange: async () => { await api(`/quotes/${q.id}`, { method: "PATCH", body: { status: st.value } }); toast("Updated"); renderRefresh(); } }, ["draft", "sent", "won", "lost"].map((x) => h("option", { value: x, selected: q.status === x }, x)));
    return h("tr", {}, h("td", {}, q.number), h("td", {}, h("b", {}, q.title), h("div", { class: "muted small" }, q.client || "")), h("td", {}, q.tier ? S.studio.tiers[q.tier].label : "-"), h("td", { class: "num" }, q.total != null ? fmt(q.total) : "-"), h("td", {}, st), h("td", { class: "muted small" }, new Date(q.updatedAt).toLocaleDateString()),
      h("td", { class: "row", style: "flex-wrap:nowrap" },
        h("button", { class: "btn sm", onclick: async () => { const full = await api(`/quotes/${q.id}`); openDraft(full.draft, full.id, 4); go("new"); } }, "Open"),
        h("button", { class: "btn sm", onclick: async () => { const full = await api(`/quotes/${q.id}`); const c = structuredClone(full.draft); c.number = ""; c.date = new Date().toISOString().slice(0, 10); openDraft(c, null, 2); go("new"); toast("Duplicated as a new draft"); } }, "Duplicate"),
        h("button", { class: "btn sm ghost danger", onclick: async () => { if (confirm(`Delete ${q.number}?`)) { await api(`/quotes/${q.id}`, { method: "DELETE" }); renderRefresh(); } } }, "Delete")));
  });
  const renderRefresh = () => { root.innerHTML = ""; renderQuotes(root); };
  root.append(h("div", { class: "card scroll-x" }, h("table", { class: "t" }, h("thead", {}, h("tr", {}, ["No.", "Project", "Tier", "Total", "Status", "Updated", ""].map((x) => h("th", {}, x)))), h("tbody", {}, rows))));
}

// ---------------------------------------------------------------- STUDIO
export function renderStudio(root) {
  const s = S.studio, save = saveStudioSoon;
  const tierCard = (t) => { const T = s.tiers[t]; return h("div", { class: "card" }, h("h3", {}, T.label), h("div", { class: "grid g2" },
    field("Label", inp(T, "label", { onChange: save })), field("Rate multiplier", inp(T, "rateMult", { num: true, step: 0.05, onChange: save })),
    field("Time buffer %", inp(T, "padding", { pct: true, onChange: save })), field("Revision rounds", inp(T, "rounds", { num: true, step: 1, onChange: save })),
    field("Usage multiplier", inp(T, "usageMult", { num: true, step: 0.1, onChange: save })), field("Project mgmt %", inp(T, "pmPct", { pct: true, onChange: save }))), field("One-line description", inp(T, "note", { onChange: save }))); };
  const lr = h("div", { class: "grid g4" }, Object.keys(s.levelRates).map((k) => field(S.meta.LEVELS[k].split(" (")[0] + " /day", inp(s.levelRates, k, { num: true, min: 0, onChange: save }))));
  const usage = h("div", { class: "grid g3" }, Object.keys(s.usage).map((k) => field(S.meta.USAGE[k], inp(s.usage, k, { pct: true, onChange: save }), "% of production")));
  const termKeys = [["payment", "Payment"], ["revisions", "Revisions"], ["usage", "Usage & ownership"], ["assets", "Schedule & assets"], ["cancellation", "Cancellation"], ["credit", "Portfolio credit"]];
  root.append(h("h1", {}, "Rates & terms"), h("p", { class: "muted" }, "Everything here is a default. You can still change any value on a single quote. Saved automatically."),
    h("div", { class: "card" }, h("h3", {}, "You"), h("div", { class: "grid g3" },
      field("Your name", inp(s, "name", { onChange: save })), field("Studio / business name", inp(s, "studio", { onChange: save })), field("Tagline", inp(s, "tagline", { onChange: save })),
      field("Email", inp(s, "email", { onChange: save })), field("Phone", inp(s, "phone", { onChange: save })), field("Website", inp(s, "website", { onChange: save })),
      field("Address (optional)", inp(s, "address", { onChange: save })), field("Tax / business ID (optional)", inp(s, "taxId", { onChange: save })),
      field("Page size", sel(s, "pageSize", [["", "Auto"], ["LETTER", "US Letter"], ["A4", "A4"]], { onChange: save })))),
    h("div", { class: "card" }, h("h3", {}, "Money"), h("div", { class: "grid g4" },
      field("Currency code", inp(s, "currency", { onChange: save })), field("Currency symbol", inp(s, "currencySymbol", { onChange: save })),
      field("Experience", sel(s.experience, "level", Object.entries(S.meta.LEVELS), { onChange: save })), field("Years", inp(s.experience, "years", { num: true, onChange: save })),
      field("Day rate override", inp(s, "dayRate", { num: true, min: 0, onChange: save }), "0 = use level"), field("Rate floor /day", inp(s, "minDayRate", { num: true, onChange: save })),
      field("Min project fee", inp(s, "minProjectFee", { num: true, onChange: save })), field("Round prices to", inp(s, "rounding", { num: true, onChange: save }), "e.g. 25")),
      h("h4", { style: "margin-top:14px" }, "Day rate by level"), lr,
      h("div", { class: "grid g4", style: "margin-top:14px" }, field("Overhead %", inp(s, "overheadPct", { pct: true, onChange: save }), "software, render, insurance"), field("Tax %", inp(s, "taxPct", { num: true, onChange: save })), field("Tax label", inp(s, "taxLabel", { onChange: save })),
        h("div", { style: "padding-top:22px" }, chk("List overhead as its own line", s, "itemizeOverhead", save)))),
    h("div", { class: "grid g3" }, ["low", "mid", "high"].map(tierCard)),
    h("div", { class: "card" }, h("h3", {}, "Licensing uplift by usage"), usage),
    h("div", { class: "card" }, h("h3", {}, "Rush & extra revisions"), h("div", { class: "grid g4" },
      field("Rush if under (days)", inp(s.rush, "thresholdDays", { num: true, onChange: save })), field("Rush fee %", inp(s.rush, "pct", { pct: true, onChange: save })),
      field("Extreme rush under (days)", inp(s.rush, "extremeDays", { num: true, onChange: save })), field("Extreme rush fee %", inp(s.rush, "extremePct", { pct: true, onChange: save })),
      field("Extra round priced as", sel(s.extraRound, "mode", [["pct", "% of production"], ["flat", "Flat amount"], ["days", "Fraction of a day"]], { onChange: save })), field("% of production", inp(s.extraRound, "pct", { pct: true, onChange: save })),
      field("Flat amount", inp(s.extraRound, "flat", { num: true, onChange: save })), field("Day fraction", inp(s.extraRound, "dayFraction", { num: true, step: 0.25, onChange: save })))),
    h("div", { class: "card" }, h("h3", {}, "Payment & quote numbering"), h("div", { class: "grid g4" },
      field("Deposit %", inp(s.terms, "depositPct", { num: true, onChange: save })), field("Balance due (days after delivery)", inp(s.terms, "paymentNet", { num: true, onChange: save })),
      field("Quote valid (days)", inp(s.quote, "validDays", { num: true, onChange: save })), field("Number prefix", inp(s.quote, "prefix", { onChange: save })), field("Next number", inp(s.quote, "next", { num: true, onChange: save })))),
    h("div", { class: "card" }, h("h3", {}, "Default terms"), h("p", { class: "muted small" }, "Placeholders: {rounds} {extraRound} {net} {deposit}."), h("div", { class: "stack" }, termKeys.map(([k, l]) => field(l, area(s.terms, k, { rows: 3, onChange: save }))))));
}

// ---------------------------------------------------------------- BRAND
async function toPng(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 600 / Math.max(bmp.width, bmp.height)); const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k)); c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}
export function renderBrand(root) {
  const s = S.studio, b = s.brand, save = saveStudioSoon;
  const logoBox = h("div", {}), found = h("div", {});
  const drawLogo = () => { logoBox.innerHTML = ""; logoBox.append(b.logo ? h("img", { class: "logo-prev", src: b.logo, alt: "Logo" }) : h("span", { class: "muted small" }, "No logo yet. The PDF will show your studio name in text."), b.logo ? h("button", { class: "btn sm ghost danger", onclick: () => { b.logo = ""; drawLogo(); saveStudioNow(); } }, "Remove") : null); };
  drawLogo();
  const file = h("input", { type: "file", accept: "image/*", "aria-label": "Upload logo", onchange: async () => { const f = file.files[0]; if (!f) return; try { b.logo = await toPng(f); drawLogo(); saveStudioNow(); } catch { toast("Couldn't read that image. Try a PNG or JPG.", true); } } });
  const url = h("input", { type: "url", placeholder: "yourportfolio.com or framer.website URL", value: b.sourceUrl || s.website || "" });
  const importBtn = h("button", { class: "btn primary", onclick: async () => {
    if (!url.value.trim()) return toast("Enter your website address first.", true);
    importBtn.disabled = true; importBtn.textContent = "Reading your site…";
    try {
      const r = await api("/brand/import", { body: { url: url.value } }); b.sourceUrl = r.url; found.innerHTML = "";
      const swatches = h("div", { class: "row" }, r.colors.map((c) => h("button", { class: "swatch", style: `background:${c}`, title: `Use ${c} as accent`, "aria-label": `Use ${c} as accent`, onclick: () => { b.accent = c; accentIn.value = c; save(); toast(`Accent set to ${c}`); } })));
      found.append(h("div", { class: "card" }, h("h3", {}, "Found on your site"),
        r.name ? h("p", {}, h("b", {}, r.name), r.description ? h("span", { class: "muted" }, ` — ${r.description}`) : "") : null,
        r.colors.length ? h("div", {}, h("h4", {}, "Colours (click to use as accent)"), swatches) : h("p", { class: "muted small" }, "No brand colours found. Set one below."),
        h("div", { class: "row", style: "margin-top:10px" },
          r.name ? h("button", { class: "btn sm", onclick: () => { s.studio = r.name; save(); toast("Studio name set"); } }, "Use as studio name") : null,
          r.logo && /image\/(png|jpe?g)/.test(r.logo) ? h("button", { class: "btn sm", onclick: () => { b.logo = r.logo; drawLogo(); saveStudioNow(); } }, "Use site icon as logo") : null,
          r.description ? h("button", { class: "btn sm", onclick: () => { b.about = r.description; aboutIn.value = r.description; save(); } }, "Use description as About") : null,
          r.email && !s.email ? h("button", { class: "btn sm", onclick: () => { s.email = r.email; save(); toast("Email set"); } }, `Use ${r.email}`) : null)));
      if (!s.website) { s.website = r.url.replace(/^https?:\/\//, ""); }
      save();
    } catch (e) { toast(e.message, true); }
    importBtn.disabled = false; importBtn.textContent = "Import from website";
  } });
  const accentIn = inp(b, "accent", { type: "color", onChange: save }), aboutIn = area(b, "about", { rows: 3, onChange: save });
  const prevBtn = h("button", { class: "btn", onclick: async () => {
    try {
      await saveStudioNow();
      const r = await api("/brief/analyze", { body: { text: "Hi! I'm Jordan Blake from Northwind Health (jordan@northwindhealth.com). We need a 45 second 2D animated explainer with three 15 second cutdowns for Instagram. Script is ready. Needed by January 28.", useAi: false } });
      const d = { ...r.draft, tier: "mid", number: "SAMPLE-001" };
      const resp = await api("/pdf", { body: { draft: d, preview: true }, raw: true }); const blob = await resp.blob(); window.open(URL.createObjectURL(blob), "_blank");
    } catch (e) { toast(e.message, true); }
  } }, "Preview a sample quote");
  root.append(h("h1", {}, "Branding"), h("p", { class: "muted" }, "Your quotes use these colours, logo and fonts so they match your site."),
    h("div", { class: "card" }, h("h3", {}, "Match my website"), h("p", { class: "muted small" }, "Reads your site's name, description, colours and icon. Nothing is changed until you click a result."), h("div", { class: "row" }, h("div", { class: "grow" }, url), importBtn), found),
    h("div", { class: "card" }, h("h3", {}, "Look"), h("div", { class: "grid g4" }, field("Accent colour", accentIn), field("Text colour", inp(b, "ink", { type: "color", onChange: save })), field("Highlight tint", inp(b, "soft", { type: "color", onChange: save })), field("Font", sel(b, "font", [["Helvetica", "Helvetica (clean sans)"], ["Times", "Times (classic serif)"], ["Courier", "Courier (mono)"]], { onChange: save }))),
      h("div", { style: "margin-top:14px" }, h("h4", {}, "Logo (PNG or JPG; other formats are converted)"), h("div", { class: "row" }, file, logoBox)),
      h("div", { style: "margin-top:14px" }, field("About (optional blurb for your records)", aboutIn))),
    h("div", { class: "row" }, prevBtn));
}

// ---------------------------------------------------------------- AI
export async function renderAI(root) {
  const a = S.studio.ai; a.keys ||= {}; a.models ||= {}; a.bases ||= {};
  const st = S.ai;
  const detectBox = h("div", {});
  const detect = async () => {
    detectBox.innerHTML = ""; detectBox.append(h("span", { class: "muted small" }, "Looking for local models…"));
    const r = await api("/ai/local").catch(() => []); detectBox.innerHTML = "";
    for (const x of r) detectBox.append(h("div", { class: "row", style: "margin:4px 0" }, h("span", { class: `badge ${x.running ? "good" : ""}` }, x.running ? "running" : "not running"), h("b", {}, x.label), h("span", { class: "muted small" }, x.base),
      x.running && x.models.length ? h("span", { class: "row" }, x.models.slice(0, 8).map((m) => h("button", { class: "btn sm", onclick: async () => { a.models[x.id] = m; a.provider = x.id; await saveStudioNow(); await refreshStatus(); toast(`Using ${m} via ${x.label}`); go("ai"); } }, m))) : x.running ? h("span", { class: "muted small" }, "no models loaded") : null));
  };
  const provSel = sel(a, "provider", [["auto", "Automatic (first one that's set up)"], ["cli", `Claude Code login${st.cli ? "" : " (not installed)"}`], ...st.providers.map((p) => [p.id, p.label])], { onChange: async () => { await saveStudioNow(); await refreshStatus(); } });
  const cards = st.providers.map((p) => h("div", { class: "card" }, h("div", { class: "row between" }, h("h3", {}, p.label), h("span", { class: `badge ${p.ready ? "good" : ""}` }, p.ready ? "ready" : "not set up")),
    p.note ? h("p", { class: "muted small" }, p.note) : null,
    h("div", { class: "grid g3" },
      !p.local || p.id === "custom" ? field("API key", h("input", { type: "password", autocomplete: "off", placeholder: p.hasKey ? "saved (type to replace)" : p.local ? "optional" : "paste key", onchange: async (e) => { a.keys[p.id] = e.target.value; await saveStudioNow(); await refreshStatus(); toast("Saved"); } }), p.help ? h("a", { href: p.help, target: "_blank", rel: "noopener" }, "get one") : null) : h("div", {}),
      field("Model", h("input", { value: a.models[p.id] ?? p.model, placeholder: p.defaultModel || "model name", onchange: async (e) => { a.models[p.id] = e.target.value.trim(); await saveStudioNow(); await refreshStatus(); } })),
      p.local ? field("Server address", h("input", { value: a.bases[p.id] ?? p.base, placeholder: "http://localhost:11434/v1", onchange: async (e) => { a.bases[p.id] = e.target.value.trim(); await saveStudioNow(); await refreshStatus(); } })) : h("div", {}))));
  const test = h("button", { class: "btn", onclick: async () => { test.disabled = true; try { const r = await api("/ai/test", { body: {} }); toast(`AI replied: ${r.reply}`); } catch (e) { toast(e.message, true); } test.disabled = false; } }, "Test connection");
  root.append(h("h1", {}, "AI (optional)"),
    h("p", { class: "muted" }, "The app works fully without AI (it reads briefs with built-in rules). AI makes brief-reading and wording smarter. You can use a paid key, a free local model on your own computer, or your Claude Code login."),
    h("div", { class: "card" }, h("div", { class: "grid g2" }, field("Use", provSel), h("div", { style: "padding-top:22px" }, st.ready ? h("span", { class: "badge good" }, `Active: ${st.label}${st.model ? " · " + st.model : ""}`) : h("span", { class: "badge warn" }, "Nothing connected: offline mode"))), h("div", { class: "row", style: "margin-top:10px" }, test)),
    h("div", { class: "card" }, h("h3", {}, "Local models (no key, private)"), h("p", { class: "muted small" }, "Install Ollama or LM Studio, load a model, then press Detect. Anything that speaks the OpenAI chat API also works through \"Custom\". Bigger models read briefs better; 7B+ is recommended."), h("button", { class: "btn", onclick: detect }, "Detect local models"), detectBox),
    ...cards);
  detect();
}
