import { spawn } from "node:child_process";
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";

/**
 * Runs one converter (LibreOffice, Ghostscript, OCRmyPDF, qpdf, poppler) on files in a job's
 * temp directory. In production this happens inside the converter container, which has no network
 * and no secrets (see converter.ts); in development and tests, in this process.
 */

export const TOOLS = ["soffice", "gs", "qpdf", "pdfinfo", "pdftotext", "ocrmypdf"] as const;
export type Tool = (typeof TOOLS)[number];

export interface ExecRequest {
  tool: Tool;
  args: string[];
  /** The job's temp directory: working directory, HOME and TMPDIR of the converter. */
  dir: string;
  timeoutMs: number;
}

export interface ExecResult {
  code: number | null;
  stdout: Buffer;
  /** First 4 kB; may hold file names, so it is never logged or shown. */
  stderr: string;
  /** Set when we stopped the tool ourselves (time limit, too much output) or it never started. */
  failure: string | null;
}

const MAX_STDOUT = 32 * 1024 * 1024;

/** ocrmypdf may live elsewhere on a developer's machine. */
const binary = (tool: Tool) => (tool === "ocrmypdf" ? (process.env.OCRMYPDF_BIN ?? tool) : tool);

/**
 * Converters run in their own process group. On timeout (or when `signal` aborts) the whole group
 * is killed: soffice.bin, gs and tesseract children otherwise outlive their parent and keep
 * reading the temp dir. They get a minimal environment: never a key held by this process.
 */
export function execTool(req: ExecRequest, signal?: AbortSignal): Promise<ExecResult> {
  return new Promise((resolve) => {
    const env = { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: req.dir, TMPDIR: req.dir, LANG: "C.UTF-8" } as unknown as NodeJS.ProcessEnv;
    const child = spawn(binary(req.tool), req.args, { detached: true, cwd: req.dir, env, stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let outBytes = 0;
    let stderr = "";
    let failure: string | null = null;
    const killGroup = (why: string) => {
      failure ??= why;
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {
        child.kill("SIGKILL");
      }
    };
    const onAbort = () => killGroup("cancelled");
    const timer = setTimeout(() => killGroup(`timed out after ${req.timeoutMs} ms`), req.timeoutMs);
    if (signal?.aborted) onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });
    const done = (code: number | null) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve({ code, stdout: Buffer.concat(out), stderr, failure });
    };
    child.stdout.on("data", (b: Buffer) => {
      outBytes += b.length;
      if (outBytes > MAX_STDOUT) killGroup("output too large");
      else out.push(b);
    });
    child.stderr.on("data", (b: Buffer) => {
      if (stderr.length < 4000) stderr += b.toString();
    });
    child.on("error", (e) => {
      failure ??= e.message;
      done(null);
    });
    child.on("close", (code) => done(code));
  });
}

/** Empties a job directory. Runs as the converter's user, which owns what the converters created. */
export async function emptyDir(dir: string): Promise<void> {
  for (const name of await readdir(dir)) await rm(join(dir, name), { recursive: true, force: true }).catch(() => undefined);
}
