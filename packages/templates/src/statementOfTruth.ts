import { BLANK } from "./format";
import type { CaptionInput } from "./caption";
import type { Block } from "./model";

/**
 * Statement of Truth: Appendix I to the Code of Civil Procedure for commercial disputes (Order VI
 * Rule 15A and Order XI Rule 3), put in by the Schedule to the Commercial Courts Act, 2015. The
 * eight statements are the prescribed words; only the blanks are ours. Read from the Act's official
 * copy, pp. 34-35:
 * https://cdnbbsr.s3waas.gov.in/s32e45f93088c7db59767efef516b306aa/uploads/2025/04/202504091204980039.pdf
 */
export function statementOfTruth(input: Pick<CaptionInput, "bank" | "officer" | "year"> & { place: string }, pleading = "plaint"): Block[] {
  const o = input.officer;
  const name = o ? o.name.toUpperCase() : BLANK;
  return [
    { kind: "lines", align: "center", bold: true, lines: ["STATEMENT OF TRUTH", "(Under First Schedule, Order VI- Rule 15A and Order XI- Rule 3)"] },
    {
      kind: "para",
      legalReview: true,
      text: `The eight statements below are the form prescribed for commercial suits. The advocate fills in the paragraph and page numbers, checks that statement 5 (all documents disclosed) is true for the bank, and confirms the officer's authority to swear it for the bank${pleading === "plaint" ? "" : `, and adapts "plaint" to this ${pleading}`}. Delete this note from the final copy.`,
    },
    {
      kind: "para",
      text: `I, ${name}, Age: ${o?.age ?? "____"} years, Occupation: Service, ${o?.designation?.trim() || "Authorised Officer"} of ${input.bank.name}, ${input.bank.branch}, the deponent do hereby solemnly affirm and declare as under:`,
    },
    {
      kind: "list",
      items: [
        "I am the party in the above suit and competent to swear this affidavit.",
        "I am sufficiently conversant with the facts of the case and have also examined all relevant documents and records in relation thereto.",
        "I say that the statements made in ________ paragraphs are true to my knowledge and statements made in ________ paragraphs are based on information received which I believe to be correct and statements made in ________ paragraphs are based on legal advice.",
        "I say that there is no false statement or concealment of any material fact, document or record and I have included information that is according to me, relevant for the present suit.",
        "I say that all documents in my power, possession, control or custody, pertaining to the facts and circumstances of the proceedings initiated by me have been disclosed and copies thereof annexed with the plaint, and that I do not have any other documents in my power, possession, control or custody.",
        "I say that the above-mentioned pleading comprises of a total of ____ pages, each of which has been duly signed by me.",
        "I state that the Annexures hereto are true copies of the documents referred to and relied upon by me.",
        "I say that I am aware that for any false statement or concealment, I shall be liable for action taken against me under the law for the time being in force.",
      ],
    },
    { kind: "sign2", left: [`Place: ${input.place}`, `Date: __/__/${input.year}`], right: ["", "DEPONENT"] },
    { kind: "lines", align: "center", bold: true, lines: ["VERIFICATION"] },
    { kind: "para", text: `I, ${name}, do hereby declare that the statements made above are true to my knowledge.` },
    { kind: "para", text: `Verified at ${input.place} on this ____ day of ______________, ${input.year}.` },
    { kind: "sign2", left: [], right: ["", "DEPONENT"] },
  ];
}
