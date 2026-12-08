// Payment notice: sends a branded email telling a contributor their payment is
// being processed. Admin-only, called from the studio or manually.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { SITE, button, esc, p, send, shell, tile } from "./mail.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  // Accept either JWT (from the studio) or x-notify-key (from pg_net / cron)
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

  let body: {
    to?: string;
    alias?: string;
    hours?: string;
    amount_usd?: string;
    amount_ngn?: string;
    exchange_rate?: string;
  } = {};
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }

  const to = (body.to ?? "").trim().toLowerCase();
  if (!to.includes("@")) return json({ error: "bad email" }, 400);

  const alias = body.alias ?? "Contributor";
  const hours = body.hours ?? "0";
  const amountUsd = body.amount_usd ?? "$0.00";
  const amountNgn = body.amount_ngn ?? "₦0.00";
  const rate = body.exchange_rate ?? "1,362.57";

  const inner = `
    ${p(`Hi <b>${esc(alias)}</b>, thank you for your work recording conversations with Accent Studio. Your payment is being processed and should arrive in your bank account within <b>24 hours</b>.`)}
    ${tile("Payment summary", `
      <div style="font-size:15px;line-height:1.8">
        <b>Hours recorded:</b> ${esc(hours)} h<br>
        <b>Rate:</b> $20.00/hr<br>
        <b>Amount (USD):</b> ${esc(amountUsd)}<br>
        <b>Exchange rate:</b> ₦${esc(rate)} / $1<br>
        <b>Amount (NGN):</b> ${esc(amountNgn)}
      </div>
    `)}
    ${tile("Payment method", "The payment will be sent as a bank transfer to the Nigerian bank account you registered with us. If your bank details have changed, reply to this email immediately.")}
    ${p("If you have any questions about this payment, reply to this email and we will get back to you.")}`;

  const text = [
    `Hi ${alias},`,
    "",
    "Thank you for your work recording conversations with Accent Studio.",
    "Your payment is being processed and should arrive in your bank account within 24 hours.",
    "",
    "Payment summary:",
    `  Hours recorded: ${hours} h`,
    "  Rate: $20.00/hr",
    `  Amount (USD): ${amountUsd}`,
    `  Exchange rate: ₦${rate} / $1`,
    `  Amount (NGN): ${amountNgn}`,
    "",
    "The payment will be sent as a bank transfer to the Nigerian bank account you registered with us.",
    "If your bank details have changed, reply to this email immediately.",
    "",
    "Questions? Reply to this email.",
  ].join("\n");

  const mail = await send({
    to: [to],
    subject: `Your Accent Studio payment of ${amountNgn} is on the way`,
    html: shell(
      "Accent Studio · payment",
      `${amountNgn} is on the way.`,
      inner,
      "You're receiving this because you are a contributor at Accent Studio. Questions? Reply to this email.",
    ),
    text,
  });
  if (!mail.ok) console.error("payment notice mail failed", mail.status, mail.body);

  return json({ sent: mail.ok, to, alias, amount_ngn: amountNgn });
});
