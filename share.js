// Cloudflare Pages Function: /api/share
// POST stores a gzipped report in KV and returns its id; GET ?id= returns it.
// Needs a KV namespace bound as SHARE (Settings → Bindings). Links expire after 90 days.
const TTL = 60 * 60 * 24 * 90;
const MAX = 20 * 1024 * 1024;

export async function onRequestPost({ request, env }) {
  if (!env.SHARE) return new Response("share not configured", { status: 501 });
  const body = await request.arrayBuffer();
  if (!body.byteLength || body.byteLength > MAX) return new Response("too large", { status: 413 });
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await env.SHARE.put(id, body, { expirationTtl: TTL });
  return Response.json({ id });
}

export async function onRequestGet({ request, env }) {
  if (!env.SHARE) return new Response("share not configured", { status: 501 });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^[a-f0-9]{16}$/.test(id)) return new Response("bad id", { status: 400 });
  const data = await env.SHARE.get(id, "arrayBuffer");
  if (!data) return new Response("not found", { status: 404 });
  return new Response(data, { headers: { "content-type": "application/octet-stream", "cache-control": "private, max-age=300" } });
}
