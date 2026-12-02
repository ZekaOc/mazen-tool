import { STR, ISSUES, PASS } from "./i18n.js";
import { analyze } from "./engine.js";
import { saveReport, getReport, saveState, loadState } from "./store.js";
import { exportCSV, exportJSON, exportPDF, buildPlan, exportPlanCSV } from "./export.js";
import { mountLens } from "./lens.js";
import { LOGO } from "./logo.js";
import { renderInsights } from "./insights-view.js";
import { renderCro } from "./cro-view.js";
import { renderCompare } from "./compare-view.js";
import { listReports } from "./store.js";
import { platformTip, platformLabel, aiPanel, linkSuggestHTML, wireLinkSuggest, serpHTML, wireSerp, progressHTML, progressText, whiteLabel, shareReport, gunzip, aiSuggestHTML, wireAiSuggest, toolText } from "./report-tools.js";

const app = document.getElementById("app");
let lang = (() => { try { return localStorage.getItem("lang") || "ar"; } catch { return "ar"; } })();
let T = STR[lang];
let running = null; // AbortController of the analysis in progress
let prog = null;    // progress of that analysis, so leaving the page and coming back shows it again
let lastReportId = (() => { try { return localStorage.getItem("mt-last-report"); } catch { return null; } })();
const rememberReport = (id) => { lastReportId = id; try { localStorage.setItem("mt-last-report", id); } catch {} };
let unmountLens = null;
let curPlatform = null; // platform of the report on screen, for platform-specific fixes

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (iso) => new Date(iso).toLocaleString(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
const short = (u) => { try { const x = new URL(u); return decodeURIComponent(x.pathname + x.search) || "/"; } catch { return u; } };
const issueText = (i) => i.lh ? [i.lh.title, i.lh.desc] : (ISSUES[i.id]?.[lang] || [i.id, ""]);

function setLang(l) {
  lang = l; T = STR[l];
  try { localStorage.setItem("lang", l); } catch {}
  document.documentElement.lang = l;
  document.documentElement.dir = T.dir;
  route();
}



function nav(active) {
  return `<header class="wrap nav">
    <a class="wordmark" href="#/" aria-label="zeka · ${T.brand}">${LOGO}<span class="product">${T.brand}</span></a>
    <nav class="links" aria-label="main">
      <a href="${!running && lastReportId ? `#/report/${encodeURIComponent(lastReportId)}` : "#/"}" data-seo-link class="hide-sm" ${active === "home" || active === "report" ? 'aria-current="page"' : ""}>SEO Audit</a>
      <a href="#/insights" ${active === "insights" ? 'aria-current="page"' : ""}>Console & Analytics</a>
      <a href="#/cro" ${active === "cro" ? 'aria-current="page"' : ""}>CRO & UX</a>
      <a href="#/compare" class="hide-sm" ${active === "compare" ? 'aria-current="page"' : ""}>SEO Compare</a>
      <button class="lang" data-act="lang" lang="${lang === "ar" ? "en" : "ar"}">${T.lang_switch}</button>
    </nav>
  </header>`;
}
const footer = () => "";

function ruler(score, big) {
  const n = score == null ? 0 : Math.round(score / 2);
  return `<div class="ruler ${big ? "big" : ""} ${score == null ? "na" : ""}" role="img" aria-label="${score ?? T.not_measured}/100">${Array.from({ length: 50 }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("")}</div>`;
}
const glyph = (sev) => `<span class="g ${sev}" title="${T["sev_" + sev]}"></span>`;
const chev = `<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>`;

// ================= HOME =================
async function renderHome() {
  document.title = `${T.brand} | ${lang === "ar" ? "تحليل السيو الداخلي والتقني" : "On-page & technical SEO audit"}`;
  app.innerHTML = `${nav("home")}
  <main>
    <section class="wrap hero">
      <div>
        <h1>${T.hero_title}</h1>
        <p class="sub">${T.hero_sub}</p>
        <form class="analyze-form" novalidate>
          <label class="field-label" for="domain">${T.input_label}</label>
          <div class="field">
            <input id="domain" name="domain" type="text" inputmode="url" autocomplete="url" spellcheck="false" placeholder="${T.input_ph}" required>
            <button class="btn" type="submit">${T.analyze}</button>
          </div>
          <div class="form-row">
            <label for="limit">${T.pages_limit}</label>
            <select id="limit" class="select">${[50, 100, 250, 500, 1000, 2500, 5000].map((n) => `<option value="${n}" ${n === 100 ? "selected" : ""}>${T.pages_n(n)}</option>`).join("")}</select>
            <span class="muted">${T.hero_note}</span>
          </div>
          <div class="form-error" role="alert" hidden></div>
          <p class="resume" hidden></p>
        </form>
      </div>
      <div class="specimen" aria-hidden="true">${specimenHTML()}</div>
    </section>
    <section class="wrap tools" aria-label="tools">
      <a class="tool on" href="#/"><span class="tool-ic">SEO</span><b>SEO Audit</b><small>${T.tool_seo}</small></a>
      <a class="tool" href="#/insights"><span class="tool-ic">GA</span><b>Search Console & Analytics Insights</b><small>${T.tool_ins}</small></a>
      <a class="tool" href="#/cro"><span class="tool-ic">UX</span><b>CRO & UX Audit</b><small>${T.tool_cro}</small></a>
      <a class="tool" href="#/compare"><span class="tool-ic">VS</span><b>SEO Competitor Compare</b><small>${T.tool_cmp}</small></a>
    </section>
  </main>${footer()}`;
  unmountLens = mountLens(app.querySelector(".specimen"));
  const form = app.querySelector("form");
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const domain = form.domain.value.trim();
    const err = form.querySelector(".form-error");
    if (!/^(https?:\/\/)?(([\p{L}\p{N}-]+\.)+[\p{L}]{2,}|localhost)(:\d+)?(\/.*)?$/iu.test(domain)) { err.textContent = T.err_invalid; err.hidden = false; form.domain.focus(); return; }
    run(domain, Number(form.limit.value));
  });
  // a way back to the last audit
  if (lastReportId) getReport(lastReportId).then((r) => {
    const el = app.querySelector(".resume");
    if (!r || !el) return;
    el.innerHTML = `${T.last_audit} <a href="#/report/${encodeURIComponent(r.id)}"><bdi>${esc(r.domain)}</bdi> · <b class="num">${r.overall}/100</b></a>`;
    el.hidden = false;
  }).catch(() => {});
}

function specimenHTML() {
  const wf = (code) => `<div class="wf">
      <div class="bar"><i></i><i></i><i></i><b></b></div>
      <div class="top"><div class="img"></div><div class="lines"><div class="ln h"></div><div class="ln ${code ? "" : "soft"}" style="width:90%"></div><div class="ln ${code ? "" : "soft"}" style="width:70%"></div><div class="ln ${code ? "" : "soft"}" style="width:80%"></div><div class="ln" style="width:44%;height:30px;border-radius:999px;margin-top:8px"></div></div></div>
      <div class="cards"><div class="card"></div><div class="card"></div><div class="card"></div></div>
      <div class="lines body"><div class="ln" style="width:38%;height:18px"></div><div class="ln ${code ? "" : "soft"}"></div><div class="ln ${code ? "" : "soft"}" style="width:94%"></div><div class="ln ${code ? "" : "soft"}" style="width:86%"></div><div class="ln ${code ? "" : "soft"}" style="width:60%"></div></div>
      <div class="foot"></div></div>`;
  const tags = [
    ["4%", "3.2%", "&lt;title&gt;غلاية كهربائية | متجر…&lt;/title&gt;"],
    ["52%", "14%", "&lt;h1&gt; ✓"],
    ["8%", "26%", 'alt="" ✗', "alt"],
    ["12%", "45%", '"@type": "Product"'],
    ["52%", "31%", "meta description: 54 ✗"],
    ["14%", "70%", "&lt;h3&gt; ← &lt;h1&gt; ✗", "alt"],
    ["46%", "62%", 'rel="canonical" ✓'],
    ["56%", "48%", "words: 124 · thin", "alt"],
    ["10%", "89%", "lang=&quot;ar&quot; ✓"],
    ["55%", "86%", "LCP 4.8s ✗", "alt"],
  ];
  return `<div class="layer page">${wf(false)}</div>
    <div class="layer code">${wf(true)}${tags.map(([x, y, t, c]) => `<span class="tag ${c || ""}" style="left:${x};top:${y}">${t}</span>`).join("")}</div>
    <div class="lens-ring"></div>`;
}

// ================= RUN =================
const STEPS = ["discover", "pages", "links", "psi", "score"];
function paintProgress() {
  if (!prog) return;
  const label = { discover: T.p_discover, pages: T.p_pages(prog.done || 0, prog.limit), links: T.p_links, psi: T.p_psi, score: T.p_score };
  const idx = STEPS.indexOf(prog.step);
  let url = prog.url || ""; try { url = decodeURIComponent(url); } catch {}
  app.innerHTML = `${nav("home")}<main class="wrap progress" aria-live="polite">
    <p class="domain">${esc(prog.domain.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</p>
    <ol class="steps">${STEPS.map((st, i) => `<li data-s="${st}" class="${i < idx ? "done" : i === idx ? "active" : ""}"><span class="dot"></span><span class="t">${label[st]}</span></li>`).join("")}</ol>
    <div class="ticker">${esc(url)}</div>
    <div><button class="btn ghost" data-act="cancel">${T.cancel}</button></div>
  </main>`;
}
const onAuditPage = () => ["", "#", "#/", "#/new"].includes(location.hash);

async function run(domain, limit) {
  unmountLens?.(); unmountLens = null;
  running?.abort();
  running = new AbortController();
  prog = { domain, limit, step: "discover", done: 0, url: "" };
  if (!onAuditPage()) location.hash = "#/";
  paintProgress();
  try {
    const report = await analyze(domain, {
      limit, lang, signal: running.signal,
      onProgress: (p) => {
        prog.step = p.step || prog.step;
        if (p.step === "pages") prog.done = p.done || 0;
        if (p.url) prog.url = p.url;
        // update the live page only if the person is still looking at it
        const view = app.querySelector("main.progress");
        if (!view) return;
        const idx = STEPS.indexOf(prog.step);
        view.querySelectorAll(".steps li").forEach((li, i) => (li.className = i < idx ? "done" : i === idx ? "active" : ""));
        if (p.step === "pages") view.querySelector('[data-s="pages"] .t').textContent = T.p_pages(prog.done, prog.total = p.total || limit);
        if (p.url) { let u = p.url; try { u = decodeURIComponent(u); } catch {} view.querySelector(".ticker").textContent = u; }
      },
    });
    report.id = `${report.domain}-${Date.now()}`;
    await saveReport(report);
    rememberReport(report.id);
    running = null; prog = null;
    if (onAuditPage()) location.hash = `#/report/${encodeURIComponent(report.id)}`;
    else toast(`${T.audit_ready(report.domain)} <a href="#/report/${encodeURIComponent(report.id)}">${T.open_report}</a>`);
  } catch (e) {
    running = null; prog = null;
    if (e.name === "AbortError") { if (onAuditPage()) { location.hash = "#/"; route(); } return; }
    if (!onAuditPage()) { toast(`${T.err_generic} ${esc(domain)}`); return; }
    await renderHome();
    const err = app.querySelector(".form-error");
    app.querySelector("#domain").value = domain;
    err.textContent = e.code === "unreachable" && e.detail === "host_blocked" ? T.err_host_blocked : e.code === "unreachable" ? `${T.err_unreachable} (${e.detail || "—"})` : e.code === "invalid_domain" ? T.err_invalid : `${T.err_generic} ${e.message}`;
    err.hidden = false;
  } finally { running = null; prog = null; }
}

function toast(html) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast"; t.setAttribute("role", "status"); t.innerHTML = html;
  document.body.append(t);
  t.addEventListener("click", (e) => { if (e.target.closest("a")) t.remove(); });
  setTimeout(() => t.remove(), 15000);
}

// ================= REPORT =================
const statusOf = (sc) => sc == null ? "na" : sc >= 90 ? "great" : sc >= 70 ? "good" : sc > 30 ? "mid" : "bad";
const statusLabel = (sc) => ({ great: T.status_great, good: T.status_good, mid: T.status_mid, bad: T.status_bad, na: T.not_measured })[statusOf(sc)];
const countUp = (n) => `<b class="num" data-count="${n}">${n}</b>`;
const sevBadge = (sev) => `<span class="sev sev-${sev}">${T["sev_" + sev]}</span>`;

async function renderReport(id, given, shared) {
  const r = given || await getReport(id).catch(() => null);
  if (!r) { location.hash = "#/"; return; }
  curPlatform = r.platform || null;
  if (!shared && r.id) rememberReport(r.id);
  const ctx = { lang, T, esc, short, statusOf, fmtDate };
  document.title = `${r.domain} · ${r.overall}/100 · ${T.brand}`;
  const sevCount = (s, sev) => s.issues.filter((i) => i.sev === sev).length;
  const plan = buildPlan(r);
  app.innerHTML = `${nav("report")}
  <main>
    <div class="wrap print-head">${T.brand} · ${T.print_title}</div>
    <section class="wrap report-head reveal">
      <div>
        <h1>${esc(r.domain)}</h1>
        <div class="meta">${T.analyzed_on} ${fmtDate(r.createdAt)} · ${T.pages_analyzed(r.pages.length)}${r.platform ? ` · <span class="plat">${platformLabel(lang)}: <b>${esc(r.platform)}</b></span>` : ""}</div>
      </div>
      <div class="actions">
        <button class="btn ghost small" data-act="export-menu" aria-haspopup="true" aria-expanded="false">${icon.download}${T.export}</button>
        <div class="menu" hidden>
          <button data-act="pdf">${T.export_pdf}</button>
          <button data-act="csv">${T.export_csv}</button>
          <button data-act="json">${T.export_json}</button>
          <button data-act="wl">${toolText[lang].wl}</button>
          <button data-act="share">${toolText[lang].share}</button>
        </div>
        ${shared ? "" : `<a class="btn ghost small" href="#/new">${T.new_audit}</a><button class="btn small" data-act="rerun">${icon.refresh}${T.reanalyze}</button>`}
      </div>
    </section>

    <section class="wrap hero-score reveal">
      <div class="score-card st-${statusOf(r.overall)}">
        <p class="overall-label">${T.overall}</p>
        <div class="big-score">${countUp(r.overall)}<span>/100</span></div>
        <span class="status">${statusLabel(r.overall)}</span>
        <div class="meter"><i style="--w:${r.overall}%"></i></div>
        <div class="sev-counts">${["critical", "warning", "notice"].map((sv) => `<div class="sevc sevc-${sv}"><b class="num">${r.counts[sv]}</b><span>${T["sev_" + sv]}</span></div>`).join("")}</div>
      </div>
      <div class="sec-grid">${r.sections.map((s) => `
        <a class="sec-card st-${statusOf(s.score)}" style="--n:${r.sections.indexOf(s)}" href="#sec-${s.id}" data-jump="${s.id}">
          <span class="name">${T.sec[s.id][0]}</span>
          <span class="sc">${s.score == null ? "—" : countUp(s.score)}</span>
          <span class="meter"><i style="--w:${s.score ?? 0}%"></i></span>
          <span class="mini">${s.score == null ? T.not_measured : ["critical", "warning", "notice"].map((sv) => sevCount(s, sv) ? `<em class="dot-${sv}">${sevCount(s, sv)}</em>` : "").join("") || `<em class="dot-pass">✓</em>`}</span>
        </a>`).join("")}</div>
    </section>

    ${shared ? "" : `<section class="wrap progress-sec no-print" id="sec-progress"></section>`}

    <nav class="sec-tabs" aria-label="sections"><div class="wrap">${r.sections.map((s) => `<a href="#sec-${s.id}" data-jump="${s.id}" class="st-${statusOf(s.score)}"><i></i>${T.sec[s.id][0]}<b class="num">${s.score ?? "—"}</b></a>`).join("")}<a href="#sec-plan" data-jump="plan" class="tab-plan"><i></i>${T.plan.title}</a></div></nav>

    ${r.sections.map((s) => sectionHTML(s, r)).join("")}
    ${planHTML(r, plan)}
  </main>${footer()}`;

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  app.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("sec-" + a.dataset.jump).scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  }));
  app.querySelectorAll("[data-toggle]").forEach((b) => b.addEventListener("click", () => {
    const row = app.querySelector(`#${b.dataset.toggle}`);
    const open = row.hidden;
    row.hidden = !open;
    b.setAttribute("aria-expanded", String(open));
    b.closest("tr").classList.toggle("open", open);
    b.querySelector(".lbl").textContent = open ? T.hide_pages : b.dataset.label;
  }));
  const menu = app.querySelector(".menu"), mbtn = app.querySelector('[data-act="export-menu"]');
  mbtn.addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; mbtn.setAttribute("aria-expanded", String(!menu.hidden)); });
  document.addEventListener("click", () => { if (menu) menu.hidden = true; });
  app.querySelector('[data-act="pdf"]').addEventListener("click", () => exportPDF());
  app.querySelector('[data-act="csv"]').addEventListener("click", () => exportCSV(r, lang));
  app.querySelector('[data-act="json"]').addEventListener("click", () => exportJSON(r));
  app.querySelectorAll("[data-sx]").forEach((b) => b.addEventListener("click", () => {
    const id = b.dataset.sec;
    if (b.dataset.sx === "pdf") exportPDF(id); else if (b.dataset.sx === "csv") exportCSV(r, lang, id); else exportJSON(r, id);
  }));
  app.querySelectorAll("[data-plan]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.plan === "pdf") exportPDF("plan"); else if (b.dataset.plan === "csv") exportPlanCSV(r, lang, plan, T.plan);
    else exportJSON({ ...r, sections: [{ id: "plan", phases: plan.phases.map((ph, i) => ({ phase: T.plan.phases[i][0], tasks: ph.map((it) => ({ section: it.sec, issue: it.issue.id, severity: it.issue.sev, affected: it.issue.count, impact: +it.gain.toFixed(1), effort: T.plan.efforts[it.effort], owner: T.plan.owners[it.owner] })) })) }] }, "plan");
  }));
  app.querySelector('[data-act="rerun"]')?.addEventListener("click", () => run(r.origin, r.settings?.limit || 100));
  app.querySelector('[data-act="wl"]').addEventListener("click", () => whiteLabel(r, plan, ctx, () => exportPDF()));
  app.querySelector('[data-act="share"]').addEventListener("click", (e) => shareReport(r, lang, e.currentTarget));
  const linksSec = r.sections.find((x) => x.id === "links");
  if (linksSec) wireLinkSuggest(app.querySelector("#sec-links"), linksSec, ctx);
  wireSerp(app, r, ctx);
  wireAiSuggest(app, r, ctx);
  if (!shared) fillProgress(r, ctx);
  initKwTable();
  animateReport(reduce);
}

async function fillProgress(r, ctx) {
  const box = app.querySelector("#sec-progress"); if (!box) return;
  const list = (await listReports().catch(() => [])).filter((x) => x.domain === r.domain && x.createdAt < r.createdAt);
  const prev = list[0] ? await getReport(list[0].id).catch(() => null) : null;
  const draw = (p) => {
    box.innerHTML = progressHTML(r, p, ctx);
    box.querySelector("[data-prog-file]")?.addEventListener("change", async (e) => {
      try {
        const o = JSON.parse(await e.target.files[0].text());
        if (!o.sections || o.domain !== r.domain) throw new Error();
        draw(o);
      } catch { alert(progressText(lang).badFile); }
    });
  };
  draw(prev);
}

// numbers count up, meters and rulers fill, blocks rise in as they enter the screen
function animateReport(reduce) {
  const els = app.querySelectorAll(".reveal, .section");
  const run = (el) => {
    el.classList.add("in");
    el.querySelectorAll("[data-count]").forEach((b) => {
      if (b.dataset.done) return; b.dataset.done = 1;
      const to = +b.dataset.count, t0 = performance.now(), dur = 900;
      if (reduce) return;
      const step = (t) => { const k = Math.min(1, (t - t0) / dur); b.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
      b.textContent = 0; requestAnimationFrame(step);
    });
  };
  if (reduce || !("IntersectionObserver" in window)) { els.forEach(run); return; }
  const io = new IntersectionObserver((ents) => ents.forEach((e) => { if (e.isIntersecting) { run(e.target); io.unobserve(e.target); } }), { threshold: 0.08 });
  els.forEach((el) => io.observe(el));
  // highlight the current section in the sticky tabs
  const tabs = [...app.querySelectorAll(".sec-tabs a")];
  const spy = new IntersectionObserver((ents) => ents.forEach((e) => {
    if (!e.isIntersecting) return;
    tabs.forEach((t) => t.classList.toggle("active", t.dataset.jump === e.target.id.slice(4)));
    app.querySelector(".sec-tabs a.active")?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }), { rootMargin: "-45% 0px -50% 0px" });
  app.querySelectorAll(".section").forEach((s) => spy.observe(s));
}

const icon = {
  download: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v12m0 0l-5-5m5 5l5-5M4 21h16"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`,
  check: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12l5 5 9-10"/></svg>`,
};

let rowSeq = 0;
function issuesTable(s) {
  if (!s.issues.length) return s.score == null ? "" : `<div class="all-good">${icon.check}${T.no_issues}</div>`;
  return `<div class="table-wrap"><table class="itable">
    <thead><tr><th>${T.th_sev}</th><th>${T.th_issue}</th><th>${T.th_affected}</th><th></th></tr></thead>
    <tbody>${s.issues.map((i) => {
      const [title, fix] = issueText(i);
      const id = `d${++rowSeq}`;
      const pct = i.site ? 100 : Math.round((i.count / (i.total || 1)) * 100);
      const affected = i.site ? `<span class="site">${esc(i.note || i.lh?.display || "Site-wide")}</span>`
        : `<div class="aff"><span class="num">${i.count} / ${i.total}</span><span class="bar sev-${i.sev}"><i style="--w:${pct}%"></i></span></div>`;
      const pages = i.pages || [];
      const urls = pages.length ? `<table class="utable"><thead><tr><th>${T.th_url}</th><th>${T.th_detail}</th></tr></thead><tbody>${pages.map((p) => `<tr><td><a class="url" href="${esc(p.url)}" target="_blank" rel="noopener"><bdi>${esc(short(p.url))}</bdi></a></td><td dir="auto">${esc(p.note || "")}</td></tr>`).join("")}</tbody></table>` : `<p class="muted">${T.no_detail_pages}</p>`;
      const label = pages.length ? T.view_pages(pages.length) : T.how_fix;
      return `<tr class="irow">
        <td>${sevBadge(i.sev)}</td>
        <td class="ititle" dir="${i.lh ? "auto" : T.dir}">${esc(title)}</td>
        <td>${affected}</td>
        <td class="act"><button class="btn-row" data-toggle="${id}" data-label="${esc(label)}" aria-expanded="false" aria-controls="${id}">${icon.eye}<span class="lbl">${esc(label)}</span></button></td>
      </tr>
      <tr class="idetail" id="${id}" hidden><td colspan="4"><div class="detail-in">
        ${fix ? `<div class="fixbox"><b>${T.how_fix}</b><span dir="${i.lh ? "auto" : T.dir}">${esc(fix)}</span></div>` : ""}
        ${curPlatform && platformTip(curPlatform, i.id, lang) ? `<div class="fixbox plat-tip"><b>${toolText[lang].tip} ${esc(curPlatform)}</b><span dir="${T.dir}">${esc(platformTip(curPlatform, i.id, lang))}</span></div>` : ""}
        ${urls}
      </div></td></tr>`;
    }).join("")}</tbody></table></div>`;
}

function passedList(s) {
  if (!s.passed.length) return "";
  return `<div class="passed-block"><h3>${icon.check}${T.passed} <span class="num">${s.passed.length}</span></h3>
    <ul class="passed-grid">${s.passed.map((id) => `<li>${icon.check}<span dir="${T.dir}">${esc(PASS[id]?.[lang] || ISSUES[id]?.[lang]?.[0] || id)}</span></li>`).join("")}</ul></div>`;
}

function planHTML(r, plan) {
  const P = T.plan;
  let n = 0;
  const phase = (items, pi) => `<div class="plan-phase ph-${pi}">
    <div class="plan-ph-h"><b>${P.phases[pi][0]}</b><span class="pill num">${items.length}</span><p>${P.phases[pi][1]}</p></div>
    ${items.length ? `<div class="table-wrap"><table class="itable plan-t"><thead><tr><th>#</th><th>${T.th_issue}</th><th>${P.section}</th><th>${P.pages}</th><th>${P.effort}</th><th>${P.owner}</th><th>${P.impact}</th></tr></thead><tbody>
    ${items.map((it) => { const i = it.issue; const [title, fix] = issueText(i); return `<tr>
      <td class="num pn">${++n}</td>
      <td class="ititle" dir="${i.lh ? "auto" : T.dir}">${sevBadge(i.sev)} ${esc(title)}${fix ? `<div class="muted small plan-fix">${esc(fix)}</div>` : ""}</td>
      <td><a href="#sec-${it.sec}" data-jump="${it.sec}" class="plan-sec">${T.sec[it.sec][0]}</a></td>
      <td class="num">${i.site ? "—" : `<bdi>${i.count}/${i.total}</bdi>`}</td>
      <td><span class="eff eff-${it.effort}">${P.efforts[it.effort]}</span></td>
      <td><span class="own">${P.owners[it.owner]}</span></td>
      <td class="num gain"><bdi dir="ltr">${it.gain < 0.1 ? "<0.1" : "+" + it.gain.toFixed(1)}</bdi></td></tr>`; }).join("")}
    </tbody></table></div>` : `<p class="muted">${P.empty}</p>`}</div>`;
  return `<section class="section wrap plan" id="sec-plan" aria-labelledby="h-plan">
    <div class="sec-head"><div><h2 id="h-plan">${P.title}</h2><p>${P.desc}</p></div>
      <div class="plan-target"><span class="num">${r.overall}</span><span class="arr">${T.dir === "rtl" ? "←" : "→"}</span><b class="num">${plan.target}</b></div></div>
    <p class="plan-intro">${P.intro(plan.total, r.overall, plan.target, plan.quickGain)}</p>
    ${plan.phases.map(phase).join("")}
    <p class="muted small">${P.impactHint}</p>
    <div class="sec-export no-print"><span>${T.sec_export}</span>
      <button class="btn ghost small" data-plan="pdf">PDF</button>
      <button class="btn ghost small" data-plan="csv">CSV</button>
      <button class="btn ghost small" data-plan="json">JSON</button>
    </div>
  </section>`;
}

function sectionHTML(s, r) {
  const [name, desc] = T.sec[s.id];
  const na = s.score == null;
  const side = sidePanel(s, r);
  const wide = s.id === "mobile" || s.id === "speed" || s.id === "keywords" || s.id === "ai";
  return `<section class="section wrap st-${statusOf(s.score)}" id="sec-${s.id}" aria-labelledby="h-${s.id}">
    <div class="sec-head">
      <div><h2 id="h-${s.id}">${name}</h2><p>${desc}</p></div>
      <div class="sec-score"><div>${na ? "<b>—</b>" : countUp(s.score)}<span>${na ? "" : "/100"}</span></div><span class="status">${statusLabel(s.score)}</span></div>
      <div class="meter wide"><i style="--w:${s.score ?? 0}%"></i></div>
    </div>
    ${na ? `<p class="muted">${T.not_measured_note}</p>` : ""}
    ${s.id === "mobile" ? mobileShots(s) : ""}
    ${s.id === "speed" && !na ? speedPanel(s) : ""}
    <div class="sec-body ${wide || !side ? "full" : ""}">
      <div>${issuesTable(s)}${passedList(s)}</div>
      ${!wide && side ? `<aside class="panel">${side}</aside>` : ""}
    </div>
    ${s.id === "keywords" ? keywordsExtra(s) : ""}
    ${s.id === "links" ? linkSuggestHTML(s, { lang, esc, short }) : ""}
    ${s.id === "ai" ? `<div class="xblock ai-panel">${aiPanel(s, { lang, esc })}</div>` : ""}
    ${s.id === "meta" ? serpHTML(r, { lang }) + aiSuggestHTML(r, { lang }) : ""}
    <div class="sec-export no-print"><span>${T.sec_export}</span>
      <button class="btn ghost small" data-sx="pdf" data-sec="${s.id}">PDF</button>
      <button class="btn ghost small" data-sx="csv" data-sec="${s.id}">CSV</button>
      <button class="btn ghost small" data-sx="json" data-sec="${s.id}">JSON</button>
    </div>
  </section>`;
}

const groupsHTML = (groups) => `<div class="dupe-groups" style="margin-bottom:12px">${groups.slice(0, 10).map((g) => `<div class="dupe"><ul>${(g.pages || g).map((u) => `<li><bdi class="url">${esc(short(u))}</bdi></li>`).join("")}</ul></div>`).join("")}</div>`;

function sidePanel(s, r) {
  const d = s.data || {};
  const tname = (t) => T["t_" + t] || t;
  switch (s.id) {
    case "meta": return `<h3>${T.d_site}</h3><dl class="kv"><dt>${T.d_title_len}</dt><dd class="num">${d.titleAvg}</dd><dt>${T.d_desc_len}</dt><dd class="num">${d.descAvg}</dd><dt>Title</dt><dd class="num">${d.withTitle}/${d.total}</dd><dt>Meta Description</dt><dd class="num">${d.withDesc}/${d.total}</dd></dl>`;
    case "content": return `<table class="mini"><thead><tr><th>${T.type}</th><th class="r">${T.d_count}</th><th class="r">${T.d_avg_words}</th></tr></thead><tbody>${Object.entries(d.byType || {}).map(([t, v]) => `<tr><td>${tname(t)}</td><td class="r num">${v.count}</td><td class="r num">${v.avg}</td></tr>`).join("")}</tbody></table>
      <h3>${T.d_shortest}</h3><table class="mini"><tbody>${(d.shortest || []).map((p) => `<tr><td><bdi class="url">${esc(short(p.url))}</bdi></td><td class="r num">${p.words}</td></tr>`).join("")}</tbody></table>`;
    case "images": return `<dl class="kv"><dt>${T.d_total_images}</dt><dd class="num">${d.total}</dd><dt>Alt Text</dt><dd class="num">${d.withAlt}/${d.total}</dd><dt>WebP / AVIF / SVG</dt><dd class="num">${d.modern}/${d.total}</dd>${d.avgKb != null ? `<dt>${T.d_avg_kb}</dt><dd class="num">${d.avgKb} KB</dd>` : ""}</dl>`;
    case "links": return `<dl class="kv"><dt>${T.d_avg_links}</dt><dd class="num">${d.avgInternal}</dd></dl><h3>${T.d_inbound}</h3><table class="mini"><tbody>${(d.top || []).map((p) => `<tr><td><bdi class="url">${esc(short(p.url))}</bdi></td><td class="r num">${p.count}</td></tr>`).join("")}</tbody></table>`;
    case "schema": return d.types?.length ? `<table class="mini"><thead><tr><th>${T.d_types}</th><th class="r">${T.d_pages_with}</th></tr></thead><tbody>${d.types.map((t) => `<tr><td><bdi>${esc(t.type)}</bdi></td><td class="r num">${t.pages}/${d.total}</td></tr>`).join("")}</tbody></table>` : "";
    case "technical": return `<dl class="kv"><dt>${T.d_https}</dt><dd>${d.https ? T.yes : T.no}</dd><dt>${T.d_robots}</dt><dd>${d.robots ? T.found : T.missing}</dd><dt>${T.d_sitemap}</dt><dd class="num">${d.sitemaps?.length ? d.sitemapCount : T.missing}</dd><dt>Noindex</dt><dd class="num">${d.noindex}</dd><dt>TTFB</dt><dd class="num">${d.avgTtfb} ms</dd>${Object.entries(d.statuses || {}).map(([k, v]) => `<dt>${k}</dt><dd class="num">${v}</dd>`).join("")}</dl>`;
    case "headings": return "";
    case "ai": return aiPanel(s, { lang, esc });
    default: return "";
  }
}

function keywordsExtra(s) {
  const d = s.data || {};
  const marks = ["title", "h1", "description", "slug", "intro", "alt"];
  const dupKeys = new Set((d.dupes || []).flatMap((g) => g.pages));
  const dupes = d.dupes || [];
  const dupeCard = (g, hidden) => `<div class="dupe"${hidden ? " data-more hidden" : ""}><div class="dupe-h"><b>${esc(g.keyword)}</b><span class="pill num">${g.pages.length}</span></div><ul>${g.pages.map((u) => `<li><a class="url" href="${esc(u)}" target="_blank" rel="noopener"><bdi>${esc(short(u))}</bdi></a></li>`).join("")}</ul></div>`;
  const rows = (d.table || []).map((row) => {
    const missing = row.placement ? marks.filter((m) => !row.placement[m]).length : 6;
    const flags = [!row.keyword ? "none" : "", dupKeys.has(row.url) ? "dupe" : "", row.placement && !row.placement.title ? "notitle" : "", row.placement && !row.placement.h1 ? "noh1" : ""].filter(Boolean).join(" ");
    return `<tr data-flags="${flags}" data-q="${esc((short(row.url) + " " + (row.keyword || "") + " " + (row.secondary || []).join(" ")).toLowerCase())}">
    <td><a class="url" href="${esc(row.url)}" target="_blank" rel="noopener"><bdi>${esc(short(row.url))}</bdi></a><div class="sec2">${T["t_" + row.type] || ""}</div></td>
    <td>${row.keyword ? `<span class="kw">${esc(row.keyword)}</span>${dupKeys.has(row.url) ? ` <span class="sev sev-critical">Cannibalization</span>` : ""}${row.secondary?.length ? `<div class="sec2">${row.secondary.map(esc).join("، ")}</div>` : ""}` : `<span class="sev sev-warning">No Keyword</span>`}</td>
    ${marks.map((m) => `<td class="c">${row.placement ? `<span class="mark ${row.placement[m] ? "on" : ""}" title="${row.placement[m] ? T.yes : T.no}"></span>` : ""}</td>`).join("")}
    <td class="num">${row.density ?? ""}</td><td class="num c">${row.keyword ? `${6 - missing}/6` : "—"}</td></tr>`;
  }).join("");
  const filters = [["all", T.kw_all], ["none", "No Keyword"], ["dupe", "Cannibalization"], ["notitle", "Not in Title"], ["noh1", "Not in H1"]];
  return `${dupes.length ? `<div class="kw-block"><h3>${T.d_dupe_groups} <span class="pill num">${dupes.length}</span></h3>
    <div class="dupe-groups">${dupes.map((g, i) => dupeCard(g, i >= 6)).join("")}</div>
    ${dupes.length > 6 ? `<button class="btn ghost small more-btn" data-more-btn>${T.show_more(dupes.length - 6)}</button>` : ""}</div>` : ""}
  <div class="kw-block" data-kw>
    <h3>${T.d_kw_table} <span class="pill num">${(d.table || []).length}</span></h3>
    <div class="kw-tools">
      <input type="search" class="kw-search" placeholder="${T.kw_search}" aria-label="${T.kw_search}">
      <div class="kw-filters" role="group">${filters.map(([k, l], i) => `<button class="chip-btn${i ? "" : " on"}" data-filter="${k}">${l}</button>`).join("")}</div>
    </div>
    <div class="table-wrap kw-table-wrap"><table class="kw-table"><thead><tr><th>${T.page}</th><th>${T.keyword}</th>${marks.map((m) => `<th class="c">${T["pl_" + m]}</th>`).join("")}<th><bdi>Density %</bdi></th><th class="c">Score</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <div class="pager"><button class="btn-row" data-page="-1">‹</button><span class="pinfo num"></span><button class="btn-row" data-page="1">›</button></div>
  </div>`;
}

// keywords table: search + filter chips + 25 rows per page
function initKwTable() {
  const box = app.querySelector("[data-kw]");
  if (box) {
    const rows = [...box.querySelectorAll("tbody tr")];
    const per = 25;
    let page = 0, filter = "all", q = "";
    const info = box.querySelector(".pinfo"), prev = box.querySelector('[data-page="-1"]'), next = box.querySelector('[data-page="1"]');
    const draw = () => {
      const match = rows.filter((r) => (filter === "all" || r.dataset.flags.split(" ").includes(filter)) && (!q || r.dataset.q.includes(q)));
      const pages = Math.max(1, Math.ceil(match.length / per));
      page = Math.min(page, pages - 1);
      const show = new Set(match.slice(page * per, page * per + per));
      rows.forEach((r) => (r.hidden = !show.has(r)));
      info.textContent = match.length ? `${page * per + 1}–${Math.min(match.length, page * per + per)} / ${match.length}` : T.kw_empty;
      prev.disabled = page === 0; next.disabled = page >= pages - 1;
    };
    box.querySelector(".kw-search").addEventListener("input", (e) => { q = e.target.value.trim().toLowerCase(); page = 0; draw(); });
    box.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
      box.querySelectorAll("[data-filter]").forEach((x) => x.classList.toggle("on", x === b));
      filter = b.dataset.filter; page = 0; draw();
    }));
    prev.addEventListener("click", () => { page--; draw(); box.scrollIntoView({ block: "start", behavior: "smooth" }); });
    next.addEventListener("click", () => { page++; draw(); box.scrollIntoView({ block: "start", behavior: "smooth" }); });
    draw();
  }
  app.querySelectorAll("[data-more-btn]").forEach((b) => b.addEventListener("click", () => {
    b.parentElement.querySelectorAll("[data-more]").forEach((e) => (e.hidden = false));
    b.remove();
  }));
}

// Google thresholds: [good up to, poor above]
const MET = {
  lcp: ["LCP", "Largest Contentful Paint", 2500, 4000], fcp: ["FCP", "First Contentful Paint", 1800, 3000],
  tbt: ["TBT", "Total Blocking Time", 200, 600], cls: ["CLS", "Cumulative Layout Shift", 0.1, 0.25],
  si: ["Speed Index", "Speed Index", 3400, 5800], inp: ["INP", "Interaction to Next Paint", 200, 500], ttfb: ["TTFB", "Time to First Byte", 800, 1800],
};
const fmtMet = (k, v) => v == null ? "—" : k === "cls" ? (+v).toFixed(3).replace(/0+$/, "").replace(/\.$/, ".0") : v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(1)} s`;
const metSt = (k, v) => v == null ? "na" : v <= MET[k][2] ? "good" : v <= MET[k][3] ? "mid" : "bad";
const metLabel = (st) => ({ good: T.status_good, mid: T.status_mid, bad: T.status_bad, na: "—" })[st];
const metCell = (k, v) => { const st = metSt(k, v); return `<td class="mc st-${st}"><bdi dir="ltr" class="num">${fmtMet(k, v)}</bdi><span class="mdot">${metLabel(st)}</span></td>`; };
const target = (k) => `<bdi dir="ltr">≤ ${fmtMet(k, MET[k][2])}</bdi>`;
const scoreCell = (v) => `<td class="mc st-${statusOf(v)}"><b class="num">${v ?? "—"}</b></td>`;

function metricsTable(cols) {
  // cols: [{label, psi}]
  const keys = ["lcp", "fcp", "tbt", "cls", "si"].filter((k) => cols.some((c) => c.psi?.metrics?.[k]));
  return `<div class="table-wrap"><table class="itable mtable">
    <thead><tr><th>Metric</th>${cols.map((c) => `<th>${c.label}</th>`).join("")}<th>${T.m_target}</th></tr></thead>
    <tbody>
      <tr class="mrow-score"><td><b>Performance</b></td>${cols.map((c) => scoreCell(c.psi?.scores?.performance)).join("")}<td><bdi dir="ltr">≥ 90</bdi></td></tr>
      ${keys.map((k) => `<tr><td><b>${MET[k][0]}</b><div class="muted small">${MET[k][1]}</div></td>${cols.map((c) => metCell(k, c.psi?.metrics?.[k]?.value)).join("")}<td>${target(k)}</td></tr>`).join("")}
    </tbody></table></div>`;
}

function mobileShots(s) {
  const p = s.data?.psi;
  if (!p?.screenshot) return `<p class="muted" style="margin-bottom:24px">${T.d_no_shot}</p>`;
  const sc = p.scores || {};
  return `<div class="mob-wrap">
    <div class="phones">
      <figure class="phone" style="margin:0"><div class="frame"><div class="screen"><img src="${p.screenshot}" alt="${T.d_mobile_shot}"></div></div><figcaption>${T.d_mobile_shot}</figcaption></figure>
      ${p.fullPage?.data ? `<figure class="phone full" style="margin:0"><div class="frame"><div class="screen" tabindex="0" aria-label="${T.d_mobile_full}"><img src="${p.fullPage.data}" alt="${T.d_mobile_full}"></div></div><figcaption>${T.d_mobile_full}<small>${T.d_scroll_full}</small></figcaption></figure>` : ""}
    </div>
    <div class="mob-tables">
      <h3>${T.d_scores} · ${T.d_mobile}</h3>
      <div class="table-wrap"><table class="itable mtable"><thead><tr><th>Category</th><th>Score</th></tr></thead><tbody>
        ${["performance", "accessibility", "bestPractices", "seo"].map((k) => `<tr><td><b>${T["sc_" + k]}</b></td>${scoreCell(sc[k])}</tr>`).join("")}
      </tbody></table></div>
      ${metricsTable([{ label: T.d_mobile, psi: p }])}
    </div>
  </div>`;
}

function speedPanel(s) {
  const { mobile, desktop } = s.data || {};
  const f = mobile?.field;
  const fk = ["lcp", "inp", "cls", "ttfb"].filter((k) => f?.[k]);
  const fv = (k) => (k === "cls" ? f[k].p75 / 100 : f[k].p75);
  const field = fk.length ? `<div class="table-wrap"><table class="itable mtable">
      <thead><tr><th>Metric</th><th>${T.m_p75}</th><th>${T.m_target}</th></tr></thead>
      <tbody>${fk.map((k) => `<tr><td><b>${MET[k][0]}</b><div class="muted small">${MET[k][1]}</div></td>${metCell(k, fv(k))}<td>${target(k)}</td></tr>`).join("")}</tbody></table></div>`
    : `<p class="muted">${T.d_field_none}</p>`;
  return `<div style="margin-bottom:28px"><h3 class="mt-h">Lab Data · Lighthouse</h3>${metricsTable([{ label: T.d_mobile, psi: mobile }, { label: T.d_desktop, psi: desktop }])}</div>
    <div style="margin-bottom:36px"><h3 class="mt-h">${T.d_field}</h3>${field}</div>`;
}

async function renderShared(id) {
  app.innerHTML = `${nav("report")}<main class="wrap"><p class="muted" style="padding:80px 0">…</p></main>`;
  try {
    const res = await fetch(`/api/share?id=${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error();
    const r = JSON.parse(await gunzip(await res.arrayBuffer()));
    await renderReport(null, r, true);
  } catch { app.innerHTML = `${nav("report")}<main class="wrap"><p style="padding:80px 0">${T.shared_missing}</p></main>`; }
}

// ================= ROUTER =================
async function route() {
  unmountLens?.(); unmountLens = null;
  const h = location.hash;
  if (h.startsWith("#/report/")) await renderReport(decodeURIComponent(h.slice(9)));
  else if (h.startsWith("#/s/")) await renderShared(h.slice(4));
  else if (h === "#/compare") { document.title = `SEO Compare · ${T.brand}`; renderCompare(app, lang, nav("compare"), { analyze, saveReport }); }
  else if (h === "#/cro") { document.title = `CRO & UX Audit · ${T.brand}`; renderCro(app, lang, nav("cro")); }
  else if (h === "#/insights") { document.title = `Console & Analytics · ${T.brand}`; renderInsights(app, lang, nav("insights")); }
  else if (running && prog) paintProgress();
  else await renderHome();
  window.scrollTo(0, 0);
}

// "SEO Audit" in the menu always goes back to what's current: the running audit or the last report
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-seo-link]");
  if (!a) return;
  e.preventDefault();
  location.hash = !running && lastReportId ? `#/report/${encodeURIComponent(lastReportId)}` : "#/";
});

app.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-act]");
  if (!t) return;
  if (t.dataset.act === "lang") setLang(lang === "ar" ? "en" : "ar");
  if (t.dataset.act === "cancel") running?.abort();
});
window.addEventListener("hashchange", () => route());

document.documentElement.lang = lang;
document.documentElement.dir = T.dir;
route();
if (document.documentElement.classList.contains("intro-on")) {
  setTimeout(() => { document.documentElement.classList.remove("intro-on"); try { sessionStorage.setItem("introSeen", "1"); } catch {} }, 3450);
}
