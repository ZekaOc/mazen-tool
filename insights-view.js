// Search Console & Analytics Insights page: upload, analyze in the browser, show opportunities.
import { readFiles, analyzeAll, guessBrand } from "./insights.js";
import { saveState, loadState } from "./store.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = (n, d = 0) => (n == null || isNaN(n) ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }));
const pct = (n, d = 1) => (n == null || isNaN(n) ? "—" : `${(n * 100).toFixed(d)}%`);
const short = (u) => { try { const x = new URL(u, "https://x"); return decodeURIComponent(x.pathname + x.search) || "/"; } catch { return u; } };
const UTILITY = /\/(cart|checkout|search|account|login|register|my-account|profile|wishlist|thank|order)(\/|$)/i;

const L = {
  ar: {
    title: "Search Console & Analytics Insights",
    sub: "ارفع ملفات Export من Search Console و Google Analytics 4، وستحصل على أفضل الفرص والمشكلات في بياناتك.",
    gscBox: "Search Console", gscHint: "ملف ZIP من تقرير Performance (أو ملفات CSV)",
    gaBox: "Google Analytics 4", gaHint: "ملفات CSV: Landing page و Traffic acquisition و Tech overview و E-commerce purchases",
    choose: "اختر الملفات", drop: "أو اسحبها هنا", brand: "Brand Keywords", brandHint: "كلمات اسم البراند لفصل Brand عن Non-brand، افصل بينها بفاصلة",
    analyze: "حلّل البيانات", privacy: "تُحلَّل الملفات على جهازك فقط، ولا تُرفع إلى أي خادم.",
    howTo: "طريقة الـ Export",
    req: "الملفات المطلوبة",
    reqSub: "كل ملف يضيف قسمًا للتحليل. يمكنك البدء بأي ملف، ويُفضّل أن تكون كل الملفات لنفس المدة.",
    got: "تم الرفع", missing: "لم يُرفع بعد",
    items: [
      ["gsc", "Search Console: Performance", "Search Console ← Performance ← Search results ← اختر المدة (يُفضّل آخر 3 شهور) ← Export ← Download CSV. هتنزل ملف ZIP واحد، ارفعه كما هو."],
      ["landing", "GA4: Landing page", "Reports ← Engagement ← Landing page ← أيقونة Share this report ← Download File ← Download CSV."],
      ["channels", "GA4: Traffic acquisition", "Reports ← Acquisition ← Traffic acquisition ← Share this report ← Download File ← Download CSV."],
      ["devices", "GA4: Tech overview", "Reports ← Tech ← Overview ← Share this report ← Download File ← Download CSV."],
      ["items", "GA4: E-commerce purchases", "Reports ← Monetization ← E-commerce purchases ← Share this report ← Download File ← Download CSV. (للمتاجر فقط)"],
    ],
    howGsc: "Search Console ← Performance ← Search results ← اختر المدة (يفضل 3 شهور، ويمكنك تفعيل Compare) ← Export ← Download CSV.",
    howGa: "GA4 ← Reports ← افتح التقرير ← أيقونة Share this report ← Download File ← Download CSV. التقارير: Engagement ← Landing page، Acquisition ← Traffic acquisition، Tech ← Tech details (Device category)، Monetization ← E-commerce purchases.",
    needFiles: "ارفع ملف Search Console أو ملفات GA4 أولًا.",
    reading: "جاري قراءة الملفات…", failed: "تعذّرت قراءة الملفات:",
    files: (n) => `${n} ملف`, newAnalysis: "تحليل ملفات أخرى", exportCsv: "Export Opportunities CSV",
    highlights: "أهم النتائج",
    capped: "ملف Search Console محدود بـ 1,000 صف لكل جدول، فالأرقام تخص أعلى الكلمات والصفحات فقط.",
    periodNote: "مدة بيانات Search Console ومدة GA4 مختلفتان؛ قارن النسب وليس الأرقام المطلقة.",
    k: { clicks: "Clicks", impressions: "Impressions", ctr: "CTR", position: "Avg Position", sessions: "Sessions", keyEvents: "Key Events", rate: "Conversion Rate", revenue: "Revenue" },
    vsPrev: "مقارنة بآخر 28 يوم قبلها",
    sec: {
      striking: ["Striking Distance Keywords", "كلمات ترتيبها بين 4 و 20 وعليها Impressions كثيرة. رفعها للمراكز الأولى أسرع مكسب ممكن."],
      lowCtr: ["Low CTR Keywords", "كلمات في الصفحة الأولى لكن CTR أقل من نصف المتوقع لترتيبها. أعد كتابة Title و Meta Description."],
      pageLowCtr: ["Low CTR Pages", "صفحات في الصفحة الأولى لكن CTR ضعيف جدًا مقارنة بترتيبها."],
      page2: ["Page 2 Pages", "صفحات ترتيبها بين 11 و 30 وعليها طلب كبير. تحتاج تحسين المحتوى و Internal Links لتدخل الصفحة الأولى."],
      zeroClick: ["Zero-click Pages", "صفحات تظهر في Google مئات المرات ولا يضغط عليها أحد."],
      questions: ["Content Ideas (Questions)", "أسئلة يبحث عنها الناس ويظهر لها موقعك. اكتب مقالات أو أقسام FAQ تجيب عنها مباشرة."],
      deep: ["Untapped Keywords", "كلمات عليها طلب لكن ترتيبك بعد 20. فرص لمحتوى أو صفحات جديدة."],
      topics: ["Topic Clusters", "المواضيع الأكثر طلبًا في بياناتك، مجمّعة حسب الكلمة المشتركة."],
      brand: ["Brand vs Non-brand", "نسبة الزيارات القادمة من البحث باسم البراند مقابل البحث العام."],
      devices: ["Devices & Countries", "الأداء حسب الجهاز والدولة."],
      appearance: ["Search Appearance", "كيف يظهر موقعك في نتائج البحث (Rich Results)."],
      movers: ["Winners & Losers", "الكلمات والصفحات التي زادت أو قلّت نقراتها مقارنة بالفترة السابقة."],
      noConv: ["Landing Pages Without Conversions", "صفحات عليها زيارات كثيرة ولا تحقق أي Key Event. أولوية CRO."],
      weakEng: ["Weak Engagement", "صفحات يغادرها الزائر في أقل من 10 ثوانٍ."],
      winners: ["Top Converting Pages", "صفحات تحوّل أعلى من متوسط الموقع. ضاعف الزيارات لها بالإعلانات و SEO."],
      types: ["Performance by Page Type", "مقارنة Home و Product و Category و Article في الزيارات والتحويل."],
      channels: ["Channels", "أداء كل قناة: الزيارات ونسبة التحويل والإيراد."],
      sources: ["Sources", "أهم مصادر الزيارات."],
      gaDevices: ["Devices (GA4)", "التحويل على Mobile مقارنة بـ Desktop."],
      items: ["Products Funnel", "منتجات تُشاهَد كثيرًا ولا تُباع، ومنتجات تُضاف للسلة ثم تُترك."],
      pushSeo: ["Push SEO: Converting Pages Ranking Low", "صفحات تحوّل جيدًا لكن ترتيبها بعد 6. تحسين ترتيبها يتحول إلى مبيعات مباشرة."],
      fixCro: ["Fix CRO: SEO Traffic That Doesn't Convert", "صفحات تجلب نقرات من Google ولا تحقق أي تحويل. المشكلة في الصفحة نفسها، وليست في الترتيب."],
      fixSnippet: ["Fix Snippet: Converting Pages With Low CTR", "صفحات تبيع لكن CTR ضعيف رغم ترتيبها الجيد. حسّن Title و Meta Description."],
    },
    groups: { gsc: "Search Console", ga: "Google Analytics 4", combined: "Search Console × Analytics" },
    col: { query: "Query", page: "Page", gain: "Potential Clicks", expected: "Expected CTR", topic: "Topic", queries: "Queries", engTime: "Avg Engagement", channel: "Channel", share: "Share", source: "Source", device: "Device", country: "Country", type: "Type", item: "Product", viewed: "Viewed", carted: "Added to Cart", purchased: "Purchased", abandon: "Cart Abandonment", dClicks: "Δ Clicks", appearance: "Appearance", lang: "Language" },
    search: "بحث…", empty: "لا توجد نتائج", none: "لا توجد بيانات في هذا القسم.",
    hl: {
      trend: (c, i) => `النقرات ${c} والظهور ${i} في آخر 28 يومًا مقارنة بالفترة السابقة.`,
      striking: (n, g) => `${nf(n)} كلمة في Striking Distance، ورفعها للمركز 3 قد يضيف حوالي ${nf(g)} نقرة في نفس المدة.`,
      lowCtr: (n, g) => `${nf(n)} كلمة في الصفحة الأولى بـ CTR ضعيف؛ تحسين Title والوصف قد يضيف ${nf(g)} نقرة.`,
      brand: (s) => `${pct(s, 0)} من النقرات من البحث باسم البراند، والباقي بحث عام.`,
      device: (g) => `ترتيبك على Desktop أسوأ من Mobile بحوالي ${g.toFixed(1)} مركز.`,
      deviceRev: (g) => `ترتيبك على Mobile أسوأ من Desktop بحوالي ${g.toFixed(1)} مركز.`,
      questions: (n) => `${nf(n)} سؤال يبحث عنه الناس ويظهر له موقعك؛ أفكار محتوى جاهزة.`,
      zero: (n) => `${nf(n)} صفحة تظهر مئات المرات بدون أي نقرة.`,
      type: (t, s, r) => `صفحات ${t} عليها ${nf(s)} زيارة ونسبة تحويلها ${pct(r, 2)} فقط.`,
      articleNoConv: (s) => `المقالات جلبت ${nf(s)} زيارة بدون أي تحويل؛ أضف روابط منتجات و CTA داخل المقالات.`,
      noConv: (n) => `${nf(n)} Landing Page عليها زيارات بدون أي Key Event.`,
      fixCro: (n, c) => `${nf(n)} صفحة تجلب ${nf(c)} نقرة من Google بدون أي تحويل.`,
      pushSeo: (n) => `${nf(n)} صفحة تحوّل جيدًا وترتيبها ضعيف؛ أعلى أولوية SEO.`,
    },
    tn: { home: "Home", product: "Product", category: "Category", article: "Article", page: "Page" },
  },
};
L.en = { ...L.ar, ...{
  sub: "Upload Search Console and Google Analytics 4 exports to get the best opportunities and problems in your data.",
  gscHint: "ZIP from the Performance report (or CSV files)", gaHint: "CSV files: Landing page, Traffic acquisition, Tech overview, E-commerce purchases",
  choose: "Choose files", drop: "or drop them here", brandHint: "Words from the brand name to split brand from non-brand, comma separated",
  analyze: "Analyze data", privacy: "Files are analyzed on your device only and never uploaded.", howTo: "How to export",
  needFiles: "Upload a Search Console file or GA4 files first.", reading: "Reading files…", failed: "Couldn't read the files:",
  files: (n) => `${n} files`, newAnalysis: "Analyze other files", highlights: "Highlights",
  capped: "Search Console exports are capped at 1,000 rows per table, so figures cover the top queries and pages only.",
  periodNote: "Search Console and GA4 cover different periods; compare rates, not absolute numbers.",
  vsPrev: "vs the previous 28 days", search: "Search…", empty: "No results", none: "No data in this section.",
  req: "Required exports", reqSub: "Each file unlocks part of the analysis. Start with any of them; ideally all cover the same period.",
  got: "Uploaded", missing: "Not uploaded yet",
  items: [
    ["gsc", "Search Console: Performance", "Search Console → Performance → Search results → pick the period (ideally last 3 months) → Export → Download CSV. You get one ZIP; upload it as is."],
    ["landing", "GA4: Landing page", "Reports → Engagement → Landing page → Share this report → Download File → Download CSV."],
    ["channels", "GA4: Traffic acquisition", "Reports → Acquisition → Traffic acquisition → Share this report → Download File → Download CSV."],
    ["devices", "GA4: Tech overview", "Reports → Tech → Overview → Share this report → Download File → Download CSV."],
    ["items", "GA4: E-commerce purchases", "Reports → Monetization → E-commerce purchases → Share this report → Download File → Download CSV. (stores only)"],
  ],
} };

let state = { gscFiles: [], gaFiles: [], result: null, data: null };
let restored = false;

export async function renderInsights(app, lang, navHTML) {
  // bring back the last analysis (files and results) after a reload
  if (!restored) { restored = true; if (!state.result) { const s = await loadState("insights"); if (s?.result) state = { ...state, ...s }; } }
  const T = L[lang] || L.ar;
  app.innerHTML = `${navHTML}<main class="wrap ins">
    <header class="ins-head reveal in"><h1>${T.title}</h1><p>${T.sub}</p></header>
    <section class="ins-upload ${state.result ? "compact" : ""}">
      ${dropBox("gsc", T.gscBox, T.gscHint, ".zip,.csv", T)}
      ${dropBox("ga", T.gaBox, T.gaHint, ".csv", T)}
      <div class="ins-brand"><label for="brand">${T.brand}</label><input id="brand" type="text" placeholder="brand, اسم البراند" value="${esc((state.brand || []).join(", "))}"><small>${T.brandHint}</small></div>
      <div class="ins-go"><button class="btn" data-ins="go">${T.analyze}</button><span class="muted">🔒 ${T.privacy}</span></div>
      <div class="form-error" role="alert" hidden></div>
      <div class="req"><h3>${T.req}</h3><p class="muted">${T.reqSub}</p>
        <ol class="req-list">${T.items.map(([k, name, how]) => `<li data-req="${k}"><span class="req-st"></span><div><b>${name}</b><small class="req-state">${T.missing}</small><details><summary>${T.howTo}</summary><p>${how}</p></details></div></li>`).join("")}</ol>
      </div>
    </section>
    <div class="ins-result"></div>
  </main>`;
  const listFiles = (k) => { const el = app.querySelector(`[data-files="${k}"]`); el.innerHTML = state[k + "Files"].map((f) => `<li>${esc(f.name)}</li>`).join(""); };
  for (const k of ["gsc", "ga"]) {
    const box = app.querySelector(`[data-drop="${k}"]`), input = box.querySelector("input");
    const add = (list) => { const m = new Map(state[k + "Files"].map((f) => [f.name, f])); for (const f of list) m.set(f.name, f); state[k + "Files"] = [...m.values()]; listFiles(k); refresh(app, T); };
    input.addEventListener("change", () => { add([...input.files]); input.value = ""; });
    box.addEventListener("dragover", (e) => { e.preventDefault(); box.classList.add("over"); });
    box.addEventListener("dragleave", () => box.classList.remove("over"));
    box.addEventListener("drop", (e) => { e.preventDefault(); box.classList.remove("over"); add([...e.dataTransfer.files]); });
    listFiles(k);
  }
  refresh(app, T);
  app.querySelector('[data-ins="go"]').addEventListener("click", () => run(app, T, lang));
  if (state.result) drawResult(app, T, lang);
}

function dropBox(k, title, hint, accept, T) {
  return `<label class="drop" data-drop="${k}">
    <input type="file" accept="${accept}" multiple hidden>
    <span class="drop-ic">${k === "gsc" ? "G" : "A"}</span>
    <b>${title}</b><small>${hint}</small>
    <span class="btn ghost small">${T.choose}</span><small class="muted">${T.drop}</small>
    <ul class="drop-files" data-files="${k}"></ul>
  </label>`;
}

// read whatever was chosen so far: tick the checklist and suggest brand words
async function refresh(app, T) {
  const files = [...state.gscFiles, ...state.gaFiles];
  let d = { gsc: {}, ga: {} };
  if (files.length) { try { d = await readFiles(files); } catch {} }
  const have = { gsc: !!(d.gsc.queries || d.gsc.pages), landing: !!d.ga.landing, channels: !!d.ga.channels, devices: !!d.ga.devices, items: !!d.ga.items };
  app.querySelectorAll("[data-req]").forEach((li) => {
    const ok = have[li.dataset.req];
    li.classList.toggle("ok", ok);
    li.querySelector(".req-state").textContent = ok ? T.got : T.missing;
  });
  const input = app.querySelector("#brand");
  if (have.gsc && input && !input.value.trim()) { const b = guessBrand(d.gsc, d.site); if (b.length) input.value = b.join(", "); }
}

async function run(app, T, lang) {
  const err = app.querySelector(".form-error");
  err.hidden = true;
  const files = [...state.gscFiles, ...state.gaFiles];
  if (!files.length) { err.textContent = T.needFiles; err.hidden = false; return; }
  const btn = app.querySelector('[data-ins="go"]');
  btn.disabled = true; btn.textContent = T.reading;
  try {
    state.data = await readFiles(files);
    state.brand = app.querySelector("#brand").value.split(/[,،]/).map((s) => s.trim()).filter(Boolean);
    state.result = analyzeAll(state.data, { brand: state.brand });
    saveState("insights", { gscFiles: state.gscFiles, gaFiles: state.gaFiles, brand: state.brand, data: state.data, result: state.result });
    drawResult(app, T, lang);
    app.querySelector(".ins-result").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) {
    err.textContent = `${T.failed} ${e.message}`; err.hidden = false;
  } finally { btn.disabled = false; btn.textContent = T.analyze; }
}

// ---------------- results ----------------
function drawResult(app, T, lang) {
  const r = state.result, g = r.gsc, ga = r.ga, c = r.combined;
  const box = app.querySelector(".ins-result");
  const kpi = (label, value, delta) => `<div class="kpi"><span>${label}</span><b class="num">${value}</b>${delta != null ? `<em class="${delta >= 0 ? "up" : "down"}">${delta >= 0 ? "▲" : "▼"} ${pct(Math.abs(delta), 0)}</em>` : ""}</div>`;
  const parts = [];
  parts.push(`<div class="ins-site"><h2><bdi>${esc(r.site || r.gaProperty || "")}</bdi></h2><button class="btn ghost small" data-ins="csv">${T.exportCsv}</button></div>`);
  parts.push(`<div class="kpis">
    ${g ? kpi(T.k.clicks, nf(g.totals.clicks), g.trend?.clicks) + kpi(T.k.impressions, nf(g.totals.impressions), g.trend?.impressions) + kpi(T.k.ctr, pct(g.totals.ctr, 2)) + kpi(T.k.position, nf(g.totals.position, 1)) : ""}
    ${ga?.landing ? kpi(T.k.sessions, nf(ga.landing.totals.sessions)) + kpi(T.k.keyEvents, nf(ga.landing.totals.keyEvents)) + kpi(T.k.rate, pct(ga.landing.totals.rate, 2)) + kpi(T.k.revenue, nf(ga.landing.totals.revenue)) : ""}
  </div>`);
  if (g?.trend) parts.push(`<p class="muted small-note">${T.vsPrev}</p>`);
  if (g?.chart?.length > 6) parts.push(chartSVG(g.chart));
  const hl = highlights(r, T);
  if (hl.length) parts.push(`<section class="ins-hl"><h3>${T.highlights}</h3><ul>${hl.map((h) => `<li class="hl-${h.k}"><span></span><p>${h.t}</p></li>`).join("")}</ul></section>`);
  if (g?.capped) parts.push(`<p class="note-box">ℹ️ ${T.capped}</p>`);
  if (g && ga?.landing) parts.push(`<p class="note-box">ℹ️ ${T.periodNote}</p>`);

  const tabs = [];
  const sec = (id, group, html) => { tabs.push({ id, group }); return `<section class="ins-sec" id="ins-${id}"><div class="ins-sec-h"><h3>${T.sec[id][0]}</h3><p>${T.sec[id][1]}</p></div>${html}</section>`; };
  const C = T.col;
  const q = (x) => `<bdi>${esc(x.key)}</bdi>`;
  const pg = (u) => `<a class="url" href="${esc(u)}" target="_blank" rel="noopener"><bdi>${esc(short(u))}</bdi></a>`;
  const base = [[C.clicks || T.k.clicks, (x) => nf(x.clicks)], [T.k.impressions, (x) => nf(x.impressions)], [T.k.ctr, (x) => pct(x.ctr)], [T.k.position, (x) => nf(x.position, 1)]];
  const body = [];
  if (g) {
    body.push(`<h2 class="ins-group">${T.groups.gsc}</h2>`);
    body.push(sec("striking", "gsc", table(T, [[C.query, q], ...base, [C.gain, (x) => `<b class="gain">+${nf(x.gain)}</b>`]], g.striking, (x) => x.key)));
    body.push(sec("lowCtr", "gsc", table(T, [[C.query, q], ...base, [C.expected, (x) => pct(x.expected)], [C.gain, (x) => `<b class="gain">+${nf(x.gain)}</b>`]], g.lowCtr, (x) => x.key)));
    body.push(sec("pageLowCtr", "gsc", table(T, [[C.page, (x) => pg(x.key)], ...base, [C.expected, (x) => pct(x.expected)], [C.gain, (x) => `<b class="gain">+${nf(x.gain)}</b>`]], g.pageLowCtr, (x) => short(x.key))));
    body.push(sec("page2", "gsc", table(T, [[C.page, (x) => pg(x.key)], ...base, [C.gain, (x) => `<b class="gain">+${nf(x.gain)}</b>`]], g.page2, (x) => short(x.key))));
    body.push(sec("zeroClick", "gsc", table(T, [[C.page, (x) => pg(x.key)], ...base], g.zeroClick, (x) => short(x.key))));
    body.push(sec("questions", "gsc", table(T, [[C.query, q], ...base], g.questions, (x) => x.key)));
    body.push(sec("deep", "gsc", table(T, [[C.query, q], ...base], g.lowPosHighImp, (x) => x.key)));
    body.push(sec("topics", "gsc", table(T, [[C.topic, (x) => `<b><bdi>${esc(x.topic)}</bdi></b>`], [C.queries, (x) => nf(x.queries)], [T.k.clicks, (x) => nf(x.clicks)], [T.k.impressions, (x) => nf(x.impressions)], [T.k.ctr, (x) => pct(x.ctr)], [T.k.position, (x) => nf(x.position, 1)]], g.topics, (x) => x.topic)));
    if (g.brand) body.push(sec("brand", "gsc", brandBar(g.brand, T)));
    body.push(sec("devices", "gsc", `<div class="two">${table(T, [[C.device, (x) => esc(x.key)], ...base], g.devices, null, 10)}${table(T, [[C.country, (x) => esc(x.key)], ...base], g.countries, null, 10)}</div>`));
    if (g.appearance.length) body.push(sec("appearance", "gsc", table(T, [[C.appearance, (x) => esc(x.key)], ...base], g.appearance, null, 10)));
    if (g.movers) body.push(sec("movers", "gsc", `<div class="two">${table(T, [[C.query, q], [C.dClicks, (x) => `<b class="gain">+${nf(x.dClicks)}</b>`], [T.k.position, (x) => nf(x.position, 1)]], g.movers.queriesUp, (x) => x.key)}${table(T, [[C.query, q], [C.dClicks, (x) => `<b class="loss">${nf(x.dClicks)}</b>`], [T.k.position, (x) => nf(x.position, 1)]], g.movers.queriesDown, (x) => x.key)}</div>`));
  }
  if (c) {
    body.push(`<h2 class="ins-group">${T.groups.combined}</h2>`);
    const cc = [[C.page, (x) => pg(x.url)], [T.k.clicks, (x) => nf(x.clicks)], [T.k.position, (x) => nf(x.position, 1)], [T.k.ctr, (x) => pct(x.ctr)], [T.k.sessions, (x) => nf(x.sessions)], [T.k.keyEvents, (x) => nf(x.keyEvents)], [T.k.rate, (x) => pct(x.keyRate, 2)], [T.k.revenue, (x) => nf(x.revenue)]];
    body.push(sec("pushSeo", "combined", table(T, cc, c.pushSeo, (x) => x.path)));
    body.push(sec("fixCro", "combined", table(T, cc, c.fixCro.filter((x) => !UTILITY.test(x.path)), (x) => x.path)));
    body.push(sec("fixSnippet", "combined", table(T, cc, c.fixSnippet, (x) => x.path)));
  }
  if (ga) {
    body.push(`<h2 class="ins-group">${T.groups.ga}</h2>`);
    const lp = (x) => `<bdi class="url">${esc(short(x.key))}</bdi>`;
    const gl = [[C.page, lp], [T.k.sessions, (x) => nf(x.sessions)], [C.engTime, (x) => x.engTime != null ? `${nf(x.engTime)}s` : "—"], [T.k.keyEvents, (x) => nf(x.keyEvents)], [T.k.rate, (x) => pct(x.keyRate, 2)], [T.k.revenue, (x) => nf(x.revenue)]];
    if (ga.landing) {
      body.push(sec("types", "ga", table(T, [[C.type, (x) => T.tn[x.type] || x.type], [T.k.sessions, (x) => nf(x.sessions)], [T.k.keyEvents, (x) => nf(x.keyEvents)], [T.k.rate, (x) => pct(x.sessions ? x.keyEvents / x.sessions : 0, 2)], [T.k.revenue, (x) => nf(x.revenue)]], ga.landing.byType, null, 10) + (ga.landing.byLang.length > 1 ? table(T, [[C.lang, (x) => esc(x.lang)], [T.k.sessions, (x) => nf(x.sessions)], [T.k.keyEvents, (x) => nf(x.keyEvents)], [T.k.rate, (x) => pct(x.sessions ? x.keyEvents / x.sessions : 0, 2)]], ga.landing.byLang, null, 10) : "")));
      body.push(sec("noConv", "ga", table(T, gl, ga.landing.noConversion.filter((x) => !UTILITY.test(x.path)), (x) => x.key)));
      body.push(sec("weakEng", "ga", table(T, gl, ga.landing.weakEngagement.filter((x) => !UTILITY.test(x.path)), (x) => x.key)));
      body.push(sec("winners", "ga", table(T, gl, ga.landing.winners.filter((x) => !UTILITY.test(x.path)), (x) => x.key)));
    }
    if (ga.channels) body.push(sec("channels", "ga", table(T, [[C.channel, (x) => esc(x.key)], [C.share, (x) => pct(x.share, 0)], [T.k.sessions, (x) => nf(x.sessions ?? x.newUsers ?? x.users)], [T.k.keyEvents, (x) => x.keyEvents != null ? nf(x.keyEvents) : "—"], [T.k.rate, (x) => x.rate != null ? pct(x.rate, 2) : "—"], [T.k.revenue, (x) => x.revenue != null ? nf(x.revenue) : "—"]], ga.channels, null, 15)));
    if (ga.sources) body.push(sec("sources", "ga", table(T, [[C.source, (x) => `<bdi>${esc(x.key)}</bdi>`], [T.k.sessions, (x) => nf(x.sessions)], [T.k.keyEvents, (x) => x.keyEvents != null ? nf(x.keyEvents) : "—"]], ga.sources, null, 15)));
    if (ga.devices) {
      const tot = ga.devices.reduce((a, x) => a + (x.sessions ?? x.users ?? 0), 0);
      const cols = [[C.device, (x) => esc(x.key)], [C.share, (x) => pct((x.sessions ?? x.users ?? 0) / (tot || 1), 0)], [T.k.sessions + " / Users", (x) => nf(x.sessions ?? x.users)]];
      if (ga.devices.some((x) => x.keyEvents != null)) cols.push([T.k.keyEvents, (x) => nf(x.keyEvents)], [T.k.rate, (x) => pct(x.rate, 2)]);
      body.push(sec("gaDevices", "ga", table(T, cols, ga.devices, null, 10)));
    }
    if (ga.items) body.push(sec("items", "ga", `<div class="two">${table(T, [[C.item, (x) => `<bdi>${esc(x.key)}</bdi>`], [C.viewed, (x) => nf(x.itemsViewed)], [C.carted, (x) => nf(x.itemsCarted)], [C.purchased, (x) => nf(x.itemsPurchased)]], ga.items.noSales, (x) => x.key)}${table(T, [[C.item, (x) => `<bdi>${esc(x.key)}</bdi>`], [C.carted, (x) => nf(x.itemsCarted)], [C.purchased, (x) => nf(x.itemsPurchased)], [C.abandon, (x) => pct(x.cartAbandon, 0)]], ga.items.abandon, (x) => x.key)}</div>`));
  }
  const tabBar = `<nav class="sec-tabs ins-tabs"><div class="wrap">${tabs.map((t) => `<a href="#ins-${t.id}" data-ins-jump="${t.id}">${T.sec[t.id][0]}</a>`).join("")}</div></nav>`;
  box.innerHTML = parts.join("") + tabBar + body.join("");
  wireTables(box, T);
  box.querySelectorAll("[data-ins-jump]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); box.querySelector("#ins-" + a.dataset.insJump).scrollIntoView({ behavior: "smooth" }); }));
  box.querySelector('[data-ins="csv"]').addEventListener("click", () => exportOpps(r, T));
  app.querySelector(".ins-upload").classList.add("compact");
}

function highlights(r, T) {
  const g = r.gsc, ga = r.ga, c = r.combined, h = T.hl, out = [];
  const sgn = (v) => `<b class="${v >= 0 ? "up" : "down"}"><bdi dir="ltr">${v >= 0 ? "+" : "−"}${pct(Math.abs(v), 0)}</bdi></b>`;
  if (g?.trend) out.push({ k: g.trend.clicks >= 0 ? "good" : "bad", t: h.trend(sgn(g.trend.clicks), sgn(g.trend.impressions)) });
  if (g?.striking.length) out.push({ k: "opp", t: h.striking(g.striking.length, g.striking.reduce((s, x) => s + x.gain, 0)) });
  if (g?.lowCtr.length) out.push({ k: "opp", t: h.lowCtr(g.lowCtr.length, g.lowCtr.reduce((s, x) => s + x.gain, 0)) });
  if (c?.pushSeo.length) out.push({ k: "opp", t: h.pushSeo(c.pushSeo.length) });
  if (c?.fixCro.length) out.push({ k: "bad", t: h.fixCro(c.fixCro.length, c.fixCro.reduce((s, x) => s + x.clicks, 0)) });
  const art = ga?.landing?.byType.find((t) => t.type === "article");
  if (art && art.sessions >= 50 && !art.keyEvents) out.push({ k: "bad", t: h.articleNoConv(art.sessions) });
  const prod = ga?.landing?.byType.find((t) => t.type === "product");
  if (prod && prod.sessions >= 100 && prod.keyEvents / prod.sessions < ga.landing.totals.rate * 0.5) out.push({ k: "bad", t: h.type(T.tn.product, prod.sessions, prod.keyEvents / prod.sessions) });
  if (g?.deviceGap && Math.abs(g.deviceGap.posGap) >= 2) out.push({ k: "info", t: g.deviceGap.posGap > 0 ? h.device(g.deviceGap.posGap) : h.deviceRev(-g.deviceGap.posGap) });
  if (g?.brand) out.push({ k: "info", t: h.brand(g.brand.share) });
  if (g?.questions.length) out.push({ k: "opp", t: h.questions(g.questions.length) });
  if (g?.zeroClick.length) out.push({ k: "bad", t: h.zero(g.zeroClick.length) });
  return out;
}

function brandBar(b, T) {
  const s = Math.round(b.share * 100);
  return `<div class="brand-bar"><div class="bb"><i style="width:${s}%"></i></div><div class="bb-l"><span><b>Brand</b> ${s}%</span><span><b>Non-brand</b> ${100 - s}%</span></div><p class="muted">${b.terms.map(esc).join("، ")}</p></div>`;
}

function chartSVG(rows) {
  const W = 1000, H = 220, pad = 28;
  const maxC = Math.max(...rows.map((r) => r.clicks)) || 1, maxI = Math.max(...rows.map((r) => r.impressions)) || 1;
  const x = (i) => pad + (i / (rows.length - 1)) * (W - pad * 2);
  const line = (k, max) => rows.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${(H - pad - (r[k] / max) * (H - pad * 2)).toFixed(1)}`).join(" ");
  const area = (k, max) => `${line(k, max)} L${x(rows.length - 1)},${H - pad} L${x(0)},${H - pad} Z`;
  return `<figure class="ins-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Clicks and impressions per day">
    <path d="${area("impressions", maxI)}" fill="rgba(199,176,255,.35)"/><path d="${line("impressions", maxI)}" fill="none" stroke="#C7B0FF" stroke-width="2"/>
    <path d="${line("clicks", maxC)}" fill="none" stroke="#6A2BD9" stroke-width="2.5"/>
  </svg><figcaption><span class="lg c"></span>Clicks <span class="lg i"></span>Impressions <span class="muted">${esc(rows[0].key)} → ${esc(rows[rows.length - 1].key)}</span></figcaption></figure>`;
}

// table with search + 15 rows per page
let tid = 0;
function table(T, cols, rows, qf, per = 15) {
  if (!rows?.length) return `<p class="muted none">${T.none}</p>`;
  const id = `pt${++tid}`;
  return `<div class="ptable" data-ptable="${id}" data-per="${per}">
    ${rows.length > per && qf ? `<input type="search" class="kw-search pt-search" placeholder="${T.search}">` : ""}
    <div class="table-wrap"><table class="itable dtable"><thead><tr>${cols.map(([h]) => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((x) => `<tr data-q="${esc(qf ? String(qf(x)).toLowerCase() : "")}">${cols.map(([, f], i) => `<td${i ? ' class="num"' : ""}>${f(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    ${rows.length > per ? `<div class="pager"><button class="btn-row" data-pg="-1">‹</button><span class="pinfo num"></span><button class="btn-row" data-pg="1">›</button></div>` : ""}
  </div>`;
}

function wireTables(root, T) {
  root.querySelectorAll("[data-ptable]").forEach((box) => {
    const rows = [...box.querySelectorAll("tbody tr")];
    const per = +box.dataset.per;
    let page = 0, q = "";
    const info = box.querySelector(".pinfo"), prev = box.querySelector('[data-pg="-1"]'), next = box.querySelector('[data-pg="1"]');
    const draw = () => {
      const m = rows.filter((r) => !q || r.dataset.q.includes(q));
      const pages = Math.max(1, Math.ceil(m.length / per));
      page = Math.min(page, pages - 1);
      const show = new Set(m.slice(page * per, page * per + per));
      rows.forEach((r) => (r.hidden = !show.has(r)));
      if (info) info.textContent = m.length ? `${page * per + 1}–${Math.min(m.length, page * per + per)} / ${m.length}` : T.empty;
      if (prev) { prev.disabled = page === 0; next.disabled = page >= pages - 1; }
    };
    box.querySelector(".pt-search")?.addEventListener("input", (e) => { q = e.target.value.trim().toLowerCase(); page = 0; draw(); });
    prev?.addEventListener("click", () => { page--; draw(); });
    next?.addEventListener("click", () => { page++; draw(); });
    draw();
  });
}

function exportOpps(r, T) {
  const rows = [["List", "Query / Page", "Clicks", "Impressions", "CTR", "Position", "Potential Clicks", "Sessions", "Key Events", "Revenue"]];
  const add = (name, arr, key = (x) => x.key) => (arr || []).forEach((x) => rows.push([name, key(x), x.clicks ?? "", x.impressions ?? "", x.ctr != null ? (x.ctr * 100).toFixed(2) + "%" : "", x.position != null ? x.position.toFixed(1) : "", x.gain ?? "", x.sessions ?? "", x.keyEvents ?? "", x.revenue ?? ""]));
  const g = r.gsc, c = r.combined, ga = r.ga;
  if (g) { add(T.sec.striking[0], g.striking); add(T.sec.lowCtr[0], g.lowCtr); add(T.sec.pageLowCtr[0], g.pageLowCtr, (x) => short(x.key)); add(T.sec.page2[0], g.page2, (x) => short(x.key)); add(T.sec.zeroClick[0], g.zeroClick, (x) => short(x.key)); add(T.sec.questions[0], g.questions); add(T.sec.deep[0], g.lowPosHighImp); }
  if (c) { add(T.sec.pushSeo[0], c.pushSeo, (x) => x.path); add(T.sec.fixCro[0], c.fixCro, (x) => x.path); add(T.sec.fixSnippet[0], c.fixSnippet, (x) => x.path); }
  if (ga?.landing) { add(T.sec.noConv[0], ga.landing.noConversion, (x) => short(x.key)); add(T.sec.winners[0], ga.landing.winners, (x) => short(x.key)); }
  const qv = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const blob = new Blob(["﻿" + rows.map((r) => r.map(qv).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `insights-${r.site || "site"}.csv`; document.body.appendChild(a); a.click(); a.remove();
}
