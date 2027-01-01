"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  canTransition,
  commercialCheck,
  courtFeeFor,
  drtFee,
  isStateCode,
  particularsOfClaim,
  recoveryForum,
  suitRoute,
  vakalatnamaStamps,
  type CaseStatus,
  type SuitRouteDecision,
} from "@civil-suits/domain";
import { startExtraction, startOcr } from "./ocr-actions";
import {
  buildAddressMemo,
  buildAffidavit,
  buildAffidavitMr,
  buildBbeCertificate,
  buildDrtInterimApplication,
  buildCourtFeeLetter,
  buildDemandNotice,
  buildDemandNoticeMr,
  buildDraftDecree,
  buildEfilingSheet,
  buildInterimApplication,
  buildListOfDocuments,
  buildOriginalApplication,
  buildPlaint,
  buildPlaintMr,
  buildVakalatnama,
  buildVakalatnamaMr,
  courtTitle,
  standardDocuments,
  suitTypeOf,
  type CaptionInput,
  type Defendant,
  type DocModel,
  type Facility,
  type PlaintInput,
  type SuitType,
} from "@civil-suits/templates";
import JSZip from "jszip";
import { renderDocx } from "@/lib/docx";
import { EXTERNAL_TARGET, inspectDocx } from "@/lib/docx-zip";
import { loadOfficeConfig, OFFICE_CONFIG_ERROR, type OfficeConfig } from "@/lib/office-profile";
import { readExecutedDocs } from "@/lib/particulars";
import { createClient } from "@/lib/supabase/server";
import { todayIST } from "@/lib/ui";
import { isCaseUpload } from "@/lib/upload-name";

export type ActionResult = { ok: true; message: string } | { ok: false; error: string };

const BUCKET = "case-files";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type Supabase = NonNullable<Awaited<ReturnType<typeof createClient>>>;
type Rel<T> = T | T[] | null;
const one = <T,>(v: Rel<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

const UploadInput = z.object({
  caseId: z.uuid(),
  path: z.string().min(1).max(500),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Start OCR and field extraction right away (same checks and quotas as the buttons). */
  autoRead: z.boolean().default(false),
  language: z.enum(["en-IN", "mr-IN"]).default("en-IN"),
});

/** Records a scan the browser already uploaded to storage (storage RLS checked the upload). */
export async function recordUpload(input: z.input<typeof UploadInput>): Promise<ActionResult> {
  const parsed = UploadInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid upload details." };
  const { caseId, path, sha256, autoRead, language } = parsed.data;

  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Database is not configured." };

  const { data: c } = await supabase.from("cases").select("id, org_id, status").eq("id", caseId).single();
  if (!c) return { ok: false, error: "Case not found." };
  if (!isCaseUpload(path, c.org_id, caseId, "scans", ["pdf", "jpg", "png"])) {
    return { ok: false, error: "Invalid storage path. Reload the page and upload again." };
  }

  const { data: doc, error } = await supabase
    .from("documents")
    .insert({ org_id: c.org_id, case_id: caseId, storage_path: path, sha256, doc_type: "scan" })
    .select("id")
    .single();
  if (error || !doc) return { ok: false, error: "You cannot add documents to this case." };
  await setCaseStatus(supabase, c, "docs_uploaded");

  if (autoRead) {
    // Extraction reads the scan itself, so both jobs start together; a refusal (quota, key)
    // leaves the upload in place and the buttons stay available.
    const [ocr, extract] = await Promise.all([startOcr({ documentId: doc.id, language }), startExtraction(doc.id)]);
    revalidatePath(`/dashboard/cases/${caseId}`);
    if (!ocr.ok || !extract.ok) {
      return { ok: true, message: `Document uploaded. AI reading did not start: ${!ocr.ok ? ocr.error : !extract.ok ? extract.error : ""}` };
    }
    return { ok: true, message: "Document uploaded — AI is reading it now (about a minute). Values appear below for you to verify." };
  }

  revalidatePath(`/dashboard/cases/${caseId}`);
  return { ok: true, message: "Document uploaded." };
}

const CASE_SELECT =
  "id, org_id, case_no_internal, status, needs_12a, suit_type, is_commercial, urgent_interim_relief, suit_route, claim_amount_paise, signatory_name, signatory_designation, signatory_age, penal_interest_paise, expenses_paise, organizations(name), courts(name, district, court_type, state, header_template), bank_branches(branch_name, address, banks(name)), parties(name, role, address, position, through_capacity, through_name, name_mr, address_mr, through_name_mr), loans(facility_type, account_last4, sanction_date, sanction_amount_paise, roi_bps, npa_date, outstanding_paise, interest_upto_date, application_date, purpose, executed_docs, tenure_months, created_at), notices(sent_at), mediations(outcome, report_path, report_date)";

type CaseRow = {
  id: string;
  org_id: string;
  case_no_internal: string;
  status: CaseStatus;
};

type PartyRow = {
  name: string;
  role: "borrower" | "co_borrower" | "guarantor";
  address: string | null;
  position: number;
  through_capacity: string | null;
  through_name: string | null;
  name_mr: string | null;
  address_mr: string | null;
  through_name_mr: string | null;
};
type LoanRow = {
  facility_type: string | null;
  account_last4: string | null;
  sanction_date: string | null;
  sanction_amount_paise: number | string | null;
  roi_bps: number | null;
  npa_date: string | null;
  outstanding_paise: number | string | null;
  interest_upto_date: string | null;
  application_date: string | null;
  purpose: string | null;
  executed_docs: unknown;
  tenure_months: number | null;
  created_at: string;
};
/** Shape of CASE_SELECT; to-one relations may come back as object or single-item array. */
type CaseDetail = CaseRow & {
  suit_type: SuitType | null;
  is_commercial: boolean;
  urgent_interim_relief: boolean;
  suit_route: SuitRouteDecision | null;
  claim_amount_paise: number | string | null;
  signatory_name: string | null;
  signatory_designation: string | null;
  signatory_age: number | null;
  penal_interest_paise: number | string | null;
  expenses_paise: number | string;
  organizations: Rel<{ name: string }>;
  courts: Rel<{ name: string; district: string; court_type: string; state: string; header_template: string | null }>;
  bank_branches: Rel<{ branch_name: string; address: string | null; banks: Rel<{ name: string }> }>;
  parties: PartyRow[] | null;
  loans: LoanRow[] | null;
  notices: { sent_at: string | null }[] | null;
  mediations: { outcome: string | null; report_path: string | null; report_date: string | null }[] | null;
};

const ROUTE_PENDING = "The advocate must first choose the route of this suit (Route of the suit, on the case page): it decides the court, Section 12A mediation and the wording of the plaint.";
/** What a bank debt for the DRT needs from here; the civil suit papers do not apply. */
const DRT_KINDS: ReadonlySet<DocKind> = new Set<DocKind>(["original_application", "interim_application", "bbe_certificate"]);

const PENAL_PENDING = "Enter the penal interest in Suit particulars first (0 for NIL) — it decides the suit amount and court fee, then regenerate the plaint.";

/** Assembles the template for one document kind from case data. Amounts come from the DB / domain code. */
function buildModel(kind: DocKind, c: CaseDetail, version: number, config: OfficeConfig, language: DraftLanguage = "en"): DocModel | string {
  const loans = [...(c.loans ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const loan = loans[0];
  const branch = one(c.bank_branches);
  const parties = [...(c.parties ?? [])].sort((a, b) => a.position - b.position);
  if (!parties.length) return "Add at least one borrower first.";
  if (!loan || loans.some((l) => l.outstanding_paise == null) || !loan.interest_upto_date) {
    return "Loan details (outstanding amount and date) are missing.";
  }
  const bank = { name: one(branch?.banks ?? null)?.name ?? "the Bank", branch: branch?.branch_name ?? "", address: branch?.address ?? null };
  const office = config.profile;
  const defendants: Defendant[] = parties.map((p) => ({
    name: p.name,
    role: p.role,
    address: p.address,
    through: p.through_capacity && p.through_name ? { capacity: p.through_capacity, name: p.through_name, nameMr: p.through_name_mr } : null,
    nameMr: p.name_mr,
    addressMr: p.address_mr,
  }));
  // The full account number stays encrypted; drafts show the last four digits.
  const facilities: Facility[] = loans.map((l) => ({
    facilityType: l.facility_type ?? "Loan",
    accountNo: l.account_last4 ? `XXXXXX${l.account_last4}` : null,
    sanctionAmountPaise: l.sanction_amount_paise == null ? null : Number(l.sanction_amount_paise),
    sanctionDate: l.sanction_date,
    applicationDate: l.application_date,
    purpose: l.purpose,
    rateBps: l.roi_bps,
    tenureMonths: l.tenure_months,
    documents: readExecutedDocs(l.executed_docs),
  }));
  const npaDate = loans.map((l) => l.npa_date).filter((d): d is string => !!d).sort()[0] ?? null;
  // Particulars of claim: A = outstanding of every facility, B = penal interest, C = expenses.
  const claim = particularsOfClaim({
    principalInterestPaise: loans.reduce((s, l) => s + Number(l.outstanding_paise), 0),
    penalInterestPaise: c.penal_interest_paise == null ? null : Number(c.penal_interest_paise),
    expensesPaise: Number(c.expenses_paise ?? 0),
  });

  if (kind === "demand_notice") {
    return (language === "mr" ? buildDemandNoticeMr : buildDemandNotice)({
      noticeDate: todayIST(),
      refNo: office?.refPrefix ? `${office.refPrefix}/${c.case_no_internal}/DN/${version}` : null,
      office,
      bank,
      defendants,
      facilities,
      npaDate,
      claimPaise: claim.totalPaise,
      claimAsOn: loan.interest_upto_date,
      paymentDays: office?.noticeDays ?? 7,
      isCommercial: c.is_commercial,
    });
  }

  const court = one(c.courts);
  if (!court) return "Assign a court to the case first.";
  // Bank debts of ₹20 lakh or more go to the DRT; the civil court has no jurisdiction.
  const forum = recoveryForum({ claimPaise: claim.totalPaise, lenderIsBank: true }).forum;
  if (forum === "drt" && !DRT_KINDS.has(kind)) return "Claim of ₹20 lakh or more: generate the DRT Original Application instead.";
  const sentOn = (c.notices ?? []).flatMap((n) => (n.sent_at ? [n.sent_at] : [])).sort().pop();
  const officer = c.signatory_name ? { name: c.signatory_name, designation: c.signatory_designation, age: c.signatory_age } : null;
  const drtCase = {
    bench: { name: courtTitle(court.name, court.district), place: court.district },
    year: Number(todayIST().slice(0, 4)),
    bank,
    officer,
    defendants,
    facilities,
    npaDate,
    claimPaise: claim.totalPaise,
    claimAsOn: loan.interest_upto_date,
    filingDate: todayIST(),
  };
  if (kind === "original_application") {
    if (forum !== "drt") return "The DRT is only for bank debts of ₹20 lakh or more.";
    if (court.court_type !== "drt") return "Assign a DRT bench as the court for this case first.";
    return buildOriginalApplication({
      ...drtCase,
      feePaise: drtFee(claim.totalPaise),
      notice: sentOn ? { date: sentOn.slice(0, 10) } : null,
    });
  }
  if (kind === "interim_application" && forum === "drt") {
    if (court.court_type !== "drt") return "Assign a DRT bench as the court for this case first.";
    return buildDrtInterimApplication(drtCase);
  }
  const captionInput: CaptionInput = {
    court: { name: courtTitle(court.name, court.district), place: court.district, heading: court.header_template },
    year: Number(todayIST().slice(0, 4)),
    suitType: suitTypeOf(c),
    commercial: c.is_commercial,
    bank,
    officer,
    defendants,
  };
  if (kind === "vakalatnama")
    return (language === "mr" ? buildVakalatnamaMr : buildVakalatnama)({ ...captionInput, office, stamps: isStateCode(court.state) ? vakalatnamaStamps(court.state) : null });
  if (kind === "address_memo") return buildAddressMemo(captionInput);
  if (kind === "interim_application") {
    if (!c.is_commercial || !c.urgent_interim_relief) {
      return "An interim application is for commercial suits that seek urgent interim relief.";
    }
    return buildInterimApplication({ ...captionInput, claimPaise: claim.totalPaise, filingDate: todayIST() });
  }
  if (kind === "affidavit") return (language === "mr" ? buildAffidavitMr : buildAffidavit)(captionInput);

  // From ₹3 lakh an Order XXXVII suit waits for the advocate's choice of route.
  const check = commercialCheck({ specifiedValuePaise: claim.totalPaise, lenderIsBank: true, urgentInterimRelief: c.urgent_interim_relief });
  const routePending = forum !== "drt" && suitRoute(check, config.settings.forum, c.suit_type, c.suit_route).decisionPending;
  if (routePending && (kind === "plaint" || kind === "draft_decree" || kind === "efiling_sheet")) return ROUTE_PENDING;

  const med = (c.mediations ?? []).find(
    (m): m is { outcome: "failed" | "non_starter"; report_path: string; report_date: string } =>
      (m.outcome === "failed" || m.outcome === "non_starter") && !!m.report_path && !!m.report_date,
  );

  // Court-fee law follows the court's state; unconfigured states get no fee and a review flag.
  const fee = isStateCode(court.state) ? courtFeeFor(court.state, claim.totalPaise) : { feePaise: null, act: null };

  // Papers that fix the suit amount wait until penal interest is decided (0 = NIL).
  if (claim.penalPending && (kind === "court_fee_letter" || kind === "draft_decree" || kind === "efiling_sheet")) return PENAL_PENDING;

  if (kind === "court_fee_letter") {
    if (fee.feePaise == null || !fee.act) return "Court fee for this court is not configured yet.";
    return buildCourtFeeLetter({
      refNo: `${office?.refPrefix ?? "CF"}/${c.case_no_internal}/${version}`,
      date: todayIST(),
      bank,
      borrower: parties[0]!.name,
      claimPaise: claim.totalPaise,
      courtFeePaise: fee.feePaise,
      courtFeeAct: fee.act,
      office,
    });
  }

  const plaintInput: PlaintInput = {
    ...captionInput,
    facilities,
    npaDate,
    claim,
    claimAsOn: loan.interest_upto_date,
    courtFeePaise: fee.feePaise,
    courtFeeAct: fee.act,
    notice: sentOn ? { date: sentOn.slice(0, 10) } : null,
    mediation: med ? { reportDate: med.report_date, outcome: med.outcome } : null,
    urgentInterimRelief: c.urgent_interim_relief,
    filingDate: todayIST(),
  };
  if (kind === "draft_decree") return buildDraftDecree(plaintInput);
  if (kind === "list_of_documents") return buildListOfDocuments({ ...captionInput, entries: standardDocuments(plaintInput) });
  if (kind === "bbe_certificate") return buildBbeCertificate({ ...plaintInput, place: court.district, issueDate: todayIST() });
  if (kind === "efiling_sheet") return buildEfilingSheet(plaintInput);
  return (language === "mr" ? buildPlaintMr : buildPlaint)(plaintInput);
}

async function setCaseStatus(supabase: Supabase, c: { id: string; status: CaseStatus; needs_12a?: boolean }, to: CaseStatus) {
  if (canTransition(c.status, to, { needs12A: c.needs_12a })) await supabase.from("cases").update({ status: to }).eq("id", c.id);
}

const IsoDate = z.iso.date();

const NoticeInput = z.object({
  caseId: z.uuid(),
  mode: z.enum(["rpad", "speed_post", "email", "hand"]),
  trackingNo: z.string().trim().max(100).optional(),
  sentOn: IsoDate,
});

/** Records dispatch of the demand notice; moves the case to notice_sent. */
export async function recordNotice(input: z.infer<typeof NoticeInput>): Promise<ActionResult> {
  const parsed = NoticeInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the dispatch details." };
  const { caseId, mode, trackingNo, sentOn } = parsed.data;
  if (sentOn > todayIST()) return { ok: false, error: "Dispatch date cannot be in the future." };

  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Database is not configured." };
  const { data: c } = await supabase.from("cases").select("id, org_id, status, needs_12a").eq("id", caseId).single();
  if (!c) return { ok: false, error: "Case not found." };

  const { error } = await supabase.from("notices").insert({
    org_id: c.org_id,
    case_id: caseId,
    dispatch_mode: mode,
    tracking_no: trackingNo || null,
    sent_at: `${sentOn}T12:00:00+05:30`,
  });
  if (error) return { ok: false, error: "You cannot record notices for this case." };
  await setCaseStatus(supabase, c, "notice_sent");

  revalidatePath(`/dashboard/cases/${caseId}`);
  return { ok: true, message: "Notice dispatch recorded." };
}

const MediationStart = z.object({
  caseId: z.uuid(),
  authority: z.string().trim().min(3).max(200),
  appliedOn: IsoDate,
});

/** Sec 12A: records the pre-institution mediation application. */
export async function startMediation(input: z.infer<typeof MediationStart>): Promise<ActionResult> {
  const parsed = MediationStart.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the mediation details." };
  const { caseId, authority, appliedOn } = parsed.data;
  if (appliedOn > todayIST()) return { ok: false, error: "Application date cannot be in the future." };

  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Database is not configured." };
  const { data: c } = await supabase.from("cases").select("id, org_id, status, needs_12a").eq("id", caseId).single();
  if (!c) return { ok: false, error: "Case not found." };

  const { error } = await supabase
    .from("mediations")
    .insert({ org_id: c.org_id, case_id: caseId, authority, applied_at: appliedOn, outcome: "pending" });
  if (error) return { ok: false, error: "You cannot record mediation for this case." };
  await setCaseStatus(supabase, c, "mediation_12a");

  revalidatePath(`/dashboard/cases/${caseId}`);
  return { ok: true, message: "Mediation application recorded." };
}

const MediationOutcome = z.object({
  caseId: z.uuid(),
  mediationId: z.uuid(),
  outcome: z.enum(["failed", "non_starter", "settled"]),
  reportDate: IsoDate,
  reportPath: z.string().min(1).max(500),
});

/** Records the mediator's report (already uploaded by the browser under the case folder). */
export async function recordMediationOutcome(input: z.infer<typeof MediationOutcome>): Promise<ActionResult> {
  const parsed = MediationOutcome.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the outcome details." };
  const { caseId, mediationId, outcome, reportDate, reportPath } = parsed.data;
  if (reportDate > todayIST()) return { ok: false, error: "Report date cannot be in the future." };

  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Database is not configured." };
  const { data: c } = await supabase.from("cases").select("id, org_id, status").eq("id", caseId).single();
  if (!c) return { ok: false, error: "Case not found." };
  if (!isCaseUpload(reportPath, c.org_id, caseId, "mediation", ["pdf", "jpg", "png"])) {
    return { ok: false, error: "Invalid report path. Reload the page and upload again." };
  }

  const { data: updated, error } = await supabase
    .from("mediations")
    .update({ outcome, report_date: reportDate, report_path: reportPath })
    .eq("id", mediationId)
    .eq("case_id", caseId)
    .select("id");
  if (error || !updated?.length) return { ok: false, error: "You cannot update this mediation." };
  // Failed / non-starter: the suit can now be drafted. Settled: the case stays for closure.
  if (outcome !== "settled") await setCaseStatus(supabase, c, "drafting");

  revalidatePath(`/dashboard/cases/${caseId}`);
  return { ok: true, message: "Mediation outcome recorded." };
}

const DocKindSchema = z.enum([
  "demand_notice",
  "plaint",
  "vakalatnama",
  "affidavit",
  "original_application",
  "interim_application",
  "address_memo",
  "list_of_documents",
  "bbe_certificate",
  "draft_decree",
  "court_fee_letter",
  "efiling_sheet",
]);
export type DocKind = z.infer<typeof DocKindSchema>;
const LABEL: Record<DocKind, string> = {
  demand_notice: "Demand notice",
  plaint: "Plaint",
  vakalatnama: "Vakalatnama",
  affidavit: "Affidavit",
  original_application: "Original Application",
  interim_application: "Interim application",
  address_memo: "Address memo",
  list_of_documents: "List of documents",
  bbe_certificate: "Bankers' Books certificate",
  draft_decree: "Draft decree",
  court_fee_letter: "Court-fee letter to the bank",
  efiling_sheet: "E-filing data sheet",
};

/** What a generated document advances the case to, if anything. */
const ADVANCES_TO: Partial<Record<DocKind, CaseStatus>> = {
  demand_notice: "notice_generated",
  plaint: "drafting",
  original_application: "drafting",
};

/** The suit itself (plaint / OA) can change only until it goes to the notary. */
const SUIT_KINDS = new Set(["plaint", "original_application"]);
const SUIT_LOCKED: CaseStatus[] = ["notary_stamp", "efiling_ready", "filed", "listed", "disposed"];
const SUIT_LOCKED_ERROR = "The plaint has gone to the notary or the court; it can no longer be changed here.";

/** Papers that have a Marathi template; everything else is drafted in English. */
const MARATHI_KINDS: ReadonlySet<DocKind> = new Set<DocKind>(["demand_notice", "plaint", "vakalatnama", "affidavit"]);
type DraftLanguage = "en" | "mr";

/** Builds a document from case data and stores it as a new draft version (DOCX). */
export async function generateDraft(caseId: string, kindInput: string, languageInput: string = "en"): Promise<ActionResult> {
  const kind = DocKindSchema.safeParse(kindInput);
  const lang = z.enum(["en", "mr"]).safeParse(languageInput);
  if (!z.uuid().safeParse(caseId).success || !kind.success || !lang.success) return { ok: false, error: "Invalid request." };
  const language: DraftLanguage = lang.data;
  if (language === "mr" && !MARATHI_KINDS.has(kind.data)) return { ok: false, error: "This paper has no Marathi template yet." };
  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Database is not configured." };

  const { data: c } = await supabase.from("cases").select(CASE_SELECT).eq("id", caseId).single();
  if (!c) return { ok: false, error: "Case not found." };
  if (SUIT_KINDS.has(kind.data) && SUIT_LOCKED.includes(c.status as CaseStatus)) return { ok: false, error: SUIT_LOCKED_ERROR };
  // In a commercial suit the supporting affidavit is the statement of truth.
  const storedKind =
    kind.data === "affidavit" && c.is_commercial ? "statement_of_truth" : kind.data;

  let { data: draft } = await supabase
    .from("drafts")
    .select("id, current_version")
    .eq("case_id", caseId)
    .eq("doc_kind", storedKind)
    .eq("language", language)
    .maybeSingle();
  if (!draft) {
    const created = await supabase
      .from("drafts")
      .insert({ org_id: c.org_id, case_id: caseId, doc_kind: storedKind, language })
      .select("id, current_version")
      .single();
    if (created.error) return { ok: false, error: "You cannot draft documents for this case." };
    draft = created.data;
  }
  const version = draft.current_version + 1;

  const config = await loadOfficeConfig(supabase);
  if (!config) return { ok: false, error: OFFICE_CONFIG_ERROR };
  const model = buildModel(kind.data, c as unknown as CaseDetail, version, config, language);
  if (typeof model === "string") return { ok: false, error: model };

  const file = await renderDocx(model, { courtMargins: config.settings.margins });
  const path = `${c.org_id}/${caseId}/drafts/${storedKind}-${language}-v${version}-${Date.now()}.docx`;
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: DOCX_MIME });
  if (up.error) return { ok: false, error: "Could not store the generated file." };

  const ver = await supabase
    .from("draft_versions")
    .insert({ org_id: c.org_id, draft_id: draft.id, version, docx_path: path, diff_summary: `${model.templateId} v${model.version}` });
  if (ver.error) return { ok: false, error: "Could not save the draft version." };
  // A new version always needs a fresh approval.
  await supabase.from("drafts").update({ current_version: version, status: "draft" }).eq("id", draft.id);

  // (A new plaint version on an approved case sends it back to drafting: database trigger.)
  // The English papers are the ones filed: a Marathi plaint never moves the case (also a database rule).
  const next = language === "en" || kind.data === "demand_notice" ? ADVANCES_TO[kind.data] : undefined;
  if (next) await setCaseStatus(supabase, c as CaseRow, next);

  revalidatePath(`/dashboard/cases/${caseId}`);
  const label = `${storedKind === "statement_of_truth" ? "Statement of truth" : LABEL[kind.data]}${language === "mr" ? " (Marathi)" : ""}`;
  return { ok: true, message: `${label} v${version} generated.` };
}

const MAX_CORRECTION_BYTES = 10 * 1024 * 1024;
const CorrectionInput = z.object({
  draftId: z.uuid(),
  path: z.string().min(1).max(500),
  note: z.string().trim().min(3).max(300),
});

/**
 * Stores a Word file the drafter corrected by hand (already uploaded by the browser under the
 * case's drafts folder) as the draft's next version. Like a regenerated version it needs a fresh
 * approval, and its uploader counts as an editor, so they can never approve it.
 */
export async function recordCorrection(input: z.input<typeof CorrectionInput>): Promise<ActionResult> {
  const parsed = CorrectionInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Say in a few words what you corrected (3–300 characters)." };
  const { draftId, path, note } = parsed.data;
  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Database is not configured." };

  const { data: d } = await supabase
    .from("drafts")
    .select("id, org_id, case_id, doc_kind, status, current_version, cases(id, status)")
    .eq("id", draftId)
    .single();
  const c = one(d?.cases ?? null) as CaseRow | null;
  if (!d || !c) return { ok: false, error: "Draft not found." };
  if (!isCaseUpload(path, d.org_id, d.case_id, "drafts", ["docx"])) {
    return { ok: false, error: "Invalid file path. Reload the page and upload again." };
  }
  if (d.status === "in_approval") return { ok: false, error: "This paper is with the approver. Ask for it back before correcting it." };
  if (SUIT_KINDS.has(d.doc_kind) && SUIT_LOCKED.includes(c.status)) return { ok: false, error: SUIT_LOCKED_ERROR };
  // The person recording the file must be the one who uploaded it: they become its author.
  const { data: mine } = await supabase.rpc("uploaded_by_me", { p_path: path });
  if (mine !== true) return { ok: false, error: "Upload the file yourself, then save it." };

  // Check what was uploaded before it becomes a version: a real Word file, within the size
  // limits (declared sizes, before anything is unpacked), no macros, no links to outside files.
  const { data: blob } = await supabase.storage.from(BUCKET).download(path);
  if (!blob) return { ok: false, error: "The uploaded file could not be read." };
  if (blob.size > MAX_CORRECTION_BYTES) return { ok: false, error: "The Word file is larger than 10 MB." };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const check = inspectDocx(bytes);
  if (!check.ok) return { ok: false, error: check.error };
  try {
    const zip = await JSZip.loadAsync(bytes);
    for (const rels of check.entries.filter((e) => e.name.endsWith(".rels"))) {
      if (EXTERNAL_TARGET.test((await zip.file(rels.name)?.async("string")) ?? "")) {
        return { ok: false, error: "The Word file links to outside files. Remove the links and upload again." };
      }
    }
  } catch {
    return { ok: false, error: "The Word file is damaged." };
  }

  const version = d.current_version + 1;
  const ver = await supabase
    .from("draft_versions")
    .insert({ org_id: d.org_id, draft_id: d.id, version, docx_path: path, diff_summary: `Corrected by hand: ${note}` });
  if (ver.error) return { ok: false, error: "You cannot correct drafts of this case." };
  // A new plaint version on an approved case sends it back to drafting (database trigger).
  await supabase.from("drafts").update({ current_version: version, status: "draft" }).eq("id", d.id);

  revalidatePath(`/dashboard/cases/${d.case_id}`);
  return { ok: true, message: `Corrected file saved as v${version}. Submit it for approval when ready.` };
}

/** Drafter sends the current version to the approver. */
export async function submitForApproval(draftId: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(draftId).success) return { ok: false, error: "Invalid draft." };
  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Database is not configured." };

  const { data: d } = await supabase
    .from("drafts")
    .select("id, case_id, doc_kind, language, status, current_version, cases(id, status, penal_interest_paise)")
    .eq("id", draftId)
    .single();
  if (!d) return { ok: false, error: "Draft not found." };
  if (d.current_version < 1) return { ok: false, error: "Generate the document first." };
  if (d.doc_kind === "plaint" && one(d.cases)?.penal_interest_paise == null) return { ok: false, error: PENAL_PENDING };
  if (d.status !== "draft" && d.status !== "returned") return { ok: false, error: "Draft is already submitted or approved." };

  const { data: updated, error } = await supabase
    .from("drafts")
    .update({ status: "in_approval" })
    .eq("id", draftId)
    .select("id");
  if (error || !updated?.length) return { ok: false, error: "You cannot submit this draft." };

  const c = one(d.cases) as CaseRow | null;
  if (SUIT_KINDS.has(d.doc_kind) && d.language === "en" && c) await setCaseStatus(supabase, c, "in_approval");

  revalidatePath(`/dashboard/cases/${d.case_id}`);
  revalidatePath("/dashboard/approvals");
  return { ok: true, message: "Sent for approval." };
}

const Decision = z.object({
  draftId: z.uuid(),
  decision: z.enum(["approved", "returned"]),
  comments: z.string().trim().max(2000).optional(),
});

/** Approver's decision. The database enforces approver ≠ author and applies the outcome. */
export async function decideDraft(input: z.infer<typeof Decision>): Promise<ActionResult> {
  const parsed = Decision.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid decision." };
  const { draftId, decision, comments } = parsed.data;
  if (decision === "returned" && !comments) return { ok: false, error: "Add a comment explaining what to fix." };

  const supabase = await createClient();
  if (!supabase) return { ok: false, error: "Database is not configured." };
  const { data: d } = await supabase.from("drafts").select("org_id, case_id").eq("id", draftId).single();
  if (!d) return { ok: false, error: "Draft not found." };

  const { error } = await supabase
    .from("approvals")
    .insert({ org_id: d.org_id, draft_id: draftId, decision, comments: comments || null });
  if (error) {
    if (error.message.includes("maker-checker")) return { ok: false, error: "You cannot approve a draft you prepared." };
    if (error.message.includes("not awaiting approval")) return { ok: false, error: "This draft is not awaiting approval." };
    return { ok: false, error: "You are not allowed to approve drafts." };
  }

  revalidatePath(`/dashboard/cases/${d.case_id}`);
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: decision === "approved" ? "Approved." : "Returned to the drafter." };
}
