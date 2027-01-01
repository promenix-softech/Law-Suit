import { joinAnd, BLANK } from "./format";
import type { CaptionInput } from "./caption";
import type { Block, DocModel } from "./model";
import type { Facility } from "./plaint";

/**
 * Bankers' Books Evidence Act, 2026 (No. 15 of 2026), in force from 1 October 2026; it repealed the
 * 1891 Act. Both certificate forms below are word for word as printed in the Gazette of India,
 * Extraordinary, Part II Section 1, No. 30, 13 August 2026, pp. 8-10:
 * https://financialservices.gov.in/sites/default/files/Act-Policies/2026-11/Bankers-Books-Evidence-Act--2026.pdf
 * Do not reword them, even where the print reads oddly. Section 12 lets the Central Government
 * change the forms by notification; none had been found on 1 January 2027.
 *
 * Change-over (s. 16): a certificate already issued under the 1891 Act keeps its effect
 * (s. 16(2)(d)). The form depends on how the books are kept, not on the date of the entry, so a
 * certificate issued now for an old entry is given in the new form. Whether a suit pending on
 * 1 October 2026 goes on under the old Act (s. 16(2)(e)) is for the advocate.
 */
export const BBE_2026_FROM = "2026-10-01";

/** The Act a certificate of this date is given under. */
export const bankersBooksAct = (onDate: string): string =>
  onDate.slice(0, 10) >= BBE_2026_FROM ? "Bankers' Books Evidence Act, 2026" : "Bankers' Books Evidence Act, 1891";

/** How the bank keeps the account: computer records (Second Schedule) or paper ledgers (First Schedule). */
export type BankRecordForm = "electronic" | "physical";

const OPENING = (branchAddress: string) =>
  `I, ____________________ (Name), Son/daughter/spouse of ____________________ residing/employed at ${branchAddress} (Branch/Office Address) do hereby solemnly affirm and sincerely state and submit to the best of the knowledge and belief as follows:—`;

const FIRST_SCHEDULE = [
  "that the copy of the entry or information is a true and correct copy of such entry or information;",
  "that such entry or information is contained in one of the ordinary books of the bank and was made in the usual and ordinary course of business of the bank;",
  "that such books are still in the custody of the bank, but where the book from which such copy was prepared was destroyed, it was destroyed in the usual course of business of the bank after the date on which the copy had been so prepared; and",
  "that such copy itself ensures its accuracy, if that copy was obtained by mechanical or other process.",
];

const SECOND_SCHEDULE = [
  "the copy of the entry or information is produced from the computer system or communication device (hereinafter referred to as “the system”) being described as ______________________________ [brief particulars of the system be provided (see section 3(2)(a)];",
  "the said copy of the record was produced by the system during the period over which the said system was regularly used to create, store, or process information for the purpose of any activities regularly carried on over that period by the person having lawful control over its use;",
  "during the said period, information of the kind contained in such copy of the record or of the kind from which the information so contained is derived was regularly fed into the system in the ordinary course of the said activities;",
  "throughout the material part of the said period, the system was operating properly or, if not, then in respect of any period in which it was not operating properly or was out of operation during that part of the period, was not such as to affect the record or the accuracy of its contents;",
  "the information contained in such copy of the record reproduces or is derived from such information fed into the system in the ordinary course of the said activities;",
  "the said copy is a true copy of such entry or information and is prepared from all the relevant records, and correctly represents or appropriately derived from such record;",
  "data entry or any other operations had been performed only by authorised persons and no unauthorised alteration or change of the data is observed or detected during the relevant time;",
  "adequate safeguards were taken to transfer the data relating to such entry or the information accurately from the computer system or communication device to an identifiable removable media, including but not limited to optical or magnetic media, semiconductor memory, discs or otherwise, in any electronic or digital form, and all steps for safe storage and custody of such removable device were taken;",
  "no tampering with the system or other event which may vouch for the integrity and accuracy of the system, were observed or detected; and",
  "the network, devices, and the data contained therein are secure and equipped to meet the challenge of cyber risks or threats.",
];

export interface BbeCertificateInput extends CaptionInput {
  facilities: Facility[];
  place: string;
  /** Date the draft is made; the officer writes the date of issue by hand. */
  issueDate: string;
  recordForm?: BankRecordForm;
}

/**
 * Certificate that makes a copy of the loan account a "certified copy": for the bank's officer to
 * complete and sign. Everything between the heading and the signature is the statutory form; the
 * account it belongs to is named above the form, because the form itself has no place for it.
 */
export function buildBbeCertificate(input: BbeCertificateInput): DocModel {
  if (input.issueDate.slice(0, 10) < BBE_2026_FROM) {
    throw new RangeError("The 2026 Act's certificate cannot be dated before 1 October 2026");
  }
  const electronic = (input.recordForm ?? "electronic") === "electronic";
  const { bank } = input;
  const b = input.defendants[0]!;
  const borrower = `${b.name.toUpperCase()}${b.through ? ` through its ${b.through.capacity} ${b.through.name.toUpperCase()}` : ""}`;
  const accounts = joinAnd(input.facilities.map((f) => f.accountNo ?? BLANK));
  const branchAddress = `${bank.name}, ${bank.branch}${bank.address?.trim() ? `, ${bank.address.trim()}` : ""}`;

  const blocks: Block[] = [
    {
      kind: "para",
      legalReview: true,
      text: `Advocate to confirm before the bank signs: (1) the account is kept ${electronic ? "on computer, so the Second Schedule form is used (the First Schedule form is for paper ledgers)" : "in paper ledgers, so the First Schedule form is used (the Second Schedule form is for computer records)"}; (2) each statement is true for this account; (3) no later notification has changed the form. Delete this note from the final copy.`,
    },
    { kind: "lines", align: "center", bold: true, lines: [`${bank.name.toUpperCase()},`, bank.branch.toUpperCase()] },
    {
      kind: "para",
      text: `Certificate annexed to the copy of the statement of account of ${borrower}, Loan A/c No. ${accounts}, for the period from ${BLANK} to ${BLANK}, running into ______ pages.`,
    },
    {
      kind: "lines",
      align: "center",
      bold: true,
      lines: [
        electronic ? "THE SECOND SCHEDULE" : "THE FIRST SCHEDULE",
        `[See section 3(${electronic ? 2 : 1}) of the Bankers' Books Evidence Act, 2026]`,
        "CERTIFICATE",
      ],
    },
    { kind: "para", text: "(To be filled by the Branch Head or Office Head or such other officer of the bank duly authorised by the bank in this behalf)" },
    { kind: "para", text: OPENING(branchAddress) },
    { kind: "list", style: "alpha", items: electronic ? SECOND_SCHEDULE : FIRST_SCHEDULE },
    {
      kind: "sign2",
      left: ["Date (DD/MM/YYYY): __/__/____", "", `Place: ${input.place}`],
      right: ["", "(Full name and signature)", "Official Designation"],
    },
  ];

  return {
    templateId: "bbe_certificate.en",
    version: 2,
    effectiveFrom: BBE_2026_FROM,
    legalBasis: `Bankers' Books Evidence Act, 2026 (15 of 2026) s.3(${electronic ? 2 : 1}) and ${electronic ? "Second" : "First"} Schedule`,
    title: "",
    meta: [],
    to: [],
    layout: "letter",
    blocks,
  };
}
