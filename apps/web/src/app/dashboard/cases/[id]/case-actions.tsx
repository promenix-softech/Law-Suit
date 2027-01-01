"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/lang-provider";
import { translator, type Lang } from "@/lib/i18n";
import { createClient } from "@/lib/supabase/client";
import { uploadName } from "@/lib/upload-name";
import {
  decideDraft,
  generateDraft,
  recordMediationOutcome,
  recordNotice,
  recordUpload,
  startMediation,
  submitForApproval,
  type ActionResult,
  type DocKind,
} from "./actions";

const MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED = ["application/pdf", "image/jpeg", "image/png"];
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function checkFile(file: File | undefined): string | null {
  if (!file) return "Choose a file first.";
  if (!ALLOWED.includes(file.type)) return "Only PDF, JPG or PNG files.";
  if (file.size > MAX_BYTES) return "File is larger than 25 MB.";
  return null;
}

/**
 * Uploads straight to storage as the signed-in user; storage RLS decides if it is allowed.
 * The person's file name is not kept (it can carry the borrower's name): see `uploadName`.
 */
async function uploadToCase(orgId: string, caseId: string, folder: "scans" | "mediation", file: File) {
  const name = uploadName(file.type);
  if (!name) return null;
  const path = `${orgId}/${caseId}/${folder}/${name}`;
  const { error } = await createClient().storage.from("case-files").upload(path, file, { contentType: file.type });
  return error ? null : path;
}

function Status({ result }: { result: ActionResult | null }) {
  const { tm } = useT();
  if (!result) return null;
  return result.ok ? (
    <p className="fade-up text-sm text-emerald-700 dark:text-emerald-300">✓ {tm(result.message)}</p>
  ) : (
    <p className="fade-up text-sm text-red-600 dark:text-red-400">{tm(result.error)}</p>
  );
}

export function UploadScan({ orgId, caseId, lang }: { orgId: string; caseId: string; lang: Lang }) {
  const t = translator(lang);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [autoRead, setAutoRead] = useState(true);
  const [language, setLanguage] = useState<"en-IN" | "mr-IN">("en-IN");

  async function onUpload() {
    const file = input.current?.files?.[0];
    const bad = checkFile(file);
    if (bad || !file) return setResult({ ok: false, error: bad ?? "Choose a file first." });
    setBusy(true);
    setResult(null);
    try {
      const path = await uploadToCase(orgId, caseId, "scans", file);
      if (!path) return setResult({ ok: false, error: "Upload not allowed for this case." });
      setResult(await recordUpload({ caseId, path, sha256: await sha256Hex(file), autoRead, language }));
      if (input.current) input.current.value = "";
      setName(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn cursor-pointer">
          <input
            ref={input}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            className="sr-only"
            onChange={(e) => setName(e.target.files?.[0]?.name ?? null)}
          />
          {name ? `📄 ${name.slice(0, 28)}` : t("Choose scan…")}
        </label>
        <button onClick={onUpload} disabled={busy || !name} className="btn btn-primary">
          {busy ? (autoRead ? t("Uploading and starting AI…") : t("Uploading…")) : autoRead ? `✦ ${t("Upload & read with AI")}` : t("Upload")}
        </button>
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={autoRead} onChange={(e) => setAutoRead(e.target.checked)} className="accent-violet-500" />
          {t("AI reads it automatically")}
        </label>
        {autoRead && (
          <select value={language} onChange={(e) => setLanguage(e.target.value as typeof language)} className="input-glass w-auto px-2 py-1 text-xs" aria-label={t("Scan language")}>
            <option value="en-IN">{t("English scan")}</option>
            <option value="mr-IN">{t("Marathi scan")}</option>
          </select>
        )}
      </div>
      <Status result={result} />
    </div>
  );
}

export function GenerateDraft({
  caseId,
  kind,
  label,
}: {
  caseId: string;
  kind: DocKind;
  label: string;
}) {
  const { t } = useT();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <div className="space-y-1">
      <button onClick={() => start(async () => setResult(await generateDraft(caseId, kind)))} disabled={pending} className="btn btn-primary">
        {pending ? `${t("Generating")}…` : `✦ ${label}`}
      </button>
      <Status result={result} />
    </div>
  );
}

/** Runs a list of server actions one after another, with progress, then refreshes the page. */
function useBatch() {
  const { tm } = useT();
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const run = async (steps: { label: string; go: () => Promise<ActionResult> }[], done: string) => {
    setResult(null);
    const failed: string[] = [];
    for (const [i, s] of steps.entries()) {
      setProgress(`${i + 1}/${steps.length} · ${s.label}`);
      const r = await s.go();
      if (!r.ok) failed.push(`${s.label}: ${tm(r.error)}`);
    }
    setProgress(null);
    setResult(failed.length ? { ok: false, error: failed.join(" · ") } : { ok: true, message: done });
    router.refresh();
  };
  return { progress, result, run };
}

/**
 * One click for the whole suit set, each paper exactly as its own button would make it. Papers
 * not made yet come first (the main button); regenerating everything is the quieter second
 * button and asks before replacing approved papers.
 */
export function GenerateAll({
  caseId,
  kinds,
  lang,
}: {
  caseId: string;
  kinds: { kind: DocKind; label: string; exists: boolean; approved: boolean }[];
  lang: Lang;
}) {
  const t = translator(lang);
  const { progress, result, run } = useBatch();
  const missing = kinds.filter((k) => !k.exists);
  const approved = kinds.filter((k) => k.approved).length;
  const gen = (list: typeof kinds, done: string) =>
    run(list.map((k) => ({ label: k.label, go: () => generateDraft(caseId, k.kind) })), done);
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        {missing.length > 0 && (
          <button disabled={!!progress} className="btn btn-primary px-5 py-3 text-base" onClick={() => gen(missing, t("{n} papers generated.").replace("{n}", String(missing.length)))}>
            {progress
              ? `${t("Generating")} ${progress}…`
              : `✦ ${missing.length === kinds.length ? t("Generate all papers") : t("Generate missing papers")} (${missing.length})`}
          </button>
        )}
        {missing.length < kinds.length && (
          <button
            disabled={!!progress}
            className="btn px-4 py-3 text-sm"
            onClick={() => {
              if (approved && !window.confirm(`${approved} ${t("approved papers will need approval again. Regenerate all?")}`)) return;
              gen(kinds, t("All {n} papers regenerated.").replace("{n}", String(kinds.length)));
            }}
          >
            {progress && !missing.length ? `${t("Generating")} ${progress}…` : `↻ ${t("Regenerate all")} (${kinds.length})`}
          </button>
        )}
      </div>
      <Status result={result} />
    </div>
  );
}

/** Sends every draft that is ready to the approver in one go. */
export function SubmitAll({ drafts, lang }: { drafts: { id: string; label: string }[]; lang: Lang }) {
  const t = translator(lang);
  const { progress, result, run } = useBatch();
  if (!drafts.length) return null;
  return (
    <div className="space-y-1">
      <button
        disabled={!!progress}
        className="btn px-5 py-3 text-base"
        onClick={() => run(drafts.map((d) => ({ label: d.label, go: () => submitForApproval(d.id) })), t("{n} drafts sent for approval.").replace("{n}", String(drafts.length)))}
      >
        {progress ? `${t("Sending")} ${progress}…` : `${t("Submit all for approval")} (${drafts.length}) →`}
      </button>
      <Status result={result} />
    </div>
  );
}

export function SubmitDraft({ draftId, primary = false, lang = "en" }: { draftId: string; primary?: boolean; lang?: Lang }) {
  const t = translator(lang);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        onClick={() => start(async () => setResult(await submitForApproval(draftId)))}
        disabled={pending}
        className={`btn px-3 py-1.5 text-xs ${primary ? "btn-primary" : ""}`}
      >
        {pending ? `${t("Sending")}…` : `${t("Submit for approval")} →`}
      </button>
      <Status result={result} />
    </span>
  );
}

export function DecideDraft({ draftId }: { draftId: string }) {
  const { t } = useT();
  const [pending, start] = useTransition();
  const [comments, setComments] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const decide = (decision: "approved" | "returned") =>
    start(async () => setResult(await decideDraft({ draftId, decision, comments: comments || undefined })));
  return (
    <div className="mt-3 space-y-2">
      <textarea
        value={comments}
        onChange={(e) => setComments(e.target.value)}
        placeholder={t("Comments (required when returning)")}
        rows={2}
        className="input-glass"
      />
      <div className="flex gap-2">
        <button onClick={() => decide("approved")} disabled={pending} className="btn btn-primary">
          {t("Approve")}
        </button>
        <button onClick={() => decide("returned")} disabled={pending} className="btn">
          {t("Return to drafter")}
        </button>
      </div>
      <Status result={result} />
    </div>
  );
}

export function NoticeForm({ caseId }: { caseId: string }) {
  const { lang, t } = useT();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [mode, setMode] = useState<"rpad" | "speed_post" | "email" | "hand">("rpad");
  const [trackingNo, setTrackingNo] = useState("");
  const [sentOn, setSentOn] = useState(todayIST());
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="label">{t("Mode")}</span>
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className="input-glass mt-1">
            <option value="rpad">RPAD</option>
            <option value="speed_post">{t("Speed Post")}</option>
            <option value="email">{t("Email")}</option>
            <option value="hand">{t("By hand")}</option>
          </select>
        </label>
        <label className="block">
          <span className="label">{t("Tracking no.")}</span>
          <input value={trackingNo} onChange={(e) => setTrackingNo(e.target.value)} className="input-glass mt-1" placeholder={t("Optional")} />
        </label>
        <label className="block">
          <span className="label">{lang === "mr" ? "पाठवल्याची तारीख" : "Sent on"}</span>
          <input type="date" value={sentOn} max={todayIST()} onChange={(e) => setSentOn(e.target.value)} className="input-glass mt-1" />
        </label>
      </div>
      <button
        onClick={() => start(async () => setResult(await recordNotice({ caseId, mode, trackingNo: trackingNo || undefined, sentOn })))}
        disabled={pending}
        className="btn btn-primary"
      >
        {pending ? t("Saving…") : t("Record dispatch")}
      </button>
      <Status result={result} />
    </div>
  );
}

export function MediationStart({ caseId }: { caseId: string }) {
  const { t } = useT();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [authority, setAuthority] = useState("District Legal Services Authority");
  const [appliedOn, setAppliedOn] = useState(todayIST());
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">{t("Mediation authority")}</span>
          <input value={authority} onChange={(e) => setAuthority(e.target.value)} className="input-glass mt-1" />
        </label>
        <label className="block">
          <span className="label">{t("Applied on")}</span>
          <input type="date" value={appliedOn} max={todayIST()} onChange={(e) => setAppliedOn(e.target.value)} className="input-glass mt-1" />
        </label>
      </div>
      <button onClick={() => start(async () => setResult(await startMediation({ caseId, authority, appliedOn })))} disabled={pending} className="btn btn-primary">
        {pending ? t("Saving…") : t("Record 12A application")}
      </button>
      <Status result={result} />
    </div>
  );
}

export function MediationOutcome({ orgId, caseId, mediationId }: { orgId: string; caseId: string; mediationId: string }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [outcome, setOutcome] = useState<"failed" | "non_starter" | "settled">("non_starter");
  const [reportDate, setReportDate] = useState(todayIST());
  const [name, setName] = useState<string | null>(null);

  async function onSave() {
    const file = input.current?.files?.[0];
    const bad = checkFile(file);
    if (bad || !file) return setResult({ ok: false, error: bad ?? "Attach the mediator's report." });
    setBusy(true);
    setResult(null);
    try {
      const reportPath = await uploadToCase(orgId, caseId, "mediation", file);
      if (!reportPath) return setResult({ ok: false, error: "Upload not allowed for this case." });
      setResult(await recordMediationOutcome({ caseId, mediationId, outcome, reportDate, reportPath }));
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="label">{t("Outcome")}</span>
          <select value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)} className="input-glass mt-1">
            <option value="non_starter">{t("Non-starter")}</option>
            <option value="failed">{t("Failed")}</option>
            <option value="settled">{t("Settled")}</option>
          </select>
        </label>
        <label className="block">
          <span className="label">{t("Report date")}</span>
          <input type="date" value={reportDate} max={todayIST()} onChange={(e) => setReportDate(e.target.value)} className="input-glass mt-1" />
        </label>
        <div>
          <span className="label">{t("Mediator's report")}</span>
          <label className="btn mt-1 w-full cursor-pointer">
            <input
              ref={input}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className="sr-only"
              onChange={(e) => setName(e.target.files?.[0]?.name ?? null)}
            />
            {name ? `📄 ${name.slice(0, 20)}` : t("Attach…")}
          </label>
        </div>
      </div>
      <button onClick={onSave} disabled={busy} className="btn btn-primary">
        {busy ? t("Saving…") : t("Record outcome")}
      </button>
      <Status result={result} />
    </div>
  );
}
