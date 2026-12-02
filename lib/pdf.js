// Quote PDF renderer (pdfkit). Everything printed comes from the structured quote, so editing a field
// in the app and regenerating always keeps the same layout, spacing and pagination.
import PDFDocument from "pdfkit";
import { priceQuote, USAGE, PHASES, money } from "./pricing.js";

const FONTS = {
  Helvetica: ["Helvetica", "Helvetica-Bold", "Helvetica-Oblique"],
  Times: ["Times-Roman", "Times-Bold", "Times-Italic"],
  Courier: ["Courier", "Courier-Bold", "Courier-Oblique"],
};
const hex = (c, d) => (/^#[0-9a-f]{6}$/i.test(c || "") ? c : d);
const clean = (s) => String(s ?? "")
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...")
  .replace(/[–—]/g, "-").replace(/→/g, "->").replace(/[•●]/g, "-").replace(/ /g, " ")
  // eslint-disable-next-line no-control-regex
  .replace(/[^\x09\x0a\x20-\x7e -ÿ€]/g, "");

export function fillTerm(str, studio, p, draft) {
  const m = (n) => money(n, studio);
  return clean(String(str || "")
    .replaceAll("{rounds}", String(p.roundsIncluded))
    .replaceAll("{extraRound}", `${m(p.extraRoundPrice)} per round`)
    .replaceAll("{net}", String(draft.terms?.paymentNet ?? studio.terms.paymentNet))
    .replaceAll("{deposit}", `${p.depositPct}%`)
    .replaceAll("{validDays}", String(draft.validDays ?? studio.quote.validDays)));
}

export function timeline(p, draft) {
  const workDays = Math.max(1, p.totalDays);
  const calendarDays = Math.ceil(workDays * 1.5); // review gaps and feedback time
  const weeks = Math.max(1, Math.ceil(calendarDays / 5));
  const order = ["pre", "design", "animation", "audio", "finishing", "other"];
  const byPhase = {};
  for (const l of p.lines) byPhase[l.phase] = (byPhase[l.phase] || 0) + l.days;
  let cursor = 0;
  const out = [];
  for (const ph of order) {
    if (!byPhase[ph]) continue;
    const w = Math.max(1, Math.round((byPhase[ph] / workDays) * weeks));
    out.push({ phase: PHASES[ph], from: cursor + 1, to: cursor + w });
    cursor += w;
  }
  return { weeks: Math.max(cursor, weeks), items: out };
}

export function renderQuotePdf(draft, studio, { watermark = "" } = {}) {
  const p = priceQuote(draft, studio, draft.tier || "mid");
  const brand = studio.brand || {};
  const accent = hex(brand.accent, "#6d4aff"), ink = hex(brand.ink, "#161a28"), soft = hex(brand.soft, "#f1eefe");
  const muted = "#6b7280", rule = "#e5e7eb";
  const [F, FB, FI] = FONTS[brand.font] || FONTS.Helvetica;
  const sec = { timeline: true, assumptions: true, exclusions: true, terms: true, addOns: true, signature: true, ...(draft.sections || {}) };
  const m = (n) => money(n, studio);
  const size = studio.pageSize === "A4" || (!studio.pageSize && studio.currency !== "USD" && studio.currency !== "CAD") ? "A4" : "LETTER";

  const doc = new PDFDocument({ size, margins: { top: 54, bottom: 64, left: 54, right: 54 }, bufferPages: true, info: { Title: `Quote ${draft.number || ""} - ${draft.project.title}`, Author: studio.studio || studio.name || "Studio", Subject: "Project quote" } });
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise((res) => doc.on("end", () => res(Buffer.concat(chunks))));

  const L = doc.page.margins.left, W = doc.page.width - L - doc.page.margins.right, R = L + W;
  const bottom = () => doc.page.height - doc.page.margins.bottom;
  const need = (h) => { if (doc.y + h > bottom()) { doc.addPage(); doc.y = doc.page.margins.top; } };
  const label = (t, x, y, w) => doc.font(FB).fontSize(7.5).fillColor(muted).text(clean(t).toUpperCase(), x, y, { width: w, characterSpacing: 1 });
  const h2 = (t) => { need(60); doc.moveDown(0.9); const y = doc.y; doc.rect(L, y + 1, 3, 13).fill(accent); doc.font(FB).fontSize(12).fillColor(ink).text(clean(t), L + 11, y, { width: W - 11 }); doc.moveDown(0.5); doc.x = L; };
  const para = (t, o = {}) => { doc.font(o.font || F).fontSize(o.size || 9.5).fillColor(o.color || ink).text(clean(t), L, doc.y, { width: o.width || W, lineGap: 2.2, align: o.align || "left" }); };

  // ---- header
  let y0 = doc.y;
  let logoW = 0;
  if (brand.logo && /^data:image\/(png|jpe?g);base64,/.test(brand.logo)) {
    try {
      const buf = Buffer.from(brand.logo.split(",")[1], "base64");
      const img = doc.openImage(buf);
      const h = Math.min(44, img.height), w = Math.min(150, (img.width / img.height) * h);
      doc.image(buf, L, y0, { fit: [150, 44] });
      logoW = w;
    } catch { /* ignore bad logo */ }
  }
  const nm = clean(studio.studio || studio.name || "Your Studio");
  if (!logoW) doc.font(FB).fontSize(18).fillColor(ink).text(nm, L, y0 + 4, { width: W * 0.55 });
  else doc.font(FB).fontSize(9).fillColor(muted).text(nm, L, y0 + 48, { width: W * 0.5 });
  doc.font(FB).fontSize(26).fillColor(accent).text("QUOTE", L, y0, { width: W, align: "right", characterSpacing: 3 });
  doc.font(F).fontSize(8.5).fillColor(muted);
  const dateStr = (d) => new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
  const issued = draft.date || new Date().toISOString().slice(0, 10);
  const valid = new Date(new Date(issued).getTime() + (draft.validDays ?? studio.quote.validDays) * 86400000).toISOString().slice(0, 10);
  doc.text(`No. ${clean(draft.number || "DRAFT")}`, L, y0 + 34, { width: W, align: "right" });
  doc.text(`Issued ${dateStr(issued)}  |  Valid until ${dateStr(valid)}`, L, y0 + 46, { width: W, align: "right" });
  doc.y = y0 + (logoW ? 68 : 62);
  doc.moveTo(L, doc.y).lineTo(R, doc.y).lineWidth(1.5).strokeColor(accent).stroke();
  doc.y += 16;

  // ---- parties
  const colW = (W - 24) / 2, yP = doc.y;
  label("Prepared for", L, yP, colW);
  doc.font(FB).fontSize(11).fillColor(ink).text(clean(draft.client.name || "Client name"), L, yP + 13, { width: colW });
  doc.font(F).fontSize(9).fillColor(muted);
  [draft.client.company, draft.client.email, draft.client.address].filter(Boolean).forEach((t) => doc.text(clean(t), { width: colW }));
  const yA = doc.y;
  label("Prepared by", L + colW + 24, yP, colW);
  doc.font(FB).fontSize(11).fillColor(ink).text(clean(studio.name || studio.studio || "Your name"), L + colW + 24, yP + 13, { width: colW });
  doc.font(F).fontSize(9).fillColor(muted);
  [studio.studio && studio.name ? studio.studio : "", studio.email, studio.phone, studio.website, studio.address, studio.taxId && `Tax ID ${studio.taxId}`].filter(Boolean).forEach((t) => doc.text(clean(t), L + colW + 24, doc.y, { width: colW }));
  doc.y = Math.max(yA, doc.y) + 14;

  // ---- project
  need(120);
  doc.font(FB).fontSize(17).fillColor(ink).text(clean(draft.project.title), L, doc.y, { width: W });
  doc.moveDown(0.35);
  if (draft.text?.intro || draft.project.summary) para(draft.text?.intro || draft.project.summary, { color: "#374151" });
  if (draft.project.objectives) { doc.moveDown(0.4); para(`Objective: ${draft.project.objectives}`, { color: "#374151" }); }
  doc.moveDown(0.8);
  // facts strip
  const tl = timeline(p, draft);
  const facts = [
    ["Delivery", draft.project.deadlineText || `Approx. ${tl.weeks} week${tl.weeks > 1 ? "s" : ""} from kickoff`],
    ["Usage", USAGE[draft.project.usage] + (draft.project.usageTerm ? `, ${draft.project.usageTerm}` : "")],
    ["Revisions included", `${p.roundsIncluded} round${p.roundsIncluded === 1 ? "" : "s"}`],
  ];
  need(54);
  const fy = doc.y, fw = W / facts.length;
  doc.roundedRect(L, fy, W, 44, 6).fill(soft);
  facts.forEach(([k, v], i) => {
    label(k, L + 12 + i * fw, fy + 8, fw - 18);
    doc.font(FB).fontSize(9.5).fillColor(ink).text(clean(v), L + 12 + i * fw, fy + 21, { width: fw - 18, height: 20, ellipsis: true });
  });
  doc.y = fy + 56;

  // ---- investment table
  h2("Scope & investment");
  const cDesc = L, cQty = R - 150, cAmt = R - 80;
  const descW = cQty - cDesc - 14;
  const headerRow = () => {
    const y = doc.y;
    doc.rect(L, y, W, 20).fill(ink);
    doc.font(FB).fontSize(7.5).fillColor("#ffffff");
    doc.text("DESCRIPTION", cDesc + 8, y + 6.5, { characterSpacing: 1 });
    doc.text("QTY", cQty, y + 6.5, { width: 60, align: "center", characterSpacing: 1 });
    doc.text("AMOUNT", cAmt, y + 6.5, { width: 80 - 8, align: "right", characterSpacing: 1 });
    doc.y = y + 20;
  };
  headerRow();
  const row = (title, desc, qty, amount, { strong = false, shade = false, italic = false, sub = "" } = {}) => {
    doc.font(FB).fontSize(9.5);
    const th = doc.heightOfString(clean(title), { width: descW - 8 });
    doc.font(F).fontSize(8.5);
    const dh = desc ? doc.heightOfString(clean(desc), { width: descW - 8, lineGap: 1.5 }) : 0;
    const h = Math.max(26, th + dh + 14 + (sub ? 10 : 0));
    if (doc.y + h > bottom()) { doc.addPage(); doc.y = doc.page.margins.top; headerRow(); }
    const y = doc.y;
    if (shade) doc.rect(L, y, W, h).fill("#fafafa");
    doc.font(strong ? FB : FB).fontSize(9.5).fillColor(italic ? muted : ink).text(clean(title), cDesc + 8, y + 7, { width: descW - 8 });
    if (desc) doc.font(F).fontSize(8.5).fillColor(muted).text(clean(desc), cDesc + 8, y + 7 + th + 2, { width: descW - 8, lineGap: 1.5 });
    if (sub) doc.font(FI).fontSize(7.5).fillColor(muted).text(clean(sub), cDesc + 8, y + h - 12, { width: descW - 8 });
    doc.font(F).fontSize(9.5).fillColor(ink);
    if (qty != null && qty !== "") doc.text(String(qty), cQty, y + 7, { width: 60, align: "center" });
    if (amount != null) doc.font(FB).fontSize(9.5).fillColor(italic ? muted : ink).text(amount, cAmt, y + 7, { width: 80 - 8, align: "right" });
    doc.moveTo(L, y + h).lineTo(R, y + h).lineWidth(0.5).strokeColor(rule).stroke();
    doc.y = y + h;
  };
  const showDays = draft.showDays ?? studio.showDays;
  p.lines.forEach((l, i) => row(l.title, draft.text?.lineDesc?.[l.id] ?? l.description, l.qty > 1 ? `x${l.qty}` : "", m(l.fee), { shade: i % 2 === 1, sub: showDays ? `${l.days} working day${l.days === 1 ? "" : "s"}` : "" }));
  p.extras.forEach((l, i) => row(l.title, l.description, "", m(l.fee), { shade: (p.lines.length + i) % 2 === 1 }));
  p.addOns.filter((a) => a.selected).forEach((a) => row(a.title, a.description, "", m(a.fee)));
  p.custom.forEach((a) => row(a.title, a.description, "", m(a.fee)));
  p.adjustments.forEach((a) => row(a.title, "", "", m(a.fee), { italic: true }));

  // totals
  need(110);
  const tx = R - 220;
  const trow = (k, v, big = false) => {
    const y = doc.y;
    if (big) { doc.roundedRect(tx - 8, y, 228, 28, 5).fill(accent); doc.font(FB).fontSize(11).fillColor("#fff").text(k, tx, y + 8, { width: 110 }); doc.text(v, tx + 100, y + 8, { width: 112, align: "right" }); doc.y = y + 32; }
    else { doc.font(F).fontSize(9.5).fillColor(muted).text(k, tx, y + 3, { width: 110 }); doc.font(FB).fillColor(ink).text(v, tx + 100, y + 3, { width: 112, align: "right" }); doc.y = y + 17; }
  };
  doc.y += 8;
  if (p.tax > 0 || p.adjustments.length) trow("Subtotal", m(p.subtotal));
  if (p.tax > 0) trow(`${studio.taxLabel || "Tax"} (${p.taxPct}%)`, m(p.tax));
  trow(`Total (${studio.currency})`, m(p.total), true);
  doc.font(F).fontSize(8.5).fillColor(muted).text(`Deposit to start: ${m(p.deposit)} (${p.depositPct}%)   |   Balance on delivery: ${m(p.balance)}`, tx - 40, doc.y + 2, { width: 268, align: "right" });
  doc.x = L; doc.y += 14;

  // ---- optional add-ons (unselected)
  const optional = p.addOns.filter((a) => !a.selected && a.title);
  if (sec.addOns && optional.length) {
    h2("Optional add-ons");
    optional.forEach((a) => { need(34); const y = doc.y; doc.font(FB).fontSize(9.5).fillColor(ink).text(clean(a.title), L, y, { width: W - 90 }); doc.font(FB).text(m(a.fee), R - 80, y, { width: 80, align: "right" }); if (a.description) doc.font(F).fontSize(8.5).fillColor(muted).text(clean(a.description), L, doc.y, { width: W - 90 }); doc.moveDown(0.5); });
  }

  // ---- timeline
  if (sec.timeline && tl.items.length) {
    h2("Timeline");
    need(26 + tl.items.length * 18);
    const ty = doc.y, labW = 150, barX = L + labW + 8, barW = W - labW - 8;
    tl.items.forEach((it, i) => {
      const yy = ty + i * 20;
      doc.font(F).fontSize(9).fillColor(ink).text(clean(it.phase), L, yy + 3, { width: labW - 40, lineBreak: false });
      doc.font(F).fontSize(7.5).fillColor(muted).text(`Wk ${it.from}${it.to > it.from ? "-" + it.to : ""}`, L + labW - 40, yy + 4, { width: 40, align: "right", lineBreak: false });
      doc.rect(barX, yy + 4, barW, 9).fill("#f3f4f6");
      const x1 = barX + ((it.from - 1) / tl.weeks) * barW, x2 = barX + (it.to / tl.weeks) * barW;
      doc.roundedRect(x1, yy + 4, Math.max(8, x2 - x1), 9, 3).fill(accent);
    });
    doc.y = ty + tl.items.length * 20 + 4;
    doc.font(FI).fontSize(8).fillColor(muted).text(`Estimated ${tl.weeks} week${tl.weeks > 1 ? "s" : ""} from deposit and receipt of assets, including review time. Prompt feedback keeps this on track.`, L, doc.y, { width: W });
  }

  // ---- assumptions / exclusions
  const list = (title, items) => {
    if (!items.length) return;
    h2(title);
    items.forEach((t) => { need(24); const y = doc.y; doc.circle(L + 4, y + 5.5, 1.6).fill(accent); doc.font(F).fontSize(9).fillColor(ink).text(clean(t), L + 14, y, { width: W - 14, lineGap: 2 }); doc.moveDown(0.3); });
  };
  if (sec.assumptions) list("Assumptions", draft.assumptions);
  if (sec.exclusions) list("Not included", draft.exclusions);

  // ---- terms
  if (sec.terms) {
    h2("Terms");
    const t = { ...studio.terms, ...(draft.terms || {}) };
    const clauses = [["Payment", t.payment], ["Revisions", t.revisions], ["Usage & ownership", t.usage], ["Schedule & assets", t.assets], ["Cancellation", t.cancellation], ["Portfolio credit", t.credit]].filter(([, v]) => v && String(v).trim());
    (draft.customTerms || []).forEach((c) => c.title && c.body && clauses.push([c.title, c.body]));
    clauses.forEach(([k, v]) => {
      const body = fillTerm(v, studio, p, draft);
      doc.font(FB).fontSize(8.5);
      const hh = doc.heightOfString(body, { width: W - 110, lineGap: 1.8 });
      need(Math.min(hh, 60) + 10);
      const y = doc.y;
      doc.font(FB).fontSize(8.5).fillColor(ink).text(clean(k), L, y, { width: 100 });
      doc.font(F).fontSize(8.5).fillColor("#374151").text(body, L + 110, y, { width: W - 110, lineGap: 1.8 });
      doc.y = Math.max(doc.y, y + 12) + 5;
      doc.x = L;
    });
  }

  if (draft.text?.closing) { doc.moveDown(0.6); para(draft.text.closing, { font: FI, color: "#374151" }); }

  // ---- acceptance
  if (sec.signature) {
    need(110);
    h2("Acceptance");
    para(`By signing, ${clean(draft.client.company || draft.client.name || "the client")} accepts this quote (${clean(draft.number || "")}) and its terms for ${m(p.total)} and authorises work to begin on receipt of the deposit.`, { size: 9, color: "#374151" });
    doc.moveDown(1.6);
    const sy = doc.y, half = (W - 30) / 2;
    [["Client signature", L], ["Date", L + half + 30]].forEach(([k, x]) => { doc.moveTo(x, sy).lineTo(x + half, sy).lineWidth(0.8).strokeColor(ink).stroke(); doc.font(F).fontSize(8).fillColor(muted).text(k, x, sy + 4, { width: half }); });
    doc.y = sy + 22;
  }

  // ---- footer on every page
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const fy2 = doc.page.height - 40;
    doc.page.margins.bottom = 0; // allow drawing in the margin without triggering a new page
    doc.moveTo(L, fy2 - 6).lineTo(R, fy2 - 6).lineWidth(0.5).strokeColor(rule).stroke();
    doc.font(F).fontSize(7.5).fillColor(muted).text(clean([studio.studio || studio.name, studio.website, studio.email].filter(Boolean).join("   |   ")), L, fy2, { width: W - 80, lineBreak: false });
    doc.text(`Page ${i + 1} of ${range.count}`, R - 80, fy2, { width: 80, align: "right", lineBreak: false });
    if (watermark) { doc.save(); doc.rotate(-35, { origin: [doc.page.width / 2, doc.page.height / 2] }); doc.font(FB).fontSize(80).fillColor("#000").opacity(0.05).text(watermark, 0, doc.page.height / 2 - 40, { width: doc.page.width, align: "center", lineBreak: false }); doc.restore(); doc.opacity(1); }
  }
  doc.end();
  return done;
}
