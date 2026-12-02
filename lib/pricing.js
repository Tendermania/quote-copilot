// Pricing engine. Pure functions: (draft, studio) -> priced quote for each tier.
// One place decides every number, so the editor, the comparison cards and the PDF always agree.

export const TIERS = ["low", "mid", "high"];
export const LEVELS = { junior: "Junior (0-2 yrs)", mid: "Mid-level (2-5 yrs)", senior: "Senior (5-10 yrs)", lead: "Lead / Director (10+ yrs)" };
export const USAGE = {
  internal: "Internal / presentation only", web: "Website & owned channels", social: "Organic social media",
  paid: "Paid digital advertising", broadcast: "Broadcast / TV / cinema", perpetual: "Unlimited, perpetual, all media",
};
export const PHASES = { pre: "Pre-production", design: "Design", animation: "Animation", audio: "Sound", finishing: "Finishing & delivery", other: "Other" };

export const suggestLevel = (years) => (years < 2 ? "junior" : years < 5 ? "mid" : years < 10 ? "senior" : "lead");
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const roundTo = (v, step) => (step > 1 ? Math.round(v / step) * step : Math.round(v));

export function baseDayRate(studio) {
  return num(studio.dayRate) > 0 ? num(studio.dayRate) : num(studio.levelRates[studio.experience.level], 500);
}
export function goalTarget(studio, draft = {}) {
  const g = { ...studio.goal, ...(draft.goal || {}) };
  if (g.mode === "monthly") return g.monthly > 0 && g.perMonth > 0 ? g.monthly / g.perMonth : 0;
  return num(g.amount);
}

/** Tier settings for this quote: studio defaults, then per-quote overrides. */
export function tierSettings(studio, draft, tier) {
  return { ...studio.tiers[tier], ...(((draft.tierOverrides || {})[tier]) || {}) };
}

export function priceQuote(draft, studio, tier = draft.tier || "mid") {
  const t = tierSettings(studio, draft, tier);
  const step = num(studio.rounding, 25);
  const base = baseDayRate(studio);
  const floor = num(studio.minDayRate);
  let rate = base * num(t.rateMult, 1);
  let floorApplied = false;
  if (floor && rate < floor && !draft.allowBelowFloor) { rate = floor; floorApplied = true; }
  const overheadMult = studio.itemizeOverhead ? 1 : 1 + num(studio.overheadPct);

  const build = (scale) => {
    const lines = [];
    let production = 0, totalDays = 0;
    for (const d of draft.deliverables || []) {
      if (d.included === false) continue;
      const qty = num(d.qty, 1), cx = num(d.complexity, 1);
      const days = num(d.days) * qty * cx * (1 + num(t.padding));
      totalDays += days;
      const calc = roundTo(days * rate * overheadMult * scale, step);
      const fee = d.priceOverride > 0 ? num(d.priceOverride) : calc;
      production += fee;
      lines.push({ id: d.id, title: d.title, description: d.description || "", qty, days: +days.toFixed(2), fee, locked: d.priceOverride > 0, phase: d.phase || "other", kind: "work" });
    }
    const extras = [];
    if (studio.itemizeOverhead && num(studio.overheadPct) > 0)
      extras.push({ id: "overhead", title: "Software, rendering & studio costs", description: "Licences, render capacity, storage and insurance.", fee: roundTo(production * num(studio.overheadPct), step), kind: "overhead" });
    const pm = roundTo(production * num(t.pmPct), step);
    if (pm > 0) extras.push({ id: "pm", title: "Project management & client communication", description: "Briefing, scheduling, review rounds and file handling.", fee: pm, kind: "pm" });
    const useKey = draft.project?.usage || "web";
    const usagePct = num(studio.usage[useKey]) * num(t.usageMult, 1);
    if (usagePct > 0) extras.push({ id: "usage", title: "Usage licence", description: `${USAGE[useKey] || useKey}${draft.project?.usageTerm ? `, ${draft.project.usageTerm}` : ""}.`, fee: roundTo(production * usagePct, step), kind: "usage" });
    const dl = draft.project?.deadlineDays;
    const r = studio.rush;
    let rushPct = 0;
    if (draft.project?.rush === true) rushPct = r.pct;
    else if (draft.project?.rush !== false && Number.isFinite(+dl) && dl !== "" && dl != null) rushPct = +dl <= r.extremeDays ? r.extremePct : +dl <= r.thresholdDays ? r.pct : 0;
    if (rushPct > 0) extras.push({ id: "rush", title: "Rush schedule", description: `Priority turnaround${dl ? ` (${dl} days)` : ""}.`, fee: roundTo(production * rushPct, step), kind: "rush" });
    return { lines, extras, production, totalDays };
  };

  // fixed (non-scaling) lines
  const addOns = (draft.addOns || []).map((a) => ({ id: a.id, title: a.title, description: a.description || "", fee: num(a.price), selected: a.selected !== false, kind: "addon" }));
  const custom = (draft.customLines || []).map((c) => ({ id: c.id, title: c.title, description: c.description || "", fee: num(c.price), kind: "custom" }));
  const fixed = [...addOns.filter((a) => a.selected), ...custom].reduce((s, x) => s + x.fee, 0);

  const goal = goalTarget(studio, draft);
  let scale = 1, fitted = false;
  let b = build(1);
  const scalable = () => b.lines.filter((l) => !l.locked).reduce((s, l) => s + l.fee, 0);
  if (draft.fitGoal && goal > 0 && scalable() > 0) {
    // everything but add-ons/custom scales with production, so solve linearly then re-round
    const sum = (x) => x.lines.reduce((s, l) => s + l.fee, 0) + x.extras.reduce((s, l) => s + l.fee, 0);
    const lockedFee = b.lines.filter((l) => l.locked).reduce((s, l) => s + l.fee, 0);
    const variable = sum(b) - lockedFee; // approx proportional to scale
    const discount = num(draft.discountPct) / 100;
    const target = (goal / (1 - discount)) - fixed - lockedFee;
    if (variable > 0 && target > 0) { scale = target / variable; b = build(scale); fitted = true; }
  }

  const adj = [];
  let subtotal = b.lines.reduce((s, l) => s + l.fee, 0) + b.extras.reduce((s, l) => s + l.fee, 0) + fixed;
  const discountPct = num(draft.discountPct);
  if (discountPct > 0) { const d = roundTo(subtotal * discountPct / 100, step); adj.push({ id: "discount", title: `${draft.discountLabel || "Discount"} (${discountPct}%)`, fee: -d, kind: "discount" }); subtotal -= d; }
  const minFee = num(studio.minProjectFee);
  if (minFee && subtotal < minFee && !draft.allowBelowFloor) { adj.push({ id: "minfee", title: "Minimum project fee adjustment", fee: minFee - subtotal, kind: "minfee" }); subtotal = minFee; }
  const taxPct = num(draft.taxPct ?? studio.taxPct);
  const tax = taxPct > 0 ? Math.round(subtotal * taxPct) / 100 : 0;
  const total = subtotal + tax;
  const depositPct = num(draft.terms?.depositPct ?? studio.terms.depositPct, 50);
  const deposit = roundTo(total * depositPct / 100, step);

  const effRate = b.totalDays > 0 ? subtotal / b.totalDays : 0; // all-in revenue per working day
  const roundsIncluded = num(t.rounds);
  const er = studio.extraRound;
  const extraRoundPrice = er.mode === "flat" ? num(er.flat) : er.mode === "days" ? roundTo(num(er.dayFraction, 0.5) * rate, step) : roundTo(b.production * num(er.pct), step);

  const warnings = [];
  if (floorApplied) warnings.push(`Day rate lifted to your floor of ${studio.currencySymbol}${floor} (the ${t.label} multiplier would have gone below it).`);
  if (effRate && floor && effRate < floor) warnings.push(`All-in revenue is ${studio.currencySymbol}${Math.round(effRate)}/day, under your floor of ${studio.currencySymbol}${floor}/day. You'd be lowballing yourself.`);
  if (goal > 0 && subtotal < goal * 0.98) warnings.push(`${studio.currencySymbol}${Math.round(goal - subtotal).toLocaleString()} under your target of ${studio.currencySymbol}${Math.round(goal).toLocaleString()}.`);
  if (fitted && scale < 1) warnings.push(`Fit-to-target is scaling your prices down to ${Math.round(scale * 100)}% of the ${t.label} estimate.`);
  if (fitted && scale > 1.6) warnings.push(`Fit-to-target is raising prices to ${Math.round(scale * 100)}% of the ${t.label} estimate: make sure the client's budget can take it.`);

  return {
    tier, tierLabel: t.label, tierNote: t.note,
    baseRate: base, rate: Math.round(rate), floorApplied, scale: +scale.toFixed(3), fitted,
    lines: b.lines, extras: b.extras, addOns, custom, adjustments: adj,
    production: b.production, subtotal, tax, taxPct, total, deposit, depositPct, balance: total - deposit,
    totalDays: +b.totalDays.toFixed(1), effRate: Math.round(effRate), roundsIncluded, extraRoundPrice,
    goal, vsGoal: goal ? subtotal - goal : null, warnings,
  };
}

export function priceAll(draft, studio) {
  return Object.fromEntries(TIERS.map((t) => [t, priceQuote(draft, studio, t)]));
}

export function money(n, studio) {
  const sym = studio.currencySymbol || "$";
  const v = Math.abs(n);
  const s = v.toLocaleString("en-US", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return `${n < 0 ? "-" : ""}${sym}${s}`;
}
