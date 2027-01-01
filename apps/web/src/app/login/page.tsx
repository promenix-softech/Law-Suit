import Link from "next/link";
import { LangToggle } from "@/components/lang-toggle";
import { findFirm, requestFirm } from "@/lib/firm-server";
import { getT } from "@/lib/lang";
import { createClient } from "@/lib/supabase/server";
import { FirmCodeForm, LoginForm } from "./login-form";

export const metadata = { title: "Sign in — Civil Suits" };

/** Firm first (its subdomain or the code typed here), then that firm's people sign in. */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const choosing = (await searchParams).firm === "choose";
  const supabase = await createClient();
  const { lang, t } = await getT();
  const code = choosing ? null : ((await requestFirm())?.code ?? null);
  const firm = code && supabase ? await findFirm(supabase, code) : null;

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="glass-card fade-up w-full max-w-sm p-8">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="label hover:underline">
            ← Civil Suits
          </Link>
          <LangToggle lang={lang} />
        </div>
        {firm ? (
          <>
            <div className="mt-4 flex items-center gap-3">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-500 text-lg font-semibold text-white shadow-lg shadow-violet-500/30">
                {firm.name
                  .replace(/\(.*?\)/g, "")
                  .split(/\s+/)
                  .filter(Boolean)
                  .map((w) => w[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold">{firm.name}</p>
                <p className="muted text-xs">
                  {code}
                </p>
              </div>
            </div>
            <h1 className="mt-6 text-3xl font-semibold tracking-tight">{t("Welcome back")}</h1>
            <p className="muted mt-1 text-sm">{t("Sign in to your firm's workspace")}</p>
            <LoginForm />
          </>
        ) : (
          <>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight">{t("Sign in")}</h1>
            <p className="muted mt-1 text-sm">{t("Start with your firm code. Your office admin can tell you what it is.")}</p>
            {code && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{t("No firm has the code “{code}”.").replace("{code}", () => code)}</p>}
            <FirmCodeForm />
          </>
        )}
      </div>
    </main>
  );
}
