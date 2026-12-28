// Records a page view from the public site, for visitors who accepted it. Public, no sign-in (verify_jwt off).
// The IP address is never read or stored; the country is taken from the network's own header.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { cleanVisit, country, isId, ORIGINS } from "./clean.ts";

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (!ORIGINS.includes(origin)) return new Response(null, { status: 403 });
  const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "content-type", Vary: "Origin" };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  const text = req.method === "POST" ? await req.text() : "";
  if (!text || text.length > 6000) return new Response(null, { status: 400, headers });
  let body: Record<string, unknown>;
  try { body = JSON.parse(text); } catch { return new Response(null, { status: 400, headers }); }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  if (isId(body?.forget)) {
    const { error } = await db.rpc("site_visitor_forget", { p_visitor: body.forget });
    return new Response(null, { status: error ? 500 : 204, headers });
  }
  const v = cleanVisit(body, req.headers.get("user-agent") ?? "");
  if (!v) return new Response(null, { status: 400, headers });
  const { error } = await db.rpc("site_view_record", { p: v, p_country: country(req.headers) });
  if (error) console.error("site_view_record", error.message);
  return new Response(null, { status: error ? 500 : 204, headers });
});
