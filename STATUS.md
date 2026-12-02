# Quote Copilot: status

All planned features are built and tested end to end in a browser (brief -> scope -> tier choice -> preview -> PDF download -> quotes list).
Tested: offline brief reader, pricing engine, PDF rendering (3 pages for a typical quote), tier gating, local-model path against a mock OpenAI-compatible server.

Not tested live: real Claude/OpenAI keys, Ollama with a real model, the website importer against a real site (sandbox network is restricted).

Ideas for later: Framer-specific colour extraction, multiple currencies per quote, e-signature link, invoice PDF from an accepted quote, a "rate card" page.
