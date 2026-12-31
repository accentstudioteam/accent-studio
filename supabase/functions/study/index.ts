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

// Relay credentials come from the server; the browser never sees a key. Three shapes are understood, in
// game_config: turn_static {app, username, credential, urls?} (a fixed credential from the Metered dashboard),
// metered_turn {app, secret} (a secret key, which makes a credential that dies after two hours), and the old
// metered_turn {app, key} (a credential's own API key, which fetches the server list).
const STUN = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
const METERED_URLS = ["turn:global.relay.metered.ca:80", "turn:global.relay.metered.ca:80?transport=tcp", "turn:global.relay.metered.ca:443", "turns:global.relay.metered.ca:443?transport=tcp"];
let iceCache: { at: number; servers: unknown[] } | null = null;
async function iceServers(): Promise<unknown[]> {
  if (iceCache && Date.now() - iceCache.at < 30 * 60_000) return iceCache.servers;
  try {
    const fixed = await rpc<{ app?: string; username?: string; credential?: string; urls?: string[] } | null>("game_setting", { k: "turn_static" }).catch(() => null);
    if (fixed?.username && fixed?.credential) {
      const urls = Array.isArray(fixed.urls) && fixed.urls.length ? fixed.urls : METERED_URLS;
      iceCache = { at: Date.now(), servers: [...STUN, { urls: "stun:stun.relay.metered.ca:80" }, ...urls.map((u) => ({ urls: u, username: fixed.username, credential: fixed.credential }))] };
      return iceCache.servers;
    }
    const m = await rpc<{ app?: string; key?: string; secret?: string } | null>("game_setting", { k: "metered_turn" });
    if (!m?.app) return STUN;
    let apiKey = m.key ?? null;
    if (m.secret) {
      // A fresh credential that expires: the browser only ever holds something short-lived.
      const c = await fetch(`https://${m.app}.metered.live/api/v1/turn/credential?secretKey=${encodeURIComponent(m.secret)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ expiryInSeconds: 7200, label: "voice-study" }) });
      if (!c.ok) { console.warn("turn credential", c.status, (await c.text()).slice(0, 200)); return STUN; }
      const made = (await c.json()) as { apiKey?: string; username?: string; password?: string };
      if (made.username && made.password) {
        iceCache = { at: Date.now(), servers: [...STUN, { urls: "stun:stun.relay.metered.ca:80" }, ...METERED_URLS.map((u) => ({ urls: u, username: made.username, credential: made.password }))] };
        return iceCache.servers;
      }
      apiKey = made.apiKey ?? null;
    }
    if (!apiKey) return STUN;
    const r = await fetch(`https://${m.app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}&expiryInSeconds=7200`);
    if (!r.ok) { console.warn("turn credentials", r.status, (await r.text()).slice(0, 200)); return STUN; }
    const servers = (await r.json()) as unknown;
    if (!Array.isArray(servers)) { console.warn("turn credentials: unexpected answer", JSON.stringify(servers).slice(0, 200)); return STUN; }
    iceCache = { at: Date.now(), servers: [...STUN, ...servers] };
    return iceCache.servers;
  } catch (e) {
    console.warn("turn credentials", e instanceof Error ? e.message : e);
    return STUN;
  }
}

// ---------------------------------------------------------------- props: the interactive layer on a scene
// Records the company side can open, cue cards that arrive for one side at a set moment, and events both see.
// Drafted by the model that writes the rally cards, in Pidgin, and saved as drafts for staff to review.
const PROPS_TOOL = {
  name: "write_props",
  description: "Return the props for this scene.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["records", "cues"],
    properties: {
      records: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["for", "title", "open_label", "fields", "english_note"],
          properties: {
            for: { type: "string", enum: ["customer", "agent"], description: "Which side can open this record." },
            title: { type: "string", description: "The record's name as shown on the phone, in Nigerian Pidgin." },
            open_label: { type: "string", description: "The button that opens it, in Nigerian Pidgin, three to five words." },
            fields: { type: "array", items: { type: "object", additionalProperties: false, required: ["label", "value"], properties: { label: { type: "string" }, value: { type: "string" } } }, description: "Four to eight short label and value pairs, labels in Nigerian Pidgin." },
            english_note: { type: "string", description: "What this record is and how it is meant to be used, in plain English, for the reviewer." },
          },
        },
      },
      cues: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["for", "at_seconds", "title", "text", "english_note"],
          properties: {
            for: { type: "string", enum: ["customer", "agent", "both"], description: "Who sees the cue." },
            at_seconds: { type: "integer", description: "How many seconds into the five-minute scene it appears, between 40 and 230." },
            title: { type: "string", description: "Two to four words, in Nigerian Pidgin." },
            text: { type: "string", description: "One or two sentences telling the person what has just happened or what to do next, in Nigerian Pidgin." },
            english_note: { type: "string", description: "The same cue in plain English, for the reviewer." },
          },
        },
      },
    },
  },
};
function propsSystem(): string {
  return [
    `You write props for Accent Studio's Nigerian Pidgin voice study. Two strangers are on a live five-minute phone call. Each has a scenario card: one plays the customer, the other plays the company or trader side (we call that side the agent). They improvise the conversation in Nigerian Pidgin; nothing is scripted.`,
    `Props make the call interactive and keep it moving for the full five minutes:`,
    `· Records: things a side can open on their phone and read out. The agent side gets one or two, such as a customer record, a price list, a delivery schedule, an appointment book or a job quote. The customer side may get one, such as their own receipt or order message. Four to eight short fields each.`,
    `· Cues: cards that pop up for one side at a set moment with something new: a question to ask, a fact they have just learnt, a new offer, a change of mind. Two or three for each side, spread between 40 and 230 seconds, never two at the same second. Cues for the customer and for the agent should interlock so the call keeps going.`,
    `· At most one cue for both, an event they both learn at once.`,
    `Rules. Everything is invented. Names in records are made-up names that belong to nobody on the call, and the people are never asked to say their own names, phone numbers, addresses or account numbers. Any account number, phone number or reference in a record must look made up (sequential or repeating digits). Amounts are realistic naira. Keep to the situation on the card and to what that kind of company would really hold. No tribe, religion, region, class or politics as the problem; nobody is foolish, crooked or a stereotype. No crime, violence, illness or bereavement.`,
    `Write every title, open_label, field label, field value, cue title and cue text in Nigerian Pidgin, spelled exactly the way the card itself is spelled: plain Latin letters, ordinary spelling, no tone marks, accents or special letters. Copy the card's spelling style. Use commas and full stops only, never dashes. Write english_note in plain English for the reviewer.`,
  ].join("\n");
}
async function draftProps(model: string, card: { title: string; situation: string; persona_a: string; persona_b: string; english_note: string | null }, customer: "a" | "b") {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
  const user = [
    `The card:`, `Title: ${card.title}`, `Situation: ${card.situation}`, `Persona A: ${card.persona_a}`, `Persona B: ${card.persona_b}`,
    card.english_note ? `English note: ${card.english_note}` : "",
    `The customer is persona ${customer.toUpperCase()}. The agent is persona ${customer === "a" ? "B" : "A"}.`,
    `Write the props for this scene by calling the write_props tool.`,
  ].filter(Boolean).join("\n");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({ model, max_tokens: 4000, system: propsSystem(), tools: [PROPS_TOOL], tool_choice: { type: "tool", name: PROPS_TOOL.name }, messages: [{ role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error(`anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const out = await res.json();
  const call = (out.content ?? []).find((b: { type?: string; name?: string }) => b.type === "tool_use" && b.name === PROPS_TOOL.name) as { input?: unknown } | undefined;
  if (!call?.input) throw new Error("the model returned no props");
  return call.input;
}
async function propsModel(): Promise<string> {
  for (const k of ["plan_model", "gloss_model"]) {
    const v = await rpc<unknown>("game_setting", { k }).catch(() => null);
    const m = typeof v === "string" ? v : v && typeof v === "object" ? (v as { model?: string }).model : null;
    if (typeof m === "string" && m.trim()) return m.trim();
  }
  return "claude-sonnet-4-6";
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  const notifySecret = Deno.env.get("NOTIFY_SECRET");
  const byKey = !!notifySecret && req.headers.get("x-notify-key") === notifySecret;
  if (!ORIGINS.includes(origin) && !byKey) return new Response(null, { status: 403 });
  const headers = { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, content-type, x-notify-key", "Content-Type": "application/json", Vary: "Origin" };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "body" }, 400); }
  const action = String(body.action ?? "");
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 400);

  // The public list of outside services, for the /voice-study/services page. No token needed.
  if (action === "services") return json({ services: await rpc("study_services_public", {}) });

  // Staff actions, signed with the studio session (or the notify key from a job).
  if (action === "admin_props" || action === "admin_link" || action === "admin_tracks") {
    let allowed = byKey, staff = byKey;
    if (!allowed && req.headers.get("authorization")) {
      const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("authorization")! } } });
      const { data } = await caller.rpc("is_admin");
      allowed = data === true;
      const { data: st } = await caller.rpc("is_staff");
      staff = st === true;
    }
    // Linguists may play recordings; everything else is for admins.
    if (action === "admin_tracks") {
      if (!staff && !allowed) return json({ error: "forbidden" }, 403);
      const callId = String(body.call_id ?? "");
      const { data: segs, error } = await db.from("study_segments").select("id, path, study_scenes!inner(call_id)").eq("study_scenes.call_id", callId);
      if (error) return json({ error: "server" }, 500);
      const urls: Record<string, string> = {};
      for (const g of segs ?? []) { const { data: u } = await db.storage.from(BUCKET).createSignedUrl(g.path, 3600); if (u?.signedUrl) urls[g.id] = u.signedUrl; }
      return json({ urls });
    }
    if (!allowed) return json({ error: "forbidden" }, 403);
    if (action === "admin_props") {
      const list = (await rpc<{ id: string; customer?: string }[]>("study_setting", { k: "cards" })) ?? [];
      const wanted = typeof body.card_id === "string" ? list.filter((c) => c.id === body.card_id) : list;
      const model = await propsModel();
      const done: Record<string, string> = {};
      for (const c of wanted) {
        try {
          const { data: card } = await db.from("scenario_cards").select("title, situation, persona_a, persona_b, english_note").eq("id", c.id).single();
          if (!card) { done[c.id] = "no card"; continue; }
          const props = await draftProps(model, card, c.customer === "b" ? "b" : "a");
          await rpc("study_props_save", { p_card: c.id, p_props: props, p_model: model });
          done[c.id] = "ok";
        } catch (e) { done[c.id] = e instanceof Error ? e.message : String(e); }
      }
      return json({ ok: true, model, done });
    }
    // A link: for a new person, or a fresh one for an existing person (a resend). The token is returned once.
    const type = String(body.type ?? "test");
    if (!["participant", "host", "test"].includes(type)) return json({ error: "type" }, 400);
    let pid = typeof body.participant_id === "string" ? body.participant_id : null, code = "";
    if (pid) {
      const { data: ex } = await db.from("study_participants").select("id, code").eq("id", pid).maybeSingle();
      if (!ex) return json({ error: "no_participant" }, 404);
      code = ex.code;
    } else {
      const p = await rpc<{ id: string; code: string }>("study_participant_new", { p_type: type, p_application: body.application_id ?? null, p_label: body.label ?? null });
      pid = p.id; code = p.code;
    }
    if (typeof body.email === "string" && body.email.trim()) await db.from("study_participants").update({ email: body.email.trim().toLowerCase() }).eq("id", pid);
    const token = newToken();
    await rpc("study_link_add", { p_participant: pid, p_hash: await sha256(token), p_purpose: "study", p_expires: null });
    return json({ ok: true, code, participant_id: pid, link: `https://accentstudio.io/voice-study#${token}` });
  }

  const token = String(body.token ?? "");
  if (!/^[A-Za-z0-9_-]{32,64}$/.test(token)) return json({ error: "unknown" });
  const [dev, br] = device(ua);
  // A study link, or a bank link from an email (which only confirms or corrects the bank details).
  const hash = await sha256(token);
  let purpose: "study" | "bank" = "study";
  let opened = await rpc<{ error?: string; participant_id?: string }>("study_open", { p_hash: hash, p_purpose: "study", p_ua: ua, p_device: dev, p_browser: br });
  if (opened.error === "unknown") { opened = await rpc("study_open", { p_hash: hash, p_purpose: "bank", p_ua: ua, p_device: dev, p_browser: br }); purpose = "bank"; }
  if (opened.error) return json({ error: opened.error });
  const me = opened.participant_id!;
  if (purpose === "bank" && !["state", "bank", "confirm", "withdraw"].includes(action)) return json({ error: "bank_link" });

  try {
    switch (action) {
      case "state":
        return json({ ...(await rpc<Record<string, unknown>>("study_state", { p_participant: me })), link_purpose: purpose });
      case "withdraw":
        return json(await rpc("study_withdraw", { p_participant: me, p_kind: String(body.kind ?? ""), p_ua: ua }));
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
      // Test links only: the five study emails as HTML, for checking the design. Nothing is sent.
      case "test_mail_preview": {
        const st = await rpc<{ participant: { is_test: boolean } }>("study_state", { p_participant: me });
        if (!st.participant.is_test || !notifySecret) return json({ error: "forbidden" }, 403);
        const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/study-mail`, { method: "POST", headers: { "content-type": "application/json", "x-notify-key": notifySecret }, body: JSON.stringify({ action: "preview" }) });
        return json(await r.json());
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
