import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { maharashtraCourtFee, vakalatnamaStamps } from "@civil-suits/domain";
import { buildAffidavit } from "./affidavit";
import { buildBbeCertificate } from "./bankersBooks";
import { renderDocx } from "./docx";
import { buildInterimApplication } from "./interimApplication";
import type { DocModel } from "./model";
import { buildDrtInterimApplication, buildOriginalApplication } from "./originalApplication";
import { buildDraftDecree, buildPlaint } from "./plaint";
import { buildAddressMemo, buildCourtFeeLetter, buildEfilingSheet, buildListOfDocuments, standardDocuments } from "./suitPapers";
import { buildDemandNotice } from "./demandNotice";
import { buildDemandNoticeMr } from "./demandNoticeMr";
import { captionFixture, drtFixture, interimFixture, noticeFixture, officeFixture, plaintFixture } from "./testFixtures";
import { buildPlaintMr } from "./plaintMr";
import { buildVakalatnama } from "./vakalatnama";
import { buildAffidavitMr, buildVakalatnamaMr } from "./vakalatnamaAffidavitMr";

/** Writes the synthetic office-format suit set to docs/samples/suit-set/. Runs only with UPDATE_SAMPLES=1. */
it.runIf(process.env.UPDATE_SAMPLES === "1")("writes the synthetic suit set as DOCX", async () => {
  const docs: [string, DocModel][] = [
    ["01-plaint-summary-suit", buildPlaint(plaintFixture)],
    ["02-list-of-documents", buildListOfDocuments({ ...captionFixture, entries: standardDocuments(plaintFixture) })],
    ["03-affidavit", buildAffidavit(captionFixture)],
    ["04-vakalatnama", buildVakalatnama({ ...captionFixture, office: officeFixture })],
    ["05-address-memo", buildAddressMemo(captionFixture)],
    ["06-draft-decree", buildDraftDecree(plaintFixture)],
    ["07-bbe-certificate", buildBbeCertificate({ ...plaintFixture, place: "Nashik", issueDate: plaintFixture.filingDate })],
    [
      "08-court-fee-letter",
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
    ],
    ["09-efiling-data-sheet", buildEfilingSheet(plaintFixture)],
    ["10-interim-application", buildInterimApplication(interimFixture)],
    ["11-statement-of-truth", buildAffidavit({ ...captionFixture, suitType: "commercial" })],
    ["12-drt-original-application", buildOriginalApplication(drtFixture)],
    ["13-drt-interim-application", buildDrtInterimApplication(drtFixture)],
    ["00-demand-notice", buildDemandNotice(noticeFixture)],
    ["00-demand-notice-marathi", buildDemandNoticeMr(noticeFixture)],
    ["01-plaint-summary-suit-marathi", buildPlaintMr(plaintFixture)],
    ["03-affidavit-marathi", buildAffidavitMr(captionFixture)],
    ["04-vakalatnama-marathi", buildVakalatnamaMr({ ...captionFixture, office: officeFixture, stamps: vakalatnamaStamps("MH") })],
  ];
  for (const [name, d] of docs) {
    writeFileSync(new URL(`../../../docs/samples/suit-set/${name}-synthetic.docx`, import.meta.url), await renderDocx(d));
  }
});
