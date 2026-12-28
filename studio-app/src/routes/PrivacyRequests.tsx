import { useEffect, useMemo, useState } from "react";
import { Logo } from "@/components/Logo";
import { Num, useRowMotion } from "@/components/sx-motion";
import { heldLines, KIND, privacyRequestDone, privacyRequests, STATUS, type PrivacyRequest, type PrivacyStatus } from "@/lib/privacy";

type Filter = "all" | "review" | "done";
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const SPINE: Partial<Record<PrivacyStatus, string>> = { review: " sx-spine-gold", done: " sx-spine-mint" };
const CHIP: Partial<Record<PrivacyStatus, string>> = { review: " gold", done: " on" };

/** Admins only: requests made through the privacy form. Most complete on their own; the gold ones wait for you. */
export function PrivacyRequests({ onBack, embedded }: { onBack: () => void; embedded?: boolean }) {
  const [rows, setRows] = useState<PrivacyRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    setErr(null);
    try { setRows(await privacyRequests()); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const by = useMemo<Record<Filter, PrivacyRequest[]>>(() => ({
    all: rows, review: rows.filter((r) => r.status === "review"), done: rows.filter((r) => r.status === "done"),
  }), [rows]);
  const visible = by[filter];
  const cls = useRowMotion(visible, (r) => r.id, (r) => r.status);

  const markDone = async (id: string) => {
    try { await privacyRequestDone(id, notes[id] ?? ""); await load(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div className="app ankara studio-ank">
      {!embedded && (
        <div className="topbar">
          <button type="button" className="sx-link" onClick={onBack}>‹ back</button>
          <Logo height={22} tone="mono" />
        </div>
      )}
      <div className="shell wide">
        <div className="sx-head">
          <div>
            <div className="eyebrow">Website</div>
            <h1 className="h1">Privacy requests{!loading || rows.length ? <> · <Num value={rows.length} /></> : ""}</h1>
          </div>
        </div>
        <div className={`sx-bar${loading ? " sx-working" : ""}`} role="group" aria-label="Show">
          {([["all", "All"], ["review", "Needs you"], ["done", "Done"]] as [Filter, string][]).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={filter === k} className={`chip num${filter === k ? " on" : ""}${k === "review" && filter !== "review" && by.review.length ? " gold" : ""}`} onClick={() => setFilter(k)}>{label} {by[k].length}</button>
          ))}
          <div className="sx-bar-end"><button type="button" className="pill ghost" onClick={() => void load()} disabled={loading}>Refresh</button></div>
        </div>
        <p className="sx-note">
          Requests from the form at accentstudio.io/privacy-request. A copy or a deletion for someone without a studio account completes on its own once they press the link we email them.
          Gold ones need a person: the address has a studio account, or they asked something else. Reply by email, then mark it done here. The law gives one calendar month.
        </p>
        {err && (
          <div className="sx-block sx-block-coral sx-pop" style={{ marginBottom: 12 }}>
            <div className="tlbl">That didn&rsquo;t work</div>
            <div className="tbody">{err}</div>
          </div>
        )}
        {loading && rows.length === 0 && <div className="full-center"><div className="spin" /></div>}
        {!loading && !err && visible.length === 0 && (
          <div className="empty sx-pop">
            <b>{rows.length === 0 ? "No requests yet." : "Nothing here."}</b>
            <span>{rows.length === 0 ? "They arrive from the privacy form on the website." : "Pick another group above."}</span>
          </div>
        )}
        {visible.length > 0 && (
          <div className="sx-list sx-enter">
            {visible.map((r) => {
              const isOpen = open === r.id;
              const spine = SPINE[r.status] ?? "";
              return [
                <button key={r.id} type="button" className={`sx-row${spine}${cls(r)}`} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
                  <div className="sx-row-top">
                    <div className="sx-row-main">
                      <div className="sx-row-t">{KIND[r.kind]}</div>
                      <div className="sx-row-s">{r.email}</div>
                      <div className="sx-row-m">{when(r.created_at)}{r.outcome ? ` · ${r.outcome}` : ""}</div>
                    </div>
                    <div className="sx-row-end"><span className={`chip${CHIP[r.status] ?? ""}`}>{STATUS[r.status]}</span></div>
                  </div>
                </button>,
                isOpen && (
                  <div key={`${r.id}-open`} className={`sx-row sx-view${spine}`}>
                    <div className="sx-pair">
                      <div className="stack">
                        <div className="tile">
                          <div className="tlbl">Their message</div>
                          <div className="sx-read" style={{ whiteSpace: "pre-wrap" }}>{r.message ?? <span className="muted">No message.</span>}</div>
                        </div>
                        <div className="tile">
                          <div className="tlbl">What we hold</div>
                          <div className="tbody">{r.held ? heldLines(r.held).join(" · ") : <span className="muted">Not known until they press the link.</span>}</div>
                        </div>
                      </div>
                      <div className="tile">
                        <div className="tlbl">Timeline</div>
                        <div className="tbody">
                          Asked {when(r.created_at)}{r.confirmed_at ? <><br />Confirmed {when(r.confirmed_at)}</> : null}{r.done_at ? <><br />Done {when(r.done_at)}</> : null}
                        </div>
                        {r.status === "review" && (
                          <>
                            <div className="field" style={{ marginTop: 12 }}>
                              <label>What you did</label>
                              <textarea rows={3} value={notes[r.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))} placeholder="Replied on 3 January; corrected the surname." />
                            </div>
                            <div className="btn-row">
                              <a className="pill ghost" href={`mailto:${r.email}?subject=${encodeURIComponent("Your privacy request to Accent Studio")}`}>Reply by email</a>
                              <button type="button" className="pill" onClick={() => void markDone(r.id)}>Mark done</button>
                            </div>
                          </>
                        )}
                        {r.note && <div className="sx-meta" style={{ marginTop: 8 }}>{r.note}</div>}
                      </div>
                    </div>
                  </div>
                ),
              ];
            })}
          </div>
        )}
      </div>
    </div>
  );
}
