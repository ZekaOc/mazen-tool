// Turns one page's HTML into the facts the scoring uses. Runs in the visitor's browser (DOMParser),
// so nothing heavy happens on the server.
const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu;
export const countWords = (t) => (String(t).match(WORD_RE) || []).length;

// textContent glues neighbouring blocks together ("TitlePrice"); join text nodes with spaces instead
function textOf(el) {
  if (!el) return "";
  const w = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) parts.push(n.nodeValue);
  return clean(parts.join(" "));
}

function hash(str) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}

export function extractPage(html, pageUrl, headers = {}) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const $ = (s, root = doc) => root.querySelector(s);
  const $$ = (s, root = doc) => [...root.querySelectorAll(s)];
  const base = (() => { try { return new URL($("base[href]")?.getAttribute("href") || pageUrl, pageUrl); } catch { return new URL(pageUrl); } })();
  const origin = new URL(pageUrl);
  const host = origin.hostname.replace(/^www\./, "");
  const abs = (h) => { try { return new URL(h, base).href.split("#")[0]; } catch { return null; } };
  const meta = (sel) => $$(sel).map((e) => clean(e.getAttribute("content")));

  // ---------- head ----------
  let titleEls = $$("head title");
  if (!titleEls.length) titleEls = $$("title").filter((t) => !t.closest("svg")).slice(0, 1);
  const titles = titleEls.map((e) => clean(e.textContent));
  const descriptions = meta('meta[name="description" i]');
  const robotsMeta = meta('meta[name="robots" i], meta[name="googlebot" i]').join(", ").toLowerCase();
  const xRobots = String(headers.robots || "").toLowerCase();
  const canonicals = $$('link[rel="canonical" i]').map((e) => abs(e.getAttribute("href"))).filter(Boolean);
  const hreflang = $$('link[rel="alternate" i][hreflang]').map((e) => ({ lang: e.getAttribute("hreflang"), href: abs(e.getAttribute("href")) }));
  const og = {
    title: meta('meta[property="og:title" i]')[0] || null,
    description: meta('meta[property="og:description" i]')[0] || null,
    image: meta('meta[property="og:image" i]')[0] || null,
    type: meta('meta[property="og:type" i]')[0] || null,
  };
  const twitterCard = meta('meta[name="twitter:card" i]')[0] || null;
  const viewport = $('meta[name="viewport" i]')?.getAttribute("content") ?? null;
  const charset = $("meta[charset]")?.getAttribute("charset") ||
    (/charset=/i.test($('meta[http-equiv="content-type" i]')?.getAttribute("content") || "") ? "set" : null) ||
    (/charset=/i.test(headers.ctype || "") ? "header" : null);
  const htmlEl = doc.documentElement;
  const lang = htmlEl.getAttribute("lang") || null;
  const dir = htmlEl.getAttribute("dir") || null;
  const favicon = $$('link[rel~="icon" i]').length > 0;

  // ---------- structured data ----------
  const schema = { items: [], errors: [], microdata: [] };
  for (const e of $$('script[type="application/ld+json" i]')) {
    const raw = (e.textContent || "").trim();
    if (!raw) continue;
    try {
      const data = JSON.parse(raw.replace(/^\s*<!--|-->\s*$/g, ""));
      const visit = (node) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) return node.forEach(visit);
        if (node["@graph"]) visit(node["@graph"]);
        if (node["@type"]) {
          const types = [].concat(node["@type"]).map(String);
          schema.items.push({ types, keys: Object.keys(node).filter((k) => !k.startsWith("@")), sample: summarize(node) });
        }
      };
      visit(data);
    } catch (err) {
      schema.errors.push(String(err.message).slice(0, 140));
    }
  }
  for (const e of $$("[itemscope][itemtype]")) {
    const t = String(e.getAttribute("itemtype")).split("/").pop();
    if (t && !schema.microdata.includes(t)) schema.microdata.push(t);
  }

  // ---------- links ----------
  const links = [];
  const seen = new Set();
  for (const e of $$("a[href]")) {
    const raw = (e.getAttribute("href") || "").trim();
    if (!raw || /^(javascript:|mailto:|tel:|#|whatsapp:|sms:)/i.test(raw)) continue;
    const href = abs(raw);
    if (!href || !/^https?:/.test(href)) continue;
    const text = textOf(e) || clean(e.querySelector("img")?.getAttribute("alt")) || clean(e.getAttribute("aria-label")) || "";
    const rel = String(e.getAttribute("rel") || "").toLowerCase();
    const key = href + "|" + rel.includes("nofollow");
    if (seen.has(key)) continue;
    seen.add(key);
    let internal = false;
    try { internal = new URL(href).hostname.replace(/^www\./, "") === host; } catch {}
    if (links.length < 600) links.push({ href, text: text.slice(0, 80), nofollow: rel.includes("nofollow"), internal });
  }

  // ---------- images ----------
  const images = [];
  for (const el of $$("img")) {
    const src = el.getAttribute("src") || el.getAttribute("data-src") || el.getAttribute("data-lazy-src") || (el.getAttribute("srcset") || "").split(/[ ,]/)[0];
    if (!src || src.startsWith("data:image/svg")) continue;
    const full = src.startsWith("data:") ? "data:" : abs(src);
    const ext = (/\.(\w{3,4})(?:$|\?)/.exec(full || "")?.[1] || "").toLowerCase();
    const pic = el.parentElement?.tagName === "PICTURE" ? el.parentElement : null;
    const inPicture = !!pic?.querySelector('source[type="image/webp"], source[type="image/avif"]');
    if (images.length < 300) images.push({
      src: (full || "").slice(0, 300),
      alt: el.hasAttribute("alt") ? clean(el.getAttribute("alt")) : null,
      dims: !!(el.getAttribute("width") && el.getAttribute("height")),
      lazy: (el.getAttribute("loading") || "").toLowerCase() === "lazy" || el.hasAttribute("data-src") || el.hasAttribute("data-lazy-src"),
      ext: inPicture ? "webp" : ext,
    });
  }

  // mixed content
  let mixed = 0;
  if (origin.protocol === "https:") {
    for (const e of $$("img[src], script[src], link[rel=stylesheet][href], iframe[src], video[src], audio[src], source[src]")) {
      const v = e.getAttribute("src") || e.getAttribute("href") || "";
      if (/^http:\/\//i.test(v)) mixed++;
    }
  }

  // local business signals: a phone link, a Saudi/Gulf phone number or an address/map embed
  const localSignals = $$('a[href^="tel:"], a[href*="maps.google"], a[href*="goo.gl/maps"], iframe[src*="google.com/maps"], address').length > 0 ||
    /(\+?966|00966)\s?5\d{8}|\b05\d{8}\b|\b9200\d{5}\b/.test(textOf(doc.body || doc.documentElement));

  // platform (only the first match matters)
  const PLATFORMS = [["Salla", /salla\.(sa|network)|cdn\.salla|salla-theme/i], ["Zid", /zid\.store|zidcdn|zid-theme|media\.zid\.sa/i], ["Shopify", /cdn\.shopify\.com|Shopify\.theme/i],
    ["WooCommerce", /woocommerce/i], ["WordPress", /wp-content|wp-includes|<meta[^>]+generator[^>]+WordPress/i], ["Wix", /static\.wixstatic\.com|wix-warmup/i],
    ["Magento", /mage\/cookies|Magento_/i], ["Webflow", /webflow\.(com|io)|data-wf-page/i], ["Squarespace", /squarespace\.com/i], ["OpenCart", /catalog\/view\/theme/i],
    ["Next.js", /__NEXT_DATA__|\/_next\/static/i], ["Nuxt", /__NUXT__|\/_nuxt\//i]];
  const platform = (PLATFORMS.find(([, re]) => re.test(html.slice(0, 400000))) || [null])[0];

  // E-E-A-T: who wrote it and when
  const ldAuthor = schema.items.some((i) => i.keys.includes("author"));
  const author = !!(meta('meta[name="author" i], meta[property="article:author" i]')[0] || $('[rel="author"], [itemprop="author"], .author, .byline, [class*="author" i]') || ldAuthor);
  const published = meta('meta[property="article:published_time" i]')[0] || schema.items.map((i) => i.sample.datePublished).find(Boolean) || $("time[datetime]")?.getAttribute("datetime") || null;
  const modified = meta('meta[property="article:modified_time" i], meta[property="og:updated_time" i]')[0] || schema.items.map((i) => i.sample.dateModified).find(Boolean) || null;
  const sameAs = schema.items.filter((i) => i.types.some((t) => /Organization|LocalBusiness|Store|Corporation/i.test(t))).reduce((a, i) => a + (i.sample.sameAs || 0), 0);

  // ---------- headings ----------
  const headings = $$("h1,h2,h3,h4,h5,h6").slice(0, 120).map((e) => ({ l: Number(e.tagName[1]), t: textOf(e).slice(0, 200) }));

  // ---------- content ----------
  $$("script,style,noscript,template,svg,iframe").forEach((e) => e.remove());
  const body = doc.body || doc.documentElement;
  const fullText = textOf(body);
  let main = $("main");
  if (!main || countWords(textOf(main)) < 40) main = $("article");
  let mainEl;
  if (main && countWords(textOf(main)) >= 40) mainEl = main;
  else {
    $$("header,footer,nav,aside,[role=navigation],[role=banner],[role=contentinfo],.menu,.navbar,.footer,.header,#header,#footer").forEach((e) => e.remove());
    mainEl = body;
  }
  const contentText = textOf(mainEl);
  const lists = $$("ul, ol", mainEl).filter((l) => l.querySelectorAll("li").length >= 2).length;
  const tables = $$("table", mainEl).length;
  const wordCount = countWords(contentText);
  const paragraphs = $$("p", mainEl).map((e) => textOf(e)).filter((p) => countWords(p) >= 8);
  const intro = (paragraphs[0] || contentText).split(" ").slice(0, 100).join(" ");
  const norm = contentText.toLowerCase().replace(/[ً-ْ]/g, "");
  const firstPara = paragraphs[0] ? countWords(paragraphs[0]) : 0;
  // content that only appears after JavaScript runs: an app shell with almost no text in the raw HTML
  const jsDependent = wordCount < 60 && countWords(fullText) < 100 && (/<div[^>]+id=["'](root|app|__next|__nuxt|svelte)["'][^>]*>\s*<\/div>/i.test(html) || (html.match(/<script/gi) || []).length > 15);
  const QWORDS = /^(كيف|ما|ماذا|لماذا|متى|هل|أين|اين|كم|من هو|ما هي|ما هو|what|how|why|when|where|which|who|can|does|is|are|should)\b/i;
  const questions = headings.filter((h) => h.l >= 2 && (/[?؟]\s*$/.test(h.t) || QWORDS.test(h.t))).length;
  const contentHash = wordCount >= 30 ? hash(norm) : null;

  // ---------- page type ----------
  const allTypes = schema.items.flatMap((i) => i.types).concat(schema.microdata);
  let path = origin.pathname.toLowerCase();
  try { path = decodeURIComponent(origin.pathname).toLowerCase(); } catch {}
  let type = "page";
  if (origin.pathname === "/" || origin.pathname === "") type = "home";
  else if (allTypes.some((t) => /^Product$/i.test(t)) || /\/(product|products|p|item|shop\/[^/]+\/[^/]+)\/|\/منتج/.test(path) || og.type === "product") type = "product";
  // og:type "article" alone isn't enough: SEO plugins put it on every WordPress page
  else if (/\/(about|contact|من-نحن|تواصل[^/]*|اتصل[^/]*|المدون[ةه]|blog)\/?$/.test(path)) type = "page";
  else if (allTypes.some((t) => /BlogPosting|NewsArticle/i.test(t)) || (allTypes.some((t) => /^Article$/i.test(t)) && published) || /\/(blog|blogs|article|articles|news|post|posts|مقال|مدونة)\//.test(path) || (og.type === "article" && meta('meta[property="article:published_time" i]')[0])) type = "article";
  else if (/\/(category|categories|collections?|product-category|shop|tag|تصنيف|قسم)\b/.test(path)) type = "category";

  return {
    title: titles[0] ?? null,
    titleCount: titles.length,
    description: descriptions[0] ?? null,
    descriptionCount: descriptions.length,
    robots: [robotsMeta, xRobots].filter(Boolean).join(", "),
    noindex: /noindex|none/.test(robotsMeta + " " + xRobots),
    nofollowPage: /nofollow|none/.test(robotsMeta),
    canonicals, hreflang, og, twitterCard, viewport, charset, lang, dir, favicon,
    schema, headings, images, links, mixed,
    wordCount, contentText: contentText.slice(0, 25000), intro, contentHash,
    paragraphs: paragraphs.length,
    textRatio: html.length ? Math.round((fullText.length / html.length) * 100) : 0,
    htmlBytes: html.length,
    localSignals,
    type, platform, author, published, modified, sameAs, lists, tables, firstPara, jsDependent, questions,
  };
}

function summarize(node) {
  const pick = {};
  for (const k of ["name", "headline", "price", "priceCurrency", "author", "datePublished", "dateModified", "ratingValue"]) {
    if (node[k] !== undefined) pick[k] = typeof node[k] === "object" ? (node[k]?.name || "[object]") : String(node[k]).slice(0, 80);
  }
  if (node.offers) {
    const o = [].concat(node.offers)[0] || {};
    pick.offers = { price: o.price ?? o.lowPrice ?? null, priceCurrency: o.priceCurrency ?? null, availability: o.availability ?? null };
  }
  if (node.sameAs) pick.sameAs = [].concat(node.sameAs).length;
  if (node.aggregateRating) pick.aggregateRating = true;
  if (node.review) pick.review = true;
  if (node.image) pick.image = true;
  if (node.itemListElement) pick.items = [].concat(node.itemListElement).length;
  if (node.mainEntity) pick.mainEntity = [].concat(node.mainEntity).length;
  return pick;
}
