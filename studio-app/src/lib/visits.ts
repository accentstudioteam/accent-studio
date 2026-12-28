import { supabase } from "@/lib/supabase";
import { isDemo } from "@/lib/demo";

export interface SiteView { page: string; seconds: number; sections: Record<string, number>; actions: Record<string, number> }
export interface SiteVisit { id: string; visitor_id: string; visit_no: number; started_at: string; last_at: string; country: string | null; device: string | null; referrer: string | null; seconds: number; views: SiteView[] }
export interface SiteVisitor { id: string; first_seen: string; last_seen: string; visits: number; list: SiteVisit[] }

export const PAGES: Record<string, string> = { bank: "Voices Bank", home: "Home", labs: "Labs" };
// Section names people see. Kept in step with supabase/functions/visits-digest/compose.ts.
const SECTIONS: Record<string, string> = {
  "bank:film": "Opening film", "bank:numbers": "The numbers", "bank:hear": "Hear what the model wrote", "bank:listener": "The listener", "bank:models": "The models",
  "bank:people": "The people", "bank:limits": "The limits", "bank:how": "How the work is done", "bank:research": "Research", "bank:archive": "Accents and languages",
  "bank:boundary": "The boundary", "bank:audience": "Who it is for", "bank:benchmark": "Benchmark", "bank:harm": "Harm", "bank:calculator": "Calculator",
  "bank:means": "What it means", "bank:roadmap": "Roadmap", "bank:register": "Register form", "bank:contribute": "Contribute",
};
export const sectionName = (page: string, id: string) => SECTIONS[`${page}:${id}`] ?? id.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
export function duration(s: number): string {
  if (s < 60) return `${s} sec`;
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} hr ${m} min` : `${m} min ${s % 60} sec`;
}
export function countryName(c: string | null): string {
  if (!c) return "Unknown country";
  try { return new Intl.DisplayNames(["en-GB"], { type: "region" }).of(c) ?? c; } catch { return c; }
}
const DID: Record<string, (n: number) => string> = {
  clip: (n) => `Played ${n} clip${n === 1 ? "" : "s"}`, pdf: () => "Opened a PDF", calculator: () => "Used the calculator", form: () => "Pressed send on a form",
};
export const actionNames = (a: Record<string, number>) => Object.entries(a).map(([k, n]) => DID[k]?.(n)).filter((x): x is string => !!x);

/** This browser belongs to an admin, so the public pages never count it (visit.js reads the mark). */
export function markOwnBrowser() {
  try { localStorage.setItem("as-own", "1"); } catch { /* storage is off */ }
}

function sample(): SiteVisitor[] {
  const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  const visit = (id: string, no: number, h: number, country: string | null, device: string, referrer: string | null, views: SiteView[]): SiteVisit =>
    ({ id, visitor_id: id[0]!, visit_no: no, started_at: ago(h), last_at: ago(h - 0.1), country, device, referrer, seconds: views.reduce((a, v) => a + v.seconds, 0), views });
  const bank = (seconds: number, sections: Record<string, number>, actions = {}): SiteView => ({ page: "bank", seconds, sections, actions });
  const a = [visit("a3", 3, 2, "GB", "computer", null, [bank(412, { film: 60, hear: 121, calculator: 92, benchmark: 74, roadmap: 65 }, { clip: 4, calculator: 3 }), { page: "labs", seconds: 48, sections: { top: 12, schema: 36 }, actions: {} }]),
    visit("a2", 2, 27, "GB", "computer", null, [bank(188, { film: 20, research: 88, benchmark: 80 }, { pdf: 1 })]), visit("a1", 1, 74, "GB", "phone", "linkedin.com", [bank(95, { film: 70, numbers: 25 })])];
  const b = [visit("b1", 1, 5, "KE", "phone", "linkedin.com", [bank(252, { film: 85, hear: 80, calculator: 45, roadmap: 42 }, { clip: 2 })])];
  const c = [visit("c1", 1, 30, null, "tablet", "google.com", [{ page: "home", seconds: 21, sections: { top: 9, games: 12 }, actions: {} }])];
  return [a, b, c].map((l) => ({ id: `${l[0]!.id[0]}0000000-demo`, first_seen: l[l.length - 1]!.started_at, last_seen: l[0]!.last_at, visits: l.length, list: l }));
}

export async function siteVisits(): Promise<SiteVisitor[]> {
  if (isDemo()) return sample();
  const { data, error } = await supabase.rpc("admin_site_visits");
  if (error) throw new Error(error.message);
  return (data ?? []) as SiteVisitor[];
}
