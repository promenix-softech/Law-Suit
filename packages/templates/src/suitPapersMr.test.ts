import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { particularsOfClaim, rupees, vakalatnamaStamps } from "@civil-suits/domain";
import { O37_INSCRIPTION } from "./caption";
import { renderDocx } from "./docx";
import { courtLineMr, placeMr } from "./marathi";
import { LEGAL_REVIEW, toPlainText, type DocModel } from "./model";
import { buildPlaint, type PlaintInput } from "./plaint";
import { buildPlaintMr } from "./plaintMr";
import { captionFixture, officeFixture, plaintFixture } from "./testFixtures";
import { buildAffidavitMr, buildVakalatnamaMr } from "./vakalatnamaAffidavitMr";

const golden = (name: string) => readFileSync(new URL(`./__golden__/${name}`, import.meta.url), "utf8");
const plaint = (over: Partial<PlaintInput> = {}) => toPlainText(buildPlaintMr({ ...plaintFixture, ...over }));
const numbered = (d: DocModel) => d.blocks.flatMap((b) => (b.kind === "para" && /^[0-9०-९]+\. /.test(b.text) ? [b] : []));
const papers: [string, DocModel][] = [
  ["plaint.summary_o37.mr.txt", buildPlaintMr(plaintFixture)],
  ["vakalatnama.mr.txt", buildVakalatnamaMr({ ...captionFixture, office: officeFixture, stamps: vakalatnamaStamps("MH") })],
  ["affidavit.mr.txt", buildAffidavitMr(captionFixture)],
];

describe("Marathi suit papers", () => {
  it.each(papers)("%s matches the golden text", (name, d) => {
    expect(toPlainText(d)).toBe(golden(name));
  });

  it.each(papers)("%s opens with the review line until an advocate approves the wording", (_, d) => {
    expect(d.blocks[0]).toMatchObject({ kind: "para", legalReview: true });
    expect(toPlainText(d).split("\n").find((l) => l.startsWith(LEGAL_REVIEW))).toContain("वकिलांनी तपासून मंजूर करायची आहे");
  });

  it.each(papers)("%s prints only Devanagari digits, except the prescribed Order XXXVII line and the e-mail", (_, d) => {
    const lines = toPlainText(d).split("\n").filter((l) => l !== O37_INSCRIPTION && !l.startsWith("ई-मेल:"));
    expect(lines.filter((l) => /[0-9]/.test(l))).toEqual([]);
  });

  it.each(papers)("%s renders as DOCX", async (_, d) => {
    expect((await renderDocx(d)).subarray(0, 2).toString()).toBe("PK");
  });
});

describe("buildPlaintMr", () => {
  it("has the same numbered paragraphs as the English plaint, for every kind of suit", () => {
    const variants: Partial<PlaintInput>[] = [
      {},
      { suitType: "ordinary", notice: null },
      { suitType: "commercial", mediation: { reportDate: "2026-10-10", outcome: "failed" } },
      { suitType: "commercial", urgentInterimRelief: true },
      { suitType: "commercial" },
      { commercial: true, mediation: { reportDate: "2026-10-10", outcome: "failed" } },
      { commercial: true },
      { facilities: [plaintFixture.facilities[0]!], defendants: [plaintFixture.defendants[0]!] },
    ];
    for (const v of variants) {
      const input = { ...plaintFixture, ...v };
      expect(numbered(buildPlaintMr(input)).length).toBe(numbered(buildPlaint(input)).length);
    }
  });

  it("carries the computed claim, court fee, dates and accounts of the English plaint", () => {
    const t = plaint();
    expect(t).toContain("रु. ११,७७,४८०/- (अक्षरी रुपये अकरा लाख सत्त्याहत्तर हजार चारशे ऐंशी फक्त)");
    expect(t).toContain("आवश्यक न्यायालय शुल्क रु. २७,६३०/-");
    expect(t).toContain("XXXXXX००४१ व XXXXXX००८७");
    expect(t).toContain("दिनांक ३१.०१.२०२६");
    expect(t).toContain("वर परिच्छेद ९ मध्ये");
    expect(t).toContain("परिच्छेद १ ते १५");
  });

  it("keeps the Order XXXVII inscription and averment only for a summary suit", () => {
    expect(plaint()).toContain(O37_INSCRIPTION);
    expect(plaint()).toContain("आदेश ३७ च्या कक्षेत न येणारी कोणतीही मागणी");
    expect(plaint({ suitType: "ordinary" })).not.toContain("आदेश ३७");
  });

  it("flags every paragraph that names an Act", () => {
    for (const input of [plaintFixture, { ...plaintFixture, suitType: "commercial" as const, mediation: { reportDate: "2026-10-10", outcome: "non_starter" as const } }]) {
      const named = buildPlaintMr(input).blocks.filter((b) => b.kind === "para" && /अधिनियम| Act,|संहिता/.test(b.text));
      expect(named.length).toBeGreaterThan(1);
      expect(named.every((b) => b.kind === "para" && b.legalReview)).toBe(true);
    }
  });

  it("names the bank-records Act in force on the filing date, flagged for the advocate", () => {
    expect(plaint()).toContain("Bankers' Books Evidence Act, २०२६");
    expect(plaint()).not.toMatch(/1891|१८९१/);
  });

  it("keeps Section 12A and the statement of truth in a commercial summary suit, as in English", () => {
    const input = { ...plaintFixture, commercial: true, mediation: { reportDate: "2026-10-10", outcome: "failed" as const } };
    const d = buildPlaintMr(input);
    const t = toPlainText(d);
    expect(d.templateId).toBe("plaint.commercial_summary.mr");
    expect(t).toContain("वाणिज्यिक संक्षिप्त दावा");
    expect(t).toContain("कलम १२-अ अन्वये दावापूर्व मध्यस्थीसाठी अर्ज केला होता");
    expect(t).toContain(O37_INSCRIPTION);
    expect(t).toContain("सत्यतेच्या निवेदनाने (Statement of Truth)");
    expect(t).not.toContain("सत्यापन करीत आहे की");
    expect(buildAffidavitMr({ ...captionFixture, commercial: true }).templateId).toBe("statement_of_truth.mr");
  });

  it("says so when penal interest is not decided or a document list is missing", () => {
    const t = plaint({
      claim: particularsOfClaim({ principalInterestPaise: rupees(5_00_000), penalInterestPaise: null, expensesPaise: 0 }),
      facilities: [{ ...plaintFixture.facilities[0]!, documents: [] }],
    });
    expect(t).toContain("ब | दंड व्याज | अजून ठरावयाचे आहे");
    expect(t).toContain("यादी कर्ज फाईलवरून भरावी");
  });

  it("does not claim liability 'jointly' for a single defendant", () => {
    const t = plaint({ defendants: [plaintFixture.defendants[0]!] });
    expect(t).not.toContain("संयुक्तपणे");
    expect(t).not.toContain("प्रतिवादी क्र.");
  });

  it("prints Marathi names where a person typed them, records as they are elsewhere", () => {
    const [first, ...rest] = plaintFixture.defendants;
    const t = plaint({ defendants: [{ ...first!, nameMr: "मे. नमुना ॲग्रो ट्रेडर्स" }, ...rest] });
    expect(t).toContain("१. मे. नमुना ॲग्रो ट्रेडर्स");
    expect(t).toContain("२. KIRAN TEST PAWAR (जामीनदार)");
  });

  it("refuses a suit without a facility or a defendant", () => {
    expect(() => buildPlaintMr({ ...plaintFixture, facilities: [] })).toThrow();
    expect(() => buildPlaintMr({ ...plaintFixture, defendants: [] })).toThrow();
  });
});

describe("vakalatnama, affidavit and caption in Marathi", () => {
  it("prints the stamp amounts where the State's are verified", () => {
    const d = buildVakalatnamaMr({ ...captionFixture, office: officeFixture, stamps: { welfarePaise: 2000, courtFeePaise: 1000 } });
    expect(d.blocks.at(-1)).toMatchObject({ note: expect.stringContaining("रु. २०/-") });
  });

  it("leaves blanks for an office that has no profile", () => {
    expect(toPlainText(buildVakalatnamaMr(captionFixture))).toContain("कार्यालय: __________");
  });

  it("flags the prescribed declarations of a statement of truth instead of translating them", () => {
    const d = buildAffidavitMr({ ...captionFixture, suitType: "commercial" });
    expect(d.templateId).toBe("statement_of_truth.mr");
    expect(d.blocks.filter((b) => b.kind === "para" && b.legalReview)).toHaveLength(3);
  });

  it("names known courts and districts in Marathi and leaves the rest as recorded", () => {
    expect(courtLineMr({ name: "Civil Judge Junior Division", place: "Pune" })).toBe("मा. दिवाणी न्यायाधीश (कनिष्ठ स्तर), पुणे यांचे न्यायालयात, पुणे येथे");
    expect(courtLineMr({ name: "Small Causes Court", place: "Karad" })).toBe("Small Causes Court, Karad यांचे न्यायालयात, Karad येथे");
    expect(courtLineMr({ name: "x", place: "Pune", heading: "कार्यालयाचे स्वतःचे शीर्षक" })).toBe("कार्यालयाचे स्वतःचे शीर्षक");
    expect(placeMr("Nashik")).toBe("नाशिक");
  });
});
