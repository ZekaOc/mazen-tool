// CRO & UX Audit page: one site or a landing page, optionally against up to 3 competitors.
import { auditSite, CRO_TEXT, CRO_CATS, CRO_IDS } from "./cro.js";
import { saveState, loadState } from "./store.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const short = (u) => { try { const x = new URL(u); return decodeURIComponent(x.hostname.replace(/^www\./, "") + x.pathname).replace(/\/$/, ""); } catch { return u; } };
const st = (s) => (s == null ? "na" : s >= 90 ? "great" : s >= 70 ? "good" : s > 30 ? "mid" : "bad");
const check = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5 9-10"/></svg>`;

const U = {
  ar: {
    title: "CRO & UX Audit",
    sub: "تحليل تجربة المستخدم وعوامل التحويل والثقة لأي موقع أو صفحة هبوط، مع مقارنة مباشرة بمنافسيك. مفيد لفريق SEO والميديا باير وصاحب المتجر.",
    main: "موقعك أو صفحة الهبوط", mainPh: "example.com أو رابط صفحة هبوط",
    comp: "المنافسون (اختياري)", compPh: (n) => `منافس ${n}`,
    run: "ابدأ التحليل", note: "لو كتبت الدومين فقط سنفحص الرئيسية وصفحة منتج وصفحة تصنيف تلقائيًا. لو كتبت رابط صفحة هبوط سنفحصها هي.",
    steps: { home: "قراءة الصفحة", inner: "فحص صفحة المنتج والتصنيف", psi: "قياس تجربة Mobile عبر Google" },
    err: "تعذّر تحليل", errHint: "تأكد من الرابط ومن أن الموقع يعمل.",
    score: "CRO Score", strengths: "Strengths", issues: "Issues to Fix", analyzed: "الصفحات التي تم فحصها",
    home: "الصفحة", product: "Product Page", category: "Category Page",
    compare: "Comparison", advantage: "Competitor Advantages", advHint: "أشياء يفعلها منافسوك ولا يفعلها موقعك.",
    check: "Check", you: "موقعك", pass: "موجود", fail: "غير موجود", na: "—",
    shot: "Mobile Screenshot", payments: "Payment Methods", again: "تحليل جديد", print: "Export PDF",
    details: "تفاصيل", none: "لا توجد مشكلات.", impact: "Impact", high: "High", medium: "Medium", low: "Low",
  },
};
U.en = { ...U.ar, ...{
  sub: "UX, conversion and trust analysis for any site or landing page, with a direct comparison to your competitors. Useful for SEO, media buyers and store owners.",
  main: "Your site or landing page", mainPh: "example.com or a landing page URL", comp: "Competitors (optional)", compPh: (n) => `Competitor ${n}`,
  run: "Start analysis", note: "Enter a domain and we'll check the homepage plus one product and one category page. Enter a landing page URL and we'll check that page.",
  steps: { home: "Reading the page", inner: "Checking product and category pages", psi: "Measuring mobile UX with Google" },
  err: "Couldn't analyze", errHint: "Check the URL and that the site is up.", analyzed: "Pages checked", home: "Page",
  advHint: "Things your competitors do that your site doesn't.", you: "You", pass: "Yes", fail: "No", details: "Details", none: "No issues.",
} };

let last = null;     // finished result, also saved on this device
let job = null;      // analysis in progress: keeps going if the person opens another page
let restored = false;
const page = () => document.querySelector('main[data-tool="cro"]');

export async function renderCro(app, lang, navHTML) {
  if (!restored) { restored = true; if (!last) last = await loadState("cro"); }
  const T = U[lang] || U.ar;
  const inputs = job?.inputs || last?.inputs || [];
  app.innerHTML = `${navHTML}<main class="wrap ins cro" data-tool="cro">
    <header class="ins-head"><h1>${T.title}</h1><p>${T.sub}</p></header>
    <form class="cro-form" novalidate>
      <label class="field-label" for="cro-main">${T.main}</label>
      <div class="field"><input id="cro-main" type="text" inputmode="url" spellcheck="false" placeholder="${T.mainPh}" value="${esc(inputs[0] || "")}"><button class="btn" type="submit">${T.run}</button></div>
      <p class="muted cro-note">${T.note}</p>
      <label class="field-label">${T.comp}</label>
      <div class="cro-comps">${[1, 2, 3].map((n) => `<input class="cro-comp" type="text" inputmode="url" spellcheck="false" placeholder="${T.compPh(n)}" value="${esc(inputs[n] || "")}">`).join("")}</div>
      <div class="form-error" role="alert" hidden></div>
    </form>
    <div class="cro-progress"></div>
    <div class="cro-result"></div>
  </main>`;
  app.querySelector(".cro-form").addEventListener("submit", (e) => { e.preventDefault(); run(app, T, lang); });
  if (job) paint(T);
  else if (last?.results) draw(app, T, last.results);
}

function paint(T) {
  const root = page(); if (!root || !job) return;
  root.querySelector(".cro-form .btn").disabled = job.running;
  root.querySelector(".cro-progress").innerHTML = `<ol class="steps cro-steps">${job.rows.map((r) => `<li class="${r.cls}"><span class="dot"></span><span><b><bdi>${esc(r.u.replace(/^https?:\/\//, ""))}</bdi></b> <small class="muted">${esc(r.text)}</small></span></li>`).join("")}</ol>`;
}

async function run(app, T, lang) {
  if (job?.running) return;
  const inputs = [app.querySelector("#cro-main").value, ...[...app.querySelectorAll(".cro-comp")].map((i) => i.value)].map((s) => s.trim());
  const err = app.querySelector(".form-error");
  err.hidden = true;
  if (!inputs[0]) { app.querySelector("#cro-main").focus(); return; }
  const list = inputs.filter(Boolean);
  job = { inputs, running: true, rows: list.map((u) => ({ u, cls: "active", text: "" })) };
  app.querySelector(".cro-result").innerHTML = "";
  paint(T);
  const results = await Promise.all(list.map(async (u, i) => {
    const row = job.rows[i];
    try {
      const r = await auditSite(u, { lang, onStep: (st) => { row.text = T.steps[st]; paint(T); } });
      row.cls = "done"; row.text = `${r.score}/100`; paint(T);
      return r;
    } catch (e) {
      row.cls = ""; row.text = `${T.err} (${e.detail || e.message})`; paint(T);
      return { error: true, input: u, detail: e.detail || e.message };
    }
  }));
  job.running = false; paint(T);
  const root = page();
  if (results[0].error) {
    if (root) { const er = root.querySelector(".form-error"); er.textContent = `${T.err} ${results[0].input}: ${results[0].detail}. ${T.errHint}`; er.hidden = false; }
    return;
  }
  last = { inputs, results };
  saveState("cro", last);
  if (root) {
    draw(root.parentElement, T, results);
    root.querySelector(".cro-result").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  job = null;
}

function draw(app, T, results) {
  const box = app.querySelector(".cro-result");
  const ok = results.filter((r) => !r.error);
  const me = ok[0];
  const C = CRO_TEXT[document.documentElement.lang === "en" ? "en" : "ar"];
  const impact = (w) => (w >= 3 ? ["critical", T.high] : w === 2 ? ["warning", T.medium] : ["notice", T.low]);
  const fails = me.results.filter((r) => r.pass === false).sort((a, b) => b.w - a.w);
  const passes = me.results.filter((r) => r.pass === true);
  const parts = [];

  parts.push(`<section class="hero-score in">
    <div class="score-card st-${st(me.score)}"><p class="overall-label">${T.score}</p>
      <div class="big-score"><b class="num">${me.score}</b><span>/100</span></div>
      <p class="cro-host"><bdi>${esc(me.host)}</bdi></p>
      <div class="meter"><i style="--w:${me.score}%"></i></div>
    </div>
    <div class="sec-grid">${CRO_CATS.map((c, i) => `<div class="sec-card st-${st(me.catScores[c])}" style="--n:${i}"><span class="name">${C.cats[c]}</span><span class="sc"><b class="num">${me.catScores[c] ?? "—"}</b></span><span class="meter"><i style="--w:${me.catScores[c] ?? 0}%"></i></span></div>`).join("")}</div>
  </section>`);

  parts.push(`<p class="cro-pages muted">${T.analyzed}: <bdi>${esc(short(me.url))}</bdi>${me.productUrl && me.productUrl !== me.url ? ` · ${T.product}: <a class="url" href="${esc(me.productUrl)}" target="_blank" rel="noopener"><bdi>${esc(short(me.productUrl))}</bdi></a>` : ""}${me.categoryUrl ? ` · ${T.category}: <a class="url" href="${esc(me.categoryUrl)}" target="_blank" rel="noopener"><bdi>${esc(short(me.categoryUrl))}</bdi></a>` : ""}</p>`);

  if (ok.length > 1) {
    const adv = CRO_IDS.filter(({ id }) => me.results.find((r) => r.id === id)?.pass === false && ok.slice(1).some((s) => s.results.find((r) => r.id === id)?.pass === true));
    if (adv.length) parts.push(`<section class="ins-sec"><div class="ins-sec-h"><h3>${T.advantage}</h3><p>${T.advHint}</p></div>
      <ul class="adv">${adv.map(({ id }) => `<li><span class="sev sev-critical">${esc(C[id][0])}</span><span class="muted">${ok.slice(1).filter((s) => s.results.find((r) => r.id === id)?.pass).map((s) => `<bdi>${esc(s.host)}</bdi>`).join("، ")}</span></li>`).join("")}</ul></section>`);
    const cell = (s, id) => { const p = s.results.find((r) => r.id === id)?.pass; return p == null ? `<td class="c muted">${T.na}</td>` : `<td class="c"><span class="yn ${p ? "y" : "n"}">${p ? "✓" : "✗"}</span></td>`; };
    parts.push(`<section class="ins-sec"><div class="ins-sec-h"><h3>${T.compare}</h3></div><div class="table-wrap"><table class="itable dtable cmp">
      <thead><tr><th>${T.check}</th>${ok.map((s, i) => `<th class="c"><bdi>${esc(s.host)}</bdi>${i === 0 ? ` <em>(${T.you})</em>` : ""}</th>`).join("")}</tr></thead>
      <tbody>
        <tr class="cmp-total"><td><b>${T.score}</b></td>${ok.map((s) => `<td class="c"><b class="cmp-sc st-${st(s.score)}">${s.score}</b></td>`).join("")}</tr>
        ${CRO_CATS.map((c) => `<tr class="cmp-cat"><td><b>${C.cats[c]}</b></td>${ok.map((s) => `<td class="c"><b class="cmp-sc st-${st(s.catScores[c])}">${s.catScores[c] ?? "—"}</b></td>`).join("")}</tr>
          ${CRO_IDS.filter((x) => x.cat === c).map(({ id }) => `<tr><td>${esc(C[id][2])}</td>${ok.map((s) => cell(s, id)).join("")}</tr>`).join("")}`).join("")}
        <tr><td>${T.payments}</td>${ok.map((s) => `<td class="c small">${s.pay.join(", ") || "—"}</td>`).join("")}</tr>
      </tbody></table></div></section>`);
  }

  parts.push(`<section class="ins-sec"><div class="ins-sec-h"><h3>${T.issues} <span class="pill num">${fails.length}</span></h3></div>
    ${fails.length ? `<div class="table-wrap"><table class="itable"><thead><tr><th>${T.impact}</th><th>${T.check}</th><th>${T.details}</th></tr></thead><tbody>
    ${fails.map((r) => { const [sev, lbl] = impact(r.w); return `<tr class="irow"><td><span class="sev sev-${sev}">${lbl}</span></td><td class="ititle">${esc(C[r.id][0])}<div class="muted small">${C.cats[r.cat]}</div></td><td>${esc(C[r.id][1])}</td></tr>`; }).join("")}
    </tbody></table></div>` : `<div class="all-good">${check}${T.none}</div>`}</section>`);

  parts.push(`<section class="ins-sec"><div class="passed-block"><h3>${check}${T.strengths} <span class="num">${passes.length}</span></h3>
    <ul class="passed-grid">${passes.map((r) => `<li>${check}<span>${esc(C[r.id][2])}</span></li>`).join("")}</ul></div></section>`);

  if (me.psi?.screenshot) parts.push(`<section class="ins-sec"><div class="ins-sec-h"><h3>${T.shot}</h3></div><div class="phones">
    ${ok.filter((s) => s.psi?.screenshot).map((s) => `<figure class="phone" style="margin:0"><div class="frame"><div class="screen" tabindex="0"><img src="${s.psi.fullPage?.data || s.psi.screenshot}" alt="${esc(s.host)}"></div></div><figcaption><bdi>${esc(s.host)}</bdi><small>Performance ${s.psi.scores?.performance ?? "—"} · LCP ${esc(s.psi.metrics?.lcp?.display || "—")}</small></figcaption></figure>`).join("")}
  </div></section>`);

  parts.push(`<div class="cro-actions"><button class="btn ghost small" data-cro="print">${T.print}</button></div>`);
  box.innerHTML = parts.join("");
  requestAnimationFrame(() => box.querySelectorAll(".hero-score, .meter").forEach((e) => e.classList.add("in")));
  box.querySelector('[data-cro="print"]').addEventListener("click", () => window.print());
}
