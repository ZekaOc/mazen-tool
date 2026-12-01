import { STR, ISSUES } from "./i18n.js";

function download(name, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const stamp = (r) => `${r.domain}-${r.createdAt.slice(0, 10)}`;

export function exportCSV(r, lang, only) {
  const T = STR[lang];
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [[lang === "ar" ? "القسم" : "Section", lang === "ar" ? "درجة القسم" : "Section score", lang === "ar" ? "الأولوية" : "Severity", lang === "ar" ? "المشكلة" : "Issue", lang === "ar" ? "الحل" : "Fix", "URL", lang === "ar" ? "ملاحظة" : "Note"]];
  const secs = only ? r.sections.filter((s) => s.id === only) : r.sections;
  for (const s of secs) for (const i of s.issues) {
    const [title, fix] = i.lh ? [i.lh.title, i.lh.desc] : (ISSUES[i.id]?.[lang] || [i.id, ""]);
    const base = [T.sec[s.id][0], s.score ?? "", T["sev_" + i.sev], title, fix];
    if (!i.pages?.length) rows.push([...base, r.origin, i.note || i.lh?.display || ""]);
    else for (const p of i.pages) rows.push([...base, p.url, p.note || ""]);
  }
  // the keywords section also carries its per-page keyword table
  const kw = only === "keywords" && secs[0]?.data?.table;
  if (kw?.length) {
    rows.push([]);
    rows.push(["URL", "Target Keyword", lang === "ar" ? "كلمات ثانوية" : "Secondary", "Score", lang === "ar" ? "التكرار" : "Count"]);
    for (const k of kw) rows.push([k.url, k.keyword || "", (k.secondary || []).join(" | "), k.placement ? Object.values(k.placement).filter(Boolean).length + "/6" : "", k.count]);
  }
  download(`mazen-tool-${stamp(r)}${only ? "-" + only : ""}.csv`, "﻿" + rows.map((row) => row.map(q).join(",")).join("\r\n"), "text/csv;charset=utf-8");
}

export function exportJSON(r, only) {
  const data = only ? { domain: r.domain, origin: r.origin, createdAt: r.createdAt, section: r.sections.find((s) => s.id === only) } : r;
  download(`mazen-tool-${stamp(r)}${only ? "-" + only : ""}.json`, JSON.stringify(data, null, 2), "application/json");
}

export function exportPDF(only) {
  // printing one section: hide everything else for this print only
  document.body.classList.toggle("print-one", !!only);
  document.querySelectorAll(".section").forEach((el) => el.classList.toggle("print-target", el.id === "sec-" + only));
  window.addEventListener("afterprint", () => document.body.classList.remove("print-one"), { once: true });
  // open every issue so the printed report is complete, then use the browser's "Save as PDF"
  document.querySelectorAll(only ? `#sec-${only} .idetail` : ".idetail").forEach((d) => (d.hidden = false));
  document.querySelectorAll(".reveal, .section").forEach((d) => d.classList.add("in"));
  document.querySelectorAll("details.passed").forEach((d) => (d.open = true));
  setTimeout(() => window.print(), 50);
}

// ---------------- Action Plan ----------------
// Turns every open issue into a prioritised task: how many overall points it is worth, how hard it is, and who does it.
const W = { meta: 12, headings: 8, content: 14, images: 8, keywords: 12, links: 10, schema: 8, ai: 8, technical: 14, speed: 7, mobile: 7 };
const D = { critical: 35, warning: 20, notice: 8 };
const scoreOf = (issues) => {
  let d = 0;
  for (const i of issues) d += D[i.sev] * (0.2 + 0.8 * (i.site ? 1 : Math.min(1, i.count / (i.total || 1)))) * (i.lh ? 0.5 : 1);
  let s = Math.round(100 * Math.exp(-d / 75));
  if (issues.some((i) => i.sev === "critical" && !i.lh)) s = Math.min(s, 69);
  return s;
};
const QUICK = /^(title_|desc_|og_missing|h1_|heading_skip|no_h2|title_h1_mismatch|kw_not_|img_alt|lang_missing|charset_missing|robots_|sitemap_missing|canonical_|viewport_missing|zoom_disabled|http_no_redirect|noindex_pages|nofollow_internal|anchor_empty|schema_website_missing|schema_org_missing|schema_breadcrumb_missing|hreflang_missing)/;
const HEAVY = /^(content_duplicate|content_thin|content_empty|kw_duplicate|kw_none|slow_ttfb|https_missing|orphan|depth_deep|lh:(largest|total-blocking|unused-javascript|render-blocking|server-response|bootup|mainthread))/;
const ownerOf = (id, sec) =>
  /^(content_|kw_|title_|desc_|h1_|heading|no_h2|img_alt|text_ratio|ai_no_questions|ai_no_structure|ai_long_intro|eeat_)/.test(id) ? "content"
  : /^(orphan|depth_deep|few_internal|anchor_empty|link_redirect|nofollow)/.test(id) ? "seo"
  : sec === "keywords" ? "seo" : "dev";

export function buildPlan(r) {
  const totalW = r.sections.reduce((a, s) => a + (s.score == null ? 0 : W[s.id] || 0), 0) || 1;
  const items = [];
  for (const s of r.sections) {
    if (s.score == null) continue;
    for (const i of s.issues) {
      const without = scoreOf(s.issues.filter((x) => x !== i));
      const gain = ((without - s.score) * (W[s.id] || 0)) / totalW;
      const effort = HEAVY.test(i.id) ? 3 : QUICK.test(i.id) ? 1 : 2;
      items.push({ issue: i, sec: s.id, gain: Math.max(0, gain), effort, owner: ownerOf(i.id, s.id), prio: (gain + (i.sev === "critical" ? 3 : 0)) / effort });
    }
  }
  items.sort((a, b) => b.prio - a.prio);
  const phase = (it) => it.issue.sev === "critical" ? 0 : it.issue.sev === "warning" && it.effort === 1 ? 1 : it.issue.sev === "warning" ? 2 : 3;
  const phases = [[], [], [], []];
  for (const it of items) phases[phase(it)].push(it);
  // projected score if everything is fixed: every measured section goes to 100
  const target = Math.round(r.sections.reduce((a, s) => a + (s.score == null ? 0 : 100 * (W[s.id] || 0)), 0) / totalW);
  const quickGain = Math.round(phases[0].concat(phases[1]).reduce((a, it) => a + it.gain, 0));
  return { phases, total: items.length, target, quickGain };
}

export function exportPlanCSV(r, lang, plan, labels) {
  const T = STR[lang];
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [[labels.phase, "#", T.th_sev, T.th_issue, labels.section, labels.pages, labels.effort, labels.owner, labels.impact, labels.fix]];
  let n = 0;
  plan.phases.forEach((ph, pi) => ph.forEach((it) => {
    const i = it.issue;
    const [title, fix] = i.lh ? [i.lh.title, i.lh.desc] : (ISSUES[i.id]?.[lang] || [i.id, ""]);
    rows.push([labels.phases[pi][0], ++n, T["sev_" + i.sev], title, T.sec[it.sec][0], i.site ? "Site-wide" : `${i.count}/${i.total}`, labels.efforts[it.effort], labels.owners[it.owner], `+${it.gain.toFixed(1)}`, fix]);
  }));
  download(`mazen-tool-${stamp(r)}-action-plan.csv`, "﻿" + rows.map((row) => row.map(q).join(",")).join("\r\n"), "text/csv;charset=utf-8");
}
