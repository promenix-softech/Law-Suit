import { maharashtraCourtFee } from "./courtFee";
import { rupees, type Paise } from "./money";

/**
 * State-specific rules. A court belongs to a state (ISO 3166-2:IN code); its court-fee law, and
 * later its e-filing format and language, follow from that. A state is only "configured" once
 * its rules are verified against the statute — until then we return nothing rather than guess.
 */

export const STATE_NAMES = {
  AN: "Andaman and Nicobar Islands",
  AP: "Andhra Pradesh",
  AR: "Arunachal Pradesh",
  AS: "Assam",
  BR: "Bihar",
  CH: "Chandigarh",
  CG: "Chhattisgarh",
  DH: "Dadra and Nagar Haveli and Daman and Diu",
  DL: "Delhi",
  GA: "Goa",
  GJ: "Gujarat",
  HP: "Himachal Pradesh",
  HR: "Haryana",
  JH: "Jharkhand",
  JK: "Jammu and Kashmir",
  KA: "Karnataka",
  KL: "Kerala",
  LA: "Ladakh",
  LD: "Lakshadweep",
  MH: "Maharashtra",
  ML: "Meghalaya",
  MN: "Manipur",
  MP: "Madhya Pradesh",
  MZ: "Mizoram",
  NL: "Nagaland",
  OD: "Odisha",
  PB: "Punjab",
  PY: "Puducherry",
  RJ: "Rajasthan",
  SK: "Sikkim",
  TS: "Telangana",
  TN: "Tamil Nadu",
  TR: "Tripura",
  UP: "Uttar Pradesh",
  UK: "Uttarakhand",
  WB: "West Bengal",
} as const;

export type StateCode = keyof typeof STATE_NAMES;

export const isStateCode = (v: unknown): v is StateCode => typeof v === "string" && v in STATE_NAMES;
export const stateName = (code: StateCode) => STATE_NAMES[code];

export interface CourtFeeResult {
  /** null when it cannot be computed safely. */
  feePaise: Paise | null;
  /** The statute the fee is paid under; null when the state is not configured. */
  act: string | null;
  /** Why there is no fee, for the UI. */
  note: string | null;
}

/** Court fee on a money suit in a civil/commercial court of the given state. */
export function courtFeeFor(state: StateCode, claimPaise: Paise): CourtFeeResult {
  if (state === "MH") {
    const act = "Maharashtra Court-fees Act, 1959";
    if (claimPaise <= 0) return { feePaise: null, act, note: "Enter the claim amount first" };
    return { feePaise: maharashtraCourtFee(claimPaise), act, note: null };
  }
  return {
    feePaise: null,
    act: null,
    note: `Not supported: court fee for ${stateName(state)}. Work it out from that State's own schedule [[LEGAL_REVIEW]]`,
  };
}

export interface VakalatnamaStamps {
  /** Advocates' welfare fund stamp: affixed by the advocate, never charged to the client. */
  welfarePaise: Paise;
  courtFeePaise: Paise;
}

/**
 * Stamps on a vakalatnama filed in a court below the High Court; null where the State's amounts
 * are not verified.
 * Maharashtra: welfare stamp ₹20 — Maharashtra Advocates Welfare Fund Act, 1981, s. 18(1) (Mah. 46
 * of 2015, from 1 May 2016), affixed under s. 19(1); s. 19(2) bars recovering it from the client.
 * Court-fee stamp ₹10 — Maharashtra Court-fees Act, Sch. II Art. 12(a).
 */
export function vakalatnamaStamps(state: StateCode): VakalatnamaStamps | null {
  return state === "MH" ? { welfarePaise: rupees(20), courtFeePaise: rupees(10) } : null;
}
