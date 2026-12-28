// The privacy form at /privacy-request. Public, no sign-in (verify_jwt off).
//   create:  stores the request and emails a confirmation link to the address given
//   confirm: the link was pressed; a copy or a deletion for someone without an account completes here,
//            everything else waits for an admin in the studio and the inbox is told
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { button, esc, INBOX, p, send, shell, SITE, tile } from "./mail.ts";
import { copyMail, deletedMail, FORM, type Held, type Kind, reviewMail, verifyMail } from "./compose.ts";

const ORIGINS = ["https://accentstudio.io", "https://www.accentstudio.io"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Mail = { subject: string; title: string; lines: string[]; blocks?: [string, string[]][]; button?: [string, string]; footnote?: string };

async function post(to: string, m: Mail) {
  const inner = m.lines.map((l) => p(esc(l))).join("") +
    (m.blocks ?? []).map(([label, lines]) => tile(esc(label), lines.map(esc).join("<br>"))).join("") +
    (m.button ? button(m.button[0], m.button[1]) : "") + (m.footnote ? p(esc(m.footnote)) : "");
  const text = [m.title, "", ...m.lines, ...(m.blocks ?? []).flatMap(([label, lines]) => ["", label, ...lines]), m.button ? `\n${m.button[1]}: ${m.button[0]}` : "", m.footnote ?? ""].join("\n");
  const r = await send({ to: [to], subject: m.subject, html: shell("Accent Studio · Privacy", esc(m.title), inner, `You asked for this at ${FORM}. Reply to this email if something is wrong.`), text });
  if (!r.ok) console.error("mail", r.status, r.body);
  return r.ok;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (!ORIGINS.includes(origin)) return new Response(null, { status: 403 });
  const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "content-type", "Content-Type": "application/json", Vary: "Origin" };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "body" }, 400); }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  if (body.action === "create") {
    // the hidden field is filled only by scripts
    if (body.website) return json({ ok: true });
    const email = String(body.email ?? "").trim().toLowerCase().slice(0, 254);
    const kind = String(body.kind ?? "") as Kind;
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email) || !["copy", "delete", "other"].includes(kind)) return json({ error: "fields" }, 400);
    const { data: token, error } = await db.rpc("privacy_request_create", { p_email: email, p_kind: kind, p_message: String(body.message ?? "").slice(0, 2000) });
    if (error) return json({ error: "server" }, 500);
    // no token means too many today; the answer is the same so the form cannot be used to test addresses
    if (token) await post(email, verifyMail(kind, `${FORM}?confirm=${token}`));
    return json({ ok: true });
  }

  if (body.action === "confirm") {
    if (!UUID.test(String(body.token))) return json({ outcome: "unknown" });
    const { data: r, error } = await db.rpc("privacy_request_confirm", { p_token: body.token });
    if (error) return json({ error: "server" }, 500);
    if (r.error) return json({ outcome: r.error });
    const d = r.data as Held;
    const held = d.applications.length + d.bvb_registrations.length + d.lab_inquiries.length + d.invitations + (d.allowlisted ? 1 : 0) + (d.notice_sent ? 1 : 0);
    const finish = (status: string, outcome: string) => db.rpc("privacy_request_finish", { p_id: r.id, p_status: status, p_outcome: outcome });

    if (r.kind === "other" || d.account) {
      await finish("review", d.account ? "has a studio account" : "question");
      await post(r.email, reviewMail(r.kind));
      await post(INBOX, { subject: `Privacy request to handle: ${r.kind}`, title: "A privacy request needs a person",
        lines: [`${r.email} asked us to ${r.kind === "copy" ? "send a copy of their data" : r.kind === "delete" ? "delete their data" : "answer a question"}.`,
          d.account ? "The address has a studio account, so it was not handled automatically." : "", "The law gives one calendar month."].filter(Boolean),
        blocks: r.message ? [["Their message", [r.message]]] : [], button: [`${SITE}/studio`, "Open the studio"] });
      return json({ outcome: "review", kind: r.kind });
    }
    if (r.kind === "copy") {
      const urls = await Promise.all(d.applications.map(async (a) => {
        const path = a.sample_path as string | null;
        if (!path) return null;
        const { data } = await db.storage.from("applications").createSignedUrl(path, 7 * 86400);
        return data?.signedUrl ?? null;
      }));
      await post(r.email, copyMail(d, urls));
      await finish("done", held ? "copy sent" : "nothing held");
      return json({ outcome: "done", kind: "copy" });
    }
    const { data: e, error: e2 } = await db.rpc("privacy_request_erase", { p_id: r.id });
    if (e2 || !e) return json({ error: "server" }, 500);
    const paths = (e.paths as string[]).filter((x) => x);
    if (paths.length) { const { error: e3 } = await db.storage.from("applications").remove(paths); if (e3) console.error("storage", e3.message); }
    await post(r.email, deletedMail(e as Record<string, number>));
    if (!held) await finish("done", "nothing held");
    return json({ outcome: "done", kind: "delete" });
  }
  return json({ error: "action" }, 400);
});
