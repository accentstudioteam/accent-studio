// The morning email: yesterday's visits to the public site, to the studio inbox. Called by the cron, or by an admin to test it.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { button, esc, INBOX, p, send, shell, SITE, tile } from "./mail.ts";
import { digest, type Visit } from "./compose.ts";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const secret = Deno.env.get("NOTIFY_SECRET");
  let allowed = !!secret && req.headers.get("x-notify-key") === secret;
  const auth = req.headers.get("Authorization");
  if (!allowed && auth) {
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data } = await caller.rpc("is_admin");
    allowed = data === true;
  }
  if (!allowed) return json({ error: "forbidden" }, 403);

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const day = new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const { data, error } = await createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!).rpc("site_visits_on", { p_day: day });
  if (error) return json({ error: error.message }, 500);
  const d = digest(data as Visit[], day);
  const inner = p(esc(d.summary)) + (d.countries ? tile("Countries", esc(d.countries)) : "") +
    d.shown.map((v) => tile(esc(v.head), v.body.map(esc).join("<br>"))).join("") +
    (d.more > 0 ? p(`The studio lists ${d.more} more.`) : "") + button(`${SITE}/studio`, "Open the studio");
  const text = [d.summary, d.countries && `Countries: ${d.countries}`, ...d.shown.flatMap((v) => ["", v.head, ...v.body]), d.more > 0 ? `\nThe studio lists ${d.more} more.` : "", `\n${SITE}/studio`].filter((x) => x !== false && x !== undefined).join("\n");
  const r = await send({ to: [INBOX], subject: d.subject, html: shell("Accent Studio · Visits", d.date, inner, "This counts only visitors who pressed Accept all. Countries come from the network and can be wrong when someone uses a VPN."), text });
  return json({ ok: r.ok, visits: (data as Visit[]).length, error: r.ok ? undefined : r.body.slice(0, 300) }, r.ok ? 200 : 502);
});
