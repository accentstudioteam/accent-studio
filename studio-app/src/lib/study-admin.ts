// The studio side of the Pidgin voice study: sessions, payments and the privacy picture. Admin and staff
// functions check their own rights in the database; the edge function handles links and signed recordings.
import { supabase, SUPABASE_URL } from "@/lib/supabase";
import { isDemo } from "@/lib/demo";
import type { StudyProps } from "@/lib/study-api";

export type Stage = "invited" | "evening_chosen" | "consented" | "declined" | "waiting" | "in_call" | "finished" | "stopped_early" | "no_partner" | "withdrawn";
export type PayStatus = "ready" | "waiting_bank" | "needs_decision" | "on_hold" | "paid" | "failed";
export interface SLink { id: string; purpose: "study" | "bank"; created_at: string; expires_at: string | null; revoked_at: string | null; uses: number; first_used_at: string | null }
export interface SPermissions { licensing: boolean; clips: boolean; withdrawn: boolean }
export interface SParticipant {
  id: string; code: string; link_type: "participant" | "host" | "test"; is_test: boolean; stage: Stage; label: string | null; device: string | null; browser: string | null;
  created_at: string; first_seen_at: string | null; last_seen_at: string | null; evening: string | null; consented: boolean; permissions: SPermissions;
  seconds: number; naira: number; bank_given: boolean; bank_confirmed: boolean; links: SLink[]; full_name?: string | null; email?: string | null;
}
export interface STranscript { text: string | null; gloss: string | null; pii: { text: string; type: string }[]; spans: { start: number; end: number }[]; alignment: unknown; status: "draft" | "verified"; updated_at: string }
export interface SSegment { id: string; side: "a" | "b"; seq: number; path: string; mime: string | null; bytes: number | null; seconds: number | null; offset_ms: number | null; received: boolean; transcript: STranscript | null }
export interface SScene { id: string; scene_no: number; scene_seconds: number; started_at: string | null; ended_at: string | null; end_reason: string | null; connected_seconds: number; customer: "a" | "b"; card_title: string | null; a_offset_ms: number | null; b_offset_ms: number | null; segments: SSegment[] }
export interface SCall { id: string; created_at: string; status: "open" | "finished" | "abandoned"; ended_at: string | null; end_reason: string | null; is_test: boolean; a_code: string; b_code: string; a_id: string; b_id: string; a_connection: string | null; b_connection: string | null; drops: number; scenes: SScene[] }
export interface Sessions { participants: SParticipant[]; calls: SCall[]; waiting: { code: string; since: string; is_host: boolean; flagged: boolean }[]; config: Record<string, unknown>; is_admin: boolean }
export interface Payment {
  id: string; participant_id: string; code: string; is_test: boolean; stage: Stage; status: PayStatus; seconds: number; naira: number; decided_naira: number | null;
  reason: string | null; hold_reason: string | null; reply_due: string | null; reference: string | null; paid_at: string | null; failed_at: string | null;
  history: { at: string; from: string; action: string; note: string | null; reference: string | null; naira: number | null }[]; updated_at: string;
  full_name: string | null; bank: { bank_name: string; account_name: string; account_number: string; confirmed_at: string | null } | null; email: string | null;
}
export interface PLog { id: string; code: string | null; kind: string; at: string; due_at: string | null; done_at: string | null; note: string | null; data: Record<string, unknown> | null }
export interface Retention { code: string; is_test: boolean; stage: Stage; permissions: SPermissions; recorded_at: string | null; recording_until: string | null; bank_until: string | null; bank_held: boolean }
export interface Service { name: string; purpose: string; status: "allowed" | "blocked"; terms: string }
export interface PrivacyData { log: PLog[]; retention: Retention[]; services: Service[]; config: Record<string, unknown> }
export interface PropsCard { card_id: string; title: string; situation: string; persona_a: string; persona_b: string; english_note: string | null; customer: "a" | "b"; props: StudyProps | null; status: "draft" | "approved" | "rejected" | null; model: string | null; updated_at: string | null }

export const STAGE_LABEL: Record<Stage, string> = { invited: "Invited", evening_chosen: "Evening chosen", consented: "Consented", declined: "Declined", waiting: "Waiting", in_call: "In a call", finished: "Finished", stopped_early: "Stopped early", no_partner: "No partner", withdrawn: "Withdrawn" };
export const PAY_LABEL: Record<PayStatus, string> = { ready: "Ready to pay", waiting_bank: "Waiting for bank details", needs_decision: "Needs a decision", on_hold: "On hold", paid: "Paid", failed: "Transfer failed" };
export const PAY_ORDER: PayStatus[] = ["ready", "waiting_bank", "needs_decision", "on_hold", "paid", "failed"];
export const LOG_LABEL: Record<string, string> = { withdraw_all: "Withdrew from everything", withdraw_licensing: "Withdrew from licensing", withdraw_clips: "Withdrew from public clips", complaint: "Complaint", data_request: "Data request", deletion: "Deletion due", company_notice: "Company notice" };

export const fmtSecs = (s: number | string | null | undefined) => { const n = Math.max(0, Math.round(Number(s ?? 0))); return `${Math.floor(n / 60)} min ${n % 60} s`; };
export const naira = (n: number | string | null | undefined) => `${Math.round(Number(n ?? 0)).toLocaleString("en-NG")} naira`;
export const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
export const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");

const STUDY_URL = `${SUPABASE_URL}/functions/v1/study`;
async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message.replace(/^.*?: /, ""));
  return data as T;
}
/** A staff call to the study edge function, signed with the studio session. */
export async function studyFn<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(STUDY_URL, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` }, body: JSON.stringify({ action, ...body }) });
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok || (j && typeof j === "object" && "error" in j && j.error)) throw new Error(String((j as { error?: string }).error ?? `request failed (${r.status})`));
  return j;
}

/** The study mail function: a test send of every email kind to an address on the test list. */
export async function mailTest(to: string): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/study-mail`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` }, body: JSON.stringify({ action: "test", to }) });
  const j = (await r.json().catch(() => ({}))) as { results?: Record<string, string>; error?: string };
  if (!r.ok || j.error) throw new Error(j.error === "not_on_test_list" ? "That address is not on the test list." : String(j.error ?? `request failed (${r.status})`));
  return j.results ?? {};
}

export const studySessions = (): Promise<Sessions> => (isDemo() ? Promise.resolve(demoSessions()) : rpc<Sessions>("study_admin_sessions"));
export const studyPayments = (): Promise<Payment[]> => (isDemo() ? Promise.resolve(demoPayments()) : rpc<Payment[]>("study_admin_payments"));
export const studyPaymentSet = (id: string, action: string, note: string | null, reference: string | null, nairaValue: number | null) =>
  isDemo() ? Promise.resolve({ ok: true }) : rpc<{ ok?: boolean; error?: string }>("study_admin_payment_set", { p_id: id, p_action: action, p_note: note, p_reference: reference, p_naira: nairaValue });
export const studyPrivacy = (): Promise<PrivacyData> => (isDemo() ? Promise.resolve(demoPrivacy()) : rpc<PrivacyData>("study_admin_privacy"));
export const studyPrivacySet = (action: string, id: string | null, note: string | null, data: Record<string, unknown> | null) =>
  isDemo() ? Promise.resolve() : rpc<void>("study_admin_privacy_set", { p_action: action, p_id: id, p_note: note, p_data: data });
export const studyProps = (): Promise<PropsCard[]> => (isDemo() ? Promise.resolve([]) : rpc<PropsCard[]>("study_admin_props"));
export const studyPropsSet = (card: string, status: string | null, props: StudyProps | null) => (isDemo() ? Promise.resolve() : rpc<void>("study_admin_props_set", { p_card: card, p_status: status, p_props: props }));
export const studyLinkCancel = (participant: string) => (isDemo() ? Promise.resolve() : rpc<void>("study_admin_link_cancel", { p_participant: participant }));
export const studyParticipantSet = (participant: string, email: string | null, label: string | null, evening: string | null) =>
  isDemo() ? Promise.resolve() : rpc<void>("study_admin_participant_set", { p_participant: participant, p_email: email, p_label: label, p_evening: evening });
export const transcriptSave = (segment: string, text: string, gloss: string, pii: unknown[], spans: unknown[], alignment: unknown, status: "draft" | "verified") =>
  isDemo() ? Promise.resolve() : rpc<void>("study_admin_transcript_save", { p_segment: segment, p_text: text, p_gloss: gloss, p_pii: pii, p_spans: spans, p_alignment: alignment, p_status: status });

/** Where the speech is in a track: spans of sound above a quiet floor, at least 0.6 s long, for splitting long tracks. */
export async function speechSpans(url: string): Promise<{ start: number; end: number }[]> {
  const buf = await (await fetch(url)).arrayBuffer();
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  const audio = await ctx.decodeAudioData(buf);
  const x = audio.getChannelData(0); const sr = audio.sampleRate; const hop = Math.round(sr * 0.05);
  const n = Math.floor(x.length / hop); const e = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * hop; j < (i + 1) * hop; j++) s += x[j] * x[j]; e[i] = 10 * Math.log10(s / hop + 1e-12); }
  const sorted = Array.from(e).sort((a, b) => a - b); const floor = sorted[Math.floor(n * 0.15)] ?? -60; const th = Math.max(floor + 12, -45);
  const out: { start: number; end: number }[] = []; let cur: { start: number; end: number } | null = null; let quiet = 0;
  for (let i = 0; i < n; i++) {
    const t = i * 0.05;
    if (e[i] > th) { if (!cur) cur = { start: Math.max(0, t - 0.15), end: t + 0.05 }; else cur.end = t + 0.05; quiet = 0; }
    else if (cur) { quiet++; if (quiet >= 8) { if (cur.end - cur.start >= 0.6) out.push({ start: Math.round(cur.start * 100) / 100, end: Math.round((cur.end + 0.2) * 100) / 100 }); cur = null; quiet = 0; } }
  }
  if (cur && cur.end - cur.start >= 0.6) out.push({ start: Math.round(cur.start * 100) / 100, end: Math.round(cur.end * 100) / 100 });
  void ctx.close().catch(() => undefined);
  return out;
}

// ---- demo data, for the studio demo only. Nothing here is real.
const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
function demoSessions(): Sessions {
  const perm = (l: boolean, c: boolean): SPermissions => ({ licensing: l, clips: c, withdrawn: false });
  const links = (n: number): SLink[] => [{ id: `l${n}`, purpose: "study", created_at: ago(30), expires_at: null, revoked_at: null, uses: n, first_used_at: n ? ago(2) : null }];
  const seg = (id: string, side: "a" | "b", off: number): SSegment => ({ id, side, seq: 1, path: `calls/x/scene-1/${side}-01.webm`, mime: "audio/webm", bytes: 480000, seconds: 300, offset_ms: off, received: true, transcript: null });
  return {
    is_admin: true,
    participants: [
      { id: "p1", code: "PS-0101", link_type: "participant", is_test: false, stage: "finished", label: null, device: "android", browser: "chrome", created_at: ago(30), first_seen_at: ago(2.2), last_seen_at: ago(1.8), evening: null, consented: true, permissions: perm(true, false), seconds: 600, naira: 5000, bank_given: true, bank_confirmed: true, links: links(3), full_name: "Example Person", email: "example1@example.com" },
      { id: "p2", code: "PS-0102", link_type: "participant", is_test: false, stage: "finished", label: null, device: "iphone", browser: "safari", created_at: ago(30), first_seen_at: ago(2.2), last_seen_at: ago(1.8), evening: null, consented: true, permissions: perm(false, false), seconds: 600, naira: 5000, bank_given: true, bank_confirmed: false, links: links(2), full_name: "Second Person", email: "example2@example.com" },
      { id: "p3", code: "PS-0103", link_type: "participant", is_test: false, stage: "waiting", label: null, device: "android", browser: "chrome", created_at: ago(30), first_seen_at: ago(0.1), last_seen_at: ago(0.01), evening: null, consented: true, permissions: perm(true, true), seconds: 0, naira: 0, bank_given: true, bank_confirmed: false, links: links(1), full_name: "Third Person", email: "example3@example.com" },
    ],
    calls: [{ id: "c1", created_at: ago(2.1), status: "finished", ended_at: ago(1.8), end_reason: "done", is_test: false, a_code: "PS-0101", b_code: "PS-0102", a_id: "p1", b_id: "p2", a_connection: "direct", b_connection: "relay", drops: 0,
      scenes: [{ id: "s1", scene_no: 1, scene_seconds: 300, started_at: ago(2.1), ended_at: ago(2.0), end_reason: "time", connected_seconds: 300, customer: "a", card_title: "Banking Wahala", a_offset_ms: 12, b_offset_ms: 140, segments: [seg("g1", "a", 12), seg("g2", "b", 140)] },
        { id: "s2", scene_no: 2, scene_seconds: 300, started_at: ago(1.95), ended_at: ago(1.85), end_reason: "time", connected_seconds: 300, customer: "b", card_title: "Telco Trouble", a_offset_ms: 8, b_offset_ms: 90, segments: [seg("g3", "a", 8), seg("g4", "b", 90)] }] }],
    waiting: [{ code: "PS-0103", since: ago(0.05), is_host: false, flagged: false }],
    config: { scene_seconds: 300, participants_open: true },
  };
}
function demoPayments(): Payment[] {
  const bank = { bank_name: "GTBank", account_name: "Example Person", account_number: "0123456789", confirmed_at: ago(1.7) };
  const base = { seconds: 600, naira: 5000, decided_naira: null, reason: null, hold_reason: null, reply_due: null, reference: null, paid_at: null, failed_at: null, history: [], updated_at: ago(1), full_name: "Example Person", email: "example@example.com", is_test: false, stage: "finished" as Stage };
  return [
    { ...base, id: "y1", participant_id: "p1", code: "PS-0101", status: "ready", bank },
    { ...base, id: "y2", participant_id: "p2", code: "PS-0102", status: "waiting_bank", bank: { ...bank, confirmed_at: null } },
    { ...base, id: "y3", participant_id: "p4", code: "PS-0104", status: "needs_decision", seconds: 0, naira: 0, reason: "No partner was found", bank },
    { ...base, id: "y4", participant_id: "p5", code: "PS-0105", status: "on_hold", hold_reason: "The recording is silent for most of scene 2.", reply_due: new Date(Date.now() + 5 * 86400_000).toISOString(), bank },
    { ...base, id: "y5", participant_id: "p6", code: "PS-0106", status: "paid", reference: "TRF-0001", paid_at: ago(20), bank },
  ];
}
function demoPrivacy(): PrivacyData {
  return {
    log: [{ id: "x1", code: "PS-0106", kind: "deletion", at: ago(20), due_at: new Date(Date.now() + 29 * 86400_000).toISOString(), done_at: null, note: "Delete the bank details 30 days after payment arrived.", data: null },
      { id: "x2", code: "PS-0102", kind: "withdraw_clips", at: ago(5), due_at: null, done_at: ago(5), note: null, data: null }],
    retention: [{ code: "PS-0101", is_test: false, stage: "finished", permissions: { licensing: true, clips: false, withdrawn: false }, recorded_at: ago(2), recording_until: new Date(Date.now() + 5 * 365 * 86400_000).toISOString(), bank_until: null, bank_held: true }],
    services: [{ name: "OpenAI (Whisper)", purpose: "Speech recognition test", status: "allowed", terms: "Used with data sharing switched off." }, { name: "Anthropic", purpose: "Language model for checking meaning", status: "blocked", terms: "Not used until its terms have been shown to participants and agreed." }],
    config: { emails_open: false, test_emails: [], company_notice_on: false, participants_open: false, no_partner_naira: null, clip_max_seconds: 20 },
  };
}
