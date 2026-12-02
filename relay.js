// relay.js: the backup fetcher for Mazen Tool, for sites whose host blocks Cloudflare's servers.
// Runs on Deno Deploy (dash.deno.com → New Playground → paste this file → Save & Deploy).
// Set the environment variable RELAY_KEY on Deno Deploy to the same value as RELAY_KEY on Cloudflare,
// so only the tool can use it.
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 MazenTool/1.0";

function blocked(u) {
  if (!/^https?:$/.test(u.protocol)) return true;
  const h = u.hostname.toLowerCase();
  return h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === "[::1]";
}

// Some hosts (SiteGround is the known one) refuse requests that come from Cloudflare's servers:
// Cloudflare then answers with its own short "error code: 502" (or 520-530) instead of the page.
// When that happens and FALLBACK_FETCH is set, the same request is sent through relay.js running
// on another provider, so the analysis still works. Without a relay the tool says the host blocked it.
const edgeRefused = (res) => (res.status === 502 || (res.status >= 520 && res.status <= 530)) &&
  /cloudflare/i.test(res.headers.get("server") || "") && !res.headers.get("location");

async function onRequestGet({ request, env }) {
  const params = new URL(request.url).searchParams;
  if (env?.FALLBACK_FETCH && params.get("via") !== "relay") {
    const first = await handle(params, env);
    if (!first.refused) return first.response;
    try { await first.response.body?.cancel(); } catch {}
    try {
      const r = await fetch(env.FALLBACK_FETCH + "?" + params.toString(), { headers: { "x-relay-key": env.RELAY_KEY || "" }, signal: AbortSignal.timeout(25000) });
      if (r.headers.get("x-mt")) return new Response(r.body, { status: 200, headers: r.headers });
    } catch {}
    return first.blocked;
  }
  const out = await handle(params, env);
  return out.refused ? out.blocked : out.response;
}

async function handle(params, env) {
  let current;
  try { current = new URL(params.get("url")); } catch { return { response: new Response("bad url", { status: 400 }) }; }
  const accept = params.get("accept") || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
  const chain = [];
  const started = Date.now();
  let ttfb = null;
  for (let hop = 0; hop <= 6; hop++) {
    if (env?.ALLOW_PRIVATE !== "1" && blocked(current)) return wrap(new Response(null), { status: 0, error: "blocked", final: current.href, chain, started, ttfb });
    let res;
    try {
      res = await fetch(current.href, {
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
        headers: { "user-agent": UA, accept, "accept-language": "ar,en;q=0.8" },
      });
    } catch (e) {
      return wrap(new Response(null), { status: 0, error: e.name === "TimeoutError" ? "timeout" : String(e.message || e).slice(0, 80), final: current.href, chain, started, ttfb });
    }
    if (ttfb === null) ttfb = Date.now() - started;
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      chain.push({ url: current.href, status: res.status });
      try { await res.body?.cancel(); } catch {}
      current = new URL(loc, current);
      continue;
    }
    if (edgeRefused(res)) {
      try { await res.body?.cancel(); } catch {}
      return { refused: true, response: meta(new Response(null), { status: 0, error: "host_blocked", final: current.href, chain, started, ttfb }),
        blocked: meta(new Response(null), { status: 0, error: "host_blocked", final: current.href, chain, started, ttfb }) };
    }
    return wrap(new Response(res.body), {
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
  return wrap(new Response(null), { status: 0, error: "too_many_redirects", final: current.href, chain, started, ttfb });
}

const wrap = (res, m) => ({ response: meta(res, m) });

function meta(res, m) {
  const h = new Headers({ "content-type": "application/octet-stream", "cache-control": "no-store" });
  h.set("x-mt", encodeURIComponent(JSON.stringify({
    status: m.status, error: m.error || null, final: m.final, chain: m.chain, ttfb: m.ttfb, ms: Date.now() - m.started,
    ctype: m.ctype || null, robots: m.robots || null, encoded: m.encoded || null, hsts: m.hsts || null, server: m.server || null,
    size: m.size ? Number(m.size) : null, sec: m.sec || null,
  })));
  return new Response(res.body, { status: 200, headers: h });
}

Deno.serve((request) => {
  const key = Deno.env.get("RELAY_KEY");
  if (!key || request.headers.get("x-relay-key") !== key) return new Response("forbidden", { status: 403 });
  return onRequestGet({ request, env: {} });
});
