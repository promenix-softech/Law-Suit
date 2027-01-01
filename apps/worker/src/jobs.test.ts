// End-to-end job runs with the real converters (LibreOffice, Ghostscript, qpdf, OCRmyPDF,
// poppler). Skipped where they are not installed. Synthetic data only.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildAffidavit, buildVakalatnama, type CaptionInput } from "@civil-suits/templates";
import { renderDocx } from "@civil-suits/templates/docx";
import { caseStore, JobError, MAX_INPUT_BYTES, runJob, type CaseForBundle, type Db, type Job, type Store } from "./jobs";
import { inspect, withTempDir } from "./tools";
import { join } from "node:path";
import { writeFileSync } from "node:fs";

const have = (cmd: string) => {
  try {
    execFileSync("sh", ["-c", `command -v ${cmd}`]);
    return true;
  } catch {
    return false;
  }
};
/** Present and actually runnable (a broken Python install can leave a dead ocrmypdf on PATH). */
const ocrmypdfWorks = () => {
  try {
    execFileSync(process.env.OCRMYPDF_BIN ?? "ocrmypdf", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};
const toolsPresent = ["soffice", "gs", "qpdf", "pdfinfo"].every(have) && ocrmypdfWorks();

const ORG = "11111111-1111-1111-1111-111111111111";
const CASE = "c0000000-0000-0000-0000-000000000001";

const caption: Omit<CaptionInput, "court"> = {
  year: 2026,
  suitType: "commercial",
  bank: { name: "State Bank of India", branch: "Demo Branch, Pune" },
  defendants: [{ name: "Vijay Sample Jadhav", role: "borrower", address: null }],
};

function memoryStore(files: Record<string, Buffer>): Store & { files: Record<string, Buffer> } {
  return {
    files,
    async download(p) {
      const f = files[p];
      if (!f) throw new Error(`missing ${p}`);
      return f;
    },
    async upload(p, body) {
      if (files[p]) throw new Error("exists");
      files[p] = body;
    },
  };
}

/** A one-page "scan": PostScript text rasterised to PNG, like a phone photo of a page. */
function syntheticScanPng(): Buffer {
  return withTempDirSync((dir) => {
    const ps = join(dir, "page.ps");
    writeFileSync(ps, "/Times-Roman findfont 24 scalefont setfont 72 700 moveto (SYNTHETIC LOAN AGREEMENT - DEMO ONLY) show showpage\n");
    const png = join(dir, "page.png");
    execFileSync("gs", ["-q", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pnggray", "-r150", "-sPAPERSIZE=a4", "-dFIXEDMEDIA", `-sOutputFile=${png}`, ps]);
    return readFileSync(png);
  });
}

function withTempDirSync<T>(fn: (dir: string) => T): T {
  const dir = execFileSync("mktemp", ["-d"]).toString().trim();
  try {
    return fn(dir);
  } finally {
    execFileSync("rm", ["-rf", dir]);
  }
}

describe("caseStore", () => {
  const job: Job = { id: "j", org_id: ORG, case_id: CASE, kind: "draft_pdf", payload: {} };
  const inner = memoryStore({
    [`22222222-2222-2222-2222-222222222222/${CASE}/scans/x.pdf`]: Buffer.from("secret"),
    [`${ORG}/c0000000-0000-0000-0000-000000000009/scans/x.pdf`]: Buffer.from("secret"),
    [`${ORG}/${CASE}/scans/big.pdf`]: Buffer.alloc(MAX_INPUT_BYTES + 1),
  });
  const s = caseStore(inner, job);

  it("refuses files of another org or case, and traversal", async () => {
    await expect(s.download(`22222222-2222-2222-2222-222222222222/${CASE}/scans/x.pdf`)).rejects.toBeInstanceOf(JobError);
    await expect(s.download(`${ORG}/c0000000-0000-0000-0000-000000000009/scans/x.pdf`)).rejects.toBeInstanceOf(JobError);
    await expect(s.download(`${ORG}/${CASE}/../c0000000-0000-0000-0000-000000000009/scans/x.pdf`)).rejects.toThrow(/outside/);
    await expect(s.upload(`22222222-2222-2222-2222-222222222222/${CASE}/drafts/x.pdf`, Buffer.from(""), "application/pdf")).rejects.toThrow(
      /outside/,
    );
  });

  it("refuses oversized inputs", async () => {
    await expect(s.download(`${ORG}/${CASE}/scans/big.pdf`)).rejects.toThrow(/40 MB/);
  });

  it("refuses a draft version whose DOCX sits in another case", async () => {
    const db = { draftVersion: async () => ({ docxPath: `22222222-2222-2222-2222-222222222222/${CASE}/drafts/x.docx` }) } as unknown as Db;
    await expect(runJob({ ...job, payload: { draft_version_id: "v" } }, inner, db)).rejects.toThrow(/outside/);
  });
});

describe("e-filing bundle preconditions", () => {
  it("refuses a bundle without the approved list of documents", async () => {
    const db = {
      caseForBundle: async () => ({
        caseNo: "CS/2026/0001",
        caption: { ...caption, court: { name: "Civil Judge Senior Division", district: "Pune" } },
        drafts: [{ kind: "plaint", docxPath: `${ORG}/${CASE}/drafts/plaint.docx`, pdfPath: null }],
        documents: {},
      }),
    } as unknown as Db;
    const job: Job = { id: "j3", org_id: ORG, case_id: CASE, kind: "efiling_bundle", payload: { annexures: [] } };
    await expect(runJob(job, memoryStore({}), db)).rejects.toThrow(/list of documents/);
  });
});

describe("e-filing bundle index", () => {
  it("asks for the defendants before it draws up the index", async () => {
    const db = {
      caseForBundle: async () => ({
        caseNo: "CS/2026/0001",
        caption: { ...caption, defendants: [], court: { name: "Civil Judge Senior Division", district: "Pune" } },
        drafts: [{ kind: "plaint" }, { kind: "list_of_documents" }],
        documents: {},
      }),
    } as unknown as Db;
    const job: Job = { id: "j4", org_id: ORG, case_id: CASE, kind: "efiling_bundle", payload: { annexures: [], include_index: true } };
    await expect(runJob(job, memoryStore({}), db)).rejects.toThrow(/Add the defendants/);
  });
});

describe.skipIf(!toolsPresent)("annexures a registry would not take", () => {
  const LIST = `${ORG}/${CASE}/drafts/list.pdf`;
  const PLAINT = `${ORG}/${CASE}/drafts/plaint.pdf`;
  const SCAN = `${ORG}/${CASE}/scans/s.pdf`;
  const gs = (args: string[]) =>
    withTempDirSync((dir) => {
      const out = join(dir, "o.pdf");
      execFileSync("gs", ["-q", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pdfwrite", "-sPAPERSIZE=a4", `-sOutputFile=${out}`, ...args]);
      return readFileSync(out);
    });
  const TEXT = ["-c", "/Times-Roman findfont 20 scalefont setfont 72 700 moveto (DEMO) show showpage"];
  const bundleOf = (scan: Buffer) => {
    const store = memoryStore({ [PLAINT]: gs(TEXT), [LIST]: gs(TEXT), [SCAN]: scan });
    const db = {
      caseForBundle: async () => ({
        caseNo: "CS/2026/0001",
        caption: { ...caption, court: { name: "Civil Judge Senior Division", district: "Pune" } },
        drafts: [
          { kind: "plaint", docxPath: "", pdfPath: PLAINT },
          { kind: "list_of_documents", docxPath: "", pdfPath: LIST },
        ],
        documents: { d1: { storagePath: SCAN } },
      }),
      logUsage: async () => undefined,
    } as unknown as Db;
    const job: Job = { id: "j5", org_id: ORG, case_id: CASE, kind: "efiling_bundle", payload: { annexures: [{ document_id: "d1", title: "Statement" }] } };
    return runJob(job, store, db);
  };
  const locked = (user: string) =>
    withTempDirSync((dir) => {
      writeFileSync(join(dir, "a.pdf"), gs(TEXT));
      execFileSync("qpdf", ["--encrypt", user, "owner", "256", "--modify=none", "--", join(dir, "a.pdf"), join(dir, "b.pdf")]);
      return readFileSync(join(dir, "b.pdf"));
    });

  it("says which annexure needs a password, and does not retry", async () => {
    const e = await bundleOf(locked("secret")).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(JobError);
    expect((e as JobError).message).toMatch(/Annexure A is password-protected/);
    expect((e as JobError).retry).toBe(false);
  }, 60_000);

  it("takes a bank statement that opens freely but forbids changes", async () => {
    expect((await bundleOf(locked(""))).meta.pages).toBe(3);
  }, 60_000);

  it("names a damaged annexure", async () => {
    await expect(bundleOf(Buffer.from("%PDF-1.4 broken"))).rejects.toThrow(/Annexure A could not be read/);
  }, 60_000);

  it("brings heavy scans under the 25 MB filing limit", async () => {
    // Two pages of 320 dpi colour noise: about 30 MB, the worst case for compression.
    const noise = `/w 2646 def /h 3742 def 595 842 scale << /ImageType 1 /Width w /Height h /BitsPerComponent 8 /Decode [0 1 0 1 0 1] /ImageMatrix [w 0 0 h neg 0 h] /DataSource { 300 string dup 0 1 299 { 1 index exch rand 255 and put } for pop } >> /DeviceRGB setcolorspace image showpage`;
    const scan = withTempDirSync((dir) => {
      writeFileSync(join(dir, "n.ps"), `${noise}\ninitgraphics ${noise}`);
      execFileSync("gs", ["-q", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pdfwrite", "-sPAPERSIZE=a4", "-dDownsampleColorImages=false", "-dAutoFilterColorImages=false", "-dColorImageFilter=/DCTEncode", `-sOutputFile=${join(dir, "n.pdf")}`, "-c", "<< /ColorImageDict << /QFactor 0.4 /HSamples [1 1 1 1] /VSamples [1 1 1 1] >> >> setdistillerparams", "-f", join(dir, "n.ps")]);
      return readFileSync(join(dir, "n.pdf"));
    });
    expect(scan.length).toBeGreaterThan(25 * 1024 * 1024);
    const res = await bundleOf(scan);
    expect(res.meta.bytes).toBeLessThan(25 * 1024 * 1024);
    expect(res.meta.imageDpi).toBeDefined();
  }, 180_000);
});

describe("case export", () => {
  const job: Job = { id: "j9", org_id: ORG, case_id: CASE, kind: "case_export", payload: {} };
  const exportDb = (files: string[]) =>
    ({
      caseExport: async () => ({ caseNo: "DEMO/2026/0001", tables: { status: "approved", parties: [{ name: "Ramesh Demo Patil" }] }, files }),
    }) as unknown as Db;

  it("zips case.json and every file under files/<folder>/", async () => {
    const store = memoryStore({
      [`${ORG}/${CASE}/scans/1-loan.pdf`]: Buffer.from("%PDF-scan"),
      [`${ORG}/${CASE}/drafts/plaint-en-v1.docx`]: Buffer.from("PKdocx"),
    });
    const res = await runJob(job, store, exportDb([`${ORG}/${CASE}/scans/1-loan.pdf`, `${ORG}/${CASE}/drafts/plaint-en-v1.docx`]));
    expect(res.path).toBe(`${ORG}/${CASE}/exports/j9/DEMO_2026_0001_export.zip`);
    const zip = unzipSync(new Uint8Array(store.files[res.path]!));
    expect(Object.keys(zip).sort()).toEqual(["README.txt", "case.json", "files/drafts/plaint-en-v1.docx", "files/scans/1-loan.pdf"]);
    const json = JSON.parse(strFromU8(zip["case.json"]!));
    expect(json.caseNo).toBe("DEMO/2026/0001");
    expect(json.parties[0].name).toBe("Ramesh Demo Patil");
  });

  it("refuses a file outside the case", async () => {
    const store = memoryStore({ [`22222222-2222-2222-2222-222222222222/${CASE}/scans/x.pdf`]: Buffer.from("x") });
    await expect(runJob(job, store, exportDb([`22222222-2222-2222-2222-222222222222/${CASE}/scans/x.pdf`]))).rejects.toBeInstanceOf(JobError);
  });
});

describe.skipIf(!toolsPresent)("worker jobs (real converters)", () => {
  it("converts a draft DOCX to PDF/A-2b next to it", async () => {
    const docx = `${ORG}/${CASE}/drafts/vakalatnama-en-v1.docx`;
    const store = memoryStore({ [docx]: await renderDocx(buildVakalatnama({ ...caption, court: { name: "Civil Judge Senior Division", place: "Pune" } })) });
    const db = { draftVersion: async () => ({ docxPath: docx }) } as unknown as Db;
    const job: Job = { id: "j1", org_id: ORG, case_id: CASE, kind: "draft_pdf", payload: { draft_version_id: "v1" } };

    const res = await runJob(job, store, db);
    expect(res.path).toBe(`${ORG}/${CASE}/drafts/vakalatnama-en-v1.pdf`);
    expect(store.files[res.path]!.subarray(0, 5).toString()).toBe("%PDF-");
    expect(res.meta.pages).toBeGreaterThan(0);
  }, 120_000);

  it("builds a bookmarked, A4, PDF/A-2b e-filing bundle", async () => {
    const court = { name: "Civil Judge Senior Division, Pune (Demo)", district: "Pune" };
    const docCaption = { ...caption, court: { name: "Civil Judge Senior Division", place: "Pune" } };
    const files: Record<string, Buffer> = {
      [`${ORG}/${CASE}/drafts/plaint.docx`]: await renderDocx(buildVakalatnama(docCaption)),
      [`${ORG}/${CASE}/drafts/sot.docx`]: await renderDocx(buildAffidavit(docCaption)),
      [`${ORG}/${CASE}/drafts/list.docx`]: await renderDocx(buildAffidavit(docCaption)),
      [`${ORG}/${CASE}/scans/scan.png`]: syntheticScanPng(),
    };
    const store = memoryStore(files);
    const usage: number[] = [];
    const db: Db = {
      draftVersion: async () => null,
      caseForBundle: async (): Promise<CaseForBundle> => ({
        caseNo: "CS/2026/0001",
        caption: { ...caption, court },
        drafts: [
          { kind: "statement_of_truth", docxPath: `${ORG}/${CASE}/drafts/sot.docx`, pdfPath: null },
          { kind: "plaint", docxPath: `${ORG}/${CASE}/drafts/plaint.docx`, pdfPath: null },
          { kind: "list_of_documents", docxPath: `${ORG}/${CASE}/drafts/list.docx`, pdfPath: null },
        ],
        documents: { doc1: { storagePath: `${ORG}/${CASE}/scans/scan.png` } },
      }),
      logUsage: async (_j, _k, qty) => void usage.push(qty),
      caseExport: async () => {
        throw new Error("unused");
      },
    };
    const job: Job = {
      id: "j2",
      org_id: ORG,
      case_id: CASE,
      kind: "efiling_bundle",
      payload: { annexures: [{ document_id: "doc1", title: "Loan agreement" }], include_index: true },
    };

    const res = await runJob(job, store, db);
    expect(res.path).toBe(`${ORG}/${CASE}/filing/j2/CS_2026_0001_BUNDLE_01.pdf`);
    const entries = res.meta.entries as { title: string; from: number; to: number; mark?: string }[];
    expect(entries.map((e) => e.title)).toEqual(["Index", "Plaint", "List of documents", "Loan agreement", "Statement of truth"]);
    expect(entries[3]!.mark).toBe("A");
    expect(usage).toEqual([1]);
    if (process.env.BUNDLE_SAMPLE_OUT) writeFileSync(process.env.BUNDLE_SAMPLE_OUT, store.files[res.path]!);

    await withTempDir(async (dir) => {
      const out = join(dir, "b.pdf");
      writeFileSync(out, store.files[res.path]!);
      const check = await inspect(out);
      expect(check.pdfaPart).toBe("2");
      expect(check.encrypted).toBe(false);
      expect(check.pageCount).toBe(entries.at(-1)!.to);
      // Bookmarks: one per entry.
      const outline = execFileSync("qpdf", ["--json", "--json-key=outlines", out]).toString();
      expect(JSON.parse(outline).outlines).toHaveLength(entries.length);
      // The index is real text with the page ranges.
      const text = execFileSync("pdftotext", ["-f", "1", "-l", "1", out, "-"]).toString();
      expect(text).toContain("INDEX");
      expect(text).toContain("Loan agreement");
    });
  }, 300_000);
});
