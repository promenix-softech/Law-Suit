import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bankersBooksAct, buildBbeCertificate } from "./bankersBooks";
import { toPlainText } from "./model";
import { plaintFixture } from "./testFixtures";

const golden = (name: string) => readFileSync(new URL(`./__golden__/${name}`, import.meta.url), "utf8");
const input = { ...plaintFixture, place: "Nashik", issueDate: "2026-10-26" };

describe("bankersBooksAct", () => {
  it("changes over on 1 October 2026", () => {
    expect(bankersBooksAct("2026-09-30")).toBe("Bankers' Books Evidence Act, 1891");
    expect(bankersBooksAct("2026-10-01")).toBe("Bankers' Books Evidence Act, 2026");
  });
});

describe("buildBbeCertificate", () => {
  const t = toPlainText(buildBbeCertificate(input));

  it("prints the Second Schedule form for computer records, statements (a) to (j)", () => {
    expect(t).toBe(golden("bbe_certificate.en.txt"));
    expect(t).toContain("[See section 3(2) of the Bankers' Books Evidence Act, 2026]");
    for (const mark of "abcdefghij") expect(t).toMatch(new RegExp(`^${mark}\\) `, "m"));
    expect(t).not.toMatch(/^k\) /m);
  });

  it("names the account above the form and asks for the officer's name, signature and designation", () => {
    expect(t).toContain("M/S DEMO AGRO TRADERS through its Partner KIRAN TEST PAWAR, Loan A/c No. XXXXXX0041 and XXXXXX0087");
    expect(t).toContain("(Full name and signature)");
    expect(t).toContain("Official Designation");
  });

  it("prints the First Schedule form for paper ledgers", () => {
    const p = toPlainText(buildBbeCertificate({ ...input, recordForm: "physical" }));
    expect(p).toBe(golden("bbe_certificate.physical.en.txt"));
    expect(p).toContain("[See section 3(1)");
    expect(p).toMatch(/^d\) /m);
    expect(p).not.toMatch(/^e\) /m);
  });

  it("never cites the repealed Act, and keeps the advocate's mark", () => {
    expect(t).not.toContain("1891");
    expect(t).toContain("[[LEGAL_REVIEW]]");
  });

  it("refuses a date before the Act came into force", () => {
    expect(() => buildBbeCertificate({ ...input, issueDate: "2026-09-30" })).toThrow(RangeError);
  });
});
