// Extra report blocks: platform tips, AI Search panel, link suggestions, SERP preview,
// progress vs a previous audit, white-label PDF, share link and AI title/description suggestions.
import { ISSUES } from "./i18n.js";

const X = {
  ar: {
    platform: "المنصة", tip: "على",
    bots: "AI Bots في robots.txt", bot: "Bot", use: "الاستخدام", state: "الحالة",
    botUse: { search: "بحث وإجابات", train: "تدريب النماذج" },
    st: { allowed: "مسموح", blocked: "ممنوع", partial: "مسموح جزئيًا" }, own: "قاعدة خاصة",
    llms: "llms.txt", found: "موجود", missing: "غير موجود", noRobots: "لا يوجد robots.txt، فكل البوتات مسموح لها.",
    sugT: "Internal Link Suggestions", sugD: "صفحات تذكر الكلمة المستهدفة لصفحة أخرى بدون أن تربط لها. أضف الرابط على النص نفسه.",
    from: "من الصفحة", to: "اربط إلى", anchor: "Anchor Text", inb: "روابط داخلة حاليًا", more: (n) => `عرض ${n} أخرى`, none: "لا توجد اقتراحات: الصفحات مرتبطة ببعضها جيدًا.",
    serpT: "Google Preview", serpD: "شكل الصفحات في نتائج Google. الأحمر هو الجزء الذي سيُقطع.", desktop: "Desktop", mobile: "Mobile", onlyIssues: "المشاكل فقط", all: "الكل", search: "ابحث برابط أو عنوان…",
    noTitle: "(بدون Title)", noDesc: "(بدون Meta Description، سيختار Google نصًا من الصفحة)",
    progT: "Progress", progD: (d) => `مقارنة بتحليل ${d}`, fixed: "مشاكل اتحلت", added: "مشاكل جديدة", better: "تحسنت", worse: "زادت", unchanged: "بدون تغيير",
    compareFile: "قارن بملف JSON قديم", noPrev: "لا يوجد تحليل سابق لهذا الموقع على هذا الجهاز. لو عندك ملف JSON من تحليل قديم ارفعه للمقارنة.", badFile: "الملف ليس تقرير Mazen Tool لنفس الموقع.",
    wl: "White Label PDF", wlT: "تقرير باسم العميل", client: "اسم العميل", clientLogo: "لوجو العميل", agency: "اسم الوكالة", preparedBy: "إعداد", make: "إنشاء PDF", cancel: "إلغاء",
    execT: "Executive Summary", execScore: "السكور الكلي", execTop: "أهم 5 أولويات", execCounts: "عدد المشاكل", reportFor: "تقرير SEO لموقع", date: "التاريخ",
    share: "رابط مشاركة", sharing: "جاري إنشاء الرابط…", copied: "تم نسخ الرابط", shareFail: "تعذر إنشاء الرابط", shareSetup: "رابط المشاركة يحتاج إعداد KV في Cloudflare (خطوات الإعداد في رسالة التحديث).",
    aiT: "AI Prompt: Title و Meta Description", aiD: "ملف فيه كل الصفحات اللي عندها مشاكل في Title أو Meta Description، ومعاه برومت جاهز. استخدمهم مع أي AI.",
    aiS1: "اضغط \"تحميل الملف + نسخ البرومت\".", aiS2: "افتح ChatGPT أو Claude أو Gemini، وارفع الملف، والصق البرومت.", aiS3: "هيرجعلك ملف أو جدول بالعناوين والأوصاف الجديدة لكل الصفحات.",
    aiBoth: "تحميل الملف + نسخ البرومت", aiCsv: "تحميل ملف الصفحات CSV", aiCopy: "نسخ البرومت", aiCopied: "تم نسخ البرومت ✓", aiShow: "عرض البرومت",
  },
  en: {
    platform: "Platform", tip: "On",
    bots: "AI bots in robots.txt", bot: "Bot", use: "Used for", state: "Status",
    botUse: { search: "Search & answers", train: "Model training" },
    st: { allowed: "Allowed", blocked: "Blocked", partial: "Partly allowed" }, own: "own rule",
    llms: "llms.txt", found: "Found", missing: "Missing", noRobots: "No robots.txt, so every bot is allowed.",
    sugT: "Internal Link Suggestions", sugD: "Pages that mention another page's target keyword without linking to it. Add the link on that text.",
    from: "From page", to: "Link to", anchor: "Anchor text", inb: "Current inbound links", more: (n) => `Show ${n} more`, none: "No suggestions: pages are well linked.",
    serpT: "Google Preview", serpD: "How pages look in Google results. Red text is what gets cut off.", desktop: "Desktop", mobile: "Mobile", onlyIssues: "Issues only", all: "All", search: "Search by URL or title…",
    noTitle: "(No title)", noDesc: "(No meta description, Google will pick text from the page)",
    progT: "Progress", progD: (d) => `Compared with the audit from ${d}`, fixed: "Fixed issues", added: "New issues", better: "Improved", worse: "Got worse", unchanged: "Unchanged",
    compareFile: "Compare with an older JSON file", noPrev: "No earlier audit of this site on this device. Upload a JSON export of an older audit to compare.", badFile: "This file isn't a Mazen Tool report for the same site.",
    wl: "White Label PDF", wlT: "Client-branded report", client: "Client name", clientLogo: "Client logo", agency: "Agency name", preparedBy: "Prepared by", make: "Create PDF", cancel: "Cancel",
    execT: "Executive Summary", execScore: "Overall score", execTop: "Top 5 priorities", execCounts: "Issues found", reportFor: "SEO report for", date: "Date",
    share: "Share link", sharing: "Creating link…", copied: "Link copied", shareFail: "Couldn't create the link", shareSetup: "Share links need a KV namespace in Cloudflare (see the setup steps in the update message).",
    aiT: "AI Prompt: titles & descriptions", aiD: "A file with every page that has a title or meta description issue, plus a ready prompt. Use them with any AI.",
    aiS1: "Click \"Download file + copy prompt\".", aiS2: "Open ChatGPT, Claude or Gemini, attach the file and paste the prompt.", aiS3: "You get back a file or table with new titles and descriptions for every page.",
    aiBoth: "Download file + copy prompt", aiCsv: "Download pages CSV", aiCopy: "Copy prompt", aiCopied: "Prompt copied ✓", aiShow: "Show prompt",
  },
};

// ---------- platform-specific fixes ----------
const TIPS = {
  Salla: {
    ar: { meta: "من لوحة تحكم سلة: افتح المنتج أو الصفحة ← تحسينات SEO، واكتب عنوان ووصف الصفحة.", alt: "في سلة: عدّل صورة المنتج واكتب النص البديل، وسمِّ الصورة باسم المنتج قبل رفعها.", sitemap: "سلة تولّد sitemap.xml تلقائيًا؛ أضفه في Google Search Console.", robots: "ملف robots.txt في سلة تديره المنصة؛ لتعديله تواصل مع دعم سلة.", root: "سلة لا تتيح رفع ملفات في جذر الدومين؛ تواصل مع دعم سلة أو استخدم Cloudflare Worker.", theme: "يحتاج تعديل في قالب سلة (Twilight) أو التواصل مع مطور القالب.", speed: "في سلة: قلل التطبيقات والسكريبتات الخارجية المثبتة، واضغط صور البانرات قبل رفعها." },
    en: { meta: "In the Salla dashboard: open the product or page → SEO settings, and write the page title and description.", alt: "In Salla: edit the product image and add alt text; name the file after the product before uploading.", sitemap: "Salla generates sitemap.xml automatically; submit it in Google Search Console.", robots: "Salla manages robots.txt; contact Salla support to change it.", root: "Salla doesn't allow root files; contact support or use a Cloudflare Worker.", theme: "Needs a change in the Salla (Twilight) theme or the theme developer.", speed: "In Salla: remove unused apps and third-party scripts, and compress banner images before uploading." },
  },
  Zid: {
    ar: { meta: "من لوحة زد: المنتجات ← تعديل المنتج ← تحسين محركات البحث، واكتب العنوان والوصف.", alt: "في زد: أضف وصفًا لصورة المنتج وسمِّ الملف باسم المنتج.", sitemap: "زد يولّد sitemap.xml تلقائيًا؛ أضفه في Google Search Console.", robots: "ملف robots.txt في زد تديره المنصة؛ تواصل مع دعم زد.", root: "زد لا يتيح رفع ملفات في جذر الدومين؛ تواصل مع الدعم أو استخدم Cloudflare Worker.", theme: "يحتاج تعديل في قالب زد أو التواصل مع مطور القالب.", speed: "في زد: قلل التطبيقات والسكريبتات الإضافية، واضغط الصور قبل رفعها." },
    en: { meta: "In the Zid dashboard: Products → edit → SEO, and write the title and description.", alt: "In Zid: add a description to the product image and name the file after the product.", sitemap: "Zid generates sitemap.xml automatically; submit it in Google Search Console.", robots: "Zid manages robots.txt; contact Zid support.", root: "Zid doesn't allow root files; contact support or use a Cloudflare Worker.", theme: "Needs a change in the Zid theme or the theme developer.", speed: "In Zid: remove extra apps and scripts, and compress images before uploading." },
  },
  WordPress: {
    ar: { meta: "استخدم Rank Math أو Yoast SEO: من تعديل الصفحة اكتب SEO Title و Meta Description.", alt: "من مكتبة الوسائط: اكتب Alt Text لكل صورة.", sitemap: "فعّل Sitemap من إعدادات Rank Math أو Yoast.", robots: "عدّل robots.txt من Rank Math ← General Settings ← Edit robots.txt.", root: "ارفع الملف في جذر الموقع عبر File Manager أو FTP، أو استخدم إضافة llms.txt.", theme: "عدّل القالب أو أضف الكود عبر إضافة مثل WPCode.", speed: "استخدم إضافة كاش (LiteSpeed Cache أو WP Rocket) وحوّل الصور إلى WebP." },
    en: { meta: "Use Rank Math or Yoast SEO: set the SEO title and meta description when editing the page.", alt: "In the Media Library, add alt text to each image.", sitemap: "Enable the sitemap in Rank Math or Yoast settings.", robots: "Edit robots.txt in Rank Math → General Settings → Edit robots.txt.", root: "Upload the file to the site root via File Manager/FTP, or use an llms.txt plugin.", theme: "Edit the theme or add the code with a plugin like WPCode.", speed: "Use a cache plugin (LiteSpeed Cache or WP Rocket) and convert images to WebP." },
  },
  Shopify: {
    ar: { meta: "في Shopify: افتح المنتج ← Search engine listing ← Edit، واكتب العنوان والوصف.", alt: "في Shopify: اضغط على الصورة في المنتج ← Add alt text.", sitemap: "Shopify يولّد /sitemap.xml تلقائيًا؛ أضفه في Search Console.", robots: "عدّل robots.txt.liquid من Online Store ← Themes ← Edit code.", root: "استخدم تطبيق llms.txt من متجر Shopify أو صفحة بمسار مخصص.", theme: "عدّل القالب من Online Store ← Themes ← Edit code.", speed: "قلل التطبيقات المثبتة واضغط الصور." },
    en: { meta: "In Shopify: open the product → Search engine listing → Edit.", alt: "In Shopify: click the product image → Add alt text.", sitemap: "Shopify generates /sitemap.xml automatically; submit it in Search Console.", robots: "Edit robots.txt.liquid in Online Store → Themes → Edit code.", root: "Use an llms.txt app from the Shopify App Store.", theme: "Edit the theme in Online Store → Themes → Edit code.", speed: "Remove unused apps and compress images." },
  },
};
TIPS.WooCommerce = TIPS.WordPress;
const TIP_OF = (id) =>
  /^(title_|desc_|og_missing|kw_not_title|kw_not_desc|title_old_year)/.test(id) ? "meta"
  : /^img_alt/.test(id) ? "alt"
  : /^(sitemap_missing|not_in_sitemap)/.test(id) ? "sitemap"
  : /^(robots_|ai_search_blocked)/.test(id) ? "robots"
  : /^ai_llms_missing/.test(id) ? "root"
  : /^(schema_|h1_|lang_|hreflang_|canonical_|viewport|zoom_|eeat_author|eeat_date|ai_no_dates|ai_no_sameas)/.test(id) ? "theme"
  : /^(img_heavy|img_old_format|lh:|mobile_perf|mobile_lcp|slow_ttfb)/.test(id) ? "speed" : null;

export function platformTip(platform, id, lang) {
  const k = TIP_OF(id);
  return (k && TIPS[platform]?.[lang]?.[k]) || null;
}
export const platformLabel = (lang) => X[lang].platform;

// ---------- AI Search side panel ----------
const BOT_USE = { "OAI-SearchBot": "search", "ChatGPT-User": "search", GPTBot: "train", "Claude-SearchBot": "search", "Claude-User": "search", ClaudeBot: "train", PerplexityBot: "search", "Perplexity-User": "search", "Google-Extended": "train", "Applebot-Extended": "train", CCBot: "train", Bingbot: "search" };
export function aiPanel(s, { lang, esc }) {
  const L = X[lang], d = s.data || {};
  const bots = Object.entries(d.bots || {});
  const rows = bots.map(([b, v]) => {
    const base = v.replace("*", "");
    return `<tr><td><bdi>${esc(b)}</bdi></td><td class="muted small">${L.botUse[BOT_USE[b]] || ""}</td><td><span class="bot bot-${base}">${L.st[base]}</span>${v.endsWith("*") ? ` <small class="muted">· ${L.own}</small>` : ""}</td></tr>`;
  }).join("");
  return `<h3>${L.llms}</h3><dl class="kv"><dt>/llms.txt</dt><dd>${d.llms?.found ? L.found : L.missing}</dd></dl>
    <h3>${L.bots}</h3>${d.robotsFound ? `<table class="mini bots"><thead><tr><th>${L.bot}</th><th>${L.use}</th><th>${L.state}</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="muted">${L.noRobots}</p>`}`;
}

// ---------- internal link suggestions ----------
export function linkSuggestHTML(s, { lang, esc, short }) {
  const L = X[lang], list = s.data?.suggestions || [];
  const row = (x) => `<tr><td><a class="url" href="${esc(x.from)}" target="_blank" rel="noopener"><bdi>${esc(short(x.from))}</bdi></a></td><td><b dir="auto">${esc(x.anchor)}</b></td><td><a class="url" href="${esc(x.to)}" target="_blank" rel="noopener"><bdi>${esc(short(x.to))}</bdi></a></td><td class="num">${x.inbound}</td></tr>`;
  return `<div class="xblock"><h3>${L.sugT} <span class="pill num">${list.length}</span></h3><p class="muted">${L.sugD}</p>
    ${list.length ? `<div class="table-wrap"><table class="itable sug"><thead><tr><th>${L.from}</th><th>${L.anchor}</th><th>${L.to}</th><th>${L.inb}</th></tr></thead>
      <tbody data-sug>${list.slice(0, 20).map(row).join("")}</tbody></table></div>
      ${list.length > 20 ? `<button class="btn ghost small" data-sug-more>${L.more(Math.min(20, list.length - 20))}</button>` : ""}` : `<p>${L.none}</p>`}</div>`;
}
export function wireLinkSuggest(root, s, ctx) {
  const btn = root.querySelector("[data-sug-more]");
  if (!btn) return;
  const list = s.data.suggestions; let shown = 20;
  const tmp = document.createElement("tbody");
  btn.addEventListener("click", () => {
    tmp.innerHTML = linkSuggestHTML({ data: { suggestions: list.slice(shown, shown + 20) } }, ctx).match(/<tbody data-sug>([\s\S]*?)<\/tbody>/)[1];
    root.querySelector("[data-sug]").append(...tmp.children);
    shown += 20;
    if (shown >= list.length) btn.remove(); else btn.textContent = X[ctx.lang].more(Math.min(20, list.length - shown));
  });
}

// ---------- Google SERP preview ----------
// widths are approximated by characters: ~60 for desktop titles, ~155/120 for descriptions
const LIMIT = { desktop: { t: 60, d: 158 }, mobile: { t: 58, d: 120 } };
const cut = (s, n, esc) => { const a = [...String(s || "")]; return a.length <= n ? esc(s) : `${esc(a.slice(0, n).join(""))}<mark>${esc(a.slice(n).join(""))}</mark>`; };
export function serpHTML(r, { lang }) {
  const L = X[lang];
  return `<div class="xblock serp" data-serp><h3>${L.serpT}</h3><p class="muted">${L.serpD}</p>
    <div class="serp-bar"><div class="seg" role="group"><button class="on" data-dev="desktop">${L.desktop}</button><button data-dev="mobile">${L.mobile}</button></div>
      <div class="seg" role="group"><button class="on" data-only="1">${L.onlyIssues}</button><button data-only="0">${L.all}</button></div>
      <input type="search" class="kw-search" placeholder="${L.search}" data-serp-q></div>
    <div class="serp-list" data-serp-list></div><div class="kw-pager" data-serp-pager></div></div>`;
}
export function wireSerp(root, r, { lang, esc }) {
  const box = root.querySelector("[data-serp]"); if (!box) return;
  const L = X[lang];
  const pages = (r.pages || []).filter((p) => p.status === 200 && !p.noindex);
  let dev = "desktop", only = true, q = "", page = 0;
  const bad = (p) => { const lt = [...(p.title || "")].length, ld = [...(p.description || "")].length; return !p.title || !p.description || lt > 60 || lt < 30 || ld > 160 || ld < 70; };
  const host = (u) => { try { const x = new URL(u); return { h: x.hostname.replace(/^www\./, ""), p: decodeURIComponent(x.pathname).split("/").filter(Boolean).join(" › ") }; } catch { return { h: u, p: "" }; } };
  const draw = () => {
    const lim = LIMIT[dev];
    const list = pages.filter((p) => (!only || bad(p)) && (!q || (p.finalUrl || p.url).toLowerCase().includes(q) || (p.title || "").toLowerCase().includes(q)));
    const per = 8, max = Math.max(1, Math.ceil(list.length / per)); page = Math.min(page, max - 1);
    box.querySelector("[data-serp-list]").className = `serp-list ${dev}`;
    box.querySelector("[data-serp-list]").innerHTML = list.slice(page * per, page * per + per).map((p) => { const h = host(p.finalUrl || p.url); return `<div class="serp-item" dir="auto">
      <div class="serp-url"><span class="fav"></span><span><b>${esc(h.h)}</b><small dir="ltr">${esc(h.h)}${h.p ? " › " + esc(h.p.slice(0, 60)) : ""}</small></span></div>
      <a class="serp-title" href="${esc(p.finalUrl || p.url)}" target="_blank" rel="noopener">${p.title ? cut(p.title, lim.t, esc) : `<i>${L.noTitle}</i>`}</a>
      <p class="serp-desc">${p.description ? cut(p.description, lim.d, esc) : `<i>${L.noDesc}</i>`}</p></div>`; }).join("") || `<p class="muted">—</p>`;
    box.querySelector("[data-serp-pager]").innerHTML = max > 1 ? `<button data-pg="-1" ${page ? "" : "disabled"}>‹</button><span class="num">${page + 1} / ${max}</span><button data-pg="1" ${page < max - 1 ? "" : "disabled"}>›</button>` : "";
  };
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.dev) { dev = b.dataset.dev; b.parentElement.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); }
    if (b.dataset.only) { only = b.dataset.only === "1"; page = 0; b.parentElement.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b)); }
    if (b.dataset.pg) page += +b.dataset.pg;
    draw();
  });
  box.querySelector("[data-serp-q]").addEventListener("input", (e) => { q = e.target.value.trim().toLowerCase(); page = 0; draw(); });
  draw();
}

// ---------- progress vs a previous audit ----------
export function progressHTML(cur, prev, { lang, T, esc, statusOf, fmtDate }) {
  const L = X[lang];
  if (!prev) return `<div class="prog-empty"><p class="muted">${L.noPrev}</p><label class="btn ghost small">${L.compareFile}<input type="file" accept=".json,application/json" data-prog-file hidden></label></div>`;
  const idx = (r) => { const m = new Map(); for (const s of r.sections) for (const i of s.issues) m.set(i.id, { ...i, sec: s.id }); return m; };
  const a = idx(prev), b = idx(cur);
  const fixed = [...a.values()].filter((i) => !b.has(i.id));
  const added = [...b.values()].filter((i) => !a.has(i.id));
  const changed = [...b.values()].filter((i) => a.has(i.id) && !i.site).map((i) => ({ ...i, was: a.get(i.id).count })).filter((i) => i.was !== i.count);
  const title = (i) => esc(i.lh?.title || ISSUES[i.id]?.[lang]?.[0] || i.id);
  const delta = cur.overall - prev.overall;
  const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
  return `<div class="prog">
    <div class="prog-head"><div><h3>${L.progT}</h3><p class="muted">${L.progD(fmtDate(prev.createdAt))}</p></div>
      <div class="prog-score"><span class="num">${prev.overall}</span><span class="arr">${T.dir === "rtl" ? "←" : "→"}</span><b class="num st-${statusOf(cur.overall)}">${cur.overall}</b><em class="${delta >= 0 ? "up" : "down"}"><bdi dir="ltr">${sign(delta)}</bdi></em></div></div>
    <div class="table-wrap"><table class="itable prog-t"><thead><tr><th>Section</th><th>${fmtDate(prev.createdAt)}</th><th>${fmtDate(cur.createdAt)}</th><th>±</th></tr></thead><tbody>
      ${cur.sections.map((s) => { const p = prev.sections.find((x) => x.id === s.id); const d = s.score != null && p?.score != null ? s.score - p.score : null; return `<tr><td><b>${T.sec[s.id][0]}</b></td><td class="num">${p?.score ?? "—"}</td><td class="num st-${statusOf(s.score)}"><b>${s.score ?? "—"}</b></td><td class="num ${d > 0 ? "up" : d < 0 ? "down" : ""}"><bdi dir="ltr">${d == null ? "—" : sign(d)}</bdi></td></tr>`; }).join("")}
    </tbody></table></div>
    <div class="prog-cols">
      <div><h4 class="up">${L.fixed} <span class="num">${fixed.length}</span></h4><ul>${fixed.map((i) => `<li>${title(i)} <small class="muted">· ${T.sec[i.sec][0]}</small></li>`).join("") || "<li class='muted'>—</li>"}</ul></div>
      <div><h4 class="down">${L.added} <span class="num">${added.length}</span></h4><ul>${added.map((i) => `<li>${title(i)} <small class="muted">· ${T.sec[i.sec][0]}</small></li>`).join("") || "<li class='muted'>—</li>"}</ul></div>
      <div><h4>${L.better} / ${L.worse} <span class="num">${changed.length}</span></h4><ul>${changed.map((i) => `<li>${title(i)} <bdi dir="ltr" class="num ${i.count < i.was ? "up" : "down"}">${i.was} → ${i.count}</bdi></li>`).join("") || "<li class='muted'>—</li>"}</ul></div>
    </div>
    <label class="btn ghost small">${L.compareFile}<input type="file" accept=".json,application/json" data-prog-file hidden></label></div>`;
}
export const progressText = (lang) => X[lang];

// ---------- white label ----------
export function whiteLabel(r, plan, ctx, onPrint) {
  const { lang, T, esc, statusOf, fmtDate } = ctx;
  const L = X[lang];
  const dlg = document.createElement("dialog");
  dlg.className = "wl-dialog";
  dlg.innerHTML = `<form method="dialog" class="wl-form"><h3>${L.wlT}</h3>
    <label>${L.client}<input name="client" required placeholder="${esc(r.domain)}"></label>
    <label>${L.clientLogo}<input name="logo" type="file" accept="image/*"></label>
    <label>${L.agency}<input name="agency" value="zeka"></label>
    <label>${L.preparedBy}<input name="by"></label>
    <div class="wl-actions"><button class="btn small" value="ok">${L.make}</button><button class="btn ghost small" value="cancel" formnovalidate>${L.cancel}</button></div></form>`;
  document.body.append(dlg);
  dlg.showModal();
  dlg.addEventListener("close", async () => {
    const f = dlg.querySelector("form");
    if (dlg.returnValue !== "ok") { dlg.remove(); return; }
    const file = f.logo.files[0];
    const logo = file ? await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(file); }) : null;
    const client = f.client.value.trim() || r.domain, agency = f.agency.value.trim(), by = f.by.value.trim();
    dlg.remove();
    const top = plan.phases.flat().slice(0, 5);
    const cover = document.createElement("div");
    cover.className = "wl-print";
    cover.innerHTML = `<section class="wl-cover">
        ${logo ? `<img class="wl-logo" src="${logo}" alt="">` : ""}
        <p class="wl-for">${L.reportFor}</p><h1>${esc(client)}</h1><p class="wl-domain"><bdi>${esc(r.domain)}</bdi></p>
        <div class="wl-score st-${statusOf(r.overall)}"><b>${r.overall}</b><span>/100</span></div>
        <p class="wl-meta">${L.date}: ${fmtDate(r.createdAt)}${agency ? ` · ${esc(agency)}` : ""}${by ? ` · ${L.preparedBy}: ${esc(by)}` : ""}</p>
      </section>
      <section class="wl-exec"><h2>${L.execT}</h2>
        <div class="wl-grid">${r.sections.map((s) => `<div class="st-${statusOf(s.score)}"><span>${T.sec[s.id][0]}</span><b>${s.score ?? "—"}</b></div>`).join("")}</div>
        <h3>${L.execCounts}</h3><p class="wl-counts">${["critical", "warning", "notice"].map((sv) => `<span class="sev sev-${sv}">${T["sev_" + sv]}: ${r.counts[sv]}</span>`).join(" ")}</p>
        <h3>${L.execTop}</h3><ol class="wl-top">${top.map((it) => `<li><b>${esc(it.issue.lh?.title || ISSUES[it.issue.id]?.[lang]?.[0] || it.issue.id)}</b><br><span>${esc(it.issue.lh?.desc || ISSUES[it.issue.id]?.[lang]?.[1] || "")}</span></li>`).join("")}</ol>
      </section>`;
    document.body.classList.add("wl-mode");
    document.querySelector("main")?.prepend(cover);
    const done = () => { cover.remove(); document.body.classList.remove("wl-mode"); };
    window.addEventListener("afterprint", done, { once: true });
    onPrint();
  });
}

// ---------- share link ----------
async function gzip(str) {
  const cs = new Blob([str]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(cs).arrayBuffer();
}
export async function gunzip(buf) {
  const ds = new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(ds).text();
}
export async function shareReport(r, lang, btn) {
  const L = X[lang];
  const old = btn.textContent; btn.textContent = L.sharing; btn.disabled = true;
  try {
    const body = await gzip(JSON.stringify(r));
    const res = await fetch("/api/share", { method: "POST", body, headers: { "content-type": "application/octet-stream" } });
    if (res.status === 501) { alertBox(L.shareSetup); return; }
    if (!res.ok) throw new Error(res.status);
    const { id } = await res.json();
    const url = `${location.origin}/#/s/${id}`;
    try { await navigator.clipboard.writeText(url); } catch {}
    alertBox(`${L.copied}<br><a href="${url}" target="_blank" rel="noopener" dir="ltr">${url}</a>`);
  } catch { alertBox(L.shareFail); }
  finally { btn.textContent = old; btn.disabled = false; }
}
function alertBox(html) {
  const d = document.createElement("dialog"); d.className = "wl-dialog";
  d.innerHTML = `<form method="dialog" class="wl-form"><p>${html}</p><div class="wl-actions"><button class="btn small">OK</button></div></form>`;
  document.body.append(d); d.showModal(); d.addEventListener("close", () => d.remove());
}

// ---------- AI prompt + data file: paste the prompt into any AI and attach the CSV ----------
function aiTargets(r) {
  const len = (x) => [...String(x || "")].length;
  return (r.pages || []).filter((p) => p.status === 200 && !p.noindex && (!p.title || !p.description || len(p.title) > 60 || len(p.title) < 30 || len(p.description) > 160 || len(p.description) < 70));
}
const dec = (u) => { try { return decodeURI(u); } catch { return u; } };
const fileName = (r) => `${r.domain}-pages-for-ai.csv`;
function buildCSV(list) {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["URL", "Current Title", "Title Length", "Current Meta Description", "Description Length", "H1", "Target Keyword"]];
  for (const p of list) rows.push([dec(p.finalUrl || p.url), p.title || "", [...(p.title || "")].length, p.description || "", [...(p.description || "")].length, p.h1 || "", p.keyword || ""]);
  return "﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n");
}
function buildPrompt(r, n, lang) {
  const f = fileName(r);
  if (lang === "ar") return `أنت كاتب SEO محترف متخصص في السوق السعودي.

أرفقت لك ملف ${f} فيه ${n} صفحة من موقع ${r.domain} عندها مشاكل في Title أو Meta Description. كل صف فيه: الرابط، والـ Title الحالي وطوله، والـ Meta Description الحالي وطوله، والـ H1، والكلمة المستهدفة.

المطلوب: اكتب Title و Meta Description جديدين لكل صفحة في الملف.

القواعد:
- Title من 45 إلى 60 حرفًا، والكلمة المستهدفة في أوله. لو الكلمة المستهدفة فاضية استنتجها من الـ H1 والرابط.
- Meta Description من 130 إلى 155 حرفًا، محدد ومقنع، وينتهي بدعوة خفيفة لاتخاذ إجراء.
- اكتب بنفس لغة الصفحة: العربية الفصحى للصفحات العربية، والإنجليزية للصفحات الإنجليزية.
- لا تخترع أسعارًا أو عروضًا أو معلومات غير موجودة، ولا تستخدم إيموجي.
- لا تكرر نفس العنوان أو الوصف لصفحتين.
- اشتغل على كل الصفوف بدون ما تتخطى أي صفحة.

أعد النتيجة كملف CSV (أو جدول لو مش هتقدر تعمل ملف) بنفس ترتيب الصفوف وبالأعمدة: URL | New Title | Title Length | New Meta Description | Description Length`;
  return `You are a senior SEO copywriter for the Saudi market.

I've attached ${f}: ${n} pages from ${r.domain} with title or meta description issues. Each row has the URL, the current title and its length, the current meta description and its length, the H1 and the target keyword.

Task: write a new title and meta description for every page in the file.

Rules:
- Title: 45–60 characters, target keyword near the start. If the keyword is empty, infer it from the H1 and URL.
- Meta description: 130–155 characters, specific and persuasive, ending with a light call to action.
- Write in the page's own language: Modern Standard Arabic for Arabic pages, English for English pages.
- Don't invent prices, offers or facts, and don't use emojis.
- Never reuse the same title or description for two pages.
- Cover every row; don't skip any page.

Return a CSV file (or a table if you can't create files) in the same row order with columns: URL | New Title | Title Length | New Meta Description | Description Length`;
}
function download(name, text, type) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function aiSuggestHTML(r, { lang }) {
  const L = X[lang], list = aiTargets(r);
  if (!list.length) return "";
  return `<div class="xblock" data-ai><h3>${L.aiT} <span class="pill num">${list.length}</span></h3><p class="muted">${L.aiD}</p>
    <ol class="ai-steps"><li>${L.aiS1}</li><li>${L.aiS2}</li><li>${L.aiS3}</li></ol>
    <div class="ai-bar"><button class="btn small" data-ai-both>${L.aiBoth}</button><button class="btn ghost small" data-ai-csv>${L.aiCsv}</button><button class="btn ghost small" data-ai-copy>${L.aiCopy}</button><button class="btn ghost small" data-ai-show>${L.aiShow}</button></div>
    <textarea class="ai-prompt" data-ai-text readonly hidden></textarea></div>`;
}
export function wireAiSuggest(root, r, { lang }) {
  const box = root.querySelector("[data-ai]"); if (!box) return;
  const L = X[lang], list = aiTargets(r);
  const prompt = buildPrompt(r, list.length, lang);
  const ta = box.querySelector("[data-ai-text]");
  const copy = async (b) => {
    const old = b.textContent;
    try { await navigator.clipboard.writeText(prompt); b.textContent = L.aiCopied; }
    catch { ta.hidden = false; ta.value = prompt; ta.select(); }
    setTimeout(() => (b.textContent = old), 1800);
  };
  const csv = () => download(fileName(r), buildCSV(list), "text/csv;charset=utf-8");
  box.querySelector("[data-ai-both]").addEventListener("click", (e) => { csv(); copy(e.currentTarget); });
  box.querySelector("[data-ai-csv]").addEventListener("click", csv);
  box.querySelector("[data-ai-copy]").addEventListener("click", (e) => copy(e.currentTarget));
  box.querySelector("[data-ai-show]").addEventListener("click", () => { ta.hidden = !ta.hidden; ta.value = prompt; });
}

export const toolText = X;
