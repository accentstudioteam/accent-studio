// Passes a page view on to the collector with the visitor's country, which only the site's host knows.
// The IP address is not read, passed on or stored.
export const config = { runtime: "edge" };

const COLLECTOR = "https://uazcoxinsnkjjogfovlg.supabase.co/functions/v1/visit";
const ORIGINS = ["https://accentstudio.io", "https://www.accentstudio.io"];

export default async function handler(req) {
  const origin = req.headers.get("origin") ?? "";
  if (req.method !== "POST" || !ORIGINS.includes(origin)) return new Response(null, { status: 403 });
  const body = await req.text();
  if (!body || body.length > 6000) return new Response(null, { status: 400 });
  const r = await fetch(COLLECTOR, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain", Origin: origin,
      "User-Agent": req.headers.get("user-agent") ?? "",
      "X-Vercel-IP-Country": req.headers.get("x-vercel-ip-country") ?? "",
    },
    body,
  });
  return new Response(null, { status: r.status });
}
