// Tiny DOM helpers + shared state for Quote Copilot.
export const S = { studio: null, ai: null, meta: null, draft: null, quoteId: null, step: 1, page: "new", usedAi: false };

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked") el.checked = !!v;
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
export const $ = (s, r = document) => r.querySelector(s);

export async function api(path, opts = {}) {
  const r = await fetch(`/api${path}`, { method: opts.method || (opts.body ? "POST" : "GET"), headers: { "content-type": "application/json" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (opts.raw) { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText); return r; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}

export function toast(msg, bad = false) {
  const t = h("div", { class: `toast${bad ? " bad" : ""}` }, msg);
  $("#toasts").append(t); setTimeout(() => t.remove(), bad ? 6000 : 2800);
}

export const debounce = (fn, ms = 500) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const uid = (p = "i") => p + Math.random().toString(36).slice(2, 9);

/** Bind an input to obj[key]. opts: num, onChange(value), min, max, step, placeholder, type, rows */
export function bind(el, obj, key, opts = {}) {
  const get = () => obj[key];
  if (el.type === "checkbox") { el.checked = !!get(); el.addEventListener("change", () => { obj[key] = el.checked; opts.onChange?.(el.checked); }); return el; }
  const v = get();
  el.value = v == null ? "" : v;
  el.addEventListener("input", () => {
    let val = el.value;
    if (opts.num) val = val === "" ? (opts.nullable ? null : 0) : +val;
    if (opts.pct) val = val === "" ? 0 : +val / 100;
    obj[key] = val; opts.onChange?.(val);
  });
  return el;
}
export function inp(obj, key, opts = {}) {
  const el = h(opts.tag || "input", { type: opts.type || (opts.num || opts.pct ? "number" : "text"), placeholder: opts.placeholder, min: opts.min, max: opts.max, step: opts.step ?? (opts.num || opts.pct ? "any" : undefined), rows: opts.rows, maxlength: opts.maxlength, "aria-label": opts.label });
  if (opts.pct) { el.value = obj[key] == null ? "" : Math.round(obj[key] * 1000) / 10; el.addEventListener("input", () => { obj[key] = el.value === "" ? 0 : +el.value / 100; opts.onChange?.(obj[key]); }); return el; }
  return bind(el, obj, key, opts);
}
export const area = (obj, key, opts = {}) => inp(obj, key, { ...opts, tag: "textarea", rows: opts.rows || 3 });
export function sel(obj, key, options, opts = {}) {
  const el = h("select", { "aria-label": opts.label }, options.map(([v, l]) => h("option", { value: v }, l)));
  el.value = obj[key] ?? ""; el.addEventListener("change", () => { obj[key] = el.value; opts.onChange?.(el.value); });
  return el;
}
export const field = (label, control, hint) => h("label", { class: "f" }, h("span", { class: "l" }, label, hint ? h("span", { class: "hint" }, hint) : null), control);
export const chk = (label, obj, key, onChange) => h("label", { class: "chk" }, bind(h("input", { type: "checkbox" }), obj, key, { onChange }), label);

export const fmt = (n, s = S.studio) => {
  const sym = s?.currencySymbol || "$", v = Math.abs(n || 0);
  return `${n < 0 ? "-" : ""}${sym}${v.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: v % 1 ? 2 : 0 })}`;
};

let saveT;
export function saveStudioSoon() {
  clearTimeout(saveT);
  saveT = setTimeout(async () => {
    try { const s = await api("/studio", { method: "PUT", body: S.studio }); S.studio = s; } catch (e) { toast(e.message, true); }
  }, 600);
}
export async function saveStudioNow() { clearTimeout(saveT); S.studio = await api("/studio", { method: "PUT", body: S.studio }); }

/** AI polish button for a text field: rewrites obj[key] and updates the control. */
export function polishBtn(getText, setText, kind = "text") {
  const b = h("button", { class: "btn sm ghost", type: "button", title: S.ai?.ready ? "Tidy this wording with AI" : "Connect an AI in Settings to use this" }, "✨ Polish");
  b.addEventListener("click", async () => {
    if (!S.ai?.ready) return toast("Connect an AI in Settings first.", true);
    const t = getText(); if (!t.trim()) return;
    b.disabled = true; b.textContent = "Working…";
    try { const r = await api("/ai/polish", { body: { text: t, kind } }); setText(r.text); } catch (e) { toast(e.message, true); }
    b.disabled = false; b.textContent = "✨ Polish";
  });
  return b;
}
