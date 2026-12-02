import fs from "node:fs";
import { studio } from "../lib/store.js";
import { parseBrief, normalizeDraft, defaultAddOns } from "../lib/brief.js";
import { renderQuotePdf } from "../lib/pdf.js";
import { priceAll } from "../lib/pricing.js";

const s = studio();
s.name = "Alex Rivera"; s.studio = "Rivera Motion"; s.email = "hello@riveramotion.com"; s.website = "riveramotion.com";
const draft = normalizeDraft(parseBrief("Hi! I'm Sam Lee from Acme Corp (sam@acme.com). Project: Product launch explainer. We need a 60 second animated explainer in 2D, plus 3 cutdowns for Instagram reels and LinkedIn. Script is ready. Need voiceover and music. Needed by December 20. Usage: paid social ads."));
draft.addOns = defaultAddOns(s);
draft.number = "Q-2026-001"; draft.tier = "mid";
const all = priceAll(draft, s);
console.log(Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.total])));
for (const tier of ["low", "mid", "high"]) {
  const buf = await renderQuotePdf({ ...draft, tier }, s);
  fs.writeFileSync(process.env.OUT || `/tmp/quote-${tier}.pdf`, buf);
  console.log(tier, buf.length, buf.slice(0, 5).toString());
}
