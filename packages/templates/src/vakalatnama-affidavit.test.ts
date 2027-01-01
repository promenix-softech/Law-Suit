import { readFileSync } from "node:fs";
import { vakalatnamaStamps } from "@civil-suits/domain";
import { describe, expect, it } from "vitest";
import { buildAffidavit } from "./affidavit";
import { toPlainText } from "./model";
import { captionFixture as base, officeFixture } from "./testFixtures";
import { buildVakalatnama } from "./vakalatnama";

const golden = (name: string) => readFileSync(new URL(`./__golden__/${name}`, import.meta.url), "utf8");

describe("buildVakalatnama (office format)", () => {
  it("matches the golden text", () => {
    expect(toPlainText(buildVakalatnama({ ...base, office: officeFixture, stamps: vakalatnamaStamps("MH") }))).toBe(golden("vakalatnama.en.txt"));
  });

  it("prints stamp amounts only where the State's are verified", () => {
    expect(toPlainText(buildVakalatnama({ ...base, stamps: vakalatnamaStamps("MH") }))).toContain("Welfare Fund stamp (Rs. 20/-) and court-fee stamp (Rs. 10/-)");
    expect(toPlainText(buildVakalatnama({ ...base, stamps: vakalatnamaStamps("GJ") }))).not.toContain("Rs.");
  });

  it("appoints the firm and its advocates and prints the firm block", () => {
    const t = toPlainText(buildVakalatnama({ ...base, office: officeFixture }));
    expect(t).toContain("hereby appoint and authorise DEMO LEGAL ASSOCIATES, ADV. A. DEMO and ADV. B. SAMPLE to act, appear and plead");
    expect(t).toContain("ADVOCATE CODE – 00000");
    expect(t).toContain("(SANAD NO: MAH/0000/2020)");
    expect(t).toContain(">> Exhibit No. ______");
  });

  it("prints blanks when the office profile is not set", () => {
    const t = toPlainText(buildVakalatnama(base));
    expect(t).toContain("appoint and authorise __________ to act");
    expect(t).toContain("OFFICE: __________");
  });

  it("uses the short caption (no addresses, no officer)", () => {
    const t = toPlainText(buildVakalatnama(base));
    expect(t).not.toContain("Fake Industrial Estate");
    expect(t).not.toContain("AGE:");
  });
});

describe("buildAffidavit (office format)", () => {
  it("matches the golden text (affidavit in support of plaint)", () => {
    expect(toPlainText(buildAffidavit(base))).toBe(golden("affidavit.en.txt"));
  });

  it("is sworn by the officer for the Plaintiff (not 'Applicant') with the AFFIDAVIT page header", () => {
    const d = buildAffidavit(base);
    expect(d.runningHeader).toBe("AFFIDAVIT");
    const t = toPlainText(d);
    expect(t).toContain("I, NEHA DEMO DESHMUKH, Age: 39 years, Occupation: Service, Senior Manager of the Plaintiff Bank");
    expect(t).toContain("Adv. for Plaintiff");
    expect(t).not.toContain("Applicant");
  });

  it("is the prescribed statement of truth for commercial suits of either procedure", () => {
    const d = buildAffidavit({ ...base, suitType: "commercial" });
    expect(d.templateId).toBe("statement_of_truth.en");
    expect(toPlainText(d)).toBe(golden("statement_of_truth.en.txt"));
    expect(buildAffidavit({ ...base, commercial: true }).templateId).toBe("statement_of_truth.en");
  });

  it("requires a defendant", () => {
    expect(() => buildAffidavit({ ...base, defendants: [] })).toThrow();
  });
});
