// GET /api/page?url=…  → facts for one page.
import { fetchFollow, json } from "../../lib/net.mjs";
import { extractPage } from "../../lib/extract.mjs";

export default async (req) => {
  const target = new URL(req.url).searchParams.get("url");
  if (!target) return json({ error: "missing url" }, 400);
  let res;
  try {
    res = await fetchFollow(target, { timeout: 15000 });
  } catch (e) {
    return json({ url: target, status: 0, error: e.message });
  }
  const out = {
    url: target,
    finalUrl: res.url,
    status: res.status,
    error: res.error || null,
    chain: res.chain,
    ttfb: res.ttfb ?? null,
    ms: res.ms,
    contentType: res.headers?.["content-type"] || null,
    compressed: !!res.headers?.["content-encoding"] || null,
  };
  if (res.body && /html/i.test(out.contentType || "html")) {
    try { Object.assign(out, extractPage(res.body, res.url, res.headers)); }
    catch (e) { out.parseError = e.message; }
  }
  return json(out);
};

export const config = { path: "/api/page" };
