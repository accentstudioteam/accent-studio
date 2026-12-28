// The Pidgin voice study. Public, no sign-in (verify_jwt off): every call carries a personal link token, which is
// hashed here and looked up by hash. The browser never touches the study tables or the recordings bucket directly.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGINS = ["https://accentstudio.io", "https://www.accentstudio.io", "http://127.0.0.1:5176", "http://localhost:5176", "http://127.0.0.1:5175", "http://localhost:5175"];
const BUCKET = "study-recordings";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function newToken(): string {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function device(ua: string): [string, string] {
  const d = /iPhone|iPad|iPod/.test(ua) ? "iphone" : /Android/.test(ua) ? "android" : "computer";
  const b = /SamsungBrowser/.test(ua) ? "samsung" : /Edg\//.test(ua) ? "edge" : /CriOS|Chrome\//.test(ua) ? "chrome" : /FxiOS|Firefox\//.test(ua) ? "firefox" : /Safari\//.test(ua) ? "safari" : "other";
  return [d, b];
}
async function rpc<T = Record<string, unknown>>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

// Relay credentials come from the server and live for two hours; the browser never sees the API key.
let iceCache: { at: number; servers: unknown[] } | null = null;
async function iceServers(): Promise<unknown[]> {
  if (iceCache && Date.now() - iceCache.at < 30 * 60_000) return iceCache.servers;
  const stun = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
  try {
    const m = await rpc<{ app?: string; key?: string } | null>("game_setting", { k: "metered_turn" });
    if (!m?.app || !m?.key) return stun;
    const r = await fetch(`https://${m.app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(m.key)}&expiryInSeconds=7200`);
    if (!r.ok) { console.warn("turn credentials", r.status, (await r.text()).slice(0, 200)); return stun; }
    const servers = (await r.json()) as unknown;
    if (!Array.isArray(servers)) { console.warn("turn credentials: unexpected answer", JSON.stringify(servers).slice(0, 200)); return stun; }
    iceCache = { at: Date.now(), servers: [...stun, ...servers] };
    return iceCache.servers;
  } catch (e) {
    console.warn("turn credentials", e instanceof Error ? e.message : e);
    return stun;
  }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (!ORIGINS.includes(origin)) return new Response(null, { status: 403 });
  const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, content-type, x-notify-key", "Content-Type": "application/json", Vary: "Origin" };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "body" }, 400); }
  const action = String(body.action ?? "");
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 400);

  // Staff only: make a personal link. The token goes back once, to the caller, and is never stored.
  if (action === "admin_link") {
    const secret = Deno.env.get("NOTIFY_SECRET");
    let allowed = !!secret && req.headers.get("x-notify-key") === secret;
    if (!allowed && req.headers.get("authorization")) {
      const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("authorization")! } } });
      const { data } = await caller.rpc("is_admin");
      allowed = data === true;
    }
    if (!allowed) return json({ error: "forbidden" }, 403);
    const type = String(body.type ?? "");
    if (!["participant", "host", "test"].includes(type)) return json({ error: "type" }, 400);
    const p = await rpc<{ id: string; code: string }>("study_participant_new", { p_type: type, p_application: body.application_id ?? null, p_label: body.label ?? null });
    const token = newToken();
    await rpc("study_link_add", { p_participant: p.id, p_hash: await sha256(token), p_purpose: "study", p_expires: null });
    return json({ ok: true, code: p.code, participant_id: p.id, link: `https://accentstudio.io/voice-study#${token}` });
  }

  const token = String(body.token ?? "");
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return json({ error: "unknown" });
  const [dev, br] = device(ua);
  const opened = await rpc<{ error?: string; participant_id?: string }>("study_open", { p_hash: await sha256(token), p_purpose: "study", p_ua: ua, p_device: dev, p_browser: br });
  if (opened.error) return json({ error: opened.error });
  const me = opened.participant_id!;

  try {
    switch (action) {
      case "state":
        return json(await rpc("study_state", { p_participant: me }));
      case "consent":
        return json(await rpc("study_consent", { p_participant: me, p_kind: String(body.kind ?? "consent"), p_version: body.version ?? null, p_sha: body.sha ?? null, p_name: body.name ?? null, p_answers: body.answers ?? {}, p_ua: ua }));
      case "bank":
        return json(await rpc("study_bank_save", { p_participant: me, p_bank: String(body.bank ?? ""), p_number: String(body.number ?? ""), p_name: String(body.name ?? "") }));
      case "confirm":
        return json(await rpc("study_bank_confirm", { p_participant: me }));
      case "wait":
        return json(await rpc("study_wait", { p_participant: me, p_leave: body.leave === true }));
      case "ice":
        return json({ ice: await iceServers() });
      case "tick":
        return json(await rpc("study_tick", { p_participant: me, p_scene: body.scene, p_connected: body.connected === true, p_receiving: body.receiving === true, p_offset_ms: typeof body.offset_ms === "number" ? Math.round(body.offset_ms) : null, p_connection: body.connection ?? null }));
      case "scene_end":
        return json(await rpc("study_scene_end", { p_participant: me, p_scene: body.scene, p_reason: ["left", "partner_gone", "done"].includes(String(body.reason)) ? body.reason : "left" }));
      case "segment_new": {
        const seg = await rpc<{ error?: string; id: string; path: string; received: boolean }>("study_segment_new", { p_participant: me, p_scene: body.scene, p_seq: Number(body.seq) || 1, p_mime: String(body.mime ?? "audio/webm").slice(0, 60), p_offset_ms: typeof body.offset_ms === "number" ? Math.round(body.offset_ms) : null });
        if (seg.error) return json(seg);
        const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(seg.path, { upsert: true });
        if (error) return json({ error: "upload_url" }, 500);
        return json({ id: seg.id, path: seg.path, received: seg.received, upload_token: data.token });
      }
      case "segment_done":
        return json(await rpc("study_segment_done", { p_participant: me, p_segment: body.segment, p_bytes: Number(body.bytes) || 0, p_seconds: Number(body.seconds) || 0 }));
      // Test links only: signed links to both tracks of the person's last call, for the recording check script.
      // Test recordings never enter the dataset, so a tester hearing their own test call is fine.
      case "test_tracks": {
        const st = await rpc<{ participant: { is_test: boolean } }>("study_state", { p_participant: me });
        if (!st.participant.is_test) return json({ error: "forbidden" }, 403);
        const { data: segs, error } = await db.from("study_segments").select("id, scene_id, participant_id, seq, path, mime, bytes, seconds, offset_ms, received_at, study_scenes!inner(scene_no, call_id, started_at, ended_at, connected_seconds, a_offset_ms, b_offset_ms, study_calls!inner(id, a_id, b_id, is_test, a_connection, b_connection, drops, created_at))")
          .or(`a_id.eq.${me},b_id.eq.${me}`, { referencedTable: "study_scenes.study_calls" }).order("seq");
        if (error) return json({ error: "server" }, 500);
        const rows = (segs ?? []).filter((g) => (g as { study_scenes: { study_calls: { is_test: boolean } } }).study_scenes.study_calls.is_test);
        const out = [];
        for (const g of rows) {
          const { data: u } = await db.storage.from(BUCKET).createSignedUrl(g.path, 3600);
          out.push({ ...g, url: u?.signedUrl ?? null });
        }
        return json({ segments: out });
      }
      case "event":
        await rpc("study_event", { p_participant: me, p_call: body.call ?? null, p_scene: body.scene ?? null, p_kind: String(body.kind ?? "note").slice(0, 40), p_data: body.data ?? null });
        return json({ ok: true });
      default:
        return json({ error: "action" }, 400);
    }
  } catch (e) {
    console.error(action, e instanceof Error ? e.message : e);
    return json({ error: "server" }, 500);
  }
});
