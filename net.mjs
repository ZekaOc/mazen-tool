// Shared network helpers for the Netlify functions.
import dns from "node:dns/promises";
import net from "node:net";

export const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 MazenTool/1.0";

const allowPrivate = () => {
  try { return (globalThis.Netlify?.env?.get("ALLOW_PRIVATE") ?? process.env.ALLOW_PRIVATE) === "1"; }
  catch { return process.env.ALLOW_PRIVATE === "1"; }
};

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  return v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v === "::";
}

export async function assertPublic(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only http and https URLs are supported");
  if (allowPrivate()) return;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("Private address");
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error("Private address");
}

/** Fetch with manual redirects, a timeout and a body cap. Returns chain + final response data. */
export async function fetchFollow(url, { timeout = 12000, maxBytes = 3_000_000, method = "GET", maxHops = 6, accept } = {}) {
  const chain = [];
  let current = url;
  const started = Date.now();
  let ttfb = null;
  for (let hop = 0; hop <= maxHops; hop++) {
    await assertPublic(current);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    let res;
    try {
      res = await fetch(current, {
        method,
        redirect: "manual",
        signal: ctrl.signal,
        headers: {
          "user-agent": UA,
          accept: accept || "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": "ar,en;q=0.8",
        },
      });
    } catch (e) {
      clearTimeout(timer);
      return { ok: false, error: e.name === "AbortError" ? "timeout" : (e.cause?.code || e.message), chain, url: current, status: 0, ms: Date.now() - started };
    }
    if (ttfb === null) ttfb = Date.now() - started;
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      chain.push({ url: current, status: res.status });
      clearTimeout(timer);
      try { await res.body?.cancel(); } catch {}
      current = new URL(loc, current).href;
      continue;
    }
    let body = "";
    let bytes = 0;
    if (method !== "HEAD" && res.body) {
      const reader = res.body.getReader();
      const chunks = [];
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.length;
          if (bytes <= maxBytes) chunks.push(value);
          else { try { await reader.cancel(); } catch {} break; }
        }
      } catch (e) {
        clearTimeout(timer);
        return { ok: false, error: e.name === "AbortError" ? "timeout" : e.message, chain, url: current, status: res.status, ms: Date.now() - started };
      }
      body = decode(Buffer.concat(chunks.map((c) => Buffer.from(c))), res.headers.get("content-type"));
    }
    clearTimeout(timer);
    return {
      ok: res.ok, status: res.status, url: current, chain, body, bytes,
      headers: Object.fromEntries(res.headers), ttfb, ms: Date.now() - started,
    };
  }
  return { ok: false, error: "too_many_redirects", chain, url: current, status: 0, ms: Date.now() - started };
}

function decode(buf, ctype) {
  let cs = /charset=([\w-]+)/i.exec(ctype || "")?.[1];
  if (!cs) cs = /<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString("latin1"))?.[1];
  try { return new TextDecoder((cs || "utf-8").toLowerCase()).decode(buf); }
  catch { return new TextDecoder("utf-8").decode(buf); }
}

export function normalizeInput(raw) {
  let s = String(raw || "").trim();
  if (!s) throw new Error("Enter a domain");
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  const u = new URL(s);
  u.hash = "";
  return u;
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
