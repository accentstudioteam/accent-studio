// Admins only: deletion dates, withdrawals, complaints and data requests, the outside services, and the study's switches.
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { LOG_LABEL, day, mailTest, studyPrivacy, studyPrivacySet, when, type PrivacyData } from "@/lib/study-admin";

export function StudyPrivacy({ onBack, embedded }: { onBack: () => void; embedded?: boolean }) {
  const [d, setD] = useState<PrivacyData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newKind, setNewKind] = useState("complaint"); const [newCode, setNewCode] = useState(""); const [newNote, setNewNote] = useState("");
  const [emails, setEmails] = useState("");
  const [testTo, setTestTo] = useState(""); const [testResult, setTestResult] = useState<string | null>(null);
  const load = async () => { try { const x = await studyPrivacy(); setD(x); setEmails(((x.config.test_emails as string[]) ?? []).join(", ")); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } };
  useEffect(() => { void load(); }, []);
  const set = async (action: string, id: string | null, note: string | null, data: Record<string, unknown> | null) => {
    try { await studyPrivacySet(action, id, note, data); await load(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const cfg = (key: string, value: unknown) => set("config", null, null, { key, value });
  const open = (d?.log ?? []).filter((l) => !l.done_at);
  const c = d?.config ?? {};
  return (
    <div className="app ankara studio-ank">
      {!embedded && <div className="topbar"><button type="button" className="sx-link" onClick={onBack}>‹ back</button><Logo height={22} tone="mono" /></div>}
      <div className="shell wide">
        <div className="sx-head"><div><div className="eyebrow">Pidgin study</div><h1 className="h1">Privacy{d ? ` · ${open.length} open` : ""}</h1></div></div>
        {err && <div className="sx-block sx-block-coral sx-pop"><div className="tlbl">Something did not load</div><div className="tbody">{err}</div></div>}
        {!d && !err && <div className="full-center"><div className="spin" /></div>}
        {d && (
          <>
            <div className="tlbl" style={{ margin: "18px 2px 6px" }}>Switches</div>
            <div className="sx-list">
              <div className="sx-row"><div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">Participant links</div><div className="sx-row-s">{c.participants_open ? "Open: participant links work" : "Closed: participant links are refused until Part 3"}</div></div><div className="sx-row-end"><span className={`chip${c.participants_open ? " on" : ""}`}>{c.participants_open ? "open" : "closed"}</span></div></div></div>
              <div className="sx-row"><div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">Emails</div><div className="sx-row-s">{c.emails_open ? "Open: emails go to every participant" : "Test list only: the server refuses any other address"}</div>
                <div style={{ marginTop: 6 }}><input className="input" value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="Test addresses, separated by commas" /><button type="button" className="pill ghost" style={{ marginTop: 6 }} onClick={() => void cfg("test_emails", emails.split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))}>Save the test list</button></div></div>
                <div className="sx-row-end"><span className={`chip${c.emails_open ? " on" : " gold"}`}>{c.emails_open ? "open" : "test list"}</span></div></div></div>
              <div className="sx-row"><div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">Send the five test emails</div><div className="sx-row-s">Consent copy, confirm your details, call ended early, correct your details, receipt. Marked TEST. The address must be on the test list.</div>
                <div style={{ marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap" }}><input className="input" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="Address on the test list" /><button type="button" className="pill ghost" onClick={() => { setTestResult("Sending…"); mailTest(testTo.trim()).then((r) => setTestResult(Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(" · "))).catch((e) => setTestResult(e instanceof Error ? e.message : String(e))); }}>Send</button></div>
                {testResult && <div className="sx-row-m" style={{ marginTop: 6 }}>{testResult}</div>}</div></div></div>
              <div className="sx-row"><div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">Company notice (14 days before licensing)</div><div className="sx-row-s">Built, {c.company_notice_on ? "switched on" : "switched off"}. Nothing is sent while it is off.</div></div><div className="sx-row-end"><button type="button" className="pill ghost" onClick={() => void cfg("company_notice_on", !c.company_notice_on)}>{c.company_notice_on ? "Switch off" : "Switch on"}</button></div></div></div>
              <div className="sx-row"><div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">No-partner payment</div><div className="sx-row-s">{c.no_partner_naira === null || c.no_partner_naira === undefined ? "Not set. Until it is, these payments sit under Needs a decision." : `${c.no_partner_naira} naira`}</div></div></div></div>
              <div className="sx-row"><div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">Public clips</div><div className="sx-row-s">At most {String(c.clip_max_seconds ?? 20)} seconds, only from people who said yes to clips and have not withdrawn.</div></div></div></div>
            </div>

            <div className="tlbl" style={{ margin: "18px 2px 6px" }}>Open · {open.length}</div>
            {open.length === 0 && <div className="empty sx-pop"><b>Nothing open.</b><span>Withdrawals, complaints, data requests and deletion dates appear here.</span></div>}
            <div className="sx-list sx-enter">
              {open.map((l) => (
                <div key={l.id} className={`sx-row${l.due_at && new Date(l.due_at) < new Date() ? " sx-spine-coral" : " sx-spine-gold"}`}>
                  <div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">{LOG_LABEL[l.kind] ?? l.kind}{l.code ? ` · ${l.code}` : ""}</div><div className="sx-row-s">{when(l.at)}{l.due_at ? ` · due ${day(l.due_at)}` : ""}</div>{l.note && <div className="sx-row-m">{l.note}</div>}</div>
                    <div className="sx-row-end"><button type="button" className="pill ghost" onClick={() => void set("done", l.id, null, null)}>Done</button></div></div>
                </div>
              ))}
            </div>
            <div className="sx-block" style={{ marginTop: 10 }}>
              <div className="tlbl">Log a complaint or a data request</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
                <select className="input" value={newKind} onChange={(e) => setNewKind(e.target.value)}><option value="complaint">Complaint</option><option value="data_request">Data request</option></select>
                <input className="input" value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="Study code, e.g. PS-0001" />
              </div>
              <textarea className="input" rows={2} style={{ marginTop: 6 }} value={newNote} onChange={(e) => setNewNote(e.target.value)} placeholder="What they asked for" />
              <button type="button" className="pill" style={{ marginTop: 6 }} onClick={() => { const p = d.retention.find((r) => r.code === newCode.trim().toUpperCase()); void set("add", null, newNote, { kind: newKind, code: newCode.trim().toUpperCase(), participant: p ? undefined : null }); setNewNote(""); }}>Add</button>
            </div>

            <div className="tlbl" style={{ margin: "18px 2px 6px" }}>Deletion dates</div>
            <div className="sx-list">
              {d.retention.map((r) => (
                <div key={r.code} className="sx-row">
                  <div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">{r.code}{r.is_test ? " · TEST" : ""}</div>
                    <div className="sx-row-s">Recording: {r.recorded_at ? (r.permissions.licensing ? `keep until ${day(r.recording_until)} (licensing yes)` : "until 12 months after the results are published (licensing no)") : "none yet"}{r.permissions.withdrawn ? " · withdrawn, delete within 30 days" : ""}</div>
                    <div className="sx-row-m">Bank details: {r.bank_held ? (r.bank_until ? `delete after ${day(r.bank_until)}` : "held until 30 days after payment") : "none held"} · licensing {r.permissions.licensing ? "yes" : "no"} · clips {r.permissions.clips ? "yes" : "no"}</div></div></div>
                </div>
              ))}
            </div>

            <div className="tlbl" style={{ margin: "18px 2px 6px" }}>Outside services</div>
            <div className="sx-list">
              {d.services.map((s) => (
                <div key={s.name} className={`sx-row${s.status === "allowed" ? " sx-spine-mint" : " sx-spine-coral"}`}>
                  <div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">{s.name}</div><div className="sx-row-s">{s.purpose}</div><div className="sx-row-m">{s.terms}</div></div><div className="sx-row-end"><span className={`chip${s.status === "allowed" ? " on" : " coral"}`}>{s.status}</span></div></div>
                </div>
              ))}
            </div>
            <p className="sx-note">The same list is public at accentstudio.io/voice-study/services. Done items stay in the database as the record.</p>
            {(d.log.filter((l) => l.done_at)).length > 0 && (
              <>
                <div className="tlbl" style={{ margin: "18px 2px 6px" }}>Done</div>
                <div className="sx-list">{d.log.filter((l) => l.done_at).map((l) => <div key={l.id} className="sx-row sx-spine-mint"><div className="sx-row-top"><div className="sx-row-main"><div className="sx-row-t">{LOG_LABEL[l.kind] ?? l.kind}{l.code ? ` · ${l.code}` : ""}</div><div className="sx-row-s">{when(l.at)} · done {when(l.done_at)}</div>{l.note && <div className="sx-row-m">{l.note}</div>}</div></div></div>)}</div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
