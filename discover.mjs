// GET /api/discover?domain=…  → site-level facts + URLs to crawl.
import { fetchFollow, normalizeInput, json } from "../../lib/net.mjs";

const LOC_RE = /<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]]+?)\s*(?:\]\]>)?\s*<\/loc>/gi;

export default async (req) => {
  let start;
  try { start = normalizeInput(new URL(req.url).searchParams.get("domain")); }
  catch (e) { return json({ error: "invalid_domain", message: e.message }, 400); }

  const home = await fetchFollow(start.origin + "/", { timeout: 15000 });
  if (!home.status || home.status >= 400) {
    return json({ error: "unreachable", status: home.status, detail: home.error || null, input: start.href }, 200);
  }
  const finalOrigin = new URL(home.url).origin;
  const host = new URL(home.url).hostname;
  const bare = host.replace(/^www\./, "");
  const altHost = host.startsWith("www.") ? bare : "www." + bare;

  const [httpRes, altRes, robots] = await Promise.all([
    fetchFollow(`http://${host}/`, { method: "GET", timeout: 10000, maxBytes: 2000 }).catch(() => null),
    fetchFollow(`https://${altHost}/`, { method: "GET", timeout: 10000, maxBytes: 2000 }).catch(() => null),
    fetchFollow(finalOrigin + "/robots.txt", { timeout: 10000, maxBytes: 500000, accept: "text/plain,*/*" }).catch(() => null),
  ]);

  const robotsOk = robots && robots.status === 200 && !/<html/i.test(robots.body.slice(0, 400));
  const robotsTxt = robotsOk ? robots.body.slice(0, 20000) : null;
  const robotsInfo = robotsOk ? parseRobots(robotsTxt) : null;

  // sitemaps
  const candidates = new Set(robotsInfo?.sitemaps || []);
  for (const p of ["/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml", "/sitemap-index.xml"]) candidates.add(finalOrigin + p);
  const sitemapsFound = [];
  const urls = new Set();
  const queue = [...candidates];
  const visited = new Set();
  const deadline = Date.now() + 30000;
  while (queue.length && visited.size < 25 && urls.size < 5000 && Date.now() < deadline) {
    const batch = queue.splice(0, 5).filter((u) => !visited.has(u));
    batch.forEach((u) => visited.add(u));
    const results = await Promise.all(batch.map((u) => fetchFollow(u, { timeout: 12000, maxBytes: 8_000_000, accept: "application/xml,text/xml,*/*" }).catch(() => null)));
    results.forEach((r, i) => {
      if (!r || r.status !== 200 || !/<(urlset|sitemapindex)/i.test(r.body.slice(0, 3000))) return;
      const isIndex = /<sitemapindex/i.test(r.body.slice(0, 3000));
      const locs = [...r.body.matchAll(LOC_RE)].map((m) => m[1].replace(/&amp;/g, "&").trim());
      sitemapsFound.push({ url: batch[i], type: isIndex ? "index" : "urlset", count: locs.length });
      if (isIndex) locs.forEach((l) => !visited.has(l) && queue.push(l));
      else for (const l of locs) { if (urls.size >= 5000) break; try { if (new URL(l).hostname.replace(/^www\./, "") === bare) urls.add(l); } catch {} }
    });
  }
  // de-duplicate sitemaps discovered via several candidate paths (same index)
  return json({
    input: start.href,
    origin: finalOrigin,
    host,
    home: { url: home.url, status: home.status, chain: home.chain, ttfb: home.ttfb, headers: pick(home.headers, ["server", "content-encoding", "strict-transport-security", "x-powered-by", "cache-control"]) },
    https: {
      final: finalOrigin.startsWith("https:"),
      httpRedirects: !!(httpRes && httpRes.url && httpRes.url.startsWith("https:")),
      httpStatus: httpRes?.status ?? null,
      hsts: !!home.headers?.["strict-transport-security"],
    },
    www: {
      host, altHost,
      altReachable: !!(altRes && altRes.status && altRes.status < 400),
      altRedirectsToMain: !!(altRes && altRes.url && new URL(altRes.url).hostname === host),
    },
    robots: robotsOk ? { found: true, ...robotsInfo, size: robotsTxt.length } : { found: false, status: robots?.status ?? null },
    sitemaps: sitemapsFound,
    sitemapUrls: [...urls],
  });
};

function parseRobots(txt) {
  const lines = txt.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  const sitemaps = [];
  const groups = [];
  let cur = null;
  let lastWasAgent = false;
  for (const line of lines) {
    const m = /^([\w-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "sitemap") { sitemaps.push(v); continue; }
    if (k === "user-agent") {
      if (!lastWasAgent || !cur) { cur = { agents: [], disallow: [], allow: [] }; groups.push(cur); }
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
      continue;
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
  return { sitemaps, blocksAll, disallow: (eff?.disallow || []).filter(Boolean).slice(0, 50) };
}

const pick = (o = {}, keys) => Object.fromEntries(keys.filter((k) => o[k]).map((k) => [k, o[k]]));

export const config = { path: "/api/discover" };
