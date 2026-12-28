// Checks what the browser sent and keeps only what we expect. Returns null for anything else.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|monitor/i;
export const ORIGINS = ["https://accentstudio.io", "https://www.accentstudio.io"];

function counts(v: unknown, cap: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [k, n] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
      if (/^[a-z][a-z0-9-]{0,30}$/.test(k) && typeof n === "number" && n > 0) out[k] = Math.min(cap, Math.round(n));
    }
  }
  return out;
}

export function cleanVisit(raw: unknown, ua: string) {
  if (!raw || typeof raw !== "object" || BOT.test(ua)) return null;
  const r = raw as Record<string, unknown>;
  for (const k of ["visitor", "visit", "view"]) if (typeof r[k] !== "string" || !UUID.test(r[k] as string)) return null;
  if (!["home", "labs", "bank"].includes(r.page as string)) return null;
  const secs = typeof r.seconds === "number" && r.seconds >= 0 ? Math.min(14400, Math.round(r.seconds)) : null;
  if (secs === null) return null;
  const ref = typeof r.referrer === "string" && /^[a-z0-9.-]{1,80}$/i.test(r.referrer) ? r.referrer.toLowerCase().replace(/^www\./, "") : null;
  return {
    visitor: r.visitor, visit: r.visit, view: r.view, page: r.page, seconds: secs, referrer: ref,
    device: /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "phone" : "computer",
    sections: counts(r.sections, 14400), actions: counts(r.actions, 999),
  };
}
export const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
export function country(h: Headers): string | null {
  const c = (h.get("cf-ipcountry") ?? h.get("x-vercel-ip-country") ?? "").toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== "XX" ? c : null;
}
