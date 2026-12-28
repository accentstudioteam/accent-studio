// The Pidgin voice study talks to one edge function. The personal token lives in the URL hash, so it never
// reaches a server log; every call sends it in the body and the server looks it up by hash.
import { SUPABASE_URL } from "@/lib/supabase";

export const STUDY_URL = `${SUPABASE_URL}/functions/v1/study`;

export interface PropRecord { for: "customer" | "agent"; title: string; open_label: string; fields: { label: string; value: string }[]; english_note?: string }
export interface PropCue { for: "customer" | "agent" | "both"; at_seconds: number; title: string; text: string; english_note?: string }
export interface StudyProps { records: PropRecord[]; cues: PropCue[] }
export interface StudyCard { title: string; situation: string; persona: string; partner_persona: string; props?: StudyProps | null }
export interface StudyScene {
  id: string; scene_no: number; scene_seconds: number; started_at: string | null; ended_at: string | null; end_reason: string | null;
  connected_seconds: number; my_role: "customer" | "agent"; card: StudyCard | null; segments: { seq: number; received: boolean }[];
}
export interface StudyState {
  participant: { id: string; code: string; link_type: "participant" | "host" | "test"; is_test: boolean; stage: string };
  consent: { kind: string; at: string; answers: Record<string, unknown>; full_name: string | null } | null;
  bank: { bank_name: string; account_name: string; last4: string; confirmed_at: string | null } | null;
  waiting: { since: string; flagged: boolean } | null;
  call: { id: string; side: "a" | "b"; partner_code: string; is_test: boolean; scenes: StudyScene[] } | null;
  connected_seconds: number; naira: number; received_segments: number; all_segments: number;
  form: { version: string; text: string; sha256: string } | null;
  config: { scene_seconds: number; break_seconds: number; no_partner_set: boolean };
  server_now: string;
  link_purpose?: "study" | "bank";
}
export interface TickResult {
  started_at: string | null; ended_at: string | null; end_reason: string | null; connected_seconds: number; scene_seconds: number;
  partner_connected: boolean; partner_seen_ago: number; server_now: string;
}

export class StudyError extends Error {
  constructor(public code: string, message?: string) { super(message ?? code); }
}

export function readLink(): { token: string | null; flags: URLSearchParams } {
  if (typeof window === "undefined") return { token: null, flags: new URLSearchParams() };
  const raw = window.location.hash.replace(/^#/, "");
  return { token: /^[A-Za-z0-9_-]{32,64}$/.test(raw) ? raw : null, flags: new URLSearchParams(window.location.search) };
}

export async function study<T = Record<string, unknown>>(action: string, body: Record<string, unknown> = {}): Promise<T> {
  const { token } = readLink();
  let r: Response;
  try {
    r = await fetch(STUDY_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, token, ...body }) });
  } catch {
    throw new StudyError("network");
  }
  if (!r.ok) throw new StudyError("server", `${action} ${r.status}`);
  const j = (await r.json()) as T & { error?: string };
  if (j && typeof j === "object" && "error" in j && j.error) throw new StudyError(String(j.error));
  return j;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** WhatsApp, Instagram, Facebook and other in-app browsers, where the microphone often fails. */
export function inAppBrowser(): boolean {
  const ua = navigator.userAgent;
  return /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Snapchat|Twitter|TikTok|musical_ly|Line\/|MicroMessenger|; wv\)/.test(ua);
}
export function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export function fmtMinutes(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60), r = s % 60;
  if (m === 0) return `${r} second${r === 1 ? "" : "s"}`;
  return `${m} minute${m === 1 ? "" : "s"}${r ? ` ${r} second${r === 1 ? "" : "s"}` : ""}`;
}
export function naira(n: number): string {
  return `${Math.round(n).toLocaleString("en-NG")} naira`;
}
