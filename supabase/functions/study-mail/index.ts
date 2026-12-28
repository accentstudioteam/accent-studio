// Emails for the Pidgin voice study. A job calls "sweep" every 15 minutes with the notify key; admins can call
// "test" (send every kind to a test address) and "preview" (the HTML, nothing sent). Every send is logged in
// study_emails. While emails_open is false the server refuses any address that is not on the test list.
// Links in emails are fresh: a study link, or a bank link that opens only the bank screens and dies after 7 days.
// No email ever carries a full account number.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { button, esc, p, send, shell, tile, SITE } from "./mail.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, x-notify-key" } });

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function newToken(): string {
  const b = new Uint8Array(32); crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function studySetting<T>(k: string): Promise<T | null> { const { data } = await db.from("study_config").select("value").eq("key", k).maybeSingle(); return (data?.value as T) ?? null; }
const nairaText = (n: number) => `${Math.round(n).toLocaleString("en-NG")} naira`;
const minutesText = (s: number) => { const n = Math.max(0, Math.round(s)); const m = Math.floor(n / 60), r = n % 60; return m === 0 ? `${r} seconds` : `${m} minute${m === 1 ? "" : "s"}${r ? ` ${r} seconds` : ""}`; };
const dayText = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** A fresh personal link. Study links do not expire; bank links die after 7 days and open only the bank screens. */
async function freshLink(participant: string, purpose: "study" | "bank"): Promise<string> {
  const token = newToken();
  await db.rpc("study_link_add", { p_participant: participant, p_hash: await sha256(token), p_purpose: purpose, p_expires: purpose === "bank" ? new Date(Date.now() + 7 * 86400_000).toISOString() : null });
  return `${SITE}/voice-study#${token}`;
}

interface Person { id: string; code: string; link_type: string; is_test: boolean; stage: string; email: string | null; application_id: string | null }
async function emailOf(x: Person): Promise<string | null> {
  if (x.email) return x.email.toLowerCase();
  if (!x.application_id) return null;
  const { data } = await db.from("applications").select("email").eq("id", x.application_id).maybeSingle();
  return data?.email?.toLowerCase() ?? null;
}
async function allowed(email: string): Promise<boolean> {
  if ((await studySetting<boolean>("emails_open")) === true) return true;
  const list = ((await studySetting<string[]>("test_emails")) ?? []).map((s) => String(s).toLowerCase());
  return list.includes(email.toLowerCase());
}

// ---------------------------------------------------------------- the five emails
/** The consent text as simple email HTML: headings, paragraphs, bullets and tables, the words untouched. */
function formHtml(md: string): string {
  const out: string[] = []; const lines = md.replace(/\r\n/g, "\n").split("\n"); let i = 0;
  const inline = (s: string) => esc(s).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/☐/g, "&#9744;");
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const h = l.match(/^(#{1,3}) (.*)$/);
    if (h) { out.push(h[1].length === 1 ? `<h2 style="font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:1.25;margin:0 0 10px;color:#0D0B08">${inline(h[2])}</h2>` : `<h3 style="font-family:Arial,Helvetica,sans-serif;font-size:17px;line-height:1.3;margin:16px 0 6px;color:#0D0B08">${inline(h[2])}</h3>`); i++; continue; }
    if (l.startsWith("- ")) { const items: string[] = []; while (i < lines.length && lines[i].startsWith("- ")) { items.push(`<li>${inline(lines[i].slice(2))}</li>`); i++; } out.push(`<ul style="margin:6px 0 10px 18px;padding:0">${items.join("")}</ul>`); continue; }
    if (l.startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].startsWith("|")) { const cells = lines[i].trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim()); if (!cells.every((c) => /^-+$/.test(c))) rows.push(`<tr>${cells.map((c) => `<td style="border:1px solid #d7ddd4;padding:6px 8px;vertical-align:top">${inline(c)}</td>`).join("")}</tr>`); i++; }
      out.push(`<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%;font-size:14px;margin:6px 0 10px">${rows.join("")}</table>`); continue;
    }
    const buf = [l]; i++; while (i < lines.length && lines[i].trim() && !/^(#|- |\|)/.test(lines[i])) { buf.push(lines[i]); i++; }
    out.push(p(inline(buf.join(" "))));
  }
  return out.join("");
}
type Kind = "consent_copy" | "confirm_1h" | "confirm_24h" | "confirm_72h" | "ended_early" | "correct_details" | "receipt";
interface Facts { code: string; minutes: number; naira: number; bankName: string | null; last4: string | null; reason: string | null; reference: string | null; paidAt: string | null; consentAt: string | null; answers: Record<string, unknown>; name: string | null; formText: string; formVersion: string; studyLink: string; bankLink: string; test: boolean }

function build(kind: Kind, f: Facts): { subject: string; html: string } {
  const test = f.test ? "TEST. " : "";
  const foot = `You are getting this because you joined the Nigerian Pidgin voice study. Study number ${esc(f.code)}.`;
  const yesno = (k: string) => (f.answers[k] === "yes" ? "Yes" : f.answers[k] === "no" ? "No" : "Not answered");
  switch (kind) {
    case "consent_copy":
      return { subject: `${test}Your copy of the consent form`, html: shell("Pidgin voice study", "Your copy of the consent form", [
        p(`Thank you for agreeing to take part${f.consentAt ? ` on ${esc(dayText(f.consentAt))}` : ""}. This is the form you accepted, for your records.`),
        tile("Your answers", `Name given: ${esc(f.name ?? "")}<br>Licensing to companies: ${yesno("licensing")}<br>Short clips in public: ${yesno("clips")}<br>Form version: ${esc(f.formVersion)}`),
        p(`Your study link is below. Keep this email: the link lets you withdraw at any time.`),
        button(f.studyLink, "Open my study link"),
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:2px solid #0D0B08;padding:14px 0 0;font-size:0;line-height:0">&nbsp;</td></tr></table>`, formHtml(f.formText),
      ].join(""), foot) };
    case "confirm_1h": case "confirm_24h": case "confirm_72h":
      return { subject: `${test}Please confirm where to send your ${nairaText(f.naira)}`, html: shell("Pidgin voice study", "Where should we send your payment?", [
        p(`You and your partner were connected for ${esc(minutesText(f.minutes))}. We will pay ${esc(nairaText(f.naira))}.`),
        p(f.bankName && f.last4 ? `We have your bank details: ${esc(f.bankName)}, account number ending ${esc(f.last4)}. Please confirm they are right, or change them.` : `We do not have your bank details yet. Please add them so we can pay you.`),
        button(f.bankLink, f.bankName ? "Confirm or change the details" : "Add my bank details"),
        p(`This link works for 7 days. We never ask for a PIN, a password, a BVN or a card number.`),
        kind === "confirm_72h" ? p(`This is our last reminder. If we do not hear from you, your payment waits until you confirm.`) : "",
      ].join(""), foot) };
    case "ended_early":
      return { subject: `${test}Your call ended early`, html: shell("Pidgin voice study", "Your call ended early", [
        p(`Your call stopped before the full 10 minutes. We recorded ${esc(minutesText(f.minutes))} with your partner, which is ${esc(nairaText(f.naira))} so far.`),
        p(`You can come back this evening with your study link and we will find you a new partner for the remaining time. Or confirm your bank details now and we pay you for the minutes recorded.`),
        button(f.studyLink, "Find a new partner"), button(f.bankLink, "Confirm my details and finish"),
      ].join(""), foot) };
    case "correct_details":
      return { subject: `${test}We could not send your payment`, html: shell("Pidgin voice study", "We could not send your payment", [
        p(`We tried to send ${esc(nairaText(f.naira))} to ${esc(f.bankName ?? "your bank")}, account number ending ${esc(f.last4 ?? "")}, and the transfer failed.`),
        f.reason ? p(`The bank said: ${esc(f.reason)}`) : "",
        p(`Please check the details and correct them. We will send the money again within 24 hours.`),
        button(f.bankLink, "Correct my bank details"),
        p(`This link works for 7 days. We never ask for a PIN, a password, a BVN or a card number.`),
      ].join(""), foot) };
    case "receipt":
      return { subject: `${test}We have sent your payment`, html: shell("Pidgin voice study", "We have sent your payment", [
        p(`Thank you for taking part. Here is your receipt.`),
        tile("Amount", esc(nairaText(f.naira))), tile("Sent to", `${esc(f.bankName ?? "")}, account ending ${esc(f.last4 ?? "")}`), tile("Reference", esc(f.reference ?? "")), tile("Date", esc(f.paidAt ? dayText(f.paidAt) : "")), tile("For", `${esc(minutesText(f.minutes))} of recording`),
        p(`If the money has not arrived within two working days, reply to this email.`),
      ].join(""), foot) };
  }
}

async function factsFor(x: Person, links = true): Promise<Facts> {
  const { data: st } = await db.rpc("study_state", { p_participant: x.id });
  const s = (st ?? {}) as { connected_seconds?: number; naira?: number; bank?: { bank_name: string; last4: string } | null; consent?: { at: string; answers: Record<string, unknown>; full_name: string | null } | null; form?: { text: string; version: string } | null };
  const { data: pay } = await db.from("study_payments").select("naira, decided_naira, reference, paid_at, hold_reason").eq("participant_id", x.id).maybeSingle();
  return {
    code: x.code, minutes: Number(s.connected_seconds ?? 0), naira: Number(pay?.decided_naira ?? pay?.naira ?? s.naira ?? 0),
    bankName: s.bank?.bank_name ?? null, last4: s.bank?.last4 ?? null, reason: pay?.hold_reason ?? null, reference: pay?.reference ?? null, paidAt: pay?.paid_at ?? null,
    consentAt: s.consent?.at ?? null, answers: s.consent?.answers ?? {}, name: s.consent?.full_name ?? null, formText: s.form?.text ?? "", formVersion: s.form?.version ?? "",
    studyLink: links ? await freshLink(x.id, "study") : `${SITE}/voice-study#example`, bankLink: links ? await freshLink(x.id, "bank") : `${SITE}/voice-study#example`, test: x.is_test,
  };
}

async function deliver(x: Person, kind: Kind, f: Facts): Promise<string> {
  const to = await emailOf(x);
  if (!to) { await db.from("study_emails").insert({ participant_id: x.id, kind, to_email: "", subject: kind, status: "no_email" }); return "no_email"; }
  const { subject, html } = build(kind, f);
  if (!(await allowed(to))) { await db.from("study_emails").insert({ participant_id: x.id, kind, to_email: to, subject, status: "refused", detail: "not on the test list" }); return "refused"; }
  const r = await send({ to, subject, html });
  await db.from("study_emails").insert({ participant_id: x.id, kind, to_email: to, subject, status: r.ok ? "sent" : "failed", detail: r.ok ? null : r.body.slice(0, 300) });
  return r.ok ? "sent" : "failed";
}
async function already(x: Person, kind: Kind, after?: string | null): Promise<boolean> {
  let q = db.from("study_emails").select("id").eq("participant_id", x.id).eq("kind", kind).in("status", ["sent", "refused", "no_email"]).limit(1);
  if (after) q = q.gte("sent_at", after);
  const { data } = await q;
  return (data ?? []).length > 0;
}

/** Who is due what, from the study tables. */
async function sweep(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const bump = (k: string) => { out[k] = (out[k] ?? 0) + 1; };
  const { data: people } = await db.from("study_participants").select("id, code, link_type, is_test, stage, email, application_id").neq("link_type", "host");
  for (const x of (people ?? []) as Person[]) {
    const { data: cons } = await db.from("study_consents").select("at").eq("participant_id", x.id).eq("kind", "consent").order("at", { ascending: false }).limit(1);
    if (cons?.length && !(await already(x, "consent_copy"))) bump(await deliver(x, "consent_copy", await factsFor(x)));
    if (!["finished", "stopped_early", "withdrawn"].includes(x.stage)) continue;
    const { data: calls } = await db.from("study_calls").select("ended_at, status, end_reason").or(`a_id.eq.${x.id},b_id.eq.${x.id}`).order("created_at", { ascending: false }).limit(1);
    const last = calls?.[0]; const endedAt = last?.ended_at ? new Date(last.ended_at).getTime() : null;
    const { data: bank } = await db.from("study_bank_details").select("confirmed_at").eq("participant_id", x.id).maybeSingle();
    if (endedAt && !bank?.confirmed_at) {
      const age = Date.now() - endedAt;
      for (const [kind, ms] of [["confirm_1h", 3600_000], ["confirm_24h", 86400_000], ["confirm_72h", 3 * 86400_000]] as [Kind, number][]) {
        if (age >= ms && !(await already(x, kind))) { bump(await deliver(x, kind, await factsFor(x))); break; }
      }
    }
    if (x.stage === "stopped_early" && endedAt && Date.now() - endedAt >= 30 * 60_000 && last?.status !== "open" && !(await already(x, "ended_early"))) bump(await deliver(x, "ended_early", await factsFor(x)));
    const { data: pay } = await db.from("study_payments").select("status, failed_at, paid_at").eq("participant_id", x.id).maybeSingle();
    if (pay?.status === "failed" && pay.failed_at && !(await already(x, "correct_details", pay.failed_at))) bump(await deliver(x, "correct_details", await factsFor(x)));
    if (pay?.status === "paid" && pay.paid_at && !(await already(x, "receipt", pay.paid_at))) bump(await deliver(x, "receipt", await factsFor(x)));
  }
  return out;
}

const KINDS: Kind[] = ["consent_copy", "confirm_24h", "ended_early", "correct_details", "receipt"];
function sampleFacts(formText: string, formVersion: string): Facts {
  return { code: "PS-0000", minutes: 598, naira: 5000, bankName: "GTBank", last4: "6789", reason: "Account name does not match", reference: "TRF-TEST-0001", paidAt: new Date().toISOString(), consentAt: new Date().toISOString(), answers: { licensing: "yes", clips: "no" }, name: "Test Person", formText, formVersion, studyLink: `${SITE}/voice-study#example-link`, bankLink: `${SITE}/voice-study#example-bank-link`, test: true };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return json(null, 204);
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const secret = Deno.env.get("NOTIFY_SECRET");
  let allowedCall = !!secret && req.headers.get("x-notify-key") === secret;
  if (!allowedCall && req.headers.get("authorization")) {
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("authorization")! } } });
    const { data } = await caller.rpc("is_admin");
    allowedCall = data === true;
  }
  if (!allowedCall) return json({ error: "forbidden" }, 403);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty body is fine for a sweep */ }
  const action = String(body.action ?? "sweep");
  try {
    if (action === "sweep") return json({ ok: true, sent: await sweep() });
    const { data: form } = await db.from("study_consent_versions").select("text, version").eq("active", true).maybeSingle();
    if (action === "preview") {
      const f = sampleFacts(form?.text ?? "", form?.version ?? "");
      return json({ ok: true, emails: Object.fromEntries(KINDS.map((k) => [k, build(k, f)])) });
    }
    if (action === "test") {
      const to = String(body.to ?? "").toLowerCase();
      if (!to || !(await allowed(to))) return json({ error: "not_on_test_list" }, 403);
      const f = sampleFacts(form?.text ?? "", form?.version ?? "");
      const results: Record<string, string> = {};
      for (const k of KINDS) { const { subject, html } = build(k, f); const r = await send({ to, subject, html }); results[k] = r.ok ? "sent" : `failed ${r.status} ${r.body.slice(0, 120)}`; await db.from("study_emails").insert({ participant_id: null, kind: k, to_email: to, subject, status: r.ok ? "sent" : "failed", detail: "test send" }); }
      return json({ ok: true, results });
    }
    return json({ error: "action" }, 400);
  } catch (e) {
    console.error(action, e instanceof Error ? e.message : e);
    return json({ error: "server" }, 500);
  }
});
