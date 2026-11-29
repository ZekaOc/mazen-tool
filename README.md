# Mazen Tool

تحليل On-Page و Technical لأي موقع عربي أو إنجليزي. يعمل على Cloudflare Pages.

## إعدادات Cloudflare Pages
- Framework preset: None
- Build command: `node organize.mjs`
- Build output directory: `public`
- Environment variable: `PAGESPEED_API_KEY` (مفتاح Google PageSpeed Insights API)

الملفات في الريبو كلها في مستوى واحد، والأمر `organize.mjs` يرتبها وقت النشر:
- `fetch.js` و `psi.js` ← `functions/api/` (وسيط يجلب الصفحات ويمرر طلب PageSpeed)
- ملفات الواجهة ← `public/`

تحليل الصفحات نفسه يتم في متصفح الزائر، لذلك يبقى استهلاك الخادم داخل حدود الخطة المجانية.
