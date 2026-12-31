import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { Logo } from "../components/Logo";
import { Notice, Page } from "@/components/ankara-ui";

/** The front door, in the "Ankara Blocks" direction. The magic-link call and its
 * redirect are exactly as they were; only the markup changed. */
export function SignIn() {
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const [msgKind, setMsgKind] = useState<"" | "ok" | "err">("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");

  // The 6-digit code from the same email. Some mail clients and security tools open a link before the
  // person can, which uses it up; a code typed by hand cannot be used up that way.
  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    const token = code.replace(/\D/g, "");
    if (token.length < 6) { setMsgKind("err"); setMsg("The code has 6 digits."); return; }
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    setBusy(false);
    if (error) { setMsgKind("err"); setMsg(error.message.includes("expired") || error.message.includes("invalid") ? "That code did not work. Ask for a new one and type the newest code." : error.message); }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setMsgKind("err");
      setMsg("That email doesn't look right.");
      return;
    }
    setBusy(true);
    setMsgKind("");
    setMsg("Sending your magic link…");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/studio` },
    });
    setBusy(false);
    if (error) {
      setMsgKind("err");
      setMsg(error.message);
    } else {
      setMsgKind("ok");
      setSent(true);
      setMsg("Check your inbox. Tap the link, or type the code from the email below.");
    }
  }

  return (
    <Page dock={false}>
      <div className="topbar">
        <Logo height={24} tone="mono" />
      </div>
      <div className="lab muted" style={{ marginTop: 18 }}>Private preview</div>
      <h2 className="pg">Sign in to the studio.</h2>
      <p className="note-p">Access is invite-only while we build. Enter your email and we'll send a one-tap sign-in link.</p>

      <form onSubmit={send}>
        <div className="field" style={{ marginTop: 18 }}>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <button className="btn btn-mint btn-block" type="submit" style={{ marginTop: 14 }} disabled={busy}>{busy ? "Sending…" : "Send magic link"}</button>
      </form>
      {msg && <div style={{ marginTop: 16 }}><Notice tone={msgKind === "err" ? "coral" : "gold"}>{msg}</Notice></div>}
      {sent && (
        <form onSubmit={confirm}>
          <div className="field" style={{ marginTop: 18 }}>
            <label htmlFor="code">The code from the email</label>
            <input id="code" type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="6 digits" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <button className="btn btn-ink btn-block" type="submit" style={{ marginTop: 14 }} disabled={busy || code.replace(/\D/g, "").length < 6}>{busy ? "Checking…" : "Sign in with the code"}</button>
          <p className="note-p" style={{ marginTop: 12 }}>If the link in the email says it has expired, use the code instead. Links are sometimes opened by a mail program before you can tap them.</p>
        </form>
      )}
    </Page>
  );
}
