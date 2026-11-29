// Netlify runs this before deploying: it sorts the flat repo files into the folders the site needs.
import fs from "node:fs";
import path from "node:path";
const place = (f) => {
  if (["discover.mjs", "page.mjs", "psi.mjs", "linkcheck.mjs"].includes(f)) return "netlify/functions";
  if (["net.mjs", "extract.mjs"].includes(f)) return "lib";
  if (["app.js", "checks.js", "engine.js", "export.js", "i18n.js", "keywords.js", "lens.js", "logo.js", "store.js"].includes(f)) return "public/js";
  if (["index.html", "styles.css", "intro.css"].includes(f)) return "public";
  if (f.endsWith(".woff2")) return "public/fonts";
  if (/^(zeka-.*\.svg|favicon-\d+\.png)$/.test(f)) return "public/brand";
  return null;
};
let n = 0;
for (const f of fs.readdirSync(".")) {
  const dir = place(f);
  if (!dir || !fs.statSync(f).isFile()) continue;
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(f, path.join(dir, f));
  n++;
}
console.log(`organize: placed ${n} files`);
