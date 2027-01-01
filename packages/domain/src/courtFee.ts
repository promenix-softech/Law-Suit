import { assertPaise, rupees, type Paise } from "./money";

/**
 * Maharashtra Court-fees Act (XXXVI of 1959), Schedule I Article 1: fee on a plaint by the value
 * of the claim. Text read from the State's consolidated copy, printed pp. 24-25 (Article 1 as
 * substituted by Mah. 18 of 2002, s. 7):
 * https://cdnbbsr.s3waas.gov.in/s36a4cbdaedcbda0fa8ddc7ea32073c475/uploads/2025/02/20250210836169435.pdf
 *
 * NOT used: the higher scale of Mah. Act X of 2018 (₹10 lakh maximum). It starts only on a date
 * the State notifies, and Bombay HC 2026:BHC-AS:35070 (25 Aug 2026, para 11) records that it "is
 * yet to be notified". Once it is notified, add it as a second table chosen by filing date.
 *
 * No lower fee for Order XXXVII suits was found in the Act, so the full Article 1 fee applies.
 */
export interface CourtFeeOptions {
  /** Overrides the statutory maximum (₹3,00,000). */
  capPaise?: Paise;
}

/** Each row: from the previous row's limit up to `upTo`, `fee` for every `step` or part of it. */
const SLABS: readonly { upTo: number; step: number; fee: number }[] = [
  { upTo: 5_000, step: 100, fee: 12 },
  { upTo: 10_000, step: 100, fee: 15 },
  { upTo: 20_000, step: 500, fee: 75 },
  { upTo: 30_000, step: 1_000, fee: 100 },
  { upTo: 50_000, step: 2_000, fee: 100 },
  { upTo: 1_00_000, step: 5_000, fee: 150 },
  { upTo: 11_00_000, step: 10_000, fee: 200 },
  { upTo: Infinity, step: 1_00_000, fee: 1_200 },
];
const FIRST_LIMIT = 1_000;
const FIRST_FEE = rupees(200);

/** Proviso to Article 1: "the maximum fee leviable on the plaint ... shall be three lakh of rupees". */
export const MAHARASHTRA_MAX_COURT_FEE: Paise = rupees(3_00_000);

export function maharashtraCourtFee(amountPaise: Paise, opts: CourtFeeOptions = {}): Paise {
  assertPaise(amountPaise, "amountPaise");
  if (amountPaise <= 0) throw new RangeError("amountPaise must be more than zero");
  const cap = opts.capPaise ?? MAHARASHTRA_MAX_COURT_FEE;
  assertPaise(cap, "capPaise");

  let fee = FIRST_FEE;
  let from = rupees(FIRST_LIMIT);
  for (const s of SLABS) {
    if (amountPaise <= from) break;
    const to = s.upTo === Infinity ? amountPaise : Math.min(amountPaise, rupees(s.upTo));
    fee += Math.ceil((to - from) / rupees(s.step)) * rupees(s.fee);
    from = to;
  }
  return Math.min(fee, cap);
}
