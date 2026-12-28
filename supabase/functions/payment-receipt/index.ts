// Payment receipt: sends a branded email with the full receipt (rallies,
// times, amounts, disclaimer) after a payout is marked paid.
// Attaches a printable branded HTML receipt the contributor can Save-as-PDF.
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
const DISPLAY = "'Bricolage Grotesque','Arial Black','Helvetica Neue',Helvetica,Arial,sans-serif";
const INK = "#0D0B08";
const CREAM = "#F4EEE1";
const PAPER = "#FBF8F1";
const GOLD = "#E0A24E";
const MINT = "#45E0A0";
const BODY_C = "#4A4034";
const MUTED = "#6E6354";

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

function receiptHtml(r: Receipt): string {
  const alias = r.alias ?? r.speaker_id;
  const hrs = (Number(r.total_seconds) / 3600).toFixed(2);
  const printed = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const railLabel = r.rail === "ng_bank" ? "Nigerian bank transfer" : r.rail.replace(/_/g, " ");

  const rows = r.lines
    .map(
      (l: ReceiptLine, i: number) => `
    <tr style="border-top:1px solid ${CREAM}">
      <td style="padding:8px 10px;font-size:14px;color:${BODY_C}">${i + 1}</td>
      <td style="padding:8px 10px;font-size:14px;color:${INK};font-weight:600">${esc(l.title)}</td>
      <td style="padding:8px 10px;font-size:14px;color:${BODY_C};text-align:right;font-family:${MONO}">${fmtMins(l.verified_seconds)}</td>
      <td style="padding:8px 10px;font-size:14px;color:${BODY_C};text-align:right;font-family:${MONO}">${money(l.amount_usd)}</td>
    </tr>`,
    )
    .join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><title>Receipt &middot; ${esc(money(r.amount_usd))}</title>
<style>
:root{color-scheme:light only}
*{box-sizing:border-box}
body{margin:0;background:${CREAM};color:${BODY_C};font:15px/1.55 ${TEXT};-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{max-width:640px;margin:0 auto;padding:32px 18px 48px}
.card{background:${PAPER};border:2px solid ${INK};box-shadow:5px 5px 0 ${INK};padding:26px}
.eyebrow{display:inline-block;background:${GOLD};border:2px solid ${INK};padding:5px 10px;font:700 11px/1.2 ${MONO};letter-spacing:2px;text-transform:uppercase;color:${INK}}
h1{margin:14px 0 6px;font:900 30px/1.1 ${DISPLAY};letter-spacing:-.7px;color:${INK}}
.lede{margin:0 0 20px;font-size:16px;line-height:1.6}
.tile{background:${CREAM};border:2px solid ${INK};padding:12px 14px;margin:0 0 10px;break-inside:avoid}
.lbl{font:700 10px/1.2 ${MONO};letter-spacing:1.6px;text-transform:uppercase;color:${MUTED};margin:0 0 5px}
.bd{font-size:15px;line-height:1.5}
.ink{color:${INK}}
.mono{font-family:${MONO};color:${INK}}
.muted{color:${MUTED};font-size:13px}
.tbl{width:100%;border-collapse:collapse;border:2px solid ${INK};margin:0 0 10px}
.tbl th{background:${INK};color:${PAPER};padding:8px 10px;text-align:left;font:700 11px/1.2 ${MONO};letter-spacing:1px;text-transform:uppercase}
.tbl th:nth-child(3),.tbl th:nth-child(4){text-align:right}
.disclaimer{background:${CREAM};border:2px solid ${INK};padding:14px;margin:14px 0 0;font-size:13px;line-height:1.55;color:${BODY_C}}
.disclaimer b{color:${INK}}
.foot{padding:20px 6px 0;font-size:12px;line-height:1.6;color:${MUTED}}
.foot a{color:${DEEP}}
.bar{display:flex;gap:10px;margin:0 0 16px}
.bar button{font:700 14px/1 ${TEXT};color:${INK};background:${MINT};border:2px solid ${INK};box-shadow:3px 3px 0 ${INK};padding:11px 16px;cursor:pointer}
@media print{body{background:#fff}.page{padding:0;max-width:none}.card{box-shadow:none;border-width:1.5px}.bar{display:none}}
</style></head><body><div class="page">
<div class="bar"><button type="button" onclick="window.print()">Save as PDF</button></div>
<div class="card">
<span class="eyebrow">Accent Studio &middot; payment receipt</span>
<h1>${esc(money(r.amount_usd))} paid.</h1>
<p class="lede">Payment to <b class="ink">${esc(alias)}</b> on ${esc(fmtDate(r.paid_at))}.</p>

<div class="tile">
  <div class="lbl">Payment summary</div>
  <div class="bd">
    <b class="ink">Amount:</b> ${esc(money(r.amount_usd))}<br>
    <b class="ink">Method:</b> ${esc(railLabel)}${r.reference ? `<br><b class="ink">Reference:</b> <span class="mono">${esc(r.reference)}</span>` : ""}<br>
    <b class="ink">Date:</b> ${esc(fmtDate(r.paid_at))}<br>
    <b class="ink">Rallies:</b> ${r.rally_count}<br>
    <b class="ink">Total recorded time:</b> ${esc(hrs)} hours
  </div>
</div>

<div class="lbl" style="margin:16px 0 6px">Rallies covered by this payment</div>
<table class="tbl">
  <thead><tr><th>#</th><th>Rally</th><th>Time</th><th>Amount</th></tr></thead>
  <tbody>${rows}
    <tr style="border-top:2px solid ${INK};background:${CREAM}">
      <td colspan="2" style="padding:8px 10px;font:700 13px/1.2 ${MONO};letter-spacing:1px;text-transform:uppercase;color:${INK}">Total &middot; ${r.rally_count} rallies</td>
      <td style="padding:8px 10px;font-family:${MONO};font-weight:700;color:${INK};text-align:right">${esc(hrs)} h</td>
      <td style="padding:8px 10px;font-family:${MONO};font-weight:700;color:${INK};text-align:right">${esc(money(r.amount_usd))}</td>
    </tr>
  </tbody>
</table>

<div class="disclaimer">
  <b>About your recordings.</b> This payment confirms that the recordings listed above have been licensed. Under clause 14 of the Contributor Agreement you signed, these recordings may be included in deliveries to buyers. If you later withdraw your consent, no new deliveries will include your recordings, but deliveries already made remain covered by clause 8. You may withdraw at any time from Settings in the app or through the form at <a href="https://accentstudio.io/privacy-request" style="color:${DEEP}">accentstudio.io/privacy-request</a>.
</div>
</div>
<div class="foot">Receipt generated on ${esc(printed)} for ${esc(alias)} (${esc(r.speaker_id)}). This is not a tax document.<br>Accent AI Studio Ltd, registered in England and Wales (17536012) &middot; <a href="https://accentstudio.io/privacy">privacy</a></div>
</div></body></html>`;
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

  // Build receipt from direct queries (my_receipt RPC uses auth.uid() which doesn't work with service role)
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

  // Mobile-friendly rally list (no cramped table)
  const rallyRows = r.lines.map((l, i) =>
    `<tr style="border-top:1px solid #E2D8C4">
      <td style="padding:8px 4px 8px 0;font-family:${MONO};font-size:13px;color:${MUTED};vertical-align:top;width:24px">${i + 1}.</td>
      <td style="padding:8px 0;font-family:${TEXT};font-size:14px;color:${INK};vertical-align:top">${esc(l.title)}</td>
      <td style="padding:8px 0 8px 8px;font-family:${MONO};font-size:14px;color:${INK};text-align:right;vertical-align:top;white-space:nowrap">${money(l.amount_usd)}</td>
    </tr>`
  ).join("");

  const rallyList = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse">
    ${rallyRows}
    <tr style="border-top:2px solid ${INK}">
      <td colspan="2" style="padding:10px 0 0;font-family:${MONO};font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:${INK}">${r.rally_count} rallies &middot; ${hrs} h</td>
      <td style="padding:10px 0 0 8px;font-family:${MONO};font-size:14px;font-weight:700;color:${INK};text-align:right">${money(r.amount_usd)}</td>
    </tr>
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
    ${tile("Rallies covered", rallyList)}
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate"><tr>
      <td bgcolor="${CREAM}" style="background:${CREAM};border:2px solid ${INK};padding:12px 14px">
        <div style="font-family:${MONO};font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${MUTED};margin:0 0 5px">About your recordings</div>
        <div style="font-family:${TEXT};font-size:13px;line-height:1.55;color:${BODY_C}">This payment confirms that the recordings listed above have been licensed. Under clause 14 of the Contributor Agreement you signed, these recordings may be included in deliveries to buyers. If you later withdraw your consent, no new deliveries will include your recordings, but deliveries already made remain covered by clause 8. You may withdraw at any time from Settings in the app or through the form at <a href="https://accentstudio.io/privacy-request" style="color:${DEEP}">accentstudio.io/privacy-request</a>.</div>
      </td></tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="10" style="height:10px;font-size:0;line-height:0">&nbsp;</td></tr></table>
    ${tile("Attached: your full receipt", "We&rsquo;ve attached a printable receipt to this email. Open <b>receipt-accent-studio.html</b> in your browser, then tap the green <b>Save as PDF</b> button (or use Print &gt; Save as PDF).")}
    ${p("You can also view this receipt any time by opening <b>Money</b> in the Accent Studio app and tapping the payout.")}`;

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
    "Under clause 14 of the Contributor Agreement you signed, these recordings",
    "may be included in deliveries to buyers. If you later withdraw your consent,",
    "no new deliveries will include your recordings, but deliveries already made",
    "remain covered by clause 8. You may withdraw at any time from Settings",
    "in the app or through the form at accentstudio.io/privacy-request.",
    "",
    "A printable receipt is attached to this email (receipt-accent-studio.html).",
    "Open it in your browser, then tap Save as PDF or use Print > Save as PDF.",
    "",
    "You can also view this receipt any time by opening Money in the app and tapping the payout.",
  ].join("\n");

  // Generate the branded receipt HTML and base64-encode it for attachment
  const receiptDoc = receiptHtml(r);
  const receiptBase64 = btoa(unescape(encodeURIComponent(receiptDoc)));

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
    attachments: [
      {
        filename: "receipt-accent-studio.html",
        content: receiptBase64,
      },
    ],
  });
  if (!mail.ok) console.error("receipt mail failed", mail.status, mail.body);

  return json({ sent: mail.ok, to, alias, payout_id: r.id, amount_usd: money(r.amount_usd) });
});
