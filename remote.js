// Everything that talks to the outside world, through the site's own /api/fetch proxy.
import { extractPage } from "./extract.js";

/** Fetch any URL through the proxy. Returns { status, final, chain, ttfb, ms, ctype, robots, text, error }. */
// Polite crawling: when a site answers 429 (Too Many Requests) or 503, every request slows down,
// waits, and the same URL is retried, so rate limiting isn't reported as broken pages.
const gate = { gap: 0, until: 0, next: 0, limited: new Set() };
const sleep = (ms, signal) => new Promise((res) => { const t = setTimeout(res, ms); signal?.addEventListener("abort", () => { clearTimeout(t); res(); }, { once: true }); });
export function resetGate() { gate.gap = 0; gate.until = 0; gate.next = 0; gate.limited = new Set(); }
export const rateLimitedUrls = () => [...gate.limited];
async function waitTurn(signal) {
  const now = Date.now();
  const at = Math.max(now, gate.until, gate.next);
  gate.next = at + gate.gap;
  if (at > now) await sleep(at - now, signal);
}

export async function proxy(url, opts = {}) {
  for (let attempt = 0; ; attempt++) {
    await waitTurn(opts.signal);
    const r = await proxyOnce(url, opts);
    if (r.status !== 429 && r.status !== 503) {
      if (gate.gap) gate.gap = Math.max(0, Math.round(gate.gap * 0.97) - 5); // speed back up slowly
      if (r.status) gate.limited.delete(url);
      return r;
    }
    // back off for everyone, then retry this URL
    gate.gap = Math.min(2000, Math.max(300, gate.gap * 2));
    gate.until = Date.now() + 3000 * (attempt + 1);
    if (attempt >= 3 || opts.signal?.aborted) { if (r.status === 429) gate.limited.add(url); return r; }
  }
}

async function proxyOnce(url, { max = 3_000_000, accept, signal, bodyless = false, timeout = 30000 } = {}) {
  const q = new URLSearchParams({ url });
  if (accept) q.set("accept", accept);
  // never wait forever on one slow site: give up on this URL after `timeout`, but still honour Cancel
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  try { return await proxyInner(url, q, max, bodyless, ctrl.signal, signal); }
  catch (e) { if (signal?.aborted) throw e; return { status: 0, error: "timeout", final: url, chain: [], text: "" }; }
  finally { clearTimeout(timer); signal?.removeEventListener("abort", onAbort); }
}

async function proxyInner(url, q, max, bodyless, signal, outer) {
  let r;
  try { r = await fetch(`/api/fetch?${q}`, { signal }); }
  catch (e) { if (outer?.aborted) throw e; return { status: 0, error: signal.aborted ? "timeout" : e.message, final: url, chain: [], text: "" }; }
  let m;
  try { m = JSON.parse(decodeURIComponent(r.headers.get("x-mt") || "")); }
  catch { try { await r.body?.cancel(); } catch {} return { status: 0, error: `proxy ${r.status}`, final: url, chain: [], text: "" }; }
  if (bodyless || !r.body) { try { await r.body?.cancel(); } catch {} return { ...m, text: "" }; }
  const reader = r.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size <= max) chunks.push(value);
      else { try { await reader.cancel(); } catch {} break; }
    }
  } catch (e) { if (outer?.aborted) throw e; }
  const buf = new Uint8Array(Math.min(size, max));
  let off = 0;
  for (const c of chunks) { buf.set(c.subarray(0, buf.length - off), off); off += c.length; if (off >= buf.length) break; }
  return { ...m, text: decode(buf, m.ctype), bytes: size };
}

function decode(buf, ctype) {
  let cs = /charset=([\w-]+)/i.exec(ctype || "")?.[1];
  if (!cs) {
    const head = new TextDecoder("latin1").decode(buf.subarray(0, 4096));
    cs = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  }
  try { return new TextDecoder((cs || "utf-8").toLowerCase()).decode(buf); }
  catch { return new TextDecoder("utf-8").decode(buf); }
}

export function normalizeInput(raw) {
  let s = String(raw || "").trim();
  if (!s) throw Object.assign(new Error("invalid"), { code: "invalid_domain" });
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  try { const u = new URL(s); u.hash = ""; return u; }
  catch { throw Object.assign(new Error("invalid"), { code: "invalid_domain" }); }
}

// ---------------- site discovery: home, https/www, robots.txt, sitemaps ----------------
const LOC_RE = /<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi;

export async function discoverSite(domain, signal) {
  const start = normalizeInput(domain);
  let home = await proxy(start.origin + "/", { signal, max: 200_000 });
  if ((!home.status || home.status >= 400) && start.protocol === "https:") {
    const viaHttp = await proxy(`http://${start.host}/`, { signal, max: 200_000 });
    if (viaHttp.status && viaHttp.status < 400) home = viaHttp;
  }
  if (!home.status || home.status >= 400) throw Object.assign(new Error("unreachable"), { code: "unreachable", detail: home.status ? `HTTP ${home.status}` : (home.error || "no response") });
  const finalUrl = new URL(home.final);
  const finalOrigin = finalUrl.origin, host = finalUrl.hostname;
  const bare = host.replace(/^www\./, "");
  const altHost = host.startsWith("www.") ? bare : "www." + bare;

  const [httpRes, altRes, robots, llms] = await Promise.all([
    proxy(`http://${host}/`, { signal, bodyless: true }),
    proxy(`https://${altHost}/`, { signal, bodyless: true }),
    proxy(finalOrigin + "/robots.txt", { signal, max: 500_000, accept: "text/plain,*/*" }),
    proxy(finalOrigin + "/llms.txt", { signal, max: 200_000, accept: "text/plain,text/markdown,*/*", timeout: 15000 }),
  ]);
  const llmsOk = llms.status === 200 && !/<(html|!doctype)/i.test(llms.text.slice(0, 400)) && llms.text.trim().length > 20;
  const robotsOk = robots.status === 200 && !/<html/i.test(robots.text.slice(0, 400));
  const robotsInfo = robotsOk ? parseRobots(robots.text) : null;

  const candidates = new Set(robotsInfo?.sitemaps || []);
  for (const p of ["/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml", "/sitemap-index.xml"]) candidates.add(finalOrigin + p);
  const sitemaps = [], urls = new Set(), visited = new Set();
  const queue = [...candidates];
  const deadline = Date.now() + 50000;
  while (queue.length && visited.size < 60 && urls.size < 10000 && Date.now() < deadline) {
    const batch = queue.splice(0, 5).filter((u) => !visited.has(u));
    batch.forEach((u) => visited.add(u));
    const results = await Promise.all(batch.map((u) => proxy(u, { signal, max: 10_000_000, accept: "application/xml,text/xml,*/*", timeout: 20000 })));
    results.forEach((r, i) => {
      if (r.status !== 200 || !/<(urlset|sitemapindex)/i.test(r.text.slice(0, 3000))) return;
      const isIndex = /<sitemapindex/i.test(r.text.slice(0, 3000));
      const locs = [...r.text.matchAll(LOC_RE)].map((m) => m[1].replace(/&amp;/g, "&").trim());
      sitemaps.push({ url: batch[i], type: isIndex ? "index" : "urlset", count: locs.length });
      if (isIndex) locs.forEach((l) => !visited.has(l) && queue.push(l));
      else for (const l of locs) { if (urls.size >= 10000) break; try { if (new URL(l).hostname.replace(/^www\./, "") === bare) urls.add(l); } catch {} }
    });
  }
  return {
    input: start.href, origin: finalOrigin, host,
    home: { url: home.final, status: home.status, chain: home.chain, ttfb: home.ttfb, sec: home.sec || null },
    llms: llmsOk ? { found: true, size: llms.text.length, links: (llms.text.match(/\]\(https?:\/\//g) || []).length, title: /^#\s+.+/m.test(llms.text) } : { found: false },
    https: {
      final: finalOrigin.startsWith("https:"),
      httpRedirects: !!(httpRes.final && httpRes.final.startsWith("https:")),
      httpStatus: httpRes.status || null,
      hsts: !!home.hsts,
    },
    www: {
      host, altHost,
      altReachable: !!(altRes.status && altRes.status < 400),
      altRedirectsToMain: (() => { try { return new URL(altRes.final).hostname === host; } catch { return false; } })(),
    },
    robots: robotsOk ? { found: true, ...robotsInfo, size: robots.text.length } : { found: false, status: robots.status || null },
    sitemaps, sitemapUrls: [...urls],
  };
}

function parseRobots(txt) {
  const lines = txt.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  const sitemaps = [], groups = [];
  let cur = null, lastWasAgent = false;
  for (const line of lines) {
    const m = /^([\w-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "sitemap") { sitemaps.push(v); continue; }
    if (k === "user-agent") {
      if (!lastWasAgent || !cur) { cur = { agents: [], disallow: [], allow: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (k === "disallow") cur.disallow.push(v);
    if (k === "allow") cur.allow.push(v);
  }
  const star = groups.find((g) => g.agents.includes("*"));
  const google = groups.find((g) => g.agents.some((a) => a === "googlebot"));
  const eff = google || star;
  const blocksAll = !!eff && eff.disallow.includes("/") && !eff.allow.some((a) => a === "/" || a === "/*");
  // AI crawlers: which ones the site lets in (a bot without its own group follows "*")
  const AI_BOTS = ["OAI-SearchBot", "ChatGPT-User", "GPTBot", "Claude-SearchBot", "Claude-User", "ClaudeBot", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended", "CCBot", "Bingbot"];
  const ai = {};
  for (const bot of AI_BOTS) {
    const g = groups.find((x) => x.agents.includes(bot.toLowerCase())) || star;
    // blocking a few paths (cart, account) for everyone is normal; "partial" only when this bot has its own path rules
    ai[bot] = !g ? "allowed" : g.disallow.includes("/") && !g.allow.some((a) => a === "/" || a === "/*") ? "blocked" : g !== star && g.disallow.filter(Boolean).length ? "partial" : "allowed";
    if (g && g !== star) ai[bot] += "*"; // has its own rule
  }
  return { sitemaps, blocksAll, disallow: (eff?.disallow || []).filter(Boolean).slice(0, 50), ai };
}

// ---------------- one page ----------------
export async function getPage(url, signal) {
  const r = await proxy(url, { signal, timeout: 35000 });
  const out = { url, finalUrl: r.final, status: r.status, error: r.error || null, chain: r.chain || [], ttfb: r.ttfb ?? null, ms: r.ms ?? null, contentType: r.ctype || null };
  if (r.text && /html/i.test(r.ctype || "html")) {
    try { Object.assign(out, extractPage(r.text, r.final || url, { robots: r.robots, ctype: r.ctype })); }
    catch (e) { out.parseError = e.message; }
  }
  return out;
}

// ---------------- link statuses ----------------
export async function checkLinks(urls, signal) {
  const out = {};
  const queue = [...urls];
  const worker = async () => {
    while (queue.length) {
      const u = queue.shift();
      const r = await proxy(u, { signal, bodyless: true, timeout: 15000 });
      out[u] = { status: r.status, final: r.final, hops: (r.chain || []).length, error: r.error || null };
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return out;
}

// ---------------- image weights (headers only, no download) ----------------
export async function checkImages(urls, signal) {
  const out = {};
  const queue = [...urls];
  const worker = async () => {
    while (queue.length) {
      const u = queue.shift();
      const r = await proxy(u, { signal, bodyless: true, timeout: 12000, accept: "image/avif,image/webp,image/*,*/*" });
      out[u] = { status: r.status, size: r.size ?? null, type: r.ctype || null };
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return out;
}

// ---------------- PageSpeed (trimmed in the browser) ----------------
const SKIP_MODES = new Set(["notApplicable", "manual", "informative", "error"]);
export async function runPsi(url, strategy, locale, signal) {
  let data;
  try {
    const r = await fetch(`/api/psi?${new URLSearchParams({ url, strategy, locale })}`, { signal });
    data = await r.json();
    if (!r.ok || data.error) return { error: data?.error?.message || `PSI ${r.status}` };
  } catch (e) { if (signal?.aborted) throw e; return { error: e.message }; }

  const lh = data.lighthouseResult || {};
  const audits = lh.audits || {}, cats = lh.categories || {};
  const score = (c) => (cats[c]?.score == null ? null : Math.round(cats[c].score * 100));
  const shortDesc = (d = "") => d.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").split(/(?<=\.)\s/)[0].slice(0, 220);
  const failing = (cat, { metricsGroup = false, threshold = 0.9 } = {}) =>
    (cats[cat]?.auditRefs || [])
      .filter((r) => (metricsGroup ? r.group !== "metrics" : true))
      .map((r) => ({ ref: r, a: audits[r.id] }))
      .filter(({ a, ref }) => a && !SKIP_MODES.has(a.scoreDisplayMode) && a.score !== null && a.score < threshold && (cat === "performance" || ref.weight > 0))
      .map(({ a, ref }) => ({ id: a.id, title: a.title, desc: shortDesc(a.description), score: a.score, display: a.displayValue || null, weight: ref.weight || 0, items: Array.isArray(a.details?.items) ? a.details.items.length : null }))
      .sort((x, y) => x.score - y.score || y.weight - x.weight)
      .slice(0, 25);
  const metric = (id) => audits[id] ? { value: audits[id].numericValue ?? null, display: audits[id].displayValue || null, score: audits[id].score } : null;
  const fm = data.loadingExperience?.metrics || {};
  const field = (k) => fm[k] ? { p75: fm[k].percentile, cat: fm[k].category } : null;
  return {
    url, strategy, finalUrl: lh.finalDisplayedUrl || lh.finalUrl || url, lighthouse: lh.lighthouseVersion || null,
    scores: { performance: score("performance"), accessibility: score("accessibility"), bestPractices: score("best-practices"), seo: score("seo") },
    metrics: { fcp: metric("first-contentful-paint"), lcp: metric("largest-contentful-paint"), tbt: metric("total-blocking-time"), cls: metric("cumulative-layout-shift"), si: metric("speed-index"), tti: metric("interactive") },
    field: { overall: data.loadingExperience?.overall_category || null, lcp: field("LARGEST_CONTENTFUL_PAINT_MS"), inp: field("INTERACTION_TO_NEXT_PAINT"), cls: field("CUMULATIVE_LAYOUT_SHIFT_SCORE"), fcp: field("FIRST_CONTENTFUL_PAINT_MS"), ttfb: field("EXPERIMENTAL_TIME_TO_FIRST_BYTE") },
    opportunities: failing("performance", { metricsGroup: true }),
    accessibility: failing("accessibility", { threshold: 1 }),
    seo: failing("seo", { threshold: 1 }),
    screenshot: audits["final-screenshot"]?.details?.data || null,
    fullPage: lh.fullPageScreenshot?.screenshot ? { data: lh.fullPageScreenshot.screenshot.data, width: lh.fullPageScreenshot.screenshot.width, height: lh.fullPageScreenshot.screenshot.height } : null,
  };
}
