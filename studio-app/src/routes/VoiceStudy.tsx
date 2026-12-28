// The paid Pidgin voice study: welcome, consent, bank details, sound check, waiting room, two scenes, finish.
// Phone first. No account: the personal link in the URL hash is the only key, and the server checks it on every call.
import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import "@/styles/study.css";
import { Notice } from "@/components/ankara-ui";
import { ArenaCall, DEFAULT_ICE, SupabaseSignal, type IceServer } from "@/lib/rtc";
import { openArenaMic, type ArenaMic } from "@/lib/arenaAudio";
import { StudyError, fmtClock, fmtMinutes, inAppBrowser, naira, readLink, sha256Hex, study, type StudyScene, type StudyState, type TickResult } from "@/lib/study-api";
import { SegmentRecorder, pendingCount, uploadPending, type UploadStatus } from "@/lib/study-recorder";
import { listMetas } from "@/lib/study-store";

const BANKS = ["Access Bank", "Carbon", "Ecobank", "FairMoney", "FCMB", "Fidelity Bank", "First Bank", "Globus Bank", "GTBank", "Heritage Bank", "Jaiz Bank", "Keystone Bank", "Kuda", "Moniepoint", "Opay", "PalmPay", "Parallex Bank", "Polaris Bank", "Premium Trust Bank", "Providus Bank", "Stanbic IBTC", "Sterling Bank", "SunTrust Bank", "Titan Trust Bank", "UBA", "Union Bank", "Unity Bank", "VFD", "Wema Bank", "Zenith Bank", "Other"];
const REQUIRED_KEYS = ["age", "voice", "countries", "own_voice"] as const;
const CHOICE_KEYS = ["licensing", "clips"] as const;

/* ---------- small pieces ---------- */

function Frame({ title, eyebrow = "Pidgin voice study", test, right, children }: { title: string; eyebrow?: string; test?: boolean; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="ankara study page-root">
      <div className="scroll no-dock">
        <div className="topbar">
          <div className="lab muted">{eyebrow}</div>
          {test && <span className="chip chip-gold">TEST</span>}
          {right}
        </div>
        <h2 className="pg">{title}</h2>
        {children}
      </div>
    </div>
  );
}

function Dots() {
  return <span className="dots" aria-hidden="true"><i /><i /><i /></span>;
}

function useTicker(ms: number) {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => { const id = setInterval(force, ms); return () => clearInterval(id); }, [ms]);
}

function Meter({ level }: { level: () => number }) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => { if (ref.current) ref.current.style.width = `${Math.round(level() * 100)}%`; raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [level]);
  return <div className="meter" aria-hidden="true"><i ref={ref} /></div>;
}

function Closed({ code, onRetry }: { code: string; onRetry?: () => void }) {
  const text: Record<string, [string, string]> = {
    unknown: ["This link is not valid", "Please check the link in your email, or ask us for a new one."],
    revoked: ["This link has been cancelled", "If you think this is a mistake, please reply to the email we sent you."],
    expired: ["This link has expired", "Please reply to the email we sent you and we will send a new one."],
    closed: ["The study is not open yet", "We will email you when it opens. Please keep your link."],
    network: ["We could not reach the study", "Please check your connection and try again."],
    server: ["Something went wrong on our side", "Please try again in a moment."],
  };
  const [h, p] = text[code] ?? text.server;
  return (
    <Frame title={h}>
      <div className="card pad"><p>{p}</p>{onRetry && <button className="btn btn-mint" type="button" onClick={onRetry}>Try again</button>}</div>
    </Frame>
  );
}

function InApp() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <Frame title="Please open this page in Chrome or Safari">
      <div className="card pad">
        <p>You opened this link inside another app. The microphone often does not work there.</p>
        <p>Copy the link, then paste it into Chrome (Android) or Safari (iPhone).</p>
        <button className="btn btn-mint btn-block" type="button" onClick={copy}>{copied ? "Link copied" : "Copy the link"}</button>
      </div>
    </Frame>
  );
}

/* ---------- the consent form, rendered from the exact text ---------- */

type Block = { t: "h"; level: number; text: string } | { t: "p"; text: string } | { t: "ul"; items: string[] } | { t: "table"; rows: string[][] };

function parseBlocks(md: string): Block[] {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const h = l.match(/^(#{1,3}) (.*)$/);
    if (h) { out.push({ t: "h", level: h[1].length, text: h[2] }); i++; continue; }
    if (l.startsWith("- ")) {
      const items: string[] = [];
      while (i < lines.length && lines[i].startsWith("- ")) { items.push(lines[i].slice(2)); i++; }
      out.push({ t: "ul", items });
      continue;
    }
    if (l.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        const cells = lines[i].trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
        if (!cells.every((c) => /^-+$/.test(c))) rows.push(cells);
        i++;
      }
      out.push({ t: "table", rows });
      continue;
    }
    const buf = [l];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#|- |\|)/.test(lines[i])) { buf.push(lines[i]); i++; }
    out.push({ t: "p", text: buf.join(" ") });
  }
  return out;
}

function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return <>{parts.map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : <span key={i}>{p}</span>))}</>;
}

function ReadBlock({ b }: { b: Block }) {
  if (b.t === "h") return b.level === 1 ? null : <h3><Inline text={b.text} /></h3>;
  if (b.t === "p") return <p><Inline text={b.text} /></p>;
  if (b.t === "ul") return <ul>{b.items.map((it, i) => <li key={i}><Inline text={it} /></li>)}</ul>;
  return (
    <table>
      <tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, j) => (i === 0 ? <th key={j}><Inline text={c} /></th> : <td key={j}><Inline text={c} /></td>))}</tr>)}</tbody>
    </table>
  );
}

type Answers = { age: boolean; voice: boolean; countries: boolean; own_voice: boolean; licensing: "yes" | "no" | null; clips: "yes" | "no" | null };

function ConsentScreen({ state, onDone }: { state: StudyState; onDone: () => Promise<void> }) {
  const form = state.form!;
  const blocks = useMemo(() => parseBlocks(form.text), [form.text]);
  const consentAt = blocks.findIndex((b) => b.t === "h" && b.text === "Your consent");
  const info = consentAt >= 0 ? blocks.slice(0, consentAt) : blocks;
  const decide = consentAt >= 0 ? blocks.slice(consentAt + 1) : [];
  const [a, setA] = useState<Answers>({ age: false, voice: false, countries: false, own_voice: false, licensing: null, clips: null });
  const [name, setName] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useTicker(1000);

  const missing = () => {
    const m: string[] = [];
    if (!REQUIRED_KEYS.every((k) => a[k])) m.push("tick all four boxes");
    if (!a.licensing) m.push("answer yes or no to licensing");
    if (!a.clips) m.push("answer yes or no to public clips");
    if (name.trim().length < 2) m.push("write your full name");
    return m;
  };
  const agree = async () => {
    const m = missing();
    if (m.length) { setErr(`To continue, please ${m.join(", ")}.`); return; }
    setBusy(true); setErr(null);
    try {
      const sha = await sha256Hex(form.text);
      await study("consent", { kind: "consent", version: form.version, sha, name: name.trim(), answers: a });
      await onDone();
    } catch (e) {
      setErr(e instanceof StudyError && e.code === "form_changed" ? "The form has changed since the page loaded. Please reload the page and read it again." : e instanceof StudyError && e.code === "incomplete" ? "Please answer every part of the form." : "We could not save your answer. Please check your connection and try again.");
    } finally { setBusy(false); }
  };
  const decline = async () => {
    setBusy(true);
    try { await study("consent", { kind: "decline", version: form.version, sha: form.sha256, answers: {} }); await onDone(); } catch { setErr("We could not save that. Please try again."); } finally { setBusy(false); }
  };

  let reqIdx = 0, choiceIdx = 0;
  const title = blocks.find((b) => b.t === "h" && b.level === 1);
  return (
    <Frame title={title && title.t === "h" ? title.text : "Information and consent"} test={state.participant.is_test}>
      {state.participant.is_test && <Notice>This is a test link. The form is not yet approved for participants.</Notice>}
      <div className="form">
        {info.map((b, i) => <ReadBlock key={i} b={b} />)}
        <h3>Your consent</h3>
        {decide.map((b, i) => {
          if (b.t === "table" && b.rows[0]?.[0] === "☐") {
            return b.rows.map((r, j) => {
              const k = REQUIRED_KEYS[reqIdx++];
              if (!k) return null;
              return (
                <label key={`${i}-${j}`} className={`tick${a[k] ? " on" : ""}`}>
                  <input type="checkbox" checked={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.checked })} />
                  <span><Inline text={r[1] ?? ""} /></span>
                </label>
              );
            });
          }
          if (b.t === "table" && /Choice/.test(b.rows[0]?.[0] ?? "")) {
            return b.rows.slice(1).map((r, j) => {
              const k = CHOICE_KEYS[choiceIdx++];
              if (!k) return null;
              return (
                <div key={`${i}-${j}`} className="choice">
                  <div><Inline text={r[0] ?? ""} /></div>
                  <div className="opts" role="radiogroup">
                    {(["yes", "no"] as const).map((v) => (
                      <label key={v} className={a[k] === v ? "on" : ""}>
                        <input type="radio" name={k} value={v} checked={a[k] === v} onChange={() => setA({ ...a, [k]: v })} />{v === "yes" ? "Yes" : "No"}
                      </label>
                    ))}
                  </div>
                </div>
              );
            });
          }
          if (b.t === "table" && b.rows[0]?.[0] === "Full name") {
            return (
              <div key={i} className="stack">
                <div className="field"><label htmlFor="vs-name">Full name</label><input id="vs-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></div>
                <div className="kv"><span>Date and time</span><b>{new Date().toLocaleString("en-GB")}</b><span>Form version</span><b className="mono">{form.version}</b></div>
              </div>
            );
          }
          return <ReadBlock key={i} b={b} />;
        })}
      </div>
      {err && <Notice tone="coral">{err}</Notice>}
      <div className="stack">
        <button className="btn btn-mint btn-block" type="button" disabled={busy} onClick={agree}>I agree and want to take part</button>
        <button className="btn btn-outline btn-block" type="button" disabled={busy} onClick={decline}>No, thank you</button>
      </div>
    </Frame>
  );
}

/* ---------- welcome, bank, sound check, waiting ---------- */

function Welcome({ state, onNext }: { state: StudyState; onNext: () => void }) {
  const host = state.participant.link_type === "host";
  return (
    <Frame title={host ? "You are a host partner" : "Two short phone calls in Pidgin"} test={state.participant.is_test}>
      <div className="card pad">
        <h3>What happens</h3>
        <p>You join a call with another person and act out two scenes of 5 minutes each. One of you is a customer and the other works for the company. We record 10 minutes in all. The whole visit takes about 20 minutes.</p>
        <p>We pay 5,000 naira for the full 10 minutes. If the call ends early, we pay for the minutes recorded.</p>
      </div>
      <div className="card pad">
        <h3>You need</h3>
        <ul><li>Headphones. The call does not work well without them.</li><li>A quiet place.</li><li>About 20 minutes.</li></ul>
      </div>
      {host && <Notice>Host link. You stand in as a partner and are matched with the person who has waited longest.</Notice>}
      <button className="btn btn-mint btn-block" type="button" onClick={onNext}>Read the information and consent form</button>
    </Frame>
  );
}

function Declined() {
  return (
    <Frame title="Thank you for reading">
      <div className="card pad"><p>You chose not to take part. We have not saved any bank details. Nothing changes on our waitlist.</p><p>You can close this page.</p></div>
    </Frame>
  );
}

function BankScreen({ state, onDone, onCancel }: { state: StudyState; onDone: () => Promise<void>; onCancel?: () => void }) {
  const [bank, setBank] = useState(state.bank?.bank_name && BANKS.includes(state.bank.bank_name) ? state.bank.bank_name : state.bank ? "Other" : "");
  const [other, setOther] = useState(state.bank && !BANKS.includes(state.bank.bank_name) ? state.bank.bank_name : "");
  const [num, setNum] = useState("");
  const [acct, setAcct] = useState(state.bank?.account_name ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const bankName = bank === "Other" ? other.trim() : bank;
    if (!bankName) { setErr("Please choose your bank."); return; }
    if (!/^\d{10}$/.test(num)) { setErr("The account number must be 10 digits."); return; }
    if (acct.trim().length < 2) { setErr("Please write the account name."); return; }
    setBusy(true); setErr(null);
    try { await study("bank", { bank: bankName, number: num, name: acct.trim() }); await onDone(); } catch { setErr("We could not save that. Please check your connection and try again."); } finally { setBusy(false); }
  };
  return (
    <Frame title="Your bank details" test={state.participant.is_test}>
      <div className="card pad">
        <p>This is where we will send your payment.</p>
        <p>We never ask for a PIN, a password, a BVN or a card number.</p>
      </div>
      <div className="stack">
        <div className="field"><label htmlFor="vs-bank">Bank</label>
          <select id="vs-bank" value={bank} onChange={(e) => setBank(e.target.value)}><option value="">Choose your bank</option>{BANKS.map((b) => <option key={b} value={b}>{b}</option>)}</select></div>
        {bank === "Other" && <div className="field"><label htmlFor="vs-other">Bank name</label><input id="vs-other" type="text" value={other} onChange={(e) => setOther(e.target.value)} /></div>}
        <div className="field"><label htmlFor="vs-num">Account number (10 digits)</label><input id="vs-num" type="text" inputMode="numeric" autoComplete="off" maxLength={10} value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, "").slice(0, 10))} /></div>
        <div className="field"><label htmlFor="vs-acct">Account name</label><input id="vs-acct" type="text" value={acct} onChange={(e) => setAcct(e.target.value)} /></div>
      </div>
      {err && <Notice tone="coral">{err}</Notice>}
      <div className="stack">
        <button className="btn btn-mint btn-block" type="button" disabled={busy} onClick={save}>Save and continue</button>
        {onCancel && <button className="btn btn-outline btn-block" type="button" disabled={busy} onClick={onCancel}>Back</button>}
      </div>
    </Frame>
  );
}

function SoundCheck({ state, onDone }: { state: StudyState; onDone: () => void }) {
  const [mic, setMic] = useState<ArenaMic | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [clip, setClip] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [phones, setPhones] = useState<"idle" | "testing" | "ok" | "leak">("idle");
  const ctxRef = useRef<AudioContext | null>(null);
  const anRef = useRef<AnalyserNode | null>(null);
  useEffect(() => () => { mic?.close(); void ctxRef.current?.close().catch(() => undefined); }, [mic]);

  const allow = async () => {
    setErr(null);
    try {
      const m = await openArenaMic();
      setMic(m);
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx(); ctxRef.current = ctx; void ctx.resume().catch(() => undefined);
        const an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.2;
        ctx.createMediaStreamSource(m.stream).connect(an); anRef.current = an;
      }
    } catch { setErr("We could not open your microphone. Please allow the microphone in your browser and try again."); }
  };
  const record = async () => {
    if (!mic) return;
    setRecording(true); setClip(null);
    mic.startRecording();
    await new Promise((r) => setTimeout(r, 3000));
    const { blob } = await mic.stopRecording();
    setClip(URL.createObjectURL(blob));
    setRecording(false);
  };
  // A short tone from the speaker. Headphones keep it out of the microphone; a speaker does not.
  const toneEnergy = (): number => {
    const an = anRef.current, ctx = ctxRef.current;
    if (!an || !ctx) return 0;
    const data = new Uint8Array(an.frequencyBinCount);
    an.getByteFrequencyData(data);
    const bin = Math.round((1000 / (ctx.sampleRate / 2)) * an.frequencyBinCount);
    let m = 0;
    for (let i = bin - 2; i <= bin + 2; i++) m = Math.max(m, data[i] ?? 0);
    return m;
  };
  const checkPhones = async () => {
    const ctx = ctxRef.current;
    if (!ctx) { setPhones("ok"); return; }
    setPhones("testing");
    await ctx.resume().catch(() => undefined);
    const before: number[] = [];
    for (let i = 0; i < 6; i++) { before.push(toneEnergy()); await new Promise((r) => setTimeout(r, 70)); }
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.frequency.value = 1000; g.gain.value = 0.25; osc.connect(g); g.connect(ctx.destination); osc.start();
    const during: number[] = [];
    await new Promise((r) => setTimeout(r, 250));
    for (let i = 0; i < 10; i++) { during.push(toneEnergy()); await new Promise((r) => setTimeout(r, 80)); }
    osc.stop(); osc.disconnect(); g.disconnect();
    const base = Math.max(...before), peak = Math.max(...during);
    setPhones(peak - base > 40 ? "leak" : "ok");
  };
  const done = () => { mic?.close(); onDone(); };
  return (
    <Frame title="Sound check" test={state.participant.is_test}>
      <div className="card pad">
        <h3>1. Plug in your headphones</h3>
        <p>Headphones are required. Without them your partner's voice comes back through your microphone.</p>
      </div>
      <div className="card pad">
        <h3>2. Allow the microphone</h3>
        {!mic ? <button className="btn btn-mint" type="button" onClick={allow}>Allow the microphone</button> : <><p>Speak normally and watch the bar move.</p><Meter level={mic.level} /></>}
        {err && <Notice tone="coral">{err}</Notice>}
      </div>
      {mic && (
        <div className="card pad">
          <h3>3. Record and listen</h3>
          <p>Record a few seconds, then play it back.</p>
          <div className="btn-row">
            <button className="btn btn-outline" type="button" disabled={recording} onClick={record}>{recording ? "Recording…" : clip ? "Record again" : "Record 3 seconds"}</button>
          </div>
          {clip && <audio controls src={clip} style={{ width: "100%", marginTop: 10 }} />}
        </div>
      )}
      {mic && (
        <div className="card pad">
          <h3>4. Check the headphones</h3>
          <p>We play a short sound. If your microphone hears it, your headphones are not plugged in.</p>
          <div className="btn-row">
            <button className="btn btn-outline" type="button" disabled={phones === "testing"} onClick={checkPhones}>{phones === "testing" ? "Listening…" : phones === "idle" ? "Play the sound" : "Check again"}</button>
            {state.participant.is_test && phones !== "ok" && <button className="btn btn-outline btn-sm" type="button" onClick={() => setPhones("ok")}>Skip (test only)</button>}
          </div>
          {phones === "ok" && <Notice>Headphones found. You are ready.</Notice>}
          {phones === "leak" && <Notice tone="coral">Your microphone can hear your speaker. Please plug in headphones and try again.</Notice>}
        </div>
      )}
      <button className="btn btn-mint btn-block" type="button" disabled={phones !== "ok"} onClick={done}>Find a partner</button>
    </Frame>
  );
}

function Waiting({ state, refresh, onNoTime }: { state: StudyState; refresh: () => Promise<void>; onNoTime: () => void }) {
  const [since, setSince] = useState<number | null>(null);
  const [flagged, setFlagged] = useState(false);
  const [left, setLeft] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useTicker(1000);
  useEffect(() => {
    if (left) return;
    let stop = false;
    const run = async () => {
      try {
        const r = await study<{ call_id?: string; waiting?: boolean; since?: string; flagged?: boolean }>("wait", {});
        if (stop) return;
        if (r.call_id) { await refresh(); return; }
        if (r.since) setSince(new Date(r.since).getTime());
        setFlagged(!!r.flagged);
        setErr(null);
      } catch (e) {
        if (e instanceof StudyError && e.code === "no_time_left") { onNoTime(); return; }
        if (e instanceof StudyError && e.code === "not_ready") { await refresh(); return; }
        if (e instanceof StudyError && e.code === "no_cards") { setErr("The study is not set up yet. Please try again later."); return; }
        setErr("Connection problem. We keep trying.");
      }
    };
    void run();
    const id = setInterval(run, 3000);
    return () => { stop = true; clearInterval(id); };
  }, [left, refresh, onNoTime]);
  const leave = async () => { setLeft(true); await study("wait", { leave: true }).catch(() => undefined); };
  const waited = since ? Math.max(0, Math.round((Date.now() - since) / 1000)) : 0;
  const host = state.participant.link_type === "host";
  if (left) {
    return (
      <Frame title="You left the waiting room" test={state.participant.is_test}>
        <div className="card pad"><p>Your link still works. Come back any time during the evening and press the button below.</p><button className="btn btn-mint btn-block" type="button" onClick={() => setLeft(false)}>Look for a partner again</button></div>
      </Frame>
    );
  }
  return (
    <Frame title={host ? "Waiting for someone to join" : "Looking for a partner"} test={state.participant.is_test}>
      <div className="blk blk-gold study-timer">
        <div className="eyebrow">Waiting</div>
        <b>{fmtClock(waited)}</b>
        <span style={{ color: "var(--ink)" }}>{host ? "You will be matched with the person who has waited longest" : "The next free person will be matched with you"}<Dots /></span>
      </div>
      {flagged && !host && <Notice>Nobody is free yet. We have told our team, and a team member may join you as your partner. You can keep waiting or come back later this evening.</Notice>}
      {err && <Notice tone="coral">{err}</Notice>}
      <div className="card pad"><p>Keep this page open and your headphones on. When a partner is found, the call starts by itself.</p></div>
      <button className="btn btn-outline btn-block" type="button" onClick={leave}>Leave the waiting room</button>
    </Frame>
  );
}

/* ---------- the call ---------- */

type Conn = "signal" | "connecting" | "connected" | "lost";

function CallScreen({ state, refresh, flags }: { state: StudyState; refresh: () => Promise<void>; flags: URLSearchParams }) {
  const call = state.call!;
  const me = state.participant;
  const scenes = call.scenes;
  const current: StudyScene | null = scenes.find((s) => !s.ended_at) ?? null;
  const currentId = current?.id ?? null;
  const [tick, setTick] = useState<TickResult | null>(null);
  const [conn, setConn] = useState<Conn>("signal");
  const [receiving, setReceiving] = useState(false);
  const [needTap, setNeedTap] = useState(false);
  const [phase, setPhase] = useState<"connecting" | "live" | "break" | "finishing">("connecting");
  const [upload, setUpload] = useState<UploadStatus | null>(null);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [breakLeft, setBreakLeft] = useState(0);
  const [micLevel, setMicLevel] = useState<(() => number) | null>(null);
  // The props: records to open and cues that arrive at their moment in the scene.
  const props = current?.card?.props ?? null;
  const [openRecord, setOpenRecord] = useState<number | null>(null);
  const [activeCue, setActiveCue] = useState<number | null>(null);
  const [seenCues, setSeenCues] = useState<number[]>([]);
  const micRef = useRef<ArenaMic | null>(null);
  const callRef = useRef<ArenaCall | null>(null);
  const recRef = useRef<SegmentRecorder | null>(null);
  const iceRef = useRef<IceServer[]>(DEFAULT_ICE);
  const connRef = useRef<Conn>("signal");
  const receivingRef = useRef(false);
  const connTypeRef = useRef<string | null>(null);
  const skewRef = useRef(0);
  const lastTickAt = useRef(0);
  const endingRef = useRef<string | null>(null);
  const closingRef = useRef(false);
  const dropsRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const wakeRef = useRef<WakeLockSentinel | null>(null);
  const reconnectT = useRef<number | null>(null);
  const tickRef = useRef<(() => Promise<void>) | null>(null);
  const announcedRef = useRef<string | null>(null);
  useTicker(500);
  connRef.current = conn;
  receivingRef.current = receiving;

  const wake = async () => {
    try {
      if ("wakeLock" in navigator && document.visibilityState === "visible") wakeRef.current = await navigator.wakeLock.request("screen");
    } catch { /* not available */ }
  };

  const attachRemote = (stream: MediaStream) => {
    const el = audioRef.current;
    if (el) {
      el.srcObject = stream;
      el.play().then(() => setNeedTap(false)).catch(() => setNeedTap(true));
    }
    const track = stream.getAudioTracks()[0];
    if (!track) return;
    const upd = () => setReceiving(!track.muted && track.readyState === "live");
    track.onmute = upd; track.onunmute = upd; track.onended = upd;
    upd();
  };

  const connect = (ice: IceServer[]) => {
    if (closingRef.current) return;
    // The old call is forgotten before it is closed, so its final "closed" event cannot start another reconnect.
    const old = callRef.current; callRef.current = null; old?.close();
    const signal = new SupabaseSignal(`study-${call.id}`);
    let c: ArenaCall | null = null;
    c = new ArenaCall(signal, call.side === "b", me.id, {
      onRemoteStream: (stream) => { if (c === callRef.current) attachRemote(stream); },
      onState: (s) => {
        if (closingRef.current || c !== callRef.current) return;
        if (s === "connected") {
          setConn("connected");
          if (reconnectT.current) { clearTimeout(reconnectT.current); reconnectT.current = null; }
          void c?.connectionType().then((t) => { connTypeRef.current = t; });
        } else if (s === "failed" || s === "disconnected" || s === "closed") {
          setConn("lost"); setReceiving(false);
          scheduleReconnect();
        } else setConn("connecting");
      },
      onPeerBye: () => { if (!closingRef.current && c === callRef.current) { setConn("lost"); setReceiving(false); scheduleReconnect(); } },
      // The partner learnt that the scene has started: check in now instead of waiting for the next 5-second tick.
      onSync: (d) => { if (d && typeof d.started === "string") void tickRef.current?.(); },
    }, ice, flags.get("relay") === "1" ? "relay" : undefined);
    // Each call gets its own copy of the microphone track: closing a call stops its tracks, and the original
    // must keep feeding the recorder and the next call after a drop.
    if (micRef.current) c.addStream(new MediaStream(micRef.current.stream.getAudioTracks().map((t) => t.clone())));
    callRef.current = c;
    c.hello();
  };
  const scheduleReconnect = () => {
    if (reconnectT.current || closingRef.current) return;
    dropsRef.current++;
    void study("event", { call: call.id, scene: currentId, kind: "drop", data: { n: dropsRef.current } }).catch(() => undefined);
    reconnectT.current = window.setTimeout(() => {
      reconnectT.current = null;
      if (closingRef.current || callRef.current?.state === "connected") return;
      connect(iceRef.current);
    }, 4000);
  };
  const reopenMic = async () => {
    try {
      micRef.current?.close();
      const m = await openArenaMic();
      micRef.current = m; setMicLevel(() => m.level);
      const old = recRef.current; recRef.current = null;
      if (old) { await old.stop(); void uploadPending(setUpload); }
      connect(iceRef.current);
      if (current && tick?.started_at && !tick.ended_at) await startRecording(current, tick);
    } catch { setNotice("We could not reopen your microphone. Please reload the page."); }
  };

  useEffect(() => {
    closingRef.current = false;
    let dead = false;
    (async () => {
      try {
        const m = await openArenaMic();
        if (dead) { m.close(); return; }
        micRef.current = m; setMicLevel(() => m.level);
      } catch { setNotice("We could not open your microphone. Please allow it and reload the page."); return; }
      try { iceRef.current = (await study<{ ice: IceServer[] }>("ice")).ice; } catch { iceRef.current = DEFAULT_ICE; }
      if (dead) return;
      connect(iceRef.current);
    })();
    // Anything recorded before a refresh or a crash and not yet sent goes now.
    void uploadPending(setUpload);
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      void wake();
      const t = micRef.current?.stream.getAudioTracks()[0];
      if (micRef.current && (!t || t.readyState === "ended" || t.muted)) { setNotice("You were away. We are reconnecting your microphone."); void reopenMic(); }
      else if (callRef.current && callRef.current.state !== "connected") scheduleReconnect();
    };
    document.addEventListener("visibilitychange", onVis);
    void wake();
    return () => {
      dead = true; closingRef.current = true;
      document.removeEventListener("visibilitychange", onVis);
      if (reconnectT.current) clearTimeout(reconnectT.current);
      callRef.current?.close(); callRef.current = null;
      micRef.current?.close(); micRef.current = null;
      void wakeRef.current?.release().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.id]);

  const offsetNow = () => recRef.current?.meta.offsetMs ?? null;

  // The check-in: every 5 seconds the server learns whether we are connected and receiving, and tells us the time.
  useEffect(() => {
    if (!currentId || phase === "break" || phase === "finishing") return;
    let stop = false;
    const run = async () => {
      try {
        const r = await study<TickResult>("tick", { scene: currentId, connected: connRef.current === "connected", receiving: receivingRef.current, offset_ms: offsetNow(), connection: connTypeRef.current });
        if (stop) return;
        skewRef.current = new Date(r.server_now).getTime() - Date.now();
        lastTickAt.current = Date.now();
        setTick(r);
        if (r.started_at && announcedRef.current !== currentId) { announcedRef.current = currentId; callRef.current?.sync({ started: currentId }); }
      } catch { /* keep trying */ }
    };
    tickRef.current = run;
    void run();
    const id = setInterval(run, 5000);
    return () => { stop = true; clearInterval(id); tickRef.current = null; };
  }, [currentId, phase]);

  const nextSeq = async (scene: StudyScene) => {
    const local = (await listMetas()).filter((m) => m.sceneId === scene.id).map((m) => m.seq);
    return Math.max(0, ...scene.segments.map((s) => s.seq), ...local) + 1;
  };
  const startRecording = async (scene: StudyScene, t: TickResult) => {
    const m = micRef.current;
    if (!m || recRef.current || !t.started_at) return;
    const offset = Math.max(0, Date.now() + skewRef.current - new Date(t.started_at).getTime());
    const rec = new SegmentRecorder(m.stream, call.id, scene.id, await nextSeq(scene), offset);
    recRef.current = rec;
    await rec.start();
  };
  const endScene = async (scene: StudyScene, reason: string | null, endedAt: string | null) => {
    if (endingRef.current === scene.id) return;
    endingRef.current = scene.id;
    const rec = recRef.current; recRef.current = null;
    if (rec) await rec.stop();
    void uploadPending(setUpload);
    const next = scenes.find((s) => s.scene_no > scene.scene_no && !s.ended_at);
    if (next && reason === "time") {
      setPhase("break"); setTick(null);
      const endMs = (endedAt ? new Date(endedAt).getTime() : Date.now() + skewRef.current) - skewRef.current;
      const until = endMs + Number(state.config.break_seconds ?? 30) * 1000;
      await new Promise<void>((resolve) => {
        const id = setInterval(() => {
          const left = Math.ceil((until - Date.now()) / 1000);
          setBreakLeft(Math.max(0, left));
          if (left <= 0) { clearInterval(id); resolve(); }
        }, 250);
      });
      endingRef.current = null;
      setPhase("connecting");
      await refresh();
    } else {
      setPhase("finishing");
      await refresh();
    }
  };

  useEffect(() => {
    if (!tick || !current) return;
    if (tick.started_at && !tick.ended_at && !recRef.current && phase !== "finishing") void startRecording(current, tick);
    if (tick.started_at && phase === "connecting") setPhase("live");
    if (tick.ended_at) { void endScene(current, tick.end_reason, tick.ended_at); return; }
    const gone = (tick.started_at && !tick.partner_connected && tick.partner_seen_ago > 60) || (!tick.started_at && tick.partner_seen_ago > 90);
    if (gone && endingRef.current !== current.id) {
      endingRef.current = current.id;
      const rec = recRef.current; recRef.current = null;
      void (async () => {
        if (rec) await rec.stop();
        void uploadPending(setUpload);
        setPhase("finishing");
        await study("scene_end", { scene: current.id, reason: "partner_gone" }).catch(() => undefined);
        await refresh();
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const leave = async () => {
    setLeaveAsk(false); setPhase("finishing");
    closingRef.current = true;
    const rec = recRef.current; recRef.current = null;
    if (rec) await rec.stop();
    void uploadPending(setUpload);
    if (current) await study("scene_end", { scene: current.id, reason: "left" }).catch(() => undefined);
    await refresh();
  };

  const connectedNow = (() => {
    if (!tick || !tick.started_at) return 0;
    let c = Number(tick.connected_seconds);
    if (!tick.ended_at && tick.partner_connected && conn === "connected" && receiving) c += (Date.now() - lastTickAt.current) / 1000;
    return c;
  })();
  const remaining = current ? (tick && tick.started_at ? Math.max(0, tick.scene_seconds - connectedNow) : current.scene_seconds) : 0;
  useEffect(() => { setSeenCues([]); setActiveCue(null); setOpenRecord(null); }, [currentId]);
  // A cue whose moment has come pops up, one at a time. After a refresh, cues older than 25 seconds are listed, not popped.
  useEffect(() => {
    if (!props || phase !== "live" || activeCue !== null) return;
    const i = props.cues.findIndex((c, n) => !seenCues.includes(n) && Number(c.at_seconds) <= connectedNow);
    if (i < 0) return;
    if (connectedNow - Number(props.cues[i].at_seconds) > 25) { setSeenCues((s) => [...s, i]); return; }
    setActiveCue(i);
    try { navigator.vibrate?.(80); } catch { /* not available */ }
  });
  const gotIt = () => { if (activeCue !== null) setSeenCues((s) => (s.includes(activeCue) ? s : [...s, activeCue])); setActiveCue(null); };
  const paused = !!(tick && tick.started_at && !tick.ended_at && (!tick.partner_connected || conn !== "connected" || !receiving));
  const connLabel = conn === "connected" ? (receiving ? "Connected" : "Connected, no sound yet") : conn === "lost" ? "Reconnecting…" : "Connecting…";
  const nextScene = current ? scenes.find((s) => s.scene_no > current.scene_no) : null;

  return (
    <Frame title={phase === "break" ? "Short break" : phase === "finishing" ? "Ending the call" : current ? `Scene ${current.scene_no} of ${scenes.length}` : "Call"} test={call.is_test}
      right={<span className={`chip ${conn === "connected" && receiving ? "chip-mint" : "chip-cream"}`}>{connLabel}</span>}>
      <audio ref={audioRef} autoPlay playsInline />
      {notice && <Notice tone="coral">{notice}</Notice>}
      {needTap && <button className="btn btn-gold btn-block" type="button" onClick={() => audioRef.current?.play().then(() => setNeedTap(false)).catch(() => undefined)}>Tap to hear your partner</button>}

      {phase === "connecting" && current && (
        <div className="card pad">
          <h3>Connecting to your partner<Dots /></h3>
          <p>{conn === "connected" ? (receiving ? "Connected. Waiting for your partner's phone to be ready." : "Connected. Waiting for your partner's sound.") : "Setting up the call. This can take a few seconds."}</p>
          <p>Scene {current.scene_no} starts when both phones are connected and can hear each other.</p>
          {current.card && <p>You will play the <b>{current.my_role}</b>: {current.card.persona}</p>}
        </div>
      )}

      {phase === "live" && current && (
        <>
          <div className="blk blk-ink study-timer">
            <div className="eyebrow" style={{ color: "var(--cream)" }}>Time left</div>
            <b>{fmtClock(remaining)}</b>
            {paused && <span>Paused. {tick && !tick.partner_connected ? "Your partner's connection dropped. We wait up to 60 seconds for them." : conn !== "connected" ? "Connection lost. We are reconnecting." : "Waiting for your partner's sound."}</span>}
          </div>
          {current.card && (
            <div className="card pad">
              <span className={`chip ${current.my_role === "customer" ? "chip-mint" : "chip-lilac"}`}>You are the {current.my_role}</span>
              <h3>{current.card.title}</h3>
              <p>{current.card.situation}</p>
              <p><b>You:</b> {current.card.persona}</p>
              <p><b>Your partner:</b> {current.card.partner_persona}</p>
            </div>
          )}
          {props && props.records.length > 0 && (
            <div className="tools">
              <div className="eyebrow">Your tools</div>
              <div className="btn-row">{props.records.map((r, i) => <button key={i} className="btn btn-gold btn-sm" type="button" onClick={() => setOpenRecord(i)}>{r.open_label}</button>)}</div>
            </div>
          )}
          {props && seenCues.length > 0 && (
            <div className="tools">
              <div className="eyebrow">Cues so far</div>
              <div className="chips">{[...seenCues].sort((a, b) => a - b).map((i) => <button key={i} className="chip chip-cream" type="button" onClick={() => setActiveCue(i)}>{props.cues[i]?.title}</button>)}</div>
            </div>
          )}
          <Notice>Do not say real names, account numbers, phone numbers or addresses.</Notice>
          {micLevel && <Meter level={micLevel} />}
        </>
      )}
      {openRecord !== null && props?.records[openRecord] && (
        <div className="sheet-back" onClick={() => setOpenRecord(null)}>
          <div className="sheet plate" role="dialog" onClick={(e) => e.stopPropagation()}>
            <div className="eyebrow">{props.records[openRecord].title}</div>
            <div className="kv">{props.records[openRecord].fields.map((f, i) => <span key={`l${i}`} className="kv-row"><span>{f.label}</span><b>{f.value}</b></span>)}</div>
            <button className="btn btn-ink btn-block" type="button" onClick={() => setOpenRecord(null)}>Close</button>
          </div>
        </div>
      )}
      {activeCue !== null && props?.cues[activeCue] && (
        <div className="cue-back">
          <div className="cue blk blk-gold" role="dialog">
            <div className="eyebrow">{props.cues[activeCue].for === "both" ? "Something just happened" : "New for you"}</div>
            <h3>{props.cues[activeCue].title}</h3>
            <p>{props.cues[activeCue].text}</p>
            <button className="btn btn-ink btn-block" type="button" onClick={gotIt}>Got it</button>
          </div>
        </div>
      )}

      {phase === "break" && (
        <div className="card pad">
          <h3>Scene {current ? current.scene_no - 1 : 1} is done</h3>
          <p>Scene {nextScene?.scene_no ?? 2} starts in <b>{breakLeft}</b> seconds. You will play the <b>{nextScene?.my_role ?? (current?.my_role === "customer" ? "agent" : "customer")}</b>.</p>
          <p>Stay on this page and keep your headphones on.</p>
        </div>
      )}

      {phase === "finishing" && <div className="card pad"><h3>Saving your recording<Dots /></h3><p>Please keep this page open for a moment.</p></div>}

      <UploadLine upload={upload} />

      {phase !== "finishing" && <button className="btn btn-outline btn-block" type="button" onClick={() => setLeaveAsk(true)}>Leave the call</button>}
      {leaveAsk && (
        <div className="card pad">
          <p>If you leave now, the call ends for both of you. We pay for the minutes recorded so far.</p>
          <div className="btn-row">
            <button className="btn btn-ink" type="button" onClick={leave}>Yes, leave the call</button>
            <button className="btn btn-outline" type="button" onClick={() => setLeaveAsk(false)}>Stay</button>
          </div>
        </div>
      )}
    </Frame>
  );
}

function UploadLine({ upload, onRetry }: { upload: UploadStatus | null; onRetry?: () => void }) {
  if (!upload || upload.total === 0) return null;
  if (upload.sending) return <p className="note-p">Sending your recording: {upload.sent} of {upload.total} sent<Dots /></p>;
  if (upload.failed > 0) {
    return (
      <Notice tone="coral">
        {upload.failed} recording part{upload.failed === 1 ? "" : "s"} could not be sent. It is saved on this phone.
        {onRetry && <div style={{ marginTop: 8 }}><button className="btn btn-ink btn-sm" type="button" onClick={onRetry}>Send again</button></div>}
      </Notice>
    );
  }
  return <p className="note-p">All recording parts sent.</p>;
}

/* ---------- the end of the visit ---------- */

function Finish({ state, refresh, onLookAgain, onEditBank, forceDone, onFinishNow }: { state: StudyState; refresh: () => Promise<void>; onLookAgain: () => void; onEditBank: () => void; forceDone: boolean; onFinishNow: () => void }) {
  const [upload, setUpload] = useState<UploadStatus | null>(null);
  const [pending, setPending] = useState<number>(-1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const send = async () => {
    await uploadPending(setUpload);
    setPending(await pendingCount());
    await refresh();
  };
  useEffect(() => { void send(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const p = state.participant;
  const host = p.link_type === "host";
  const secs = Number(state.connected_seconds);
  const full = Number(state.config.scene_seconds ?? 300) * 2;
  const leftSecs = Math.max(0, full - secs);
  const early = p.stage === "stopped_early" && leftSecs >= 30 && !forceDone;
  const safe = pending === 0 && !!upload && !upload.sending && upload.failed === 0;
  const confirm = async () => {
    setBusy(true); setErr(null);
    try { await study("confirm", {}); await refresh(); } catch { setErr("We could not save that. Please try again."); } finally { setBusy(false); }
  };

  if (host) {
    return (
      <Frame title="The call has ended" test>
        <div className="card pad"><p>Thank you. The recording is being saved.</p><UploadLine upload={upload} onRetry={send} /></div>
        <button className="btn btn-mint btn-block" type="button" onClick={onLookAgain}>Wait for the next person</button>
      </Frame>
    );
  }
  if (early) {
    return (
      <Frame title="The call ended early" test={p.is_test}>
        <div className="card pad">
          <p>You and your partner were connected for <b>{fmtMinutes(secs)}</b>. That is <b>{naira(state.naira)}</b> so far.</p>
          <p>You can find a new partner for the remaining {fmtMinutes(leftSecs)}, or finish now and be paid for the minutes recorded.</p>
          <UploadLine upload={upload} onRetry={send} />
        </div>
        <div className="stack">
          <button className="btn btn-mint btn-block" type="button" onClick={onLookAgain}>Find a new partner</button>
          <button className="btn btn-outline btn-block" type="button" onClick={() => { void study("event", { kind: "finish_early" }).catch(() => undefined); onFinishNow(); }}>Finish now</button>
        </div>
      </Frame>
    );
  }
  const confirmed = !!state.bank?.confirmed_at;
  return (
    <Frame title={p.stage === "withdrawn" ? "You have withdrawn" : confirmed ? "Thank you" : "You are done"} test={p.is_test}>
      {p.stage === "withdrawn" && <Notice>We are deleting your recording within 30 days. We still pay you for the minutes recorded.</Notice>}
      <div className="card pad">
        <h3>{safe ? "Your recordings are safely received." : "Saving your recordings"}</h3>
        {!safe && pending !== 0 && <UploadLine upload={upload} onRetry={send} />}
        {!safe && upload?.sending === false && upload.failed === 0 && pending > 0 && <button className="btn btn-ink btn-sm" type="button" onClick={send}>Send again</button>}
        <div className="kv" style={{ marginTop: 10 }}>
          <span>Minutes recorded together</span><b>{fmtMinutes(secs)}</b>
          <span>We will pay</span><b>{naira(state.naira)}</b>
        </div>
        {p.is_test && <p className="note-p">TEST: no payment is made for test calls.</p>}
      </div>
      {state.bank && (
        <div className="card pad">
          <h3>Where we will send it</h3>
          <div className="kv">
            <span>Bank</span><b>{state.bank.bank_name}</b>
            <span>Account name</span><b>{state.bank.account_name}</b>
            <span>Account number</span><b className="mono">•••••• {state.bank.last4}</b>
          </div>
          {!confirmed && (
            <div className="stack">
              <button className="btn btn-mint btn-block" type="button" disabled={busy} onClick={confirm}>Yes, this is correct</button>
              <button className="btn btn-outline btn-block" type="button" disabled={busy} onClick={onEditBank}>Change the details</button>
            </div>
          )}
          {confirmed && <Notice>We will send your payment within 24 hours.</Notice>}
          {err && <Notice tone="coral">{err}</Notice>}
        </div>
      )}
      {!state.bank && <div className="card pad"><p>We do not have your bank details yet.</p><button className="btn btn-mint btn-block" type="button" onClick={onEditBank}>Add bank details</button></div>}
      {confirmed && <div className="card pad"><p>You can close this page. We will email you a receipt when the money has been sent.</p></div>}
      <Withdraw state={state} refresh={refresh} />
    </Frame>
  );
}

/** Withdraw from everything, from licensing only, or from public clips only. The payment is unchanged. */
function Withdraw({ state, refresh }: { state: StudyState; refresh: () => Promise<void> }) {
  const [open, setOpen] = useState(false); const [kind, setKind] = useState<"withdraw_all" | "withdraw_licensing" | "withdraw_clips" | null>(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null);
  const p = state.participant;
  if (p.link_type === "host") return null;
  const go = async () => {
    if (!kind) return;
    setBusy(true); setErr(null);
    try { await study("withdraw", { kind }); setDone(kind); setOpen(false); await refresh(); } catch { setErr("We could not save that. Please try again."); } finally { setBusy(false); }
  };
  return (
    <div className="card pad">
      <h3>Changed your mind?</h3>
      {done === "withdraw_all" && <Notice>You have withdrawn. We will delete your recording within 30 days. We still pay you for the minutes recorded.</Notice>}
      {done === "withdraw_licensing" && <Notice>Done. We will not license your recording to companies. Your payment is the same.</Notice>}
      {done === "withdraw_clips" && <Notice>Done. We will not play clips of your voice in public. Your payment is the same.</Notice>}
      {!done && !open && <><p>You can withdraw from the study, or only from licensing or public clips. Your payment does not change.</p><button className="btn btn-outline btn-block" type="button" onClick={() => setOpen(true)}>Withdraw</button></>}
      {open && (
        <div className="stack">
          {([["withdraw_all", "Withdraw from everything. Delete my recording."], ["withdraw_licensing", "Only licensing to companies. Keep my recording in the study."], ["withdraw_clips", "Only public clips. Keep everything else."]] as const).map(([k, label]) => (
            <label key={k} className={`tick${kind === k ? " on" : ""}`}><input type="radio" name="withdraw" checked={kind === k} onChange={() => setKind(k)} /><span>{label}</span></label>
          ))}
          <button className="btn btn-ink btn-block" type="button" disabled={busy || !kind} onClick={go}>Confirm</button>
          <button className="btn btn-outline btn-block" type="button" disabled={busy} onClick={() => setOpen(false)}>Keep things as they are</button>
          {err && <Notice tone="coral">{err}</Notice>}
        </div>
      )}
    </div>
  );
}

/* ---------- the page ---------- */

export function VoiceStudy() {
  const { token, flags } = useMemo(readLink, []);
  const [state, setState] = useState<StudyState | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [welcomed, setWelcomed] = useState(false);
  const [editBank, setEditBank] = useState(false);
  const [lookAgain, setLookAgain] = useState(false);
  const [noTime, setNoTime] = useState(false);
  const soundKey = `vs-sound-${token?.slice(0, 8) ?? ""}`;
  const [soundOk, setSoundOk] = useState(() => typeof sessionStorage !== "undefined" && sessionStorage.getItem(soundKey) === "1");

  const refresh = useMemo(() => async () => {
    try {
      const s = await study<StudyState>("state");
      setState(s); setErr(null);
    } catch (e) {
      setErr(e instanceof StudyError ? e.code : "server");
    }
  }, []);
  useEffect(() => {
    if (!token) { setErr("unknown"); return; }
    void refresh();
  }, [token, refresh]);

  if (typeof navigator !== "undefined" && inAppBrowser()) return <InApp />;
  if (err) return <Closed code={err} onRetry={err === "network" || err === "server" ? () => void refresh() : undefined} />;
  if (!state) return <Frame title="One moment"><div className="card pad"><p>Loading<Dots /></p></div></Frame>;

  const p = state.participant;
  const host = p.link_type === "host";
  if (p.stage === "declined" || state.consent?.kind === "decline") return <Declined />;
  if (state.link_purpose === "bank" || p.stage === "withdrawn") {
    if (editBank || (!state.bank && p.stage !== "withdrawn")) return <BankScreen state={state} onDone={async () => { setEditBank(false); await refresh(); }} onCancel={state.bank ? () => setEditBank(false) : undefined} />;
    return <Finish state={state} refresh={refresh} forceDone onFinishNow={() => undefined} onLookAgain={() => undefined} onEditBank={() => setEditBank(true)} />;
  }
  if (state.call) return <CallScreen key={state.call.id} state={state} refresh={refresh} flags={flags} />;
  if (!state.consent || state.consent.kind !== "consent") {
    if (!welcomed) return <Welcome state={state} onNext={() => setWelcomed(true)} />;
    return <ConsentScreen state={state} onDone={refresh} />;
  }
  if (editBank) return <BankScreen state={state} onDone={async () => { setEditBank(false); await refresh(); }} onCancel={() => setEditBank(false)} />;
  if (!host && !state.bank) return <BankScreen state={state} onDone={refresh} />;
  const finished = p.stage === "finished" || noTime || (p.stage === "stopped_early" && !lookAgain);
  if (finished) return <Finish state={state} refresh={refresh} forceDone={noTime} onFinishNow={() => setNoTime(true)} onLookAgain={() => { setNoTime(false); setLookAgain(true); }} onEditBank={() => setEditBank(true)} />;
  if (!soundOk) return <SoundCheck state={state} onDone={() => { sessionStorage.setItem(soundKey, "1"); setSoundOk(true); }} />;
  return <Waiting state={state} refresh={refresh} onNoTime={() => { setLookAgain(false); setNoTime(true); }} />;
}
