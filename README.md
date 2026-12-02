# Quote Copilot

A local-first quoting tool for motion designers. Paste a client brief, review the scope, pick a
**Lowball / Midball / Highball** price, and download a branded, professional quote PDF.
Same style as Career Copilot: a small Node server plus a browser UI, no build step, your data stays on your computer.

## How it works
1. **Brief**: paste the client's email or notes. The app extracts client, deliverables, length, formats, deadline and usage, and fills gaps with sensible assumptions (flagged "assumed"). Works offline; AI makes it smarter.
2. **Scope**: edit everything: client, project summary, line items (days, quantity, complexity, phase), optional add-ons, assumptions and exclusions. Private notes and "questions to ask the client" stay off the PDF.
3. **Pricing**: set your experience level, day rate, floor and target (per project, or monthly goal ÷ projects). See three prices side by side, with how each compares to your target. **You must choose one before the PDF.** Fine-tune the chosen tier: rate multiplier, time buffer, revision rounds, usage multiplier, project-management %, discount, tax, rush, per-line fixed prices, or "fit prices to my target".
4. **Preview & PDF**: live preview of the real PDF. Edit quote number, dates, validity, deposit, which sections appear, intro/closing wording and every terms clause. Download, save, mark won/lost later under **Quotes**.

Because the PDF is generated from the structured quote (never from free-form layout), any edit keeps the same formatting, spacing and page breaks.

## Protecting you from lowballing
- **Day-rate floor** and **minimum project fee**: lowball prices are lifted to your floor unless you tick "Allow below my floor".
- Warnings when all-in revenue per day drops under your floor or the quote lands under your target.
- Highball adds more included revisions, buffer and usage licensing; extra rounds are priced automatically.
- **Quotes** tracks won/lost per tier so you can see whether you can afford to price higher.

## Single-file Windows app
Run `scripts/build-exe.sh` to build `dist/QuoteCopilot.exe`: one file with the app, its pages and every library inside. Double-click it; your browser opens. Your data is saved in a `data` folder next to the `.exe`. (Windows may show a SmartScreen warning because the file isn't code-signed: More info > Run anyway.)

## Setup
Needs [Node.js](https://nodejs.org) 20+.

```bash
npm install
```

```bash
npm start
```

Open http://localhost:5421 (or double-click `start.command` on Mac / `start.bat` on Windows).
Start with **Rates & terms** (your name, rates, defaults) and **Branding** (paste your website to pull colours and your icon, upload a logo).

## AI (optional)
Settings → AI. Choose one:
- **Local model (free, private, no key)**: install [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai), load a model, press *Detect local models*, click the model. Anything OpenAI-compatible works through *Custom*.
- **API key**: Claude, OpenAI, Gemini, DeepSeek, OpenRouter, Groq, Mistral, xAI.
- **Claude Code login**: if the `claude` CLI is installed and signed in, no key is needed.

AI is used only when you press Analyze (with "Read with AI" ticked) or ✨ Polish. If it fails, the app falls back to the offline reader and tells you.

## Privacy
Everything is saved as JSON in `data/` (gitignored), including keys. The server listens on `127.0.0.1` only and rejects requests from other websites. Keys are never sent back to the browser (masked).
**This is meant to be a public repo: never commit `data/` or `.env`.**

## Layout
```
server.js        local HTTP server + JSON API
lib/pricing.js   the pricing engine (also loaded by the browser at /shared/pricing.js)
lib/brief.js     offline brief reader + draft normaliser
lib/pdf.js       PDF renderer (pdfkit)
lib/ai.js        AI providers incl. local models
lib/site.js      website brand importer
lib/store.js     JSON store, studio defaults
public/          the UI (no build step)
```

## Notes
- Prices are estimates of *your* time. Check the generated days against your own experience; they're the main lever.
- The default numbers (rates by level, multipliers, rush %, usage uplifts) are starting points. Change them under Rates & terms.
- This is not legal advice. Have a lawyer review your terms once.
