import type { AffidavitInput } from "./affidavit";
import { isCommercialSuit } from "./caption";
import { BLANK } from "./format";
import { captionMr, designationMr, digitsMr, joinVa, placeMr, reviewLineMr, rsMr } from "./marathi";
import type { Block, DocModel } from "./model";
import type { VakalatnamaInput } from "./vakalatnama";

/**
 * Vakalatnama (वकीलपत्र) in Marathi: the office's English form, part for part. The firm's own
 * details are printed as the office entered them.
 */
export function buildVakalatnamaMr(input: VakalatnamaInput): DocModel {
  const o = input.office;
  const appointees = [o?.firmName?.toUpperCase() ?? BLANK, ...(o?.advocates ?? [])];
  const blocks: Block[] = [
    reviewLineMr("वकीलपत्राची"),
    { kind: "lines", align: "right", bold: true, lines: ["निशाणी क्र. ______"] },
    { kind: "lines", align: "center", bold: true, lines: ["वकीलपत्र"] },
    ...captionMr(input, { full: false }),
    {
      kind: "para",
      text: `आम्ही, खाली सही करणार, वर नमूद वादी ${input.bank.name}, ${input.bank.branch}, प्राधिकृत अधिकाऱ्यांमार्फत, वरील कामात आमच्या वतीने हजर राहण्यासाठी, काम चालविण्यासाठी व बाजू मांडण्यासाठी ${joinVa(appointees)} यांची याद्वारे नेमणूक करीत आहोत व त्यांना तसे अधिकार देत आहोत.`,
    },
    {
      kind: "lines",
      align: "center",
      bold: true,
      lines: [
        o?.firmName?.toUpperCase() ?? BLANK,
        ...(o?.firmTagline ? [o.firmTagline.toUpperCase()] : []),
        ...(o?.advocateCode ? [`ॲडव्होकेट कोड – ${o.advocateCode}`] : []),
        ...(o?.sanadNo ? [`(सनद क्र.: ${o.sanadNo})`] : []),
      ],
    },
    { kind: "lines", lines: [`कार्यालय: ${o?.address?.toUpperCase() ?? BLANK}`, `संपर्क क्र.: ${o?.contact ?? BLANK}`, `ई-मेल: ${o?.email ?? BLANK}`] },
    {
      kind: "lines",
      lines: ["*वरील कामात आमचे वकील म्हणून आमच्या वतीने हजर राहणे, काम चालविणे व बाजू मांडणे.", "*याची साक्ष म्हणून आम्ही या वकीलपत्रावर खाली सही केली आहे."],
    },
    {
      kind: "sign2",
      left: ["साक्षीदार", "", `स्वीकारले व दाखल केले दि. __/__/${input.year}`, "", "वकिलांची सही"],
      right: ["", "वादीतर्फे (प्राधिकृत अधिकारी)"],
    },
    {
      kind: "spacer",
      lines: 0,
      note: input.stamps
        ? `वकील कल्याण निधीचा स्टॅम्प (${rsMr(input.stamps.welfarePaise)}) व न्यायालय शुल्क स्टॅम्प (${rsMr(input.stamps.courtFeePaise)}) समासात लावावा`
        : "वकील कल्याण निधीचा स्टॅम्प व न्यायालय शुल्क स्टॅम्प समासात लावावा",
    },
  ];
  return {
    templateId: "vakalatnama.mr",
    language: "mr",
    version: 1,
    effectiveFrom: "2027-01-02",
    legalBasis: "Marathi rendering of the office's vakalatnama (CPC Order III Rule 4); wording pending the advocate's approval",
    title: "",
    meta: [],
    to: [],
    blocks: blocks.map(digitsMr),
  };
}

/**
 * Affidavit (प्रतिज्ञापत्र) of the bank's officer in Marathi or, for a commercial suit, the
 * statement of truth, whose prescribed declarations stay flagged exactly as in English: nothing
 * statutory is translated or paraphrased.
 */
export function buildAffidavitMr(input: AffidavitInput): DocModel {
  const commercial = isCommercialSuit(input);
  const { bank, officer } = input;
  const who = `मी, ${officer ? officer.name.toUpperCase() : BLANK}, वय: ${officer?.age ?? "____"} वर्षे, व्यवसाय: नोकरी, वादी बँक ${bank.name}, ${bank.branch} यांचे ${designationMr(officer?.designation, "अधिकृत स्वाक्षरीकर्ता")}`;

  const body: Block[] = commercial
    ? [
        { kind: "lines", align: "center", bold: true, lines: ["सत्यतेचे निवेदन (STATEMENT OF TRUTH)"] },
        { kind: "para", text: `${who}, सत्यप्रतिज्ञेवर खालीलप्रमाणे कथन करीत आहे:` },
        {
          kind: "para",
          text: "1. वादीतर्फे मी प्राधिकृत अधिकारी आहे. वादीने आपल्या व्यवसायाच्या नेहमीच्या क्रमात ठेवलेल्या नोंदींवरून या प्रकरणातील वस्तुस्थितीची मला माहिती आहे आणि हे निवेदन करण्यास मी सक्षम आहे.",
        },
        {
          kind: "para",
          legalReview: true,
          text: "2. वाणिज्यिक दाव्यातील सत्यतेच्या निवेदनासाठी विहित नमुन्यातील घोषणा; त्यात वादपत्राचे परिच्छेद 1 ते ____ व आधारभूत कागदपत्रे यांचा समावेश करावा.",
        },
        { kind: "para", text: "3. वादपत्रासोबत जोडलेली कागदपत्रे ही वादीच्या ताब्यातील मूळ कागदपत्रांच्या खऱ्या प्रती आहेत." },
        { kind: "para", legalReview: true, text: "4. सत्यतेचे खोटे निवेदन केल्याच्या परिणामांची जाणीव असल्याबाबत विहित नमुन्यातील कथन." },
      ]
    : [
        { kind: "lines", align: "center", bold: true, lines: ["वादपत्राच्या पुष्ट्यर्थ प्रतिज्ञापत्र"] },
        {
          kind: "para",
          text:
            `${who}, सत्यप्रतिज्ञेवर कथन करीत आहे की, माझ्या पदामुळे या प्रकरणातील वस्तुस्थितीची मला माहिती आहे आणि वादी बँकेच्या वतीने व बँकेसाठी वादपत्रावर मी सही केली आहे. सदर वादपत्रातील परिच्छेदांमधील मजकूर व त्यातील विनंती ही माझ्या माहितीप्रमाणे व समजुतीप्रमाणे आणि बँकेच्या नोंदींप्रमाणे खरी व बरोबर आहे. ` +
            `कोणतीही महत्त्वाची वस्तुस्थिती मी लपविलेली नाही आणि हे प्रतिज्ञापत्र माझ्या सूचनेप्रमाणे तयार केले आहे. म्हणून दिनांक ____ माहे ______________, ${input.year} रोजी ${placeMr(input.court.place)} येथे मी या प्रतिज्ञापत्रावर सही केली आहे.`,
        },
      ];

  const blocks: Block[] = [
    reviewLineMr(commercial ? "निवेदनाची" : "प्रतिज्ञापत्राची"),
    ...captionMr(input, { full: false }),
    ...body,
    { kind: "sign2", left: ["", "प्रतिज्ञापत्र करणाऱ्यांची ओळख मला आहे", "", "", "वादीचे वकील"], right: ["", "प्रतिज्ञापत्र करणार"] },
    { kind: "lines", align: "center", bold: true, lines: ["माझ्या समक्ष", "", "", "नोटरी"] },
  ];
  return {
    templateId: commercial ? "statement_of_truth.mr" : "affidavit.mr",
    language: "mr",
    version: 1,
    effectiveFrom: "2027-01-02",
    legalBasis: "Marathi rendering of the office's affidavit / statement of truth; wording pending the advocate's approval",
    title: "",
    meta: [],
    to: [],
    blocks: blocks.map(digitsMr),
    runningHeader: commercial ? "सत्यतेचे निवेदन" : "प्रतिज्ञापत्र",
    pageNumbers: true,
  };
}
