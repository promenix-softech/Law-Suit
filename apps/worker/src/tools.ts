import { AsyncLocalStorage } from "node:async_hooks";
import { constants } from "node:fs";
import { mkdtemp, open, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pageStampProgram, pdfaDefinition, pdfmarks, type BundleCheck, type PlannedPart } from "./bundle";
import { JOB_DIR_NAME, remoteClean, remoteExec } from "./converter";
import { execTool, type ExecResult, type Tool } from "./exec";

/** sRGB profile shipped with Ghostscript (Debian/Ubuntu path; override in the image if needed). */
const ICC = process.env.SRGB_ICC_PATH ?? "/usr/share/color/icc/ghostscript/srgb.icc";

/** Set in production: converters then run in their own container, without network or keys. */
const converterSocket = () => process.env.CONVERTER_SOCKET || null;

/** What the running job allows its converters: where they work and until when. */
const scope = new AsyncLocalStorage<{ dir?: string; deadline?: number; signal?: AbortSignal }>();

/** Limits a whole job: no converter starts or runs on after `ms`, or once `signal` aborts. */
export function withDeadline<T>(ms: number, fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  return scope.run({ ...scope.getStore(), deadline: Date.now() + ms, signal }, fn);
}

/** Thrown for tool failures; carries a short code for the job record, details stay in debug logs. */
export class ToolError extends Error {
  constructor(
    readonly tool: string,
    readonly detail: string,
  ) {
    super(`${tool} could not process the file`);
  }
}

async function exec(tool: Tool, args: string[], timeoutMs: number): Promise<ExecResult> {
  const { dir, deadline = Infinity, signal } = scope.getStore() ?? {};
  const left = deadline - Date.now();
  if (left <= 0) throw new ToolError(tool, "job time limit reached");
  const req = { tool, args, dir: dir ?? tmpdir(), timeoutMs: Math.ceil(Math.min(timeoutMs, left)) };
  const socket = converterSocket();
  return socket ? remoteExec(socket, req, signal) : execTool(req, signal);
}

async function run(tool: Tool, args: string[], timeoutMs = 120_000): Promise<string> {
  const r = await exec(tool, args, timeoutMs);
  if (r.failure || r.code !== 0) throw new ToolError(tool, (r.failure ?? (r.stderr || `exit ${r.code}`)).slice(0, 400));
  return r.stdout.toString("utf8");
}

/** Where job directories live: memory-backed and shared with the converter in production. */
export const jobRoot = () => process.env.JOB_TMP ?? tmpdir();

/** Runs fn in a private temp directory that is always removed (scans and drafts hold PII). */
export async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(jobRoot(), "cs-job-"));
  const socket = converterSocket();
  try {
    // The converter runs as another user of the same group and has to write its output here.
    if (socket) await openToGroup(dir);
    return await scope.run({ ...scope.getStore(), dir }, () => fn(dir));
  } finally {
    await removeJobDir(dir);
  }
}

async function openToGroup(dir: string) {
  const h = await open(dir, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  await h.chmod(0o770).finally(() => h.close());
}

async function removeJobDir(dir: string) {
  const socket = converterSocket();
  // The converter's own leftovers (LibreOffice profile, OCR scratch) belong to its user.
  if (socket) await remoteClean(socket, dir).catch(() => undefined);
  // When the converter is down its files cannot go yet; sweepJobDirs takes them as soon as it is back.
  await rm(dir, { recursive: true, force: true }).catch((e) => {
    if (!socket) throw e;
  });
}

/** Between jobs: removes what a killed worker or converter left behind. One worker per job root. */
export async function sweepJobDirs(): Promise<number> {
  const names = (await readdir(jobRoot())).filter((n) => JOB_DIR_NAME.test(n));
  for (const n of names) await removeJobDir(join(jobRoot(), n));
  return names.length;
}

/**
 * Files in the job directory are shared with the converters, which parse untrusted input. Writing
 * never replaces or follows something already there, and reading takes regular files only, so a
 * subverted converter cannot point the worker at one of its own files (its key, for instance).
 */
export async function writeInput(path: string, body: Buffer | string): Promise<string> {
  const h = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o660);
  await h.writeFile(body).finally(() => h.close());
  return path;
}

export async function readOutput(path: string, maxBytes = 400 * 1024 * 1024): Promise<Buffer> {
  const h = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const st = await h.stat();
    if (!st.isFile()) throw new Error("Converter output is not a regular file");
    if (st.size > maxBytes) throw new Error("Converter output is too large");
    return await h.readFile();
  } finally {
    await h.close();
  }
}

/** DOCX → PDF/A-2b via LibreOffice. Each call gets its own profile dir so jobs can run in parallel. */
export async function docxToPdfA(docx: Buffer, dir: string, name = "doc"): Promise<string> {
  const src = join(dir, `${name}.docx`);
  await writeInput(src, docx);
  const filter = 'pdf:writer_pdf_Export:{"SelectPdfVersion":{"type":"long","value":"2"}}';
  await run("soffice", [
    `-env:UserInstallation=file://${join(dir, "lo-profile")}`,
    "--headless",
    "--convert-to",
    filter,
    "--outdir",
    dir,
    src,
  ]);
  return join(dir, `${name}.pdf`);
}

/** Adds a text layer to a scan and makes it PDF/A-2 (Phase 1: English + Marathi when installed). */
export async function ocrScan(
  input: string,
  output: string,
  langs = process.env.OCR_LANGS ?? "eng",
  isImage = false,
): Promise<string> {
  // Decompression-bomb guard: refuse images above 150 megapixels (A4 at 600 dpi is ~35 MP).
  const args = ["--output-type", "pdfa-2", "--skip-text", "--rotate-pages", "--max-image-mpixels", "150", "-l", langs];
  // Banks sign their statements digitally; OCRmyPDF refuses those by default. Merging them into the
  // bundle ends the signature anyway; the signed original stays in the case file.
  args.push("--invalidate-digital-signatures");
  if (isImage) args.push("--image-dpi", "300");
  await run("ocrmypdf", [...args, input, output], 3_000_000);
  return output;
}

/** Text layer of one page (after OCR), layout-free. */
export async function pageText(pdf: string, page: number): Promise<string> {
  return run("pdftotext", ["-f", String(page), "-l", String(page), "-enc", "UTF-8", pdf, "-"]);
}

/** Copies the given 1-based pages, in that order, into a new PDF. */
export async function extractPages(src: string, pages: number[], out: string): Promise<string> {
  if (!pages.length || pages.some((p) => !Number.isInteger(p) || p < 1)) throw new Error("Invalid page list");
  // Deterministic id: the same pages give the same bytes, so a retried apply can recognise its file.
  await run("qpdf", ["--deterministic-id", "--empty", "--pages", src, pages.join(","), "--", out]);
  return out;
}

export async function pageCount(pdf: string): Promise<number> {
  return Number((await run("qpdf", ["--show-npages", pdf])).trim());
}

export async function isEncrypted(pdf: string): Promise<boolean> {
  // qpdf --is-encrypted: exit 0 = encrypted, 2 = not encrypted.
  const r = await exec("qpdf", ["--is-encrypted", pdf], 60_000);
  if (!r.failure && r.code === 0) return true;
  if (!r.failure && r.code === 2) return false;
  throw new ToolError("qpdf", r.failure ?? `exit ${r.code}`);
}

/** True when the PDF cannot be opened without a password. */
export async function needsPassword(pdf: string): Promise<boolean> {
  // qpdf --requires-password: exit 0 = a password is needed, 2 = not encrypted, 3 = opens as it is.
  const r = await exec("qpdf", ["--requires-password", pdf], 60_000);
  if (r.failure) throw new ToolError("qpdf", r.failure);
  return r.code === 0;
}

/** Copy without the "no printing / copying" restrictions some banks set; needs no password. */
export async function unrestricted(pdf: string, out: string): Promise<string> {
  await run("qpdf", ["--decrypt", pdf, out]);
  return out;
}

/** Ghostscript switches that bring scanned pages down to `dpi`, to get under the filing limit. */
function downsample(dpi: number): string[] {
  return ["Color", "Gray", "Mono"].flatMap((k) => [
    `-dDownsample${k}Images=true`,
    `-d${k}ImageResolution=${k === "Mono" ? Math.max(dpi, 300) : dpi}`,
    `-d${k}ImageDownsampleThreshold=1.1`,
    `-d${k}ImageDownsampleType=/${k === "Mono" ? "Subsample" : "Bicubic"}`,
  ]);
}

/** Merges parts in order with bookmarks, stamps page numbers and annexure marks, and writes PDF/A-2b. */
export async function mergePdfA(inputs: string[], parts: PlannedPart[], title: string, dir: string, out: string, imageDpi?: number) {
  const tag = imageDpi ? `-${imageDpi}` : "";
  const def = join(dir, `pdfa_def${tag}.ps`);
  const marks = join(dir, `marks${tag}.ps`);
  const stamps = join(dir, `stamps${tag}.ps`);
  await writeInput(def, pdfaDefinition(ICC));
  await writeInput(marks, pdfmarks(title, parts));
  await writeInput(stamps, pageStampProgram(parts, Math.max(...parts.map((p) => p.to))));
  await run(
    "gs",
    [
      "-dSAFER", // default since 9.50; explicit because inputs are user-supplied
      "-dPDFA=2",
      "-dBATCH",
      "-dNOPAUSE",
      `--permit-file-read=${ICC}`,
      "-dQUIET",
      "-sDEVICE=pdfwrite",
      "-sColorConversionStrategy=RGB",
      "-dPDFACompatibilityPolicy=1",
      // Scans come in any size; scale every page onto A4 as the registry requires.
      "-sPAPERSIZE=a4",
      "-dFIXEDMEDIA",
      "-dPDFFitPage",
      ...(imageDpi ? downsample(imageDpi) : []),
      `-sOutputFile=${out}`,
      def,
      stamps,
      ...inputs,
      marks,
    ],
    1_200_000,
  );
  return out;
}

export async function inspect(pdf: string): Promise<BundleCheck> {
  const bytes = (await readOutput(pdf)).length;
  const info = await run("pdfinfo", ["-f", "1", "-l", "100000", pdf]);
  const pageSizes = [...info.matchAll(/^Page\s+\d+\s+size:\s+([\d.]+) x ([\d.]+)/gm)].map((m) => ({ w: Number(m[1]), h: Number(m[2]) }));
  const meta = await run("pdfinfo", ["-meta", pdf]);
  // XMP writes it as an element (<pdfaid:part>2<) or an attribute (pdfaid:part='2' / "2").
  const part = /pdfaid:part(?:>|=["'])(\d)/.exec(meta)?.[1] ?? null;
  return { bytes, encrypted: await isEncrypted(pdf), pageCount: await pageCount(pdf), pageSizes, pdfaPart: part };
}
