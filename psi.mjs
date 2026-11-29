// GET /api/psi?url=…&strategy=mobile|desktop&locale=ar|en → trimmed Lighthouse data + screenshots.
import { json, assertPublic } from "../../lib/net.mjs";

const SKIP_MODES = new Set(["notApplicable", "manual", "informative", "error"]);

export default async (req) => {
  const p = new URL(req.url).searchParams;
  const url = p.get("url");
  const strategy = p.get("strategy") === "desktop" ? "desktop" : "mobile";
  const locale = p.get("locale") === "en" ? "en" : "ar";
  if (!url) return json({ error: "missing url" }, 400);
  try { await assertPublic(url); } catch (e) { return json({ error: e.message }, 400); }

  const key = (globalThis.Netlify?.env?.get("PAGESPEED_API_KEY")) || process.env.PAGESPEED_API_KEY;
  const api = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  api.searchParams.set("url", url);
  api.searchParams.set("strategy", strategy);
  api.searchParams.set("locale", locale);
  for (const c of ["performance", "accessibility", "best-practices", "seo"]) api.searchParams.append("category", c);
  if (key) api.searchParams.set("key", key);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 56000);
  let data;
  try {
    const r = await fetch(api, { signal: ctrl.signal });
    data = await r.json();
    if (!r.ok) return json({ error: data?.error?.message || `PSI ${r.status}`, status: r.status });
  } catch (e) {
    return json({ error: e.name === "AbortError" ? "timeout" : e.message });
  } finally { clearTimeout(timer); }

  const lh = data.lighthouseResult || {};
  const audits = lh.audits || {};
  const cats = lh.categories || {};
  const score = (c) => (cats[c]?.score == null ? null : Math.round(cats[c].score * 100));
  const shortDesc = (d = "") => d.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").split(/(?<=\.)\s|(?<=۔)\s/)[0].slice(0, 220);

  const failing = (cat, { metricsGroup = false, threshold = 0.9 } = {}) =>
    (cats[cat]?.auditRefs || [])
      .filter((r) => (metricsGroup ? r.group !== "metrics" : true))
      .map((r) => ({ ref: r, a: audits[r.id] }))
      .filter(({ a, ref }) => a && !SKIP_MODES.has(a.scoreDisplayMode) && a.score !== null && a.score < threshold && (cat === "performance" || ref.weight > 0))
      .map(({ a, ref }) => ({
        id: a.id, title: a.title, desc: shortDesc(a.description), score: a.score,
        display: a.displayValue || null, weight: ref.weight || 0,
        items: Array.isArray(a.details?.items) ? a.details.items.length : null,
      }))
      .sort((x, y) => x.score - y.score || y.weight - x.weight)
      .slice(0, 25);

  const metric = (id) => audits[id] ? { value: audits[id].numericValue ?? null, display: audits[id].displayValue || null, score: audits[id].score } : null;
  const fm = data.loadingExperience?.metrics || {};
  const field = (k) => fm[k] ? { p75: fm[k].percentile, cat: fm[k].category } : null;

  return json({
    url, strategy,
    finalUrl: lh.finalDisplayedUrl || lh.finalUrl || url,
    fetchedAt: lh.fetchTime || null,
    lighthouse: lh.lighthouseVersion || null,
    scores: { performance: score("performance"), accessibility: score("accessibility"), bestPractices: score("best-practices"), seo: score("seo") },
    metrics: {
      fcp: metric("first-contentful-paint"), lcp: metric("largest-contentful-paint"), tbt: metric("total-blocking-time"),
      cls: metric("cumulative-layout-shift"), si: metric("speed-index"), tti: metric("interactive"),
    },
    field: {
      overall: data.loadingExperience?.overall_category || null,
      origin: !!data.loadingExperience?.origin_fallback,
      lcp: field("LARGEST_CONTENTFUL_PAINT_MS"), inp: field("INTERACTION_TO_NEXT_PAINT"), cls: field("CUMULATIVE_LAYOUT_SHIFT_SCORE"),
      fcp: field("FIRST_CONTENTFUL_PAINT_MS"), ttfb: field("EXPERIMENTAL_TIME_TO_FIRST_BYTE"),
    },
    opportunities: failing("performance", { metricsGroup: true }),
    accessibility: failing("accessibility", { threshold: 1 }),
    seo: failing("seo", { threshold: 1 }),
    bestPractices: failing("best-practices", { threshold: 1 }).slice(0, 10),
    screenshot: audits["final-screenshot"]?.details?.data || null,
    fullPage: lh.fullPageScreenshot?.screenshot ? { data: lh.fullPageScreenshot.screenshot.data, width: lh.fullPageScreenshot.screenshot.width, height: lh.fullPageScreenshot.screenshot.height } : null,
    thumbs: (audits["screenshot-thumbnails"]?.details?.items || []).filter((_, i, a) => i % Math.ceil(a.length / 5 || 1) === 0).map((t) => t.data).slice(0, 5),
  });
};

export const config = { path: "/api/psi" };
