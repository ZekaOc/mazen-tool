// Runs an analysis: discover → crawl pages (+ PageSpeed in parallel) → link check → score.
import { buildReport } from "./checks.js";

const SKIP_EXT = /\.(jpe?g|png|gif|webp|avif|svg|ico|pdf|zip|rar|mp4|mp3|webm|css|js|json|xml|txt|docx?|xlsx?|pptx?)(\?|$)/i;
const strip = (u) => { try { const x = new URL(u); x.hash = ""; return (x.origin + x.pathname).replace(/\/$/, "") + x.search; } catch { return u; } };

async function getJSON(url, opts = {}, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, opts);
      const txt = await r.text();
      try { return JSON.parse(txt); } catch { if (i === tries - 1) return { error: `HTTP ${r.status}` }; }
    } catch (e) {
      if (opts.signal?.aborted) throw e;
      if (i === tries - 1) return { error: e.message };
    }
    await new Promise((r) => setTimeout(r, 800));
  }
}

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
  onProgress({ step: "discover" });
  const discover = await getJSON(`/api/discover?domain=${encodeURIComponent(domain)}`, { signal });
  if (discover.error) {
    const err = new Error(discover.error === "invalid_domain" ? "invalid" : discover.error === "unreachable" ? "unreachable" : discover.error);
    err.code = discover.error;
    throw err;
  }
  const homeUrl = discover.home.url;
  const rules = discover.robots?.disallow || [];

  // PageSpeed for the homepage runs alongside the crawl
  const psi = {};
  const psiDone = Promise.all(["mobile", "desktop"].map(async (strategy) => {
    psi[strategy] = await getJSON(`/api/psi?url=${encodeURIComponent(homeUrl)}&strategy=${strategy}&locale=${lang}`, { signal }, 2);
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
      while (inFlight < 8 && pages.length + inFlight < limit && queue.length) {
        const url = queue.shift();
        inFlight++;
        getJSON(`/api/page?url=${encodeURIComponent(url)}`, { signal }).then((p) => {
          pages.push({ url, ...p, url });
          if (p.finalUrl) queued.add(strip(p.finalUrl));
          // discover more pages through internal links
          for (const l of p.links || []) if (l.internal && !l.nofollow) push(l.href);
        }).catch((e) => { if (e.name === "AbortError") return reject(e); pages.push({ url, status: 0, error: e.message }); })
          .finally(() => {
            inFlight--; done++;
            onProgress({ step: "pages", done: pages.length, total: Math.min(limit, pages.length + inFlight + queue.length) });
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
    .filter((u) => !crawled.has(strip(u)) && !SKIP_EXT.test(u)).slice(0, 120);
  const linkStatus = {};
  for (let i = 0; i < unchecked.length; i += 40) {
    const r = await getJSON("/api/linkcheck", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ urls: unchecked.slice(i, i + 40) }), signal });
    if (r && !r.error) Object.assign(linkStatus, r);
  }

  onProgress({ step: "psi" });
  await psiDone;

  onProgress({ step: "score" });
  return buildReport({ discover, pages, linkStatus, psi, settings: { limit, lang } });
}
