// Target-keyword detection for Arabic and English pages.
// Combines where a phrase appears (title, H1, URL slug, description, H2s, intro)
// with how often it repeats in the body.

const AR_STOP = new Set(`في من على إلى الى عن مع هذا هذه ذلك تلك التي الذي الذين اللذين ما ماذا لماذا كيف متى أين اين هل لا لم لن إن ان أن قد كان كانت يكون تكون كل بعض أي اي او أو ثم بل لكن حتى إذا اذا عند بين حيث وهو وهي هو هي هم هن نحن انت أنت انا أنا كما أيضا ايضا جدا فقط غير بعد قبل خلال منذ لدى لها له لهم بها به فيها فيه منها منه عليها عليه إليها اليه وفي ومن وعلى والى وإلى وعن ومع وقد وكان ولا وما ولم وهذا وهذه يتم تم التى الى علي اكثر أكثر افضل أفضل جميع اول أول عبر حول ضمن دون مثل نحو كذلك لدينا لديك لدي يمكن يمكنك نقدم نوفر لك لكم لنا عبر جديد جديدة`.split(/\s+/));
const EN_STOP = new Set(`a an the and or but if then else of to in on at by for with from up down out over under again further about into through during before after above below between is are was were be been being have has had do does did doing will would shall should can could may might must this that these those i me my we our you your he him his she her it its they them their what which who whom how when where why all any both each few more most other some such no nor not only own same so than too very s t just don now also our us via per get new best top home page shop store online buy`.split(/\s+/));

export function normalize(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "") // tashkeel + tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة(?=\s|$)/g, "ه")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/(^|\s)وال(?=\p{L}{3})/gu, "$1ال") // "والتطوير" → "التطوير"
    .replace(/\s+/g, " ")
    .trim();
}

const stripAl = (w) => (w.length > 4 && w.startsWith("ال") ? w.slice(2) : w.length > 5 && /^(وال|بال|كال|فال)/.test(w) ? w.slice(3) : w);
const isStop = (w) => AR_STOP.has(w) || EN_STOP.has(w) || w.length < 2 || /^\d+$/.test(w);

export function tokens(s) { return normalize(s).split(" ").filter(Boolean); }

// normalized word -> most common original spelling (so labels keep ة / أ etc.)
const surface = new Map();
function learnSurface(text) {
  for (const raw of String(text || "").split(/[\s\u060C\u061B\u061F.,;:!?()\[\]"'«»|\/\\-]+/)) {
    const clean = raw.replace(/[\u064B-\u065F\u0670\u0640]/g, "").toLowerCase();
    const n = normalize(clean);
    if (!n || n.includes(" ")) continue;
    const m = surface.get(n) || new Map();
    m.set(clean, (m.get(clean) || 0) + 1);
    surface.set(n, m);
  }
}
const pretty = (normPhrase) => normPhrase.split(" ").map((w) => {
  const m = surface.get(w);
  return m ? [...m.entries()].sort((a, b) => b[1] - a[1])[0][0] : w;
}).join(" ");

/** Count n-grams (1–3) that do not start or end with a stopword. Keys are "stem" forms. */
function grams(text, max = 3) {
  const t = tokens(text);
  const out = new Map();
  for (let n = 1; n <= max; n++) {
    for (let i = 0; i + n <= t.length; i++) {
      const g = t.slice(i, i + n);
      if (isStop(g[0]) || isStop(g[n - 1])) continue;
      if (n === 1 && g[0].length < 3) continue;
      const key = g.map(stripAl).join(" ");
      const e = out.get(key) || { count: 0, forms: new Map() };
      e.count++;
      const surface = g.join(" ");
      e.forms.set(surface, (e.forms.get(surface) || 0) + 1);
      out.set(key, e);
    }
  }
  return out;
}

export function slugText(url) {
  try {
    const p = decodeURIComponent(new URL(url).pathname);
    const last = p.split("/").filter(Boolean).pop() || "";
    return last.replace(/\.(html?|php|aspx?)$/i, "").replace(/[-_+.]+/g, " ");
  } catch { return ""; }
}

const has = (hay, key) => {
  if (!key) return false;
  const h = " " + tokens(hay).map(stripAl).join(" ") + " ";
  return h.includes(" " + key + " ");
};

/** Returns { keyword, key, secondary[], score, placement{}, density, count } or { keyword:null } */
export function detectKeyword(page) {
  const words = page.wordCount || 0;
  if (!page.title && !(page.headings || []).length && words < 50) return { keyword: null, reason: "empty" };
  const h1 = (page.headings || []).filter((h) => h.l === 1).map((h) => h.t).join(" ");
  const h2 = (page.headings || []).filter((h) => h.l === 2).map((h) => h.t).join(" ");
  const slug = slugText(page.finalUrl || page.url);
  const body = page.contentText || "";
  const zones = { title: page.title || "", h1, slug, description: page.description || "", h2, intro: page.intro || "" };
  surface.clear();
  learnSurface(body); Object.values(zones).forEach(learnSurface);

  const bodyGrams = grams(body);
  const cand = new Map();
  const add = (key, entry, pts) => {
    const c = cand.get(key) || { key, pts: 0, forms: new Map() };
    c.pts += pts;
    for (const [f, n] of entry.forms) c.forms.set(f, (c.forms.get(f) || 0) + n);
    cand.set(key, c);
  };
  const zoneWeight = { title: 5, h1: 5, slug: 3, description: 2, h2: 1.2, intro: 1.5 };
  for (const [z, txt] of Object.entries(zones)) {
    for (const [key, e] of grams(txt)) add(key, e, zoneWeight[z]);
  }
  for (const c of cand.values()) {
    const n = c.key.split(" ").length;
    const freq = bodyGrams.get(c.key)?.count || 0;
    c.freq = freq;
    c.pts += Math.min(freq, 25) * 0.6;
    c.pts *= n === 1 ? 1 : n === 2 ? 1.55 : 1.35;
    c.inTitle = has(zones.title, c.key);
    c.inH1 = has(zones.h1, c.key);
    if (c.inTitle && c.inH1) c.pts *= 1.4;
  }
  const ranked = [...cand.values()]
    .filter((c) => c.freq >= 2 || (c.inTitle && c.inH1) || (c.inTitle && has(zones.slug, c.key)))
    .sort((a, b) => b.pts - a.pts);

  // prefer a longer phrase if it contains the top single word and is nearly as strong
  let best = ranked[0];
  if (best && best.key.split(" ").length === 1) {
    const longer = ranked.find((c) => c.key.split(" ").length > 1 && c.key.split(" ").includes(best.key) && c.pts >= best.pts * 0.55);
    if (longer) best = longer;
  }
  if (!best || best.pts < 9) return { keyword: null, reason: "weak", candidates: ranked.slice(0, 3).map(label) };

  const keyword = label(best);
  const secondary = ranked.filter((c) => c !== best && !c.key.includes(best.key) && !best.key.includes(c.key)).slice(0, 4).map(label);
  const count = best.freq;
  const density = words ? +((count * best.key.split(" ").length / words) * 100).toFixed(2) : 0;
  const altText = (page.images || []).map((i) => i.alt || "").join(" ");
  const placement = {
    title: has(zones.title, best.key),
    titleStart: tokens(zones.title).map(stripAl).slice(0, 6).join(" ").includes(best.key),
    h1: has(zones.h1, best.key),
    description: has(zones.description, best.key),
    slug: has(zones.slug, best.key),
    intro: has(zones.intro, best.key),
    alt: has(altText, best.key),
  };
  return { keyword, key: best.key, secondary, count, density, placement, strength: Math.round(best.pts) };
}

function label(c) {
  return pretty([...c.forms.entries()].sort((a, b) => b[1] - a[1])[0][0]);
}

/** Share of meaningful tokens two strings have in common (0–1). */
export function overlap(a, b) {
  const A = new Set(tokens(a).filter((w) => !isStop(w)).map(stripAl));
  const B = new Set(tokens(b).filter((w) => !isStop(w)).map(stripAl));
  if (!A.size || !B.size) return 0;
  let k = 0;
  for (const w of A) if (B.has(w)) k++;
  return k / Math.min(A.size, B.size);
}
