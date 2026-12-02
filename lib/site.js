// Pull branding hints (name, description, colours, logo, contact) from the user's website.
import net from "node:net";

const BLOCK = /^(localhost|.*\.local|.*\.internal)$/i;
function safeUrl(u) {
  let url;
  try { url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`); } catch { throw new Error("That doesn't look like a web address."); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only http(s) addresses are supported.");
  const h = url.hostname;
  if (BLOCK.test(h) || (net.isIP(h) && /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|::1|fc|fd)/.test(h))) throw new Error("Local addresses aren't allowed here.");
  return url;
}
const meta = (html, re) => (html.match(re) || [])[1]?.trim() || "";
const attr = (tag, name) => (tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']*)["']`, "i")) || [])[1] || "";
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

function colorsFrom(html) {
  const counts = new Map();
  for (const m of html.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    let h = m[1].toLowerCase(); if (h.length === 3) h = [...h].map((c) => c + c).join("");
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4), 16);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max - min < 28) continue;      // greys / black / white
    counts.set(`#${h}`, (counts.get(`#${h}`) || 0) + 1);
  }
  for (const m of html.matchAll(/rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/gi)) {
    const [r, g, b] = [+m[1], +m[2], +m[3]];
    if (Math.max(r, g, b) - Math.min(r, g, b) < 28) continue;
    const h = "#" + [r, g, b].map((v) => Math.min(255, v).toString(16).padStart(2, "0")).join("");
    counts.set(h, (counts.get(h) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c]) => c);
}

async function fetchText(url, ms = 12000) {
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(ms), headers: { "user-agent": "Mozilla/5.0 (QuoteCopilot brand import)", accept: "text/html,*/*" } });
  if (!r.ok) throw new Error(`The site answered ${r.status}.`);
  return { html: (await r.text()).slice(0, 1_500_000), url: r.url };
}
async function fetchImage(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: "follow" });
    const type = (r.headers.get("content-type") || "").split(";")[0];
    if (!r.ok || !/^image\/(png|jpe?g|webp|gif|svg\+xml|x-icon|vnd\.microsoft\.icon)$/.test(type)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 1_500_000) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch { return null; }
}

export async function importBrand(input) {
  const start = safeUrl(input);
  const { html, url } = await fetchText(start.href);
  const base = new URL(url);
  const head = html.slice(0, 200000);
  const title = decode(meta(head, /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)/i) || meta(head, /<title[^>]*>([^<]+)/i)).replace(/\s*[|–—-]\s*.*$/, "").trim();
  const description = decode(meta(head, /<meta[^>]+(?:property=["']og:description["']|name=["']description["'])[^>]+content=["']([^"']+)/i));
  const theme = meta(head, /<meta[^>]+name=["']theme-color["'][^>]+content=["'](#[0-9a-f]{3,6})/i);
  const links = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((t) => /rel=["'][^"']*icon/i.test(t));
  const apple = links.find((t) => /apple-touch-icon/i.test(t));
  const ico = links.find((t) => !/apple-touch/i.test(t) && /\.(png|jpe?g)/i.test(attr(t, "href"))) || links[0];
  const ogImage = meta(head, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i);
  const logoUrl = [apple && attr(apple, "href"), ico && attr(ico, "href")].filter(Boolean).map((h) => new URL(decode(h), base).href)[0];
  const logo = logoUrl ? await fetchImage(logoUrl) : null;
  const ogData = ogImage ? await fetchImage(new URL(decode(ogImage), base).href) : null;
  const email = (html.match(/mailto:([\w.+-]+@[\w-]+\.[\w.-]+)/i) || [])[1] || "";
  const phone = (html.match(/tel:([+\d][\d\s().-]{6,})/i) || [])[1]?.trim() || "";
  const colors = [...new Set([theme, ...colorsFrom(html)].filter(Boolean))].slice(0, 6);
  return { url: base.origin, name: title, description, colors, logo, ogImage: ogData, email, phone };
}
