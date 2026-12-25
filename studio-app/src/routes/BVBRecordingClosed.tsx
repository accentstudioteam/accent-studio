import { Logo } from "@/components/Logo";

/** /bvb/study and /bvb/volunteer after recording stopped (December 2026). Old links land on this notice; nothing is recorded or saved here. */
export function BVBRecordingClosed() {
  return (
    <div className="bvb-study">
      <header className="bvb-header">
        <Logo height={18} tone="dark" />
        <span className="bvb-badge">British Voices Bank</span>
      </header>
      <main className="bvb-main">
        <div className="bvb-card">
          <h1>Thank you to everyone who recorded</h1>
          <p>Recording for this study has concluded. Our first published study, which used public recordings, is at <a href="/study">accentstudio.io/study</a>.</p>
          <p>Recording for the British Voices Bank will open when the first funded round starts. You can <a href="/british-voices-bank#register">register interest on the Bank page</a>.</p>
        </div>
      </main>
      <footer className="bvb-footer">
        <p>Accent AI Studio Ltd (17536012) &middot; <a href="/privacy">Privacy</a></p>
      </footer>
    </div>
  );
}
