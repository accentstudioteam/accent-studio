// The studio's mail design: the parts of _shared/mail.ts that the morning email uses.
export const SITE = "https://accentstudio.io";
export const INBOX = Deno.env.get("LABS_INBOX") ?? "hello@accentstudio.io";

const INK = "#0D0B08";
const CREAM = "#F4EEE1";
const PAPER = "#FBF8F1";
const MINT = "#45E0A0";
const GOLD = "#E0A24E";
const INK_BODY = "#4A4034"; // body text on cream
const INK_MUTED = "#6E6354"; // labels, footer
export const DEEP = "#0B6B47"; // the lockup's own green; mint is unreadable as text

// Bricolage Grotesque is the brand face; it is never loaded (no web font
// survives Outlook), it is simply used when the reader happens to have it.
const DISPLAY = "'Bricolage Grotesque','Arial Black','Helvetica Neue',Helvetica,Arial,sans-serif";
const TEXT = "Arial,Helvetica,sans-serif";
const MONO = "Consolas,'Courier New',monospace";

export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

/** A gutter row. Outlook drops a margin on a table; it cannot drop a cell. */
const gap = (px: number) => `<tr><td height="${px}" style="height:${px}px;font-size:0;line-height:0">&nbsp;</td></tr>`;

/** A labelled block: cream, 2px ink outline. The workhorse; some messages stack eight. */
export function tile(label: string, body: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate"><tr>
    <td bgcolor="${CREAM}" style="background:${CREAM};border:2px solid ${INK};padding:12px 14px">
      <div style="font-family:${MONO};font-size:10px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${INK_MUTED};margin:0 0 5px">${label}</div>
      <div style="font-family:${TEXT};font-size:15px;line-height:1.5;color:${INK_BODY}">${body}</div>
    </td></tr>${gap(10)}</table>`;
}

/** Mint, ink outline, hard offset shadow. Full width on a phone. */
export function button(href: string, label: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${gap(6)}<tr><td>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="as-btn"><tr>
      <td bgcolor="${INK}" style="background:${INK};padding:0 4px 4px 0;font-size:0;line-height:0">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
          <td bgcolor="${MINT}" align="center" style="background:${MINT};border:2px solid ${INK};padding:13px 22px">
            <a href="${href}" style="display:inline-block;font-family:${DISPLAY};font-weight:800;font-size:15px;line-height:1.1;color:${INK};text-decoration:none">${label}</a>
          </td></tr></table>
      </td></tr></table>
  </td></tr>${gap(4)}</table>`;
}

/** A paragraph in the body voice. New; the old call sites inline their own and get relit. */
export function p(body: string): string {
  return `<p style="margin:0 0 10px;font-family:${TEXT};font-size:15px;line-height:1.6;color:${INK_BODY}">${body}</p>`;
}

export function shell(eyebrow: string, title: string, inner: string, footer: string): string {
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(title)}</title>
<style>
:root{color-scheme:light only;supported-color-schemes:light only}
body{margin:0;padding:0;width:100%!important}
img{-ms-interpolation-mode:bicubic}
@media only screen and (max-width:600px){
  .as-outer{padding:18px 10px!important}
  .as-pad{padding:20px 16px!important}
  .as-h1{font-size:25px!important}
  .as-btn,.as-btn table{width:100%!important}
}
</style></head>
<body style="margin:0;padding:0;background:${CREAM};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CREAM}" style="background:${CREAM};width:100%">
<tr><td align="center" class="as-outer" style="padding:30px 16px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px">
  <tr><td style="padding:0 2px 16px">
    <img src="${SITE}/brand/png/lockup/accent-studio-lockup-light-256h.png" width="180" height="18" alt="Accent Studio" style="display:block;border:0;width:180px;height:auto">
  </td></tr>
  <tr><td bgcolor="${INK}" style="background:${INK};padding:0 5px 5px 0;font-size:0;line-height:0">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAPER}" style="background:${PAPER};border:2px solid ${INK};width:100%">
      <tr><td class="as-pad" style="padding:26px 26px 26px">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td bgcolor="${GOLD}" style="background:${GOLD};border:2px solid ${INK};padding:5px 10px;font-family:${MONO};font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;line-height:1.2;color:${INK}">${esc(eyebrow)}</td>
        </tr></table>
        <h1 class="as-h1" style="margin:14px 0 14px;font-family:${DISPLAY};font-weight:900;font-size:30px;line-height:1.1;letter-spacing:-0.7px;color:${INK}">${title}</h1>
        ${inner}
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding:20px 6px 0;font-family:${TEXT};font-size:12px;line-height:1.6;color:${INK_MUTED}">${footer}<br>Accent AI Studio Ltd, registered in England and Wales (17536012) &middot; <a href="${SITE}/privacy" style="color:${DEEP};text-decoration:underline">privacy</a></td></tr>
</table></td></tr></table></body></html>`;
}

export async function send(payload: Record<string, unknown>): Promise<{ ok: boolean; status: number; body: string }> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return { ok: false, status: 0, body: "RESEND_API_KEY is not set" };
  const from = Deno.env.get("MAIL_FROM") ?? "Accent Studio <hello@accentstudio.io>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, reply_to: INBOX, ...payload }),
  });
  return { ok: res.ok, status: res.status, body: res.ok ? "" : await res.text() };
}
