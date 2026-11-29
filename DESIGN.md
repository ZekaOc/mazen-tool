# Mazen Tool — design plan

**Subject.** An on-page + technical SEO auditor for an agency working with Saudi/Gulf stores. Audience: SEO specialists and their clients. Primary job: type a domain, get a scored, fixable list of problems.

## Tokens
| Name | Hex | Role |
|---|---|---|
| Paper | #FFFFFF | page |
| Ink | #000000 | type, filled marks, primary button |
| Smoke | #F3F3F3 | quiet panels, unfilled ruler ticks background |
| Rule | #D6D6D6 | hairlines, empty ticks |
| Graphite | #636363 | secondary text (passes 4.5:1 on white) |

Pure black and white, per brief. Severity is never encoded by colour: a solid square (critical), a half-filled square (important), a hollow ring (improvement).

**Type.** Readex Pro (variable 200–700) for Arabic and Latin — one family, geometric, built for both scripts. Scores set at weight 200 and very large: thin numerals are the personality. Code annotations inside the lens use the system monospace because they are literally HTML.

## Layout
```
HERO (RTL)
┌────────────────────────────────────────────────────────────┐
│ Mazen Tool                     تحليل جديد  المحفوظة  English │
│                                                            │
│  اقرأ موقعك كما              ┌──────── specimen ────────┐  │
│  يقرؤه جوجل                  │  wireframe page          │  │
│  sub copy                     │     ( lens )  ← reveals   │  │
│  ───────────── domain ────    │   the HTML/SEO layer      │  │
│  [50 صفحة]   [حلّل الموقع]    └──────────────────────────┘  │
└────────────────────────────────────────────────────────────┘

REPORT
┌ domain · date · pages ─────────────────── [تصدير] [إعادة] ┐
│ 72 /100 (giant thin)   ■ 6  ◧ 24  ○ 21                      │
│ index: 10 rows — name · score · 50-tick ruler               │
├──────────────────────────────────────────────────────────────┤
│ section: name + score + ruler  |  data panel                │
│   issue rows (glyph · title · 4 of 9 · toggle → fix + URLs) │
└──────────────────────────────────────────────────────────────┘
```
Start-aligned everywhere (right in Arabic, left in English). No card grid: sections are full-width blocks separated by space, not boxes.

## Signature
**The lens.** A black-outlined wireframe of a web page; a circular lens follows the pointer and shows the same page as Google reads it — `<title>`, `<h1>`, `alt=""`, `Product` schema, `canonical` — in inverted white-on-black. It idles along a slow path when there's no pointer and holds still with reduced motion.

**The ruler.** Every score is drawn as 50 ticks (2 points each), filled black up to the score. Reused in the hero index, every section header and the PDF.

## Review against the brief
- First instinct was a dark hero with one accent colour → that's a generic default and the brief says black & white with a light reference; switched to a white page with black ink.
- First instinct for scores was coloured rings (red/amber/green) → violates B/W identity and is the SaaS default; replaced with the tick ruler + glyph severities.
- Avoided card grids, all-caps eyebrows, monospace labels for data.
