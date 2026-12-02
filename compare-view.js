// SEO Competitor Compare: runs the full SEO audit on up to 4 sites and lines them up section by section.
import { STR, ISSUES } from "./i18n.js";
import { saveState, loadState, getReport } from "./store.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const st = (s) => (s == null ? "na" : s >= 90 ? "great" : s >= 70 ? "good" : s > 30 ? "mid" : "bad");

const U = {
  ar: {
    title: "SEO Competitor Compare", sub: "حلّل موقعك ومعه حتى 3 منافسين بنفس فحوصات SEO Audit، وشوف كل قسم جنب بعضه: مين أقوى فين، وإيه اللي المنافس عامله وأنت لأ.",
    main: "موقعك", comp: "المنافسون", ph: (n) => `منافس ${n}`, pages: "عدد الصفحات لكل موقع", run: "ابدأ المقارنة",
    note: "كل موقع يتحلل بالكامل (زحف + PageSpeed)، فالمقارنة بتاخد وقت أطول من تحليل موقع واحد.",
    waiting: "في الانتظار", crawling: (d, t) => `${d} / ${t} صفحة`, done: "تم", failed: "تعذر التحليل",
    metric: "المقياس", overall: "السكور الكلي", you: "موقعك", open: "فتح التقرير الكامل",
    rows: { pages: "الصفحات المحللة", platform: "المنصة", words: "متوسط الكلمات", titles: "صفحات Title سليم", schema: "أنواع Schema", mobile: "Mobile Performance", desktop: "Desktop Performance", llms: "llms.txt", bots: "AI Bots ممنوعة", issues: "Critical / Warning" },
    winT: "أين يتفوق المنافسون", winD: "أقسام سكور المنافس فيها أعلى منك بـ 10 نقاط أو أكثر، ومشاكل عندك مش عنده.",
    gaps: "مشاكل عندك والمنافس سليم فيها", none: "موقعك متفوق أو متساوي في كل الأقسام.", yes: "موجود", no: "غير موجود",
  },
  en: {
    title: "SEO Competitor Compare", sub: "Audit your site and up to 3 competitors with the same SEO checks and see every section side by side: who's stronger where, and what they do that you don't.",
    main: "Your site", comp: "Competitors", ph: (n) => `Competitor ${n}`, pages: "Pages per site", run: "Start comparison",
    note: "Each site gets a full audit (crawl + PageSpeed), so this takes longer than a single audit.",
    waiting: "Waiting", crawling: (d, t) => `${d} / ${t} pages`, done: "Done", failed: "Couldn't analyze",
    metric: "Metric", overall: "Overall score", you: "You", open: "Open full report",
    rows: { pages: "Pages analyzed", platform: "Platform", words: "Average words", titles: "Pages with a good title", schema: "Schema types", mobile: "Mobile performance", desktop: "Desktop performance", llms: "llms.txt", bots: "AI bots blocked", issues: "Critical / Warning" },
    winT: "Where competitors win", winD: "Sections where a competitor scores 10+ points higher, and issues you have that they don't.",
    gaps: "Issues you have that they don't", none: "You lead or tie in every section.", yes: "Yes", no: "No",
  },
};

let last = null;     // { inputs, limit, reports }
let job = null;      // comparison in progress: keeps going if the person opens another page
let restored = false;
const page = () => document.querySelector('main[data-tool="compare"]');

export async function renderCompare(app, lang, navHTML, { analyze, saveReport }) {
  if (!restored) {
    restored = true;
    const saved = !last && (await loadState("compare"));
    if (saved?.ids?.length) {
      const reports = (await Promise.all(saved.ids.map((id) => getReport(id).catch(() => null)))).filter(Boolean);
      if (reports.length) last = { inputs: saved.inputs, limit: saved.limit, reports };
    }
  }
  const L = U[lang] || U.ar, T = STR[lang];
  const inputs = job?.inputs || last?.inputs || [];
  const lim = job?.limit || last?.limit || 100;
  app.innerHTML = `${navHTML}<main class="wrap ins cmp-page" data-tool="compare">
    <header class="ins-head"><h1>${L.title}</h1><p>${L.sub}</p></header>
    <form class="cro-form" novalidate>
      <label class="field-label" for="cmp-main">${L.main}</label>
      <div class="field"><input id="cmp-main" type="text" inputmode="url" spellcheck="false" placeholder="example.com" value="${esc(inputs[0] || "")}"><button class="btn" type="submit">${L.run}</button></div>
      <label class="field-label">${L.comp}</label>
      <div class="cro-comps">${[1, 2, 3].map((n) => `<input class="cro-comp" type="text" inputmode="url" spellcheck="false" placeholder="${L.ph(n)}" value="${esc(inputs[n] || "")}">`).join("")}</div>
      <div class="cmp-opts"><label>${L.pages} <select class="select" id="cmp-limit">${[50, 100, 250, 500].map((n) => `<option value="${n}" ${n === lim ? "selected" : ""}>${n}</option>`).join("")}</select></label><span class="muted small">${L.note}</span></div>
    </form>
    <div class="cro-progress"></div><div class="cro-result"></div></main>`;
  app.querySelector(".cro-form").addEventListener("submit", (e) => { e.preventDefault(); start(app, L, T, lang, analyze, saveReport); });
  if (job) paint();
  else if (last?.reports?.length) draw(app, L, T, lang, last.reports);
}

function paint() {
  const root = page(); if (!root || !job) return;
  root.querySelector(".cro-form .btn").disabled = job.running;
  root.querySelector(".cro-progress").innerHTML = `<ol class="steps cro-steps">${job.rows.map((r) => `<li class="${r.cls}"><span class="dot"></span><span><b><bdi>${esc(r.u)}</bdi></b> <small class="muted">${esc(r.text)}</small></span></li>`).join("")}</ol>`;
}

async function start(app, L, T, lang, analyze, saveReport) {
  if (job?.running) return;
  const inputs = [app.querySelector("#cmp-main").value, ...[...app.querySelectorAll(".cro-comp")].map((i) => i.value)].map((x) => x.trim()).filter(Boolean);
  if (!inputs.length) return;
  const limit = +app.querySelector("#cmp-limit").value;
  job = { inputs, limit, running: true, rows: inputs.map((u) => ({ u, cls: "", text: L.waiting })) };
  app.querySelector(".cro-result").innerHTML = "";
  paint();
  const reports = [];
  // one site at a time keeps the crawl polite and within the free proxy limits
  for (let i = 0; i < inputs.length; i++) {
    const row = job.rows[i]; row.cls = "active"; paint();
    try {
      const r = await analyze(inputs[i], { limit, lang, onProgress: (p) => { if (p.step === "pages") { row.text = L.crawling(p.done || 0, p.total || limit); paint(); } } });
      r.id = `${r.domain}-${Date.now()}`;
      await saveReport(r).catch(() => {});
      reports.push(r); row.cls = "done"; row.text = `${L.done} · ${r.overall}/100`; paint();
    } catch (err) {
      row.cls = ""; row.text = `${L.failed} (${err.detail || err.message})`; paint();
      if (i === 0) { job.running = false; paint(); return; }
    }
  }
  job.running = false; paint();
  last = { inputs, limit, reports };
  saveState("compare", { inputs, limit, ids: reports.map((r) => r.id) });
  const root = page();
  if (root) draw(root.parentElement, L, T, lang, reports);
  job = null;
}

function draw(app, L, T, lang, reps) {
  const me = reps[0];
  const sec = (r, id) => r.sections.find((s) => s.id === id);
  const head = `<tr><th>${L.metric}</th>${reps.map((r, i) => `<th class="c"><bdi>${esc(r.domain)}</bdi>${i === 0 ? ` <em>(${L.you})</em>` : ""}</th>`).join("")}</tr>`;
  const scoreRow = (label, get) => `<tr><td><b>${label}</b></td>${reps.map((r) => { const v = get(r); return `<td class="c"><b class="cmp-sc st-${st(v)}">${v ?? "—"}</b></td>`; }).join("")}</tr>`;
  const textRow = (label, get) => `<tr><td>${label}</td>${reps.map((r) => `<td class="c">${get(r)}</td>`).join("")}</tr>`;
  const ok = (r) => r.pages.filter((p) => p.status === 200);
  const avgWords = (r) => { const w = ok(r).map((p) => p.words || 0); return w.length ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : 0; };
  const goodTitles = (r) => { const o = ok(r); const g = o.filter((p) => p.title && [...p.title].length >= 30 && [...p.title].length <= 60).length; return o.length ? Math.round((g / o.length) * 100) + "%" : "—"; };
  const schemaTypes = (r) => (sec(r, "schema")?.data?.types || []).filter((t) => t.pages).map((t) => t.type).join(", ") || "—";
  const blockedBots = (r) => { const b = Object.entries(sec(r, "ai")?.data?.bots || {}).filter(([, v]) => /^blocked/.test(v)).map(([k]) => k); return b.length ? `<span class="small">${esc(b.join(", "))}</span>` : "0"; };
  const table = `<div class="table-wrap"><table class="itable dtable cmp"><thead>${head}</thead><tbody>
    <tr class="cmp-total"><td><b>${L.overall}</b></td>${reps.map((r) => `<td class="c"><b class="cmp-sc">${r.overall}</b></td>`).join("")}</tr>
    ${me.sections.map((s) => scoreRow(T.sec[s.id][0], (r) => sec(r, s.id)?.score)).join("")}
    ${textRow(L.rows.pages, (r) => `<span class="num">${r.pages.length}</span>`)}
    ${textRow(L.rows.platform, (r) => esc(r.platform || "—"))}
    ${textRow(L.rows.words, (r) => `<span class="num">${avgWords(r)}</span>`)}
    ${textRow(L.rows.titles, (r) => `<span class="num">${goodTitles(r)}</span>`)}
    ${textRow(L.rows.schema, (r) => `<span class="small">${esc(schemaTypes(r))}</span>`)}
    ${textRow(L.rows.mobile, (r) => `<span class="num">${sec(r, "speed")?.data?.mobile?.scores?.performance ?? "—"}</span>`)}
    ${textRow(L.rows.desktop, (r) => `<span class="num">${sec(r, "speed")?.data?.desktop?.scores?.performance ?? "—"}</span>`)}
    ${textRow(L.rows.llms, (r) => (r.discover?.llms?.found ? `<span class="yn y">✓</span>` : `<span class="yn n">✗</span>`))}
    ${textRow(L.rows.bots, blockedBots)}
    ${textRow(L.rows.issues, (r) => `<span class="num">${r.counts.critical} / ${r.counts.warning}</span>`)}
    <tr class="no-print"><td></td>${reps.map((r) => `<td class="c"><a class="btn ghost small" href="#/report/${encodeURIComponent(r.id)}">${L.open}</a></td>`).join("")}</tr>
  </tbody></table></div>`;

  // where competitors win
  const wins = [];
  for (const s of me.sections) {
    const mine = s.score;
    const better = reps.slice(1).filter((r) => sec(r, s.id)?.score != null && mine != null && sec(r, s.id).score - mine >= 10);
    if (!better.length) continue;
    const myIds = new Set(s.issues.filter((i) => !i.id.startsWith("lh:")).map((i) => i.id));
    const gaps = [...myIds].filter((id) => better.some((r) => !sec(r, s.id).issues.some((i) => i.id === id)));
    wins.push({ s, better, gaps });
  }
  const winHTML = wins.length ? wins.map((w) => `<div class="win"><h4>${T.sec[w.s.id][0]} <span class="num">${w.s.score}</span> ← ${w.better.map((r) => `<bdi>${esc(r.domain)}</bdi> <b class="num">${sec(r, w.s.id).score}</b>`).join(" · ")}</h4>
    ${w.gaps.length ? `<p class="muted small">${L.gaps}:</p><ul>${w.gaps.map((id) => `<li>${esc(ISSUES[id]?.[lang]?.[0] || id)}</li>`).join("")}</ul>` : ""}</div>`).join("") : `<p>${L.none}</p>`;

  app.querySelector(".cro-result").innerHTML = `<section class="ins-sec">${table}</section>
    ${reps.length > 1 ? `<section class="ins-sec"><div class="ins-sec-h"><h3>${L.winT}</h3><p>${L.winD}</p></div><div class="wins">${winHTML}</div></section>` : ""}`;
}
