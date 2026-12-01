// Cloudflare Pages Function: GET /api/fetch?url=…
// A thin pass-through proxy so the browser can read other sites (browsers block that directly).
// It follows redirects by hand to record the chain, then streams the final body untouched.
// All parsing happens in the visitor's browser, which keeps this function within the free CPU limit.
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 MazenTool/1.0";

function blocked(u) {
  if (!/^https?:$/.test(u.protocol)) return true;
  const h = u.hostname.toLowerCase();
  return h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === "[::1]";
}

export async function onRequestGet({ request, env }) {
  const params = new URL(request.url).searchParams;
  let current;
  try { current = new URL(params.get("url")); } catch { return new Response("bad url", { status: 400 }); }
  const accept = params.get("accept") || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
  const chain = [];
  const started = Date.now();
  let ttfb = null;
  for (let hop = 0; hop <= 6; hop++) {
    if (env?.ALLOW_PRIVATE !== "1" && blocked(current)) return meta(new Response(null), { status: 0, error: "blocked", final: current.href, chain, started, ttfb });
    let res;
    try {
      res = await fetch(current.href, {
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
        headers: { "user-agent": UA, accept, "accept-language": "ar,en;q=0.8" },
      });
    } catch (e) {
      return meta(new Response(null), { status: 0, error: e.name === "TimeoutError" ? "timeout" : String(e.message || e).slice(0, 80), final: current.href, chain, started, ttfb });
    }
    if (ttfb === null) ttfb = Date.now() - started;
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      chain.push({ url: current.href, status: res.status });
      try { await res.body?.cancel(); } catch {}
      current = new URL(loc, current);
      continue;
    }
    return meta(new Response(res.body), {
      status: res.status, final: current.href, chain, started, ttfb,
      ctype: res.headers.get("content-type"), robots: res.headers.get("x-robots-tag"),
      encoded: res.headers.get("content-encoding"), hsts: res.headers.get("strict-transport-security"),
      server: res.headers.get("server"), size: res.headers.get("content-length"),
      sec: {
        csp: !!res.headers.get("content-security-policy"), xfo: !!res.headers.get("x-frame-options"),
        xcto: !!res.headers.get("x-content-type-options"), referrer: !!res.headers.get("referrer-policy"),
        permissions: !!res.headers.get("permissions-policy"),
      },
    });
  }
  return meta(new Response(null), { status: 0, error: "too_many_redirects", final: current.href, chain, started, ttfb });
}

function meta(res, m) {
  const h = new Headers({ "content-type": "application/octet-stream", "cache-control": "no-store" });
  h.set("x-mt", encodeURIComponent(JSON.stringify({
    status: m.status, error: m.error || null, final: m.final, chain: m.chain, ttfb: m.ttfb, ms: Date.now() - m.started,
    ctype: m.ctype || null, robots: m.robots || null, encoded: m.encoded || null, hsts: m.hsts || null, server: m.server || null,
    size: m.size ? Number(m.size) : null, sec: m.sec || null,
  })));
  return new Response(res.body, { status: 200, headers: h });
}
