import { formatINR, type Paise } from "@civil-suits/domain";
import { caption, defs, isCommercialSuit, type CaptionInput } from "./caption";
import { BLANK } from "./format";
import type { Block, DocModel } from "./model";
import { statementOfTruth } from "./statementOfTruth";

export interface InterimApplicationInput extends CaptionInput {
  claimPaise: Paise;
  filingDate: string;
}

/**
 * Interim application filed with a commercial money suit that seeks urgent interim relief, which
 * is the only ground for not going through Section 12A mediation first. Drafted for security and
 * attachment before judgment (Order XXXVIII Rule 5) and an injunction against disposing of property
 * (Order XXXIX Rule 1(b)): the two provisions that fit a claim for money. The structure follows what
 * those rules ask for; the facts of urgency, the property and its value are the advocate's.
 * CPC text: India Code copy as on 10 January 2026, pp. 213-215. No prescribed form was found for
 * the district commercial courts of Maharashtra.
 */
export function buildInterimApplication(input: InterimApplicationInput): DocModel {
  if (!isCommercialSuit(input)) throw new Error("Interim application template is for commercial suits");
  const D = defs(input);
  const many = input.defendants.length > 1;
  const are = many ? "are" : "is";
  let n = 0;
  const p = (text: string): Block => ({ kind: "para", text: `${++n}. ${text}` });
  const g = (text: string): Block => ({ kind: "para", legalReview: true, text: `${++n}. ${text}` });
  const note = (text: string): Block => ({ kind: "para", legalReview: true, text });

  const blocks: Block[] = [
    { kind: "center", bold: true, lines: [`INTERIM APPLICATION NO. __________/${input.year}`, "IN"] },
    ...caption(input, { full: false }),
    {
      kind: "center",
      bold: true,
      lines: ["APPLICATION FOR URGENT INTERIM RELIEF", "UNDER ORDER XXXVIII RULE 5 AND ORDER XXXIX RULE 1(b)", "OF THE CODE OF CIVIL PROCEDURE, 1908"],
    },
    note("Advocate to confirm the provision relied on and strike out what does not apply. Delete this note from the final copy."),
    { kind: "para", text: "The Applicant / Plaintiff above named states as under:" },
    p(`The Plaintiff has filed the accompanying commercial suit for recovery of ${formatINR(input.claimPaise)} with interest and costs. The contents of the plaint are not repeated for brevity and may be read as part of this application.`),
    g(`Facts showing that ${D}, with intent to obstruct or delay the execution of any decree, (a) ${are} about to dispose of the whole or any part of the property, or (b) ${are} about to remove it from the local limits of this Court's jurisdiction; or ${many ? "threaten or intend" : "threatens or intends"} to remove or dispose of property with a view to defrauding creditors. Say what was seen, when and by whom, and annex the proof.`),
    p("The property required to be attached and its estimated value are as follows:"),
    { kind: "table", head: ["No.", "Description of property", "Owner", "Estimated value"], widths: [8, 46, 22, 24], rows: [["1", BLANK, BLANK, BLANK]] },
    note("Order XXXVIII Rule 5(2) requires the property and its estimated value. An attachment without compliance with Rule 5(1) is void (Rule 5(4))."),
    g("Prima facie case: the sanction, the signed loan documents, the certified statement of account and the admitted or unanswered demand, each with its annexure number."),
    g("Balance of convenience: why holding the property until the suit is decided harms the Plaintiff less by being granted than by being refused, on these facts."),
    p("If the relief is not granted, the property will be put beyond reach and any decree passed in the suit may remain unsatisfied, which is a loss that cannot be made good by costs."),
    p("The suit contemplates urgent interim relief, for the reasons stated in this application. Pre-institution mediation under Section 12A of the Commercial Courts Act, 2015 is therefore not required before its institution."),
    note("The urgency must be real on the plaint and documents. If it is only a way round Section 12A, the plaint can be rejected (Yamini Manohar v. T.K.D. Keerthi, SC, 13.10.2023)."),
    p("The Plaintiff undertakes to pay such sum by way of damages or costs as this Court may award as compensation if any party is prejudiced by an order made on this application."),
    p(`If this Court grants an injunction without notice, the Plaintiff shall, immediately after the order, deliver to ${D} or send by speed post with registration a copy of this application with the supporting affidavit, the plaint and the documents relied on, and shall file an affidavit of having done so on the same or the next day (Order XXXIX Rule 3).`),
    p("The Plaintiff therefore prays that this Court may be pleased to:"),
    {
      kind: "list",
      style: "alpha",
      items: [
        `direct ${D}, within a time to be fixed, to furnish security sufficient to satisfy the decree, or to produce and place the said property or its value at the disposal of this Court, or to appear and show cause why security should not be furnished;`,
        "direct the conditional attachment of the property described above;",
        `restrain ${D} by a temporary injunction from selling, transferring, charging, removing or parting with possession of the said property until the suit is decided;`,
        "grant ad-interim relief in terms of prayers (b) and (c) until this application is heard;",
        "pass such other orders as this Court deems fit.",
      ],
    },
    {
      kind: "sign2",
      left: [`Place: ${input.court.place}`, `Date: __/__/${input.year}`, "", "Advocate for the Plaintiff"],
      right: ["", "", "", "Authorised Officer, for the Plaintiff"],
    },
    ...statementOfTruth({ ...input, place: input.court.place }, "interim application"),
  ];

  return {
    templateId: "interim_application.en",
    version: 2,
    effectiveFrom: "2027-01-02",
    legalBasis: "CPC Order XXXVIII Rule 5, Order XXXIX Rules 1 and 3; Commercial Courts Act 2015 s.12A, Schedule (Order VI Rule 15A)",
    title: "",
    meta: [],
    to: [],
    pageNumbers: true,
    blocks,
  };
}
