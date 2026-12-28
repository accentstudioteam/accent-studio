import { useAuth } from "@/auth/AuthProvider";
import { SignIn } from "@/routes/SignIn";
import { Blocked } from "@/routes/Blocked";
import { Onboarding } from "@/routes/Onboarding";
import { Studio } from "@/routes/Studio";
import { Apply } from "@/routes/Apply";
import { BVBAdmin } from "@/routes/BVBAdmin";
import { BVBRecordingClosed } from "@/routes/BVBRecordingClosed";
import { Join } from "@/routes/Join";
import { Player } from "@/routes/Player";
import { demoRole, isDemo } from "@/lib/demo";
import { LinguistDemo } from "@/routes/LinguistDemo";
import { VoiceStudy } from "@/routes/VoiceStudy";

export function App() {
  const { session, profile, loading } = useAuth();

  // Study recording has stopped, for Prolific (/bvb/study) and volunteers (/bvb/volunteer).
  // Both routes stay so old links land on a notice. The recording tool itself is kept, unused, in routes/BVBStudy.tsx.
  if (typeof window !== "undefined" && /\/bvb\/(study|volunteer)\/?$/.test(window.location.pathname)) {
    return <BVBRecordingClosed />;
  }

  // The paid Pidgin voice study at /voice-study: no account, a personal link in the URL hash does the checking.
  if (typeof window !== "undefined" && /\/voice-study\/?$/.test(window.location.pathname)) {
    return <VoiceStudy />;
  }

  // Public player application (the waitlist) at /apply. Vercel rewrites that
  // path to this shell; no sign-in involved.
  if (typeof window !== "undefined" && /\/apply\/?$/.test(window.location.pathname)) {
    return <Apply />;
  }

  // Demo of the player app on an in-memory backend: ?demo=player, or the chat artifact. Nothing is saved.
  if (isDemo()) return demoRole() === "linguist" ? <LinguistDemo /> : <Player />;

  // Invited applicants join here: sign in by email, sign the agreement. Public until signed in.
  const joining = typeof window !== "undefined" && /\/studio\/join\/?$/.test(window.location.pathname);
  if (joining && !loading) return <Join />;

  if (loading) {
    return (
      <div className="full-center">
        <div className="spin" />
      </div>
    );
  }

  if (!session) return <SignIn />;

  // BVB admin dashboard at /bvb/admin. Auth-gated, admin only.
  const bvbAdmin = typeof window !== "undefined" && /\/bvb\/admin\/?$/.test(window.location.pathname);
  if (bvbAdmin && profile?.is_admin) {
    return <BVBAdmin onBack={() => { window.location.href = "/studio"; }} />;
  }
  if (bvbAdmin) return <Blocked />;

  // Founders and linguists: the studio. Everyone else who is allowlisted is a
  // signed contributor and gets the player app. Row-level security is the real
  // boundary; this is routing.
  if (profile?.is_admin) {
    if (!profile.locale) return <Onboarding />;
    return <Studio />;
  }
  // Contracted linguists get the studio too; row-level security limits what they can read.
  if (profile?.is_linguist) return <Studio />;
  if (profile?.is_allowlisted) return <Player />;
  return <Blocked />;
}
