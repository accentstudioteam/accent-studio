// Builds the morning email from yesterday's visits. No imports, so it can be tested on its own.
interface View { page: string; seconds: number; sections: Record<string, number>; actions: Record<string, number> }
export interface Visit { id: string; visitor_id: string; visit_no: number; started_at: string; country: string | null; device: string | null; referrer: string | null; seconds: number; views: View[] }

const PAGES: Record<string, string> = { bank: "Voices Bank", home: "Home", labs: "Labs" };
// Section names people see. Kept in step with studio-app/src/lib/visits.ts.
const SECTIONS: Record<string, string> = {
  "bank:film": "Opening film", "bank:numbers": "The numbers", "bank:hear": "Hear what the model wrote", "bank:listener": "The listener", "bank:models": "The models",
  "bank:people": "The people", "bank:limits": "The limits", "bank:how": "How the work is done", "bank:research": "Research", "bank:archive": "Accents and languages",
  "bank:boundary": "The boundary", "bank:audience": "Who it is for", "bank:benchmark": "Benchmark", "bank:harm": "Harm", "bank:calculator": "Calculator",
  "bank:means": "What it means", "bank:roadmap": "Roadmap", "bank:register": "Register form", "bank:contribute": "Contribute",
};
export const place = (c: string | null) => (c ? new Intl.DisplayNames(["en-GB"], { type: "region" }).of(c) ?? c : "an unknown country");
export function time(s: number): string {
  if (s < 60) return `${s} sec`;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} hr ${m} min` : `${m} min ${s % 60} sec`;
}
const section = (page: string, id: string) => SECTIONS[`${page}:${id}`] ?? id.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
function sum(v: Visit, key: "sections" | "actions"): [string, number][] {
  const t: Record<string, number> = {};
  for (const w of v.views) for (const [k, n] of Object.entries(w[key] ?? {})) { const name = key === "sections" ? section(w.page, k) : k; t[name] = (t[name] ?? 0) + n; }
  return Object.entries(t).sort((a, b) => b[1] - a[1]);
}
const DID: Record<string, (n: number) => string> = {
  clip: (n) => `played ${n} clip${n === 1 ? "" : "s"}`, pdf: () => "opened a PDF", calculator: () => "used the calculator", form: () => "pressed send on a form",
};
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

export function lines(v: Visit): { head: string; body: string[] } {
  const at = new Date(v.started_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
  const pages: Record<string, number> = {};
  for (const w of v.views) pages[w.page] = (pages[w.page] ?? 0) + w.seconds;
  const top = sum(v, "sections").slice(0, 3).map(([k, n]) => `${k} (${time(n)})`);
  const did = sum(v, "actions").map(([k, n]) => DID[k]?.(n)).filter(Boolean);
  return {
    head: `${at} · ${place(v.country)}${v.visit_no > 1 ? ` · visit number ${v.visit_no}` : ""}`,
    body: [
      `They stayed ${time(v.seconds)} on a ${v.device ?? "device we could not tell"}${v.referrer ? `, and came from ${v.referrer}` : ""}.`,
      `Pages: ${Object.entries(pages).map(([p, s]) => `${PAGES[p] ?? p} (${time(s)})`).join(", ")}.`,
      ...(top.length ? [`Longest on: ${top.join(", ")}.`] : []),
      ...(did.length ? [`They ${did.length > 1 ? `${did.slice(0, -1).join(", ")} and ${did[did.length - 1]}` : did[0]}.`] : []),
    ],
  };
}

export function digest(visits: Visit[], day: string) {
  const date = new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const people = new Set(visits.map((v) => v.visitor_id)).size;
  const back = new Set(visits.filter((v) => v.visit_no > 1).map((v) => v.visitor_id)).size;
  const where: Record<string, number> = {};
  for (const v of visits) where[place(v.country)] = (where[place(v.country)] ?? 0) + 1;
  const avg = visits.length ? Math.round(visits.reduce((a, v) => a + v.seconds, 0) / visits.length) : 0;
  // the longest visits first; the studio has the rest
  const shown = [...visits].sort((a, b) => b.seconds - a.seconds).slice(0, 15);
  return {
    date,
    subject: visits.length ? `${plural(visits.length, "visit")} on ${date}` : `No visits on ${date}`,
    summary: visits.length
      ? `${plural(visits.length, "visit")} from ${plural(people, "visitor")}. ${back ? `${back} of them had been before. ` : ""}The average visit was ${time(avg)}.`
      : "Nobody who accepted the cookie notice visited yesterday.",
    countries: Object.entries(where).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} (${n})`).join(", "),
    shown: shown.map(lines), more: visits.length - shown.length,
  };
}
