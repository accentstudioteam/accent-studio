import { useEffect, useMemo, useState } from "react";
import { Logo } from "@/components/Logo";
import { Num, useRowMotion } from "@/components/sx-motion";
import { actionNames, countryName, duration, markOwnBrowser, PAGES, sectionName, siteVisits, type SiteVisit, type SiteVisitor } from "@/lib/visits";

type Filter = "all" | "repeat" | "today";
const FILTERS: [Filter, string][] = [["all", "Everyone"], ["repeat", "Repeat visitors"], ["today", "Today"]];

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
const times = (n: number) => `${n} visit${n === 1 ? "" : "s"}`;

/** One visit: when, how long, which pages, and the time on each section. */
function VisitTile({ v }: { v: SiteVisit }) {
  return (
    <div className="tile">
      <div className="tlbl">Visit {v.visit_no} · {when(v.started_at)}</div>
      <div className="tbody">
        <b>{duration(v.seconds)}</b> in {countryName(v.country)} on a {v.device ?? "device"}{v.referrer ? `, from ${v.referrer}` : ""}
      </div>
      {v.views.map((w, i) => {
        const did = actionNames(w.actions);
        return (
          <div key={i} style={{ marginTop: 12 }}>
            <div className="sx-row-s"><b>{PAGES[w.page] ?? w.page}</b> · {duration(w.seconds)}</div>
            {Object.entries(w.sections).sort((a, b) => b[1] - a[1]).map(([id, s]) => (
              <div key={id} className="sx-row-m" style={{ display: "flex", justifyContent: "space-between", gap: 16, maxWidth: 420, padding: "3px 0" }}>
                <span>{sectionName(w.page, id)}</span><span className="num">{duration(s)}</span>
              </div>
            ))}
            {did.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>{did.map((d) => <span key={d} className="chip on">{d}</span>)}</div>}
          </div>
        );
      })}
    </div>
  );
}

/** Admins only: who has been on the public site, how often, and what they read. The database refuses anyone else. */
export function Visits({ onBack, embedded }: { onBack: () => void; embedded?: boolean }) {
  const [rows, setRows] = useState<SiteVisitor[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setErr(null);
    try { setRows(await siteVisits()); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setLoading(false);
  };
  useEffect(() => { markOwnBrowser(); void load(); }, []);

  const by = useMemo<Record<Filter, SiteVisitor[]>>(() => ({
    all: rows, repeat: rows.filter((r) => r.visits > 1), today: rows.filter((r) => r.list.some((v) => isToday(v.started_at))),
  }), [rows]);
  const visible = by[filter];
  const cls = useRowMotion(visible, (r) => r.id, (r) => String(r.visits));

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
            <h1 className="h1">Visitors{!loading || rows.length ? <> · <Num value={rows.length} /></> : ""}</h1>
          </div>
        </div>
        <div className={`sx-bar${loading ? " sx-working" : ""}`} role="group" aria-label="Show">
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={filter === k} className={`chip num${filter === k ? " on" : ""}`} onClick={() => setFilter(k)}>{label} {by[k].length}</button>
          ))}
          <div className="sx-bar-end"><button type="button" className="pill ghost" onClick={() => void load()} disabled={loading}>Refresh</button></div>
        </div>
        <p className="sx-note">
          People who visited the home, labs or Voices Bank page in the last 90 days and pressed Accept all. Open one to see every visit.
          Gold is a repeat visitor. The same person on another device or browser counts as someone new.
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
            <b>{rows.length === 0 ? "No visits yet." : "Nobody here."}</b>
            <span>{rows.length === 0 ? "They appear a few seconds after someone presses Accept all." : "Pick another group above."}</span>
          </div>
        )}
        {visible.length > 0 && (
          <div className="sx-list sx-enter">
            {visible.map((r) => {
              const isOpen = open === r.id;
              const last = r.list[0];
              const spine = r.visits > 1 ? " sx-spine-gold" : "";
              return [
                <button key={r.id} type="button" className={`sx-row${spine}${cls(r)}`} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)}>
                  <div className="sx-row-top">
                    <div className="sx-row-main">
                      <div className="sx-row-t">{countryName(last?.country ?? null)}</div>
                      <div className="sx-row-s">{last ? `${duration(last.seconds)} on ${[...new Set(last.views.map((w) => PAGES[w.page] ?? w.page))].join(", ")}` : "Older visits have been deleted"}</div>
                      <div className="sx-row-m">Last here {when(r.last_seen)} · visitor {r.id.slice(0, 4)}</div>
                    </div>
                    <div className="sx-row-end"><span className={`chip num${r.visits > 1 ? " gold" : ""}`}>{times(r.visits)}</span></div>
                  </div>
                </button>,
                isOpen && (
                  <div key={`${r.id}-open`} className={`sx-row sx-view${spine}`}>
                    <div className="stack">{r.list.map((v) => <VisitTile key={v.id} v={v} />)}</div>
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
