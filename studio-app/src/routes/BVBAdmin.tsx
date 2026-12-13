import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Logo } from "@/components/Logo";

interface Cohort {
  id: string;
  study_id: string;
  cohort_label: string;
  cohort_number: number;
  target_speakers: number;
  is_baseline: boolean;
  status: string;
}

interface Participant {
  id: string;
  prolific_pid: string;
  study_id: string | null;
  accent_group: string | null;
  self_described_accent: string | null;
  region_current: string | null;
  region_raised: string | null;
  first_language: string | null;
  age_band: string | null;
  gender: string | null;
  status: string;
  source: string;
  recordings_uploaded: number;
  consent_corpus_optional: boolean;
  consent_bvb_deposit: boolean;
  headset_used: boolean | null;
  recording_environment: string | null;
  started_at: string;
  completed_at: string | null;
}

interface Recording {
  id: string;
  participant_id: string;
  utterance_id: string | null;
  storage_path: string;
  mp4_storage_path: string | null;
  duration_ms: number | null;
  mime_type: string | null;
  sample_rate_hz: number | null;
  peak_dbfs: number | null;
  rms_dbfs: number | null;
  qc_status: string;
  qc_note: string | null;
  upload_status: string;
  take_number: number;
  is_current_take: boolean;
  created_at: string;
  utterance_code?: string;
  utterance_text?: string;
}

type QCStatus = "unreviewed" | "approved" | "flagged" | "rejected";
const QC_STATUSES: QCStatus[] = ["unreviewed", "approved", "flagged", "rejected"];

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
function dur(ms: number | null): string {
  if (!ms) return "--";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
}

const BUCKET = "bvb-recordings";
/** The upload queue stores the file before its row, so a newer file with no row may be a live upload. */
const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

interface BucketFile {
  path: string;
  size: number | null;
  createdAt: string | null;
}

const fileName = (path: string) => path.split("/").pop() ?? path;

/** The WebM and MP4 paths of a recording, once each (a native MP4 recording is its own copy). */
const filesOf = (r: Recording) =>
  [...new Set([r.storage_path, r.mp4_storage_path].filter((p): p is string => !!p))];

const isRecent = (f: BucketFile) => !f.createdAt || Date.now() - new Date(f.createdAt).getTime() < ORPHAN_MIN_AGE_MS;

function kb(bytes: number | null): string {
  return bytes == null ? "--" : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Every file under prefix. Storage lists one folder at a time; folders come back with no id. */
async function listBucket(prefix: string, depth = 0): Promise<BucketFile[]> {
  const out: BucketFile[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(BUCKET).list(prefix, { limit: 1000, offset });
    if (error) throw error;
    for (const item of data ?? []) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) {
        if (depth < 6) out.push(...(await listBucket(path, depth + 1)));
      } else {
        const size = (item.metadata as { size?: number } | null)?.size;
        out.push({ path, size: typeof size === "number" ? size : null, createdAt: item.created_at ?? null });
      }
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

export function BVBAdmin({ onBack }: { onBack: () => void }) {
  const [cohorts, setCohorts] = useState<Cohort[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [recordings, setRecordings] = useState<Recording[]>([]);
  const [utterances, setUtterances] = useState<Record<string, { code: string; text: string }>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [openPid, setOpenPid] = useState<string | null>(null);
  const [audio, setAudio] = useState<Record<string, string>>({});
  const [qcDraft, setQcDraft] = useState<Record<string, { status: QCStatus; note: string }>>({});
  const [saving, setSaving] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | string>("all");
  const [sourceFilter, setSourceFilter] = useState<"all" | "prolific" | "volunteer">("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [orphans, setOrphans] = useState<BucketFile[] | null>(null);
  const [scanning, setScanning] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    const [cRes, pRes, rRes, uRes] = await Promise.all([
      supabase.from("bvb_cohorts").select("*").order("cohort_number"),
      supabase.from("bvb_participants").select("*").order("started_at", { ascending: false }),
      supabase.from("bvb_recordings").select("*").order("created_at", { ascending: false }),
      supabase.from("bvb_utterances").select("id,utterance_code,text").eq("active", true),
    ]);
    if (cRes.error) setErr(cRes.error.message);
    if (pRes.error) setErr(pRes.error.message);
    if (rRes.error) setErr(rRes.error.message);

    setCohorts((cRes.data ?? []) as Cohort[]);
    setParticipants((pRes.data ?? []) as Participant[]);
    setRecordings((rRes.data ?? []) as Recording[]);

    const uMap: Record<string, { code: string; text: string }> = {};
    for (const u of (uRes.data ?? []) as { id: string; utterance_code: string; text: string }[]) {
      uMap[u.id] = { code: u.utterance_code, text: u.text };
    }
    setUtterances(uMap);
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const stats = useMemo(() => {
    const total = participants.length;
    const completed = participants.filter((p) => p.status === "completed").length;
    const rTotal = recordings.length;
    const uploaded = recordings.filter((r) => r.upload_status === "uploaded").length;
    const reviewed = recordings.filter((r) => r.qc_status !== "unreviewed").length;
    const approved = recordings.filter((r) => r.qc_status === "approved").length;
    const flagged = recordings.filter((r) => r.qc_status === "flagged").length;
    const rejected = recordings.filter((r) => r.qc_status === "rejected").length;
    return { total, completed, rTotal, uploaded, reviewed, approved, flagged, rejected };
  }, [participants, recordings]);

  const cohortMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of cohorts) m[c.study_id] = c.cohort_label;
    return m;
  }, [cohorts]);

  const visibleParticipants = useMemo(() => {
    return participants.filter(
      (p) =>
        (filter === "all" || p.study_id === filter) &&
        (sourceFilter === "all" || (p.source ?? "prolific") === sourceFilter),
    );
  }, [participants, filter, sourceFilter]);

  const sourceCounts = useMemo(() => {
    const prolific = participants.filter((p) => (p.source ?? "prolific") === "prolific").length;
    return { prolific, volunteer: participants.length - prolific };
  }, [participants]);

  const recordingsFor = useCallback(
    (pid: string) => recordings.filter((r) => r.participant_id === pid),
    [recordings],
  );

  const play = async (path: string) => {
    if (audio[path]) return;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600);
    if (error || !data) {
      setErr(`Could not get audio URL: ${error?.message ?? "unknown"}`);
      return;
    }
    setAudio((m) => ({ ...m, [path]: data.signedUrl }));
  };

  const download = async (path: string) => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60, { download: fileName(path) });
    if (error || !data) {
      setErr(`Could not download ${fileName(path)}: ${error?.message ?? "unknown"}`);
      return;
    }
    const a = document.createElement("a");
    a.href = data.signedUrl;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  /** Deletes the row, then its WebM and MP4 files. Row first: a file left behind shows up under "Files with no row". */
  const deleteRecording = async (r: Recording) => {
    const files = filesOf(r);
    const ok = window.confirm(
      `Delete this recording for good?\n\n${files.join("\n")}\n\n` +
        `The table row and ${files.length === 1 ? "this file" : "both files"} will be removed. This cannot be undone.`,
    );
    if (!ok) return;
    setBusy(r.id);
    setErr(null);
    const { data: gone, error } = await supabase.from("bvb_recordings").delete().eq("id", r.id).select("id");
    if (error || !gone?.length) {
      setErr(`Could not delete the row: ${error?.message ?? "not allowed (admins only)"}`);
      setBusy(null);
      return;
    }
    setRecordings((rs) => rs.filter((x) => x.id !== r.id));
    const { data: removed, error: fileErr } = await supabase.storage.from(BUCKET).remove(files);
    if (fileErr || (removed?.length ?? 0) < files.length) {
      setErr(`Row deleted, but not every file was (${fileErr?.message ?? "see Files with no row"}).`);
    }
    setBusy(null);
  };

  const findOrphans = async () => {
    setScanning(true);
    setErr(null);
    try {
      // Fresh list of every path a row points at, so a row written since the page loaded counts.
      const { data: rows, error } = await supabase.from("bvb_recordings").select("storage_path,mp4_storage_path");
      if (error) throw error;
      const known = new Set<string>();
      for (const row of (rows ?? []) as { storage_path: string; mp4_storage_path: string | null }[]) {
        known.add(row.storage_path);
        if (row.mp4_storage_path) known.add(row.mp4_storage_path);
      }
      const all = await listBucket("");
      setOrphans(all.filter((f) => !known.has(f.path)).sort((a, b) => a.path.localeCompare(b.path)));
    } catch (e) {
      setErr(`Could not list files: ${e instanceof Error ? e.message : "unknown"}`);
    } finally {
      setScanning(false);
    }
  };

  const deleteOrphans = async (paths: string[]) => {
    if (paths.length === 0) return;
    const ok = window.confirm(
      `Delete ${paths.length === 1 ? "this file" : `these ${paths.length} files`} for good?\n\n${paths.join("\n")}\n\nThis cannot be undone.`,
    );
    if (!ok) return;
    setBusy("orphans");
    setErr(null);
    const { data: removed, error } = await supabase.storage.from(BUCKET).remove(paths);
    const gone = new Set((removed ?? []).map((o) => o.name));
    setOrphans((list) => (list ?? []).filter((f) => !gone.has(f.path)));
    if (error || gone.size < paths.length) {
      setErr(`Deleted ${gone.size} of ${paths.length} files${error ? `: ${error.message}` : " (admins only)"}.`);
    }
    setBusy(null);
  };

  const saveQC = async (recId: string) => {
    const draft = qcDraft[recId];
    if (!draft) return;
    setSaving(recId);
    const { error } = await supabase
      .from("bvb_recordings")
      .update({ qc_status: draft.status, qc_note: draft.note || null, qc_reviewed_at: new Date().toISOString() })
      .eq("id", recId);
    if (error) setErr(`QC save failed: ${error.message}`);
    else {
      setRecordings((rs) =>
        rs.map((r) => (r.id === recId ? { ...r, qc_status: draft.status, qc_note: draft.note || null } : r)),
      );
    }
    setSaving(null);
  };

  const exportCsv = () => {
    const header = "participant_code,source,study_id,cohort,accent_group,self_described_accent,region_current,region_raised,first_language,age_band,gender,status,recordings_uploaded,consent_corpus,consent_bvb,headset,environment,started,completed";
    const lines = participants.map((p) =>
      [p.prolific_pid, p.source ?? "prolific", p.study_id ?? "", cohortMap[p.study_id ?? ""] ?? "", p.accent_group ?? "", p.self_described_accent ?? "", p.region_current ?? "", p.region_raised ?? "", p.first_language ?? "", p.age_band ?? "", p.gender ?? "", p.status, p.recordings_uploaded, p.consent_corpus_optional, p.consent_bvb_deposit, p.headset_used ?? "", p.recording_environment ?? "", p.started_at, p.completed_at ?? ""]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header, ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bvb-participants-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="app ankara studio-ank">
      <div className="topbar">
        <button type="button" className="sx-link" onClick={onBack}>&#8249; back</button>
        <Logo height={22} tone="mono" />
      </div>

      <div className="shell wide">
        <div className="sx-head">
          <div>
            <div className="eyebrow">British Voices Bank</div>
            <h1 className="h1">Admin dashboard</h1>
          </div>
        </div>

        {err && <div className="bvb-admin-err">{err}</div>}

        {/* Stats row */}
        <div className="bvb-admin-stats">
          <div className="bvb-stat">
            <span className="bvb-stat-num">{stats.total}</span>
            <span className="bvb-stat-label">Participants</span>
          </div>
          <div className="bvb-stat">
            <span className="bvb-stat-num">{stats.completed}</span>
            <span className="bvb-stat-label">Completed</span>
          </div>
          <div className="bvb-stat">
            <span className="bvb-stat-num">{stats.rTotal}</span>
            <span className="bvb-stat-label">Recordings</span>
          </div>
          <div className="bvb-stat">
            <span className="bvb-stat-num">{stats.uploaded}</span>
            <span className="bvb-stat-label">Uploaded</span>
          </div>
          <div className="bvb-stat">
            <span className="bvb-stat-num">{stats.approved}</span>
            <span className="bvb-stat-label">Approved</span>
          </div>
          <div className="bvb-stat">
            <span className="bvb-stat-num">{stats.flagged}</span>
            <span className="bvb-stat-label">Flagged</span>
          </div>
        </div>

        {/* Source filter chips: paid Prolific study vs case study volunteers */}
        <div className="bvb-admin-bar" role="group" aria-label="Source filter">
          <button
            type="button"
            aria-pressed={sourceFilter === "all"}
            className={`bvb-chip${sourceFilter === "all" ? " on" : ""}`}
            onClick={() => setSourceFilter("all")}
          >
            All sources {participants.length}
          </button>
          <button
            type="button"
            aria-pressed={sourceFilter === "prolific"}
            className={`bvb-chip${sourceFilter === "prolific" ? " on" : ""}`}
            onClick={() => setSourceFilter("prolific")}
          >
            Prolific {sourceCounts.prolific}
          </button>
          <button
            type="button"
            aria-pressed={sourceFilter === "volunteer"}
            className={`bvb-chip${sourceFilter === "volunteer" ? " on" : ""}`}
            onClick={() => setSourceFilter("volunteer")}
          >
            Volunteers {sourceCounts.volunteer}
          </button>
        </div>

        {/* Cohort filter chips */}
        {cohorts.length > 0 && (
          <div className="bvb-admin-bar" role="group" aria-label="Cohort filter">
            <button
              type="button"
              aria-pressed={filter === "all"}
              className={`bvb-chip${filter === "all" ? " on" : ""}`}
              onClick={() => setFilter("all")}
            >
              All {participants.length}
            </button>
            {cohorts.map((c) => {
              const n = participants.filter((p) => p.study_id === c.study_id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={filter === c.study_id}
                  className={`bvb-chip${filter === c.study_id ? " on" : ""}`}
                  onClick={() => setFilter(c.study_id)}
                >
                  {c.cohort_label} {n}/{c.target_speakers}
                </button>
              );
            })}
          </div>
        )}

        <div className="bvb-admin-actions">
          <button type="button" className="bvb-btn bvb-btn-sm" onClick={() => void load()} disabled={loading}>
            {loading ? "Loading..." : "Refresh"}
          </button>
          <button type="button" className="bvb-btn bvb-btn-sm" onClick={exportCsv} disabled={participants.length === 0}>
            Export CSV
          </button>
        </div>

        {/* Participant list */}
        {loading && participants.length === 0 && <div className="bvb-admin-empty">Loading BVB data...</div>}

        <div className="bvb-admin-list">
          {visibleParticipants.map((p) => {
            const recs = recordingsFor(p.id);
            const isOpen = openPid === p.id;
            const isVolunteer = (p.source ?? "prolific") === "volunteer";
            const cohortLabel = isVolunteer
              ? "Case study"
              : cohortMap[p.study_id ?? ""] ?? p.study_id ?? "No cohort";

            return (
              <div key={p.id} className={`bvb-admin-row${isOpen ? " open" : ""}`}>
                <button type="button" className="bvb-admin-row-head" onClick={() => setOpenPid(isOpen ? null : p.id)}>
                  <span className="bvb-admin-pid">{p.prolific_pid.slice(0, 8)}...</span>
                  <span className={`bvb-chip${p.status === "completed" ? " bvb-chip-mint" : p.status === "started" ? " bvb-chip-gold" : " bvb-chip-cream"}`}>
                    {p.status}
                  </span>
                  {isVolunteer && <span className="bvb-chip bvb-chip-xs bvb-chip-lilac">volunteer</span>}
                  <span className="bvb-admin-meta">{cohortLabel}</span>
                  <span className="bvb-admin-meta">{p.accent_group ?? "--"}</span>
                  <span className="bvb-admin-meta">{recs.length} rec{recs.length !== 1 ? "s" : ""}</span>
                  <span className="bvb-admin-meta">{when(p.started_at)}</span>
                  <span className="bvb-admin-chevron">{isOpen ? "▲" : "▼"}</span>
                </button>

                {isOpen && (
                  <div className="bvb-admin-detail">
                    <div className="bvb-admin-grid">
                      <div><strong>Accent group</strong><br />{p.accent_group ?? "--"}</div>
                      <div><strong>Self-described</strong><br />{p.self_described_accent ?? "--"}</div>
                      <div><strong>Region (current)</strong><br />{p.region_current ?? "--"}</div>
                      <div><strong>Region (raised)</strong><br />{p.region_raised ?? "--"}</div>
                      <div><strong>First language</strong><br />{p.first_language ?? "--"}</div>
                      <div><strong>Age band</strong><br />{p.age_band ?? "--"}</div>
                      <div><strong>Gender</strong><br />{p.gender ?? "--"}</div>
                      <div><strong>Headset</strong><br />{p.headset_used === true ? "Yes" : p.headset_used === false ? "No" : "--"}</div>
                      <div><strong>Environment</strong><br />{p.recording_environment ?? "--"}</div>
                      <div><strong>Corpus consent</strong><br />{p.consent_corpus_optional ? "Yes" : "No"}</div>
                      <div><strong>BVB deposit consent</strong><br />{p.consent_bvb_deposit ? "Yes" : "No"}</div>
                      <div><strong>Uploaded</strong><br />{p.recordings_uploaded}</div>
                    </div>

                    {recs.length === 0 && <p className="bvb-admin-empty">No recordings yet.</p>}

                    {recs.map((r) => {
                      const utt = r.utterance_id ? utterances[r.utterance_id] : null;
                      const draft = qcDraft[r.id] ?? { status: r.qc_status as QCStatus, note: r.qc_note ?? "" };
                      return (
                        <div key={r.id} className={`bvb-admin-rec qc-${r.qc_status}`}>
                          <div className="bvb-admin-rec-head">
                            <span className="bvb-admin-rec-code">{utt?.code ?? "FREE"}</span>
                            <span className="bvb-admin-rec-dur">{dur(r.duration_ms)}</span>
                            <span className={`bvb-chip bvb-chip-xs${r.upload_status === "uploaded" ? " bvb-chip-mint" : r.upload_status === "failed" ? " bvb-chip-coral" : " bvb-chip-cream"}`}>
                              {r.upload_status}
                            </span>
                            <span className={`bvb-chip bvb-chip-xs${r.qc_status === "approved" ? " bvb-chip-mint" : r.qc_status === "flagged" ? " bvb-chip-gold" : r.qc_status === "rejected" ? " bvb-chip-coral" : ""}`}>
                              {r.qc_status}
                            </span>
                            {r.peak_dbfs != null && (
                              <span className="bvb-admin-rec-db">peak {Number(r.peak_dbfs).toFixed(1)} dBFS</span>
                            )}
                          </div>

                          {utt && <p className="bvb-admin-rec-text">{utt.text}</p>}

                          {r.upload_status === "uploaded" && (
                            <>
                              {[
                                { path: r.storage_path, label: r.mp4_storage_path ? "Play original" : "Play" },
                                ...(r.mp4_storage_path ? [{ path: r.mp4_storage_path, label: "Play MP4" }] : []),
                              ].map(({ path, label }) =>
                                audio[path] ? (
                                  <audio key={path} src={audio[path]} controls aria-label={label} style={{ width: "100%", marginTop: 6 }} />
                                ) : (
                                  <button key={path} type="button" className="bvb-btn bvb-btn-xs" onClick={() => void play(path)}>
                                    {label}
                                  </button>
                                ),
                              )}
                            </>
                          )}

                          <div className="bvb-admin-rec-actions" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                            {r.upload_status === "uploaded" &&
                              filesOf(r).map((path) => (
                                <button key={path} type="button" className="bvb-btn bvb-btn-xs bvb-btn-ghost" onClick={() => void download(path)}>
                                  {filesOf(r).length === 1 ? "Download" : path === r.mp4_storage_path ? "Download MP4" : "Download original"}
                                </button>
                              ))}
                            <button
                              type="button"
                              className="bvb-btn bvb-btn-xs bvb-btn-coral"
                              disabled={busy === r.id}
                              onClick={() => void deleteRecording(r)}
                            >
                              {busy === r.id ? "Deleting..." : "Delete"}
                            </button>
                          </div>

                          <div className="bvb-admin-qc">
                            <div className="bvb-admin-qc-btns">
                              {QC_STATUSES.map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  className={`bvb-btn bvb-btn-xs ${draft.status === s ? (s === "approved" ? "bvb-btn-mint" : s === "flagged" ? "bvb-btn-gold" : s === "rejected" ? "bvb-btn-coral" : "bvb-btn-ink") : "bvb-btn-ghost"}`}
                                  onClick={() => setQcDraft((d) => ({ ...d, [r.id]: { ...draft, status: s } }))}
                                >
                                  {s}
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              className="bvb-admin-qc-note"
                              placeholder="QC note (optional)"
                              value={draft.note}
                              onChange={(e) => setQcDraft((d) => ({ ...d, [r.id]: { ...draft, note: e.target.value } }))}
                            />
                            <button
                              type="button"
                              className="bvb-btn bvb-btn-xs bvb-btn-mint"
                              disabled={saving === r.id || (draft.status === r.qc_status && (draft.note || "") === (r.qc_note || ""))}
                              onClick={() => void saveQC(r.id)}
                            >
                              {saving === r.id ? "Saving..." : "Save QC"}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {!loading && visibleParticipants.length === 0 && (
            <p className="bvb-admin-empty">No participants yet. Data will appear here once Prolific studies are live.</p>
          )}
        </div>

        <section className="bvb-admin-orphans" style={{ marginTop: 32 }}>
          <h2 className="h2">Files with no row</h2>
          <p className="bvb-admin-empty">
            Audio files in storage that no recording row points at, such as test uploads. Files from the last 24 hours
            are shown but can't be deleted here, because a live upload saves its file a moment before its row.
          </p>
          <button type="button" className="bvb-btn bvb-btn-xs" disabled={scanning} onClick={() => void findOrphans()}>
            {scanning ? "Looking..." : orphans ? "Look again" : "Look for files with no row"}
          </button>

          {orphans && orphans.length === 0 && <p className="bvb-admin-empty">None. Every file has a row.</p>}

          {orphans && orphans.length > 0 && (
            <>
              <ul style={{ listStyle: "none", padding: 0, margin: "12px 0" }}>
                {orphans.map((f) => (
                  <li key={f.path} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "6px 0", borderTop: "1px solid rgba(0,0,0,0.08)" }}>
                    <code style={{ flex: "1 1 320px", wordBreak: "break-all" }}>{f.path}</code>
                    <span>{kb(f.size)}</span>
                    <span>{f.createdAt ? new Date(f.createdAt).toLocaleString("en-GB") : "--"}</span>
                    <button type="button" className="bvb-btn bvb-btn-xs bvb-btn-ghost" onClick={() => void download(f.path)}>
                      Download
                    </button>
                    {isRecent(f) ? (
                      <span className="bvb-chip bvb-chip-xs bvb-chip-cream">under 24h</span>
                    ) : (
                      <button
                        type="button"
                        className="bvb-btn bvb-btn-xs bvb-btn-coral"
                        disabled={busy === "orphans"}
                        onClick={() => void deleteOrphans([f.path])}
                      >
                        Delete
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {orphans.filter((f) => !isRecent(f)).length > 1 && (
                <button
                  type="button"
                  className="bvb-btn bvb-btn-xs bvb-btn-coral"
                  disabled={busy === "orphans"}
                  onClick={() => void deleteOrphans(orphans.filter((f) => !isRecent(f)).map((f) => f.path))}
                >
                  {busy === "orphans" ? "Deleting..." : `Delete all ${orphans.filter((f) => !isRecent(f)).length} older than 24h`}
                </button>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
