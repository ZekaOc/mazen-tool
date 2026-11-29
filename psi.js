// Cloudflare Pages Function: GET /api/psi?url=…&strategy=mobile|desktop&locale=ar|en
// Adds the PageSpeed key (kept server-side) and streams Google's answer back unparsed.
export async function onRequestGet({ request, env }) {
  const p = new URL(request.url).searchParams;
  const api = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
  api.searchParams.set("url", p.get("url") || "");
  api.searchParams.set("strategy", p.get("strategy") === "desktop" ? "desktop" : "mobile");
  api.searchParams.set("locale", p.get("locale") === "en" ? "en" : "ar");
  for (const c of ["performance", "accessibility", "best-practices", "seo"]) api.searchParams.append("category", c);
  if (env.PAGESPEED_API_KEY) api.searchParams.set("key", env.PAGESPEED_API_KEY);
  try {
    const r = await fetch(api, { signal: AbortSignal.timeout(58000) });
    return new Response(r.body, { status: r.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: { message: e.name === "TimeoutError" ? "timeout" : String(e.message || e) } }), { status: 504, headers: { "content-type": "application/json" } });
  }
}
