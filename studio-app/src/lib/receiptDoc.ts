import { money } from "@/lib/earn";
import type { Receipt, ReceiptLine } from "@/lib/receipt";

const esc = (s: unknown): string =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);

const fmtDate = (iso: string | null): string =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";

const fmtMins = (secs: number): string => {
  const m = Math.round(Number(secs) / 60);
  return m < 1 ? "<1 min" : `${m} min`;
};

const INK = "#0D0B08";
const CREAM = "#F4EEE1";
const PAPER = "#FBF8F1";
const GOLD = "#E0A24E";
const MINT = "#45E0A0";
const BODY = "#4A4034";
const MUTED = "#6E6354";
const DEEP = "#0B6B47";
const TEXT = "Arial,Helvetica,sans-serif";
const MONO = "Consolas,'Courier New',monospace";
const DISPLAY = "'Bricolage Grotesque','Arial Black','Helvetica Neue',Helvetica,Arial,sans-serif";

export function receiptHtml(r: Receipt): string {
  const alias = r.alias ?? r.speaker_id;
  const hrs = (Number(r.total_seconds) / 3600).toFixed(2);
  const printed = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const railLabel = r.rail === "ng_bank" ? "Nigerian bank transfer" : r.rail.replace(/_/g, " ");

  const rows = r.lines
    .map(
      (l: ReceiptLine, i: number) => `
    <tr style="border-top:1px solid ${CREAM}">
      <td style="padding:8px 10px;font-size:14px;color:${BODY}">${i + 1}</td>
      <td style="padding:8px 10px;font-size:14px;color:${INK};font-weight:600">${esc(l.title)}</td>
      <td style="padding:8px 10px;font-size:14px;color:${BODY};text-align:right;font-family:${MONO}">${fmtMins(l.verified_seconds)}</td>
      <td style="padding:8px 10px;font-size:14px;color:${BODY};text-align:right;font-family:${MONO}">${money(l.amount_usd)}</td>
    </tr>`,
    )
    .join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><title>Receipt · ${esc(money(r.amount_usd))}</title>
<style>
:root{color-scheme:light only}
*{box-sizing:border-box}
body{margin:0;background:${CREAM};color:${BODY};font:15px/1.55 ${TEXT};-webkit-print-color-adjust:exact;print-color-adjust:exact}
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
.disclaimer{background:${CREAM};border:2px solid ${INK};padding:14px;margin:14px 0 0;font-size:13px;line-height:1.55;color:${BODY}}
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

export function openReceipt(r: Receipt): void {
  const url = URL.createObjectURL(new Blob([receiptHtml(r)], { type: "text/html" }));
  const w = window.open(url, "_blank", "noopener");
  if (!w) window.location.assign(url);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
