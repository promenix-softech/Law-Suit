import { describe, expect, it } from "vitest";
import {
  calculateInterest,
  canTransition,
  commercialCheck,
  suitRoute,
  drtFee,
  efilingFileName,
  EFILING_MAX_FILENAME,
  formatINR,
  formatRs,
  particularsOfClaim,
  maharashtraCourtFee,
  rupees,
} from "./index";

describe("maharashtraCourtFee", () => {
  it.each([
    [1_00_000, 6_430],
    [2_00_000, 8_430],
    [3_00_000, 10_430],
    [5_00_000, 14_430],
    [10_00_000, 24_430],
    [11_00_000, 26_430],
    [12_00_000, 27_630],
    [15_00_000, 31_230],
    [20_00_000, 37_230],
  ])("₹%i → ₹%i", (amount, fee) => {
    expect(maharashtraCourtFee(rupees(amount))).toBe(rupees(fee));
  });

  it("charges both slabs for a claim above ₹11 lakh (synthetic claim incl. expenses)", () => {
    expect(maharashtraCourtFee(rupees(14_45_310))).toBe(rupees(31_230));
  });

  it("charges a full step for a part step", () => {
    expect(maharashtraCourtFee(rupees(1_00_001))).toBe(rupees(6_630));
    expect(maharashtraCourtFee(rupees(11_00_001))).toBe(rupees(27_630));
  });

  it("applies a configured cap", () => {
    expect(maharashtraCourtFee(rupees(20_00_000), { capPaise: rupees(30_000) })).toBe(rupees(30_000));
  });

  // Running fee at the end of each slab, and rows of the Act's own ready reckoner.
  it.each([
    [1, 200],
    [1_000, 200],
    [1_001, 212],
    [5_000, 680],
    [10_000, 1_430],
    [10_001, 1_505],
    [20_000, 2_930],
    [30_000, 3_930],
    [50_000, 4_930],
    [50_001, 5_080],
    [55_000, 5_080],
    [95_000, 6_280],
    [95_001, 6_430],
  ])("below ₹1 lakh: ₹%i → ₹%i", (amount, fee) => {
    expect(maharashtraCourtFee(rupees(amount))).toBe(rupees(fee));
  });

  it("stops at the statutory maximum of ₹3 lakh", () => {
    expect(maharashtraCourtFee(rupees(2_38_00_000))).toBe(rupees(2_98_830));
    expect(maharashtraCourtFee(rupees(2_38_00_001))).toBe(rupees(3_00_000));
    expect(maharashtraCourtFee(rupees(50_00_00_000))).toBe(rupees(3_00_000));
  });

  it("refuses a claim of nothing", () => {
    expect(() => maharashtraCourtFee(0)).toThrow(RangeError);
  });

  it("rejects non-integer paise", () => {
    expect(() => maharashtraCourtFee(1.5)).toThrow(RangeError);
  });
});

describe("commercialCheck", () => {
  it("bank claim ≥ ₹3 lakh is commercial and needs 12A", () => {
    expect(commercialCheck({ specifiedValuePaise: rupees(3_00_000), lenderIsBank: true })).toEqual({
      isCommercial: true,
      needs12A: true,
      needsStatementOfTruth: true,
    });
  });
  it("urgent interim relief skips 12A", () => {
    const r = commercialCheck({ specifiedValuePaise: rupees(5_00_000), lenderIsBank: true, urgentInterimRelief: true });
    expect(r.isCommercial).toBe(true);
    expect(r.needs12A).toBe(false);
  });
  it("a bank debt of ₹20 lakh or more is the DRT's: no commercial suit, no 12A, no route to decide", () => {
    const check = commercialCheck({ specifiedValuePaise: rupees(20_00_000), lenderIsBank: true });
    expect(check).toEqual({ isCommercial: false, needs12A: false, needsStatementOfTruth: false });
    expect(suitRoute(check, "summary_suit", null).decisionPending).toBe(false);
  });
  it("below threshold is an ordinary suit", () => {
    expect(commercialCheck({ specifiedValuePaise: rupees(2_99_999), lenderIsBank: true }).isCommercial).toBe(false);
  });
});

describe("drtFee", () => {
  it.each([
    [20_00_000, 22_000],
    [10_00_000, 12_000],
    [10_00_001, 13_000],
    [5_00_00_000, 1_50_000],
  ])("₹%i → ₹%i", (amount, fee) => {
    expect(drtFee(rupees(amount))).toBe(rupees(fee));
  });
});

describe("calculateInterest", () => {
  it("simple interest for one year", () => {
    const r = calculateInterest({
      principalPaise: rupees(1_00_000),
      rateBps: 1000,
      from: "2025-01-01",
      to: "2026-01-01",
      compounding: "simple",
    });
    expect(r.days).toBe(365);
    expect(r.interestPaise).toBe(rupees(10_000));
  });
  it("monthly compounding exceeds simple", () => {
    const r = calculateInterest({
      principalPaise: rupees(1_00_000),
      rateBps: 1200,
      from: "2025-01-01",
      to: "2026-01-01",
      compounding: "monthly",
    });
    expect(r.interestPaise).toBe(1_268_250); // 1,00,000 × (1.01^12 − 1) ≈ ₹12,682.50
  });
  it("rejects reversed dates", () => {
    expect(() =>
      calculateInterest({ principalPaise: 100, rateBps: 100, from: "2026-01-02", to: "2026-01-01", compounding: "simple" }),
    ).toThrow();
  });
});

describe("efilingFileName", () => {
  it("builds a compliant name", () => {
    expect(efilingFileName("CS/2026/0042", "plaint")).toBe("CS_2026_0042_PLAINT_01.pdf");
  });
  it("names the e-filing bundle", () => {
    expect(efilingFileName("CS/2026/0042", "bundle")).toBe("CS_2026_0042_BUNDLE_01.pdf");
  });
  it("never exceeds 45 chars and stays ASCII", () => {
    const name = efilingFileName("दावा SBI Pune Branch Special Civil Suit Number 2026 000123456", "statement_of_truth", 12);
    expect(name.length).toBeLessThanOrEqual(EFILING_MAX_FILENAME);
    expect(name).toMatch(/^[A-Z0-9_-]+_SOT_12\.pdf$/);
  });
});

describe("formatINR", () => {
  it("uses Indian grouping", () => {
    expect(formatINR(rupees(24_430))).toBe("₹24,430.00");
    expect(formatINR(rupees(12_34_567.5))).toBe("₹12,34,567.50");
  });
});

describe("suitRoute (office forum setting)", () => {
  const big = commercialCheck({ specifiedValuePaise: rupees(11_77_480), lenderIsBank: true });
  const small = commercialCheck({ specifiedValuePaise: rupees(2_00_000), lenderIsBank: true });
  const urgent = commercialCheck({ specifiedValuePaise: rupees(11_77_480), lenderIsBank: true, urgentInterimRelief: true });

  it("summary_suit from ₹3 lakh: Order XXXVII, but commercial with 12A until the advocate decides", () => {
    const r = { suitType: "summary_o37", isCommercial: true, needs12A: true, decisionPending: true };
    expect(suitRoute(big, "summary_suit", null)).toEqual(r);
    expect(suitRoute(big, "summary_suit", "ordinary")).toEqual(r);
    expect(suitRoute(urgent, "summary_suit", null).needs12A).toBe(false);
  });
  it("summary_suit below ₹3 lakh: a plain summary suit, nothing to decide", () => {
    expect(suitRoute(small, "summary_suit", null)).toEqual({ suitType: "summary_o37", isCommercial: false, needs12A: false, decisionPending: false });
    expect(suitRoute(small, "summary_suit", "ordinary").suitType).toBe("ordinary");
    expect(suitRoute(small, "summary_suit", null, "commercial").isCommercial).toBe(false);
  });
  it("commercial: ₹3 lakh and above is a commercial suit with 12A; below keeps the drafter's choice", () => {
    expect(suitRoute(big, "commercial", "summary_o37")).toEqual({ suitType: "commercial", isCommercial: true, needs12A: true, decisionPending: false });
    expect(suitRoute(small, "commercial", "summary_o37").suitType).toBe("summary_o37");
    expect(suitRoute(small, "commercial", "commercial").suitType).toBe("ordinary");
  });
  it("the advocate's decision wins over the setting; only it can drop 12A", () => {
    for (const forum of ["summary_suit", "commercial"] as const) {
      expect(suitRoute(big, forum, null, "commercial")).toEqual({ suitType: "commercial", isCommercial: true, needs12A: true, decisionPending: false });
      expect(suitRoute(big, forum, null, "commercial_summary")).toEqual({ suitType: "summary_o37", isCommercial: true, needs12A: true, decisionPending: false });
      expect(suitRoute(big, forum, null, "summary_civil")).toEqual({ suitType: "summary_o37", isCommercial: false, needs12A: false, decisionPending: false });
    }
  });
});

describe("formatRs (pleading style)", () => {
  it("prints whole rupees as Rs. x/-", () => {
    expect(formatRs(rupees(14_45_310))).toBe("Rs. 14,45,310/-");
    expect(formatRs(rupees(25_000))).toBe("Rs. 25,000/-");
    expect(formatRs(0)).toBe("Rs. 0/-");
  });
  it("keeps paise when present", () => {
    expect(formatRs(rupees(1_234.5))).toBe("Rs. 1,234.50/-");
  });
});

describe("particularsOfClaim", () => {
  it("adds principal + interest, penal interest and expenses in code", () => {
    const p = particularsOfClaim({ principalInterestPaise: rupees(14_25_310), penalInterestPaise: 0, expensesPaise: rupees(20_000) });
    expect(p.totalPaise).toBe(rupees(14_45_310));
  });
  it("lets penal interest be decided later: total without it, marked pending", () => {
    const p = particularsOfClaim({ principalInterestPaise: rupees(14_25_310), penalInterestPaise: null, expensesPaise: rupees(20_000) });
    expect(p.totalPaise).toBe(rupees(14_45_310));
    expect(p.penalPending).toBe(true);
    expect(particularsOfClaim({ principalInterestPaise: 1, penalInterestPaise: 0, expensesPaise: 0 }).penalPending).toBe(false);
  });
  it("rejects negative or fractional parts", () => {
    expect(() => particularsOfClaim({ principalInterestPaise: -1, penalInterestPaise: 0, expensesPaise: 0 })).toThrow(RangeError);
  });
});

describe("canTransition", () => {
  it("blocks skipping 12A mediation when needed", () => {
    expect(canTransition("notice_sent", "drafting")).toBe(true);
    expect(canTransition("notice_sent", "drafting", { needs12A: true })).toBe(false);
    expect(canTransition("notice_sent", "mediation_12a", { needs12A: true })).toBe(true);
  });
  it("approval can return to drafting", () => {
    expect(canTransition("in_approval", "drafting")).toBe(true);
    expect(canTransition("drafting", "filed")).toBe(false);
  });
  it("an approved plaint can be reopened until it goes to the notary", () => {
    expect(canTransition("approved", "drafting")).toBe(true);
    expect(canTransition("notary_stamp", "drafting")).toBe(false);
    expect(canTransition("filed", "drafting")).toBe(false);
  });
});
