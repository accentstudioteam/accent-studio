// Admins only: the study's payments, in the groups the prompt names. "Payment sent" asks for the bank reference and
// works once; "Transfer failed" puts a paid row back for another try.
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { Num } from "@/components/sx-motion";
import { PAY_LABEL, PAY_ORDER, fmtSecs, naira, studyPaymentSet, studyPayments, when, type PayStatus, type Payment } from "@/lib/study-admin";

const SPINE: Record<PayStatus, string> = { ready: " sx-spine-gold", waiting_bank: "", needs_decision: " sx-spine-coral", on_hold: " sx-spine-coral", paid: " sx-spine-mint", failed: " sx-spine-coral" };

function Row({ p, onChanged }: { p: Payment; onChanged: () => Promise<void> }) {
  const [mode, setMode] = useState<null | "paid" | "hold" | "change" | "failed">(null);
  const [note, setNote] = useState(""); const [ref, setRef] = useState(""); const [amount, setAmount] = useState(String(p.decided_naira ?? p.naira));
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [showHistory, setShowHistory] = useState(false);
  const act = async (action: string) => {
    setBusy(true); setErr(null);
    try {
      const r = await studyPaymentSet(p.id, action, note || null, ref || null, action === "change" ? Number(amount) : null);
      if (r && "error" in r && r.error) throw new Error({ reference: "Please enter the bank reference.", reason: "Please give the reason.", already_paid: "This payment was already marked as sent." }[r.error] ?? r.error);
      setMode(null); setNote(""); setRef(""); await onChanged();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const due = p.decided_naira ?? p.naira;
  return (
    <div className={`sx-row${SPINE[p.status]}`}>
      <div className="sx-row-top">
        <div className="sx-row-main">
          <div className="sx-row-t">{naira(due)}{p.decided_naira !== null && p.decided_naira !== p.naira ? <span className="sx-row-s"> (worked out: {naira(p.naira)})</span> : null} {p.is_test && <span className="chip gold">TEST</span>}</div>
          <div className="sx-row-s">{p.code}{p.full_name ? ` · ${p.full_name}` : ""} · {fmtSecs(p.seconds)} connected</div>
          <div className="sx-row-m">{p.bank ? `${p.bank.bank_name} · ${p.bank.account_name} · ${p.bank.account_number}${p.bank.confirmed_at ? " · confirmed " + when(p.bank.confirmed_at) : " · not confirmed"}` : "No bank details yet"}</div>
          {p.reason && <div className="sx-row-m">Reason: {p.reason}</div>}
          {p.hold_reason && <div className="sx-row-m">Hold: {p.hold_reason}{p.reply_due ? ` · reply by ${when(p.reply_due)}` : ""}</div>}
          {p.reference && <div className="sx-row-m">Reference {p.reference} · sent {when(p.paid_at)}</div>}
        </div>
        <div className="sx-row-end"><span className={`chip${p.status === "paid" ? " on" : p.status === "ready" ? " gold" : p.status === "waiting_bank" ? "" : " coral"}`}>{PAY_LABEL[p.status]}</span></div>
      </div>
      <div className="btn-row" style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
        {p.status === "ready" && <button type="button" className="pill" onClick={() => setMode("paid")}>Payment sent</button>}
        {(p.status === "ready" || p.status === "needs_decision" || p.status === "waiting_bank") && <button type="button" className="pill ghost" onClick={() => setMode("hold")}>Hold</button>}
        {(p.status === "ready" || p.status === "needs_decision" || p.status === "on_hold") && <button type="button" className="pill ghost" onClick={() => setMode("change")}>{p.status === "needs_decision" ? "Decide the amount" : "Change the amount"}</button>}
        {p.status === "on_hold" && <button type="button" className="pill" onClick={() => void act("release")}>Release</button>}
        {p.status === "paid" && <button type="button" className="pill ghost" onClick={() => setMode("failed")}>Transfer failed</button>}
        {p.status === "failed" && <button type="button" className="pill" onClick={() => void act("retry")}>Try again</button>}
        {p.history.length > 0 && <button type="button" className="pill ghost" onClick={() => setShowHistory((v) => !v)}>History ({p.history.length})</button>}
      </div>
      {mode && (
        <div className="sx-block" style={{ marginTop: 8 }}>
          {mode === "paid" && <><div className="tlbl">The bank reference of the transfer</div><input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Reference" /></>}
          {mode === "change" && <><div className="tlbl">Amount in naira</div><input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} /></>}
          {mode !== "paid" && <><div className="tlbl" style={{ marginTop: 6 }}>Reason (the person is told this)</div><textarea className="input" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></>}
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" className="pill" disabled={busy} onClick={() => void act(mode)}>{{ paid: "Mark as sent", hold: "Put on hold for 7 days", change: "Save the amount", failed: "Mark as failed" }[mode]}</button>
            <button type="button" className="pill ghost" disabled={busy} onClick={() => setMode(null)}>Cancel</button>
          </div>
          {err && <div className="tbody" style={{ color: "var(--coral)", marginTop: 6 }}>{err}</div>}
        </div>
      )}
      {showHistory && (
        <div className="sx-list" style={{ marginTop: 8 }}>
          {p.history.map((h, i) => <div key={i} className="sx-row-m">{when(h.at)} · {h.action}{h.naira !== null && h.naira !== undefined ? ` · ${naira(h.naira)}` : ""}{h.reference ? ` · ${h.reference}` : ""}{h.note ? ` · ${h.note}` : ""}</div>)}
        </div>
      )}
    </div>
  );
}

export function StudyPayments({ onBack, embedded }: { onBack: () => void; embedded?: boolean }) {
  const [rows, setRows] = useState<Payment[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = async () => { try { setRows(await studyPayments()); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } };
  useEffect(() => { void load(); }, []);
  const groups = PAY_ORDER.map((s) => ({ status: s, items: (rows ?? []).filter((r) => r.status === s) }));
  const ready = groups[0].items.reduce((n, r) => n + (r.decided_naira ?? r.naira), 0);
  return (
    <div className="app ankara studio-ank">
      {!embedded && <div className="topbar"><button type="button" className="sx-link" onClick={onBack}>‹ back</button><Logo height={22} tone="mono" /></div>}
      <div className="shell wide">
        <div className="sx-head"><div><div className="eyebrow">Pidgin study</div><h1 className="h1">Payments{rows ? <> · <Num value={groups[0].items.length} /> to send</> : ""}</h1></div></div>
        {rows && (
          <div className="stats sx-rise">
            <div className={`stat${groups[0].items.length ? " sx-spine-gold" : ""}`}><div className="n">{naira(ready)}</div><div className="s">Ready to pay</div></div>
            <div className="stat"><div className="n">{groups[1].items.length}</div><div className="s">Waiting for bank details</div></div>
            <div className={`stat${groups[2].items.length + groups[3].items.length ? " sx-spine-coral" : ""}`}><div className="n">{groups[2].items.length + groups[3].items.length}</div><div className="s">Needs a decision or on hold</div></div>
            <div className="stat sx-spine-mint"><div className="n">{naira(groups[4].items.reduce((n, r) => n + (r.decided_naira ?? r.naira), 0))}</div><div className="s">Paid so far</div></div>
          </div>
        )}
        <div className="sx-bar"><span className="sx-bar-lab">10 connected minutes pay 5,000 naira; an early end pays 500 naira per started minute</span><div className="sx-bar-end"><button type="button" className="pill ghost" onClick={() => void load()}>Refresh</button></div></div>
        <p className="sx-note">Admins only. Send the money from the bank, then press "Payment sent" and enter the bank reference. The receipt email goes out from that. A hold gives the person 7 days to reply. Test calls are marked TEST and are never paid.</p>
        {err && <div className="sx-block sx-block-coral sx-pop"><div className="tlbl">The payments did not load</div><div className="tbody">{err}</div></div>}
        {!rows && !err && <div className="full-center"><div className="spin" /></div>}
        {groups.map((g) => g.items.length > 0 && (
          <div key={g.status}>
            <div className="tlbl" style={{ margin: "18px 2px 6px" }}>{PAY_LABEL[g.status]} · {g.items.length}</div>
            <div className="sx-list sx-enter">{g.items.map((p) => <Row key={p.id} p={p} onChanged={load} />)}</div>
          </div>
        ))}
        {rows && rows.length === 0 && <div className="empty sx-pop"><b>No payments yet.</b><span>A row appears here when a call finishes or a person stops early.</span></div>}
      </div>
    </div>
  );
}
