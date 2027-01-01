import { formatRs, toDevanagariDigits, type Paise } from "@civil-suits/domain";
import { bankConstitution, isCommercialSuit, O37_INSCRIPTION, type CaptionInput, type Defendant, type PartyRole, type SuitType } from "./caption";
import { BLANK } from "./format";
import type { Block } from "./model";

/**
 * Shared parts of the papers written in Marathi (demand notice, plaint, vakalatnama, affidavit).
 * Terms follow the marathi-legal-glossary skill. Rules:
 *  - a party's name and address are printed in Marathi only when a person typed the Marathi form;
 *    otherwise, like the bank, its branch and its officer, they are printed as recorded. Code
 *    never transliterates: only the fixed lists below (courts, districts, posts, facilities) map.
 *  - every digit is a Devanagari digit (the owner's choice, 11 Nov 2026);
 *  - an Act is named in Marathi with its English short title in brackets, in a flagged paragraph;
 *  - sentences about a person avoid gendered verb forms: the record does not say.
 */

export const ROLE_MR: Record<PartyRole, [one: string, suffix: string]> = {
  borrower: ["कर्जदार", ""],
  co_borrower: ["सह-कर्जदार", " (सह-कर्जदार)"],
  guarantor: ["जामीनदार", " (जामीनदार)"],
};

/** Capacities the office writes in English; anything else is printed as entered. */
const CAPACITY_MR: Record<string, string> = {
  proprietor: "मालक",
  proprietress: "मालक",
  partner: "भागीदार",
  director: "संचालक",
  "managing director": "व्यवस्थापकीय संचालक",
  "authorised signatory": "अधिकृत स्वाक्षरीकर्ता",
  "authorized signatory": "अधिकृत स्वाक्षरीकर्ता",
  karta: "कर्ता",
};
export const capacityMr = (s: string) => CAPACITY_MR[s.trim().toLowerCase()] ?? s.trim();

/** Posts of the bank's signing officer. */
const DESIGNATION_MR: Record<string, string> = {
  manager: "व्यवस्थापक",
  "branch manager": "शाखा व्यवस्थापक",
  "senior branch manager": "वरिष्ठ शाखा व्यवस्थापक",
  "assistant manager": "सहाय्यक व्यवस्थापक",
  "deputy manager": "उपव्यवस्थापक",
  "senior manager": "वरिष्ठ व्यवस्थापक",
  "chief manager": "मुख्य व्यवस्थापक",
  "authorised officer": "प्राधिकृत अधिकारी",
  "authorized officer": "प्राधिकृत अधिकारी",
  "authorised signatory": "अधिकृत स्वाक्षरीकर्ता",
  "authorized signatory": "अधिकृत स्वाक्षरीकर्ता",
};
export const designationMr = (s: string | null | undefined, fallback = "प्राधिकृत अधिकारी") => {
  const d = s?.trim();
  return d ? (DESIGNATION_MR[d.toLowerCase()] ?? d) : fallback;
};

/** Facility names banks use everywhere; a name not listed is printed as the bank wrote it. */
const FACILITY_MR: Record<string, string> = {
  "term loan": "मुदत कर्ज",
  "cash credit": "कॅश क्रेडिट",
  overdraft: "ओव्हरड्राफ्ट",
  "home loan": "गृह कर्ज",
  "housing loan": "गृह कर्ज",
  "vehicle loan": "वाहन कर्ज",
  "car loan": "वाहन कर्ज",
  "personal loan": "वैयक्तिक कर्ज",
  "education loan": "शैक्षणिक कर्ज",
  "gold loan": "सोने तारण कर्ज",
  "crop loan": "पीक कर्ज",
  "kisan credit card": "किसान क्रेडिट कार्ड",
  "mudra loan": "मुद्रा कर्ज",
  "business loan": "व्यवसाय कर्ज",
  loan: "कर्ज",
};
export const facilityName = (name: string) => FACILITY_MR[name.trim().toLowerCase()] ?? name.trim();

/** Maharashtra's districts, old and new names; a place not listed is printed as recorded. */
const PLACE_MR: Record<string, string> = {
  ahmednagar: "अहमदनगर", ahilyanagar: "अहिल्यानगर", akola: "अकोला", amravati: "अमरावती", aurangabad: "औरंगाबाद",
  "chhatrapati sambhajinagar": "छत्रपती संभाजीनगर", beed: "बीड", bhandara: "भंडारा", buldhana: "बुलढाणा", chandrapur: "चंद्रपूर",
  dhule: "धुळे", gadchiroli: "गडचिरोली", gondia: "गोंदिया", hingoli: "हिंगोली", jalgaon: "जळगाव", jalna: "जालना",
  kolhapur: "कोल्हापूर", latur: "लातूर", mumbai: "मुंबई", nagpur: "नागपूर", nanded: "नांदेड", nandurbar: "नंदुरबार",
  nashik: "नाशिक", osmanabad: "उस्मानाबाद", dharashiv: "धाराशिव", palghar: "पालघर", parbhani: "परभणी", pune: "पुणे",
  raigad: "रायगड", ratnagiri: "रत्नागिरी", sangli: "सांगली", satara: "सातारा", sindhudurg: "सिंधुदुर्ग", solapur: "सोलापूर",
  thane: "ठाणे", wardha: "वर्धा", washim: "वाशिम", yavatmal: "यवतमाळ",
};
export const placeMr = (s: string) => PLACE_MR[s.trim().toLowerCase()] ?? s.trim();

/** "a, b व c". */
export function joinVa(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} व ${items[items.length - 1]}`;
}

/** "रु. 9,50,000/-" from the pleading-style English figure. */
export const rsMr = (paise: Paise): string => formatRs(paise).replace(/^Rs\./, "रु.");

const up = (s: string) => s.trim().toUpperCase();
export const nameMr = (p: { name: string; nameMr?: string | null }) => p.nameMr?.trim() || up(p.name);

/** The line CPC Order XXXVII Rule 2(1)(c) prescribes is printed in its own words, digits included. */
const digit = (s: string) => (s === O37_INSCRIPTION ? s : toDevanagariDigits(s));

/** Devanagari digits in every line a Marathi paper prints. */
export function digitsMr(b: Block): Block {
  switch (b.kind) {
    case "para":
    case "heading":
      return { ...b, text: digit(b.text) };
    case "lines":
    case "center":
    case "signature":
      return { ...b, lines: b.lines.map(digit) };
    case "table":
      return { ...b, head: b.head.map(digit), rows: b.rows.map((r) => r.map(digit)) };
    case "list":
    case "boxes":
      return { ...b, items: b.items.map(digit) };
    case "fields":
      return { ...b, rows: b.rows.map(([k, v]): [string, string] => [digit(k), digit(v)]) };
    case "sign2":
      return { ...b, left: b.left.map(digit), right: b.right.map(digit) };
    case "spacer":
      return b.note ? { ...b, note: digit(b.note) } : b;
    default:
      return b;
  }
}

/** Numbered parties with role and "तर्फे …"; the notice's addressees and the caption's defendants. */
export function partyBlocksMr(defendants: Defendant[], opts: { addresses: boolean }): Block[] {
  const multi = defendants.length > 1;
  return defendants.flatMap((d, i): Block[] => {
    const blocks: Block[] = [{ kind: "lines", bold: true, lines: [`${multi ? `${i + 1}. ` : ""}${nameMr(d)}${ROLE_MR[d.role][1]}`] }];
    if (d.through) blocks.push({ kind: "lines", bold: true, indent: true, lines: [`तर्फे ${capacityMr(d.through.capacity)}`, nameMr(d.through)] });
    if (opts.addresses) blocks.push({ kind: "lines", indent: multi, lines: [`पत्ता: ${d.addressMr?.trim() || (d.address?.trim() ? up(d.address) : BLANK)}`] });
    return blocks;
  });
}

/** "मराठी मसुदा …": the highlighted line every Marathi paper opens with until an advocate approves the wording. */
export const reviewLineMr = (paper: string): Block => ({
  kind: "para",
  legalReview: true,
  text: `मराठी मसुदा (पहिला नमुना): या ${paper} शब्दरचना वकिलांनी तपासून मंजूर करायची आहे. मंजुरीनंतर ही ओळ काढून टाकावी.`,
});

/** Registry name of the suit; same choice as suitTitle() in caption.ts. */
export function suitTitleMr(suitType: SuitType, courtName: string, commercial = suitType === "commercial"): string {
  const junior = /junior/i.test(courtName);
  if (commercial) return suitType === "summary_o37" ? "वाणिज्यिक संक्षिप्त दावा" : "वाणिज्यिक दावा";
  if (suitType === "summary_o37") return junior ? "संक्षिप्त दावा" : "विशेष संक्षिप्त दावा";
  return junior ? "नियमित दिवाणी दावा" : "विशेष दिवाणी दावा";
}

/** "मा. दिवाणी न्यायाधीश (वरिष्ठ स्तर), नाशिक यांचे न्यायालयात, नाशिक येथे"; the office's own heading wins. */
export function courtLineMr(court: CaptionInput["court"]): string {
  if (court.heading?.trim()) return court.heading.trim();
  const place = placeMr(court.place);
  const n = court.name.toLowerCase();
  if (/civil judge/.test(n) && /senior/.test(n)) return `मा. दिवाणी न्यायाधीश (वरिष्ठ स्तर), ${place} यांचे न्यायालयात, ${place} येथे`;
  if (/civil judge/.test(n) && /junior/.test(n)) return `मा. दिवाणी न्यायाधीश (कनिष्ठ स्तर), ${place} यांचे न्यायालयात, ${place} येथे`;
  if (/commercial court/.test(n)) return `मा. वाणिज्यिक न्यायालय, ${place} यांचे समोर, ${place} येथे`;
  if (/district (judge|court)/.test(n)) return `मा. जिल्हा न्यायाधीश, ${place} यांचे न्यायालयात, ${place} येथे`;
  return `${court.name.trim()}, ${place} यांचे न्यायालयात, ${place} येथे`;
}

/** Court, suit number and parties; the Marathi form of caption() in caption.ts. */
export function captionMr(input: CaptionInput, opts: { full?: boolean } = {}): Block[] {
  if (!input.defendants.length) throw new Error("At least one defendant is required");
  const full = opts.full !== false;
  const { bank, officer } = input;
  const plaintiff = [`${up(bank.name)},`, up(bank.branch)];
  if (full) plaintiff.push(`तर्फे ${designationMr(officer?.designation)}`, officer ? up(officer.name) : BLANK, `वय: ${officer?.age ?? "____"} वर्षे`);
  const constitution = bankConstitution(bank.name);
  return [
    { kind: "lines", align: "center", bold: true, lines: [courtLineMr(input.court)] },
    {
      kind: "lines",
      align: "center",
      bold: true,
      lines: [
        `${suitTitleMr(input.suitType, input.court.name, isCommercialSuit(input))} क्र. ${BLANK}/${input.year}`,
        ...(input.suitType === "summary_o37" ? ["(दिवाणी प्रक्रिया संहिता, 1908 च्या आदेश 37 अन्वये)", O37_INSCRIPTION] : []),
      ],
    },
    { kind: "lines", bold: true, lines: plaintiff },
    ...(full
      ? ([
          {
            kind: "para",
            legalReview: true,
            text: constitution
              ? `वादी बँकेची स्थापना ज्या कायद्यान्वये झाली त्याचा उल्लेख मराठीत करावा: ${constitution}`
              : "वादी बँकेची स्थापना ज्या कायद्यान्वये झाली त्याचा उल्लेख करावा.",
          },
          { kind: "lines", lines: [`पत्ता: ${bank.address?.trim() ? up(bank.address) : BLANK}`] },
        ] satisfies Block[])
      : []),
    { kind: "lines", align: "right", bold: true, lines: ["...वादी"] },
    { kind: "lines", align: "center", bold: true, lines: ["विरुद्ध"] },
    ...partyBlocksMr(input.defendants, { addresses: full }),
    { kind: "lines", align: "right", bold: true, lines: ["...प्रतिवादी"] },
  ];
}
