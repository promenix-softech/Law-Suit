"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SUIT_ROUTE_DECISIONS, type SuitRouteDecision } from "@civil-suits/domain";
import { messageTranslator, type Lang } from "@/lib/i18n";
import type { ActionResult } from "./actions";
import { decideSuitRoute } from "./route-actions";

/** Legal terms marked † in marathi-legal-glossary stay in English until the advocate confirms them. */
const TEXT = {
  en: {
    intro:
      "A bank claim of ₹3 lakh or more is ordinarily a commercial dispute. Order XXXVII does not by itself avoid Section 12A mediation (Patil Automation, SC 2022). Until the advocate decides, the case is treated as commercial and the plaint waits.",
    label: {
      commercial: "Commercial suit, Section 12A mediation first",
      commercial_summary: "Commercial summary suit (Order XXXVII), Section 12A mediation first",
      summary_civil: "Summary suit in the civil court, without mediation",
    },
    risk: "Only if, in the advocate's opinion, this is not a commercial dispute. The law is unsettled for personal, home and vehicle loans; the plaint may be returned or rejected.",
    reason: "Advocate's reason",
    needed: "(required for this route)",
    save: "Record the route",
    saving: "Saving…",
    decided: "Decided",
    by: "by",
    wait: "The approver of this case or the admin decides this.",
    locked: "The plaint is already in approval or later. Ask the advocate to check the route; return the plaint to drafting to change it.",
  },
  mr: {
    intro:
      "₹3 लाख किंवा अधिकचा बँकेचा दावा साधारणपणे commercial dispute असतो. फक्त Order XXXVII वापरल्याने कलम 12A ची मध्यस्थी टळत नाही (Patil Automation, सर्वोच्च न्यायालय 2022). वकील निर्णय घेईपर्यंत प्रकरण commercial धरलं जातं आणि plaint तयार होत नाही.",
    label: {
      commercial: "Commercial suit, आधी कलम 12A मध्यस्थी",
      commercial_summary: "Commercial summary suit (Order XXXVII), आधी कलम 12A मध्यस्थी",
      summary_civil: "दिवाणी न्यायालयात summary suit, मध्यस्थीशिवाय",
    },
    risk: "वकिलाच्या मते हा commercial dispute नसेल तरच. वैयक्तिक, घर आणि वाहन कर्जाबाबत कायदा अजून स्पष्ट नाही; दावा परत केला किंवा फेटाळला जाऊ शकतो.",
    reason: "वकिलाचं कारण",
    needed: "(या पर्यायासाठी आवश्यक)",
    save: "निर्णय नोंदवा",
    saving: "नोंदवत आहे…",
    decided: "निर्णय",
    by: "यांनी घेतला:",
    wait: "हा निर्णय या प्रकरणाचे approver किंवा admin घेतात.",
    locked: "Plaint आधीच मंजुरीत किंवा पुढे गेला आहे. वकिलाकडून तपासून घ्या; बदलायचं असल्यास plaint drafting मध्ये परत घ्या.",
  },
} as const;

export interface RouteView {
  caseId: string;
  current: SuitRouteDecision | null;
  reason: string | null;
  decidedBy: string | null;
  decidedOn: string | null;
  canDecide: boolean;
  locked: boolean;
}

/** The advocate's choice of route for a bank claim of ₹3 lakh or more: nothing is preselected. */
export function SuitRoutePanel({ v, lang }: { v: RouteView; lang: Lang }) {
  const t = TEXT[lang === "mr" ? "mr" : "en"];
  const say = messageTranslator(lang);
  const router = useRouter();
  const [route, setRoute] = useState<SuitRouteDecision | null>(v.current);
  const [reason, setReason] = useState(v.reason ?? "");
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const ready = route != null && (route !== "summary_civil" || reason.trim().length >= 10);

  return (
    <div className="space-y-4 text-sm">
      <p className="muted">{t.intro}</p>
      {v.current && (
        <p>
          <b>{t.decided}:</b> {t.label[v.current]}
          {v.decidedBy && ` · ${t.by} ${v.decidedBy}`}
          {v.decidedOn && ` · ${v.decidedOn}`}
          {v.reason && ` · “${v.reason}”`}
        </p>
      )}
      {v.locked ? (
        !v.current && <p className="text-amber-700 dark:text-amber-300">{t.locked}</p>
      ) : !v.canDecide ? (
        !v.current && <p className="text-amber-700 dark:text-amber-300">{t.wait}</p>
      ) : (
        <>
          <fieldset className="space-y-2">
            {SUIT_ROUTE_DECISIONS.map((r) => (
              <label key={r} className="flex cursor-pointer items-start gap-3 rounded-xl bg-white/20 p-3 dark:bg-white/5">
                <input type="radio" name="suit-route" checked={route === r} onChange={() => setRoute(r)} className="mt-1 accent-violet-500" />
                <span>
                  <span className="font-medium">{t.label[r]}</span>
                  {r === "summary_civil" && <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300">{t.risk}</span>}
                </span>
              </label>
            ))}
          </fieldset>
          <label className="block">
            <span className="label">
              {t.reason} {route === "summary_civil" && t.needed}
            </span>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} rows={2} className="input-glass mt-1" />
          </label>
          <button
            className="btn btn-primary"
            disabled={!ready || pending}
            onClick={() =>
              start(async () => {
                const r = await decideSuitRoute({ caseId: v.caseId, route: route!, reason });
                setResult(r);
                if (r.ok) router.refresh();
              })
            }
          >
            {pending ? t.saving : t.save}
          </button>
        </>
      )}
      {result && (result.ok ? <p className="text-emerald-700 dark:text-emerald-300">✓ {result.message && say(result.message)}</p> : <p className="text-red-600 dark:text-red-400">{say(result.error)}</p>)}
    </div>
  );
}
