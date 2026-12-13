import { useCallback, useEffect, useRef, useState } from "react";
import { Logo } from "@/components/Logo";
import { useBVBRecorder, formatClock, type TrackSettings } from "@/lib/bvb-recorder";
import {
  fetchUtterances,
  findOrCreateParticipant,
  updateParticipant,
  saveProgress,
  type BVBParticipant,
  type BVBUtterance,
} from "@/lib/bvb-api";
import {
  enqueue,
  subscribe,
  resetQueue,
  type QueuedUpload,
} from "@/lib/bvb-upload-queue";

type Screen =
  | "missing_pid"
  | "welcome"
  | "already_completed"
  | "consent"
  | "background"
  | "mic_check"
  | "practice"
  | "utterances"
  | "free_speech"
  | "complete";

const CONSENT_VERSION = "bvb-study-1.0";

const ACCENT_GROUPS = [
  "Glaswegian", "Doric / North-East Scots", "Edinburgh / Lothian",
  "Welsh English", "Northern Irish", "Scouse (Liverpool)", "Mancunian (Manchester)",
  "Geordie (North East England)", "Yorkshire", "Brummie (Birmingham / West Midlands)",
  "West Country", "East Anglian", "Multicultural London English",
  "RP / Southern Standard", "Scottish Gaelic speaker", "Welsh speaker",
  "Polish-accented English", "Romanian-accented English", "Arabic-accented English",
  "Urdu/Punjabi-accented English", "Bengali/Sylheti-accented English",
  "Gujarati-accented English", "Somali-accented English", "Kurdish-accented English",
  "Other UK accent", "Other",
];

const AGE_BANDS = ["18-24", "25-34", "35-44", "45-54", "55-64", "65+", "Prefer not to say"];
const GENDERS = ["Woman", "Man", "Non-binary", "Prefer not to say"];
const ENVIRONMENTS = ["Quiet room", "Busy room", "Outdoors", "In a vehicle"];

const COMPLETION_CODE = import.meta.env.VITE_BVB_COMPLETION_CODE ?? "";
const PROLIFIC_RETURN = COMPLETION_CODE
  ? `https://app.prolific.com/submissions/complete?cc=${encodeURIComponent(COMPLETION_CODE)}`
  : "";

function hashSHA256(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  return crypto.subtle.digest("SHA-256", buf).then((h) =>
    Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join(""),
  );
}

function buildRecordingMetadata(
  participant: BVBParticipant,
  uttId: string | null,
  path: string,
  duration: number,
  blob: Blob,
  mime: string,
  takeNum: number,
  peakDbfs: number,
  rmsDbfs: number,
  ts: TrackSettings | null,
): Record<string, unknown> {
  return {
    participant_id: participant.id,
    utterance_id: uttId,
    storage_path: path,
    duration_ms: Math.round(duration * 1000),
    file_size_bytes: blob.size,
    mime_type: mime,
    codec: codecFromMime(mime),
    // A native AAC recording is its own MP4 copy; anything else is converted after upload.
    mp4_storage_path: isAacMp4(mime) ? path : null,
    mp4_file_size_bytes: isAacMp4(mime) ? blob.size : null,
    sample_rate_hz: ts?.sampleRate ?? null,
    channels: ts?.channelCount ?? null,
    take_number: takeNum,
    is_current_take: true,
    peak_dbfs: isFinite(peakDbfs) ? Number(peakDbfs.toFixed(2)) : null,
    rms_dbfs: isFinite(rmsDbfs) ? Number(rmsDbfs.toFixed(2)) : null,
    audio_processing_disabled: ts ? !(ts.echoCancellation || ts.noiseSuppression || ts.autoGainControl) : null,
    actual_echo_cancellation: ts?.echoCancellation ?? null,
    actual_noise_suppression: ts?.noiseSuppression ?? null,
    actual_auto_gain_control: ts?.autoGainControl ?? null,
    actual_sample_rate: ts?.sampleRate ?? null,
  };
}

/** The codec the browser reports, e.g. "mp4a.40.2" or "opus"; null when it names none. */
function codecFromMime(mime: string): string | null {
  const m = /codecs="?([^";,]+)/i.exec(mime);
  return m ? m[1].trim().toLowerCase() : null;
}

/** AAC in MP4. Safari reports plain "audio/mp4", and AAC is the only codec it records there. */
function isAacMp4(mime: string): boolean {
  if (!mime.includes("mp4")) return false;
  const codec = codecFromMime(mime);
  return codec === null || codec.startsWith("mp4a");
}

function fileExtFromMime(mime: string): string {
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

const VOLUNTEER_CODE_KEY = "bvb_volunteer_code";

function getVolunteerCode(): string {
  try {
    const existing = localStorage.getItem(VOLUNTEER_CODE_KEY);
    if (existing) return existing;
  } catch {
    // storage unavailable: fall through to a per-session code
  }
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const code = "vol_" + Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(VOLUNTEER_CODE_KEY, code);
  } catch {
    // per-session only; resume across reloads will not work but recording still does
  }
  return code;
}

export function BVBStudy({ volunteer = false }: { volunteer?: boolean }) {
  const params = new URLSearchParams(window.location.search);
  const [prolificPid] = useState(() => (volunteer ? getVolunteerCode() : params.get("PROLIFIC_PID") ?? ""));
  const studyId = volunteer ? "volunteer" : params.get("STUDY_ID") ?? "";
  const sessionId = volunteer ? "" : params.get("SESSION_ID") ?? "";

  const [screen, setScreen] = useState<Screen>(prolificPid ? "welcome" : "missing_pid");
  const [participant, setParticipant] = useState<BVBParticipant | null>(null);
  const [utterances, setUtterances] = useState<BVBUtterance[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [recordedIds, setRecordedIds] = useState<Set<string>>(new Set());

  // Consent state
  const [c1, setC1] = useState(false);
  const [c2, setC2] = useState(false);
  const [c3, setC3] = useState(false);
  const [c4, setC4] = useState(false);
  const [c5, setC5] = useState(false);

  // Background form
  const [accentGroup, setAccentGroup] = useState("");
  const [selfAccent, setSelfAccent] = useState("");
  const [regionCurrent, setRegionCurrent] = useState("");
  const [regionRaised, setRegionRaised] = useState("");
  const [yearsInRegion, setYearsInRegion] = useState("");
  const [firstLanguage, setFirstLanguage] = useState("");
  const [otherLanguages, setOtherLanguages] = useState("");
  const [ageBand, setAgeBand] = useState("");
  const [gender, setGender] = useState("");
  const [environment, setEnvironment] = useState("");
  const [headset, setHeadset] = useState<boolean | null>(null);

  // Mic check
  const [micPermission, setMicPermission] = useState<"unknown" | "granted" | "denied">("unknown");

  // Track settings from mic check
  const [savedTrackSettings, setSavedTrackSettings] = useState<TrackSettings | null>(null);

  // Keep screen awake
  const wakeLockRef = useRef<WakeSentinel | null>(null);
  useEffect(() => {
    if ("wakeLock" in navigator && screen !== "complete" && screen !== "missing_pid" && screen !== "already_completed") {
      void (navigator as Navigator & { wakeLock: { request: (t: string) => Promise<WakeSentinel> } }).wakeLock
        .request("screen")
        .then((wl) => { wakeLockRef.current = wl; })
        .catch(() => {});
    }
    return () => { wakeLockRef.current?.release().catch(() => {}); };
  }, [screen]);

  // Warn on navigation away mid-session
  useEffect(() => {
    if (screen === "utterances" || screen === "free_speech" || screen === "practice") {
      const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
      window.addEventListener("beforeunload", handler);
      return () => window.removeEventListener("beforeunload", handler);
    }
  }, [screen]);

  // Load utterances on mount
  useEffect(() => {
    if (!prolificPid) return;
    fetchUtterances()
      .then((u) => setUtterances(u.filter((x) => x.category !== "free_speech")))
      .catch(() => setError("Failed to load study data. Please reload the page."));
    return () => resetQueue();
  }, [prolificPid]);

  const goToScreen = useCallback((s: Screen) => {
    setError(null);
    setScreen(s);
    window.scrollTo(0, 0);
  }, []);

  const handleStart = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { participant: p, resumed } = await findOrCreateParticipant(
        prolificPid, studyId, sessionId, volunteer ? "volunteer" : "prolific",
      );
      setParticipant(p);
      if (resumed && p.status === "completed") {
        goToScreen("already_completed");
        setLoading(false);
        return;
      }
      if (resumed && p.recorded_utterance_ids) {
        setRecordedIds(new Set(p.recorded_utterance_ids));
      }
      if (resumed && p.status === "consented") {
        goToScreen("background");
      } else if (resumed && (p.status === "in_progress")) {
        goToScreen("mic_check");
      } else {
        goToScreen("consent");
      }
    } catch {
      setError("Could not connect. Check your internet and try again.");
    }
    setLoading(false);
  }, [prolificPid, studyId, sessionId, volunteer, goToScreen]);

  const handleConsent = useCallback(async () => {
    if (!participant) return;
    setLoading(true);
    setError(null);
    try {
      const consentText = buildConsentText(c1, c2, c3, c4, c5);
      const sha = await hashSHA256(consentText);
      await updateParticipant(prolificPid, participant.id, {
        consent_participation: c1,
        consent_biometric: c2,
        consent_publication: c3,
        consent_corpus_optional: c4,
        consent_bvb_deposit: c5,
        consent_timestamp: new Date().toISOString(),
        consent_version: CONSENT_VERSION,
        consent_sha256: sha,
        consent_bvb_deposit_timestamp: c5 ? new Date().toISOString() : null,
        status: "consented",
      });
      goToScreen("background");
    } catch {
      setError("Could not save consent. Please try again.");
    }
    setLoading(false);
  }, [participant, prolificPid, c1, c2, c3, c4, c5, goToScreen]);

  const handleBackground = useCallback(async () => {
    if (!participant) return;
    setLoading(true);
    setError(null);
    try {
      await updateParticipant(prolificPid, participant.id, {
        accent_group: accentGroup || null,
        self_described_accent: selfAccent || null,
        region_current: regionCurrent || null,
        region_raised: regionRaised || null,
        years_in_region: yearsInRegion ? parseInt(yearsInRegion) : null,
        first_language: firstLanguage || null,
        other_languages: otherLanguages || null,
        age_band: ageBand || null,
        gender: gender || null,
        recording_environment: environment || null,
        headset_used: headset,
        status: "in_progress",
      });
      goToScreen("mic_check");
    } catch {
      setError("Could not save your answers. Please try again.");
    }
    setLoading(false);
  }, [participant, prolificPid, accentGroup, selfAccent, regionCurrent, regionRaised, yearsInRegion, firstLanguage, otherLanguages, ageBand, gender, environment, headset, goToScreen]);

  const handleMicReady = useCallback((ts: TrackSettings | null) => {
    setSavedTrackSettings(ts);
    setMicPermission("granted");
    goToScreen("practice");
  }, [goToScreen]);

  const handlePracticeComplete = useCallback(() => {
    goToScreen("utterances");
  }, [goToScreen]);

  const findNextUnrecorded = useCallback((startFrom: number): number => {
    for (let i = startFrom; i < utterances.length; i++) {
      if (!recordedIds.has(utterances[i].id)) return i;
    }
    return utterances.length;
  }, [utterances, recordedIds]);

  const handleUtteranceCaptured = useCallback((uttId: string, nextIdx: number) => {
    setRecordedIds((prev) => new Set(prev).add(uttId));
    if (!participant) return;
    void saveProgress(prolificPid, participant.id, nextIdx).catch(() => {});
    const nextUnrecorded = findNextUnrecordedFrom(utterances, new Set([...recordedIds, uttId]), nextIdx);
    setCurrentIdx(nextUnrecorded);
    if (nextUnrecorded >= utterances.length) {
      goToScreen("free_speech");
    }
  }, [participant, prolificPid, utterances, recordedIds, goToScreen]);

  const handleFreeSpeechComplete = useCallback(() => {
    goToScreen("complete");
  }, [goToScreen]);

  const handleComplete = useCallback(async () => {
    if (!participant) return;
    try {
      await updateParticipant(prolificPid, participant.id, {
        status: "completed",
        completed_at: new Date().toISOString(),
        completion_code_issued: volunteer ? null : COMPLETION_CODE,
      });
    } catch {
      // non-fatal
    }
  }, [participant, prolificPid, volunteer]);

  useEffect(() => {
    if (screen === "complete") void handleComplete();
  }, [screen, handleComplete]);

  // On entering utterances screen, skip to first unrecorded
  useEffect(() => {
    if (screen === "utterances" && utterances.length > 0) {
      const idx = findNextUnrecorded(0);
      setCurrentIdx(idx);
      if (idx >= utterances.length) {
        goToScreen("free_speech");
      }
    }
  }, [screen === "utterances" && utterances.length > 0]);

  return (
    <div className="bvb-study">
      <header className="bvb-header">
        <Logo height={18} tone="dark" />
        <span className="bvb-badge">British Voices Bank</span>
      </header>

      <main className="bvb-main">
        {error && <div className="bvb-error" role="alert">{error}</div>}

        {screen === "missing_pid" && <MissingPID />}
        {screen === "welcome" && <Welcome onStart={handleStart} loading={loading} volunteer={volunteer} />}
        {screen === "already_completed" && <AlreadyCompleted volunteer={volunteer} />}
        {screen === "consent" && (
          <Consent
            c1={c1} c2={c2} c3={c3} c4={c4} c5={c5}
            setC1={setC1} setC2={setC2} setC3={setC3} setC4={setC4} setC5={setC5}
            onSubmit={handleConsent} loading={loading} volunteer={volunteer}
          />
        )}
        {screen === "background" && (
          <Background
            accentGroup={accentGroup} setAccentGroup={setAccentGroup}
            selfAccent={selfAccent} setSelfAccent={setSelfAccent}
            regionCurrent={regionCurrent} setRegionCurrent={setRegionCurrent}
            regionRaised={regionRaised} setRegionRaised={setRegionRaised}
            yearsInRegion={yearsInRegion} setYearsInRegion={setYearsInRegion}
            firstLanguage={firstLanguage} setFirstLanguage={setFirstLanguage}
            otherLanguages={otherLanguages} setOtherLanguages={setOtherLanguages}
            ageBand={ageBand} setAgeBand={setAgeBand}
            gender={gender} setGender={setGender}
            environment={environment} setEnvironment={setEnvironment}
            headset={headset} setHeadset={setHeadset}
            onSubmit={handleBackground} loading={loading}
          />
        )}
        {screen === "mic_check" && (
          <MicCheck
            onReady={handleMicReady}
            micPermission={micPermission}
            setMicPermission={setMicPermission}
          />
        )}
        {screen === "practice" && <Practice onDone={handlePracticeComplete} />}
        {screen === "utterances" && participant && (
          <Utterances
            participant={participant}
            prolificPid={prolificPid}
            utterances={utterances}
            currentIdx={currentIdx}
            trackSettings={savedTrackSettings}
            onCaptured={handleUtteranceCaptured}
            totalUtterances={utterances.length}
            recordedCount={recordedIds.size}
          />
        )}
        {screen === "free_speech" && participant && (
          <FreeSpeech
            participant={participant}
            prolificPid={prolificPid}
            trackSettings={savedTrackSettings}
            onComplete={handleFreeSpeechComplete}
          />
        )}
        {screen === "complete" && <Complete volunteer={volunteer} volunteerCode={prolificPid} />}
      </main>

      <footer className="bvb-footer">
        <p>Accent AI Studio Ltd (17536012) &middot; <a href="https://accentstudio.io/privacy" target="_blank" rel="noopener">Privacy</a></p>
      </footer>
    </div>
  );
}

function findNextUnrecordedFrom(utterances: BVBUtterance[], recorded: Set<string>, startFrom: number): number {
  for (let i = startFrom; i < utterances.length; i++) {
    if (!recorded.has(utterances[i].id)) return i;
  }
  return utterances.length;
}

/* ---- Screen components ---- */

function MissingPID() {
  return (
    <div className="bvb-card">
      <h1>Incomplete link</h1>
      <p>It looks like you reached this page without going through Prolific. The link needs a Prolific participant ID to work.</p>
      <p>Please go back to Prolific and click through to this study again. If the problem continues, message us through Prolific.</p>
    </div>
  );
}

function AlreadyCompleted({ volunteer }: { volunteer: boolean }) {
  if (volunteer) {
    return (
      <div className="bvb-card">
        <h1>Already completed</h1>
        <p>This browser has already completed a recording session. Each person can only record once, and thank you again for helping.</p>
        <p>If you think this is a mistake, or a different person wants to record on this device, email us at <a href="mailto:privacy@accentstudio.io">privacy@accentstudio.io</a>.</p>
      </div>
    );
  }
  return (
    <div className="bvb-card">
      <h1>Already completed</h1>
      <p>This study has already been completed on this Prolific account. Each participant can only record once.</p>
      <p>If you believe this is an error, please message us through Prolific.</p>
      {PROLIFIC_RETURN && (
        <a href={PROLIFIC_RETURN} className="bvb-btn bvb-btn-primary" style={{ display: "inline-block", marginTop: 12 }}>
          Return to Prolific
        </a>
      )}
    </div>
  );
}

function Welcome({ onStart, loading, volunteer }: { onStart: () => void; loading: boolean; volunteer: boolean }) {
  return (
    <div className="bvb-card">
      <h1>{volunteer ? "Help our case study" : "British Voices Bank recording study"}</h1>
      {volunteer ? (
        <p>Thank you for lending your voice. This recording session is part of research by Accent AI Studio Ltd into how well speech recognition works across British accents and community languages.</p>
      ) : (
        <p>Thank you for taking part. This study is part of research by Accent AI Studio Ltd into how well speech recognition works across British accents and community languages.</p>
      )}
      <div className="bvb-info-box">
        <p><strong>What you will do:</strong> read 19 short medical sentences aloud, then speak freely for about a minute.</p>
        <p><strong>Time:</strong> about 12 minutes.</p>
        {volunteer ? (
          <p><strong>Payment:</strong> none. This is a voluntary contribution, and you can stop at any point.</p>
        ) : (
          <p><strong>Payment:</strong> through Prolific, as described in the study listing.</p>
        )}
        <p><strong>What you need:</strong> a phone or computer with a working microphone, and a quiet place.</p>
      </div>
      <p>Your recordings will be used to test whether speech recognition systems make more errors on some accents than others. This matters because these systems are being used in NHS settings where mistakes can affect patient safety.</p>
      <button className="bvb-btn bvb-btn-primary" onClick={onStart} disabled={loading}>
        {loading ? "Connecting..." : "Get started"}
      </button>
    </div>
  );
}

function Consent({
  c1, c2, c3, c4, c5,
  setC1, setC2, setC3, setC4, setC5,
  onSubmit, loading, volunteer,
}: {
  c1: boolean; c2: boolean; c3: boolean; c4: boolean; c5: boolean;
  setC1: (v: boolean) => void; setC2: (v: boolean) => void; setC3: (v: boolean) => void;
  setC4: (v: boolean) => void; setC5: (v: boolean) => void;
  onSubmit: () => void; loading: boolean; volunteer: boolean;
}) {
  const required = c1 && c2 && c3;
  const declineTail = volunteer
    ? "I understand I can decline this and still take part."
    : "I understand I can decline this and still take part and still be paid.";
  return (
    <div className="bvb-card">
      <h1>Participant information and consent</h1>
      <p>This research study collects voice recordings, which are biometric personal data under UK GDPR. Please read each statement carefully and tick the boxes to give your consent.</p>

      <div className="bvb-consent-group">
        <label className="bvb-check">
          <input type="checkbox" checked={c1} onChange={(e) => setC1(e.target.checked)} />
          <span>I agree to take part in this study. <em className="bvb-required">(required)</em></span>
        </label>

        <label className="bvb-check">
          <input type="checkbox" checked={c2} onChange={(e) => setC2(e.target.checked)} />
          <span>I understand my voice recordings are personal data and I consent to Accent AI Studio Ltd processing them for research into speech recognition accuracy. <em className="bvb-required">(required)</em></span>
        </label>

        <label className="bvb-check">
          <input type="checkbox" checked={c3} onChange={(e) => setC3(e.target.checked)} />
          <span>I consent to anonymous, aggregate results being published, with no recording of mine identifiable. <em className="bvb-required">(required)</em></span>
        </label>
      </div>

      <div className="bvb-consent-group bvb-consent-optional">
        <div className="bvb-consent-label">Optional</div>
        <label className="bvb-check">
          <input type="checkbox" checked={c4} onChange={(e) => setC4(e.target.checked)} />
          <span>I consent to my recordings being included in a dataset that may be licensed commercially to organisations building speech technology. {declineTail}</span>
        </label>
      </div>

      <div className="bvb-consent-group bvb-consent-deposit">
        <div className="bvb-consent-label">British Voices Bank deposit (optional)</div>
        <label className="bvb-check">
          <input type="checkbox" checked={c5} onChange={(e) => setC5(e.target.checked)} />
          <span>
            I consent to my recordings being deposited into the British Voices Bank, an openly licensed public archive.{" "}
            <strong>I understand that once a recording is published openly it cannot be withdrawn, because anyone who has downloaded it keeps their copy permanently.</strong>{" "}
            I understand nothing is deposited for at least twelve months, that I will be told before it happens, and that I can change my mind at any point before deposit. {declineTail}
          </span>
        </label>
      </div>

      <div className="bvb-info-box" style={{ marginTop: 20 }}>
        {volunteer ? (
          <p><strong>What we collect:</strong> a random participant code (shown to you at the end), voice recordings, accent and language information, and device details. We do not collect your name, email or payment details.</p>
        ) : (
          <p><strong>What we collect:</strong> your Prolific ID, voice recordings, accent and language information, and device details. We do not collect your name, email or payment details.</p>
        )}
        <p><strong>How long we keep it:</strong> recordings are retained for the duration of the research programme. If you withdraw, recordings not yet deposited into the Bank are deleted.</p>
        {volunteer ? (
          <p><strong>Withdrawal:</strong> you may withdraw at any time by contacting us at <a href="mailto:privacy@accentstudio.io">privacy@accentstudio.io</a> with your participant code.</p>
        ) : (
          <p><strong>Withdrawal:</strong> you may withdraw at any time by contacting us at <a href="mailto:privacy@accentstudio.io">privacy@accentstudio.io</a> with your Prolific ID. Withdrawing does not affect your payment.</p>
        )}
        <p><strong>Data controller:</strong> Accent AI Studio Ltd (Company 17536012).</p>
      </div>

      <button className="bvb-btn bvb-btn-primary" onClick={onSubmit} disabled={!required || loading}>
        {loading ? "Saving..." : "I consent, continue"}
      </button>
      {!required && <p className="bvb-hint">Please tick all three required boxes to continue.</p>}
    </div>
  );
}

function Background({
  accentGroup, setAccentGroup, selfAccent, setSelfAccent,
  regionCurrent, setRegionCurrent, regionRaised, setRegionRaised,
  yearsInRegion, setYearsInRegion, firstLanguage, setFirstLanguage,
  otherLanguages, setOtherLanguages, ageBand, setAgeBand,
  gender, setGender, environment, setEnvironment,
  headset, setHeadset, onSubmit, loading,
}: {
  accentGroup: string; setAccentGroup: (v: string) => void;
  selfAccent: string; setSelfAccent: (v: string) => void;
  regionCurrent: string; setRegionCurrent: (v: string) => void;
  regionRaised: string; setRegionRaised: (v: string) => void;
  yearsInRegion: string; setYearsInRegion: (v: string) => void;
  firstLanguage: string; setFirstLanguage: (v: string) => void;
  otherLanguages: string; setOtherLanguages: (v: string) => void;
  ageBand: string; setAgeBand: (v: string) => void;
  gender: string; setGender: (v: string) => void;
  environment: string; setEnvironment: (v: string) => void;
  headset: boolean | null; setHeadset: (v: boolean | null) => void;
  onSubmit: () => void; loading: boolean;
}) {
  const canProceed = accentGroup && regionRaised;
  return (
    <div className="bvb-card">
      <h1>A few questions about you</h1>
      <p>These help us group recordings by accent. Only accent group and region raised are required.</p>

      <div className="bvb-field">
        <label htmlFor="accent">Accent group <em className="bvb-required">(required)</em></label>
        <select id="accent" value={accentGroup} onChange={(e) => setAccentGroup(e.target.value)}>
          <option value="">Select...</option>
          {ACCENT_GROUPS.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      <div className="bvb-field">
        <label htmlFor="selfAccent">How would you describe your accent in your own words?</label>
        <input id="selfAccent" type="text" value={selfAccent} onChange={(e) => setSelfAccent(e.target.value)} placeholder="e.g. broad Glaswegian, mild Welsh, London with Jamaican influence" />
      </div>

      <div className="bvb-field">
        <label htmlFor="regionRaised">Region you grew up in <em className="bvb-required">(required)</em></label>
        <input id="regionRaised" type="text" value={regionRaised} onChange={(e) => setRegionRaised(e.target.value)} placeholder="e.g. Glasgow, Cardiff, Birmingham" />
      </div>

      <div className="bvb-field">
        <label htmlFor="regionCurrent">Region you live in now</label>
        <input id="regionCurrent" type="text" value={regionCurrent} onChange={(e) => setRegionCurrent(e.target.value)} />
      </div>

      <div className="bvb-field">
        <label htmlFor="years">Years in that region</label>
        <input id="years" type="number" inputMode="numeric" value={yearsInRegion} onChange={(e) => setYearsInRegion(e.target.value)} min="0" max="99" />
      </div>

      <div className="bvb-field">
        <label htmlFor="lang1">First language</label>
        <input id="lang1" type="text" value={firstLanguage} onChange={(e) => setFirstLanguage(e.target.value)} placeholder="e.g. English, Polish, Urdu" />
      </div>

      <div className="bvb-field">
        <label htmlFor="langs">Other languages</label>
        <input id="langs" type="text" value={otherLanguages} onChange={(e) => setOtherLanguages(e.target.value)} placeholder="e.g. Welsh, Punjabi" />
      </div>

      <div className="bvb-field">
        <label htmlFor="age">Age band</label>
        <select id="age" value={ageBand} onChange={(e) => setAgeBand(e.target.value)}>
          <option value="">Select...</option>
          {AGE_BANDS.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
      </div>

      <div className="bvb-field">
        <label htmlFor="gender">Gender</label>
        <select id="gender" value={gender} onChange={(e) => setGender(e.target.value)}>
          <option value="">Select...</option>
          {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>
      </div>

      <div className="bvb-field">
        <label htmlFor="env">Recording environment</label>
        <select id="env" value={environment} onChange={(e) => setEnvironment(e.target.value)}>
          <option value="">Select...</option>
          {ENVIRONMENTS.map((e) => <option key={e} value={e}>{e}</option>)}
        </select>
      </div>

      <div className="bvb-field">
        <label>Are you using a headset or external microphone?</label>
        <div className="bvb-radio-row">
          <label><input type="radio" name="headset" checked={headset === true} onChange={() => setHeadset(true)} /> Yes</label>
          <label><input type="radio" name="headset" checked={headset === false} onChange={() => setHeadset(false)} /> No</label>
        </div>
      </div>

      <button className="bvb-btn bvb-btn-primary" onClick={onSubmit} disabled={!canProceed || loading}>
        {loading ? "Saving..." : "Continue to microphone check"}
      </button>
    </div>
  );
}

function MicCheck({
  onReady,
  micPermission,
  setMicPermission,
}: {
  onReady: (ts: TrackSettings | null) => void;
  micPermission: string;
  setMicPermission: (v: "unknown" | "granted" | "denied") => void;
}) {
  const recorder = useBVBRecorder(5);
  const [peakWarning, setPeakWarning] = useState(false);
  const [rmsWarning, setRmsWarning] = useState(false);

  useEffect(() => {
    if (recorder.status === "done") {
      setMicPermission("granted");
      if (recorder.peakDbfs > -1) setPeakWarning(true);
      if (recorder.rmsDbfs < -40) setRmsWarning(true);
    }
    if (recorder.status === "error") {
      setMicPermission("denied");
    }
  }, [recorder.status, recorder.peakDbfs, recorder.rmsDbfs, setMicPermission]);

  return (
    <div className="bvb-card">
      <h1>Microphone check</h1>
      <p>Record a few seconds of yourself speaking to make sure the microphone is working. Say anything you like.</p>

      {micPermission === "denied" && (
        <div className="bvb-warning">
          <p><strong>Microphone access was denied.</strong></p>
          <p>This study needs your microphone. To fix this:</p>
          <ul>
            <li><strong>iPhone/iPad:</strong> Go to Settings &gt; Safari &gt; Microphone, and allow for this site.</li>
            <li><strong>Android Chrome:</strong> Tap the lock icon in the address bar &gt; Permissions &gt; Microphone &gt; Allow.</li>
            <li><strong>Desktop Chrome:</strong> Click the lock icon in the address bar &gt; Microphone &gt; Allow, then reload.</li>
            <li><strong>Desktop Safari:</strong> Go to Safari &gt; Settings &gt; Websites &gt; Microphone, and allow this site.</li>
          </ul>
          <button className="bvb-btn" onClick={() => { setMicPermission("unknown"); recorder.reset(); }}>Try again</button>
        </div>
      )}

      {micPermission !== "denied" && (
        <>
          {recorder.status === "idle" && (
            <button className="bvb-btn bvb-btn-record" onClick={recorder.start}>
              Record a test
            </button>
          )}

          {recorder.status === "requesting" && <p className="bvb-hint">Waiting for microphone permission...</p>}

          {recorder.status === "recording" && (
            <>
              <Meter levels={recorder.levels} />
              <div className="bvb-recording-controls">
                <span className="bvb-timer">{formatClock(recorder.seconds)}</span>
                <button className="bvb-btn bvb-btn-stop" onClick={recorder.stop}>Stop</button>
              </div>
            </>
          )}

          {recorder.status === "done" && recorder.url && (
            <>
              <audio src={recorder.url} controls style={{ width: "100%", marginTop: 12 }} />

              {peakWarning && <p className="bvb-warning-text">The recording is very loud. Try moving the phone a bit further from your mouth.</p>}
              {rmsWarning && <p className="bvb-warning-text">The recording is very quiet. Try speaking a bit louder or moving to a quieter spot.</p>}

              <p style={{ marginTop: 12 }}>Does that sound clear and natural?</p>
              <div className="bvb-btn-row">
                <button className="bvb-btn" onClick={() => { recorder.reset(); setPeakWarning(false); setRmsWarning(false); }}>Try again</button>
                <button className="bvb-btn bvb-btn-primary" onClick={() => onReady(recorder.trackSettings)}>
                  Sounds good, continue
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Practice({ onDone }: { onDone: () => void }) {
  const recorder = useBVBRecorder(30);

  return (
    <div className="bvb-card">
      <h1>Practice round</h1>
      <p>This one does not count. It is just to get you comfortable with the recording.</p>
      <div className="bvb-utterance-text">
        <p>I would like to make an appointment to see my GP next Tuesday morning, please.</p>
      </div>
      <p className="bvb-instruction">Say it naturally, as if telling a doctor, not reading it out flatly.</p>

      {recorder.status === "idle" && (
        <button className="bvb-btn bvb-btn-record" onClick={recorder.start}>Record</button>
      )}
      {recorder.status === "recording" && (
        <>
          <Meter levels={recorder.levels} />
          <div className="bvb-recording-controls">
            <span className="bvb-timer">{formatClock(recorder.seconds)}</span>
            <button className="bvb-btn bvb-btn-stop" onClick={recorder.stop}>Stop</button>
          </div>
        </>
      )}
      {recorder.status === "done" && recorder.url && (
        <>
          <audio src={recorder.url} controls style={{ width: "100%", marginTop: 12 }} />
          <div className="bvb-btn-row">
            <button className="bvb-btn" onClick={recorder.reset}>Re-record</button>
            <button className="bvb-btn bvb-btn-primary" onClick={onDone}>
              Continue to the study
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Utterances({
  participant, prolificPid, utterances, currentIdx, trackSettings,
  onCaptured, totalUtterances, recordedCount,
}: {
  participant: BVBParticipant;
  prolificPid: string;
  utterances: BVBUtterance[];
  currentIdx: number;
  trackSettings: TrackSettings | null;
  onCaptured: (uttId: string, nextIdx: number) => void;
  totalUtterances: number;
  recordedCount: number;
}) {
  const recorder = useBVBRecorder(60);
  const [takeNum, setTakeNum] = useState(1);
  const utt = utterances[currentIdx];

  if (!utt) return null;

  const accept = () => {
    if (!recorder.blob) return;
    const ext = fileExtFromMime(recorder.mime);
    const path = `${participant.study_id ?? "s"}/${prolificPid}/${utt.utterance_code}_take${takeNum}_${Date.now()}.${ext}`;
    const metadata = buildRecordingMetadata(
      participant, utt.id, path, recorder.seconds, recorder.blob, recorder.mime,
      takeNum, recorder.peakDbfs, recorder.rmsDbfs, trackSettings,
    );
    enqueue({
      id: `${utt.id}-${Date.now()}`,
      participantId: participant.id,
      prolificPid,
      utteranceId: utt.id,
      utteranceCode: utt.utterance_code,
      blob: recorder.blob,
      mime: recorder.mime,
      path,
      metadata,
    });
    recorder.reset();
    setTakeNum(1);
    onCaptured(utt.id, currentIdx + 1);
  };

  const reRecord = () => {
    setTakeNum((n) => n + 1);
    recorder.reset();
  };

  const done = recordedCount;

  return (
    <div className="bvb-card">
      <div className="bvb-progress">
        <div className="bvb-progress-bar" style={{ width: `${(done / totalUtterances) * 100}%` }} />
      </div>
      <div className="bvb-progress-text">{done + 1} of {totalUtterances}</div>

      <div className="bvb-utterance-text">
        <p>{utt.text}</p>
      </div>
      <p className="bvb-instruction">Say it naturally, as if telling a doctor, not reading it out flatly.</p>

      {recorder.status === "idle" && (
        <button className="bvb-btn bvb-btn-record" onClick={recorder.start}>Record</button>
      )}
      {recorder.status === "recording" && (
        <>
          <Meter levels={recorder.levels} />
          <div className="bvb-recording-controls">
            <span className="bvb-timer">{formatClock(recorder.seconds)}</span>
            <button className="bvb-btn bvb-btn-stop" onClick={recorder.stop}>Stop</button>
          </div>
        </>
      )}
      {recorder.status === "done" && recorder.url && (
        <>
          <audio src={recorder.url} controls style={{ width: "100%", marginTop: 12 }} />
          <div className="bvb-btn-row">
            <button className="bvb-btn" onClick={reRecord}>Re-record</button>
            <button className="bvb-btn bvb-btn-primary" onClick={accept}>Accept and continue</button>
          </div>
        </>
      )}

      <UploadStatus />
    </div>
  );
}

function FreeSpeech({
  participant, prolificPid, trackSettings, onComplete,
}: {
  participant: BVBParticipant;
  prolificPid: string;
  trackSettings: TrackSettings | null;
  onComplete: () => void;
}) {
  const recorder = useBVBRecorder(90);
  const minSeconds = 30;

  const accept = () => {
    if (!recorder.blob) return;
    const ext = fileExtFromMime(recorder.mime);
    const path = `${participant.study_id ?? "s"}/${prolificPid}/FREE-01_take1_${Date.now()}.${ext}`;
    const metadata = buildRecordingMetadata(
      participant, null, path, recorder.seconds, recorder.blob, recorder.mime,
      1, recorder.peakDbfs, recorder.rmsDbfs, trackSettings,
    );
    enqueue({
      id: `free-${Date.now()}`,
      participantId: participant.id,
      prolificPid,
      utteranceId: null,
      utteranceCode: "FREE-01",
      blob: recorder.blob,
      mime: recorder.mime,
      path,
      metadata,
    });
    onComplete();
  };

  return (
    <div className="bvb-card">
      <h1>Free speech</h1>
      <p className="bvb-utterance-text">In your own words, tell us about the last time you felt unwell and went to see a doctor or a nurse. What was wrong, what you told them, and what happened.</p>
      <p className="bvb-instruction">Speak naturally for 60 to 90 seconds. You can stop any time after 30 seconds.</p>

      {recorder.status === "idle" && (
        <button className="bvb-btn bvb-btn-record" onClick={recorder.start}>Record</button>
      )}
      {recorder.status === "recording" && (
        <>
          <Meter levels={recorder.levels} />
          <div className="bvb-recording-controls">
            <span className="bvb-timer">{formatClock(recorder.seconds)}</span>
            {recorder.seconds >= minSeconds && (
              <button className="bvb-btn bvb-btn-stop" onClick={recorder.stop}>Stop</button>
            )}
            {recorder.seconds < minSeconds && (
              <p className="bvb-hint">Keep going... you can stop after {minSeconds - Math.floor(recorder.seconds)}s</p>
            )}
          </div>
        </>
      )}
      {recorder.status === "done" && recorder.url && (
        <>
          <audio src={recorder.url} controls style={{ width: "100%", marginTop: 12 }} />
          <div className="bvb-btn-row">
            <button className="bvb-btn" onClick={recorder.reset}>Re-record</button>
            <button className="bvb-btn bvb-btn-primary" onClick={accept}>Accept and finish</button>
          </div>
        </>
      )}

      <UploadStatus />
    </div>
  );
}

const METER_BARS = 28;
function Meter({ levels }: { levels: number[] }) {
  const bars = Array.from({ length: METER_BARS }, (_, i) => levels[levels.length - METER_BARS + i] ?? 0);
  return (
    <div className="bvb-meter">
      {bars.map((l, i) => (
        <div key={i} className="bvb-meter-bar" style={{ height: `${Math.max(4, l * 100)}%` }} />
      ))}
    </div>
  );
}

function UploadStatus() {
  const [q, setQ] = useState<QueuedUpload[]>([]);
  useEffect(() => subscribe(setQ), []);
  const pending = q.filter((u) => u.status === "queued" || u.status === "uploading").length;
  const failed = q.filter((u) => u.status === "failed").length;
  if (pending === 0 && failed === 0) return null;
  return (
    <div className="bvb-upload-status">
      {pending > 0 && <span>Uploading {pending} recording{pending > 1 ? "s" : ""} in background...</span>}
      {failed > 0 && <span className="bvb-warning-text">{failed} upload{failed > 1 ? "s" : ""} failed (will not block your progress)</span>}
    </div>
  );
}

function Complete({ volunteer, volunteerCode }: { volunteer: boolean; volunteerCode: string }) {
  const code = volunteer ? "" : COMPLETION_CODE;
  const [bgUploads, setBgUploads] = useState({ pending: 0, failed: 0, uploaded: 0 });

  useEffect(() => {
    return subscribe((q) => {
      setBgUploads({
        pending: q.filter((u) => u.status === "queued" || u.status === "uploading").length,
        failed: q.filter((u) => u.status === "failed").length,
        uploaded: q.filter((u) => u.status === "uploaded").length,
      });
    });
  }, []);

  useEffect(() => {
    if (code) {
      const timer = setTimeout(() => {
        window.location.href = PROLIFIC_RETURN;
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [code]);

  return (
    <div className="bvb-card">
      <h1>Thank you</h1>
      <p>You have completed the study. Your recordings will help measure how speech recognition performs across British accents.</p>

      {bgUploads.pending > 0 && (
        <div className="bvb-info-box">
          <p><strong>Finishing uploads:</strong> {bgUploads.pending} recording{bgUploads.pending > 1 ? "s" : ""} still uploading in the background. You do not need to wait.</p>
        </div>
      )}
      {bgUploads.failed > 0 && (
        <div className="bvb-info-box">
          <p>{bgUploads.failed} recording{bgUploads.failed > 1 ? "s" : ""} could not be uploaded.{volunteer ? "" : " This does not affect your payment."}</p>
        </div>
      )}

      {code && (
        <>
          <p>You will be redirected to Prolific in a few seconds. If the redirect does not work, use this completion code:</p>
          <div className="bvb-completion-code">{code}</div>
          <a href={PROLIFIC_RETURN} className="bvb-btn bvb-btn-primary" style={{ display: "inline-block", marginTop: 12 }}>
            Return to Prolific
          </a>
        </>
      )}
      {volunteer && (
        <>
          <p>If you ever want to ask about your recordings or withdraw them, quote this participant code in an email to <a href="mailto:privacy@accentstudio.io">privacy@accentstudio.io</a>:</p>
          <div className="bvb-completion-code">{volunteerCode}</div>
          <p>Know someone else with a strong accent? Send them this link: <strong>accentstudio.io/bvb/volunteer</strong></p>
          <p>You may now close this page.</p>
        </>
      )}
      {!volunteer && !code && <p>Your submission has been recorded. You may now close this page.</p>}
    </div>
  );
}

/* ---- Helpers ---- */

function buildConsentText(c1: boolean, c2: boolean, c3: boolean, c4: boolean, c5: boolean): string {
  return [
    `consent_participation: ${c1}`,
    `consent_biometric: ${c2}`,
    `consent_publication: ${c3}`,
    `consent_corpus_optional: ${c4}`,
    `consent_bvb_deposit: ${c5}`,
    `version: ${CONSENT_VERSION}`,
    `timestamp: ${new Date().toISOString()}`,
  ].join("\n");
}

type WakeSentinel = { release: () => Promise<void> };
