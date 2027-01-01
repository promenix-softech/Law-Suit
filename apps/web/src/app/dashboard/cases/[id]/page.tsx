import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  CASE_STATUSES,
  commercialCheck,
  courtFeeFor,
  daysBetween,
  formatINR,
  hearingDiary,
  isStateCode,
  limitationWatch,
  recoveryForum,
  stateName,
  suitRoute,
  type Disposal,
  type HearingPurpose,
} from "@civil-suits/domain";
import { DraftPreview } from "@/components/draft-preview";
import { TopBar } from "@/components/top-bar";
import { messageTranslator, type T } from "@/lib/i18n";
import { getT } from "@/lib/lang";
import { createClient } from "@/lib/supabase/server";
import { caseStatus, docLabel, draftStatus, fmtDate, title, todayIST } from "@/lib/ui";
import { fileLabel } from "@/lib/upload-name";
import { getViewMode } from "@/lib/view-mode";
import { ViewToggle } from "@/components/view-toggle";
import { DecideDraft, GenerateAll, MediationOutcome, MediationStart, NoticeForm, SubmitAll, SubmitDraft, UploadScan } from "./case-actions";
import { CorrectDraft, RegenerateDraft } from "./draft-controls";
import { EditDraftText } from "./draft-editor";
import { FilingPanel } from "./filing-controls";
import { HearingsPanel, LimitationPanel } from "./court-controls";
import { ArchiveCase, RestoreCase } from "./archive-controls";
import { checklist, nextStep, type CaseFacts } from "@/lib/next-step";
import type { DocKind } from "./actions";
import { display, editable, FIELDS, type FieldKind } from "@/lib/extract/fields";
import { decodeField } from "@/lib/extract/stored";
import { ExtractionReview, type ReviewRow } from "./extraction-review";
import { peopleWithRole } from "@/lib/people";
import { AssignForm } from "./assign-form";
import { OcrControls } from "./ocr-controls";
import { BundleForm, ExportCase, MakePdf } from "./job-controls";
import { AssignTask } from "../../tasks/task-controls";
import { formatDocumentLines, readExecutedDocs } from "@/lib/particulars";
import { SuitParticulars } from "./particulars-form";
import { loadOfficeConfig } from "@/lib/office-profile";
import { SuitRoutePanel } from "./route-controls";

/** The person's note on a hand-made version (uploaded Word file or edited here); null for generated ones. */
const changeNote = (summary: string | null) => summary?.match(/^(?:Corrected by hand|Edited in Civil Suits[^:]*): (.+)$/)?.[1] ?? null;

const rupeesText =(paise: number | string | null) => (paise == null || Number(paise) === 0 ? "" : String(Number(paise) / 100));
const isoToDot = (d: string | null) => (d ? d.split("-").reverse().join(".") : "");

const BUNDLE_READY = ["approved", "notary_stamp", "efiling_ready", "filed"];
type JobRow = {
  id: string;
  kind: string;
  payload: { draft_version_id?: string };
  status: string;
  output_path: string | null;
  output_meta: { fileName?: string; pages?: number; bytes?: number; entries?: { title: string; from: number; to: number; mark?: string | null }[] };
  error: string | null;
  created_at: string;
};
const JOB_TONE: Record<string, string> = { queued: "pill-neutral", running: "pill-amber", done: "pill-green", failed: "pill-red" };

export const metadata = { title: "Case — Civil Suits" };

const SIGNED_URL_SECONDS = 300; // ≤ 5 min, per security design

type Rel<T> = T | T[] | null;
const one = <T,>(v: Rel<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

/** Court fee under the court's state law; unconfigured states say so instead of guessing. */
function courtFee(paise: number | null, state: string | null | undefined, t: T): string {
  if (paise == null) return "—";
  if (!isStateCode(state)) return t("Assign a court first");
  const r = courtFeeFor(state, paise);
  if (r.feePaise != null) return formatINR(r.feePaise);
  return r.act ? "—" : t("Not supported for {state}").replace("{state}", stateName(state));
}

const STEPS = [
  "case_created",
  "docs_uploaded",
  "extraction_review",
  "notice_generated",
  "notice_sent",
  "mediation_12a",
  "drafting",
  "in_approval",
  "approved",
  "notary_stamp",
  "efiling_ready",
  "filed",
] as const;

function Stepper({ status, needs12A, t }: { status: string; needs12A: boolean; t: T }) {
  const steps = STEPS.filter((s) => s !== "mediation_12a" || needs12A);
  const at = CASE_STATUSES.indexOf(status as (typeof CASE_STATUSES)[number]);
  return (
    <ol className="flex min-w-max items-center gap-1">
      {steps.map((s, i) => {
        const idx = CASE_STATUSES.indexOf(s);
        const done = idx < at;
        const current = s === status;
        return (
          <li key={s} className="flex items-center gap-1">
            <span
              className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                current
                  ? "bg-gradient-to-r from-indigo-500 to-violet-500 text-white shadow-lg shadow-violet-500/30"
                  : done
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "muted bg-white/20 dark:bg-white/5"
              }`}
            >
              {done ? "✓" : i + 1} {caseStatus(s, t)[0]}
            </span>
            {i < steps.length - 1 && <span className={`h-px w-4 ${done ? "bg-emerald-500/50" : "bg-current opacity-15"}`} />}
          </li>
        );
      })}
    </ol>
  );
}

/** A read value with its unit in the UI language ("60 months", "10.50% p.a.", "3 documents: …"). */
function displayText(kind: FieldKind, stored: string, t: T): string {
  const s = display(kind, stored);
  if (kind === "rate") return s.replace("% p.a.", t("% p.a."));
  if (kind === "months") return t("{n} months").replace("{n}", stored);
  if (kind !== "doclist") return s;
  const at = s.indexOf(": ");
  const n = parseInt(s, 10);
  return `${t(n === 1 ? "{n} document" : "{n} documents").replace("{n}", String(n))}${s.slice(at)}`;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children}</dd>
    </div>
  );
}

/**
 * A card that folds. In the simple view only the section of the next step is open; a closed card
 * shows a one-line summary. React re-applies `open` only when it changes, so a card the person
 * opened by hand stays open across refreshes.
 */
function Section({
  title: t,
  subtitle,
  summary,
  open = true,
  children,
  delay = 0,
  id,
}: {
  title: string;
  subtitle?: string;
  /** Shown beside the title while the card is closed. */
  summary?: string;
  open?: boolean;
  children: React.ReactNode;
  delay?: number;
  id?: string;
}) {
  return (
    <details id={id} open={open} className="glass-card fade-up fold group scroll-mt-24" style={{ animationDelay: `${delay}ms` }}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-6 py-4">
        <h2 className="text-lg font-semibold">{t}</h2>
        {summary && <span className="muted min-w-0 flex-1 truncate text-sm group-open:hidden">{summary}</span>}
        <span className="muted ml-auto text-lg transition-transform group-open:rotate-90" aria-hidden>
          ›
        </span>
      </summary>
      <div className="px-6 pb-6">
        {subtitle && <p className="section-sub muted -mt-2 mb-4 text-sm">{subtitle}</p>}
        {children}
      </div>
    </details>
  );
}

export default async function CasePage({ params }: PageProps<"/dashboard/cases/[id]">) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) redirect("/login");
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { lang, t } = await getT();
  const tm = messageTranslator(lang);
  // "Open" alone is the button ("open it"); a task that is open is "still to be done".
  const taskState = (s: string) => (lang === "mr" && s === "open" ? t("open") : t(title(s)));
  const full = (await getViewMode()) === "full";

  const { data: c } = await supabase
    .from("cases")
    .select(
      "id, org_id, case_no_internal, status, created_at, archived_at, archive_reason, archived_by, cnr_no, filing_no, disposed_on, disposal, disposal_note, filings(efiling_no, court_fee_paise, txn_id, filed_at, created_at), suit_type, claim_amount_paise, is_commercial, needs_12a, urgent_interim_relief, suit_route, suit_route_reason, suit_route_by, suit_route_at, assigned_drafter, assigned_approver, courts(name, state), bank_branches(branch_name, ifsc, banks(name)), signatory_name, signatory_designation, signatory_age, penal_interest_paise, expenses_paise, parties(id, name, role, address, aadhaar_last4, position, through_capacity, through_name, name_mr, address_mr, through_name_mr), loans(id, facility_type, account_last4, sanction_date, sanction_amount_paise, roi_bps, npa_date, outstanding_paise, interest_upto_date, application_date, purpose, executed_docs, tenure_months, created_at), notices(id, dispatch_mode, tracking_no, sent_at), mediations(id, authority, applied_at, outcome, report_date, report_path)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!c) notFound();

  const [{ data: profile }, { data: roles }, { data: docs }, { data: drafts }, { data: jobRows }, { data: hearingRows }, { data: limitationRows }] = await Promise.all([
    supabase.from("profiles").select("full_name, organizations(name)").eq("id", auth.user.id).single(),
    supabase.from("user_roles").select("role").eq("user_id", auth.user.id),
    supabase.from("documents").select("id, storage_path, created_at").eq("case_id", id).order("created_at", { ascending: false }),
    supabase
      .from("drafts")
      .select(
        "id, doc_kind, language, status, created_by, current_version, draft_versions(id, version, docx_path, pdf_path, diff_summary, created_at), approvals(decision, comments, created_at)",
      )
      .eq("case_id", id)
      .order("doc_kind"),
    supabase
      .from("doc_jobs")
      .select("id, kind, payload, status, output_path, output_meta, error, created_at")
      .eq("case_id", id)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase.from("hearings").select("id, hearing_date, purpose, outcome").eq("case_id", id).order("hearing_date"),
    supabase.from("limitation_events").select("id, kind, event_date, note").eq("case_id", id).order("event_date"),
  ]);
  const jobs = (jobRows ?? []) as JobRow[];
  const pdfJob = (versionId: string) => jobs.find((j) => j.kind === "draft_pdf" && j.payload.draft_version_id === versionId);
  const bundles = jobs.filter((j) => j.kind === "efiling_bundle");
  const latestApprovalAt = Math.max(
    -Infinity,
    ...(drafts ?? []).flatMap((d) =>
      (d.approvals ?? []).filter((a) => a.decision === "approved").map((a) => Date.parse(a.created_at)),
    ),
  );
  const exports = jobs.filter((j) => j.kind === "case_export").slice(0, 3);

  const docIds = (docs ?? []).map((d) => d.id);
  const { data: ocrJobs } = docIds.length
    ? await supabase
        .from("ocr_jobs")
        .select("id, document_id, pipeline, status, pages_succeeded, error, created_at")
        .in("document_id", docIds)
        .order("created_at", { ascending: false })
    : { data: [] };
  // Latest job per document and pipeline ("digitise" = OCR text, "extract" = fields).
  const latestJob = new Map<string, NonNullable<typeof ocrJobs>[number]>();
  (ocrJobs ?? []).forEach((j) => {
    const k = `${j.pipeline}:${j.document_id}`;
    if (!latestJob.has(k)) latestJob.set(k, j);
  });

  const { data: extracted } = await supabase
    .from("extracted_fields")
    .select("field_key, value_enc, confidence, verified_at, verified_method, document_id")
    .eq("case_id", id);
  const byKey = new Map((extracted ?? []).map((e) => [e.field_key, e]));
  const reviewRows: ReviewRow[] = FIELDS.flatMap((f) => {
    const e = byKey.get(f.key);
    const p = e ? decodeField(e.value_enc) : null;
    if (!e || !p) return [];
    return [
      {
        key: f.key,
        label: t(f.label),
        kind: f.kind,
        raw: p.raw,
        initial: p.stored ? editable(f.kind, p.stored) : p.raw,
        display: p.stored ? displayText(f.kind, p.stored, t) : null,
        reason: p.reason ? t(p.reason) : null,
        confidence: e.confidence == null ? null : Number(e.confidence),
        verified: !!e.verified_at,
        verifiedMethod: e.verified_method === "single" || e.verified_method === "bulk" ? e.verified_method : null,
        documentId: e.document_id,
      },
    ];
  });

  const [drafters, approvers, fieldStaff, { data: caseTasks }] = await Promise.all([
    peopleWithRole(supabase, "drafter"),
    peopleWithRole(supabase, "approver"),
    peopleWithRole(supabase, "field"),
    supabase
      .from("tasks")
      .select("id, kind, status, due_at, instructions, note, proof_path, assignee_id, done_at")
      .eq("case_id", id)
      .order("created_at", { ascending: false }),
  ]);
  const nameOf = (uid: string | null) => [...drafters, ...approvers].find((p) => p.id === uid)?.name ?? "—";

  const roleNames = (roles ?? []).map((r) => r.role as string);
  if (roleNames.length > 0 && roleNames.every((r) => r === "field")) redirect("/dashboard/tasks");
  // Admins may decide too; the database still refuses anyone who wrote or edited the draft.
  const isAdmin = roleNames.includes("admin");
  const archived = !!c.archived_at;
  const isApprover = !archived && (roleNames.includes("approver") || isAdmin);
  // An archived case is read-only for everyone (the database enforces it) until it is restored.
  const canEdit = !archived && (isAdmin || c.assigned_drafter === auth.user.id);

  const mediations = [...(c.mediations ?? [])];
  const notices = [...(c.notices ?? [])].sort((a, b) => (b.sent_at ?? "").localeCompare(a.sent_at ?? ""));
  const versions = (drafts ?? []).flatMap((d) => d.draft_versions ?? []);
  const paths = [
    ...(docs ?? []).map((d) => d.storage_path),
    ...versions.flatMap((v) => [v.docx_path, v.pdf_path]),
    ...bundles.map((b) => b.output_path),
    ...(caseTasks ?? []).map((t) => t.proof_path),
    ...mediations.map((m) => m.report_path),
  ].filter(Boolean) as string[];
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from("case-files").createSignedUrls(paths, SIGNED_URL_SECONDS);
    data?.forEach((s) => s.path && s.signedUrl && signed.set(s.path, s.signedUrl));
  }
  // Exports sit in their own bucket; storage RLS only lets admins sign them.
  const exportPaths = exports.flatMap((e) => (e.output_path ? [e.output_path] : []));
  const exportUrls = new Map<string, string>();
  if (exportPaths.length) {
    const { data } = await supabase.storage.from("case-exports").createSignedUrls(exportPaths, SIGNED_URL_SECONDS);
    data?.forEach((s) => s.path && s.signedUrl && exportUrls.set(s.path, s.signedUrl));
  }

  const loan = one(c.loans);
  const branch = one(c.bank_branches) as { branch_name: string; ifsc: string | null; banks: Rel<{ name: string }> } | null;
  const claim = c.claim_amount_paise == null ? null : Number(c.claim_amount_paise);
  // The suit type follows the office's forum setting (admin); the case row already carries it.
  const check = claim == null ? null : { needs12A: c.needs_12a, isCommercial: c.is_commercial };
  const forum = claim == null ? null : recoveryForum({ claimPaise: claim, lenderIsBank: true });
  const isDrt = forum?.forum === "drt";
  // From ₹3 lakh the advocate records the route of the suit; an old case on the former default is asked too.
  const office = await loadOfficeConfig(supabase);
  const routeCheck =
    claim == null || isDrt ? null : commercialCheck({ specifiedValuePaise: claim, lenderIsBank: true, urgentInterimRelief: c.urgent_interim_relief });
  const routePending =
    !!routeCheck && suitRoute(routeCheck, office?.settings.forum ?? "summary_suit", c.suit_type, c.suit_route).decisionPending;
  const showRoute = !!routeCheck?.isCommercial && (routePending || c.suit_route != null || full);
  const [statusLabel, statusTone] = caseStatus(c.status, t);
  const parties = [...(c.parties ?? [])].sort((a, b) => a.position - b.position);
  // The same papers the single buttons below offer, for "Generate all papers".
  const suitSet: { kind: DocKind; label: string }[] = isDrt
    ? [
        { kind: "demand_notice", label: "Demand notice" },
        { kind: "original_application", label: "DRT Original Application" },
        { kind: "bbe_certificate", label: "Bankers' Books certificate" },
        ...(c.urgent_interim_relief ? [{ kind: "interim_application" as const, label: "Interim application" }] : []),
      ]
    : [
        { kind: "demand_notice", label: "Demand notice" },
        { kind: "plaint", label: "Plaint" },
        { kind: "list_of_documents", label: "List of documents" },
        { kind: "vakalatnama", label: "Vakalatnama" },
        { kind: "affidavit", label: c.is_commercial ? "Statement of truth" : "Affidavit" },
        { kind: "address_memo", label: "Address memo" },
        ...(c.suit_type === "summary_o37" ? [{ kind: "draft_decree" as const, label: "Draft decree" }] : []),
        { kind: "bbe_certificate", label: "Bankers' Books certificate" },
        { kind: "court_fee_letter", label: "Court-fee letter" },
        { kind: "efiling_sheet", label: "E-filing data sheet" },
        ...(c.is_commercial && c.urgent_interim_relief ? [{ kind: "interim_application" as const, label: "Interim application" }] : []),
      ];

  // Drafts by suit-set paper (the commercial affidavit is stored as the statement of truth).
  type DraftRow = NonNullable<typeof drafts>[number];
  const draftOf = (kind: DocKind): DraftRow | undefined => {
    const of = (drafts ?? []).filter((d) => d.doc_kind === kind || (kind === "affidavit" && d.doc_kind === "statement_of_truth"));
    return of.find((d) => d.language === "en") ?? of[0];
  };
  // Marathi papers not drafted yet; the DRT has none but the notice.
  const marathiPapers = (
    [
      { kind: "demand_notice", stored: ["demand_notice"], label: "Demand notice in Marathi" },
      { kind: "plaint", stored: ["plaint"], label: "Plaint in Marathi" },
      { kind: "vakalatnama", stored: ["vakalatnama"], label: "Vakalatnama in Marathi" },
      c.is_commercial
        ? { kind: "affidavit", stored: ["statement_of_truth"], label: "Statement of truth in Marathi" }
        : { kind: "affidavit", stored: ["affidavit"], label: "Affidavit in Marathi" },
    ] satisfies { kind: DocKind; stored: string[]; label: string }[]
  ).filter((p) => suitSet.some((s) => s.kind === p.kind) && !(drafts ?? []).some((d) => d.language === "mr" && d.current_version > 0 && p.stored.includes(d.doc_kind)));
  const paperDrafts = suitSet.map((p) => ({ ...p, draft: draftOf(p.kind) }));
  const otherDrafts = (drafts ?? []).filter((d) => !paperDrafts.some((p) => p.draft?.id === d.id));
  const allDrafts = drafts ?? [];
  // A draft row without a version (generation stopped, e.g. penal interest pending) is not a paper yet.
  const count = (s: string) => paperDrafts.filter((p) => p.draft?.status === s && p.draft.current_version > 0).length;

  const missing = isDrt
    ? []
    : [
        ...(c.penal_interest_paise == null ? ["Penal interest"] : []),
        ...(!c.signatory_name ? ["Bank's signing officer"] : []),
        ...(!(c.loans ?? []).length ? ["Loan details"] : []),
      ];
  const notice = draftOf("demand_notice");
  const mediationState: CaseFacts["mediation"] = !mediations.length
    ? "none"
    : mediations.some((m) => m.outcome === "settled")
      ? "settled"
      : mediations.some((m) => m.outcome === "failed" || m.outcome === "non_starter")
        ? "failed"
        : "pending";
  // Court dates and the limitation watch: worked out in packages/domain, never by hand.
  const today = todayIST();
  const inCourt = ["filed", "listed", "disposed"].includes(c.status);
  const hearings = (hearingRows ?? []).map((h) => ({
    id: h.id as string,
    date: h.hearing_date as string,
    purpose: h.purpose as HearingPurpose,
    outcome: h.outcome as string | null,
  }));
  const diary = hearingDiary(hearings, today);
  const limitationEvents = (limitationRows ?? []).map((e) => ({
    id: e.id as string,
    kind: e.kind as "acknowledgment" | "part_payment",
    on: e.event_date as string,
    note: e.note as string | null,
  }));
  const watch = (() => {
    try {
      return loan?.npa_date ? limitationWatch(loan.npa_date, limitationEvents) : null;
    } catch {
      return null;
    }
  })();

  const facts: CaseFacts = {
    status: c.status as CaseFacts["status"],
    archived,
    needs12A: c.needs_12a,
    isDrt,
    scans: docs?.length ?? 0,
    readingNow: [...latestJob.values()].some((j) => j.status === "running" || j.status === "queued"),
    extracted: reviewRows.length,
    unverified: reviewRows.filter((r) => !r.verified).length,
    noticeDrafted: !!notice && notice.current_version > 0,
    noticeSent: notices.length > 0,
    mediation: mediationState,
    missing,
    papers: {
      expected: suitSet.length,
      generated: paperDrafts.filter((p) => (p.draft?.current_version ?? 0) > 0).length,
      draft: count("draft"),
      returned: count("returned"),
      inApproval: count("in_approval"),
      approved: count("approved"),
    },
    plaintApproved: BUNDLE_READY.includes(c.status),
    // Only a bundle built after the latest approval counts (the database checks the same).
    bundleBuilt: bundles.some((b) => b.status === "done" && Date.parse(b.created_at) >= latestApprovalAt),
    hasCnr: !!c.cnr_no,
    nextHearing: diary.next?.date ?? null,
    hearingsToRecord: diary.toRecord.length,
    canEdit,
    awaitingMe: isApprover ? allDrafts.filter((d) => d.status === "in_approval" && d.created_by !== auth.user.id).length : 0,
  };
  const step = nextStep(facts);
  const checks = checklist(facts);
  // Simple view: only the next step's card is open. Full view: everything.
  const openFor = (sectionId: string) => full || step.anchor === sectionId;
  const stepList = STEPS.filter((x) => x !== "mediation_12a" || c.needs_12a);
  const stepNo = inCourt ? stepList.length : Math.max(0, stepList.findIndex((x) => x === c.status)) + 1;
  const openTasks = (caseTasks ?? []).filter((x) => x.status !== "done" && x.status !== "cancelled").length;
  const WHO: Record<string, string> = { you: "Your turn", approver: "Approver's turn", drafter: "Drafter's turn", field: "Field staff", nobody: "" };

  return (
    <>
      <TopBar
        org={one(profile?.organizations as Rel<{ name: string }>)?.name}
        name={profile?.full_name}
        roles={roleNames}
      />
      <main data-view={full ? "full" : "simple"} className="w-full flex-1 lg:px-6 space-y-5 px-4 pb-16 pt-8">
        <div className="fade-up">
          <Link href="/dashboard" className="muted text-sm hover:underline">
            ← {lang === "mr" ? "सर्व प्रकरणे" : "All cases"}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">{c.case_no_internal}</h1>
            <span className={`pill ${statusTone}`}>{statusLabel}</span>
            {c.is_commercial && <span className="pill pill-violet">{t("Commercial")}</span>}
            {c.cnr_no && <span className="pill pill-green font-mono tracking-wider">CNR {c.cnr_no}</span>}
            <span className="ml-auto">
              <ViewToggle mode={full ? "full" : "simple"} lang={lang} />
            </span>
          </div>
          <p className="muted mt-1 text-sm">
            {parties[0]?.name ?? "—"} · {one(branch?.banks ?? null)?.name ?? "—"}, {branch?.branch_name ?? "—"}
          </p>
        </div>

        {archived && (
          <div className="fade-up flex flex-wrap items-center gap-4 rounded-3xl border border-amber-500/30 bg-amber-500/10 p-5">
            <span className="text-3xl" aria-hidden>
              🗄
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t("This case is archived")}</p>
              <p className="muted text-sm">
                {fmtDate(c.archived_at, lang)} · “{c.archive_reason}” · {t("read-only until restored")}
              </p>
            </div>
            {isAdmin && <RestoreCase caseId={c.id} lang={lang} />}
          </div>
        )}

        {full ? (
          <div className="glass-card fade-up overflow-x-auto p-4" style={{ animationDelay: "60ms" }}>
            <Stepper status={c.status} needs12A={c.needs_12a} t={t} />
          </div>
        ) : (
          <div className="fade-up flex items-center gap-3 text-sm" style={{ animationDelay: "60ms" }}>
            <span className="muted whitespace-nowrap tabular-nums">
              {t("Step")} {stepNo} / {stepList.length}
            </span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-current/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                style={{ width: `${(stepNo / stepList.length) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* What now: the one next step, worked out in code from the case, and the milestones so far */}
        <div className="fade-up grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]" style={{ animationDelay: "80ms" }}>
          <a
            href={`#${step.anchor}`}
            className={`next-step group flex items-center gap-4 rounded-3xl p-5 transition ${
              step.tone === "action" ? "next-step-action" : step.tone === "done" ? "next-step-done" : "next-step-wait"
            }`}
          >
            <span className="next-step-icon grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-xl" aria-hidden>
              {step.tone === "action" ? "➜" : step.tone === "done" ? "✓" : "⏳"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="label block">
                {t("Next step")}
                {WHO[step.who] && <> · {t(WHO[step.who])}</>}
              </span>
              <span className="mt-0.5 block text-lg font-semibold">
                {t(step.title)}
                {step.count != null && <span className="tabular-nums"> ({step.count})</span>}
                {step.date && <span> · {fmtDate(step.date, lang)}</span>}
              </span>
              {step.detail && <span className="muted block text-sm">{step.detail.split(", ").map((m) => t(m)).join(", ")}</span>}
            </span>
            {step.tone === "action" && <span className="btn btn-primary shrink-0 px-4 py-2 text-sm transition group-hover:translate-x-0.5">{t("Go")} →</span>}
          </a>
          <ol className={`glass-card flex-wrap items-center gap-x-4 gap-y-2 p-4 text-sm lg:max-w-xl ${full ? "flex" : "hidden"}`}>
            {checks.map((ci) => (
              <li key={ci.label}>
                <a href={`#${ci.anchor}`} className={`inline-flex items-center gap-1.5 hover:underline ${ci.done ? "" : "muted"}`}>
                  <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${ci.done ? "bg-emerald-500 text-white" : "border border-current/30"}`}>
                    {ci.done ? "✓" : ""}
                  </span>
                  {t(ci.label)}
                </a>
              </li>
            ))}
          </ol>
        </div>

        <Section
          id="summary"
          title={t("Case details")}
          summary={`${claim == null ? "—" : formatINR(claim)} · ${(one(c.courts) as { name: string } | null)?.name ?? "—"}`}
          open={openFor("summary")}
          delay={100}
        >
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl bg-white/20 p-5 dark:bg-white/5 md:col-span-1">
            <p className="label">{t("Claim incl. interest")}</p>
            <p className="gradient-text mt-1 text-3xl font-semibold tracking-tight">{claim == null ? "—" : formatINR(claim)}</p>
            <dl className="mt-5 grid grid-cols-2 gap-4">
              {isDrt ? (
                <>
                  <Field label={t("DRT fee")}>{formatINR(forum!.feePaise!)}</Field>
                  <Field label={t("Forum")}>DRT · {t("Original Application")}</Field>
                </>
              ) : (
                <>
                  <Field label={t("Court fee")}>{courtFee(claim, one(c.courts as Rel<{ state: string }>)?.state, t)}</Field>
                  <Field label={t("Sec 12A")}>{routePending ? t("Advocate to decide") : check?.needs12A ? t("Required") : t("Not required")}</Field>
                  <Field label={t("Suit type")}>
                    {check?.isCommercial
                      ? t(c.suit_type === "summary_o37" ? "Commercial summary (O.37)" : "Commercial")
                      : t(c.suit_type === "summary_o37" ? "Summary (O.37)" : "Ordinary")}
                  </Field>
                </>
              )}
              <Field label={t("Court")}>{(one(c.courts) as { name: string } | null)?.name ?? "—"}</Field>
            </dl>
            <p className="section-sub muted mt-4 text-xs">{t("Computed in code from the loan data — never by AI.")}</p>
          </div>

          <div className="rounded-2xl bg-white/20 p-5 dark:bg-white/5">
            <p className="label">{t("Loan")}</p>
            {loan ? (
              <dl className="mt-3 grid grid-cols-2 gap-4">
                <Field label={t("Facility")}>{loan.facility_type ?? "—"}</Field>
                <Field label={t("Account")}>{loan.account_last4 ? `XXXXXX${loan.account_last4}` : "—"}</Field>
                <Field label={t("Sanctioned")}>
                  {loan.sanction_amount_paise == null ? "—" : formatINR(Number(loan.sanction_amount_paise))}
                </Field>
                <Field label={t("On")}>{fmtDate(loan.sanction_date, lang)}</Field>
                <Field label={t("Rate")}>{loan.roi_bps == null ? "—" : `${(loan.roi_bps / 100).toFixed(2)}${t("% p.a.")}`}</Field>
                <Field label={t("NPA date")}>{fmtDate(loan.npa_date, lang)}</Field>
              </dl>
            ) : (
              <p className="muted mt-3 text-sm">{t("No loan details yet.")}</p>
            )}
          </div>

          <div className="rounded-2xl bg-white/20 p-5 dark:bg-white/5">
            <p className="label">{t("Parties")}</p>
            <ul className="mt-3 space-y-3">
              {parties.map((p) => (
                <li key={p.id} className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-400/40 to-violet-400/40 text-xs font-semibold">
                    {p.name
                      .split(" ")
                      .map((w: string) => w[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <div>
                    <p className="text-sm font-medium">{p.name}</p>
                    <p className="muted text-xs">
                      {t(title(p.role))}
                      {p.aadhaar_last4 && ` · ${t("Aadhaar")} XXXX-XXXX-${p.aadhaar_last4}`}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
        </Section>

        {(canEdit || (caseTasks?.length ?? 0) > 0) && (
          <Section
            id="tasks"
            title={t("Field tasks")}
            subtitle={t("Documents, notary, e-filing, dispatch — field staff update from their phone")}
            summary={`${openTasks} ${t("open")}`}
            open={openFor("tasks")}
            delay={190}
          >
            {caseTasks?.length ? (
              <ul className="mb-4 space-y-2 text-sm">
                {caseTasks.map((k) => (
                  <li key={k.id} className="flex flex-wrap items-center gap-2">
                    <span className={`pill ${k.status === "done" ? "pill-green" : k.status === "in_progress" ? "pill-amber" : "pill-neutral"}`}>
                      {taskState(k.status)}
                    </span>
                    <span className="font-medium">{t(title(k.kind))}</span>
                    <span className="muted">
                      {fieldStaff.find((p) => p.id === k.assignee_id)?.name ?? "—"}
                      {k.due_at ? ` · ${t("due {d}").replace("{d}", fmtDate(k.due_at, lang))}` : ""}
                    </span>
                    {k.note && <span>“{k.note}”</span>}
                    {k.proof_path && signed.get(k.proof_path) && (
                      <a className="btn px-2 py-0.5 text-xs" href={signed.get(k.proof_path)}>
                        ⬇ {t("Proof")}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            {canEdit && <AssignTask caseId={c.id} fieldStaff={fieldStaff} />}
          </Section>
        )}

        <Section
          title={t("Team")}
          subtitle={t("Maker–checker: the approver can never be the drafter")}
          summary={`${t("Drafter")}: ${nameOf(c.assigned_drafter)} · ${t("Approver")}: ${nameOf(c.assigned_approver)}`}
          open={full}
          delay={200}
        >
          {roleNames.includes("admin") ? (
            <AssignForm
              caseId={c.id}
              drafterId={c.assigned_drafter}
              approverId={c.assigned_approver}
              drafters={drafters}
              approvers={approvers}
            />
          ) : (
            <dl className="grid grid-cols-2 gap-4">
              <Field label={t("Drafter")}>{nameOf(c.assigned_drafter)}</Field>
              <Field label={t("Approver")}>{nameOf(c.assigned_approver)}</Field>
            </dl>
          )}
          {roleNames.includes("admin") && (
            <div className="mt-5 flex flex-wrap items-start gap-3 border-t border-white/20 pt-4">
              <ExportCase caseId={c.id} />
              {exports.map((e) => (
                <span key={e.id} className="inline-flex items-center gap-2 text-sm">
                  <span className={`pill ${JOB_TONE[e.status]}`}>{t(title(e.status))}</span>
                  {e.output_path && exportUrls.get(e.output_path) ? (
                    <a className="btn px-3 py-1 text-xs" href={exportUrls.get(e.output_path)}>
                      ⬇ {e.output_meta.fileName} · {((e.output_meta.bytes ?? 0) / 1048576).toFixed(1)} MB
                    </a>
                  ) : (
                    <span className="muted">{fmtDate(e.created_at, lang)}</span>
                  )}
                  {e.error && <span className="text-red-600 dark:text-red-400">{tm(e.error)}</span>}
                </span>
              ))}
            </div>
          )}
        </Section>

        <div className="grid gap-5 lg:grid-cols-2">
          <Section
            id="notice"
            title={t("Demand notice dispatch")}
            subtitle={t("Record how and when the notice was sent")}
            summary={notices.length ? `${t("Sent")} ${fmtDate(notices[0]?.sent_at, lang)}` : t("Not sent yet")}
            open={openFor("notice")}
            delay={220}
          >
            <ul className="space-y-2">
              {notices.map((n) => (
                <li key={n.id} className="flex items-center justify-between rounded-xl bg-white/20 px-3 py-2 text-sm dark:bg-white/5">
                  <span>
                    {t(title(n.dispatch_mode ?? "—"))} {n.tracking_no && <span className="muted">· {n.tracking_no}</span>}
                  </span>
                  <span className="muted">{fmtDate(n.sent_at, lang)}</span>
                </li>
              ))}
              {!notices.length && <p className="muted text-sm">{t("Not dispatched yet.")}</p>}
            </ul>
            {canEdit && (
              <div className="mt-4">
                <NoticeForm caseId={c.id} />
              </div>
            )}
          </Section>

          {showRoute && (
            <Section
              id="route"
              title={lang === "mr" ? "दावा कोणत्या मार्गाने?" : "Route of the suit"}
              summary={routePending ? (lang === "mr" ? "वकिलाचा निर्णय बाकी" : "Advocate to decide") : undefined}
              open={routePending || full}
              delay={250}
            >
              <SuitRoutePanel
                lang={lang}
                v={{
                  caseId: c.id,
                  current: c.suit_route,
                  reason: c.suit_route_reason,
                  decidedBy: [...drafters, ...approvers].find((p) => p.id === c.suit_route_by)?.name ?? null,
                  decidedOn: c.suit_route_at ? fmtDate(c.suit_route_at) : null,
                  canDecide: !archived && (isAdmin || (roleNames.includes("approver") && c.assigned_approver === auth.user.id)),
                  locked: archived || CASE_STATUSES.indexOf(c.status) >= CASE_STATUSES.indexOf("in_approval"),
                }}
              />
            </Section>
          )}

          {c.needs_12a ? (
            <Section
              id="mediation"
              title={t("Sec 12A pre-institution mediation")}
              subtitle={t("Mandatory before filing a commercial suit")}
              summary={t({ none: "Not started", pending: "Pending", failed: "Report received", settled: "Settled" }[mediationState])}
              open={openFor("mediation")}
              delay={260}
            >
              {mediations.map((m) => (
                <div key={m.id} className="mb-3 rounded-xl bg-white/20 px-3 py-2 text-sm dark:bg-white/5">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{m.authority}</span>
                    <span className={`pill ${m.outcome === "pending" ? "pill-amber" : m.outcome === "settled" ? "pill-green" : "pill-violet"}`}>
                      {t(title(m.outcome ?? "pending"))}
                    </span>
                  </div>
                  <p className="muted mt-1">
                    {t("Applied {d}").replace("{d}", fmtDate(m.applied_at, lang))}
                    {m.report_date && ` · ${t("Report {d}").replace("{d}", fmtDate(m.report_date, lang))}`}
                    {m.report_path && (
                      <>
                        {" · "}
                        <a href={signed.get(m.report_path)} target="_blank" rel="noreferrer" className="underline">
                          {t("view report")}
                        </a>
                      </>
                    )}
                  </p>
                  {canEdit && m.outcome === "pending" && (
                    <div className="mt-3">
                      <MediationOutcome orgId={c.org_id} caseId={c.id} mediationId={m.id} />
                    </div>
                  )}
                </div>
              ))}
              {!mediations.length && (canEdit ? <MediationStart caseId={c.id} /> : <p className="muted text-sm">{t("Not started.")}</p>)}
            </Section>
          ) : full ? (
            <Section id="mediation" title={t("Sec 12A pre-institution mediation")} delay={260}>
              <p className="muted text-sm">{t("Not required for this case.")}</p>
            </Section>
          ) : null}
        </div>

        {(!inCourt || limitationEvents.length > 0) && (
          <Section
            id="limitation"
            title={t("Limitation")}
            summary={watch ? `${t("File the suit before")} ${fmtDate(watch.due, lang)}` : t("NPA date missing")}
            open={openFor("limitation")}
            delay={280}
          >
            <LimitationPanel
              lang={lang}
              v={{
                caseId: c.id,
                canEdit,
                today,
                due: watch?.due ?? null,
                daysLeft: watch && !inCourt ? daysBetween(today, watch.due) : null,
                events: limitationEvents.map((e) => ({
                  ...e,
                  late: !!watch?.late.some((l) => l.on === e.on && l.kind === e.kind),
                })),
              }}
            />
          </Section>
        )}

        <Section
          id="documents"
          title={t("Documents")}
          subtitle={t("Scans are stored privately; links expire in 5 minutes")}
          summary={`${docs?.length ?? 0} ${t("scans")}`}
          open={openFor("documents")}
          delay={300}
        >
          {canEdit && <UploadScan orgId={c.org_id} caseId={c.id} lang={lang} />}
          <ul className="mt-4 space-y-2">
            {docs?.map((d) => (
              <li key={d.id} className="row-hover flex flex-wrap items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm">
                <a className="min-w-0 flex-1 truncate py-1 hover:underline" href={signed.get(d.storage_path)} target="_blank" rel="noreferrer">
                  📄 {t(fileLabel(d.storage_path))}{" "}
                  <span className="muted">· {fmtDate(d.created_at, lang)}</span>
                </a>
                {signed.get(d.storage_path) && (
                  <a className="btn px-3 py-1 text-xs" href={signed.get(d.storage_path)} target="_blank" rel="noreferrer">
                    👁 {t("Open scan")}
                  </a>
                )}
                <OcrControls
                  documentId={d.id}
                  caseId={c.id}
                  job={latestJob.get(`digitise:${d.id}`) ?? null}
                  extractJob={latestJob.get(`extract:${d.id}`) ?? null}
                  canEdit={canEdit}
                />
              </li>
            ))}
            {!docs?.length && <p className="muted text-sm">{t("No scans uploaded yet.")}</p>}
          </ul>
        </Section>

        {reviewRows.length > 0 && (
          <Section
            id="extraction"
            title={t("Extracted data — review")}
            subtitle={t("Read from the scans by Sarvam. Check each value against the source, then verify. Only verified values reach the case.")}
            summary={facts.unverified ? `${facts.unverified} ${t("to check")}` : t("All verified")}
            open={openFor("extraction")}
            delay={320}
          >
            <ExtractionReview rows={reviewRows} caseId={c.id} canEdit={canEdit} lang={lang} />
          </Section>
        )}

        {canEdit && !isDrt && (
          <Section
            id="particulars"
            title={t("Suit particulars")}
            subtitle={t("Printed in the plaint, decree, list of documents and affidavit in the office format · amounts totalled in code")}
            summary={missing.length ? `${t("Missing")}: ${missing.map((m) => t(m)).join(", ")}` : t("Complete")}
            open={openFor("particulars")}
            delay={330}
          >
            <SuitParticulars
              initial={{
                caseId: c.id,
                signatoryName: c.signatory_name ?? "",
                signatoryDesignation: c.signatory_designation ?? "",
                signatoryAge: c.signatory_age == null ? "" : String(c.signatory_age),
                penalInterest: c.penal_interest_paise == null ? "" : String(Number(c.penal_interest_paise) / 100),
                expenses: rupeesText(c.expenses_paise),
                parties: parties.map((p) => ({
                  id: p.id,
                  throughCapacity: p.through_capacity ?? "",
                  throughName: p.through_name ?? "",
                  nameMr: p.name_mr ?? "",
                  addressMr: p.address_mr ?? "",
                  throughNameMr: p.through_name_mr ?? "",
                })),
                loans: [...(c.loans ?? [])]
                  .sort((a, b) => a.created_at.localeCompare(b.created_at))
                  .map((l) => ({
                    id: l.id,
                    applicationDate: isoToDot(l.application_date),
                    purpose: l.purpose ?? "",
                    tenureMonths: l.tenure_months == null ? "" : String(l.tenure_months),
                    executedDocs: formatDocumentLines(readExecutedDocs(l.executed_docs)),
                  })),
              }}
              partyNames={parties.map((p) => p.name)}
              loanNames={[...(c.loans ?? [])]
                .sort((a, b) => a.created_at.localeCompare(b.created_at))
                .map((l) => `${l.facility_type ?? t("Loan")}${l.account_last4 ? ` · ${t("A/c")} XXXX${l.account_last4}` : ""}`)}
            />
          </Section>
        )}

        <Section
          id="drafts"
          title={t("Drafts")}
          subtitle={t("Generated from verified case data · approval enforced by the database")}
          summary={`${facts.papers.approved} / ${facts.papers.expected} ${t("approved")}`}
          open={openFor("drafts")}
          delay={340}
        >
          {canEdit && (
            <div className="mb-5 flex flex-wrap items-start gap-3">
              <GenerateAll
                caseId={c.id}
                lang={lang}
                kinds={paperDrafts.map((p) => ({
                  kind: p.kind,
                  label: t(p.label),
                  exists: (p.draft?.current_version ?? 0) > 0,
                  approved: p.draft?.status === "approved",
                }))}
              />
              <SubmitAll
                lang={lang}
                // Returned papers go back one by one, after the approver's comments are dealt with.
                drafts={allDrafts.filter((d) => d.status === "draft" && d.current_version > 0).map((d) => ({ id: d.id, label: docLabel(d.doc_kind, t) }))}
              />
              {/* Papers with a Marathi template: drafted and approved like any other, next to the English one that is filed. */}
              {marathiPapers.map((p) => (
                <RegenerateDraft key={p.kind} caseId={c.id} kind={p.kind} language="mr" exists={false} approved={false} label={t(p.label)} lang={lang} />
              ))}
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {[...paperDrafts.map((p) => ({ kind: p.kind as string, label: p.label, draft: p.draft })), ...otherDrafts.map((d) => ({ kind: d.doc_kind as string, label: docLabel(d.doc_kind), draft: d }))].map(
              ({ kind, label, draft: d }) => {
                const vs = [...(d?.draft_versions ?? [])].sort((a, b) => b.version - a.version);
                const latest = vs[0];
                if (!d || !latest) {
                  // Not generated yet: one clear button, nothing else.
                  return (
                    <div key={kind} className="paper-card paper-missing rounded-3xl border-2 border-dashed border-current/15 p-5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{t(label)}</span>
                        <span className="pill pill-neutral">{t("Not generated")}</span>
                      </div>
                      <div className="mt-4">
                        {canEdit ? (
                          <RegenerateDraft caseId={c.id} kind={kind as DocKind} exists={false} approved={false} primary lang={lang} />
                        ) : (
                          <p className="muted text-sm">{t("The drafter generates it.")}</p>
                        )}
                      </div>
                    </div>
                  );
                }
                const last = [...(d.approvals ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
                const [statusLabel, tone] = draftStatus(d.status, t);
                const job = pdfJob(latest.id);
                const approvedNow = d.status === "approved";
                const mine = d.created_by === auth.user.id;
                const url = latest.docx_path ? signed.get(latest.docx_path) : undefined;
                return (
                  <div key={d.id} className={`paper-card glass-card p-5 ${approvedNow ? "paper-approved" : d.status === "returned" ? "paper-returned" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {docLabel(d.doc_kind, t)} <span className="muted text-xs uppercase">{lang === "mr" ? t(d.language === "mr" ? "Marathi" : "English") : d.language}</span>
                        </p>
                        <p className="muted text-xs">
                          v{latest.version} · {fmtDate(latest.created_at, lang)}
                          {changeNote(latest.diff_summary) && <> · ✎ {changeNote(latest.diff_summary)}</>}
                        </p>
                      </div>
                      <span className={`pill ${tone}`}>{statusLabel}</span>
                    </div>

                    {d.status === "returned" && last?.decision === "returned" && (
                      <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-sm">
                        <span className="font-medium">{t("Returned")}:</span> “{last.comments}”
                      </p>
                    )}

                    {/* Reading the paper comes first */}
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {url && <DraftPreview url={url} heading={`${c.case_no_internal} · ${docLabel(d.doc_kind, t)} v${latest.version}`} lang={lang} />}
                      {url && (
                        <a className="btn px-3 py-1 text-xs" href={url}>
                          ⬇ DOCX
                        </a>
                      )}
                      {latest.pdf_path ? (
                        <a className="btn px-3 py-1 text-xs" href={signed.get(latest.pdf_path)}>
                          ⬇ PDF/A
                        </a>
                      ) : job && job.status !== "failed" ? (
                        <span className={`pill ${JOB_TONE[job.status]}`}>PDF {t(job.status)}</span>
                      ) : (
                        canEdit && <MakePdf caseId={c.id} versionId={latest.id} />
                      )}
                      {!latest.pdf_path && job?.status === "failed" && <span className="pill pill-red">{t("PDF failed")}</span>}
                    </div>

                    {/* The one thing to do with it now, then the quieter options */}
                    <div className="mt-4 flex flex-wrap items-start gap-2 border-t border-current/10 pt-4">
                      {d.status === "in_approval" &&
                        (isApprover && !mine ? (
                          <DecideDraft draftId={d.id} />
                        ) : (
                          <span className="muted text-sm">⏳ {t("With the approver")}</span>
                        ))}
                      {approvedNow && <span className="text-sm font-medium text-emerald-700 dark:text-emerald-300">✓ {t("Approved")}</span>}
                      {canEdit && d.status === "draft" && <SubmitDraft draftId={d.id} primary lang={lang} />}
                      {canEdit && d.status !== "in_approval" && (
                        <>
                          <RegenerateDraft
                            caseId={c.id}
                            kind={(d.doc_kind === "statement_of_truth" ? "affidavit" : d.doc_kind) as DocKind}
                            language={d.language}
                            exists
                            approved={approvedNow}
                            lang={lang}
                          />
                          <EditDraftText draftId={d.id} heading={`${c.case_no_internal} · ${docLabel(d.doc_kind, t)}`} approved={approvedNow} lang={lang} />
                          <CorrectDraft orgId={c.org_id} caseId={c.id} draftId={d.id} approved={approvedNow} lang={lang} />
                        </>
                      )}
                      {canEdit && d.status === "returned" && <SubmitDraft draftId={d.id} lang={lang} />}
                    </div>

                    {vs.length > 1 && (
                      <details className="mt-3">
                        <summary className="muted cursor-pointer text-xs">
                          {t("Earlier versions")} ({vs.length - 1})
                        </summary>
                        <ul className="mt-2 space-y-1.5">
                          {vs.slice(1).map((v) => (
                            <li key={v.id} className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="muted w-24">
                                v{v.version} · {fmtDate(v.created_at, lang)}
                              </span>
                              {v.docx_path && signed.get(v.docx_path) && (
                                <>
                                  <DraftPreview url={signed.get(v.docx_path)!} heading={`${c.case_no_internal} · ${docLabel(d.doc_kind, t)} v${v.version}`} lang={lang} />
                                  <a className="btn px-2 py-0.5 text-xs" href={signed.get(v.docx_path)}>
                                    ⬇ DOCX
                                  </a>
                                </>
                              )}
                              {changeNote(v.diff_summary) && <span className="muted">✎ {changeNote(v.diff_summary)}</span>}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                );
              },
            )}
          </div>
          <p className="muted mt-4 text-xs">
            {t("Paragraphs marked [[LEGAL_REVIEW]] (highlighted in the DOCX) must be checked by the advocate before use.")}
          </p>
        </Section>

        <Section
          id="bundle"
          title={t("E-filing bundle")}
          subtitle={t("Index → plaint → annexures → vakalatnama → affidavit / SOT · one PDF/A-2b, A4, bookmarked, ≤ 25 MB")}
          summary={facts.bundleBuilt ? t("Built") : t("Not built yet")}
          open={openFor("bundle")}
          delay={380}
        >
          {BUNDLE_READY.includes(c.status) ? (
            canEdit && (
              <BundleForm
                caseId={c.id}
                documents={(docs ?? []).map((d) => ({ id: d.id, name: `${t(fileLabel(d.storage_path))} · ${fmtDate(d.created_at, lang)}` }))}
              />
            )
          ) : (
            <p className="muted text-sm">{t("Available once the plaint is approved. Only approved drafts go into the bundle.")}</p>
          )}
          {bundles.length > 0 && (
            <ul className="mt-5 space-y-3">
              {bundles.map((b) => (
                <li key={b.id} className="glass-card p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`pill ${JOB_TONE[b.status]}`}>{t(title(b.status))}</span>
                    <span className="muted">{fmtDate(b.created_at, lang)}</span>
                    {b.output_path && (
                      <a className="btn px-3 py-1 text-xs" href={signed.get(b.output_path)}>
                        ⬇ {b.output_meta.fileName} · {t("{n} pages").replace("{n}", String(b.output_meta.pages))} ·{" "}
                        {((b.output_meta.bytes ?? 0) / 1048576).toFixed(1)} MB
                      </a>
                    )}
                  </div>
                  {b.error && <p className="mt-2 text-red-600 dark:text-red-400">{tm(b.error)}</p>}
                  {b.output_meta.entries && (
                    <ol className="muted mt-2 space-y-0.5">
                      {b.output_meta.entries.map((e) => (
                        <li key={`${e.title}-${e.from}`}>
                          {e.mark ? `${t("Exhibit")} ${e.mark} – ` : ""}
                          {e.title} · {t("p.")} {e.from === e.to ? e.from : `${e.from}–${e.to}`}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="muted mt-4 text-xs">
            {t("Built by the document worker. Sign with DSC / eSign and pay court fee on eCourts before filing.")}
          </p>
        </Section>

        {[...BUNDLE_READY, "listed", "disposed"].includes(c.status) && (
          <Section
            id="filing"
            title={t("Filing")}
            subtitle={t("After approval: notary, e-filing and the court's CNR")}
            summary={c.cnr_no ? `CNR ${c.cnr_no}` : statusLabel}
            open={openFor("filing")}
            delay={400}
          >
            <FilingPanel
              lang={lang}
              v={{
                caseId: c.id,
                status: c.status,
                canEdit,
                bundleBuilt: facts.bundleBuilt,
                courtFeePaise: (() => {
                  const st = one(c.courts as Rel<{ state: string }>)?.state;
                  return claim != null && isStateCode(st) ? (courtFeeFor(st, claim).feePaise ?? null) : null;
                })(),
                filing: (() => {
                  const f = [...(c.filings ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
                  return f
                    ? {
                        efilingNo: f.efiling_no,
                        filedOn: f.filed_at ? fmtDate(f.filed_at, lang) : null,
                        courtFeePaise: f.court_fee_paise == null ? null : Number(f.court_fee_paise),
                        txnId: f.txn_id,
                      }
                    : null;
                })(),
                cnr: c.cnr_no,
                filingNo: c.filing_no,
              }}
            />
          </Section>
        )}

        {inCourt && (
          <Section
            id="hearings"
            title={t("Hearings")}
            summary={
              c.status === "disposed"
                ? t("Disposed")
                : diary.toRecord.length
                  ? `${diary.toRecord.length} ${t("to write up")}`
                  : diary.next
                    ? `${t("Next date")} ${fmtDate(diary.next.date, lang)}`
                    : t("No date yet")
            }
            open={openFor("hearings")}
            delay={420}
          >
            <HearingsPanel
              lang={lang}
              v={{
                caseId: c.id,
                status: c.status,
                canEdit,
                today,
                rows: hearings,
                disposal:
                  c.disposed_on && c.disposal ? { on: c.disposed_on, result: c.disposal as Disposal, note: c.disposal_note } : null,
              }}
            />
          </Section>
        )}

        {isAdmin && !archived && (
          <details id="archive" open={full} className="fade-up fold scroll-mt-24 rounded-3xl border border-red-500/20 bg-red-500/5 p-6">
            <summary className="cursor-pointer list-none text-lg font-semibold">{t("Archive")}</summary>
            <p className="muted mt-0.5 text-sm">{t("Cases are never deleted. An archived case can be restored by an admin.")}</p>
            <div className="mt-4">
              <ArchiveCase caseId={c.id} caseNo={c.case_no_internal} lang={lang} />
            </div>
          </details>
        )}
      </main>
    </>
  );
}
