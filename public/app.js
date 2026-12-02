import { S, h, $, api, toast } from "./ui.js";
import { renderWizard, loadDraftLocal } from "./wizard.js";
import { renderQuotes, renderStudio, renderBrand, renderAI } from "./pages.js";

const NAV = [
  ["new", "New quote", "✦"], ["quotes", "Quotes", "▤"],
  ["grp", "Setup"], ["studio", "Rates & terms", "$"], ["brand", "Branding", "◐"], ["ai", "AI (optional)", "✺"],
];

export async function refreshStatus() {
  const st = await api("/status");
  S.studio = st.studio; S.ai = st.ai; S.meta = st.meta;
  const pill = $("#aiPill");
  pill.textContent = st.ai.ready ? `AI: ${st.ai.label}${st.ai.model ? " · " + st.ai.model : ""}` : "AI off · offline mode";
  pill.className = `pill${st.ai.ready ? " on" : ""}`;
}

export function go(page, opts = {}) {
  S.page = page; if (opts.step) S.step = opts.step;
  history.replaceState(null, "", `#${page}`);
  const nav = $("#sidebar");
  nav.innerHTML = "";
  for (const [id, label, icon] of NAV) {
    if (id === "grp") { nav.append(h("div", { class: "grp" }, label)); continue; }
    nav.append(h("a", { "aria-current": id === page ? "page" : null, tabindex: 0, onclick: () => go(id), onkeydown: (e) => e.key === "Enter" && go(id) }, h("span", { "aria-hidden": "true" }, icon), label));
  }
  $("#sidebar").classList.remove("open"); $("#scrim").classList.remove("show"); $("#scrim").hidden = true;
  const main = $("#main"); main.innerHTML = "";
  ({ new: renderWizard, quotes: renderQuotes, studio: renderStudio, brand: renderBrand, ai: renderAI }[page] || renderWizard)(main);
  window.scrollTo(0, 0);
}

(async () => {
  try { await refreshStatus(); } catch (e) { document.body.append(h("p", { style: "padding:24px" }, "Can't reach the local server: " + e.message)); return; }
  $("#themeBtn").onclick = () => { const d = document.documentElement; const dark = d.dataset.theme ? d.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; d.dataset.theme = dark ? "light" : "dark"; try { localStorage.setItem("qc-theme", d.dataset.theme); } catch { /* */ } };
  try { const t = localStorage.getItem("qc-theme"); if (t) document.documentElement.dataset.theme = t; } catch { /* */ }
  $("#menuBtn").onclick = () => { const o = $("#sidebar").classList.toggle("open"); $("#scrim").hidden = !o; $("#scrim").classList.toggle("show", o); $("#menuBtn").setAttribute("aria-expanded", o); };
  $("#scrim").onclick = () => $("#menuBtn").click();
  loadDraftLocal();
  const page = location.hash.slice(1);
  go(["new", "quotes", "studio", "brand", "ai"].includes(page) ? page : "new");
})();
