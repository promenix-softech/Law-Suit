"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useT } from "@/components/lang-provider";
import { BULK_KINDS, type FieldKind } from "@/lib/extract/fields";
import { messageTranslator, translator, type Lang } from "@/lib/i18n";
import { applyVerifiedFields, verifyField } from "./extract-actions";

export type ReviewRow = {
  key: string;
  label: string;
  kind: FieldKind;
  raw: string;
  /** Value prefilled in the input (normalised and editable), or the raw text if it failed validation. */
  initial: string;
  display: string | null;
  reason: string | null;
  confidence: number | null;
  verified: boolean;
  /** How it was confirmed (null: unverified, or verified before methods were recorded). */
  verifiedMethod: "single" | "bulk" | null;
  documentId: string | null;
};

const LOW = 0.85;

function ConfidencePill({ c, invalid }: { c: number | null; invalid: boolean }) {
  const { t } = useT();
  if (invalid) return <span className="pill pill-red">{t("Invalid")}</span>;
  if (c == null) return <span className="pill pill-neutral">—</span>;
  return <span className={`pill ${c >= LOW ? "pill-green" : "pill-amber"}`}>{Math.round(c * 100)}%</span>;
}

function Row({ r, caseId, canEdit, value, setValue }: { r: ReviewRow; caseId: string; canEdit: boolean; value: string; setValue: (v: string) => void }) {
  const { t, tm } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const invalid = !!r.reason;
  const needsLook = invalid || (r.confidence != null && r.confidence < LOW);

  return (
    <tr className={`row-hover align-top ${needsLook && !r.verified ? "bg-amber-500/5" : ""}`}>
      <td className="px-3 py-3 font-medium">{r.label}</td>
      <td className="muted px-3 py-3">
        <span className="line-clamp-2" title={r.raw}>
          {r.raw}
        </span>
        {r.documentId && (
          <Link href={`/dashboard/cases/${caseId}/documents/${r.documentId}`} className="text-xs underline">
            {t("source")}
          </Link>
        )}
      </td>
      <td className="px-3 py-3">
        <ConfidencePill c={r.confidence} invalid={invalid} />
        {r.reason && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{r.reason}</p>}
      </td>
      <td className="px-3 py-3">
        {canEdit ? (
          <input value={value} onChange={(e) => setValue(e.target.value)} className="input-glass py-1.5 text-sm" aria-label={r.label} />
        ) : (
          <span>{r.display ?? "—"}</span>
        )}
        {err && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{tm(err)}</p>}
      </td>
      <td className="px-3 py-3 text-right">
        {r.verified && value === r.initial ? (
          <span className="pill pill-green" title={r.verifiedMethod === "bulk" ? t("Confirmed with the bulk “compared with the scan” button") : undefined}>
            {r.verifiedMethod === "bulk" ? t("Verified (bulk)") : t("Verified")}
          </span>
        ) : canEdit ? (
          <button
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await verifyField({ caseId, fieldKey: r.key, value });
                setErr(res.ok ? null : res.error);
                if (res.ok) router.refresh();
              })
            }
            className="btn px-3 py-1 text-xs"
          >
            {pending ? "…" : t("Verify")}
          </button>
        ) : (
          <span className="pill pill-neutral">{t("Unverified")}</span>
        )}
      </td>
    </tr>
  );
}

/** Only values the extractor was sure of (and code accepted) can be confirmed together. */
const SURE = 0.95;

export function ExtractionReview({ rows, caseId, canEdit, lang }: { rows: ReviewRow[]; caseId: string; canEdit: boolean; lang: Lang }) {
  const t = translator(lang);
  const tm = messageTranslator(lang);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checked, setChecked] = useState(false);
  // Inputs live here so the bulk button can never overwrite a value the drafter has edited.
  const [values, setValues] = useState<Record<string, string>>({});
  const valueOf = (r: ReviewRow) => values[r.key] ?? r.initial;
  const verified = rows.filter((r) => r.verified).length;
  const sure = rows.filter(
    (r) => !r.verified && !r.reason && BULK_KINDS.includes(r.kind) && r.confidence != null && r.confidence >= SURE && valueOf(r) === r.initial,
  );

  // The drafter still confirms: the bulk button needs an explicit "I compared these" tick,
  // and low-confidence or invalid values always stay for one-by-one checking.
  const verifySure = () =>
    start(async () => {
      const failed: string[] = [];
      for (const r of sure) {
        const res = await verifyField({ caseId, fieldKey: r.key, value: r.initial, method: "bulk" });
        if (!res.ok) failed.push(tm(res.error));
      }
      setChecked(false);
      setMsg(failed.length ? { ok: false, text: failed.join(" · ") } : { ok: true, text: t("{n} values verified. Check the rest one by one.").replace("{n}", String(sure.length)) });
      router.refresh();
    });

  return (
    <div>
      {canEdit && sure.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-3 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="accent-emerald-600" />
            {t("I have compared these names / addresses / IFSC with the scan — amounts, rates and dates are checked one by one")} ({sure.length}, ≥ {Math.round(SURE * 100)}%)
          </label>
          <button disabled={!checked || pending} onClick={verifySure} className="btn btn-primary px-4 py-1.5 text-sm">
            {pending ? t("Verifying…") : `✓ ${t("Verify these")} ${sure.length}`}
          </button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr className="label">
              <th className="px-3 py-2 font-semibold">{lang === "mr" ? "माहिती" : "Field"}</th>
              <th className="px-3 py-2 font-semibold">{t("As read from document")}</th>
              <th className="px-3 py-2 font-semibold">{t("Confidence")}</th>
              <th className="px-3 py-2 font-semibold">{t("Value to use")}</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Row key={r.key} r={r} caseId={caseId} canEdit={canEdit} value={valueOf(r)} setValue={(v) => setValues((m) => ({ ...m, [r.key]: v }))} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="muted text-sm">
          {t("{n} of {total} verified").replace("{n}", String(verified)).replace("{total}", String(rows.length))} · {t("amounts in ₹, dates as DD-MM-YYYY, rate in % p.a.")}
        </p>
        {canEdit && (
          <div className="flex items-center gap-3">
            {msg && <span className={`text-sm ${msg.ok ? "text-emerald-600 dark:text-emerald-300" : "text-red-600 dark:text-red-400"}`}>{tm(msg.text)}</span>}
            <button
              disabled={pending || !verified}
              onClick={() =>
                start(async () => {
                  const r = await applyVerifiedFields(caseId);
                  setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
                  router.refresh();
                })
              }
              className="btn btn-primary"
            >
              {pending ? t("Applying…") : t("Apply verified values to case")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
