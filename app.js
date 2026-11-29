import { STR, ISSUES } from "./i18n.js";
import { analyze } from "./engine.js";
import { saveReport, getReport } from "./store.js";
import { exportCSV, exportJSON, exportPDF } from "./export.js";
import { mountLens } from "./lens.js";
import { LOGO } from "./logo.js";

const app = document.getElementById("app");
let lang = (() => { try { return localStorage.getItem("lang") || "ar"; } catch { return "ar"; } })();
let T = STR[lang];
let running = null; // AbortController of the analysis in progress
let unmountLens = null;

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
      <a href="#/" class="hide-sm" ${active === "home" ? 'aria-current="page"' : ""}>${T.nav_new}</a>
      <button class="lang" data-act="lang" lang="${lang === "ar" ? "en" : "ar"}">${T.lang_switch}</button>
    </nav>
  </header>`;
}
const footer = () => `<footer class="wrap foot">${T.footer}</footer>`;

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
            <select id="limit" class="select">${[50, 100, 250, 500, 1000].map((n) => `<option value="${n}" ${n === 100 ? "selected" : ""}>${T.pages_n(n)}</option>`).join("")}</select>
            <span class="muted">${T.hero_note}</span>
          </div>
          <div class="form-error" role="alert" hidden></div>
        </form>
      </div>
      <div class="specimen" aria-hidden="true">${specimenHTML()}<span class="lens-hint">${T.lens_hint}</span></div>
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
async function run(domain, limit) {
  unmountLens?.(); unmountLens = null;
  running?.abort();
  running = new AbortController();
  const steps = ["discover", "pages", "links", "psi", "score"];
  const label = { discover: T.p_discover, pages: T.p_pages(0, limit), links: T.p_links, psi: T.p_psi, score: T.p_score };
  app.innerHTML = `${nav("home")}<main class="wrap progress" aria-live="polite">
    <p class="domain">${esc(domain.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</p>
    <ol class="steps">${steps.map((s) => `<li data-s="${s}"><span class="dot"></span><span class="t">${label[s]}</span></li>`).join("")}</ol>
    <div class="ticker"></div>
    <div><button class="btn ghost" data-act="cancel">${T.cancel}</button></div>
  </main>`;
  const mark = (step, text) => {
    const idx = steps.indexOf(step);
    app.querySelectorAll(".steps li").forEach((li, i) => li.className = i < idx ? "done" : i === idx ? "active" : "");
    if (text) app.querySelector(`[data-s="${step}"] .t`).textContent = text;
  };
  try {
    const report = await analyze(domain, {
      limit, lang, signal: running.signal,
      onProgress: (p) => mark(p.step, p.step === "pages" ? T.p_pages(p.done || 0, p.total || limit) : null),
    });
    report.id = `${report.domain}-${Date.now()}`;
    await saveReport(report);
    location.hash = `#/report/${encodeURIComponent(report.id)}`;
  } catch (e) {
    if (e.name === "AbortError") { location.hash = "#/"; route(); return; }
    await renderHome();
    const err = app.querySelector(".form-error");
    app.querySelector("#domain").value = domain;
    err.textContent = e.code === "unreachable" ? T.err_unreachable : e.code === "invalid_domain" ? T.err_invalid : `${T.err_generic} ${e.message}`;
    err.hidden = false;
  } finally { running = null; }
}

// ================= REPORT =================
async function renderReport(id) {
  const r = await getReport(id).catch(() => null);
  if (!r) { location.hash = "#/"; return; }
  document.title = `${r.domain} · ${r.overall}/100 · ${T.brand}`;
  const secName = (sid) => T.sec[sid][0];
  app.innerHTML = `${nav("report")}
  <main>
    <div class="wrap print-head">${T.brand} · ${T.print_title}</div>
    <section class="wrap report-head">
      <div>
        <h1>${esc(r.domain)}</h1>
        <div class="meta">${T.analyzed_on} ${fmtDate(r.createdAt)} · ${T.pages_analyzed(r.pages.length)}</div>
      </div>
      <div class="actions">
        <button class="btn ghost small" data-act="export-menu" aria-haspopup="true" aria-expanded="false">${T.export}</button>
        <div class="menu" hidden>
          <button data-act="pdf">${T.export_pdf}</button>
          <button data-act="csv">${T.export_csv}</button>
          <button data-act="json">${T.export_json}</button>
        </div>
        <button class="btn small" data-act="rerun">${T.reanalyze}</button>
      </div>
    </section>
    <section class="wrap overview">
      <div>
        <p class="overall-label">${T.overall}</p>
        <div class="big-score num"><b>${r.overall}</b><span>/100</span></div>
        <div style="margin-top:22px">${ruler(r.overall, true)}</div>
        <div class="sev-counts">${["critical", "warning", "notice"].map((s) => `<div>${glyph(s)}<b class="num">${r.counts[s]}</b><span>${T["sev_" + s]}</span></div>`).join("")}</div>
      </div>
      <ul class="index">${r.sections.map((s) => `<li><a href="#sec-${s.id}" data-jump="${s.id}"><span class="name">${secName(s.id)}</span><span class="score num">${s.score ?? "—"}</span>${ruler(s.score)}</a></li>`).join("")}</ul>
    </section>
    ${r.sections.map((s) => sectionHTML(s, r)).join("")}
  </main>${footer()}`;

  app.querySelectorAll("[data-jump]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    document.getElementById("sec-" + a.dataset.jump).scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }));
  app.querySelectorAll(".issue > button").forEach((b) => b.addEventListener("click", () => {
    const li = b.parentElement, open = li.getAttribute("aria-expanded") === "true";
    li.setAttribute("aria-expanded", String(!open)); b.setAttribute("aria-expanded", String(!open));
    li.querySelector(".detail").hidden = open;
  }));
  const menu = app.querySelector(".menu"), mbtn = app.querySelector('[data-act="export-menu"]');
  mbtn.addEventListener("click", (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; mbtn.setAttribute("aria-expanded", String(!menu.hidden)); });
  document.addEventListener("click", () => { if (menu) menu.hidden = true; }, { once: true });
  app.querySelector('[data-act="pdf"]').addEventListener("click", () => exportPDF());
  app.querySelector('[data-act="csv"]').addEventListener("click", () => exportCSV(r, lang));
  app.querySelector('[data-act="json"]').addEventListener("click", () => exportJSON(r));
  app.querySelector('[data-act="rerun"]').addEventListener("click", () => run(r.origin, r.settings?.limit || 100));
}

function sectionHTML(s, r) {
  const [name, desc] = T.sec[s.id];
  const na = s.score == null;
  const total = (i) => i.site ? "" : T.affected(i.count, i.total);
  const issues = s.issues.length ? `<ul class="issues">${s.issues.map((i) => {
    const [title, fix] = issueText(i);
    const note = i.note || i.lh?.display;
    const urls = (i.pages || []).map((p) => `<li><a class="url" href="${esc(p.url)}" target="_blank" rel="noopener"><bdi>${esc(short(p.url))}</bdi></a>${p.note ? `<span class="note">${esc(p.note)}</span>` : ""}</li>`).join("");
    return `<li class="issue" aria-expanded="false">
      <button aria-expanded="false">${glyph(i.sev)}<span class="title" dir="auto">${esc(title)}</span><span class="count num">${note && i.site ? esc(note) : total(i)}</span>${chev}</button>
      <div class="detail" hidden>
        ${fix ? `<p class="fix"><b>${T.how_fix}</b> <span dir="auto">${esc(fix)}</span></p>` : ""}
        ${urls ? `<ul class="urls">${urls}</ul>` : ""}
      </div></li>`;
  }).join("")}</ul>` : `<p class="empty-ok">${na ? "" : T.no_issues}</p>`;
  const passed = s.passed.length ? `<details class="passed"><summary>${T.passed}: ${s.passed.length}</summary><ul>${s.passed.map((id) => `<li>${esc(ISSUES[id]?.[lang]?.[0] || id)}</li>`).join("")}</ul></details>` : "";
  const side = sidePanel(s, r);
  const wide = s.id === "mobile" || s.id === "speed" || s.id === "keywords";
  return `<section class="section wrap" id="sec-${s.id}" aria-labelledby="h-${s.id}">
    <div class="sec-head">
      <div><h2 id="h-${s.id}">${name}</h2><p>${desc}</p></div>
      <div class="sec-score num"><b>${na ? "—" : s.score}</b><span>${na ? T.not_measured : "/100"}</span></div>
      ${ruler(s.score)}
    </div>
    ${na ? `<p class="muted">${T.not_measured_note}</p>` : ""}
    ${s.id === "mobile" ? mobileShots(s) : ""}
    ${s.id === "speed" && !na ? speedPanel(s) : ""}
    <div class="sec-body ${wide || !side ? "full" : ""}">
      <div>${issues}${passed}</div>
      ${!wide && side ? `<aside class="panel">${side}</aside>` : ""}
    </div>
    ${s.id === "keywords" ? keywordsExtra(s) : ""}
  </section>`;
}

const groupsHTML = (groups) => `<div class="dupe-groups" style="margin-bottom:12px">${groups.slice(0, 10).map((g) => `<div class="dupe"><ul>${(g.pages || g).map((u) => `<li><bdi class="url">${esc(short(u))}</bdi></li>`).join("")}</ul></div>`).join("")}</div>`;

function sidePanel(s, r) {
  const d = s.data || {};
  const tname = (t) => T["t_" + t] || t;
  switch (s.id) {
    case "meta": return `<h3>${T.d_site}</h3><dl class="kv"><dt>${T.d_title_len}</dt><dd class="num">${d.titleAvg}</dd><dt>${T.d_desc_len}</dt><dd class="num">${d.descAvg}</dd><dt>title</dt><dd class="num">${d.withTitle}/${d.total}</dd><dt>description</dt><dd class="num">${d.withDesc}/${d.total}</dd></dl>`;
    case "content": return `<table class="mini"><thead><tr><th>${T.type}</th><th class="r">${T.d_count}</th><th class="r">${T.d_avg_words}</th></tr></thead><tbody>${Object.entries(d.byType || {}).map(([t, v]) => `<tr><td>${tname(t)}</td><td class="r num">${v.count}</td><td class="r num">${v.avg}</td></tr>`).join("")}</tbody></table>
      <h3>${T.d_shortest}</h3><table class="mini"><tbody>${(d.shortest || []).map((p) => `<tr><td><bdi class="url">${esc(short(p.url))}</bdi></td><td class="r num">${p.words}</td></tr>`).join("")}</tbody></table>`;
    case "images": return `<dl class="kv"><dt>${T.d_total_images}</dt><dd class="num">${d.total}</dd><dt>alt</dt><dd class="num">${d.withAlt}/${d.total}</dd><dt>WebP / AVIF / SVG</dt><dd class="num">${d.modern}/${d.total}</dd></dl>`;
    case "links": return `<dl class="kv"><dt>${T.d_avg_links}</dt><dd class="num">${d.avgInternal}</dd></dl><h3>${T.d_inbound}</h3><table class="mini"><tbody>${(d.top || []).map((p) => `<tr><td><bdi class="url">${esc(short(p.url))}</bdi></td><td class="r num">${p.count}</td></tr>`).join("")}</tbody></table>`;
    case "schema": return d.types?.length ? `<table class="mini"><thead><tr><th>${T.d_types}</th><th class="r">${T.d_pages_with}</th></tr></thead><tbody>${d.types.map((t) => `<tr><td><bdi>${esc(t.type)}</bdi></td><td class="r num">${t.pages}/${d.total}</td></tr>`).join("")}</tbody></table>` : "";
    case "technical": return `<dl class="kv"><dt>${T.d_https}</dt><dd>${d.https ? T.yes : T.no}</dd><dt>${T.d_robots}</dt><dd>${d.robots ? T.found : T.missing}</dd><dt>${T.d_sitemap}</dt><dd class="num">${d.sitemaps?.length ? d.sitemapCount : T.missing}</dd><dt>noindex</dt><dd class="num">${d.noindex}</dd><dt>TTFB</dt><dd class="num">${d.avgTtfb} ms</dd>${Object.entries(d.statuses || {}).map(([k, v]) => `<dt>${k}</dt><dd class="num">${v}</dd>`).join("")}</dl>`;
    case "headings": return "";
    default: return "";
  }
}

function keywordsExtra(s) {
  const d = s.data || {};
  const marks = ["title", "h1", "description", "slug", "intro", "alt"];
  return `${d.dupes?.length ? `<div style="margin-top:36px"><h3 style="margin:0 0 12px;font-size:20px">${T.d_dupe_groups}</h3><div class="dupe-groups">${d.dupes.map((g) => `<div class="dupe"><b>${esc(g.keyword)}</b> <span class="pill num">${g.pages.length}</span><ul>${g.pages.map((u) => `<li><a class="url" href="${esc(u)}" target="_blank" rel="noopener"><bdi>${esc(short(u))}</bdi></a></li>`).join("")}</ul></div>`).join("")}</div></div>` : ""}
  <div class="kw-table-wrap"><h3 style="margin:0 0 6px;font-size:20px">${T.d_kw_table}</h3>
  <table class="kw-table"><thead><tr><th>${T.page}</th><th>${T.keyword}</th>${marks.map((m) => `<th class="c">${T["pl_" + m]}</th>`).join("")}<th>%</th></tr></thead>
  <tbody>${(d.table || []).map((row) => `<tr>
    <td><a class="url" href="${esc(row.url)}" target="_blank" rel="noopener"><bdi>${esc(short(row.url))}</bdi></a><div class="sec2">${T["t_" + row.type] || ""}</div></td>
    <td>${row.keyword ? `<span class="kw">${esc(row.keyword)}</span>${row.secondary?.length ? `<div class="sec2">${row.secondary.map(esc).join("، ")}</div>` : ""}` : `<span class="muted">${T.none}</span>`}</td>
    ${marks.map((m) => `<td class="c">${row.placement ? `<span class="mark ${row.placement[m] ? "on" : ""}" title="${row.placement[m] ? T.yes : T.no}"></span>` : ""}</td>`).join("")}
    <td class="num">${row.density ?? ""}</td></tr>`).join("")}</tbody></table></div>`;
}

function mobileShots(s) {
  const p = s.data?.psi;
  if (!p?.screenshot) return `<p class="muted" style="margin-bottom:24px">${T.d_no_shot}</p>`;
  const sc = p.scores || {};
  return `<div class="sec-body" style="margin-bottom:40px">
    <div class="phones">
      <figure class="phone" style="margin:0"><div class="frame"><div class="screen"><img src="${p.screenshot}" alt="${T.d_mobile_shot}"></div></div><figcaption>${T.d_mobile_shot}</figcaption></figure>
      ${p.fullPage?.data ? `<figure class="phone full" style="margin:0"><div class="frame"><div class="screen" tabindex="0" aria-label="${T.d_mobile_full}"><img src="${p.fullPage.data}" alt="${T.d_mobile_full}"></div></div><figcaption>${T.d_mobile_full}<small>${T.d_scroll_full}</small></figcaption></figure>` : ""}
    </div>
    <aside class="panel"><h3>${T.d_scores} · ${T.d_mobile}</h3>
      <div class="lh-scores">${["performance", "accessibility", "bestPractices", "seo"].map((k) => `<div><b class="num">${sc[k] ?? "—"}</b><span>${T["sc_" + k]}</span></div>`).join("")}</div>
      ${metricsGrid(p)}
    </aside>
  </div>`;
}

function metricsGrid(p) {
  const m = p.metrics || {};
  return `<div class="metrics">${[["lcp", "LCP"], ["cls", "CLS"], ["tbt", "TBT"], ["fcp", "FCP"], ["si", "Speed Index"]].filter(([k]) => m[k]).map(([k, l]) => `<div class="metric"><div class="k">${l}</div><div class="v num">${esc(m[k].display || "—")}${m[k].score != null && m[k].score < 0.5 ? " <small>✗</small>" : ""}</div></div>`).join("")}</div>`;
}

function speedPanel(s) {
  const { mobile, desktop } = s.data || {};
  const col = (p, label) => !p?.scores ? `<div><h3>${label}</h3><p class="muted">${T.not_measured}</p></div>` : `<div><h3>${label} · <span class="num">${p.scores.performance}</span>/100</h3>${metricsGrid(p)}</div>`;
  const f = mobile?.field;
  const field = f && (f.lcp || f.inp || f.cls) ? `<div class="metrics" style="margin-top:8px">${[["lcp", "LCP", (v) => (v / 1000).toFixed(1) + " s"], ["inp", "INP", (v) => v + " ms"], ["cls", "CLS", (v) => (v / 100).toFixed(2)], ["ttfb", "TTFB", (v) => (v / 1000).toFixed(1) + " s"]].filter(([k]) => f[k]).map(([k, l, fmt]) => `<div class="metric"><div class="k">${l}</div><div class="v num">${fmt(f[k].p75)} <small>${f[k].cat === "FAST" ? "✓" : f[k].cat === "SLOW" ? "✗" : "~"}</small></div></div>`).join("")}</div>` : `<p class="muted">${T.d_field_none}</p>`;
  return `<div class="speed-cols">${col(mobile, T.d_mobile)}${col(desktop, T.d_desktop)}</div>
    <div style="margin-bottom:36px"><h3 style="margin:0 0 6px;font-size:17px">${T.d_field}</h3>${field}</div>`;
}

// ================= ROUTER =================
async function route() {
  unmountLens?.(); unmountLens = null;
  const h = location.hash;
  if (h.startsWith("#/report/")) await renderReport(decodeURIComponent(h.slice(9)));
  else if (!running) await renderHome();
  window.scrollTo(0, 0);
}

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
