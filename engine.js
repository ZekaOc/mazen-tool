// Runs an analysis: discover → crawl pages (+ PageSpeed in parallel) → link check → score.
import { buildReport } from "./checks.js";
import { discoverSite, getPage, checkLinks, checkImages, runPsi, resetGate, rateLimitedUrls } from "./remote.js";

const SKIP_EXT = /\.(jpe?g|png|gif|webp|avif|svg|ico|pdf|zip|rar|mp4|mp3|webm|css|js|json|xml|txt|docx?|xlsx?|pptx?)(\?|$)/i;
const strip = (u) => { try { const x = new URL(u); x.hash = ""; for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|msclkid|ref$|srsltid|_ga|mc_)/i.test(k)) x.searchParams.delete(k); x.searchParams.sort(); const path = x.pathname.replace(/%[0-9a-f]{2}/gi, (m) => m.toUpperCase()).replace(/\/index\.(html?|php)$/i, "/").replace(/\/+$/, ""); return x.hostname.toLowerCase().replace(/^www\./, "") + path + (x.search ? x.search : ""); } catch { return u; } };

function disallowed(url, rules) {
  if (!rules?.length) return false;
  try {
    const path = decodeURIComponent(new URL(url).pathname);
    return rules.some((r) => r && r !== "/" && !r.includes("*") && path.startsWith(r));
  } catch { return false; }
}

/** Round-robin by first path segment so a 50-page crawl covers products, posts and categories. */
function diversify(urls) {
  const buckets = new Map();
  for (const u of urls) {
    let seg = "/";
    try { seg = new URL(u).pathname.split("/").filter(Boolean)[0] || "/"; } catch {}
    if (!buckets.has(seg)) buckets.set(seg, []);
    buckets.get(seg).push(u);
  }
  const lists = [...buckets.values()];
  const out = [];
  for (let i = 0; out.length < urls.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

export async function analyze(domain, { limit = 50, lang = "ar", onProgress = () => {}, signal } = {}) {
  resetGate();
  onProgress({ step: "discover" });
  const discover = await discoverSite(domain, signal);
  const homeUrl = discover.home.url;
  const rules = discover.robots?.disallow || [];

  // PageSpeed for the homepage runs alongside the crawl
  const psi = {};
  const psiDone = Promise.all(["mobile", "desktop"].map(async (strategy) => {
    psi[strategy] = await runPsi(homeUrl, strategy, lang, signal);
    if (psi[strategy].error && !signal?.aborted) psi[strategy] = await runPsi(homeUrl, strategy, lang, signal);
  }));

  // crawl
  const queue = [];
  const queued = new Set();
  const push = (u) => {
    if (!u || SKIP_EXT.test(u) || disallowed(u, rules)) return;
    const k = strip(u);
    if (queued.has(k)) return;
    queued.add(k); queue.push(u);
  };
  push(homeUrl);
  diversify(discover.sitemapUrls || []).slice(0, limit * 2).forEach(push);

  const pages = [];
  let inFlight = 0, done = 0;
  const target = () => Math.min(limit, queue.length + 0);
  await new Promise((resolve, reject) => {
    const next = () => {
      if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
      while (inFlight < (limit > 500 ? 10 : 8) && pages.length + inFlight < limit && queue.length) {
        const url = queue.shift();
        inFlight++;
        getPage(url, signal).then((p) => {
          // big crawls: keep only what scoring needs so thousands of pages fit in the browser's memory
          if (limit > 500) {
            if (p.contentText) p.contentText = p.contentText.slice(0, 8000);
            if (p.links) p.links = p.links.slice(0, 250);
            if (p.images) p.images = p.images.slice(0, 60);
            if (p.schema) p.schema.items = p.schema.items.slice(0, 15);
          }
          pages.push({ url, ...p, url });
          if (p.finalUrl) queued.add(strip(p.finalUrl));
          // discover more pages through internal links
          for (const l of p.links || []) if (l.internal && !l.nofollow) push(l.href);
        }).catch((e) => { if (e.name === "AbortError") return reject(e); pages.push({ url, status: 0, error: e.message }); })
          .finally(() => {
            inFlight--; done++;
            onProgress({ step: "pages", done: pages.length, total: Math.min(limit, pages.length + inFlight + queue.length), url });
            next();
          });
      }
      if (inFlight === 0 && (!queue.length || pages.length >= limit)) resolve();
    };
    next();
  });

  // check internal links that point outside the crawled set
  onProgress({ step: "links" });
  const crawled = new Set(pages.flatMap((p) => [strip(p.url), p.finalUrl && strip(p.finalUrl)]).filter(Boolean));
  const unchecked = [...new Set(pages.flatMap((p) => (p.links || []).filter((l) => l.internal).map((l) => l.href)))]
    .filter((u) => !crawled.has(strip(u)) && !SKIP_EXT.test(u)).slice(0, limit > 500 ? 400 : 150);
  const linkStatus = await checkLinks(unchecked, signal);

  // weight of the most-used images (headers only)
  const imgUse = new Map();
  for (const p of pages) for (const im of p.images || []) if (im.src && /^https?:/.test(im.src)) imgUse.set(im.src, (imgUse.get(im.src) || 0) + 1);
  const imgSample = [...imgUse.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit > 500 ? 250 : 120).map(([u]) => u);
  const imageInfo = await checkImages(imgSample, signal);

  onProgress({ step: "psi" });
  await psiDone;

  onProgress({ step: "score" });
  return buildReport({ discover, pages, linkStatus, imageInfo, psi, rateLimited: rateLimitedUrls(), settings: { limit, lang } });
}
