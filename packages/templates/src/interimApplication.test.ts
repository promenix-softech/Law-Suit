import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildInterimApplication } from "./interimApplication";
import { toPlainText } from "./model";
import { interimFixture } from "./testFixtures";

describe("buildInterimApplication", () => {
  const t = toPlainText(buildInterimApplication(interimFixture));

  it("matches the golden text", () => {
    expect(t).toBe(readFileSync(new URL("./__golden__/interim_application.en.txt", import.meta.url), "utf8"));
  });

  it("is filed in the commercial suit and cites the claim from code", () => {
    expect(t).toContain("INTERIM APPLICATION NO. __________/2026");
    expect(t).toContain("COMMERCIAL SUIT NO. __________/2026");
    expect(t).toContain("₹8,90,000.00");
  });

  it("asks for what Order XXXVIII Rule 5 needs, and gives the Order XXXIX Rule 3 undertaking in its present words", () => {
    expect(t).toContain("Estimated value");
    expect(t).toContain("speed post with registration");
    expect(t).not.toContain("registered post");
  });

  it("leaves urgency, prima facie case and balance of convenience to the advocate", () => {
    for (const gap of ["Facts showing that", "Prima facie case", "Balance of convenience"]) {
      expect(t).toMatch(new RegExp(`\\[\\[LEGAL_REVIEW\\]\\] \\d+\\. ${gap}`));
    }
  });

  it("works for a commercial summary suit and refuses a non-commercial one", () => {
    expect(toPlainText(buildInterimApplication({ ...interimFixture, suitType: "summary_o37", commercial: true }))).toContain("COMMERCIAL SUMMARY SUIT NO.");
    expect(() => buildInterimApplication({ ...interimFixture, suitType: "summary_o37" })).toThrow();
    expect(() => buildInterimApplication({ ...interimFixture, suitType: "ordinary" })).toThrow();
  });
});
