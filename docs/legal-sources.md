# Legal sources

Where each rule and form in the code comes from, read on 1-2 January 2027. "Seen" means the page itself was read; "extract" means a reading tool's extract of the page; "secondary" means a non-official copy. None of this is legal approval: an advocate confirms every draft.

| Point | In code | Source | How read |
|---|---|---|---|
| Bankers' Books Evidence Act, 2026 (No. 15 of 2026): certificate forms, s.3, s.16 | `templates/bankersBooks.ts` | Gazette of India, Extraordinary, Pt II s.1, No. 30, 13 Aug 2026: https://financialservices.gov.in/sites/default/files/Act-Policies/2026-11/Bankers-Books-Evidence-Act--2026.pdf | Seen, all 10 pages |
| In force from 1 Oct 2026 | `BBE_2026_FROM` | https://www.pib.gov.in/PressReleseDetailm.aspx?PRID=2317151&lang=1&reg=3 (S.O. 5041(E), 10 Sep 2026: number from a non-official copy) | Extract |
| Maharashtra court fee, Sch. I Art. 1, and maximum | `domain/courtFee.ts` | https://cdnbbsr.s3waas.gov.in/s36a4cbdaedcbda0fa8ddc7ea32073c475/uploads/2025/02/20250210836169435.pdf pp. 24-25 | Seen |
| 2018 scale not in force | not used | Mah. X of 2018: https://bombayhighcourt.gov.in/bhc/libweb/legislation/acts/Stateact/2018acts/2018.10.pdf ; Bombay HC 2026:BHC-AS:35070, para 11 | Extract. Check the Gazette again before each release |
| Welfare stamp Rs. 20, not recoverable from the client | `vakalatnamaStamps()` | Maharashtra Advocates Welfare Fund Act 1981 ss.18-19 (as on 30 May 2024): https://cdnbbsr.s3waas.gov.in/s36a4cbdaedcbda0fa8ddc7ea32073c475/uploads/2025/02/202502031115926726.pdf | Extract |
| Court-fee stamp on vakalatnama Rs. 10 | `vakalatnamaStamps()` | Maharashtra Court-fees Act, Sch. II Art. 12(a), same copy as above | Extract |
| DRT Form I, fee table (r.7), rules 4 and 8 | `templates/originalApplication.ts`, `domain/drtFee.ts` | https://ibclaw.in/drt-procedure-rules-1993/ | Secondary; compare with the bench's copy |
| RDB Act s.19(3A), (10A), (13), (16), (18); s.19(12) omitted | same | Act 44 of 2016 (gazette copy on prsindia.org) for most; https://ibclaw.in/section-19-application-to-the-tribunal/ for the rest | Seen / secondary |
| DRT limit Rs. 20 lakh, S.O. 4312(E), 6 Sep 2018 | `DRT_MIN_DEBT` | https://taxguru.in/corporate-law/monetary-limit-raised-filing-application-debts-recovery-tribunals.html | Secondary |
| DRT Regulations, 2024 (index, layout), bench by bench | advocate's note only | Unofficial copy; which Maharashtra benches have notified them was not found | Secondary |
| Statement of Truth; Section 12A; Order VI r.15A | `templates/statementOfTruth.ts`, `domain/commercial.ts` | https://cdnbbsr.s3waas.gov.in/s32e45f93088c7db59767efef516b306aa/uploads/2025/04/202504091204980039.pdf | Seen, print errors corrected against a secondary copy |
| Order XXXVIII r.5; Order XXXIX rr.1-3 ("speed post with registration") | `templates/interimApplication.ts` | India Code CPC as on 10 Jan 2026 | Seen |
| Order XXXVII does not avoid Section 12A | `suitRoute()` | Patil Automation v. Rakheja Engineers, SC, 17.08.2022 (suit was itself under Order XXXVII, para 3); Dhanbad Fuels v. Union of India, 2025 INSC 696, paras 62-63 | Extract |
| Urgent relief must be real | advocate's note | Yamini Manohar v. T.K.D. Keerthi, SC, 13.10.2023 | Extract |
| Commercial suit filed in the civil court is returned, not transferred | screen note | AJ Organica v. State of Maharashtra, Bom HC, 10.03.2025 | Summary only |

## Not settled
- Whether a bank's personal, home or vehicle loan is a "commercial dispute": no Supreme Court or Bombay High Court ruling was found.
- Whether a suit pending on 1 Oct 2026 continues under the 1891 Act (s.16(2)(e) of the 2026 Act).
- Money limits and places of the commercial courts in each Maharashtra district: the notifications were not found.
