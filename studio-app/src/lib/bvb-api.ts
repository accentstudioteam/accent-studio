import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase";

const headers = (pid: string) => ({
  apikey: SUPABASE_KEY,
  Authorization: `Bearer ${SUPABASE_KEY}`,
  "Content-Type": "application/json",
  Prefer: "return=representation",
  "x-bvb-prolific-pid": pid,
});

const BASE = `${SUPABASE_URL}/rest/v1`;

export interface BVBParticipant {
  id: string;
  prolific_pid: string;
  study_id: string | null;
  session_id: string | null;
  status: string;
  last_completed_order?: number;
  recorded_utterance_ids?: string[];
}

export interface BVBUtterance {
  id: string;
  utterance_code: string;
  text: string;
  category: string;
  display_order: number;
}

export async function fetchUtterances(): Promise<BVBUtterance[]> {
  const res = await fetch(`${BASE}/bvb_utterances?active=eq.true&order=display_order`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
  });
  if (!res.ok) throw new Error("Failed to load utterances");
  return res.json();
}

export async function findOrCreateParticipant(
  prolificPid: string,
  studyId: string | null,
  sessionId: string | null,
  source: "prolific" | "volunteer" = "prolific",
): Promise<{ participant: BVBParticipant; resumed: boolean }> {
  const existing = await fetch(
    `${BASE}/bvb_participants?prolific_pid=eq.${encodeURIComponent(prolificPid)}&select=id,prolific_pid,study_id,session_id,status`,
    { headers: headers(prolificPid) },
  );
  if (!existing.ok) throw new Error("Failed to check participant");
  const rows: BVBParticipant[] = await existing.json();
  if (rows.length > 0) {
    const p = rows[0];
    const [prog, recs] = await Promise.all([
      fetch(
        `${BASE}/bvb_sessions_progress?participant_id=eq.${p.id}&select=last_completed_order`,
        { headers: headers(prolificPid) },
      ),
      fetch(
        `${BASE}/bvb_recordings?participant_id=eq.${p.id}&is_current_take=eq.true&select=utterance_id`,
        { headers: headers(prolificPid) },
      ),
    ]);
    if (prog.ok) {
      const progRows = await prog.json();
      if (progRows.length > 0) p.last_completed_order = progRows[0].last_completed_order;
    }
    if (recs.ok) {
      const recRows: { utterance_id: string | null }[] = await recs.json();
      p.recorded_utterance_ids = recRows.map((r) => r.utterance_id).filter(Boolean) as string[];
    }
    return { participant: p, resumed: true };
  }

  const res = await fetch(`${BASE}/bvb_participants`, {
    method: "POST",
    headers: headers(prolificPid),
    body: JSON.stringify({
      prolific_pid: prolificPid,
      study_id: studyId,
      session_id: sessionId,
      source,
      user_agent: navigator.userAgent,
      device_type: /iPhone|iPad|iPod/i.test(navigator.userAgent) ? "ios" : /Android/i.test(navigator.userAgent) ? "android" : "desktop",
      browser: detectBrowser(),
      os: detectOS(),
    }),
  });
  if (!res.ok) throw new Error("Failed to create participant");
  const created: BVBParticipant[] = await res.json();
  return { participant: created[0], resumed: false };
}

export async function updateParticipant(
  pid: string,
  participantId: string,
  data: Record<string, unknown>,
): Promise<void> {
  const res = await fetch(`${BASE}/bvb_participants?id=eq.${participantId}`, {
    method: "PATCH",
    headers: headers(pid),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to update participant");
}

export async function insertRecording(
  pid: string,
  data: Record<string, unknown>,
): Promise<{ id: string }> {
  const res = await fetch(`${BASE}/bvb_recordings`, {
    method: "POST",
    headers: { ...headers(pid), Prefer: "return=representation" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error("Failed to save recording metadata");
  const rows = await res.json();
  return rows[0];
}

export async function saveProgress(
  pid: string,
  participantId: string,
  lastOrder: number,
): Promise<void> {
  const res = await fetch(`${BASE}/bvb_sessions_progress`, {
    method: "POST",
    headers: { ...headers(pid), Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      participant_id: participantId,
      last_completed_order: lastOrder,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!res.ok) throw new Error("Failed to save progress");
}

export async function uploadBVBRecording(
  path: string,
  blob: Blob,
  contentType: string,
  onProgress: (pct: number) => void,
): Promise<{ bytes: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${SUPABASE_URL}/storage/v1/object/bvb-recordings/${path}`);
    xhr.timeout = 120_000;
    xhr.setRequestHeader("apikey", SUPABASE_KEY);
    xhr.setRequestHeader("Authorization", `Bearer ${SUPABASE_KEY}`);
    xhr.setRequestHeader("Content-Type", contentType.split(";")[0]);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve({ bytes: blob.size });
      else reject(new Error(`Upload failed: ${xhr.status} ${xhr.responseText?.slice(0, 200)}`));
    };
    xhr.onerror = () => reject(new Error("Upload failed: network error"));
    xhr.ontimeout = () => reject(new Error("Upload timed out"));
    xhr.send(blob);
  });
}

export async function updateRecordingStatus(
  pid: string,
  recordingId: string,
  status: string,
): Promise<void> {
  await fetch(`${BASE}/bvb_recordings?id=eq.${recordingId}`, {
    method: "PATCH",
    headers: headers(pid),
    body: JSON.stringify({ upload_status: status }),
  });
}

export async function incrementRecordingsUploaded(
  pid: string,
  participantId: string,
): Promise<void> {
  await fetch(`${BASE}/rpc/bvb_increment_uploaded`, {
    method: "POST",
    headers: headers(pid),
    body: JSON.stringify({ p_participant_id: participantId }),
  }).catch(() => {});
}

function detectBrowser(): string {
  const ua = navigator.userAgent;
  if (/CriOS/i.test(ua)) return "Chrome iOS";
  if (/FxiOS/i.test(ua)) return "Firefox iOS";
  if (/EdgiOS/i.test(ua)) return "Edge iOS";
  if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) return "Safari";
  if (/Chrome/i.test(ua)) return "Chrome";
  if (/Firefox/i.test(ua)) return "Firefox";
  if (/Edg/i.test(ua)) return "Edge";
  return "Other";
}

function detectOS(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Android/i.test(ua)) return "Android";
  if (/Mac OS/i.test(ua)) return "macOS";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Linux/i.test(ua)) return "Linux";
  return "Other";
}
