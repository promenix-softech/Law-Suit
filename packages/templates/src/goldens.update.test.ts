import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { maharashtraCourtFee, vakalatnamaStamps } from "@civil-suits/domain";
import { buildAffidavit } from "./affidavit";
import { buildBbeCertificate } from "./bankersBooks";
import { buildInterimApplication } from "./interimApplication";
import { toPlainText, type DocModel } from "./model";
import { buildDrtInterimApplication, buildOriginalApplication } from "./originalApplication";
import { buildPlaint } from "./plaint";
import { buildAddressMemo, buildCourtFeeLetter, buildEfilingSheet, buildListOfDocuments, standardDocuments } from "./suitPapers";
import { buildDemandNotice } from "./demandNotice";
import { buildDemandNoticeMr } from "./demandNoticeMr";
import { captionFixture, drtFixture, interimFixture, noticeFixture, officeFixture, plaintFixture } from "./testFixtures";
import { buildPlaintMr } from "./plaintMr";
import { buildVakalatnama } from "./vakalatnama";
import { buildAffidavitMr, buildVakalatnamaMr } from "./vakalatnamaAffidavitMr";

/**
 * Rewrites the office-format golden files. Runs only with UPDATE_GOLDEN=1; review the diff
 * line by line before committing — a golden change is a change to legal text.
 */
const write = (name: string, d: DocModel) => writeFileSync(new URL(`./__golden__/${name}`, import.meta.url), toPlainText(d));

it.runIf(process.env.UPDATE_GOLDEN === "1")("writes office-format goldens", () => {
  write("plaint.summary_o37.en.txt", buildPlaint(plaintFixture));
  write("plaint.commercial.en.txt", buildPlaint({ ...plaintFixture, suitType: "commercial", mediation: { reportDate: "2026-10-10", outcome: "non_starter" } }));
  write("plaint.commercial_summary.en.txt", buildPlaint({ ...plaintFixture, commercial: true, mediation: { reportDate: "2026-10-10", outcome: "failed" } }));
  write("vakalatnama.en.txt", buildVakalatnama({ ...captionFixture, office: officeFixture, stamps: vakalatnamaStamps("MH") }));
  write("statement_of_truth.en.txt", buildAffidavit({ ...captionFixture, suitType: "commercial" }));
  write("affidavit.en.txt", buildAffidavit(captionFixture));
  write("address_memo.en.txt", buildAddressMemo(captionFixture));
  write("list_of_documents.en.txt", buildListOfDocuments({ ...captionFixture, entries: standardDocuments(plaintFixture) }));
  write("bbe_certificate.en.txt", buildBbeCertificate({ ...plaintFixture, place: "Nashik", issueDate: plaintFixture.filingDate }));
  write(
    "bbe_certificate.physical.en.txt",
    buildBbeCertificate({ ...plaintFixture, place: "Nashik", issueDate: plaintFixture.filingDate, recordForm: "physical" }),
  );
  write("drt_original_application.en.txt", buildOriginalApplication(drtFixture));
  write("drt_interim_application.en.txt", buildDrtInterimApplication(drtFixture));
  write("interim_application.en.txt", buildInterimApplication(interimFixture));
  write(
    "court_fee_letter.en.txt",
    buildCourtFeeLetter({
      refNo: "INV/DLA/CF/DEMO01",
      date: "2026-09-10",
      bank: captionFixture.bank,
      borrower: "M/s Demo Agro Traders",
      claimPaise: plaintFixture.claim.totalPaise,
      courtFeePaise: maharashtraCourtFee(plaintFixture.claim.totalPaise),
      courtFeeAct: "Maharashtra Court-fees Act, 1959",
      office: officeFixture,
    }),
  );
  write("efiling_sheet.en.txt", buildEfilingSheet(plaintFixture));
  write("demand_notice.en.txt", buildDemandNotice(noticeFixture));
  write("demand_notice.mr.txt", buildDemandNoticeMr(noticeFixture));
  write("plaint.summary_o37.mr.txt", buildPlaintMr(plaintFixture));
  write("vakalatnama.mr.txt", buildVakalatnamaMr({ ...captionFixture, office: officeFixture, stamps: vakalatnamaStamps("MH") }));
  write("affidavit.mr.txt", buildAffidavitMr(captionFixture));
});
