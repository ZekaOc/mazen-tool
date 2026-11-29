// Turns one fetched HTML page into the facts the client scores.
import * as cheerio from "cheerio";
import crypto from "node:crypto";

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const WORD_RE = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu;
export const countWords = (t) => (String(t).match(WORD_RE) || []).length;

export function extractPage(html, pageUrl, headers = {}) {
  const $ = cheerio.load(html);
  const base = new URL($("base[href]").attr("href") || pageUrl, pageUrl);
  const origin = new URL(pageUrl);
  const host = origin.hostname.replace(/^www\./, "");
  const abs = (h) => { try { return new URL(h, base).href.split("#")[0]; } catch { return null; } };

  const meta = (sel) => $(sel).map((_, e) => clean($(e).attr("content"))).get();

  // ---------- head ----------
  let $titles = $("head title");
  if (!$titles.length) $titles = $("title").not("svg title").first();
  const titles = $titles.map((_, e) => clean($(e).text())).get();
  const descriptions = meta('meta[name="description" i]');
  const robotsMeta = meta('meta[name="robots" i], meta[name="googlebot" i]').join(", ").toLowerCase();
  const xRobots = String(headers["x-robots-tag"] || "").toLowerCase();
  const canonicals = $('link[rel="canonical" i]').map((_, e) => abs($(e).attr("href"))).get().filter(Boolean);
  const hreflang = $('link[rel="alternate" i][hreflang]').map((_, e) => ({ lang: $(e).attr("hreflang"), href: abs($(e).attr("href")) })).get();
  const og = {
    title: meta('meta[property="og:title" i]')[0] || null,
    description: meta('meta[property="og:description" i]')[0] || null,
    image: meta('meta[property="og:image" i]')[0] || null,
    type: meta('meta[property="og:type" i]')[0] || null,
  };
  const twitterCard = meta('meta[name="twitter:card" i]')[0] || null;
  const viewport = $('meta[name="viewport" i]').attr("content") ?? null;
  const charset = $("meta[charset]").attr("charset") || (/charset=/i.test($('meta[http-equiv="content-type" i]').attr("content") || "") ? "set" : null) || (/charset=/i.test(headers["content-type"] || "") ? "header" : null);
  const lang = $("html").attr("lang") || null;
  const dir = $("html").attr("dir") || null;
  const favicon = $('link[rel~="icon" i]').length > 0;

  // ---------- structured data ----------
  const schema = { items: [], errors: [], microdata: [] };
  $('script[type="application/ld+json" i]').each((_, e) => {
    const raw = $(e).contents().text().trim();
    if (!raw) return;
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
  });
  $("[itemscope][itemtype]").each((_, e) => {
    const t = String($(e).attr("itemtype")).split("/").pop();
    if (t && !schema.microdata.includes(t)) schema.microdata.push(t);
  });

  // ---------- links (before stripping chrome) ----------
  const links = [];
  const seen = new Set();
  $("a[href]").each((_, e) => {
    const raw = ($(e).attr("href") || "").trim();
    if (!raw || /^(javascript:|mailto:|tel:|#|whatsapp:|sms:)/i.test(raw)) return;
    const href = abs(raw);
    if (!href || !/^https?:/.test(href)) return;
    const text = clean($(e).text()) || clean($(e).find("img").attr("alt")) || clean($(e).attr("aria-label")) || "";
    const rel = String($(e).attr("rel") || "").toLowerCase();
    const key = href + "|" + rel.includes("nofollow");
    if (seen.has(key)) return;
    seen.add(key);
    let internal = false;
    try { internal = new URL(href).hostname.replace(/^www\./, "") === host; } catch {}
    if (links.length < 600) links.push({ href, text: text.slice(0, 80), nofollow: rel.includes("nofollow"), internal });
  });

  // ---------- images ----------
  const images = [];
  $("img").each((_, e) => {
    const el = $(e);
    const src = el.attr("src") || el.attr("data-src") || el.attr("data-lazy-src") || (el.attr("srcset") || "").split(/[ ,]/)[0];
    if (!src || src.startsWith("data:image/svg") ) return;
    const full = src.startsWith("data:") ? "data:" : abs(src);
    const ext = (/\.(\w{3,4})(?:$|\?)/.exec(full || "")?.[1] || "").toLowerCase();
    const inPicture = el.parent().is("picture") && el.parent().find('source[type="image/webp"], source[type="image/avif"]').length > 0;
    if (images.length < 300) images.push({
      src: (full || "").slice(0, 300),
      alt: el.attr("alt") === undefined ? null : clean(el.attr("alt")),
      dims: !!(el.attr("width") && el.attr("height")),
      lazy: (el.attr("loading") || "").toLowerCase() === "lazy" || el.is("[data-src],[data-lazy-src]"),
      ext: inPicture ? "webp" : ext,
    });
  });

  // mixed content
  let mixed = 0;
  if (origin.protocol === "https:") {
    $("img[src], script[src], link[rel=stylesheet][href], iframe[src], video[src], audio[src], source[src]").each((_, e) => {
      const v = $(e).attr("src") || $(e).attr("href") || "";
      if (/^http:\/\//i.test(v)) mixed++;
    });
  }

  // ---------- headings ----------
  const headings = [];
  $("h1,h2,h3,h4,h5,h6").each((_, e) => {
    if (headings.length < 120) headings.push({ l: Number(e.tagName[1]), t: clean($(e).text()).slice(0, 200) });
  });

  // ---------- content ----------
  $("script,style,noscript,template,svg,iframe").remove();
  const fullText = clean($("body").text());
  let $main = $("main").first();
  if (!$main.length || countWords($main.text()) < 40) $main = $("article").first();
  let mainHtml;
  if ($main.length && countWords($main.text()) >= 40) mainHtml = $main;
  else {
    $("header,footer,nav,aside,[role=navigation],[role=banner],[role=contentinfo],.menu,.navbar,.footer,.header,#header,#footer").remove();
    mainHtml = $("body");
  }
  const contentText = clean(mainHtml.text());
  const wordCount = countWords(contentText);
  const paragraphs = mainHtml.find("p").map((_, e) => clean($(e).text())).get().filter((p) => countWords(p) >= 8);
  const intro = (paragraphs[0] || contentText).split(" ").slice(0, 100).join(" ");
  const norm = contentText.toLowerCase().replace(/[ً-ْ]/g, "");
  const contentHash = wordCount >= 30 ? crypto.createHash("sha1").update(norm).digest("hex").slice(0, 16) : null;

  // ---------- page type ----------
  const allTypes = schema.items.flatMap((i) => i.types).concat(schema.microdata);
  const path = decodeURIComponent(origin.pathname).toLowerCase();
  let type = "page";
  if (origin.pathname === "/" || origin.pathname === "") type = "home";
  else if (allTypes.some((t) => /^Product$/i.test(t)) || /\/(product|products|p|item|shop\/[^/]+\/[^/]+)\/|\/منتج/.test(path) || og.type === "product") type = "product";
  else if (allTypes.some((t) => /Article|BlogPosting|NewsArticle/i.test(t)) || /\/(blog|blogs|article|articles|news|post|posts|مقال|مدونة)\//.test(path) || og.type === "article") type = "article";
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
    htmlBytes: Buffer.byteLength(html),
    type,
  };
}

function summarize(node) {
  const pick = {};
  for (const k of ["name", "headline", "price", "priceCurrency", "author", "datePublished", "ratingValue"]) {
    if (node[k] !== undefined) pick[k] = typeof node[k] === "object" ? (node[k].name || "[object]") : String(node[k]).slice(0, 80);
  }
  if (node.offers) {
    const o = [].concat(node.offers)[0] || {};
    pick.offers = { price: o.price ?? o.lowPrice ?? null, priceCurrency: o.priceCurrency ?? null, availability: o.availability ?? null };
  }
  if (node.aggregateRating) pick.aggregateRating = true;
  if (node.review) pick.review = true;
  if (node.image) pick.image = true;
  if (node.itemListElement) pick.items = [].concat(node.itemListElement).length;
  if (node.mainEntity) pick.mainEntity = [].concat(node.mainEntity).length;
  return pick;
}
