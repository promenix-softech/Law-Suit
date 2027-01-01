import { DRT_IA_FEE, amountInWordsINR, formatINR, type Paise } from "@civil-suits/domain";
import { bankersBooksAct } from "./bankersBooks";
import { ROLE_LABEL, bankConstitution, type Defendant } from "./caption";
import { formatDateIN } from "./demandNotice";
import { BLANK, joinAnd, pctBps } from "./format";
import type { Block, DocModel } from "./model";
import type { Facility } from "./plaint";

const ACT = "Recovery of Debts and Bankruptcy Act, 1993";

export interface DrtCaseInput {
  bench: { name: string; place: string };
  year: number;
  bank: { name: string; branch: string; address?: string | null };
  officer?: { name: string; designation?: string | null; age?: number | null } | null;
  defendants: Defendant[];
  facilities: Facility[];
  npaDate: string | null;
  /** Debt due as on claimAsOn — computed in code by the caller. */
  claimPaise: Paise;
  claimAsOn: string;
  filingDate: string;
}

export interface OriginalApplicationInput extends DrtCaseInput {
  /** From drtFee(). */
  feePaise: Paise;
  notice?: { date: string } | null;
}

const head = (text: string): Block => ({ kind: "lines", bold: true, lines: [text] });
const para = (text: string): Block => ({ kind: "para", text });
const gap = (text: string): Block => ({ kind: "para", legalReview: true, text });
const money = (p: Paise) => `${formatINR(p)} (${amountInWordsINR(p)})`;
const officerOf = (i: DrtCaseInput) => ({
  name: i.officer ? i.officer.name.toUpperCase() : BLANK,
  designation: i.officer?.designation?.trim() || "Authorised Officer",
  age: i.officer?.age ?? "____",
});
const defendantName = (d: Defendant) => `${d.name}${d.through ? `, through its ${d.through.capacity} ${d.through.name}` : ""} (${ROLE_LABEL[d.role]})`;
const accountsOf = (fs: Facility[]) => joinAnd(fs.map((f) => f.accountNo ?? BLANK));

function drtCaption(i: DrtCaseInput, numberLines: string[]): Block[] {
  return [
    { kind: "center", bold: true, lines: [`IN THE ${i.bench.name.toUpperCase()}`, `AT ${i.bench.place.toUpperCase()}`] },
    { kind: "center", lines: numberLines },
    para("Between"),
    para(`${i.bank.name}, ${i.bank.branch}, through its authorised officer`),
    { kind: "center", lines: ["… APPLICANT"] },
    { kind: "center", bold: true, lines: ["AND"] },
    { kind: "list", items: i.defendants.map((d) => `${defendantName(d)}${d.address ? `, ${d.address}` : ""}`) },
    { kind: "center", lines: [i.defendants.length > 1 ? "… DEFENDANTS" : "… DEFENDANT"] },
  ];
}

/** Affidavit s.19(10A) requires in support of every application and pleading. */
function supportingAffidavit(i: DrtCaseInput, what: string): Block[] {
  const o = officerOf(i);
  return [
    { kind: "lines", align: "center", bold: true, lines: ["AFFIDAVIT IN SUPPORT", `(Section 19(10A) of the ${ACT})`] },
    para(
      `I, ${o.name}, Age: ${o.age} years, Occupation: Service, ${o.designation} of ${i.bank.name}, ${i.bank.branch}, do hereby solemnly affirm that I am conversant with the facts from the records of the Applicant and am authorised to swear this affidavit. The facts and pleadings in the accompanying ${what}, the statements pleading documents and the other documentary evidence annexed to it are true as per those records and to my knowledge and belief. The documents filed are true copies of their respective originals.`,
    ),
    gap("State which paragraphs are true to the officer's own knowledge and which rest on the bank's records or legal advice. File the affidavits of any witnesses with the application (proviso to Section 19(10A))."),
    { kind: "sign2", left: [`Solemnly affirmed at ${i.bench.place}`, `on this ____ day of ______________, ${i.year}`, "", "Before me"], right: ["", "", "Deponent"] },
  ];
}

const sheet = (i: DrtCaseInput): Pick<DocModel, "title" | "meta" | "to" | "layout" | "pageNumbers" | "effectiveFrom"> & { year: number } => ({
  title: "",
  meta: [],
  to: [],
  layout: "drt",
  pageNumbers: true,
  effectiveFrom: "2027-01-02",
  year: i.year,
});

/**
 * Original Application under Section 19(1) of the Recovery of Debts and Bankruptcy Act, 1993 in
 * Form I of the DRT (Procedure) Rules, 1993 (Rule 4: "as nearly as possible in Form-I"). The form
 * has no "Parts": its items run 1, 2, 3, 3A, 4 to 11 and the verification. Item 3A keeps its number
 * because the Tribunal's summons (Form IV) refers back to it. Form text read from
 * https://ibclaw.in/drt-procedure-rules-1993/ (a secondary consolidation; no current official copy
 * was open to us), so the advocate compares it with the bench's own copy.
 *
 * What only the advocate or the bank can supply (securities and values, limitation, interim relief)
 * stays a marked gap.
 */
export function buildOriginalApplication(input: OriginalApplicationInput): DocModel {
  if (!input.defendants.length) throw new Error("At least one defendant is required");
  if (!input.facilities.length) throw new Error("At least one loan facility is required");
  const { facilities: fs, bank } = input;
  const o = officerOf(input);
  const debt = money(input.claimPaise);
  const asOn = formatDateIN(input.claimAsOn);
  const many = input.defendants.length > 1;
  const D = many ? "the Defendants" : "the Defendant";
  const jointly = many ? ", jointly and severally," : "";
  let n = 0;
  const fact = (text: string): Block => para(`5.${++n} ${text}`);

  // Called in place, so its paragraphs are numbered after the ones before it.
  const facilityFacts = () => fs.flatMap((f, i): Block[] => [
    fact(
      `${i === 0 ? "At the request of" : "At the further request of"} ${D}, the Applicant sanctioned a ${f.facilityType}` +
        (f.sanctionAmountPaise != null ? ` of ${formatINR(f.sanctionAmountPaise)}` : "") +
        (f.sanctionDate ? ` on ${formatDateIN(f.sanctionDate)}` : "") +
        (f.rateBps != null ? `, carrying interest at ${pctBps(f.rateBps)} per annum` : "") +
        `, in loan account no. ${f.accountNo ?? BLANK}. ${D[0]!.toUpperCase()}${D.slice(1)} executed the following loan and security documents:`,
    ),
    f.documents?.length
      ? { kind: "list", style: "alpha", items: f.documents.map((d) => `${d.title}${d.date ? ` dated ${formatDateIN(d.date)}` : ""};`) }
      : gap("List the loan and security documents executed for this facility, with dates."),
  ]);

  const blocks: Block[] = [
    { kind: "lines", align: "center", bold: true, lines: ["FORM I", "(See Rule 4)", `APPLICATION UNDER SECTION 19 OF THE ${ACT.toUpperCase()}`] },
    { kind: "fields", rows: [["For use in Tribunal's office — Date of filing", BLANK], ["Date of receipt by post", BLANK], ["Registration No.", BLANK], ["Signature, Registrar", BLANK]] },
    ...drtCaption(input, [`ORIGINAL APPLICATION NO. ________ OF ${input.year}`]),
    gap("Advocate to check the whole draft against Form I and the bench's own practice. If this bench has notified the DRT Regulations, 2024, its index (Form 1, Parts A to C), check list (Form 2) and page layout apply. Delete this note from the final copy."),
    { kind: "center", bold: true, lines: ["DETAILS OF APPLICATION"] },

    head("1. Particulars of the applicant:"),
    {
      kind: "fields",
      rows: [
        ["(i) Name of the applicant", `${bank.name}${bankConstitution(bank.name) ? `, ${bankConstitution(bank.name)}` : ""}`],
        ["(ii) Address of registered office", BLANK],
        ["(iii) Address for service of all notices", `${bank.branch}${bank.address?.trim() ? `, ${bank.address.trim()}` : ""}`],
      ],
    },

    head(`2. Particulars of the ${many ? "defendants" : "defendant"}:`),
    {
      kind: "table",
      head: ["No.", "(i) Name of the defendant", "(ii) Office address", "(iii) Address for service of all notices"],
      widths: [8, 30, 31, 31],
      rows: input.defendants.map((d, i) => [String(i + 1), defendantName(d), BLANK, d.address ?? BLANK]),
    },

    head("3. Jurisdiction of the Tribunal:"),
    para("The applicant declares that the subject matter of the recovery of debt due falls within the jurisdiction of the Tribunal."),
    para(
      `The debt due is ${debt}, which is not less than twenty lakh rupees, the limit specified under Section 1(4) of the Act by S.O. 4312(E) dated 6 September 2018. The account in which the debt is outstanding is maintained at the Applicant's ${bank.branch} (Section 19(1)(a)).`,
    ),
    gap(`Confirm that ${bank.branch} is within the local limits of this Tribunal.`),

    head("3A. Details of debt and assets:"),
    {
      kind: "table",
      head: ["Item", "Particulars", "Amount in rupees"],
      widths: [10, 60, 30],
      rows: [
        ["(i)", `Total amount of debt claimed as on ${asOn}`, formatINR(input.claimPaise)],
        ["(ii)", `Amount of debt, as on ${asOn}, secured by security interest over properties or assets of the defendant. Description of property or asset with its location securing the debt: ${BLANK}`, BLANK],
        ["(iii)", `Estimated value of properties or assets over which security interest is created. Description with location: ${BLANK}`, BLANK],
        ["(iv)", `If estimated value is not adequate to cover the total debt claimed with future interest: other properties or assets known to the applicant. Description with location: ${BLANK}`, BLANK],
        ["(v)", "Amount of unsecured debt or portion of debt not covered by estimated value of secured properties and other properties", BLANK],
      ],
    },
    gap("Section 19(3A) requires items (ii) to (v). Take the securities and their values from the bank's valuation report; write NIL where there is none."),

    head("4. Limitation:"),
    para(`The applicant further declares that the application is within the limitation prescribed in Section 24 of the ${ACT}.`),
    gap(
      `Give the dates that show it: ${input.npaDate ? `account classified as NPA on ${formatDateIN(input.npaDate)}; ` : ""}last payment, and every written acknowledgment or renewal of the debt.`,
    ),

    head("5. Facts of the case:"),
    para("The facts of the case are given below:"),
    fact(`The Applicant is a bank within the meaning of Section 2(d) of the Act. ${o.name}, ${o.designation}, is authorised to sign and file this application.`),
    ...facilityFacts(),
    fact(
      `${D[0]!.toUpperCase()}${D.slice(1)} failed to repay as agreed` +
        (input.npaDate ? ` and the account was classified as a Non-Performing Asset on ${formatDateIN(input.npaDate)}` : "") +
        "." +
        (input.notice ? ` A demand notice dated ${formatDateIN(input.notice.date)} was issued; the dues have not been paid.` : ""),
    ),
    fact(
      `As per the Applicant's books of account, ${debt} is due${jointly} as on ${asOn} in loan account no. ${accountsOf(fs)}. A copy of the statement of account, certified under the ${bankersBooksAct(input.filingDate)}, is annexed.`,
    ),
    gap("State any action taken under the SARFAESI Act, 2002 and any amount recovered by it, or that none was taken."),

    head("6. Relief(s) sought:"),
    para("In view of the facts mentioned in para 5 above, the applicant prays for the following relief(s), under Section 19 of the Act and on the ground that the debt is due and unpaid:"),
    {
      kind: "list",
      style: "alpha",
      items: [
        `a certificate of recovery be issued against ${D}${jointly} for ${debt};`,
        `pendente lite and future interest be awarded from ${asOn} till realisation at the contractual rate of ${joinAnd(fs.map((f) => (f.rateBps != null ? pctBps(f.rateBps) : "____%")))} per annum, or as this Tribunal finds just;`,
        "the debt be recovered by sale of the secured properties and of the other properties described in item 3A and disclosed hereafter;",
        "the costs of this application be awarded;",
        "such other relief be granted as this Tribunal deems fit.",
      ],
    },
    gap("Confirm the interest rate claimed (and that penal interest is not capitalised), and drop prayer (c) if the debt is unsecured and no property is described."),

    head("7. Interim order, if prayed for:"),
    gap("(i) Nature of the interim order prayed for, with reasons: for example security or attachment under Section 19(13), or a receiver under Section 19(18), naming each property and its estimated value. Section 19(12) no longer exists. No separate application is needed if the order is prayed for here (Rule 8(2)). Write NIL if none."),
    para(
      `(ii) The applicant seeks an order directing ${D} to disclose to the Tribunal particulars of other properties or assets owned by ${D}, on the ground that the estimated value of the securities and other assets stated in item 3A is not sufficient to recover the debt (Section 19(3A)(c)).`,
    ),
    gap("Keep (ii) only if the values in item 3A fall short of the debt."),
    para("(iii) Affidavits of the witnesses, if any, on whose evidence the applicant proposes to rely are annexed."),

    head("8. Matter not pending with any other court, etc.:"),
    para(
      "The applicant further declares that the matter regarding which the application has been made is not pending before any court of law or any other authority or any other Bench of the Tribunal.",
    ),
    gap("The bank must confirm this is true (suits, arbitration, SARFAESI appeals, insolvency); otherwise give the particulars."),

    head("9. Particulars of bank draft/postal order in respect of the application fee:"),
    para(`Application fee of ${money(input.feePaise)} under Rule 7 of the Debts Recovery Tribunal (Procedure) Rules, 1993.`),
    { kind: "fields", rows: [["Name of the bank on which drawn", BLANK], ["Demand draft no. / online payment reference", BLANK], ["Date", BLANK]] },

    head("10. Details of documents:"),
    para("True copies of all documents and evidence of witnesses along with an index of such documents in duplicate, relied upon in support of the claim."),

    head("11. List of enclosures:"),
    {
      kind: "list",
      items: [
        "Index of documents, in duplicate, and the documents in item 10;",
        `Statement of account of loan account no. ${accountsOf(fs)}, with the certificate under the ${bankersBooksAct(input.filingDate)};`,
        "Affidavit in support under Section 19(10A), and affidavits of witnesses, if any;",
        "Authority or power of attorney of the officer signing for the Applicant;",
        "Vakalatnama;",
        "Proof of payment of the application fee.",
      ],
    },

    { kind: "lines", align: "center", bold: true, lines: ["VERIFICATION"] },
    para(
      `I, ${o.name}, son/daughter/wife of Shri ____________________ being the ${o.designation} of ${bank.name} holding a valid power of attorney from ${bank.name} do hereby verify that the contents of paras 1 to 11 are true to my personal knowledge and belief and that I have not suppressed any material facts.`,
    ),
    { kind: "sign2", left: [`Place: ${input.bench.place}`, `Date: __/__/${input.year}`, "", "Advocate for the Applicant"], right: ["", "", "", "Signature of the applicant"] },
    { kind: "lines", lines: ["To", "The Registrar,", `${input.bench.name}, ${input.bench.place}`] },
    ...supportingAffidavit(input, "application"),
  ];

  const { year: _year, ...page } = sheet(input);
  return {
    ...page,
    templateId: "drt_original_application.en",
    version: 2,
    legalBasis: `${ACT} s.19; DRT (Procedure) Rules, 1993 r.4, Form I, r.7`,
    blocks,
  };
}

/**
 * Interlocutory application in a DRT Original Application for security and attachment (Section
 * 19(13)) or a receiver (Section 19(18)). No prescribed form was found, so it follows what the
 * section itself asks for: the property, its estimated value and the defendant's intent.
 */
export function buildDrtInterimApplication(input: DrtCaseInput): DocModel {
  if (!input.defendants.length) throw new Error("At least one defendant is required");
  const many = input.defendants.length > 1;
  const D = many ? "the Defendants" : "the Defendant";
  const are = many ? "are" : "is";
  let n = 0;
  const p = (text: string): Block => para(`${++n}. ${text}`);
  const g = (text: string): Block => gap(`${++n}. ${text}`);
  const blocks: Block[] = [
    ...drtCaption(input, [`INTERLOCUTORY APPLICATION NO. ________ OF ${input.year}`, "IN", `ORIGINAL APPLICATION NO. ________ OF ${input.year}`]),
    { kind: "center", bold: true, lines: [`APPLICATION UNDER SECTION 19(13) OF THE ${ACT.toUpperCase()} FOR SECURITY AND ATTACHMENT`] },
    gap("Advocate to choose the provision: Section 19(13) for security and attachment, Section 19(18) for a receiver or commissioner. Section 19(12) was omitted in 2016. Delete this note from the final copy."),
    para("The Applicant above named states as under:"),
    p(`The Applicant has filed the accompanying Original Application for recovery of ${money(input.claimPaise)} due as on ${formatDateIN(input.claimAsOn)} from ${D}. Its contents may be read as part of this application.`),
    g(`Facts showing that ${D}, with intent to obstruct, delay or frustrate the recovery, (i) ${are} about to dispose of the property, or (ii) ${are} about to remove it from the local limits of this Tribunal, or (iii) ${are} likely to damage it or affect its value by misuse or by creating a third-party interest. Say what was seen, when and by whom, and annex the proof.`),
    p("The property to be attached and its estimated value are as follows:"),
    { kind: "table", head: ["No.", "Description of property and its location", "Owner", "Estimated value"], widths: [8, 46, 22, 24], rows: [["1", BLANK, BLANK, BLANK]] },
    gap("Complete the table from the bank's valuation. An attachment made without complying with Section 19(13) is void (Section 19(16))."),
    p("Unless the order is made, a certificate for recovery may remain unsatisfied and the Applicant will suffer loss that costs cannot make good."),
    p(`Fee of ${formatINR(DRT_IA_FEE)} is paid under Rule 7 of the Debts Recovery Tribunal (Procedure) Rules, 1993.`),
    p("The Applicant therefore prays that this Tribunal may be pleased to:"),
    {
      kind: "list",
      style: "alpha",
      items: [
        `direct ${D}, within a time to be fixed, to furnish security sufficient to satisfy the certificate for recovery, or to produce and place the said property or its value at the disposal of this Tribunal, or to appear and show cause why security should not be furnished;`,
        "order conditional attachment of the property described above until further orders;",
        `restrain ${D} from transferring, charging or parting with possession of the said property in the meantime;`,
        "grant such other relief as this Tribunal deems fit.",
      ],
    },
    { kind: "sign2", left: [`Place: ${input.bench.place}`, `Date: __/__/${input.year}`, "", "Advocate for the Applicant"], right: ["", "", "", "Authorised Officer, for the Applicant"] },
    ...supportingAffidavit(input, "interlocutory application"),
  ];
  const { year: _year, ...page } = sheet(input);
  return { ...page, templateId: "drt_interim_application.en", version: 1, legalBasis: `${ACT} s.19(13), (16), (18), (10A); DRT (Procedure) Rules, 1993 r.7`, blocks };
}
