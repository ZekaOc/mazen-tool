// Cloudflare Pages runs this as the build command. The repo is flat (no folders), so it sorts
// the files into the layout Pages needs: public/ for the site and functions/api/ for the server.
import fs from "node:fs";
import path from "node:path";
const place = (f) => {
  if (["fetch.js", "psi.js", "share.js", "ai.js"].includes(f)) return "functions/api";
  if (["app.js", "checks.js", "engine.js", "export.js", "i18n.js", "keywords.js", "lens.js", "logo.js", "store.js", "extract.js", "remote.js", "insights.js", "insights-view.js", "unzip.js", "cro.js", "cro-view.js", "report-tools.js", "compare-view.js"].includes(f)) return "public/js";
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
