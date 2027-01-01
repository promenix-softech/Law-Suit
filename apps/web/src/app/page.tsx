import Link from "next/link";
import { LangToggle } from "@/components/lang-toggle";
import { getT } from "@/lib/lang";
import { CourtFeeCalculator } from "./court-fee-calculator";

const FEATURES = [
  { title: "Scan to draft", body: "Upload loan files; notices and plaints are drafted from verified case data." },
  { title: "Maker–checker", body: "Approvals enforced in the database — nobody approves their own draft." },
  { title: "Court-ready", body: "A4, Times New Roman 14, e-filing margins; court fee and 12A computed in code." },
];

export default async function Home() {
  const { lang, t } = await getT();
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-14 pt-6 sm:pb-20 sm:pt-8">
      <div className="mb-6 flex justify-end">
        <LangToggle lang={lang} />
      </div>
      <section className="fade-up text-center">
        <span className="pill pill-violet">Promenix Softech · {t("Demo")}</span>
        <h1 className="mt-5 text-4xl font-semibold tracking-tight sm:text-6xl">
          {t("Bank recovery suits,")} <span className="gradient-text">{t("drafted in minutes")}</span>
        </h1>
        <p className="muted mx-auto mt-5 max-w-2xl text-lg">
          {t("From loan file to e-filing bundle for Indian courts (Maharashtra rules built in, more states being added) — with every amount computed, every approval enforced, and every step on the record.")}
        </p>
        <div className="mt-8 flex justify-center gap-3">
          <Link href="/login" className="btn btn-primary px-6 py-3 text-base">
            {t("Sign in")}
          </Link>
          <a href="#calculator" className="btn px-6 py-3 text-base">
            {t("Try the court-fee check")}
          </a>
        </div>
      </section>

      <section className="mt-16 grid gap-4 sm:grid-cols-3">
        {FEATURES.map((f, i) => (
          <div key={f.title} className="glass-card fade-up p-6" style={{ animationDelay: `${120 + i * 90}ms` }}>
            <h3 className="font-semibold">{t(f.title)}</h3>
            <p className="muted mt-2 text-sm leading-relaxed">{t(f.body)}</p>
          </div>
        ))}
      </section>

      <section id="calculator" className="glass-card fade-up mt-10 p-6 sm:p-8" style={{ animationDelay: "420ms" }}>
        <p className="label">{t("Court fee & suit type")}</p>
        <h2 className="mt-1 text-2xl font-semibold">{t("Check a claim")}</h2>
        <p className="muted mt-1 text-sm">{t("Maharashtra Court-fees Act, Sch. I Art. 1 · Commercial Courts Act threshold ₹3 lakh")}</p>
        <CourtFeeCalculator />
      </section>

      <p className="muted mt-10 text-center text-xs">{t("Synthetic data only · No real client information is used in this demo.")}</p>
    </main>
  );
}
