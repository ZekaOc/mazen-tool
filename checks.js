// Turns crawl data into sections, issues and scores.
import { detectKeyword, overlap, normalize, slugText } from "./keywords.js";

export const SECTIONS = ["meta", "headings", "content", "images", "keywords", "links", "schema", "technical", "speed", "mobile"];
export const WEIGHTS = { meta: 12, headings: 8, content: 14, images: 8, keywords: 12, links: 10, schema: 8, technical: 14, speed: 7, mobile: 7 };
const DEDUCT = { critical: 35, warning: 20, notice: 8 };
const THIN = { product: 150, article: 600, page: 250, category: 150, home: 250 };

export const len = (s) => [...String(s || "")].length;
export const strip = (u) => { try { const x = new URL(u); x.hash = ""; for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|msclkid|ref$|srsltid|_ga|mc_)/i.test(k)) x.searchParams.delete(k); x.searchParams.sort(); const path = x.pathname.replace(/%[0-9a-f]{2}/gi, (m) => m.toUpperCase()).replace(/\/index\.(html?|php)$/i, "/").replace(/\/+$/, ""); return x.hostname.toLowerCase().replace(/^www\./, "") + path + (x.search ? x.search : ""); } catch { return u; } };

export class Section {
  constructor(id) { this.id = id; this.issues = []; this.passed = []; this.data = {}; this.score = null; }
  /** pages: array of {url, note?}; total: denominator for the ratio */
  check(id, sev, pages, total, extra = {}) {
    if (pages.length) this.issues.push({ id, sev, count: pages.length, total: Math.max(total, pages.length), pages: pages.slice(0, 200), ...extra });
    else if (total > 0) this.passed.push(id);
  }
  site(id, sev, failed, extra = {}) {
    if (failed) this.issues.push({ id, sev, count: 1, total: 1, pages: [], site: true, ...extra });
    else this.passed.push(id);
  }
  compute() {
    let d = 0;
    for (const i of this.issues) {
      const ratio = i.site ? 1 : Math.min(1, i.count / (i.total || 1));
      d += DEDUCT[i.sev] * (0.2 + 0.8 * ratio) * (i.lh ? 0.5 : 1);
    }
    // diminishing curve: each extra problem still costs points, but the score never collapses to 0 from many small ones
    this.score = Math.round(100 * Math.exp(-d / 75));
    // a section with an unresolved critical problem can't look "good"
    if (this.issues.some((i) => i.sev === "critical" && !i.lh)) this.score = Math.min(this.score, 69);
    const order = { critical: 0, warning: 1, notice: 2 };
    this.issues.sort((a, b) => order[a.sev] - order[b.sev] || b.count / b.total - a.count / a.total);
    return this;
  }
}

export const groupDupes = (pages, keyFn) => {
  const m = new Map();
  for (const p of pages) {
    const k = keyFn(p);
    if (!k) continue;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(p);
  }
  return [...m.entries()].filter(([, v]) => v.length > 1);
};

export function buildReport({ discover, pages, linkStatus = {}, psi = {}, settings = {} }) {
  // one record per final URL: a redirect that lands on an already-crawled page isn't a second page
  const byFinal = new Map();
  for (const p of pages.filter((p) => p.status === 200 && p.title !== undefined)) {
    const k = strip(p.finalUrl || p.url);
    const prev = byFinal.get(k);
    if (!prev || ((prev.chain || []).length && !(p.chain || []).length)) byFinal.set(k, p);
  }
  const okPages = [...byFinal.values()];
  const indexable = okPages.filter((p) => !p.noindex);
  const P = indexable.length ? indexable : okPages;
  const N = P.length;
  const ref = (p, note) => ({ url: p.finalUrl || p.url, ...(note !== undefined ? { note: String(note).slice(0, 160) } : {}) });
  const sections = {};
  const S = (id) => (sections[id] = new Section(id));

  // keywords per page (needed by several sections)
  for (const p of okPages) p.kw = detectKeyword(p);

  // ---------------- META ----------------
  {
    const s = S("meta");
    s.check("title_missing", "critical", P.filter((p) => !p.title).map((p) => ref(p)), N);
    s.check("title_long", "warning", P.filter((p) => len(p.title) > 60).map((p) => ref(p, `${len(p.title)} · ${p.title}`)), N);
    s.check("title_short", "notice", P.filter((p) => p.title && len(p.title) < 30).map((p) => ref(p, `${len(p.title)} · ${p.title}`)), N);
    const td = groupDupes(P, (p) => p.title && normalize(p.title));
    s.check("title_duplicate", "warning", td.flatMap(([, g]) => g.map((p) => ref(p, p.title))), N, { groups: td.map(([, g]) => g.map((p) => p.finalUrl || p.url)) });
    s.check("title_multiple", "notice", P.filter((p) => p.titleCount > 1).map((p) => ref(p, p.titleCount)), N);
    s.check("desc_missing", "warning", P.filter((p) => !p.description).map((p) => ref(p)), N);
    s.check("desc_long", "notice", P.filter((p) => len(p.description) > 160).map((p) => ref(p, `${len(p.description)}`)), N);
    s.check("desc_short", "notice", P.filter((p) => p.description && len(p.description) < 70).map((p) => ref(p, `${len(p.description)} · ${p.description}`)), N);
    const dd = groupDupes(P, (p) => p.description && normalize(p.description));
    s.check("desc_duplicate", "warning", dd.flatMap(([, g]) => g.map((p) => ref(p, p.description))), N);
    s.check("og_missing", "notice", P.filter((p) => !p.og?.title || !p.og?.image).map((p) => ref(p)), N);
    const tl = P.map((p) => len(p.title)).filter(Boolean), dl = P.map((p) => len(p.description)).filter(Boolean);
    s.data = {
      titleAvg: tl.length ? Math.round(tl.reduce((a, b) => a + b, 0) / tl.length) : 0,
      descAvg: dl.length ? Math.round(dl.reduce((a, b) => a + b, 0) / dl.length) : 0,
      withTitle: P.filter((p) => p.title).length, withDesc: P.filter((p) => p.description).length, total: N,
    };
    s.compute();
  }

  // ---------------- HEADINGS ----------------
  {
    const s = S("headings");
    const h1s = (p) => (p.headings || []).filter((h) => h.l === 1);
    s.check("h1_missing", "critical", P.filter((p) => !h1s(p).length).map((p) => ref(p)), N);
    s.check("h1_multiple", "warning", P.filter((p) => h1s(p).length > 1).map((p) => ref(p, h1s(p).map((h) => h.t).join(" | "))), N);
    const hd = groupDupes(P.filter((p) => h1s(p).length), (p) => normalize(h1s(p)[0].t));
    s.check("h1_duplicate", "warning", hd.flatMap(([, g]) => g.map((p) => ref(p, h1s(p)[0].t))), N);
    s.check("h1_long", "notice", P.filter((p) => h1s(p).some((h) => len(h.t) > 70)).map((p) => ref(p, h1s(p)[0].t)), N);
    s.check("heading_skip", "notice", P.filter((p) => {
      const hs = p.headings || [];
      for (let i = 1; i < hs.length; i++) if (hs[i].l - hs[i - 1].l > 1) return true;
      return false;
    }).map((p) => {
      const hs = p.headings; let note = "";
      for (let i = 1; i < hs.length; i++) if (hs[i].l - hs[i - 1].l > 1) { note = `H${hs[i - 1].l} → H${hs[i].l}`; break; }
      return ref(p, note);
    }), N);
    s.check("no_h2", "notice", P.filter((p) => p.wordCount > 300 && !(p.headings || []).some((h) => h.l === 2)).map((p) => ref(p, `${p.wordCount}`)), N);
    s.compute();
  }

  // ---------------- CONTENT ----------------
  {
    const s = S("content");
    s.check("content_empty", "warning", P.filter((p) => p.wordCount < 50).map((p) => ref(p, p.wordCount)), N);
    s.check("content_thin", "warning", P.filter((p) => p.wordCount >= 50 && p.wordCount < (THIN[p.type] || 250)).map((p) => ref(p, `${p.type} · ${p.wordCount}`)), N);
    const cd = groupDupes(P, (p) => p.contentHash);
    s.check("content_duplicate", "critical", cd.flatMap(([, g]) => g.map((p) => ref(p))), N, { groups: cd.map(([, g]) => g.map((p) => p.finalUrl || p.url)) });
    s.check("text_ratio_low", "notice", P.filter((p) => p.textRatio < 10).map((p) => ref(p, `${p.textRatio}%`)), N);
    const byType = {};
    for (const p of P) { const t = (byType[p.type] ||= { count: 0, words: 0 }); t.count++; t.words += p.wordCount; }
    for (const t of Object.values(byType)) t.avg = Math.round(t.words / t.count);
    s.data = { byType, shortest: [...P].sort((a, b) => a.wordCount - b.wordCount).slice(0, 8).map((p) => ({ url: p.finalUrl || p.url, words: p.wordCount, type: p.type })) };
    s.compute();
  }

  // ---------------- IMAGES ----------------
  {
    const s = S("images");
    const seen = new Map();
    for (const p of P) for (const im of p.images || []) if (!seen.has(im.src)) seen.set(im.src, { ...im, page: p.finalUrl || p.url });
    const imgs = [...seen.values()].filter((i) => i.src && i.src !== "data:");
    const T = imgs.length;
    const im = (i, note) => ({ url: i.src, note: note ?? i.page });
    s.check("img_alt_missing", "warning", imgs.filter((i) => i.alt === null).map((i) => im(i)), T);
    s.check("img_alt_empty", "notice", imgs.filter((i) => i.alt === "").map((i) => im(i)), T * 2); // softer: empty alt can be decorative
    s.check("img_alt_long", "notice", imgs.filter((i) => len(i.alt) > 125).map((i) => im(i, i.alt)), T);
    s.check("img_no_dims", "notice", imgs.filter((i) => !i.dims).map((i) => im(i)), T);
    s.check("img_old_format", "notice", imgs.filter((i) => /^(jpe?g|png|gif|bmp)$/.test(i.ext)).map((i) => im(i)), T);
    s.check("img_no_lazy", "notice", P.filter((p) => (p.images || []).length > 4 && !(p.images || []).some((i) => i.lazy)).map((p) => ref(p, (p.images || []).length)), N);
    s.data = { total: T, withAlt: imgs.filter((i) => i.alt).length, modern: imgs.filter((i) => /^(webp|avif|svg)$/.test(i.ext)).length };
    s.compute();
  }

  // ---------------- KEYWORDS ----------------
  {
    const s = S("keywords");
    const K = P.filter((p) => p.type !== "home" || p.kw?.keyword);
    const NK = K.length;
    const noKw = K.filter((p) => !p.kw?.keyword);
    s.check("kw_none", "warning", noKw.map((p) => ref(p, p.title || "")), NK);
    const withKw = K.filter((p) => p.kw?.keyword);
    const dupes = groupDupes(withKw, (p) => p.kw.key);
    s.check("kw_duplicate", "critical", dupes.flatMap(([, g]) => g.map((p) => ref(p, p.kw.keyword))), withKw.length,
      { groups: dupes.map(([, g]) => ({ keyword: g[0].kw.keyword, pages: g.map((p) => p.finalUrl || p.url) })) });
    const miss = (field) => withKw.filter((p) => !p.kw.placement[field]).map((p) => ref(p, p.kw.keyword));
    s.check("kw_not_title", "warning", miss("title"), withKw.length);
    s.check("kw_not_h1", "warning", miss("h1"), withKw.length);
    s.check("kw_not_desc", "notice", withKw.filter((p) => p.description && !p.kw.placement.description).map((p) => ref(p, p.kw.keyword)), withKw.length);
    s.check("kw_not_intro", "notice", miss("intro"), withKw.length);
    s.check("kw_not_slug", "notice", withKw.filter((p) => p.type !== "home" && slugText(p.finalUrl || p.url) && !p.kw.placement.slug).map((p) => ref(p, `${p.kw.keyword} · /${slugText(p.finalUrl || p.url)}`)), withKw.length);
    s.check("kw_stuffing", "warning", withKw.filter((p) => p.kw.density > 4.5 && p.wordCount > 150).map((p) => ref(p, `${p.kw.keyword} · ${p.kw.density}%`)), withKw.length);
    s.check("title_h1_mismatch", "notice", P.filter((p) => {
      const h1 = (p.headings || []).find((h) => h.l === 1)?.t;
      return p.title && h1 && overlap(p.title, h1) < 0.25;
    }).map((p) => ref(p, `${p.title} ↔ ${(p.headings || []).find((h) => h.l === 1)?.t}`)), N);
    s.data = {
      table: K.map((p) => ({ url: p.finalUrl || p.url, type: p.type, keyword: p.kw?.keyword || null, secondary: p.kw?.secondary || [], placement: p.kw?.placement || null, density: p.kw?.density ?? null, count: p.kw?.count ?? 0, candidates: p.kw?.candidates || [] })),
      dupes: dupes.map(([, g]) => ({ keyword: g[0].kw.keyword, pages: g.map((p) => p.finalUrl || p.url) })),
      none: noKw.length,
    };
    s.compute();
  }

  // ---------------- LINKS ----------------
  {
    const s = S("links");
    const statusOf = new Map();
    for (const p of pages) { statusOf.set(strip(p.url), { status: p.status, hops: (p.chain || []).length }); if (p.finalUrl) statusOf.set(strip(p.finalUrl), { status: p.status, hops: 0 }); }
    for (const [u, r] of Object.entries(linkStatus)) if (!statusOf.has(strip(u))) statusOf.set(strip(u), { status: r.status, hops: r.hops || 0 });
    const broken = new Map(), redirected = new Map();
    const inbound = new Map();
    for (const p of okPages) {
      for (const l of (p.links || []).filter((l) => l.internal)) {
        const k = strip(l.href);
        const st = statusOf.get(k);
        if (st && (st.status >= 400 || st.status === 0)) { if (!broken.has(k)) broken.set(k, { status: st.status, from: new Set() }); broken.get(k).from.add(p.finalUrl || p.url); }
        if (st && st.hops > 0 && st.status < 400) { if (!redirected.has(k)) redirected.set(k, new Set()); redirected.get(k).add(p.finalUrl || p.url); }
        if (k !== strip(p.finalUrl || p.url)) { if (!inbound.has(k)) inbound.set(k, new Set()); inbound.get(k).add(strip(p.finalUrl || p.url)); }
      }
    }
    const totalLinks = okPages.reduce((a, p) => a + (p.links || []).filter((l) => l.internal).length, 0);
    s.check("link_broken", "critical", [...broken.entries()].map(([u, b]) => ({ url: u, note: `${b.status || "—"} · ${[...b.from].slice(0, 3).join(" , ")}` })), Math.max(1, Math.min(totalLinks, N * 3)));
    s.check("link_redirect", "notice", [...redirected.entries()].map(([u, f]) => ({ url: u, note: [...f].slice(0, 3).join(" , ") })), Math.max(1, N));
    const home = strip(discover.home?.url || discover.origin);
    const sitemapSet = new Set((discover.sitemapUrls || []).map(strip));
    const orphans = P.filter((p) => { const k = strip(p.finalUrl || p.url); return k !== home && sitemapSet.has(k) && !inbound.has(k); });
    s.check("orphan", "warning", orphans.map((p) => ref(p)), N);
    // click depth via BFS from home over crawled pages
    const byKey = new Map(okPages.map((p) => [strip(p.finalUrl || p.url), p]));
    const depth = new Map([[home, 0]]);
    const q = [home];
    while (q.length) {
      const k = q.shift(); const p = byKey.get(k); if (!p) continue;
      for (const l of (p.links || []).filter((l) => l.internal && !l.nofollow)) {
        const t = strip(l.href);
        if (!depth.has(t)) { depth.set(t, depth.get(k) + 1); q.push(t); }
      }
    }
    s.check("depth_deep", "warning", P.filter((p) => (depth.get(strip(p.finalUrl || p.url)) ?? 0) > 3).map((p) => ref(p, depth.get(strip(p.finalUrl || p.url)))), N);
    const uniqInternal = (p) => new Set((p.links || []).filter((l) => l.internal).map((l) => strip(l.href))).size;
    s.check("few_internal", "notice", P.filter((p) => uniqInternal(p) < 3).map((p) => ref(p, uniqInternal(p))), N);
    s.check("nofollow_internal", "notice", P.filter((p) => (p.links || []).some((l) => l.internal && l.nofollow)).map((p) => ref(p, (p.links || []).filter((l) => l.internal && l.nofollow).map((l) => l.href).slice(0, 2).join(" , "))), N);
    s.check("anchor_empty", "notice", P.filter((p) => (p.links || []).some((l) => !l.text)).map((p) => ref(p, (p.links || []).filter((l) => !l.text).length)), N);
    s.data = {
      avgInternal: N ? Math.round(P.reduce((a, p) => a + uniqInternal(p), 0) / N) : 0,
      top: [...inbound.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 6).map(([u, f]) => ({ url: u, count: f.size })),
      broken: broken.size,
    };
    s.compute();
  }

  // ---------------- SCHEMA ----------------
  {
    const s = S("schema");
    const types = (p) => (p.schema?.items || []).flatMap((i) => i.types).concat(p.schema?.microdata || []);
    const itemsOf = (p, re) => (p.schema?.items || []).filter((i) => i.types.some((t) => re.test(t)));
    const any = P.some((p) => types(p).length);
    s.site("schema_none_site", "critical", !any && N > 0);
    s.check("schema_errors", "critical", P.filter((p) => p.schema?.errors?.length).map((p) => ref(p, p.schema.errors[0])), N);
    const prods = P.filter((p) => p.type === "product");
    s.check("schema_product_missing", "warning", prods.filter((p) => !types(p).some((t) => /^Product$/i.test(t))).map((p) => ref(p)), prods.length);
    const withProd = prods.filter((p) => itemsOf(p, /^Product$/i).length);
    const prodMiss = (p) => {
      const it = itemsOf(p, /^Product$/i)[0]; const miss = [];
      if (!it.sample.offers) miss.push("offers"); else if (it.sample.offers.price == null) miss.push("price");
      if (!it.keys.includes("image")) miss.push("image");
      return miss;
    };
    s.check("schema_product_incomplete", "warning", withProd.filter((p) => prodMiss(p).length).map((p) => ref(p, prodMiss(p).join(", "))), withProd.length);
    s.check("schema_product_no_rating", "notice", withProd.filter((p) => !itemsOf(p, /^Product$/i).some((i) => i.keys.includes("aggregateRating"))).map((p) => ref(p)), withProd.length);
    const homeP = okPages.find((p) => p.type === "home");
    if (homeP) {
      s.site("schema_org_missing", "warning", !types(homeP).some((t) => /Organization|LocalBusiness|Store/i.test(t)));
      s.site("schema_website_missing", "notice", !types(homeP).some((t) => /^WebSite$/i.test(t)));
      // Local SEO: a business that shows a phone number or address should describe itself with LocalBusiness
      const local = okPages.some((p) => p.localSignals);
      if (local) s.site("schema_local_missing", "warning", !P.some((p) => types(p).some((t) => /LocalBusiness|Store|Restaurant|Dentist|Clinic|AutoRepair|HomeAndConstructionBusiness|ProfessionalService/i.test(t))));
    }
    const inner = P.filter((p) => p.type !== "home");
    s.check("schema_breadcrumb_missing", "warning", inner.filter((p) => !types(p).some((t) => /BreadcrumbList/i.test(t))).map((p) => ref(p)), inner.length);
    // only the schema types that matter for this audit; everything else is grouped as "Other"
    const MAIN = [["BreadcrumbList", /BreadcrumbList/i], ["Organization", /Organization|Corporation/i], ["WebSite", /^WebSite$/i], ["Product", /^Product$/i], ["FAQPage", /FAQPage/i], ["LocalBusiness", /LocalBusiness|Store|Restaurant|Clinic|ProfessionalService|HomeAndConstructionBusiness/i]];
    const counts = Object.fromEntries(MAIN.map(([n]) => [n, 0]));
    for (const p of P) { const ts = types(p); for (const [n, re] of MAIN) if (ts.some((t) => re.test(t))) counts[n]++; }
    s.data = { types: Object.entries(counts).map(([type, pages]) => ({ type, pages })), total: N };
    s.compute();
  }

  // ---------------- TECHNICAL ----------------
  {
    const s = S("technical");
    s.site("https_missing", "critical", !discover.https?.final);
    if (discover.https?.final) s.site("http_no_redirect", "warning", discover.https.httpStatus && !discover.https.httpRedirects);
    s.site("www_split", "warning", discover.www?.altReachable && !discover.www?.altRedirectsToMain);
    s.site("robots_missing", "warning", !discover.robots?.found);
    if (discover.robots?.found) s.site("robots_blocks_all", "critical", discover.robots.blocksAll);
    s.site("sitemap_missing", "warning", !(discover.sitemaps || []).length);
    const sm = new Set((discover.sitemapUrls || []).map(strip));
    const badSm = pages.filter((p) => sm.has(strip(p.url)) && (p.status !== 200 || (p.chain || []).length || p.noindex));
    const smCrawled = pages.filter((p) => sm.has(strip(p.url))).length;
    s.check("sitemap_bad_urls", "warning", badSm.map((p) => ({ url: p.url, note: p.noindex ? "noindex" : (p.chain || []).length ? `${p.chain[0].status} → ${p.finalUrl}` : String(p.status || p.error) })), smCrawled);
    const crawled = pages.length;
    s.check("status_errors", "critical", pages.filter((p) => !p.status || p.status >= 400).map((p) => ({ url: p.url, note: String(p.status || p.error || "—") })), crawled);
    s.check("redirect_chain", "warning", pages.filter((p) => (p.chain || []).length > 1).map((p) => ({ url: p.url, note: p.chain.map((c) => c.status).join(" → ") + ` → ${p.finalUrl}` })), crawled);
    s.check("noindex_pages", "notice", okPages.filter((p) => p.noindex).map((p) => ref(p, p.robots)), okPages.length);
    s.check("canonical_missing", "warning", P.filter((p) => !(p.canonicals || []).length).map((p) => ref(p)), N);
    s.check("canonical_multiple", "warning", P.filter((p) => new Set(p.canonicals || []).size > 1).map((p) => ref(p, p.canonicals.join(" , "))), N);
    s.check("canonical_other", "notice", P.filter((p) => (p.canonicals || []).length && strip(p.canonicals[0]) !== strip(p.finalUrl || p.url)).map((p) => ref(p, "→ " + p.canonicals[0])), N);
    s.check("lang_missing", "warning", P.filter((p) => !p.lang).map((p) => ref(p)), N);
    const langs = new Set(P.map((p) => (p.lang || "").slice(0, 2).toLowerCase()).filter(Boolean));
    const arish = P.some((p) => /[؀-ۿ]/.test(p.title || "")), enish = P.some((p) => p.title && !/[؀-ۿ]/.test(p.title));
    if ((langs.has("ar") && langs.has("en")) || (arish && enish)) s.check("hreflang_missing", "notice", P.filter((p) => !(p.hreflang || []).length).map((p) => ref(p, p.lang || "")), N);
    s.check("mixed_content", "warning", P.filter((p) => p.mixed > 0).map((p) => ref(p, p.mixed)), N);
    s.check("url_issues", "notice", P.filter((p) => { const u = new URL(p.finalUrl || p.url); const path = u.pathname; return /[A-Z]/.test(path) || /_/.test(path) || (p.finalUrl || p.url).length > 115 || (u.search && !/^\?(lang|page)=/i.test(u.search)); }).map((p) => ref(p)), N);
    const tt = pages.filter((p) => p.ttfb).map((p) => p.ttfb);
    const avgTtfb = tt.length ? Math.round(tt.reduce((a, b) => a + b, 0) / tt.length) : 0;
    s.site("slow_ttfb", "warning", avgTtfb > 1500, { note: `${avgTtfb} ms` });
    s.check("charset_missing", "notice", P.filter((p) => !p.charset).map((p) => ref(p)), N);
    s.data = {
      https: !!discover.https?.final, robots: !!discover.robots?.found, sitemaps: discover.sitemaps || [], sitemapCount: (discover.sitemapUrls || []).length,
      avgTtfb, crawled, ok: okPages.length, noindex: okPages.filter((p) => p.noindex).length,
      statuses: pages.reduce((m, p) => { const k = p.status ? `${String(p.status)[0]}xx` : "err"; m[k] = (m[k] || 0) + 1; return m; }, {}),
    };
    s.compute();
  }

  // ---------------- SPEED ----------------
  {
    const s = S("speed");
    const m = psi.mobile, d = psi.desktop;
    const mp = m?.scores?.performance, dp = d?.scores?.performance;
    if (mp == null && dp == null) { s.score = null; s.data = { unavailable: true, error: m?.error || d?.error || null }; }
    else {
      for (const o of (m?.opportunities || d?.opportunities || []).slice(0, 14)) {
        s.issues.push({ id: "lh:" + o.id, sev: o.score < 0.5 ? "warning" : "notice", count: 1, total: 1, pages: [], site: true, lh: { title: o.title, desc: o.desc, display: o.display } });
      }
      s.score = Math.round(mp != null && dp != null ? mp * 0.6 + dp * 0.4 : (mp ?? dp));
      s.data = { mobile: slimPsi(m), desktop: slimPsi(d) };
    }
  }

  // ---------------- MOBILE ----------------
  {
    const s = S("mobile");
    s.check("viewport_missing", "critical", P.filter((p) => !p.viewport).map((p) => ref(p)), N);
    s.check("zoom_disabled", "warning", P.filter((p) => /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/i.test(p.viewport || "")).map((p) => ref(p, p.viewport)), N);
    const m = psi.mobile;
    if (m?.scores) {
      const perf = m.scores.performance;
      s.site("mobile_perf", perf < 50 ? "warning" : "notice", perf < 90, { note: `${perf}/100` });
      const lcp = m.metrics?.lcp?.value;
      if (lcp != null) s.site("mobile_lcp", lcp > 4000 ? "warning" : "notice", lcp > 2500, { note: m.metrics.lcp.display });
      const cls = m.metrics?.cls?.value;
      if (cls != null) s.site("mobile_cls", cls > 0.25 ? "warning" : "notice", cls > 0.1, { note: m.metrics.cls.display });
      const lhIssues = [...(m.seo || []), ...(m.accessibility || [])];
      const seenIds = new Set();
      for (const a of lhIssues) {
        if (seenIds.has(a.id)) continue; seenIds.add(a.id);
        s.issues.push({ id: "lh:" + a.id, sev: a.weight >= 7 ? "warning" : "notice", count: 1, total: 1, pages: [], site: true, lh: { title: a.title, desc: a.desc, display: a.items ? String(a.items) : null } });
      }
    }
    s.data = { psi: m?.scores ? slimPsi(m, true) : null, error: m?.error || null, sample: m?.url || null };
    s.compute();
    if (!m?.scores && !N) s.score = null;
  }

  // ---------------- OVERALL ----------------
  let wsum = 0, acc = 0;
  for (const id of SECTIONS) {
    const sc = sections[id].score;
    if (sc == null) continue;
    wsum += WEIGHTS[id]; acc += sc * WEIGHTS[id];
  }
  const overall = wsum ? Math.round(acc / wsum) : 0;

  return {
    v: 1,
    domain: discover.host,
    origin: discover.origin,
    createdAt: new Date().toISOString(),
    settings,
    overall,
    counts: countSev(sections),
    sections: SECTIONS.map((id) => ({ id, score: sections[id].score, issues: sections[id].issues, passed: sections[id].passed, data: sections[id].data })),
    pages: pages.map((p) => ({
      url: p.url, finalUrl: p.finalUrl, status: p.status, type: p.type || null, title: p.title || null, description: p.description || null,
      h1: (p.headings || []).find((h) => h.l === 1)?.t || null, words: p.wordCount ?? null, noindex: !!p.noindex, keyword: p.kw?.keyword || null,
      ttfb: p.ttfb ?? null,
    })),
    discover: { origin: discover.origin, host: discover.host, https: discover.https, www: discover.www, robots: discover.robots, sitemaps: discover.sitemaps, sitemapCount: (discover.sitemapUrls || []).length },
  };
}

function slimPsi(r, withShots) {
  if (!r || !r.scores) return r?.error ? { error: r.error } : null;
  const o = { url: r.url, scores: r.scores, metrics: r.metrics, field: r.field, lighthouse: r.lighthouse };
  if (withShots) { o.screenshot = r.screenshot; o.fullPage = r.fullPage; }
  return o;
}

function countSev(sections) {
  const c = { critical: 0, warning: 0, notice: 0 };
  for (const s of Object.values(sections)) for (const i of s.issues) c[i.sev]++;
  return c;
}
