// Cloudflare Pages Function: POST /api/ai
// Writes title / meta description suggestions with Cloudflare Workers AI (free daily allowance).
// Needs a Workers AI binding named AI (Settings → Bindings).
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

export async function onRequestPost({ request, env }) {
  if (!env.AI) return new Response("ai not configured", { status: 501 });
  let body;
  try { body = await request.json(); } catch { return new Response("bad json", { status: 400 }); }
  const items = (body.items || []).slice(0, 8).map((x) => ({
    url: String(x.url || "").slice(0, 300), title: String(x.title || "").slice(0, 200), description: String(x.description || "").slice(0, 400),
    h1: String(x.h1 || "").slice(0, 200), keyword: String(x.keyword || "").slice(0, 80),
  }));
  if (!items.length) return Response.json({ items: [] });
  const system = `You are a senior SEO copywriter for the Saudi market. For each page write a new SEO title (45-60 characters) and meta description (130-155 characters).
Write in the same language as the page's current title and H1 (Modern Standard Arabic for Arabic pages). Put the target keyword near the start of the title. The description must be specific, persuasive and end with a light call to action. No emojis, no quotes, no brand-stuffing, no invented facts, prices or claims.
Reply with JSON only: {"items":[{"title":"...","description":"..."}]} with one entry per page, in the same order.`;
  const user = JSON.stringify(items);
  try {
    const out = await env.AI.run(MODEL, { messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: 1800, temperature: 0.4 });
    const text = typeof out?.response === "string" ? out.response : JSON.stringify(out?.response || "");
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const res = (json.items || []).slice(0, items.length).map((x) => ({ title: String(x.title || "").trim(), description: String(x.description || "").trim() }));
    return Response.json({ items: res });
  } catch (e) {
    return Response.json({ error: String(e.message || e).slice(0, 200) }, { status: 502 });
  }
}
