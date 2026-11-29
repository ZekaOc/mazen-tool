// POST /api/linkcheck  {urls:[…]} → status of each (max 40 per call).
import { fetchFollow, json } from "../../lib/net.mjs";

export default async (req) => {
  let urls = [];
  try { urls = ((await req.json()).urls || []).slice(0, 40); } catch {}
  const out = {};
  const queue = [...urls];
  const worker = async () => {
    while (queue.length) {
      const u = queue.shift();
      try {
        const r = await fetchFollow(u, { timeout: 9000, maxBytes: 1024 });
        out[u] = { status: r.status, final: r.url, hops: r.chain.length, error: r.error || null };
      } catch (e) {
        out[u] = { status: 0, error: e.message };
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return json(out);
};

export const config = { path: "/api/linkcheck", method: ["POST"] };
