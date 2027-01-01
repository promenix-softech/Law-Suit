import { DRT_MIN_DEBT } from "./drtFee";
import { assertPaise, rupees, type Paise } from "./money";

/** Commercial Courts Act: specified value threshold (principal + interest to filing). */
export const COMMERCIAL_SPECIFIED_VALUE: Paise = rupees(3_00_000);

export interface CommercialCheckInput {
  /** Principal plus interest computed up to the filing date. */
  specifiedValuePaise: Paise;
  /** Bank/financier lending is a "commercial dispute" under Sec 2(1)(c)(i). */
  lenderIsBank: boolean;
  /** Urgent interim relief sought — the only exemption from Sec 12A mediation. */
  urgentInterimRelief?: boolean;
}

export interface CommercialCheckResult {
  isCommercial: boolean;
  needs12A: boolean;
  needsStatementOfTruth: boolean;
}

export function commercialCheck(input: CommercialCheckInput): CommercialCheckResult {
  assertPaise(input.specifiedValuePaise, "specifiedValuePaise");
  // A bank debt at the DRT limit or above is the Tribunal's alone (RDB Act s.18; Commercial Courts Act s.11).
  const isCommercial =
    input.lenderIsBank && input.specifiedValuePaise >= COMMERCIAL_SPECIFIED_VALUE && input.specifiedValuePaise < DRT_MIN_DEBT;
  return {
    isCommercial,
    needs12A: isCommercial && !input.urgentInterimRelief,
    needsStatementOfTruth: isCommercial,
  };
}

/**
 * How the office files bank-recovery suits — an office setting, chosen by its admin.
 * "summary_suit": by Order XXXVII summary procedure; "commercial": as regular commercial suits.
 * From ₹3 lakh the setting picks only the procedure. Order XXXVII is no way round Section 12A
 * mediation (the suit in Patil Automation v. Rakheja, SC 17.08.2022, was itself a commercial suit
 * under Order XXXVII), so leaving the Commercial Courts Act is never the setting's choice: only the
 * advocate can record it on the case, with a reason (SuitRouteDecision "summary_civil").
 */
export type BankClaimForum = "summary_suit" | "commercial";
export type SuitKind = "ordinary" | "summary_o37" | "commercial";

/**
 * The advocate's recorded choice for a bank claim of ₹3 lakh or more (below the DRT limit):
 * - "commercial": regular commercial suit, Sec 12A mediation first;
 * - "commercial_summary": Order XXXVII suit filed as a commercial suit, Sec 12A mediation first;
 * - "summary_civil": Order XXXVII suit in the civil court without mediation, because in the
 *   advocate's opinion this is not a commercial dispute. Unsettled for personal, home and vehicle
 *   loans; the plaint may be returned or rejected. Needs a written reason.
 */
export const SUIT_ROUTE_DECISIONS = ["commercial", "commercial_summary", "summary_civil"] as const;
export type SuitRouteDecision = (typeof SUIT_ROUTE_DECISIONS)[number];

export interface SuitRoute {
  suitType: SuitKind;
  isCommercial: boolean;
  needs12A: boolean;
  /** The advocate still has to choose the route; until then the case is treated as commercial. */
  decisionPending: boolean;
}

/** The route of a case: the advocate's decision where there is one, else the office's setting on the safe side. */
export function suitRoute(
  check: CommercialCheckResult,
  forum: BankClaimForum,
  current: SuitKind | null,
  decision: SuitRouteDecision | null = null,
): SuitRoute {
  if (!check.isCommercial) {
    const suitType =
      forum === "commercial" ? (current === "commercial" || current == null ? "ordinary" : current) : current === "ordinary" ? "ordinary" : "summary_o37";
    return { suitType, isCommercial: false, needs12A: false, decisionPending: false };
  }
  if (decision === "summary_civil") return { suitType: "summary_o37", isCommercial: false, needs12A: false, decisionPending: false };
  const summary = decision ? decision === "commercial_summary" : forum === "summary_suit";
  return {
    suitType: summary ? "summary_o37" : "commercial",
    isCommercial: true,
    needs12A: check.needs12A,
    decisionPending: decision == null && forum === "summary_suit",
  };
}
