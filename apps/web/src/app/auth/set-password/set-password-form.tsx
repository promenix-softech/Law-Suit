"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { useT } from "@/components/lang-provider";
import { createClient } from "@/lib/supabase/client";

const MIN = 10;
type Phase = "checking" | "confirm" | "ready" | "invalid" | "saving" | "done";

/**
 * Landing page of invitation and password-reset emails. The link signs the person in (token in the
 * URL hash, a PKCE code, or a token hash, depending on the email template); the tokens are removed
 * from the address bar at once, then the person chooses their own password.
 *
 * A token hash (`?token_hash=…&type=…`, the recommended email template) is used only when the
 * person presses "Continue": mail scanners such as Outlook's Safe Links open every link in an
 * email before the person does, and a one-time link they open is spent.
 */
export function SetPasswordForm() {
  const { t } = useT();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("checking");
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [email, setEmail] = useState<string | null>(null);

  const tokenLink = useRef<{ token_hash: string; type: EmailOtpType } | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    const clean = () => window.history.replaceState(null, "", url.pathname);
    (async () => {
      const linkError = hash.get("error_description") ?? url.searchParams.get("error_description");
      if (linkError) {
        clean();
        setError("This link has expired or was already used. Ask your office admin to send a new invitation.");
        return setPhase("invalid");
      }
      let ok = false;
      if (hash.get("access_token") && hash.get("refresh_token")) {
        ok = !(await supabase.auth.setSession({ access_token: hash.get("access_token")!, refresh_token: hash.get("refresh_token")! })).error;
      } else if (url.searchParams.get("code")) {
        ok = !(await supabase.auth.exchangeCodeForSession(url.searchParams.get("code")!)).error;
      } else if (url.searchParams.get("token_hash") && url.searchParams.get("type")) {
        // Wait for the person: see the note above.
        tokenLink.current = { token_hash: url.searchParams.get("token_hash")!, type: url.searchParams.get("type") as EmailOtpType };
        clean();
        return setPhase("confirm");
      }
      // No link, no password change: an existing session alone (e.g. an unlocked shared PC) is not enough.
      clean();
      if (ok) setEmail((await supabase.auth.getUser()).data.user?.email ?? null);
      if (!ok) setError("This link has expired or was already used. Ask your office admin to send a new invitation.");
      setPhase(ok ? "ready" : "invalid");
    })();
  }, []);

  async function openLink() {
    if (!tokenLink.current) return;
    setPhase("checking");
    const supabase = createClient();
    const ok = !(await supabase.auth.verifyOtp(tokenLink.current)).error;
    tokenLink.current = null;
    if (ok) setEmail((await supabase.auth.getUser()).data.user?.email ?? null);
    if (!ok) setError("This link has expired or was already used. Ask your office admin to send a new invitation.");
    setPhase(ok ? "ready" : "invalid");
  }

  async function save() {
    if (password.length < MIN) return setError(t("Use at least {n} characters.").replace("{n}", String(MIN)));
    if (password !== confirm) return setError("The two passwords do not match.");
    setError(null);
    setPhase("saving");
    const supabase = createClient();
    const { error: e } = await supabase.auth.updateUser({ password });
    if (e) {
      setError(e.message.includes("weak") || e.message.includes("short") ? "Choose a stronger password." : "Could not save the password. Try again.");
      return setPhase("ready");
    }
    // A reset should end every other session of this account.
    await supabase.auth.signOut({ scope: "others" });
    setPhase("done");
    router.replace("/dashboard");
  }

  if (phase === "checking") return <p className="muted mt-6 text-sm">{t("Checking your link…")}</p>;
  if (phase === "confirm")
    return (
      <div className="mt-6 space-y-3">
        <p className="muted text-sm">{t("Press the button to continue. (The link works once, and only when you press it.)")}</p>
        <button type="button" className="btn btn-primary w-full py-3" onClick={() => void openLink()}>
          {t("Continue to set my password")}
        </button>
      </div>
    );
  if (phase === "invalid")
    return (
      <div className="mt-6 space-y-3">
        <p className="text-sm text-red-600 dark:text-red-400">{error && t(error)}</p>
        <a href="/login" className="btn w-full">
          {t("Go to sign in")}
        </a>
      </div>
    );

  const [before, after] = t("Setting the password for {email}.").split("{email}");
  return (
    <form
      className="mt-8 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {/* A link can carry someone else's session: show whose password this is. */}
      <p className="rounded-xl bg-violet-500/10 px-3 py-2 text-sm">
        {before}
        <span className="font-semibold">{email ?? t("this account")}</span>
        {after}{" "}
        <button
          type="button"
          className="underline"
          onClick={async () => {
            await createClient().auth.signOut();
            window.location.replace("/login");
          }}
        >
          {t("Not you? Sign out")}
        </button>
      </p>
      <label className="block">
        <span className="label">{t("New password")}</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={MIN} autoComplete="new-password" className="input-glass mt-2" />
      </label>
      <label className="block">
        <span className="label">{t("Type it again")}</span>
        <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={MIN} autoComplete="new-password" className="input-glass mt-2" />
      </label>
      <p className="muted text-xs">{t("At least {n} characters. Only you will know it.").replace("{n}", String(MIN))}</p>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error && t(error)}</p>}
      <button disabled={phase === "saving" || phase === "done"} className="btn btn-primary w-full py-3">
        {t(phase === "saving" ? "Saving…" : phase === "done" ? "Opening your dashboard…" : "Save password and continue")}
      </button>
    </form>
  );
}
