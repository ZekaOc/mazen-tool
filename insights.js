// Search Console + GA4 export analysis. Everything runs in the browser; files never leave the device.
import { unzip } from "./unzip.js";
import { normalize, tokens } from "./keywords.js";

// ---------------- CSV ----------------
export function parseCSV(text) {
  text = text.replace(/^﻿/, "");
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const num = (v) => {
  if (v == null) return 0;
  const s = String(v).trim().replace(/[,\s]/g, "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d));
  const pct = s.endsWith("%");
  const n = parseFloat(s.replace("%", ""));
  return isNaN(n) ? 0 : pct ? n / 100 : n;
};

// ---------------- file intake ----------------
/** Accepts File objects (zip / csv). Returns { gsc: {...tables}, ga: {...tables}, names: [...] } */
export async function readFiles(fileList) {
  const out = { gsc: {}, ga: {}, unknown: [], site: null, gaProperty: null };
  const texts = [];
  for (const f of fileList) {
    const buf = await f.arrayBuffer();
    if (/\.zip$/i.test(f.name) || (new Uint8Array(buf)[0] === 0x50 && new Uint8Array(buf)[1] === 0x4b)) {
      for (const z of await unzip(buf)) texts.push({ name: z.name, text: z.text, from: f.name });
    } else texts.push({ name: f.name, text: new TextDecoder("utf-8").decode(buf), from: f.name });
  }
  for (const t of texts) {
    if (/^\s*#/.test(t.text)) readGA(t, out); // GA4 exports start with "# ----" comment lines
    else readGSC(t, out);
  }
  // site name: from the zip file name (almayoofsa.com-Performance-on-Search-…) or the top page URL
  return out;
}

function gscKind(name, header, rows) {
  const n = name.toLowerCase();
  const h = (header[0] || "").toLowerCase();
  if (/filter|فلاتر|عوامل التصفية/.test(n + h)) return "filters";
  if (/appearance|مظهر/.test(n + h)) return "appearance";
  if (/device|أجهزة|الأجهزة|جهاز/.test(n + h)) return "devices";
  if (/countr|بلد|البلدان|دول/.test(n + h)) return "countries";
  if (/chart|date|تاريخ|الرسم|المخطط/.test(n + h) || /^\d{4}-\d{2}-\d{2}$/.test(rows[0]?.[0] || "")) return "dates";
  if (/page|صفح/.test(n + h) || /^https?:\/\//.test(rows[0]?.[0] || "")) return "pages";
  if (/quer|طلب|استعلام|بحث/.test(n + h)) return "queries";
  return null;
}

function readGSC(t, out) {
  const all = parseCSV(t.text).filter((r) => r.some((c) => c.trim()));
  if (all.length < 2) return;
  const header = all[0], rows = all.slice(1);
  const kind = gscKind(t.name, header, rows);
  if (!kind) { out.unknown.push(t.name); return; }
  if (kind === "filters") { out.gsc.filters = rows.map((r) => [r[0], r[1]]); return; }
  // column positions: dimension, then clicks/impressions/ctr/position (twice each in compare mode)
  const lower = header.map((x) => x.toLowerCase());
  const find = (re) => lower.map((x, i) => (re.test(x) ? i : -1)).filter((i) => i >= 0);
  let ci = find(/click|نقر/), ii = find(/impression|ظهور/), ri = find(/ctr|نسبة/), pi = find(/position|موضع|ترتيب/);
  if (!ci.length || !ii.length) { ci = [1]; ii = [2]; ri = [3]; pi = [4]; }
  if (ci.length > 1 && !ii.length) { ci = [1, 2]; ii = [3, 4]; ri = [5, 6]; pi = [7, 8]; }
  const compare = ci.length > 1;
  out.gsc.compare = out.gsc.compare || compare;
  out.gsc[kind] = rows.map((r) => {
    const o = { key: r[0].trim(), clicks: num(r[ci[0]]), impressions: num(r[ii[0]]), ctr: num(r[ri[0]]), position: num(r[pi[0]]) };
    if (compare) Object.assign(o, { pClicks: num(r[ci[1]]), pImpressions: num(r[ii[1]]), pCtr: num(r[ri[1]]), pPosition: num(r[pi[1]]) });
    return o;
  }).filter((o) => o.key);
  if (kind === "pages" && !out.site && out.gsc.pages[0]) { try { out.site = new URL(out.gsc.pages[0].key).hostname.replace(/^www\./, ""); } catch {} }
  const m = /^(.+?)-Performance-on-Search/i.exec(t.from || "");
  if (m) out.site = m[1];
}

const GA_KINDS = [
  ["landing", /^landing page/i],
  ["channels", /channel group|default channel/i],
  ["sources", /source \/ medium|session source|manual source/i],
  ["devices", /^device category/i],
  ["os", /^operating system$/i],
  ["browsers", /^browser$/i],
  ["items", /^item name/i],
  ["pages", /^page (path|title)/i],
  ["cities", /^city$/i],
  ["countries", /^country$/i],
];
const GA_METRICS = {
  sessions: /^sessions$/i, users: /^(active users|total users|users)$/i, newUsers: /^new users$/i,
  engaged: /^engaged sessions$/i, engagementRate: /^engagement rate$/i, engTime: /average engagement time/i,
  keyEvents: /^(key events|conversions)$/i, revenue: /^(total revenue|purchase revenue|revenue)$/i, keyRate: /(session key event rate|session conversion rate)/i,
  views: /^views$/i, bounce: /^bounce rate$/i,
  itemsViewed: /^items viewed$/i, itemsCarted: /^items added to cart$/i, itemsPurchased: /^items purchased$/i, itemRevenue: /^item revenue$/i,
};

function readGA(t, out) {
  const lines = t.text.replace(/^﻿/, "").split(/\r?\n/);
  const prop = lines.find((l) => /^#\s*Property:/i.test(l));
  if (prop) out.gaProperty = prop.replace(/^#\s*Property:\s*/i, "").trim();
  // a GA4 file can hold several tables separated by blank or comment lines
  const blocks = [];
  let cur = [];
  for (const l of lines) {
    if (l.startsWith("#") || !l.trim()) { if (cur.length) blocks.push(cur); cur = []; continue; }
    cur.push(l);
  }
  if (cur.length) blocks.push(cur);
  for (const b of blocks) {
    const rows = parseCSV(b.join("\n")).filter((r) => r.length > 1);
    if (rows.length < 2) continue;
    const header = rows[0];
    const kind = GA_KINDS.find(([, re]) => re.test(header[0].trim()))?.[0];
    if (!kind || out.ga[kind]) continue;
    const idx = {};
    header.forEach((h, i) => { for (const [k, re] of Object.entries(GA_METRICS)) if (idx[k] == null && re.test(h.trim())) idx[k] = i; });
    out.ga[kind] = rows.slice(1).map((r) => {
      const o = { key: r[0].trim() };
      for (const [k, i] of Object.entries(idx)) o[k] = num(r[i]);
      if (o.keyRate == null && o.sessions) o.keyRate = (o.keyEvents || 0) / o.sessions;
      return o;
    }).filter((o) => o.key && !/^total/i.test(o.key));
  }
}

// ---------------- helpers ----------------
const QUESTION = /(^|\s)(كيف|كيفية|ما|ماهو|ماهي|ماذا|لماذا|هل|متى|اين|أين|كم|افضل|أفضل|سعر|اسعار|أسعار|طريقة|الفرق|مقارنة|انواع|أنواع|عيوب|مميزات|how|what|why|which|when|where|best|price|vs|cost|top)(\s|$)/i;
const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
const pathOf = (u) => {
  try { const x = new URL(u, "https://x"); return decodeURIComponent(x.pathname).replace(/\/+$/, "").toLowerCase() || "/"; }
  catch { return String(u).toLowerCase(); }
};
const pageType = (path) => /\/blog\/|\/a-\d+|\/(article|post|مقال)/i.test(path) ? "article" : /\/p\d+$|\/product|\/منتج/i.test(path) ? "product" : /\/c\d+$|\/categor|\/تصنيف/i.test(path) ? "category" : path === "/" || /^\/(ar|en)$/.test(path) ? "home" : "page";

// site's own CTR-by-position curve (median per position bucket), with industry-like defaults as fallback
function ctrCurve(rows) {
  const def = [0, 0.28, 0.16, 0.11, 0.08, 0.06, 0.045, 0.035, 0.028, 0.023, 0.02];
  const buckets = {};
  for (const r of rows) {
    const p = Math.round(r.position);
    if (p < 1 || p > 20 || r.impressions < 20) continue;
    (buckets[p] ||= []).push(r.ctr);
  }
  const curve = [];
  for (let p = 1; p <= 20; p++) {
    const b = (buckets[p] || []).sort((a, z) => a - z);
    const med = b.length >= 5 ? b[Math.floor(b.length / 2)] : null;
    const fallback = p <= 10 ? def[p] : 0.012 - (p - 11) * 0.0008;
    curve[p] = med != null ? med * 0.5 + fallback * 0.5 : fallback;
  }
  for (let p = 2; p <= 20; p++) curve[p] = Math.min(curve[p], curve[p - 1]);
  return (pos) => curve[Math.min(20, Math.max(1, Math.round(pos)))] ?? 0.005;
}

export function guessBrand(gsc, site) {
  const terms = new Set();
  if (site) terms.add(site.split(".")[0].replace(/^www/, ""));
  const tokCount = {};
  for (const q of (gsc.queries || []).slice().sort((a, b) => b.clicks - a.clicks).slice(0, 40)) {
    if (q.position > 1.8 || q.ctr < 0.15) continue;
    for (const t of new Set(tokens(q.key))) if (t.length > 2) tokCount[t] = (tokCount[t] || 0) + 1;
  }
  for (const [t, c] of Object.entries(tokCount)) if (c >= 3) terms.add(t);
  return [...terms].filter(Boolean);
}

// ---------------- analysis ----------------
export function analyzeAll(data, { brand = [] } = {}) {
  const out = { site: data.site, gaProperty: data.gaProperty, gsc: null, ga: null, combined: null };
  const g = data.gsc;
  if (g.queries || g.pages || g.dates) out.gsc = analyzeGSC(g, brand);
  if (Object.keys(data.ga).length) out.ga = analyzeGA(data.ga);
  if (g.pages && data.ga.landing) out.combined = combine(g.pages, data.ga.landing, out.ga);
  return out;
}

function analyzeGSC(g, brandTerms) {
  const Q = g.queries || [], P = g.pages || [], D = g.dates || [];
  const expect = ctrCurve(Q.length ? Q : P);
  const brandRe = brandTerms.length ? new RegExp(brandTerms.map((b) => normalize(b).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i") : null;
  const isBrand = (q) => brandRe ? brandRe.test(normalize(q)) : false;

  // totals: from the daily chart when present (true totals), otherwise from the tables
  const base = D.length ? D : Q;
  const clicks = sum(base, (r) => r.clicks), impressions = sum(base, (r) => r.impressions);
  const position = impressions ? sum(base, (r) => r.position * r.impressions) / impressions : 0;
  const totals = { clicks, impressions, ctr: impressions ? clicks / impressions : 0, position, days: D.length };

  // trend: last 28 days vs the 28 before, from the daily chart
  let trend = null;
  if (D.length >= 56) {
    const d = D.slice().sort((a, b) => a.key.localeCompare(b.key));
    const last = d.slice(-28), prev = d.slice(-56, -28);
    const pc = (a, b) => (b ? (a - b) / b : null);
    trend = {
      clicks: pc(sum(last, (r) => r.clicks), sum(prev, (r) => r.clicks)),
      impressions: pc(sum(last, (r) => r.impressions), sum(prev, (r) => r.impressions)),
      from: prev[0].key, to: last[last.length - 1].key,
    };
  }

  const gain = (r, target) => Math.max(0, r.impressions * (expect(target) - r.ctr));
  const nonBrand = Q.filter((q) => !isBrand(q.key));

  const striking = nonBrand.filter((q) => q.position >= 4 && q.position <= 20 && q.impressions >= 30)
    .map((q) => ({ ...q, gain: Math.round(gain(q, 3)) })).sort((a, b) => b.gain - a.gain);
  const lowCtr = Q.filter((q) => q.position <= 10 && q.impressions >= 100 && q.ctr < expect(q.position) * 0.5)
    .map((q) => ({ ...q, expected: expect(q.position), gain: Math.round(gain(q, q.position)) })).sort((a, b) => b.gain - a.gain);
  const pageLowCtr = P.filter((p) => p.position <= 10 && p.impressions >= 300 && p.ctr < expect(p.position) * 0.5)
    .map((p) => ({ ...p, expected: expect(p.position), gain: Math.round(gain(p, p.position)) })).sort((a, b) => b.gain - a.gain);
  const page2 = P.filter((p) => p.position > 10 && p.position <= 30 && p.impressions >= 200)
    .map((p) => ({ ...p, gain: Math.round(gain(p, 5)) })).sort((a, b) => b.gain - a.gain);
  const zeroClick = P.filter((p) => p.clicks === 0 && p.impressions >= 200).sort((a, b) => b.impressions - a.impressions);
  const questions = Q.filter((q) => QUESTION.test(normalize(q.key))).sort((a, b) => b.impressions - a.impressions);
  const lowPosHighImp = nonBrand.filter((q) => q.position > 20 && q.impressions >= 50).sort((a, b) => b.impressions - a.impressions);

  // topics: words shared by many queries, ranked by demand
  const topicMap = new Map();
  for (const q of nonBrand) {
    const toks = [...new Set(tokens(q.key).filter((t) => t.length > 2 && !/^\d+$/.test(t)))];
    for (const t of toks) {
      const e = topicMap.get(t) || { topic: t, queries: 0, clicks: 0, impressions: 0, posW: 0 };
      e.queries++; e.clicks += q.clicks; e.impressions += q.impressions; e.posW += q.position * q.impressions;
      topicMap.set(t, e);
    }
  }
  const topics = [...topicMap.values()].filter((t) => t.queries >= 3)
    .map((t) => ({ ...t, position: t.impressions ? t.posW / t.impressions : 0, ctr: t.impressions ? t.clicks / t.impressions : 0 }))
    .sort((a, b) => b.impressions - a.impressions).slice(0, 25);

  const brandStats = brandRe ? (() => {
    const b = Q.filter((q) => isBrand(q.key));
    const bc = sum(b, (r) => r.clicks), tc = sum(Q, (r) => r.clicks);
    return { terms: brandTerms, clicks: bc, share: tc ? bc / tc : 0, queries: b.length };
  })() : null;

  // devices
  const dev = (g.devices || []).map((d) => ({ ...d, name: d.key }));
  const mob = dev.find((d) => /mobile|جوال|الجوّال|هاتف/i.test(d.key)), desk = dev.find((d) => /desktop|كمبيوتر|سطح/i.test(d.key));
  const deviceGap = mob && desk ? { mobile: mob, desktop: desk, posGap: desk.position - mob.position } : null;

  const countries = (g.countries || []).slice(0, 10);
  const topCountry = countries[0] || null;

  // compare mode: winners / losers
  let movers = null;
  if (g.compare) {
    const delta = (r) => ({ ...r, dClicks: r.clicks - r.pClicks, dPos: r.pPosition && r.position ? r.pPosition - r.position : 0 });
    const qd = Q.map(delta), pd = P.map(delta);
    movers = {
      queriesUp: qd.filter((r) => r.dClicks > 0).sort((a, b) => b.dClicks - a.dClicks).slice(0, 50),
      queriesDown: qd.filter((r) => r.dClicks < 0).sort((a, b) => a.dClicks - b.dClicks).slice(0, 50),
      pagesDown: pd.filter((r) => r.dClicks < 0).sort((a, b) => a.dClicks - b.dClicks).slice(0, 50),
    };
  }

  return {
    totals, trend, chart: D.slice().sort((a, b) => a.key.localeCompare(b.key)),
    striking, lowCtr, pageLowCtr, page2, zeroClick, questions, lowPosHighImp, topics,
    brand: brandStats, devices: dev, deviceGap, countries, topCountry, appearance: g.appearance || [], movers,
    counts: { queries: Q.length, pages: P.length }, capped: Q.length >= 999 || P.length >= 999,
  };
}

function analyzeGA(ga) {
  const out = {};
  const L = (ga.landing || []).filter((r) => r.key !== "(not set)");
  if (ga.landing) {
    const sessions = sum(ga.landing, (r) => r.sessions), keyEvents = sum(ga.landing, (r) => r.keyEvents), revenue = sum(ga.landing, (r) => r.revenue);
    const rate = sessions ? keyEvents / sessions : 0;
    const typed = L.map((r) => ({ ...r, path: pathOf(r.key), type: pageType(pathOf(r.key)) }));
    const minS = Math.max(15, Math.round(sessions * 0.003));
    const byType = {};
    for (const r of typed) { const t = (byType[r.type] ||= { type: r.type, sessions: 0, keyEvents: 0, revenue: 0, pages: 0 }); t.sessions += r.sessions || 0; t.keyEvents += r.keyEvents || 0; t.revenue += r.revenue || 0; t.pages++; }
    const byLang = {};
    for (const r of typed) { const l = /^\/en(\/|$)/.test(r.path) ? "en" : /^\/ar(\/|$)/.test(r.path) ? "ar" : "other"; const t = (byLang[l] ||= { lang: l, sessions: 0, keyEvents: 0, revenue: 0 }); t.sessions += r.sessions || 0; t.keyEvents += r.keyEvents || 0; t.revenue += r.revenue || 0; }
    out.landing = {
      totals: { sessions, keyEvents, revenue, rate, pages: L.length, notSet: ga.landing.find((r) => r.key === "(not set)")?.sessions || 0 },
      noConversion: typed.filter((r) => r.sessions >= minS && !r.keyEvents).sort((a, b) => b.sessions - a.sessions),
      weakEngagement: typed.filter((r) => r.sessions >= minS && r.engTime != null && r.engTime < 10).sort((a, b) => b.sessions - a.sessions),
      winners: typed.filter((r) => r.sessions >= 10 && r.keyEvents > 0 && r.keyRate > rate).sort((a, b) => b.keyRate - a.keyRate),
      top: typed.slice().sort((a, b) => b.sessions - a.sessions).slice(0, 200),
      byType: Object.values(byType).sort((a, b) => b.sessions - a.sessions),
      byLang: Object.values(byLang).sort((a, b) => b.sessions - a.sessions),
      minSessions: minS,
    };
  }
  if (ga.channels) {
    const C = ga.channels;
    const total = sum(C, (r) => r.sessions || r.newUsers || r.users);
    out.channels = C.map((r) => ({ ...r, share: total ? (r.sessions || r.newUsers || r.users || 0) / total : 0, rate: r.sessions ? (r.keyEvents || 0) / r.sessions : null })).sort((a, b) => b.share - a.share);
  }
  if (ga.sources) out.sources = ga.sources.slice().sort((a, b) => (b.sessions || 0) - (a.sessions || 0)).slice(0, 25);
  if (ga.devices) out.devices = ga.devices.map((r) => ({ ...r, rate: r.sessions ? (r.keyEvents || 0) / r.sessions : null }));
  if (ga.items) {
    out.items = {
      all: ga.items.map((r) => ({ ...r, viewToBuy: r.itemsViewed ? (r.itemsPurchased || 0) / r.itemsViewed : null, cartAbandon: r.itemsCarted ? 1 - (r.itemsPurchased || 0) / r.itemsCarted : null })),
    };
    out.items.noSales = out.items.all.filter((r) => (r.itemsViewed || 0) >= 30 && !r.itemsPurchased).sort((a, b) => b.itemsViewed - a.itemsViewed);
    out.items.abandon = out.items.all.filter((r) => (r.itemsCarted || 0) >= 5 && r.cartAbandon >= 0.7).sort((a, b) => b.itemsCarted - a.itemsCarted);
  }
  if (ga.cities) out.cities = ga.cities.slice(0, 15);
  if (ga.os) out.os = ga.os;
  return out;
}

function combine(gscPages, landing, gaOut) {
  const ga = new Map(landing.filter((r) => r.key !== "(not set)").map((r) => [pathOf(r.key), r]));
  const avgRate = gaOut?.landing?.totals.rate || 0;
  const rows = [];
  for (const p of gscPages) {
    const r = ga.get(pathOf(p.key));
    if (!r) continue;
    rows.push({ url: p.key, path: pathOf(p.key), clicks: p.clicks, impressions: p.impressions, ctr: p.ctr, position: p.position, sessions: r.sessions || 0, keyEvents: r.keyEvents || 0, revenue: r.revenue || 0, keyRate: r.keyRate || 0, engTime: r.engTime });
  }
  return {
    matched: rows.length,
    // pages that already convert well but sit low in Google: improving rankings pays off directly
    pushSeo: rows.filter((r) => r.keyEvents > 0 && r.keyRate >= avgRate && r.position > 6).sort((a, b) => b.keyRate * b.impressions - a.keyRate * a.impressions),
    // pages that bring Google traffic but never convert: fix the page (CRO), not the ranking
    fixCro: rows.filter((r) => r.clicks >= 20 && r.keyEvents === 0).sort((a, b) => b.clicks - a.clicks),
    // converting pages with weak CTR: a better title/description turns into revenue
    fixSnippet: rows.filter((r) => r.keyEvents > 0 && r.position <= 10 && r.impressions >= 300 && r.ctr < 0.02).sort((a, b) => b.impressions - a.impressions),
    all: rows,
  };
}
