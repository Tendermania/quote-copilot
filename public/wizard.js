import { S, h, api, toast, debounce, uid, inp, area, sel, field, chk, fmt, polishBtn, saveStudioSoon } from "./ui.js";
import { priceAll, priceQuote, goalTarget, suggestLevel, LEVELS, USAGE, PHASES, TIERS } from "/shared/pricing.js";

const LS = "qc-draft";
const SAMPLE = `Hi! I'm Jordan Blake from Northwind Health (jordan@northwindhealth.com). We're launching a new patient app and need a 60 second 2D animated explainer for our website and paid social. Script is approved and attached. We'd also like three 15 second cutdowns for Instagram Reels and LinkedIn, in 9:16 and 1:1. Brand guidelines will be provided, with illustration style to be developed. Needs music and a voiceover. Launch date is January 28. Budget is around $9k but flexible for the right partner.`;

export function loadDraftLocal() {
  try { const j = JSON.parse(localStorage.getItem(LS) || "null"); if (j?.draft) { S.draft = j.draft; S.quoteId = j.quoteId || null; S.step = j.step || 1; } } catch { /* */ }
}
const persist = debounce(() => { try { localStorage.setItem(LS, JSON.stringify({ draft: S.draft, quoteId: S.quoteId, step: S.step })); } catch { /* */ } }, 300);
const touch = () => { persist(); };

export function newDraft(brief = "") {
  return {
    source: "manual", brief, client: { name: "", company: "", email: "", address: "" },
    project: { title: "", summary: "", objectives: "", audience: "", usage: "web", usageTerm: "", deadlineText: "", deadlineDays: null, budgetHint: 0, rush: null },
    deliverables: [], addOns: [], customLines: [], assumptions: [], exclusions: [], questions: [], notes: [],
    tier: null, tierOverrides: {}, discountPct: 0, fitGoal: false, allowBelowFloor: false, goal: { ...S.studio.goal },
    terms: {}, sections: {}, text: {}, customTerms: [], date: new Date().toISOString().slice(0, 10), number: "",
  };
}
export function openDraft(draft, quoteId = null, step = 2) {
  S.draft = draft; S.quoteId = quoteId; S.step = step; touch();
}

const STEPS = ["Brief", "Scope", "Pricing", "Preview & PDF"];

export function renderWizard(root) {
  const d = S.draft;
  const maxStep = !d ? 1 : 4;
  if (S.step > 1 && !d) S.step = 1;
  const nav = h("div", { class: "steps", role: "tablist" }, STEPS.map((l, i) => {
    const n = i + 1, cls = ["step", S.step === n && "on", d && S.step > n && "done"].filter(Boolean).join(" ");
    return h("div", { class: cls, role: "tab", tabindex: 0, "aria-selected": S.step === n, onclick: () => goStep(n), onkeydown: (e) => e.key === "Enter" && goStep(n) }, h("span", { class: "n" }, S.step > n && d ? "✓" : n), l);
  }));
  function goStep(n) {
    if (n > 1 && !S.draft) return toast("Paste a brief first, or start a blank quote.", true);
    if (n === 4 && !S.draft.tier) { S.step = 3; toast("Choose a price tier first: Lowball, Midball or Highball.", true); touch(); return renderWizard(clear(root)); }
    S.step = n; touch(); renderWizard(clear(root));
  }
  root.append(nav);
  const body = h("div", {}); root.append(body);
  [stepBrief, stepScope, stepPricing, stepPreview][S.step - 1](body, goStep);
}
const clear = (el) => { el.innerHTML = ""; return el; };

// ---------------------------------------------------------------- 1 BRIEF
function stepBrief(root, goStep) {
  const state = { text: S.draft?.brief || "", useAi: !!S.ai?.ready, busy: false };
  const ta = h("textarea", { rows: 14, placeholder: "Paste the client's email, brief or notes here. Messy is fine.", "aria-label": "Client brief" });
  ta.value = state.text; ta.addEventListener("input", () => (state.text = ta.value));
  const go = h("button", { class: "btn primary", type: "button" }, "Analyze brief →");
  go.onclick = async () => {
    if (state.text.trim().length < 15) return toast("Paste a bit more of the brief first.", true);
    go.disabled = true; go.textContent = state.useAi ? "Reading with AI…" : "Reading…";
    try {
      const r = await api("/brief/analyze", { body: { text: state.text, useAi: state.useAi } });
      if (r.aiError) toast(`AI unavailable (${r.aiError}). Used the offline reader instead.`, true);
      openDraft({ ...newDraft(state.text), ...r.draft, goal: { ...S.studio.goal } }, null, 2); S.usedAi = r.usedAi;
      renderWizard(clear(root.parentElement));
    } catch (e) { toast(e.message, true); go.disabled = false; go.textContent = "Analyze brief →"; }
  };
  root.append(
    h("div", { class: "card" },
      h("h2", {}, "Paste the client brief"),
      h("p", { class: "muted small" }, "The app pulls out the client, deliverables, length, deadline and usage, fills in anything missing with sensible assumptions (flagged so you can change them), and drafts a scope. You'll review everything before pricing."),
      ta,
      h("div", { class: "row between", style: "margin-top:12px" },
        h("div", { class: "row" },
          h("label", { class: "chk" }, (() => { const c = h("input", { type: "checkbox" }); c.checked = state.useAi; c.disabled = !S.ai?.ready; c.onchange = () => (state.useAi = c.checked); return c; })(), S.ai?.ready ? `Read with AI (${S.ai.label})` : "AI not connected, using the offline reader"),
          h("button", { class: "btn sm ghost", type: "button", onclick: () => { ta.value = SAMPLE; state.text = SAMPLE; } }, "Use a sample brief"),
        ),
        h("div", { class: "row" },
          S.draft ? h("button", { class: "btn", type: "button", onclick: () => goStep(2) }, "Continue current draft") : null,
          h("button", { class: "btn", type: "button", onclick: () => { openDraft(newDraft(state.text), null, 2); renderWizard(clear(root.parentElement)); } }, "Start blank"),
          go),
      )),
    S.draft ? h("p", { class: "faint small" }, `Current draft: ${S.draft.project.title || "untitled"}. Analyzing a new brief replaces it.`) : null,
  );
}

// ---------------------------------------------------------------- 2 SCOPE
function stepScope(root, goStep) {
  const d = S.draft;
  const rerender = () => { touch(); renderWizard(clear(root.parentElement)); };
  const dirty = () => touch();

  const client = h("div", { class: "card" }, h("h3", {}, "Client"), h("div", { class: "grid g2" },
    field("Contact name", inp(d.client, "name", { onChange: dirty })), field("Company", inp(d.client, "company", { onChange: dirty })),
    field("Email", inp(d.client, "email", { onChange: dirty })), field("Address (optional)", inp(d.client, "address", { onChange: dirty }))));

  const sumArea = area(d.project, "summary", { rows: 3, onChange: dirty });
  const proj = h("div", { class: "card" }, h("h3", {}, "Project"),
    h("div", { class: "grid g2" },
      field("Project title", inp(d.project, "title", { onChange: dirty })),
      field("Delivery / deadline", inp(d.project, "deadlineText", { placeholder: "e.g. January 28, 2027", onChange: dirty })),
      field("Days until deadline", inp(d.project, "deadlineDays", { num: true, nullable: true, min: 0, onChange: dirty }), "drives rush fees"),
      field("Usage", sel(d.project, "usage", Object.entries(S.meta.USAGE), { onChange: dirty })),
      field("Usage term", inp(d.project, "usageTerm", { placeholder: "e.g. 12 months, worldwide", onChange: dirty }))),
    field("Summary shown on the quote", sumArea, polishBtn(() => d.project.summary, (t) => { d.project.summary = t; sumArea.value = t; dirty(); })),
    h("div", { class: "grid g2", style: "margin-top:12px" }, field("Objective (optional)", area(d.project, "objectives", { rows: 2, onChange: dirty })), field("Audience (optional)", area(d.project, "audience", { rows: 2, onChange: dirty }))));

  // deliverables
  const tbody = h("tbody", {});
  const drawRows = () => {
    tbody.innerHTML = "";
    d.deliverables.forEach((x, i) => tbody.append(h("tr", {},
      h("td", {}, h("input", { type: "checkbox", checked: x.included !== false, "aria-label": "Include", onchange: (e) => { x.included = e.target.checked; dirty(); } })),
      h("td", { style: "min-width:210px" }, inp(x, "title", { onChange: dirty, label: "Title" }), area(x, "description", { rows: 2, onChange: dirty, label: "Description" }), x.assumed ? h("span", { class: "badge warn", title: "Filled in by the app. Check it." }, "assumed") : null),
      h("td", { style: "width:80px" }, inp(x, "qty", { num: true, min: 0, step: 1, onChange: dirty, label: "Qty" })),
      h("td", { style: "width:90px" }, inp(x, "days", { num: true, min: 0, step: 0.25, onChange: () => { x.assumed = x.assumed; dirty(); }, label: "Days" })),
      h("td", { style: "width:90px" }, inp(x, "complexity", { num: true, min: 0.3, step: 0.1, onChange: dirty, label: "Complexity" })),
      h("td", { style: "width:130px" }, sel(x, "phase", Object.entries(PHASES), { onChange: dirty, label: "Phase" })),
      h("td", { style: "width:40px" }, h("button", { class: "btn sm ghost danger", type: "button", "aria-label": "Remove line", onclick: () => { d.deliverables.splice(i, 1); drawRows(); dirty(); } }, "✕")))));
  };
  drawRows();
  const deliv = h("div", { class: "card" }, h("div", { class: "row between" }, h("h3", {}, "Deliverables & work"), h("button", { class: "btn sm", type: "button", onclick: () => { d.deliverables.push({ id: uid(), title: "New deliverable", description: "", qty: 1, days: 1, complexity: 1, phase: "animation", included: true }); drawRows(); dirty(); } }, "+ Add line")),
    h("p", { class: "muted small" }, "Days = your working days per unit. Clients never see days (unless you turn it on). Complexity multiplies effort, e.g. 1.3 for a heavier style. Prices come next."),
    h("div", { class: "scroll-x" }, h("table", { class: "t" }, h("thead", {}, h("tr", {}, ["", "Item", "Qty", "Days", "Complexity", "Phase", ""].map((t) => h("th", {}, t)))), tbody)));

  // add-ons
  const addBody = h("div", { class: "stack" });
  const drawAdd = () => {
    addBody.innerHTML = "";
    d.addOns.forEach((a, i) => addBody.append(h("div", { class: "row" },
      h("input", { type: "checkbox", checked: a.selected, title: "Include in total", "aria-label": "Include in total", onchange: (e) => { a.selected = e.target.checked; dirty(); } }),
      h("div", { class: "grow" }, inp(a, "title", { onChange: dirty, label: "Add-on title" })), h("div", { style: "width:110px" }, inp(a, "price", { num: true, min: 0, onChange: dirty, label: "Price" })),
      h("button", { class: "btn sm ghost danger", type: "button", onclick: () => { d.addOns.splice(i, 1); drawAdd(); dirty(); } }, "✕"))));
  };
  drawAdd();
  const adds = h("div", { class: "card" }, h("div", { class: "row between" }, h("h3", {}, "Optional add-ons"), h("button", { class: "btn sm", type: "button", onclick: () => { d.addOns.push({ id: uid("a"), title: "New add-on", description: "", price: 0, selected: false }); drawAdd(); dirty(); } }, "+ Add")),
    h("p", { class: "muted small" }, "Unticked add-ons are listed on the quote as options. Tick one to include it in the total."), addBody);

  const listEditor = (title, arr, hint) => { const t = area({ v: arr.join("\n") }, "v", { rows: 5, onChange: (v) => { arr.splice(0, arr.length, ...v.split("\n").map((x) => x.trim()).filter(Boolean)); dirty(); } }); return h("div", { class: "card" }, h("h3", {}, title), h("p", { class: "muted small" }, hint), t); };
  const lists = h("div", { class: "grid g2" },
    listEditor("Assumptions", d.assumptions, "One per line. Printed on the quote; protects you from scope creep."),
    listEditor("Not included", d.exclusions, "One per line. Printed on the quote."));
  const priv = h("div", { class: "card" }, h("h3", {}, "Private notes (not on the PDF)"),
    d.project.budgetHint ? h("div", { class: "alert info" }, `The client mentioned a budget of about ${fmt(d.project.budgetHint)}. Keep it in mind when choosing a tier.`) : null,
    d.questions?.length ? h("div", {}, h("h4", {}, "Questions worth asking the client"), h("ul", {}, d.questions.map((q) => h("li", {}, q)))) : null,
    d.notes?.length ? h("ul", {}, d.notes.map((q) => h("li", { class: "muted" }, q))) : null,
    !d.questions?.length && !d.notes?.length && !d.project.budgetHint ? h("p", { class: "muted small" }, "Nothing flagged.") : null);

  root.append(client, proj, deliv, adds, lists, priv,
    h("div", { class: "row between" }, h("button", { class: "btn", onclick: () => goStep(1) }, "← Brief"), h("button", { class: "btn primary", onclick: () => goStep(3) }, "Next: choose pricing →")));
}

// ---------------------------------------------------------------- 3 PRICING
function stepPricing(root, goStep) {
  const d = S.draft, s = S.studio;
  const tierColor = { low: "var(--low)", mid: "var(--mid)", high: "var(--high)" };
  const cards = h("div", { class: "tiers" }), detail = h("div", {}), warn = h("div", {});
  const recompute = () => { touch(); draw(); };
  const studioChange = () => { saveStudioSoon(); recompute(); };

  function draw() {
    const all = priceAll(d, s), goal = goalTarget(s, d);
    // recommendation: cheapest tier that reaches the goal, else mid
    const rec = goal > 0 ? (TIERS.find((t) => all[t].subtotal >= goal * 0.98) || "high") : "mid";
    cards.innerHTML = "";
    for (const t of TIERS) {
      const p = all[t], pct = goal > 0 ? Math.min(100, (p.subtotal / goal) * 100) : null;
      const btn = h("button", { class: "tier", type: "button", style: `--tc:${tierColor[t]}`, "aria-pressed": d.tier === t, onclick: () => { d.tier = t; recompute(); } },
        h("div", { class: "name" }, p.tierLabel, t === rec ? h("span", { class: "badge acc" }, "suggested") : d.tier === t ? h("span", { class: "badge good" }, "selected ✓") : null),
        h("div", { class: "total" }, fmt(p.total)),
        h("div", { class: "muted small" }, p.tierNote),
        pct != null ? h("div", {}, h("div", { class: "meter" }, h("i", { style: `width:${pct}%` })), h("div", { class: "small " + (p.vsGoal >= -goal * 0.02 ? "" : "muted") }, p.vsGoal >= 0 ? `${fmt(p.vsGoal)} over your ${fmt(goal)} target` : `${fmt(-p.vsGoal)} under your ${fmt(goal)} target`)) : null,
        h("ul", {},
          h("li", {}, "Day rate", h("b", {}, fmt(p.rate))), h("li", {}, "All-in per day", h("b", {}, fmt(p.effRate))),
          h("li", {}, "Revision rounds", h("b", {}, p.roundsIncluded)), h("li", {}, "Working days", h("b", {}, p.totalDays)), h("li", {}, "Deposit", h("b", {}, fmt(p.deposit)))),
        ...p.warnings.slice(0, 2).map((w) => h("div", { class: "alert", style: "margin-top:8px" }, w)));
      cards.append(btn);
    }
    detail.innerHTML = "";
    if (d.tier) detail.append(tierDetail(all[d.tier]));
    else detail.append(h("div", { class: "alert info" }, "Pick Lowball, Midball or Highball above to continue. You can fine-tune any of them below."));
    next.disabled = !d.tier;
  }

  function tierDetail(p) {
    const t = d.tier;
    d.tierOverrides[t] ||= {};
    const ov = d.tierOverrides[t], base = s.tiers[t];
    const o = (k) => ({ get [k]() { return ov[k] ?? base[k]; }, set [k](v) { ov[k] = v; } });
    const ovBind = (k, opts) => inp(o(k), k, { ...opts, onChange: recompute });
    const tbody = h("tbody", {}, p.lines.map((l) => {
      const src = d.deliverables.find((x) => x.id === l.id);
      return h("tr", {}, h("td", {}, l.title, l.locked ? h("span", { class: "badge acc", style: "margin-left:6px" }, "fixed price") : null), h("td", { class: "num" }, l.days), h("td", { class: "num" }, fmt(l.fee)),
        h("td", { style: "width:130px" }, h("input", { type: "number", min: 0, placeholder: "set price", value: src?.priceOverride || "", "aria-label": `Fixed price for ${l.title}`, oninput: (e) => { if (src) { src.priceOverride = +e.target.value || 0; recompute(); } }, onchange: () => draw() })));
    }));
    return h("div", { class: "two" },
      h("div", {},
        h("div", { class: "card" }, h("h3", {}, `${p.tierLabel}: tune this quote`),
          h("div", { class: "grid g3" },
            field("Rate multiplier", ovBind("rateMult", { num: true, step: 0.05, min: 0.3 }), `× ${fmt(p.baseRate)}`),
            field("Time buffer %", inp(o("padding"), "padding", { pct: true, onChange: recompute }), "padding on days"),
            field("Revision rounds", ovBind("rounds", { num: true, step: 1, min: 0 })),
            field("Usage multiplier", ovBind("usageMult", { num: true, step: 0.1, min: 0 })),
            field("Project mgmt %", inp(o("pmPct"), "pmPct", { pct: true, onChange: recompute })),
            field("Discount %", inp(d, "discountPct", { num: true, min: 0, max: 60, onChange: recompute }))),
          h("div", { class: "grid g3", style: "margin-top:12px" },
            field("Usage", sel(d.project, "usage", Object.entries(USAGE), { onChange: recompute })),
            field("Rush", sel({ v: d.project.rush === true ? "yes" : d.project.rush === false ? "no" : "auto" }, "v", [["auto", "Auto (by deadline)"], ["yes", "Always"], ["no", "Never"]], { onChange: (v) => { d.project.rush = v === "yes" ? true : v === "no" ? false : null; recompute(); } })),
            field("Tax %", inp(d, "taxPct", { num: true, min: 0, onChange: recompute }), "0 = none")),
          h("div", { class: "row", style: "margin-top:12px" },
            chk("Fit prices to my target", d, "fitGoal", recompute), chk("Allow below my floor", d, "allowBelowFloor", recompute))),
        h("div", { class: "card" }, h("h3", {}, "Line prices"), h("p", { class: "muted small" }, "Type a price to lock a line. Leave blank to let the calculator set it."),
          h("table", { class: "t" }, h("thead", {}, h("tr", {}, ["Line", "Days", "Price", "Lock"].map((x, i) => h("th", { class: i && i < 3 ? "num" : "" }, x)))), tbody))),
      h("div", { class: "sticky" }, h("div", { class: "card" }, h("h3", {}, "Breakdown"),
        h("table", { class: "t" }, h("tbody", {},
          p.lines.map((l) => h("tr", {}, h("td", {}, l.title), h("td", { class: "num" }, fmt(l.fee)))),
          p.extras.map((l) => h("tr", {}, h("td", { class: "muted" }, l.title), h("td", { class: "num" }, fmt(l.fee)))),
          p.addOns.filter((a) => a.selected).map((l) => h("tr", {}, h("td", { class: "muted" }, l.title), h("td", { class: "num" }, fmt(l.fee)))),
          p.adjustments.map((l) => h("tr", {}, h("td", { class: "muted" }, l.title), h("td", { class: "num" }, fmt(l.fee)))),
          p.tax ? h("tr", {}, h("td", { class: "muted" }, "Tax"), h("td", { class: "num" }, fmt(p.tax))) : null,
          h("tr", {}, h("td", {}, h("b", {}, "Total")), h("td", { class: "num" }, h("b", {}, fmt(p.total)))))),
        h("p", { class: "muted small", style: "margin-top:10px" }, `Extra revision rounds cost ${fmt(p.extraRoundPrice)} each. Deposit ${fmt(p.deposit)} (${p.depositPct}%), balance ${fmt(p.balance)}.`),
        ...p.warnings.map((w) => h("div", { class: "alert" }, w)))));
  }

  // you: experience, rates, goal
  const lvl = sel(s.experience, "level", Object.entries(LEVELS), { onChange: () => { s.dayRate = 0; dr.value = ""; studioChange(); } });
  const dr = inp(s, "dayRate", { num: true, min: 0, placeholder: `${s.levelRates[s.experience.level]} (from level)`, onChange: studioChange });
  const goalCard = h("div", { class: "card" }, h("h3", {}, "You & your target"),
    h("div", { class: "grid g4" },
      field("Experience level", lvl, `suggested: ${LEVELS[suggestLevel(s.experience.years)].split(" (")[0]}`),
      field("Years in motion", inp(s.experience, "years", { num: true, min: 0, step: 1, onChange: studioChange })),
      field("Day rate override", dr, s.currencySymbol + "/day"),
      field("Day-rate floor", inp(s, "minDayRate", { num: true, min: 0, onChange: studioChange }), "never go below")),
    h("div", { class: "grid g4", style: "margin-top:12px" },
      field("Target type", sel(d.goal, "mode", [["project", "This project"], ["monthly", "Monthly income"]], { onChange: () => { recompute(); renderWizard(clear(root.parentElement)); } })),
      ...(d.goal.mode === "monthly"
        ? [field("Monthly goal", inp(d.goal, "monthly", { num: true, min: 0, onChange: recompute })), field("Projects / month", inp(d.goal, "perMonth", { num: true, min: 1, step: 1, onChange: recompute }), "= target per project")]
        : [field("Target for this project", inp(d.goal, "amount", { num: true, min: 0, onChange: recompute }), "pre-tax")]),
      field("Minimum project fee", inp(s, "minProjectFee", { num: true, min: 0, onChange: studioChange }))),
    h("p", { class: "muted small", style: "margin:8px 0 0" }, "Level, rates and floors are saved as your defaults. The target belongs to this quote."));

  const next = h("button", { class: "btn primary", onclick: () => goStep(4) }, "Next: preview & PDF →");
  root.append(goalCard, h("h2", {}, "Choose your price"), h("p", { class: "muted small" }, "Same scope, three price points. Lowball is lean, midball is fair-market, highball is premium with more included. Select one to continue."), cards, warn, detail,
    h("div", { class: "row between", style: "margin-top:16px" }, h("button", { class: "btn", onclick: () => goStep(2) }, "← Scope"), next));
  draw();
}

// ---------------------------------------------------------------- 4 PREVIEW
function stepPreview(root, goStep) {
  const d = S.draft, s = S.studio;
  if (!d.tier) return goStep(3);
  const frame = h("iframe", { class: "preview", title: "Quote PDF preview" });
  const status = h("span", { class: "muted small" }, "");
  let url = "", seq = 0;
  const refresh = debounce(async () => {
    const my = ++seq; status.textContent = "Updating preview…";
    try {
      const r = await api("/pdf", { body: { draft: d, preview: true }, raw: true });
      const blob = await r.blob(); if (my !== seq) return;
      if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob); frame.src = url + "#toolbar=0&navpanes=0"; status.textContent = "";
    } catch (e) { status.textContent = ""; toast(e.message, true); }
  }, 450);
  const change = () => { touch(); refresh(); };
  const p = priceQuote(d, s, d.tier);

  const secs = d.sections;
  const secChk = (k, label) => h("label", { class: "chk" }, (() => { const c = h("input", { type: "checkbox" }); c.checked = secs[k] !== false; c.onchange = () => { secs[k] = c.checked; change(); }; return c; })(), label);
  const termKeys = [["payment", "Payment"], ["revisions", "Revisions"], ["usage", "Usage & ownership"], ["assets", "Schedule & assets"], ["cancellation", "Cancellation"], ["credit", "Portfolio credit"]];
  const termsBody = h("div", { class: "stack" }, termKeys.map(([k, label]) => {
    const ta = h("textarea", { rows: 3, "aria-label": label }); ta.value = d.terms[k] ?? s.terms[k] ?? "";
    ta.oninput = () => { d.terms[k] = ta.value; change(); };
    return h("div", {}, h("div", { class: "row between" }, h("h4", {}, label), h("span", { class: "row" }, polishBtn(() => ta.value, (t) => { ta.value = t; d.terms[k] = t; change(); }, "terms"), h("button", { class: "btn sm ghost", type: "button", onclick: () => { delete d.terms[k]; ta.value = s.terms[k] || ""; change(); } }, "Reset"))), ta);
  }));
  const intro = area(d.text, "intro", { rows: 3, onChange: change }); intro.value = d.text.intro ?? "";
  intro.placeholder = d.project.summary || "";
  const closing = area(d.text, "closing", { rows: 2, onChange: change, placeholder: "e.g. Thanks for considering us. We'd love to bring this to life." });

  const saveBtn = h("button", { class: "btn", type: "button" }, "Save quote");
  const save = async (status = null) => { try { const q = await api("/quotes", { body: { id: S.quoteId, draft: d, status } }); S.quoteId = q.id; d.number = q.draft.number; touch(); toast(`Saved as ${d.number}`); numIn.value = d.number; return q; } catch (e) { toast(e.message, true); } };
  saveBtn.onclick = () => save();
  const dl = h("button", { class: "btn primary", type: "button" }, "⬇ Download PDF");
  dl.onclick = async () => {
    dl.disabled = true;
    try {
      const q = await save(S.quoteId ? null : "draft"); if (!q) return;
      const r = await api("/pdf", { body: { draft: d, download: true }, raw: true });
      const blob = await r.blob(), a = h("a", { href: URL.createObjectURL(blob), download: `${d.number}_${(d.client.company || d.client.name || "client").replace(/[^\w.-]+/g, "_")}.pdf` });
      document.body.append(a); a.click(); a.remove(); toast("PDF downloaded");
    } catch (e) { toast(e.message, true); } finally { dl.disabled = false; }
  };
  const numIn = inp(d, "number", { placeholder: "auto-assigned on save", onChange: change });

  root.append(h("div", { class: "two" },
    h("div", {},
      h("div", { class: "card" }, h("div", { class: "row between" }, h("h3", {}, `${p.tierLabel} quote: ${fmt(p.total)}`), h("button", { class: "btn sm", onclick: () => goStep(3) }, "Change tier")),
        h("div", { class: "grid g2" }, field("Quote number", numIn), field("Issue date", inp(d, "date", { type: "date", onChange: change })),
          field("Valid for (days)", inp(d, "validDays", { num: true, nullable: true, min: 1, placeholder: String(s.quote.validDays), onChange: change })), field("Deposit %", inp(d.terms, "depositPct", { num: true, nullable: true, min: 0, max: 100, placeholder: String(s.terms.depositPct), onChange: change }))),
        h("div", { class: "row", style: "margin-top:12px" }, chk("Show working days per line", d, "showDays", change))),
      h("div", { class: "card" }, h("h3", {}, "Sections on the PDF"), h("div", { class: "grid g2" }, secChk("timeline", "Timeline"), secChk("addOns", "Optional add-ons"), secChk("assumptions", "Assumptions"), secChk("exclusions", "Not included"), secChk("terms", "Terms"), secChk("signature", "Acceptance & signature"))),
      h("div", { class: "card" }, h("h3", {}, "Wording"), field("Intro paragraph", intro, "blank = project summary"), h("div", { style: "height:10px" }), field("Closing note (optional)", closing)),
      h("details", { class: "card" }, h("summary", {}, "Terms & conditions (editable clauses)"), h("p", { class: "muted small" }, "Placeholders {rounds}, {extraRound}, {net}, {deposit} fill in automatically. Changes apply to this quote only; set defaults under Rates & terms."), termsBody),
      h("div", { class: "row between" }, h("button", { class: "btn", onclick: () => goStep(3) }, "← Pricing"), h("div", { class: "row" }, saveBtn, dl))),
    h("div", { class: "sticky" }, h("div", { class: "row between", style: "margin-bottom:6px" }, h("h4", { style: "margin:0" }, "Live preview"), status), frame,
      h("p", { class: "faint small" }, "The preview is the real PDF (with a faint PREVIEW mark that's removed on download)."))));
  refresh();
}
