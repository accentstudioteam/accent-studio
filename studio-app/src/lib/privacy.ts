import { supabase } from "@/lib/supabase";
import { isDemo } from "@/lib/demo";

export type PrivacyKind = "copy" | "delete" | "other";
export type PrivacyStatus = "sent_link" | "expired" | "confirmed" | "done" | "review";
export interface PrivacyRequest {
  id: string; created_at: string; email: string; kind: PrivacyKind; message: string | null; status: PrivacyStatus;
  confirmed_at: string | null; done_at: string | null; held: Record<string, unknown> | null; outcome: string | null; note: string | null; handled_at: string | null;
}
export const KIND: Record<PrivacyKind, string> = { copy: "A copy of their data", delete: "Delete their data", other: "Something else" };
export const STATUS: Record<PrivacyStatus, string> = { sent_link: "Link sent, not confirmed", expired: "Link expired", confirmed: "Confirmed, in progress", done: "Done", review: "Needs you" };

/** What the confirmation found, in words. */
export function heldLines(h: Record<string, unknown> | null): string[] {
  if (!h) return [];
  const n = (k: string) => Number(h[k] ?? 0);
  const out: string[] = [];
  if (h.account) out.push("Has a studio account");
  if (n("applications")) out.push(`${n("applications")} application${n("applications") > 1 ? "s" : ""}`);
  if (n("bvb_registrations")) out.push("Voices Bank registration");
  if (n("lab_inquiries")) out.push(`${n("lab_inquiries")} lab message${n("lab_inquiries") > 1 ? "s" : ""}`);
  if (n("invitations")) out.push(`${n("invitations")} invitation${n("invitations") > 1 ? "s" : ""}`);
  if (h.allowlisted) out.push("On the sign-in list");
  if (h.notice_sent) out.push("Got the privacy notice");
  return out.length ? out : ["Nothing held"];
}

function sample(): PrivacyRequest[] {
  const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  return [
    { id: "p1", created_at: ago(3), email: "ada.o@example.com", kind: "other", message: "My surname is spelt wrong on my application. It is Okonkwo, not Okonkow.", status: "review", confirmed_at: ago(2.9), done_at: null, held: { applications: 1 }, outcome: "question", note: null, handled_at: null },
    { id: "p2", created_at: ago(26), email: "t.bello@example.com", kind: "delete", message: null, status: "done", confirmed_at: ago(25.8), done_at: ago(25.8), held: { applications: 1, notice_sent: true }, outcome: "deleted", note: null, handled_at: null },
    { id: "p3", created_at: ago(50), email: "sam@example.com", kind: "copy", message: null, status: "done", confirmed_at: ago(49), done_at: ago(49), held: { lab_inquiries: 1 }, outcome: "copy sent", note: null, handled_at: null },
    { id: "p4", created_at: ago(80), email: "nobody@example.com", kind: "copy", message: null, status: "expired", confirmed_at: null, done_at: null, held: null, outcome: null, note: null, handled_at: null },
  ];
}
let demo: PrivacyRequest[] | null = null;

export async function privacyRequests(): Promise<PrivacyRequest[]> {
  if (isDemo()) return (demo ??= sample());
  const { data, error } = await supabase.rpc("admin_privacy_requests");
  if (error) throw new Error(error.message);
  return (data ?? []) as PrivacyRequest[];
}
export async function privacyRequestDone(id: string, note: string): Promise<void> {
  if (isDemo()) { demo = (demo ?? sample()).map((r) => (r.id === id ? { ...r, status: "done" as const, note: note || null, done_at: new Date().toISOString(), handled_at: new Date().toISOString() } : r)); return; }
  const { error } = await supabase.rpc("admin_privacy_request_done", { p_id: id, p_note: note });
  if (error) throw new Error(error.message);
}
