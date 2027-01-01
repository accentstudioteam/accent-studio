import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !anon) {
  // Fail loudly in dev; the app is useless without a backend.
  // eslint-disable-next-line no-console
  console.error(
    "Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy .env.example to .env and fill them in."
  );
}

export const SUPABASE_URL: string = url ?? "";
export const SUPABASE_KEY: string = anon ?? "";

export const supabase = createClient(url ?? "", anon ?? "", {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// A sign-in token lasts an hour and the client renews it by its own clock. On a laptop whose clock is wrong the
// renewal comes too late and the server answers "JWT expired" in the middle of someone's work. So every database
// call that comes back with that answer renews the session from the server and runs once more, and the person
// never sees it.
const expired = (e: { code?: string; message?: string } | null) => !!e && (e.code === "PGRST301" || /jwt expired/i.test(e.message ?? ""));
const rawRpc = supabase.rpc.bind(supabase);
type RpcArgs = Parameters<typeof rawRpc>;
(supabase as unknown as { rpc: (...a: RpcArgs) => unknown }).rpc = (...a: RpcArgs) => {
  const builder = rawRpc(...a) as unknown as { then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise<unknown> };
  const firstThen = builder.then.bind(builder);
  builder.then = (ok, bad) =>
    firstThen(async (res: unknown) => {
      const r = res as { error?: { code?: string; message?: string } | null };
      if (!expired(r?.error ?? null)) return res;
      const { data } = await supabase.auth.refreshSession();
      if (!data.session) return res;
      return await (rawRpc(...a) as unknown as Promise<unknown>);
    }).then(ok, bad);
  return builder;
};

// The renewal itself is also timed by the server's clock, not the device's. On load, and whenever the page comes
// back into view, the app asks the server for the time, works out how far the device clock is off, and books the
// next renewal for ninety seconds before the token really ends. A laptop that is hours wrong behaves like one that
// is right.
let clockSkewMs = 0;
let renewTimer: number | null = null;
async function readServerClock(): Promise<void> {
  try {
    const { data } = await rawRpc("server_now");
    if (typeof data === "string") clockSkewMs = new Date(data).getTime() - Date.now();
  } catch { /* the device clock stands until the next try */ }
}
async function bookRenewal(): Promise<void> {
  if (renewTimer) { clearTimeout(renewTimer); renewTimer = null; }
  const { data } = await supabase.auth.getSession();
  const exp = data.session?.expires_at;
  if (!exp) return;
  const serverNow = Date.now() + clockSkewMs;
  const wait = Math.max(5_000, exp * 1000 - serverNow - 90_000);
  renewTimer = window.setTimeout(async () => {
    renewTimer = null;
    await supabase.auth.refreshSession();
  }, Math.min(wait, 2_147_000_000));
}
if (typeof window !== "undefined") {
  void readServerClock().then(bookRenewal);
  supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") void bookRenewal(); if (event === "SIGNED_OUT" && renewTimer) { clearTimeout(renewTimer); renewTimer = null; } });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void readServerClock().then(bookRenewal); });
}
