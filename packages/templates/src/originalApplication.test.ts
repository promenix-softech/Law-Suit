import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderDocx } from "./docx";
import { toPlainText } from "./model";
import { buildDrtInterimApplication, buildOriginalApplication } from "./originalApplication";
import { drtFixture } from "./testFixtures";

const golden = (name: string) => readFileSync(new URL(`./__golden__/${name}`, import.meta.url), "utf8");

describe("buildOriginalApplication", () => {
  const text = toPlainText(buildOriginalApplication(drtFixture));

  it("matches the golden text", () => {
    expect(text).toBe(golden("drt_original_application.en.txt"));
  });

  it("follows Form I: items 1, 2, 3, 3A, 4 to 11 in order, no Parts", () => {
    const at = ["1. Particulars of the applicant", "2. Particulars of the defendants", "3. Jurisdiction", "3A. Details of debt and assets", "4. Limitation", "5. Facts of the case", "6. Relief(s) sought", "7. Interim order", "8. Matter not pending", "9. Particulars of bank draft", "10. Details of documents", "11. List of enclosures", "VERIFICATION"].map((s) => text.indexOf(`\n${s}`));
    expect(at.every((x) => x > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(text).not.toMatch(/^PART I/m);
  });

  it("numbers the facts in the order they are printed", () => {
    const nums = [...text.matchAll(/^5\.(\d+) /gm)].map((m) => Number(m[1]));
    expect(nums).toEqual([1, 2, 3, 4]);
  });

  it("states the fee computed in code and the debt in words", () => {
    expect(text).toContain("Application fee of ₹28,000.00");
    expect(text).toContain("₹25,40,000.00 (Rupees Twenty-Five Lakh Forty Thousand Only)");
  });

  it("pleads every facility, with the certificate's Act by filing date", () => {
    const two = toPlainText(buildOriginalApplication({ ...drtFixture, facilities: [...drtFixture.facilities, { ...drtFixture.facilities[0]!, facilityType: "Cash Credit", accountNo: "XXXXXX9911" }] }));
    expect(two).toContain("At the further request of the Defendants, the Applicant sanctioned a Cash Credit");
    expect(two).toContain("XXXXXX4021 and XXXXXX9911");
    expect(two).toContain("Bankers' Books Evidence Act, 2026");
  });

  it("marks what only the advocate or the bank can supply, and never relies on the omitted s.19(12)", () => {
    for (const s of ["Section 19(3A) requires items", "Give the dates that show it", "(i) Nature of the interim order"]) expect(text).toContain(`[[LEGAL_REVIEW]] ${s}`);
    expect(text).toContain("Section 19(12) no longer exists");
  });

  it("carries the affidavit s.19(10A) requires, and the DRT layout", async () => {
    expect(text).toContain("(Section 19(10A) of the Recovery of Debts and Bankruptcy Act, 1993)");
    const model = buildOriginalApplication(drtFixture);
    expect(model.layout).toBe("drt");
    expect((await renderDocx(model)).subarray(0, 2).toString()).toBe("PK");
  });
});

describe("buildDrtInterimApplication", () => {
  const t = toPlainText(buildDrtInterimApplication(drtFixture));
  it("matches the golden text", () => {
    expect(t).toBe(golden("drt_interim_application.en.txt"));
  });
  it("is under s.19(13), with the property table and the ₹250 fee", () => {
    expect(t).toContain("APPLICATION UNDER SECTION 19(13)");
    expect(t).toContain("Estimated value");
    expect(t).toContain("₹250.00");
  });
});
