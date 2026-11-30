// CRO & UX audit: conversion and trust heuristics for a page and its key inner pages.
// Runs in the browser on HTML fetched through /api/fetch; mobile data comes from PageSpeed.
import { proxy, runPsi, normalizeInput } from "./remote.js";

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const words = (t) => (String(t).match(/[\p{L}\p{N}]+/gu) || []).length;

const CTA_RE = /(أضف|اضف|إضافة|اضافة)\s*(إلى|الى|لل)?\s*(السلة|العربة)|اشتر|اطلب|احجز|تسوق|اشترك|تواصل|اتصل|سجل|ابدأ|احصل|اطلب الآن|شراء|buy|add to (cart|bag)|order|shop now|book|get started|subscribe|sign up|contact|call|request|get a quote|checkout|try/i;
const VAGUE_RE = /^(اضغط هنا|انقر هنا|المزيد|اقرأ المزيد|click here|more|read more|learn more|here)$/i;
const CHAT_RE = /tawk\.to|intercom|crisp\.chat|zendesk|zopim|freshchat|tidio|livechat|smartsupp|hubspot.*conversations|chatwoot|respond\.io|wati\.io|getbutton|elfsight.*whatsapp/i;
const PAY_RE = { mada: /mada|مدى/i, visa: /visa|فيزا/i, mastercard: /master ?card|ماستر/i, applepay: /apple ?pay|ابل باي/i, tabby: /tabby|تابي/i, tamara: /tamara|تمارا/i, stcpay: /stc ?pay/i };
const PRICE_RE = /(\d[\d,.]*\s*(ر\.?\s?س|ريال|SAR|SR|﷼|ج\.?م|EGP|AED|درهم|KWD|د\.ك|QAR|USD|\$))|((ر\.?\s?س|SAR|﷼|\$)\s*\d)/i;

/** Analyze one page's HTML. Returns a feature map used by the checks. */
export function inspect(html, url) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const $$ = (s, r = doc) => [...r.querySelectorAll(s)];
  const raw = html;
  const body = doc.body || doc.documentElement;
  // text of the first part of the page approximates "above the fold"
  $$("script,style,noscript,template").forEach((e) => e.remove());
  const allEls = $$("body *");
  const firstCut = Math.max(40, Math.round(allEls.length * 0.15));
  const topEls = new Set(allEls.slice(0, firstCut));
  const text = clean(body.textContent);
  const lower = text.toLowerCase();

  const clickables = $$('a, button, input[type="submit"], input[type="button"]');
  const label = (e) => clean(e.textContent || e.value || e.getAttribute("aria-label") || e.getAttribute("title") || "");
  const ctas = clickables.filter((e) => CTA_RE.test(label(e)) && label(e).length <= 40);
  const ctaTop = ctas.some((e) => topEls.has(e) || [...topEls].some((t) => t.contains(e)));
  const vague = clickables.filter((e) => VAGUE_RE.test(label(e)));
  const hrefs = $$("a[href]").map((a) => (a.getAttribute("href") || "").toLowerCase());
  const linkText = $$("a").map((a) => label(a).toLowerCase()).join(" | ");
  const forms = $$("form").map((f) => ({
    fields: $$('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="search"]), select, textarea', f).length,
    search: !!f.querySelector('input[type="search"], input[name="q"], input[name="s"], input[name="search"]') || /search|بحث/.test((f.getAttribute("action") || "") + (f.getAttribute("role") || "")),
  }));
  const h1 = clean(doc.querySelector("h1")?.textContent || "");
  const imgs = $$("img").filter((i) => !/logo|icon|sprite|payment|badge/i.test((i.getAttribute("src") || "") + (i.getAttribute("alt") || "") + (i.className || "")));
  const ld = [...new DOMParser().parseFromString(raw, "text/html").querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join(" ");

  const pay = Object.fromEntries(Object.entries(PAY_RE).map(([k, re]) => [k, re.test(raw)]));
  return {
    url,
    h1, h1Words: words(h1),
    hasHero: [...topEls].some((e) => e.tagName === "IMG" || e.tagName === "VIDEO" || e.tagName === "PICTURE") || /hero|banner|slider|swiper|carousel/i.test([...topEls].map((e) => e.className).join(" ")),
    ctas: ctas.length, ctaTop, vague: vague.length,
    whatsapp: hrefs.some((h) => /wa\.me|api\.whatsapp|whatsapp:\/\/|web\.whatsapp/.test(h)) || /wa\.me\/|api\.whatsapp\.com/i.test(raw),
    phone: hrefs.some((h) => h.startsWith("tel:")),
    email: hrefs.some((h) => h.startsWith("mailto:")),
    contactPage: /contact|تواصل|اتصل/.test(hrefs.join(" ") + " " + linkText),
    chat: CHAT_RE.test(raw),
    reviews: /aggregaterating|"ratingvalue"/i.test(ld) || /تقييم|تقييمات|مراجعات|آراء العملاء|اراء العملاء|reviews?|ratings?|★/i.test(text),
    warranty: /ضمان|warranty|guarantee/i.test(text),
    returns: /استرجاع|استبدال|إرجاع|ارجاع|return|refund|exchange/i.test(text + " " + hrefs.join(" ")),
    shipping: /شحن|توصيل|shipping|delivery/i.test(text),
    freeShipping: /شحن مجاني|توصيل مجاني|free shipping|free delivery/i.test(text),
    pay, payCount: Object.values(pay).filter(Boolean).length, bnpl: pay.tabby || pay.tamara,
    maroof: /maroof\.sa|معروف/i.test(raw),
    vat: /الرقم الضريبي|ضريبة القيمة المضافة|vat (no|number|reg)|tax number|السجل التجاري|سجل تجاري|\bcr\b\s*(no|number)?[:\s]*\d/i.test(text),
    sbc: /eauthenticate|business\.sa|المركز السعودي للأعمال|توثيق/i.test(raw),
    privacy: /privacy|الخصوصية/.test(hrefs.join(" ") + " " + linkText),
    about: /about|من نحن|عن المتجر|عن الشركة/.test(hrefs.join(" ") + " " + linkText),
    social: hrefs.some((h) => /instagram\.com|snapchat\.com|tiktok\.com|x\.com|twitter\.com|facebook\.com|youtube\.com|linkedin\.com/.test(h)),
    search: forms.some((f) => f.search) || !!doc.querySelector('input[type="search"]'),
    nav: !!doc.querySelector("nav, header ul, [role=navigation]"),
    breadcrumbs: !!doc.querySelector('[class*="breadcrumb" i], nav[aria-label*="breadcrumb" i]') || /BreadcrumbList/i.test(ld),
    forms: forms.filter((f) => !f.search && f.fields > 0),
    maxFields: Math.max(0, ...forms.filter((f) => !f.search).map((f) => f.fields)),
    newsletter: /newsletter|النشرة|اشترك في|subscribe/i.test(text) && $$('input[type="email"]').length > 0,
    price: PRICE_RE.test(text),
    addToCart: ctas.some((e) => /(أضف|اضف|إضافة|اضافة).*(السلة|العربة)|add to (cart|bag)|اشتر|buy/i.test(label(e))),
    images: imgs.length,
    descWords: words(clean(doc.querySelector('[class*="description" i], [id*="description" i], .product-details, .product__description')?.textContent || "")),
    stock: /متوفر|غير متوفر|نفذ|نفدت|in stock|out of stock|available|الكمية/i.test(text),
    related: /منتجات (مشابهة|ذات صلة)|قد يعجبك|related products|you may also like|similar products/i.test(text),
    popup: /popup|modal|newsletter-popup|exit-intent/i.test(raw.slice(0, 200000)) && /(display:\s*block|show|open)/i.test(raw.slice(0, 200000)),
    lang: doc.documentElement.getAttribute("lang") || "",
    langSwitch: hrefs.some((h) => /\/en(\/|$)|\/ar(\/|$)|lang=|hl=/.test(h)),
    textWords: words(text),
  };
}

// pick a product page and a category page linked from the homepage
function pickPages(html, base) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const host = new URL(base).hostname.replace(/^www\./, "");
  const links = [...doc.querySelectorAll("a[href]")].map((a) => { try { return new URL(a.getAttribute("href"), base); } catch { return null; } })
    .filter((u) => u && /^https?:$/.test(u.protocol) && u.hostname.replace(/^www\./, "") === host).map((u) => (u.hash = "", u.href));
  const dec = (u) => { try { return decodeURIComponent(u); } catch { return u; } };
  const product = links.find((u) => /\/p\d{5,}|\/products?\/[^/]+|\/منتج|\/item\/|\/dp\//i.test(dec(u)));
  const category = links.find((u) => /\/c\d{5,}|\/categor(y|ies)\/|\/collections\/|\/product-category\/|\/تصنيف|\/shop\/?$/i.test(dec(u)) && u !== product);
  return { product, category };
}

// ---------------- checks ----------------
// [id, category, weight, test(f, ctx) -> true when passed]
const CHECKS = [
  ["h1", "first", 2, (h) => h.h1Words >= 2 && h.h1Words <= 14],
  ["hero", "first", 1, (h) => h.hasHero],
  ["ctaTop", "first", 3, (h) => h.ctaTop],
  ["lcp", "first", 2, (h, c) => c.psi?.metrics?.lcp?.value == null ? null : c.psi.metrics.lcp.value <= 2500],
  ["ctaCount", "cta", 2, (h) => h.ctas >= 2],
  ["ctaVague", "cta", 1, (h) => h.vague === 0],
  ["addToCart", "cta", 3, (h, c) => c.product ? c.product.addToCart : null],
  ["whatsapp", "contact", 3, (h) => h.whatsapp],
  ["phone", "contact", 2, (h) => h.phone],
  ["contactPage", "contact", 1, (h) => h.contactPage],
  ["chat", "contact", 1, (h) => h.chat || h.whatsapp],
  ["reviews", "trust", 3, (h, c) => h.reviews || !!c.product?.reviews],
  ["warranty", "trust", 1, (h, c) => h.warranty || !!c.product?.warranty],
  ["returns", "trust", 2, (h, c) => h.returns || !!c.product?.returns],
  ["shipping", "trust", 2, (h, c) => h.shipping || !!c.product?.shipping],
  ["payments", "trust", 2, (h, c) => Math.max(h.payCount, c.product?.payCount || 0) >= 2],
  ["bnpl", "trust", 2, (h, c) => h.bnpl || !!c.product?.bnpl],
  ["maroof", "trust", 1, (h) => h.maroof || h.sbc],
  ["vat", "trust", 1, (h) => h.vat],
  ["policies", "trust", 1, (h) => h.privacy && h.about],
  ["social", "trust", 1, (h) => h.social],
  ["search", "nav", 2, (h) => h.search],
  ["nav", "nav", 2, (h) => h.nav],
  ["breadcrumbs", "nav", 1, (h, c) => c.product ? c.product.breadcrumbs || !!c.category?.breadcrumbs : null],
  ["langSwitch", "nav", 1, (h) => h.langSwitch],
  ["formFields", "forms", 2, (h) => h.forms.length ? h.maxFields <= 6 : null],
  ["newsletter", "forms", 1, (h) => h.newsletter],
  ["price", "product", 3, (h, c) => c.product ? c.product.price : null],
  ["images", "product", 2, (h, c) => c.product ? c.product.images >= 3 : null],
  ["desc", "product", 2, (h, c) => c.product ? c.product.descWords >= 60 || c.product.textWords >= 400 : null],
  ["stock", "product", 1, (h, c) => c.product ? c.product.stock : null],
  ["related", "product", 1, (h, c) => c.product ? c.product.related : null],
  ["viewport", "mobile", 3, (h, c) => c.viewport],
  ["mobilePerf", "mobile", 3, (h, c) => c.psi?.scores?.performance == null ? null : c.psi.scores.performance >= 50],
  ["tapTargets", "mobile", 2, (h, c) => c.psi?.scores ? !(c.psi.accessibility || []).some((a) => a.id === "target-size") && !(c.psi.seo || []).some((a) => a.id === "tap-targets") : null],
  ["fontSize", "mobile", 1, (h, c) => c.psi?.scores ? !(c.psi.seo || []).some((a) => a.id === "font-size") : null],
  ["cls", "mobile", 2, (h, c) => c.psi?.metrics?.cls?.value == null ? null : c.psi.metrics.cls.value <= 0.1],
];
export const CRO_CATS = ["first", "cta", "contact", "trust", "nav", "forms", "product", "mobile"];

export async function auditSite(input, { lang = "ar", signal, onStep = () => {} } = {}) {
  const start = normalizeInput(input);
  const isRoot = start.pathname === "/" || start.pathname === "";
  onStep("home");
  const page = await proxy(start.href, { signal, timeout: 30000 });
  if (!page.status || page.status >= 400 || !page.text) throw Object.assign(new Error("unreachable"), { code: "unreachable", detail: page.status ? `HTTP ${page.status}` : page.error, url: start.href });
  const finalUrl = page.final || start.href;
  const psiP = runPsi(finalUrl, "mobile", lang, signal).catch(() => ({ error: "psi" }));
  const main = inspect(page.text, finalUrl);
  const viewport = /<meta[^>]+name=["']?viewport/i.test(page.text);
  const ctx = { viewport, product: null, category: null, productUrl: null, categoryUrl: null };
  // for a homepage, also open one product and one category page; a landing page is judged on its own
  const picks = isRoot ? pickPages(page.text, finalUrl) : {};
  onStep("inner");
  const [prod, cat] = await Promise.all([
    picks.product ? proxy(picks.product, { signal, timeout: 25000 }) : null,
    picks.category ? proxy(picks.category, { signal, timeout: 25000 }) : null,
  ]);
  if (prod?.text && prod.status < 400) { ctx.product = inspect(prod.text, prod.final); ctx.productUrl = prod.final; }
  if (cat?.text && cat.status < 400) { ctx.category = inspect(cat.text, cat.final); ctx.categoryUrl = cat.final; }
  if (!isRoot && main.addToCart) { ctx.product = main; ctx.productUrl = finalUrl; }
  onStep("psi");
  ctx.psi = await psiP;
  if (ctx.psi?.error) ctx.psi = null;

  const results = CHECKS.map(([id, cat, w, fn]) => ({ id, cat, w, pass: fn(main, ctx) }));
  const catScores = {};
  for (const c of CRO_CATS) {
    const rs = results.filter((r) => r.cat === c && r.pass !== null);
    const tot = rs.reduce((a, r) => a + r.w, 0);
    catScores[c] = tot ? Math.round((rs.filter((r) => r.pass).reduce((a, r) => a + r.w, 0) / tot) * 100) : null;
  }
  const scored = results.filter((r) => r.pass !== null);
  const totW = scored.reduce((a, r) => a + r.w, 0);
  const score = totW ? Math.round((scored.filter((r) => r.pass).reduce((a, r) => a + r.w, 0) / totW) * 100) : 0;
  return {
    url: finalUrl, host: new URL(finalUrl).hostname.replace(/^www\./, ""), isRoot,
    productUrl: ctx.productUrl, categoryUrl: ctx.categoryUrl,
    score, catScores, results, main, product: ctx.product,
    psi: ctx.psi ? { scores: ctx.psi.scores, metrics: ctx.psi.metrics, screenshot: ctx.psi.screenshot, fullPage: ctx.psi.fullPage } : null,
    pay: Object.entries({ ...main.pay, ...(ctx.product?.pay || {}) }).filter(([k]) => main.pay[k] || ctx.product?.pay?.[k]).map(([k]) => k),
  };
}

// copy for each check: [title when failing, how to fix, label when passing]
export const CRO_TEXT = {
  ar: {
    cats: { first: "First Impression", cta: "Call to Action", contact: "Contact", trust: "Trust Signals", nav: "Navigation & Search", forms: "Forms", product: "Product Page", mobile: "Mobile UX & Speed" },
    h1: ["H1 غير واضح أو غير موجود", "اكتب عنوانًا رئيسيًا واضحًا يقول ماذا تبيع ولمن، في 3 إلى 12 كلمة.", "H1 واضح"],
    hero: ["لا يوجد Hero (صورة أو بانر) في أول الصفحة", "ضع صورة أو بانر يوضح المنتج أو العرض في أول ما يراه الزائر.", "يوجد Hero في أول الصفحة"],
    ctaTop: ["لا يوجد CTA في أول الصفحة", "ضع زرًا واضحًا (تسوّق الآن، اطلب الآن، تواصل معنا) في أول شاشة.", "CTA ظاهر في أول الصفحة"],
    lcp: ["أول محتوى رئيسي يتأخر على Mobile (LCP > 2.5s)", "كل ثانية تأخير تقلل التحويل؛ اضغط صورة الواجهة وحمّلها بأولوية.", "الصفحة تظهر بسرعة على Mobile"],
    ctaCount: ["عدد CTA قليل", "أضف أزرار إجراء واضحة في أكثر من مكان في الصفحة.", "أزرار CTA كافية"],
    ctaVague: ["أزرار بنص غامض (اضغط هنا / المزيد)", "اكتب على الزر ما سيحدث بالضبط: أضف للسلة، اطلب عرض سعر.", "نصوص الأزرار واضحة"],
    addToCart: ["زر Add to Cart غير واضح في صفحة المنتج", "اجعل زر الإضافة للسلة كبيرًا وواضحًا وقريبًا من السعر.", "زر Add to Cart واضح"],
    whatsapp: ["لا يوجد زر WhatsApp", "في السعودية والخليج WhatsApp أهم قناة بيع؛ أضف زرًا عائمًا يفتح محادثة مباشرة.", "زر WhatsApp موجود"],
    phone: ["رقم التليفون غير قابل للضغط", "استخدم رابط tel: حتى يتصل الزائر بضغطة من الجوال.", "رقم التليفون قابل للضغط"],
    contactPage: ["لا يوجد رابط لصفحة التواصل", "أضف رابط \"تواصل معنا\" في القائمة والفوتر.", "صفحة التواصل واضحة"],
    chat: ["لا يوجد Live Chat أو WhatsApp", "وفّر وسيلة رد فوري: WhatsApp أو Live Chat.", "يوجد تواصل فوري"],
    reviews: ["لا توجد تقييمات أو آراء عملاء", "اعرض تقييمات العملاء والنجوم على الصفحة الرئيسية وصفحات المنتجات.", "التقييمات معروضة"],
    warranty: ["الضمان غير مذكور", "اذكر مدة الضمان بوضوح بجانب المنتجات.", "الضمان مذكور"],
    returns: ["سياسة الاسترجاع غير ظاهرة", "اكتب سياسة الاسترجاع والاستبدال في سطر واضح وارفق رابطها.", "سياسة الاسترجاع ظاهرة"],
    shipping: ["معلومات الشحن والتوصيل غير موجودة", "وضّح مدة التوصيل وتكلفته والمدن المتاحة.", "معلومات الشحن موجودة"],
    payments: ["وسائل الدفع غير ظاهرة", "اعرض شعارات مدى و Visa و Apple Pay في الفوتر وصفحة المنتج.", "وسائل الدفع ظاهرة"],
    bnpl: ["لا يوجد تقسيط (Tabby / Tamara)", "إظهار التقسيط بجانب السعر يرفع التحويل خاصة للمنتجات الغالية.", "التقسيط متاح وظاهر"],
    maroof: ["لا يوجد توثيق معروف / المركز السعودي للأعمال", "أضف شارة التوثيق في الفوتر لزيادة الثقة.", "التوثيق ظاهر"],
    vat: ["الرقم الضريبي أو السجل التجاري غير ظاهر", "اعرض الرقم الضريبي والسجل التجاري في الفوتر.", "الرقم الضريبي ظاهر"],
    policies: ["صفحات من نحن والخصوصية غير واضحة", "أضف روابط من نحن وسياسة الخصوصية في الفوتر.", "صفحات من نحن والخصوصية موجودة"],
    social: ["لا توجد روابط Social Media", "أضف روابط حساباتك على Instagram و Snapchat و TikTok.", "روابط Social Media موجودة"],
    search: ["لا يوجد بحث داخل الموقع", "أضف خانة بحث ظاهرة في الهيدر؛ من يبحث يشتري أكثر.", "البحث موجود"],
    nav: ["القائمة الرئيسية غير واضحة", "اجعل الأقسام الرئيسية ظاهرة في قائمة أعلى الصفحة.", "القائمة واضحة"],
    breadcrumbs: ["لا يوجد Breadcrumbs", "أضف مسار التنقل أعلى صفحات المنتجات والتصنيفات.", "Breadcrumbs موجود"],
    langSwitch: ["لا يوجد تبديل لغة", "أضف نسخة إنجليزية أو زر تبديل لغة إن كان جمهورك يحتاجه.", "تبديل اللغة موجود"],
    formFields: ["نماذج بها حقول كثيرة", "قلّل حقول النموذج إلى 6 أو أقل؛ كل حقل إضافي يقلل الإرسال.", "النماذج قصيرة"],
    newsletter: ["لا يوجد اشتراك في النشرة / جمع بيانات", "أضف اشتراكًا بالبريد أو WhatsApp مقابل خصم لأول طلب.", "يوجد اشتراك لجمع البيانات"],
    price: ["السعر غير ظاهر في صفحة المنتج", "اعرض السعر بخط واضح بجانب زر الشراء.", "السعر ظاهر"],
    images: ["صور المنتج قليلة", "اعرض 3 صور على الأقل من زوايا مختلفة.", "صور المنتج كافية"],
    desc: ["وصف المنتج قصير", "اكتب مواصفات وفوائد واستخدامات وأسئلة شائعة.", "وصف المنتج كافٍ"],
    stock: ["حالة التوفر غير ظاهرة", "اعرض \"متوفر\" أو الكمية المتبقية لخلق إحساس بالاستعجال.", "حالة التوفر ظاهرة"],
    related: ["لا توجد منتجات مشابهة", "أضف منتجات مشابهة أو مكملة لرفع قيمة السلة.", "يوجد منتجات مشابهة"],
    viewport: ["الصفحة غير مهيأة للجوال (Viewport)", "أضف Viewport Meta Tag.", "الصفحة مهيأة للجوال"],
    mobilePerf: ["Mobile Performance ضعيف", "حسّن سرعة الجوال؛ أغلب زوارك من الجوال.", "Mobile Performance جيد"],
    tapTargets: ["أزرار صغيرة أو متلاصقة على Mobile", "كبّر الأزرار والروابط وباعد بينها (48px على الأقل).", "مساحات الضغط مناسبة"],
    fontSize: ["خط صغير على Mobile", "اجعل حجم الخط 16px على الأقل للنصوص.", "حجم الخط مناسب"],
    cls: ["الصفحة تهتز أثناء التحميل (CLS)", "احجز مساحة للصور والبانرات قبل تحميلها.", "الصفحة ثابتة أثناء التحميل"],
  },
};
CRO_TEXT.en = {
  cats: CRO_TEXT.ar.cats,
  h1: ["Missing or unclear H1", "Write a clear headline that says what you sell and to whom, in 3–12 words.", "Clear H1"],
  hero: ["No hero image or banner at the top", "Show the product or offer in the first thing visitors see.", "Hero at the top"],
  ctaTop: ["No CTA above the fold", "Put a clear button (Shop now, Order now, Contact us) on the first screen.", "CTA above the fold"],
  lcp: ["Main content appears slowly on mobile (LCP > 2.5s)", "Every second costs conversions; compress and prioritise the hero image.", "Fast first view on mobile"],
  ctaCount: ["Too few CTAs", "Add clear action buttons in more than one place.", "Enough CTAs"],
  ctaVague: ["Vague button text (click here / more)", "Say what happens: Add to cart, Get a quote.", "Clear button text"],
  addToCart: ["Add to Cart isn't clear on the product page", "Make it big, obvious and next to the price.", "Clear Add to Cart"],
  whatsapp: ["No WhatsApp button", "In Saudi/Gulf markets WhatsApp is a key sales channel; add a floating chat button.", "WhatsApp button present"],
  phone: ["Phone number isn't tappable", "Use a tel: link so mobile visitors can call in one tap.", "Tappable phone number"],
  contactPage: ["No link to a contact page", "Add Contact us to the menu and footer.", "Contact page is easy to find"],
  chat: ["No live chat or WhatsApp", "Offer an instant channel: WhatsApp or live chat.", "Instant contact available"],
  reviews: ["No reviews or testimonials", "Show customer ratings on the homepage and product pages.", "Reviews shown"],
  warranty: ["Warranty not mentioned", "State the warranty clearly near products.", "Warranty mentioned"],
  returns: ["Return policy not visible", "Summarise returns/exchanges in one line with a link.", "Return policy visible"],
  shipping: ["No shipping/delivery info", "State delivery time, cost and cities.", "Shipping info present"],
  payments: ["Payment methods not shown", "Show mada, Visa and Apple Pay logos in the footer and product page.", "Payment methods shown"],
  bnpl: ["No buy-now-pay-later (Tabby / Tamara)", "Showing instalments next to the price lifts conversion, especially for pricey items.", "BNPL available"],
  maroof: ["No Maroof / Saudi Business Center badge", "Add the verification badge in the footer.", "Verification badge shown"],
  vat: ["VAT / CR number not shown", "Show VAT and CR numbers in the footer.", "VAT number shown"],
  policies: ["About and privacy pages are unclear", "Link About us and Privacy policy in the footer.", "About and privacy pages present"],
  social: ["No social media links", "Link your Instagram, Snapchat and TikTok.", "Social links present"],
  search: ["No site search", "Add a visible search box in the header; searchers buy more.", "Site search present"],
  nav: ["Main navigation unclear", "Make main categories visible in a top menu.", "Clear navigation"],
  breadcrumbs: ["No breadcrumbs", "Add breadcrumbs on product and category pages.", "Breadcrumbs present"],
  langSwitch: ["No language switch", "Add an English version or a language switch if your audience needs it.", "Language switch present"],
  formFields: ["Forms with too many fields", "Cut forms to 6 fields or fewer; each extra field reduces submissions.", "Short forms"],
  newsletter: ["No email/WhatsApp capture", "Offer a first-order discount for an email or WhatsApp number.", "Lead capture present"],
  price: ["Price not visible on the product page", "Show the price clearly next to the buy button.", "Price visible"],
  images: ["Too few product images", "Show at least 3 images from different angles.", "Enough product images"],
  desc: ["Short product description", "Add specs, benefits, uses and FAQs.", "Detailed description"],
  stock: ["Stock status not shown", "Show In stock or remaining quantity to create urgency.", "Stock status shown"],
  related: ["No related products", "Add related or complementary products to grow basket size.", "Related products present"],
  viewport: ["Not mobile-ready (viewport)", "Add the viewport meta tag.", "Mobile-ready"],
  mobilePerf: ["Weak mobile performance", "Improve mobile speed; most visitors are on mobile.", "Good mobile performance"],
  tapTargets: ["Small or crowded tap targets on mobile", "Make buttons and links larger and spaced (48px+).", "Comfortable tap targets"],
  fontSize: ["Small text on mobile", "Use at least 16px for body text.", "Readable text size"],
  cls: ["Layout shifts while loading (CLS)", "Reserve space for images and banners before they load.", "Stable layout"],
};
export const CRO_IDS = CHECKS.map(([id, cat, w]) => ({ id, cat, w }));
