// Payment receipt: sends a branded email with the full receipt (rallies,
// times, amounts, disclaimer) after a payout is marked paid.
// Admin-only, called from the studio or manually.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { DEEP, esc, p, send, shell, tile } from "./mail.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

const MONO = "Consolas,'Courier New',monospace";
const TEXT = "Arial,Helvetica,sans-serif";
const INK = "#0D0B08";
const CREAM = "#F4EEE1";
const INK_BODY = "#4A4034";

function fmtDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
}

function fmtMins(secs: number): string {
  const m = Math.round(Number(secs) / 60);
  return m < 1 ? "<1 min" : `${m} min`;
}

function money(n: number | string): string {
  return "$" + Number(n).toFixed(2);
}

interface ReceiptLine {
  session_id: string;
  title: string;
  language: string;
  verified_seconds: number;
  base_rate_usd: number;
  quality_tier: string | null;
  multiplier: number;
  amount_usd: number;
  date: string;
}

interface Receipt {
  id: string;
  paid_at: string;
  amount_usd: number;
  rail: string;
  reference: string | null;
  rally_count: number;
  total_seconds: number;
  lines: ReceiptLine[];
  alias: string | null;
  speaker_id: string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const internalKey = req.headers.get("x-notify-key");
  const notifySecret = Deno.env.get("NOTIFY_SECRET");
  if (internalKey && notifySecret && internalKey === notifySecret) {
    // internal call, skip JWT check
  } else {
    const auth = req.headers.get("Authorization") ?? "";
    const url = Deno.env.get("SUPABASE_URL")!;
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: who } = await caller.auth.getUser();
    if (!who?.user) return json({ error: "sign in first" }, 401);
  }

  let body: { to?: string; payout_id?: string; contributor_id?: string } = {};
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }

  const to = (body.to ?? "").trim().toLowerCase();
  if (!to.includes("@")) return json({ error: "bad email" }, 400);
  const payoutId = body.payout_id;
  const contributorId = body.contributor_id;
  if (!payoutId || !contributorId) return json({ error: "payout_id and contributor_id required" }, 400);

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(url, serviceKey);

  const { data: receipt, error: rpcErr } = await admin.rpc("my_receipt", { pid: payoutId });
  if (rpcErr) {
    // my_receipt checks auth.uid() which won't work with service role, so query manually
  }

  // Build receipt from direct queries since my_receipt uses auth.uid()
  const { data: payout } = await admin.from("payouts").select("*").eq("id", payoutId).eq("contributor_id", contributorId).single();
  if (!payout || payout.status !== "paid") return json({ error: "payout not found or not paid" }, 404);

  const { data: contributor } = await admin.from("contributors").select("alias, speaker_id").eq("id", contributorId).single();
  if (!contributor) return json({ error: "contributor not found" }, 404);

  const { data: earnings } = await admin
    .from("earnings")
    .select("session_id, language, verified_seconds, base_rate_usd, quality_tier, multiplier, amount_usd, created_at")
    .eq("payout_id", payoutId)
    .order("created_at", { ascending: true });

  const lines: ReceiptLine[] = [];
  let totalSecs = 0;
  for (const e of earnings ?? []) {
    const { data: sess } = await admin.from("pp_sessions").select("card_id").eq("id", e.session_id).single();
    let title = "Rally";
    if (sess?.card_id) {
      const { data: card } = await admin.from("scenario_cards").select("title").eq("id", sess.card_id).single();
      if (card?.title) title = card.title;
    }
    lines.push({
      session_id: e.session_id,
      title,
      language: e.language,
      verified_seconds: e.verified_seconds,
      base_rate_usd: e.base_rate_usd,
      quality_tier: e.quality_tier,
      multiplier: e.multiplier,
      amount_usd: e.amount_usd,
      date: e.created_at,
    });
    totalSecs += Number(e.verified_seconds);
  }

  const r: Receipt = {
    id: payout.id,
    paid_at: payout.paid_at,
    amount_usd: payout.amount_usd,
    rail: payout.rail,
    reference: payout.reference,
    rally_count: lines.length,
    total_seconds: Math.round(totalSecs),
    lines,
    alias: contributor.alias,
    speaker_id: contributor.speaker_id,
  };

  const alias = r.alias ?? r.speaker_id;
  const hrs = (Number(r.total_seconds) / 3600).toFixed(2);
  const railLabel = r.rail === "ng_bank" ? "Nigerian bank transfer" : r.rail.replace(/_/g, " ");

  const rows = r.lines.map((l, i) =>
    `<tr style="border-top:1px solid ${CREAM}">
      <td style="padding:6px 8px;font-family:${TEXT};font-size:14px;color:${INK_BODY}">${i + 1}</td>
      <td style="padding:6px 8px;font-family:${TEXT};font-size:14px;color:${INK};font-weight:600">${esc(l.title)}</td>
      <td style="padding:6px 8px;font-family:${MONO};font-size:14px;color:${INK_BODY};text-align:right">${fmtMins(l.verified_seconds)}</td>
      <td style="padding:6px 8px;font-family:${MONO};font-size:14px;color:${INK_BODY};text-align:right">${money(l.amount_usd)}</td>
    </tr>`
  ).join("");

  const rallyTable = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;border:2px solid ${INK}">
    <thead><tr>
      <th style="background:${INK};color:#FBF8F1;padding:6px 8px;text-align:left;font-family:${MONO};font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase">#</th>
      <th style="background:${INK};color:#FBF8F1;padding:6px 8px;text-align:left;font-family:${MONO};font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase">Rally</th>
      <th style="background:${INK};color:#FBF8F1;padding:6px 8px;text-align:right;font-family:${MONO};font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase">Time</th>
      <th style="background:${INK};color:#FBF8F1;padding:6px 8px;text-align:right;font-family:${MONO};font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase">Amount</th>
    </tr></thead>
    <tbody>${rows}
      <tr style="border-top:2px solid ${INK};background:${CREAM}">
        <td colspan="2" style="padding:6px 8px;font-family:${MONO};font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${INK}">Total &middot; ${r.rally_count} rallies</td>
        <td style="padding:6px 8px;font-family:${MONO};font-weight:700;color:${INK};text-align:right">${hrs} h</td>
        <td style="padding:6px 8px;font-family:${MONO};font-weight:700;color:${INK};text-align:right">${money(r.amount_usd)}</td>
      </tr>
    </tbody>
  </table>`;

  const inner = `
    ${p(`Hi <b>${esc(alias)}</b>, your payment of <b>${esc(money(r.amount_usd))}</b> has been confirmed. Here is your receipt.`)}
    ${tile("Payment summary", `
      <div style="font-size:15px;line-height:1.8">
        <b>Amount:</b> ${esc(money(r.amount_usd))}<br>
        <b>Method:</b> ${esc(railLabel)}${r.reference ? `<br><b>Reference:</b> <span style="font-family:${MONO}">${esc(r.reference)}</span>` : ""}<br>
        <b>Date:</b> ${esc(fmtDate(r.paid_at))}<br>
        <b>Rallies:</b> ${r.rally_count}<br>
        <b>Total recorded time:</b> ${hrs} hours
      </div>
    `)}
    <div style="font-family:${MONO};font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#6E6354;margin:0 0 6px">Rallies covered by this payment</div>
    ${rallyTable}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="10" style="height:10px;font-size:0;line-height:0">&nbsp;</td></tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate"><tr>
      <td bgcolor="${CREAM}" style="background:${CREAM};border:2px solid ${INK};padding:12px 14px">
        <div style="font-family:${MONO};font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#6E6354;margin:0 0 5px">About your recordings</div>
        <div style="font-family:${TEXT};font-size:13px;line-height:1.55;color:${INK_BODY}">This payment confirms that the recordings listed above have been licensed. Under clause 6 of the Contributor Agreement you signed, these recordings may be included in deliveries to buyers. If you later withdraw your consent, no new deliveries will include your recordings, but deliveries already made remain covered by that clause. You may withdraw at any time from Settings in the app or by emailing <a href="mailto:privacy@accentstudio.io" style="color:${DEEP}">privacy@accentstudio.io</a>.</div>
      </td></tr></table>
    ${p("You can also view this receipt any time by opening <b>Money</b> in the app and tapping the payout.")}`;

  const textLines = [
    `Hi ${alias},`,
    "",
    `Your payment of ${money(r.amount_usd)} has been confirmed. Here is your receipt.`,
    "",
    "Payment summary:",
    `  Amount: ${money(r.amount_usd)}`,
    `  Method: ${railLabel}`,
    ...(r.reference ? [`  Reference: ${r.reference}`] : []),
    `  Date: ${fmtDate(r.paid_at)}`,
    `  Rallies: ${r.rally_count}`,
    `  Total recorded time: ${hrs} hours`,
    "",
    "Rallies covered:",
    ...r.lines.map((l, i) => `  ${i + 1}. ${l.title} — ${fmtMins(l.verified_seconds)} — ${money(l.amount_usd)}`),
    `  Total: ${r.rally_count} rallies, ${hrs} h, ${money(r.amount_usd)}`,
    "",
    "About your recordings:",
    "This payment confirms that the recordings listed above have been licensed.",
    "Under clause 6 of the Contributor Agreement you signed, these recordings",
    "may be included in deliveries to buyers. If you later withdraw your consent,",
    "no new deliveries will include your recordings, but deliveries already made",
    "remain covered by that clause. You may withdraw at any time from Settings",
    "in the app or by emailing privacy@accentstudio.io.",
    "",
    "You can also view this receipt any time by opening Money in the app and tapping the payout.",
  ].join("\n");

  const mail = await send({
    to: [to],
    subject: `Receipt: ${money(r.amount_usd)} paid — Accent Studio`,
    html: shell(
      "Accent Studio · payment receipt",
      `${money(r.amount_usd)} paid.`,
      inner,
      `You’re receiving this because you are a contributor at Accent Studio. Questions? Reply to this email.`,
    ),
    text: textLines,
  });
  if (!mail.ok) console.error("receipt mail failed", mail.status, mail.body);

  return json({ sent: mail.ok, to, alias, payout_id: r.id, amount_usd: money(r.amount_usd) });
});
