// SEO Competitor Compare: runs the full SEO audit on up to 4 sites and lines them up section by section.
import { STR, ISSUES } from "./i18n.js";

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

let last = null;

export function renderCompare(app, lang, navHTML, { analyze, saveReport }) {
  const L = U[lang] || U.ar, T = STR[lang];
  app.innerHTML = `${navHTML}<main class="wrap ins cmp-page">
    <header class="ins-head"><h1>${L.title}</h1><p>${L.sub}</p></header>
    <form class="cro-form" novalidate>
      <label class="field-label" for="cmp-main">${L.main}</label>
      <div class="field"><input id="cmp-main" type="text" inputmode="url" spellcheck="false" placeholder="example.com" value="${esc(last?.inputs?.[0] || "")}"><button class="btn" type="submit">${L.run}</button></div>
      <label class="field-label">${L.comp}</label>
      <div class="cro-comps">${[1, 2, 3].map((n) => `<input class="cro-comp" type="text" inputmode="url" spellcheck="false" placeholder="${L.ph(n)}" value="${esc(last?.inputs?.[n] || "")}">`).join("")}</div>
      <div class="cmp-opts"><label>${L.pages} <select class="select" id="cmp-limit">${[50, 100, 250, 500].map((n) => `<option value="${n}" ${n === (last?.limit || 100) ? "selected" : ""}>${n}</option>`).join("")}</select></label><span class="muted small">${L.note}</span></div>
    </form>
    <div class="cro-progress"></div><div class="cro-result"></div></main>`;
  app.querySelector(".cro-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const inputs = [app.querySelector("#cmp-main").value, ...[...app.querySelectorAll(".cro-comp")].map((i) => i.value)].map((x) => x.trim()).filter(Boolean);
    if (!inputs.length) return;
    const limit = +app.querySelector("#cmp-limit").value;
    const btn = app.querySelector(".cro-form .btn"); btn.disabled = true;
    const prog = app.querySelector(".cro-progress");
    prog.innerHTML = `<ol class="steps cro-steps">${inputs.map((u, i) => `<li data-i="${i}"><span class="dot"></span><span><b><bdi>${esc(u)}</bdi></b> <small class="muted">${L.waiting}</small></span></li>`).join("")}</ol>`;
    app.querySelector(".cro-result").innerHTML = "";
    const reports = [];
    // one site at a time keeps the crawl polite and within the free proxy limits
    for (let i = 0; i < inputs.length; i++) {
      const li = prog.querySelector(`[data-i="${i}"]`); li.className = "active";
      try {
        const r = await analyze(inputs[i], { limit, lang, onProgress: (p) => { if (p.step === "pages") li.querySelector("small").textContent = L.crawling(p.done || 0, p.total || limit); } });
        r.id = `${r.domain}-${Date.now()}`;
        await saveReport(r).catch(() => {});
        reports.push(r); li.className = "done"; li.querySelector("small").textContent = `${L.done} · ${r.overall}/100`;
      } catch (err) { li.className = ""; li.querySelector("small").textContent = `${L.failed} (${err.detail || err.message})`; if (i === 0) { btn.disabled = false; return; } }
    }
    btn.disabled = false;
    last = { inputs, limit, reports };
    draw(app, L, T, lang, reports);
  });
  if (last?.reports?.length) draw(app, L, T, lang, last.reports);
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
