// Offline brief reader: turns pasted client text into a first-draft scope with sensible day estimates.
// Works with no AI at all. When an AI is connected, lib/ai.js produces the same shape and this file only normalises.

let seq = 0;
export const uid = (p = "i") => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const toNum = (s) => (WORDNUM[String(s).toLowerCase()] ?? parseFloat(s));

export function parseDeadline(text, now = new Date()) {
  const t = text.toLowerCase();
  if (/\b(asap|urgent(ly)?|immediately|rush)\b/.test(t)) return { text: "ASAP", days: 5 };
  let m = t.match(/\b(?:in|within|under|inside)\s+(?:about\s+|around\s+)?(\d+|one|two|three|four|five|six|eight|ten|twelve)\s*(day|week|month)s?\b/);
  if (m) { const n = toNum(m[1]), mult = m[2] === "day" ? 1 : m[2] === "week" ? 7 : 30; return { text: `${n} ${m[2]}${n > 1 ? "s" : ""}`, days: Math.round(n * mult) }; }
  m = t.match(/\b(\d+|one|two|three|four|five|six|eight|ten|twelve)[\s-]*(day|week|month)s?\s+(?:turnaround|turn-around|timeline|deadline|window|lead time)\b/);
  if (m) { const n = toNum(m[1]), mult = m[2] === "day" ? 1 : m[2] === "week" ? 7 : 30; return { text: `${n} ${m[2]}${n > 1 ? "s" : ""}`, days: Math.round(n * mult) }; }
  m = t.match(/\b(?:by|before|on|due|deadline(?:\s*(?:is|of|:))?|launch(?:es|ing)?(?:\s+on)?|live(?:\s+on)?)\s*(?:the\s+)?(?:(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?|(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)/);
  if (m) {
    const mon = MONTHS.indexOf(m[1] || m[4]), day = +(m[2] || m[3]);
    let d = new Date(now.getFullYear(), mon, day);
    if (d < new Date(now.getTime() - 86400000)) d = new Date(now.getFullYear() + 1, mon, day);
    return { text: d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }), days: Math.max(1, Math.round((d - now) / 86400000)) };
  }
  m = t.match(/\b(?:by|before|due|deadline(?:\s*(?:is|of|:))?)\s*(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?/);
  if (m) {
    const a = +m[1], b = +m[2];
    const mon = a > 12 ? b - 1 : a - 1, day = a > 12 ? a : b;
    let d = new Date(m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : now.getFullYear(), mon, day);
    if (!m[3] && d < now) d = new Date(now.getFullYear() + 1, mon, day);
    return { text: d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }), days: Math.max(1, Math.round((d - now) / 86400000)) };
  }
  return { text: "", days: null };
}

function detectUsage(t) {
  if (/\b(tv|television|broadcast|cinema|theatrical|national campaign)\b/.test(t)) return "broadcast";
  if (/\b(perpetuity|perpetual|buy-?out|all media|unlimited usage)\b/.test(t)) return "perpetual";
  if (/\b(paid (?:social|media|ads?|digital)|ads?\b|advertis|youtube ads?|meta ads?|google ads?|pre-?roll|sponsored|media buy)\b/.test(t)) return "paid";
  if (/\b(instagram|tiktok|linkedin|facebook|twitter|social media|reels?|shorts?|youtube channel|social)\b/.test(t)) return "social";
  if (/\b(internal|training|onboarding|town ?hall|pitch deck|presentation|all-?hands|conference|event screens?)\b/.test(t)) return "internal";
  return "web";
}

const DURATION = /(\d+(?:\.\d+)?)\s*(?:-|\s)?\s*(seconds?|secs?|sec|s|minutes?|mins?|min|m)\b/gi;
function durations(text) {
  const out = [];
  for (const m of text.matchAll(DURATION)) {
    const unit = m[2].toLowerCase();
    const n = parseFloat(m[1]);
    const secs = unit.startsWith("m") && unit !== "s" ? n * 60 : n;
    if (secs >= 3 && secs <= 600) out.push({ secs, idx: m.index });
  }
  return out;
}

function style(t) {
  if (/\b(character|characters|rigg?ed|rigging|mascot|walk cycle)\b/.test(t)) return { key: "character", label: "Character animation", per15: 4.5, cx: 1.4 };
  if (/\b(3d|cinema ?4d|c4d|blender|octane|redshift|product render|isometric)\b/.test(t)) return { key: "3d", label: "3D animation", per15: 5, cx: 1.5 };
  if (/\b(live[- ]action|footage|composit|vfx|green screen|rotoscop)\b/.test(t)) return { key: "mixed", label: "Live-action & motion graphics compositing", per15: 3.5, cx: 1.2 };
  if (/\b(kinetic|typograph|text animation|lyric)\b/.test(t)) return { key: "kinetic", label: "Kinetic typography", per15: 1.75, cx: 0.9 };
  if (/\b(ui|app demo|screen recording|interface|product demo|saas)\b/.test(t)) return { key: "ui", label: "UI / product animation", per15: 2.5, cx: 1.1 };
  if (/\b(data ?viz|infographic|charts?|statistics)\b/.test(t)) return { key: "data", label: "Data-driven infographic animation", per15: 2.5, cx: 1.1 };
  return { key: "2d", label: "2D motion graphics", per15: 2.5, cx: 1 };
}

export function parseBrief(text, { now = new Date() } = {}) {
  const t = text.toLowerCase();
  const assumptions = [], exclusions = [], deliverables = [];
  const D = (o) => { deliverables.push({ id: uid(), qty: 1, complexity: 1, assumed: false, included: true, ...o }); };

  const email = (text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [])[0] || "";
  let name = (text.match(/(?:^|\n)\s*(?:from|name|contact|client)\s*[:\-]\s*([^\n,<(]+)/i) || [])[1]?.trim() || "";
  if (!name) name = (text.match(/\b(?:[Ii]'?m|[Ii] am|[Tt]his is|[Mm]y name is|[Ii]t'?s)\s+([A-Z][a-z]+(?:\s[A-Z][a-z'-]+)?)\b/) || [])[1] || "";
  if (!name) name = (text.match(/(?:regards|thanks|cheers|best|sincerely)[,!]?\s*\n+\s*([A-Z][a-z]+(?: [A-Z][a-z'-]+){0,2})/) || [])[1] || "";
  let company = (text.match(/(?:^|\n)\s*(?:company|brand|agency|studio|organi[sz]ation)\s*[:\-]\s*([^\n]+)/i) || [])[1]?.trim() || "";
  if (!company) company = (text.match(/\b(?:[Ii]'?m|[Ii] am|[Tt]his is)\s+[A-Z][a-z]+(?:\s[A-Z][a-z'-]+)?\s+(?:from|at|with|of)\s+([A-Z][\w&'.-]*(?:\s+[A-Z][\w&'.-]*){0,3}?)(?=\s*[(,.\n]|\s+(?:and|we|our|is|are)\b|$)/) || [])[1] || "";
  if (!company) company = (text.match(/\b(?:at|with|for)\s+([A-Z][\w&'.-]*(?:\s+[A-Z][\w&'.-]*){0,3})\b(?=[,.\s]*(?:we|and|our|is|are|need|looking|and))/) || [])[1] || "";
  let title = (text.match(/(?:^|\n|[.!?]\s+)\s*(?:project|title|subject|re)\s*[:\-]\s*([^\n.]+)/i) || [])[1]?.trim() || "";

  const dl = parseDeadline(text, now);
  const usage = detectUsage(t);
  const st = style(t);
  const durs = durations(text);
  const mainSecs = durs.length ? Math.max(...durs.map((d) => d.secs)) : 0;

  const budget = (() => {
    const m = text.match(/budget[^$\n]{0,40}\$?\s*([\d,]+(?:\.\d+)?)\s*(k|K)?/i) || text.match(/\$\s?([\d,]+(?:\.\d+)?)\s*(k|K)?\s*(?:budget|max|ceiling|to spend)/i);
    if (!m) return 0;
    const v = parseFloat(m[1].replace(/,/g, ""));
    return m[2] ? v * 1000 : v;
  })();

  const has = (re) => re.test(t);
  const scriptProvided = has(/script[^.\n]{0,25}(provided|ready|approved|final|attached|done)|(?:we|i)(?:'ve| have)[^.\n]{0,20}script|script is (?:ready|done|final)/);
  const wantsVO = has(/\b(voice ?over|vo\b|narrat|voice talent)\b/);
  const wantsMusic = has(/\b(music|soundtrack|score|sound design|sfx|audio mix)\b/);
  const aspectMatches = [...new Set([...(t.matchAll(/\b(16\s?:\s?9|9\s?:\s?16|1\s?:\s?1|4\s?:\s?5|4\s?:\s?3|21\s?:\s?9)\b/g))].map((m) => m[1].replace(/\s/g, "")))];
  if (has(/\b(reels?|tiktok|shorts?|stories)\b/) && !aspectMatches.includes("9:16")) aspectMatches.push("9:16");
  if (has(/\b(youtube|website|web|tv|broadcast|landing)\b/) && !aspectMatches.includes("16:9")) aspectMatches.unshift("16:9");
  if (!aspectMatches.includes("16:9")) aspectMatches.unshift("16:9");
  const statedFormats = aspectMatches.length > 1;
  const formats = aspectMatches;
  if (!statedFormats) assumptions.push("Delivery in 16:9 HD (1920x1080) H.264 unless otherwise specified.");

  const countOf = (re) => { const m = t.match(re); return m ? Math.max(1, Math.round(toNum(m[1]))) : 0; };
  const nCutdowns = countOf(/(\d+|one|two|three|four|five|six|eight|ten)\s*(?:x\s*)?(?:cut-?downs?|cut-?offs?|short(?:er)? (?:versions?|edits?)|social (?:clips|cuts|edits)|teasers?)/);
  const nLower = countOf(/(\d+|one|two|three|four|five|six|eight|ten|twelve)\s*(?:x\s*)?lower[- ]?thirds?/);
  const nGifs = countOf(/(\d+|one|two|three|four|five|six|eight|ten|twelve|fifteen|twenty)\s*(?:x\s*)?(?:gifs?|loops?|stickers?|animated (?:icons?|logos?))/);
  const nVideos = countOf(/(\d+|one|two|three|four|five|six|eight|ten)\s*(?:x\s*)?(?:(?:explainer |animated |motion )?videos?|spots?|ads?|animations?|films?|promos?)/);
  const isSting = has(/\b(logo (?:sting|reveal|animation|intro)|animated logo|ident|bumper|intro\b|outro\b)/);
  const isTitles = has(/\b(title sequence|opening titles?|main titles?|credits)\b/);
  const isLower = nLower > 0 || has(/\blower[- ]?thirds?\b/);

  if (!title) {
    const kind = isTitles ? "Title sequence" : isSting && !mainSecs ? "Logo animation" : isLower && !mainSecs ? "Lower thirds package" : `${st.key === "2d" ? "Motion graphics" : st.label} video`;
    title = `${company ? company + " " : ""}${kind}`.trim();
  }

  // main film
  if (mainSecs && !(isSting && mainSecs <= 10) && !isLower || (mainSecs >= 20)) {
    const secs = mainSecs || 30;
    const count = nVideos || 1;
    const sb = +(0.5 + (secs / 30) * 0.75).toFixed(2);
    const des = +(1 + (secs / 30) * 1).toFixed(2);
    const anim = +((secs / 15) * st.per15).toFixed(2);
    if (!scriptProvided) D({ title: "Script & storyboard", description: `Concept development, script polish and a frame-by-frame storyboard for the ${secs}s film.`, qty: count, days: sb, phase: "pre", assumed: true });
    else D({ title: "Storyboard", description: "Storyboard built from the supplied script for approval before design begins.", qty: count, days: +(sb * 0.6).toFixed(2), phase: "pre" });
    D({ title: "Style frames & design", description: "Key frames establishing look, colour, typography and illustration style, approved before animation.", qty: count, days: des, phase: "design", complexity: st.cx });
    D({ title: `${st.label}${count > 1 ? " (per film)" : ""}`, description: `${secs}-second animated film: rigging, animation, transitions and polish.`, qty: count, days: anim, phase: "animation", complexity: 1 });
    D({ title: "Sound design & mix", description: `${wantsMusic ? "Music licensing/selection, " : ""}sound effects and a final mix${wantsVO ? ", including voiceover direction" : ""}.`, qty: count, days: +(0.5 + secs / 60).toFixed(2), phase: "audio", assumed: !wantsMusic && !wantsVO });
    if (!wantsMusic && !wantsVO) assumptions.push("Licensed music and sound effects are included; voiceover talent fees are not (billed at cost if needed).");
    if (wantsVO) assumptions.push("Voiceover talent is hired by the studio and billed at cost; the client approves the audition shortlist.");
    D({ title: "Final render & delivery", description: `Master export${formats.length > 1 ? ` plus ${formats.filter((f) => f !== "16:9").join(", ")} versions` : " as a web-ready H.264 file"}.`, days: +(0.5 + 0.25 * formats.length).toFixed(2), phase: "finishing", assumed: !statedFormats });
  }

  if (isSting) D({ title: "Logo animation / sting", description: `Short animated logo reveal${mainSecs && mainSecs <= 10 ? ` (${mainSecs}s)` : " (5-8s)"} with sound hit, delivered with alpha and standard formats.`, days: 3, phase: "animation", assumed: !(mainSecs && mainSecs <= 10) });
  if (isTitles) D({ title: "Title sequence", description: "Designed and animated title sequence including credits.", days: Math.max(5, +(mainSecs / 5).toFixed(1)), phase: "animation", complexity: 1.2 });
  if (isLower) D({ title: "Lower thirds package", description: `Template-based lower thirds${nLower ? ` (${nLower} versions)` : ""}, with editable text for the client's editor.`, days: +(1 + 0.5 * Math.max(nLower, 3)).toFixed(2), phase: "animation", assumed: !nLower });
  if (nCutdowns) D({ title: "Cutdowns / social versions", description: `${nCutdowns} shorter edits re-timed from the master, in the formats listed.`, qty: nCutdowns, days: 0.75, phase: "finishing" });
  if (nGifs) D({ title: "Loops & animated assets", description: `${nGifs} looping animated assets (GIF / MP4 / Lottie as needed).`, qty: nGifs, days: 0.5, phase: "animation" });
  if (formats.length > 1 && !nCutdowns && mainSecs) D({ title: "Additional aspect-ratio versions", description: `Re-framed deliverables for ${formats.filter((f) => f !== "16:9").join(", ")}.`, qty: formats.length - 1, days: 0.75, phase: "finishing", assumed: true });

  if (!deliverables.length) {
    D({ title: "Concept & storyboard", description: "Creative direction, script and storyboard for approval.", days: 1.5, phase: "pre", assumed: true });
    D({ title: "Design", description: "Style frames establishing the look and feel.", days: 2, phase: "design", assumed: true });
    D({ title: st.label, description: "Animation, transitions and polish.", days: 5 * st.cx, phase: "animation", assumed: true });
    D({ title: "Sound & delivery", description: "Sound design, mix and final exports.", days: 1.5, phase: "finishing", assumed: true });
    assumptions.push("No length or format was stated, so a typical 30-45 second piece was assumed. Adjust the line items once you've confirmed with the client.");
  }

  if (!scriptProvided && mainSecs) assumptions.push("Script, brand guidelines and logo files are supplied by the client; scriptwriting beyond light polish is quoted separately.");
  else assumptions.push("Brand guidelines, logos and source assets are supplied by the client before kickoff.");
  assumptions.push("Quote is based on the brief as received; changes to scope, length or deliverables are re-quoted before work proceeds.");
  exclusions.push("Voiceover talent fees, stock footage/music beyond what is listed, and printing/hosting are excluded unless itemised.");
  if (!has(/\b(live[- ]action|footage|shoot)\b/)) exclusions.push("Filming or production of live-action footage.");

  const names = deliverables.map((d) => d.title.toLowerCase().replace(/ \(per film\)/, ""));
  const listed = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
  const questions = [];
  if (!dl.text) questions.push("What is the delivery date, and are there fixed review or launch dates?");
  if (!mainSecs && !isSting && !isLower) questions.push("How long should the final piece be?");
  if (!scriptProvided) questions.push("Is there an approved script, or do you need help writing one?");
  if (!statedFormats) questions.push("Which aspect ratios and platforms do you need delivered?");
  if (!wantsVO && mainSecs) questions.push("Will it have a voiceover? Do you have talent, or should we source it?");
  if (!budget) questions.push("Is there a budget range I should work within?");
  questions.push("Who gives feedback, and how many people need to approve each stage?");
  const summary = `${mainSecs ? `A ${mainSecs}-second ${st.label.toLowerCase()} piece` : `A ${st.label.toLowerCase()} project`}${company ? ` for ${company}` : ""}. This quote covers ${listed}, delivered as outlined below.`;
  return {
    source: "offline", brief: text.slice(0, 20000),
    client: { name, company, email },
    project: { title, summary, objectives: "", audience: "", usage, usageTerm: "", deadlineText: dl.text, deadlineDays: dl.days, budgetHint: budget, rush: null },
    deliverables, assumptions, exclusions, questions,
    notes: [
      "Read offline from the text. Connect an AI in Settings for deeper reading.",
      ...(budget ? [`The client mentioned a budget around ${budget.toLocaleString()}. It's kept private and is not printed on the quote.`] : []),
    ],
  };
}

/** Make any draft (offline or AI) safe: right types, ids, defaults, numeric ranges. */
export function normalizeDraft(d = {}) {
  const num = (v, def, lo = 0, hi = 1e6) => { const n = +v; return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
  const s = (v, max = 4000) => (v == null ? "" : String(v).slice(0, max));
  const arr = (v) => (Array.isArray(v) ? v : []);
  const phases = ["pre", "design", "animation", "audio", "finishing", "other"];
  const usages = ["internal", "web", "social", "paid", "broadcast", "perpetual"];
  const p = d.project || {};
  return {
    source: d.source || "manual", brief: s(d.brief, 20000),
    client: { name: s(d.client?.name, 120), company: s(d.client?.company, 120), email: s(d.client?.email, 160), address: s(d.client?.address, 300) },
    project: {
      title: s(p.title, 160) || "Motion design project", summary: s(p.summary, 1500), objectives: s(p.objectives, 1200), audience: s(p.audience, 400),
      usage: usages.includes(p.usage) ? p.usage : "web", usageTerm: s(p.usageTerm, 80), deadlineText: s(p.deadlineText, 80),
      deadlineDays: p.deadlineDays === null || p.deadlineDays === "" || p.deadlineDays === undefined ? null : num(p.deadlineDays, null, 0, 1000),
      budgetHint: num(p.budgetHint, 0), rush: p.rush === true ? true : p.rush === false ? false : null,
    },
    deliverables: arr(d.deliverables).slice(0, 40).map((x) => ({
      id: s(x.id, 40) || uid(), title: s(x.title, 140) || "Deliverable", description: s(x.description, 600),
      qty: num(x.qty, 1, 0, 500), days: num(x.days, 1, 0, 200), complexity: num(x.complexity, 1, 0.3, 4),
      phase: phases.includes(x.phase) ? x.phase : "other", assumed: !!x.assumed, included: x.included !== false,
      priceOverride: x.priceOverride > 0 ? +x.priceOverride : 0,
    })),
    addOns: arr(d.addOns).slice(0, 20).map((x) => ({ id: s(x.id, 40) || uid("a"), title: s(x.title, 140), description: s(x.description, 300), price: num(x.price, 0), selected: x.selected !== false })),
    customLines: arr(d.customLines).slice(0, 20).map((x) => ({ id: s(x.id, 40) || uid("c"), title: s(x.title, 140), description: s(x.description, 300), price: num(x.price, 0) })),
    assumptions: arr(d.assumptions).map((x) => s(x, 400)).filter(Boolean).slice(0, 20),
    exclusions: arr(d.exclusions).map((x) => s(x, 400)).filter(Boolean).slice(0, 20),
    questions: arr(d.questions).map((x) => s(x, 300)).filter(Boolean).slice(0, 12),
    notes: arr(d.notes).map((x) => s(x, 400)).filter(Boolean).slice(0, 10),
    ...(d.tier ? { tier: d.tier } : {}),
  };
}

/** Default optional add-ons offered on every quote (unselected until you tick them). */
export function defaultAddOns(studio, hasAudioLine = true) {
  return [
    { id: uid("a"), title: "Voiceover (professional talent)", description: "Casting, direction and a licensed read, billed at cost plus 10%.", price: 450, selected: false },
    { id: uid("a"), title: "Extra revision round", description: "One additional consolidated round of feedback.", price: 0, selected: false, rounds: true },
    { id: uid("a"), title: "Source project files hand-off", description: "Organised AE / C4D project with fonts and assets for in-house editing.", price: 600, selected: false },
  ].filter((a) => !a.rounds);
}
