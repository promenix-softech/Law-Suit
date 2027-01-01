import { describe, expect, it } from "vitest";
import { courtFeeFor, isStateCode, stateName, vakalatnamaStamps } from "./jurisdiction";
import { maharashtraCourtFee } from "./courtFee";
import { rupees } from "./money";

describe("states", () => {
  it("knows Indian state codes", () => {
    expect(stateName("MH")).toBe("Maharashtra");
    expect(stateName("MP")).toBe("Madhya Pradesh");
    expect(isStateCode("MP")).toBe(true);
    expect(isStateCode("XX")).toBe(false);
  });
});

describe("courtFeeFor", () => {
  it("uses the Maharashtra Court-fees Act in Maharashtra", () => {
    const r = courtFeeFor("MH", rupees(5_00_000));
    expect(r).toEqual({ feePaise: maharashtraCourtFee(rupees(5_00_000)), act: "Maharashtra Court-fees Act, 1959", note: null });
  });

  it("covers Maharashtra claims below ₹1 lakh too", () => {
    expect(courtFeeFor("MH", rupees(50_000)).feePaise).toBe(rupees(4_930));
    expect(courtFeeFor("MH", 0).feePaise).toBeNull();
  });

  it("refuses to compute for a state whose rules are not configured", () => {
    const r = courtFeeFor("MP", rupees(5_00_000));
    expect(r).toEqual({
      feePaise: null,
      act: null,
      note: "Not supported: court fee for Madhya Pradesh. Work it out from that State's own schedule [[LEGAL_REVIEW]]",
    });
  });
});

describe("vakalatnamaStamps", () => {
  it("gives Maharashtra's amounts and nothing for an unverified state", () => {
    expect(vakalatnamaStamps("MH")).toEqual({ welfarePaise: rupees(20), courtFeePaise: rupees(10) });
    expect(vakalatnamaStamps("GJ")).toBeNull();
  });
});
