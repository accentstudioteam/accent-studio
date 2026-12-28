// Staff: the study's people, the waiting room, every call with its recordings and the transcript tools, the links,
// and the props for review. Linguists see codes only: never a name, an email or a bank detail.
import { useEffect, useMemo, useState } from "react";
import { Logo } from "@/components/Logo";
import { Num } from "@/components/sx-motion";
import { WordAligner, type Alignment } from "@/components/WordAligner";
import { suggestPii, type PiiSpan } from "@/lib/verify";
import type { PropCue, PropRecord, StudyProps } from "@/lib/study-api";
import { STAGE_LABEL, fmtSecs, naira, speechSpans, studyFn, studyLinkCancel, studyParticipantSet, studyProps, studyPropsSet, studySessions, transcriptSave, when, type PropsCard, type SCall, type SParticipant, type SScene, type SSegment, type Sessions } from "@/lib/study-admin";

type Filter = "all" | "waiting" | "in_call" | "finished" | "tests";

/* ---------- one recording part: player, speech parts, transcript, gloss, PII, alignment ---------- */
function Segment({ seg, url, onSaved }: { seg: SSegment; url: string | null; onSaved: () => Promise<void> }) {
  const t = seg.transcript;
  const [text, setText] = useState(t?.text ?? ""); const [gloss, setGloss] = useState(t?.gloss ?? "");
  const [pii, setPii] = useState<PiiSpan[]>((t?.pii as PiiSpan[]) ?? []); const [spans, setSpans] = useState<{ start: number; end: number }[]>(t?.spans ?? []);
  const [alignment, setAlignment] = useState<Alignment[]>((t?.alignment as Alignment[]) ?? []);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null); const [open, setOpen] = useState(false);
  const save = async (status: "draft" | "verified") => {
    setBusy(true); setErr(null);
    try { await transcriptSave(seg.id, text, gloss, pii, spans, alignment, status); await onSaved(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const split = async () => { if (!url) return; setBusy(true); try { setSpans(await speechSpans(url)); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } };
  const playSpan = (s: { start: number; end: number }) => { if (!url) return; const a = new Audio(url); a.currentTime = s.start; void a.play(); setTimeout(() => a.pause(), Math.max(300, (s.end - s.start) * 1000)); };
  return (
    <div className="sx-block" style={{ marginTop: 8 }}>
      <div className="sx-row-top">
        <div className="sx-row-main"><div className="tlbl">Side {seg.side} · part {seg.seq} · {seg.seconds ? `${Math.round(Number(seg.seconds))} s` : "length unknown"} · starts at {((seg.offset_ms ?? 0) / 1000).toFixed(1)} s{seg.received ? "" : " · not received"}</div></div>
        <div className="sx-row-end">{t && <span className={`chip${t.status === "verified" ? " on" : ""}`}>{t.status}</span>}<button type="button" className="pill ghost" onClick={() => setOpen((v) => !v)}>{open ? "Close" : "Work on it"}</button></div>
      </div>
      {url ? <audio controls preload="none" src={url} style={{ width: "100%", marginTop: 6 }} /> : <div className="sx-row-m">No file for this part.</div>}
      {open && (
        <div style={{ marginTop: 8 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="pill ghost" disabled={busy || !url} onClick={() => void split()}>Split into speech parts</button>
            {spans.map((s, i) => <button key={i} type="button" className="chip" onClick={() => playSpan(s)}>{s.start.toFixed(1)} to {s.end.toFixed(1)} s</button>)}
          </div>
          <div className="tlbl" style={{ marginTop: 8 }}>Transcript (Pidgin, as spoken)</div>
          <textarea className="input" rows={4} value={text} onChange={(e) => { setText(e.target.value); setPii(suggestPii(e.target.value)); }} />
          <div className="tlbl" style={{ marginTop: 8 }}>English gloss</div>
          <textarea className="input" rows={3} value={gloss} onChange={(e) => setGloss(e.target.value)} />
          {pii.length > 0 && <div className="sx-row-m" style={{ marginTop: 6 }}>Possible private details to remove: {pii.map((p) => `${p.text} (${p.type})`).join(", ")}</div>}
          {text && gloss && <div style={{ marginTop: 8 }}><WordAligner transcript={text} gloss={gloss} language="pcm" value={alignment} onChange={setAlignment} disabled={busy} /></div>}
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" className="pill ghost" disabled={busy} onClick={() => void save("draft")}>Save draft</button>
            <button type="button" className="pill" disabled={busy || !text} onClick={() => void save("verified")}>Mark verified</button>
          </div>
          {err && <div className="tbody" style={{ color: "var(--coral)", marginTop: 6 }}>{err}</div>}
        </div>
      )}
    </div>
  );
}

function Scene({ sc, urls }: { sc: SScene; urls: Record<string, string>; onSaved: () => Promise<void> } & { onSaved: () => Promise<void> }) {
  const playBoth = () => {
    const first = (side: "a" | "b") => sc.segments.filter((g) => g.side === side).sort((x, y) => x.seq - y.seq)[0];
    const a = first("a"), b = first("b");
    if (!a || !b || !urls[a.id] || !urls[b.id]) return;
    const ea = new Audio(urls[a.id]), eb = new Audio(urls[b.id]);
    const oa = a.offset_ms ?? 0, ob = b.offset_ms ?? 0, base = Math.min(oa, ob);
    setTimeout(() => void ea.play(), oa - base); setTimeout(() => void eb.play(), ob - base);
  };
  return <>{sc.segments.map((g) => <Segment key={g.id} seg={g} url={urls[g.id] ?? null} onSaved={() => Promise.resolve()} />)}<button type="button" className="pill ghost" style={{ marginTop: 8 }} onClick={playBoth}>Play both tracks lined up</button></>;
}

function Call({ c, people, onSaved }: { c: SCall; people: SParticipant[]; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false); const [urls, setUrls] = useState<Record<string, string>>({}); const [err, setErr] = useState<string | null>(null);
  const toggle = async () => {
    setOpen((v) => !v);
    if (!open && Object.keys(urls).length === 0) { try { const r = await studyFn<{ urls: Record<string, string> }>("admin_tracks", { call_id: c.id }); setUrls(r.urls ?? {}); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } }
  };
  const name = (id: string) => people.find((p) => p.id === id)?.code ?? "?";
  const secs = c.scenes.reduce((n, s) => n + Number(s.connected_seconds), 0);
  return (
    <div className={`sx-row${c.status === "open" ? " sx-spine-gold" : c.status === "finished" ? " sx-spine-mint" : " sx-spine-coral"}`}>
      <div className="sx-row-top">
        <div className="sx-row-main">
          <div className="sx-row-t">{name(c.a_id)} and {name(c.b_id)} {c.is_test && <span className="chip gold">TEST</span>}</div>
          <div className="sx-row-s">{when(c.created_at)} · {c.status}{c.end_reason ? ` (${c.end_reason})` : ""} · {fmtSecs(secs)} connected · {c.a_connection ?? "?"} / {c.b_connection ?? "?"} · {c.drops} drop{c.drops === 1 ? "" : "s"}</div>
          <div className="sx-row-m">{c.scenes.map((s) => `Scene ${s.scene_no}: ${s.card_title ?? "?"} (${Math.round(Number(s.connected_seconds))} s${s.end_reason ? ", " + s.end_reason : ""})`).join(" · ")}</div>
        </div>
        <div className="sx-row-end"><button type="button" className="pill ghost" onClick={() => void toggle()}>{open ? "Close" : "Open"}</button></div>
      </div>
      {open && (
        <div style={{ marginTop: 8 }}>
          {err && <div className="tbody" style={{ color: "var(--coral)" }}>{err}</div>}
          {c.scenes.map((sc) => (
            <div key={sc.id} style={{ marginTop: 10 }}>
              <div className="tlbl">Scene {sc.scene_no} · {sc.card_title} · customer is side {sc.customer} · offsets a {sc.a_offset_ms ?? "?"} ms, b {sc.b_offset_ms ?? "?"} ms</div>
              <Scene sc={sc} urls={urls} onSaved={onSaved} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- links ---------- */
function NewLink({ onMade }: { onMade: () => Promise<void> }) {
  const [type, setType] = useState("test"); const [label, setLabel] = useState(""); const [email, setEmail] = useState(""); const [link, setLink] = useState<string | null>(null); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const make = async () => {
    setBusy(true); setErr(null);
    try { const r = await studyFn<{ link: string; code: string }>("admin_link", { type, label: label || null, email: email || null }); setLink(`${r.code}: ${r.link}`); await onMade(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return (
    <div className="sx-block" style={{ marginTop: 10 }}>
      <div className="tlbl">New link</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
        <select className="input" value={type} onChange={(e) => setType(e.target.value)}><option value="test">Test</option><option value="host">Host</option><option value="participant">Participant</option></select>
        <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Label (for you only)" />
        <input className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email (for the study emails)" />
        <button type="button" className="pill" disabled={busy} onClick={() => void make()}>Make the link</button>
      </div>
      {link && <div className="tbody" style={{ marginTop: 6, wordBreak: "break-all" }}>Shown once, not stored: {link} <button type="button" className="pill ghost" onClick={() => void navigator.clipboard.writeText(link.split(": ")[1] ?? link)}>Copy</button></div>}
      {err && <div className="tbody" style={{ color: "var(--coral)", marginTop: 6 }}>{err}</div>}
    </div>
  );
}

function Person({ p, admin, onChanged }: { p: SParticipant; admin: boolean; onChanged: () => Promise<void> }) {
  const [link, setLink] = useState<string | null>(null); const [email, setEmail] = useState(p.email ?? ""); const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const resend = async () => { setBusy(true); try { const r = await studyFn<{ link: string }>("admin_link", { participant_id: p.id, type: p.link_type }); setLink(r.link); await onChanged(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } };
  const cancel = async () => { setBusy(true); try { await studyLinkCancel(p.id); await onChanged(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } };
  const saveEmail = async () => { setBusy(true); try { await studyParticipantSet(p.id, email, null, null); await onChanged(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } };
  const live = p.links.filter((l) => !l.revoked_at);
  return (
    <div className={`sx-row${p.stage === "in_call" || p.stage === "waiting" ? " sx-spine-gold" : p.stage === "finished" ? " sx-spine-mint" : ""}`}>
      <div className="sx-row-top">
        <div className="sx-row-main">
          <div className="sx-row-t">{p.code}{p.label ? ` · ${p.label}` : ""} {p.is_test && <span className="chip gold">TEST</span>} {p.link_type === "host" && <span className="chip">host</span>}</div>
          <div className="sx-row-s">{STAGE_LABEL[p.stage]} · {p.device ?? "?"} / {p.browser ?? "?"} · {fmtSecs(p.seconds)} · {naira(p.naira)}</div>
          <div className="sx-row-m">{p.consented ? `consent given · licensing ${p.permissions.licensing ? "yes" : "no"} · clips ${p.permissions.clips ? "yes" : "no"}` : "no consent yet"} · bank {p.bank_confirmed ? "confirmed" : p.bank_given ? "given" : "none"} · link used {live.reduce((n, l) => n + l.uses, 0)} times{live.length === 0 ? " · cancelled" : ""}{p.first_seen_at ? ` · first opened ${when(p.first_seen_at)}` : ""}</div>
          {admin && <div className="sx-row-m">{p.full_name ?? "no name yet"} · {p.email ?? "no email"}</div>}
        </div>
        {admin && p.link_type !== "host" && <div className="sx-row-end"><span className="chip">{p.link_type}</span></div>}
      </div>
      {admin && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <button type="button" className="pill ghost" disabled={busy} onClick={() => void resend()}>New link (resend)</button>
          {live.length > 0 && <button type="button" className="pill ghost" disabled={busy} onClick={() => void cancel()}>Cancel the links</button>}
          <input className="input" style={{ maxWidth: 260 }} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" /><button type="button" className="pill ghost" disabled={busy} onClick={() => void saveEmail()}>Save email</button>
        </div>
      )}
      {link && <div className="tbody" style={{ marginTop: 6, wordBreak: "break-all" }}>Shown once: {link}</div>}
      {err && <div className="tbody" style={{ color: "var(--coral)", marginTop: 6 }}>{err}</div>}
    </div>
  );
}

/* ---------- props review ---------- */
function PropsReview({ admin }: { admin: boolean }) {
  const [cards, setCards] = useState<PropsCard[] | null>(null); const [err, setErr] = useState<string | null>(null); const [edit, setEdit] = useState<Record<string, StudyProps>>({}); const [busy, setBusy] = useState<string | null>(null);
  const load = async () => { try { setCards(await studyProps()); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } };
  useEffect(() => { void load(); }, []);
  const current = (c: PropsCard): StudyProps => edit[c.card_id] ?? c.props ?? { records: [], cues: [] };
  const change = (c: PropsCard, next: StudyProps) => setEdit((e) => ({ ...e, [c.card_id]: next }));
  const act = async (c: PropsCard, what: "approve" | "draft" | "save" | "redraft") => {
    setBusy(c.card_id); setErr(null);
    try {
      if (what === "redraft") await studyFn("admin_props", { card_id: c.card_id });
      else await studyPropsSet(c.card_id, what === "approve" ? "approved" : what === "draft" ? "draft" : null, what === "save" ? current(c) : null);
      setEdit((e) => { const n = { ...e }; delete n[c.card_id]; return n; }); await load();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  };
  const Rec = ({ c, r, i }: { c: PropsCard; r: PropRecord; i: number }) => (
    <div className="sx-block" style={{ marginTop: 6 }}>
      <div className="tlbl">Record for the {r.for}: {r.title}</div>
      {admin ? <input className="input" value={r.open_label} onChange={(e) => { const p = current(c); const recs = p.records.map((x, n) => (n === i ? { ...x, open_label: e.target.value } : x)); change(c, { ...p, records: recs }); }} /> : <div className="tbody">Button: {r.open_label}</div>}
      <div className="sx-list" style={{ marginTop: 4 }}>{r.fields.map((f, k) => <div key={k} className="sx-row-m">{f.label}: {f.value}</div>)}</div>
      {r.english_note && <div className="sx-row-m" style={{ marginTop: 4 }}>English: {r.english_note}</div>}
    </div>
  );
  const Cue = ({ c, q, i }: { c: PropsCard; q: PropCue; i: number }) => (
    <div className="sx-block" style={{ marginTop: 6 }}>
      <div className="tlbl">Cue for {q.for} at {q.at_seconds} s: {q.title}</div>
      {admin ? <textarea className="input" rows={2} value={q.text} onChange={(e) => { const p = current(c); const cues = p.cues.map((x, n) => (n === i ? { ...x, text: e.target.value } : x)); change(c, { ...p, cues }); }} /> : <div className="tbody">{q.text}</div>}
      {q.english_note && <div className="sx-row-m" style={{ marginTop: 4 }}>English: {q.english_note}</div>}
    </div>
  );
  return (
    <>
      {err && <div className="tbody" style={{ color: "var(--coral)" }}>{err}</div>}
      {!cards && !err && <div className="full-center"><div className="spin" /></div>}
      <div className="sx-list sx-enter">
        {(cards ?? []).map((c) => {
          const p = current(c);
          return (
            <div key={c.card_id} className={`sx-row${c.status === "approved" ? " sx-spine-mint" : " sx-spine-gold"}`}>
              <div className="sx-row-top">
                <div className="sx-row-main"><div className="sx-row-t">{c.title}</div><div className="sx-row-s">{c.situation}</div><div className="sx-row-m">Customer is persona {c.customer.toUpperCase()} · {c.props ? `${p.records.length} records, ${p.cues.length} cues` : "no props yet"}{c.model ? ` · ${c.model}` : ""}</div></div>
                <div className="sx-row-end"><span className={`chip${c.status === "approved" ? " on" : c.status ? " gold" : ""}`}>{c.status ?? "none"}</span></div>
              </div>
              {p.records.map((r, i) => <Rec key={`r${i}`} c={c} r={r} i={i} />)}
              {p.cues.map((q, i) => <Cue key={`q${i}`} c={c} q={q} i={i} />)}
              {admin && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                  {edit[c.card_id] && <button type="button" className="pill" disabled={busy === c.card_id} onClick={() => void act(c, "save")}>Save changes</button>}
                  {c.status !== "approved" && c.props && <button type="button" className="pill" disabled={busy === c.card_id} onClick={() => void act(c, "approve")}>Approve</button>}
                  {c.status === "approved" && <button type="button" className="pill ghost" disabled={busy === c.card_id} onClick={() => void act(c, "draft")}>Back to draft</button>}
                  <button type="button" className="pill ghost" disabled={busy === c.card_id} onClick={() => void act(c, "redraft")}>{busy === c.card_id ? "Working…" : "Redraft with the model"}</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ---------- the page ---------- */
export function StudySessions({ onBack, embedded }: { onBack: () => void; embedded?: boolean }) {
  const [d, setD] = useState<Sessions | null>(null); const [err, setErr] = useState<string | null>(null); const [filter, setFilter] = useState<Filter>("all"); const [tab, setTab] = useState<"people" | "calls" | "props">("people");
  const load = async () => { try { setD(await studySessions()); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } };
  useEffect(() => { void load(); const id = setInterval(() => void load(), 20000); return () => clearInterval(id); }, []);
  const people = useMemo(() => {
    const all = d?.participants ?? [];
    return { all, waiting: all.filter((p) => p.stage === "waiting"), in_call: all.filter((p) => p.stage === "in_call"), finished: all.filter((p) => p.stage === "finished" || p.stage === "stopped_early"), tests: all.filter((p) => p.is_test) }[filter];
  }, [d, filter]);
  const count = (s: string) => (d?.participants ?? []).filter((p) => p.stage === s).length;
  const admin = !!d?.is_admin;
  return (
    <div className="app ankara studio-ank">
      {!embedded && <div className="topbar"><button type="button" className="sx-link" onClick={onBack}>‹ back</button><Logo height={22} tone="mono" /></div>}
      <div className="shell wide">
        <div className="sx-head"><div><div className="eyebrow">Pidgin study</div><h1 className="h1">Sessions{d ? <> · <Num value={d.participants.length} /> people</> : ""}</h1></div></div>
        {d && (
          <div className="stats sx-rise">
            <div className="stat"><div className="n">{count("invited") + count("evening_chosen")}</div><div className="s">Invited, not yet started</div></div>
            <div className={`stat${d.waiting.length ? " sx-spine-gold" : ""}`}><div className="n">{d.waiting.length}</div><div className="s">In the waiting room now</div></div>
            <div className="stat"><div className="n">{count("in_call")}</div><div className="s">In a call</div></div>
            <div className="stat sx-spine-mint"><div className="n">{count("finished")}</div><div className="s">Finished</div></div>
            <div className={`stat${count("stopped_early") + count("no_partner") ? " sx-spine-coral" : ""}`}><div className="n">{count("stopped_early") + count("no_partner")}</div><div className="s">Stopped early or no partner</div></div>
          </div>
        )}
        <div className="sx-bar">
          {(["people", "calls", "props"] as const).map((t) => <button key={t} type="button" className={`chip${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{{ people: "People", calls: "Calls", props: "Scene props" }[t]}</button>)}
          <div className="sx-bar-end"><button type="button" className="pill ghost" onClick={() => void load()}>Refresh</button></div>
        </div>
        {!admin && d && <p className="sx-note">Linguist view: study codes only. Names, emails and bank details are never shown here. Verifying a study recording does not create rally earnings.</p>}
        {err && <div className="sx-block sx-block-coral sx-pop"><div className="tlbl">The study did not load</div><div className="tbody">{err}</div></div>}
        {!d && !err && <div className="full-center"><div className="spin" /></div>}
        {d && tab === "people" && (
          <>
            {d.waiting.length > 0 && <div className="sx-block sx-block-mint" style={{ marginTop: 8 }}><div className="tlbl">Waiting room</div><div className="tbody">{d.waiting.map((w) => `${w.code}${w.is_host ? " (host)" : ""} since ${when(w.since)}${w.flagged ? " · flagged, needs a host" : ""}`).join(" · ")}</div></div>}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "10px 0" }}>
              {(["all", "waiting", "in_call", "finished", "tests"] as Filter[]).map((f) => <button key={f} type="button" className={`chip${filter === f ? " on" : ""}`} onClick={() => setFilter(f)}>{{ all: "All", waiting: "Waiting", in_call: "In a call", finished: "Finished", tests: "Tests" }[f]}</button>)}
            </div>
            {admin && <NewLink onMade={load} />}
            <div className="sx-list sx-enter" style={{ marginTop: 10 }}>{people.map((p) => <Person key={p.id} p={p} admin={admin} onChanged={load} />)}</div>
            {people.length === 0 && <div className="empty sx-pop"><b>Nobody here yet.</b><span>People appear when a link is made.</span></div>}
          </>
        )}
        {d && tab === "calls" && (
          <div className="sx-list sx-enter" style={{ marginTop: 10 }}>
            {d.calls.map((c) => <Call key={c.id} c={c} people={d.participants} onSaved={load} />)}
            {d.calls.length === 0 && <div className="empty sx-pop"><b>No calls yet.</b><span>A call appears the moment two people are paired.</span></div>}
          </div>
        )}
        {d && tab === "props" && (
          <div style={{ marginTop: 10 }}>
            <p className="sx-note">The records, cues and events each scene carries. Drafted in Pidgin by the model that writes the cards; test and host links see drafts, participants see only approved props.</p>
            <PropsReview admin={admin} />
          </div>
        )}
      </div>
    </div>
  );
}
