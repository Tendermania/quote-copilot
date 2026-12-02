# Quote Copilot: build status / handoff

Local-first app (Node + browser UI, same style as career-copilot): paste a client brief, review the scope,
pick a Lowball / Midball / Highball price, preview and download a branded quote PDF.

## Done
- lib/store.js     JSON store (data/), studio settings + defaults, quote history, numbering
- lib/pricing.js   pricing engine (tiers, rate floor, goal fitting, usage, rush, rounds, deposit). Pure; also served to the browser at /shared/pricing.js
- lib/brief.js     offline brief reader (no AI needed) + normalizeDraft
- lib/pdf.js       pdfkit renderer: one source of truth for the PDF layout
- lib/ai.js        AI layer: Claude, OpenAI-compatible, Ollama / LM Studio (local), Claude Code login
- lib/site.js      import brand name/colours/logo from your website
- server.js        localhost API

## Remaining (see bottom of this file for what's checked off)
- [ ] public/ UI (wizard: Brief > Scope > Pricing > Preview; Quotes; Studio; Brand; Settings)
- [ ] README.md
- [ ] end-to-end test run in a browser
