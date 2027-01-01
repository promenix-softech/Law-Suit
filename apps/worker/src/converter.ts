import { chmodSync, existsSync, unlinkSync } from "node:fs";
import { createConnection, createServer, type Server } from "node:net";
import { basename, dirname } from "node:path";
import { emptyDir, endTools, execTool, TOOLS, type ExecRequest, type ExecResult } from "./exec";

/**
 * The converter service: parses bank scans and uploaded Word files (untrusted input) in a
 * container of its own, with no network, no keys and a read-only system. The worker asks for one
 * tool run per connection over a Unix socket; files pass through the shared job directory, which
 * lives in memory. If the worker goes away, the run is cancelled.
 *
 * Wire format: one JSON line each way.
 */

type Request = ({ op: "run" } & ExecRequest) | { op: "clean"; dir: string } | { op: "ping" };
type Response = { ok: true; result?: Omit<ExecResult, "stdout"> & { stdout: string } } | { ok: false; error: string };

const MAX_REQUEST = 1024 * 1024;
/** Base64 of the most a tool may print (32 MB), and room for the rest. */
const MAX_RESPONSE = 48 * 1024 * 1024;
const MAX_TIMEOUT_MS = 60 * 60_000;
export const JOB_DIR_NAME = /^cs-job-[A-Za-z0-9]{6}$/;

/** Only known tools, only inside one job directory of `root`. */
export function checkRequest(raw: unknown, root: string): Request {
  const r = raw as Partial<ExecRequest> & { op?: string };
  if (r?.op === "ping") return { op: "ping" };
  if (typeof r?.dir !== "string" || dirname(r.dir) !== root || !JOB_DIR_NAME.test(basename(r.dir))) throw new Error("bad directory");
  if (r.op === "clean") return { op: "clean", dir: r.dir };
  if (r.op !== "run") throw new Error("bad operation");
  if (!TOOLS.includes(r.tool as never)) throw new Error("unknown tool");
  if (!Array.isArray(r.args) || r.args.length > 5000 || r.args.some((a) => typeof a !== "string" || a.includes("\0"))) throw new Error("bad arguments");
  if (!Number.isInteger(r.timeoutMs) || r.timeoutMs! < 1 || r.timeoutMs! > MAX_TIMEOUT_MS) throw new Error("bad time limit");
  return { op: "run", tool: r.tool!, args: r.args, dir: r.dir, timeoutMs: r.timeoutMs! };
}

/** The worker runs one tool at a time, so whatever of the tools still runs now should not. */
async function endOrDie() {
  if (await endTools()) return;
  console.error(JSON.stringify({ at: new Date().toISOString(), msg: "a tool could not be stopped; restarting" }));
  process.exit(1);
}

export function startConverter(socketPath: string, root: string): Promise<Server> {
  if (existsSync(socketPath)) unlinkSync(socketPath);
  const server = createServer((sock) => {
    const abort = new AbortController();
    let buf = "";
    let started = false;
    const answer = (r: Response) => sock.end(JSON.stringify(r) + "\n");
    sock.setEncoding("utf8");
    sock.on("error", () => abort.abort());
    sock.on("close", () => abort.abort());
    sock.on("data", async (chunk: string) => {
      if (started) return;
      buf += chunk;
      if (buf.length > MAX_REQUEST) return sock.destroy();
      const nl = buf.indexOf("\n");
      if (nl < 0) return;
      started = true;
      try {
        const req = checkRequest(JSON.parse(buf.slice(0, nl)), root);
        if (req.op === "ping") return answer({ ok: true });
        if (req.op === "clean") {
          await endOrDie();
          await emptyDir(req.dir);
          return answer({ ok: true });
        }
        const r = await execTool(req, abort.signal);
        await endOrDie();
        answer({ ok: true, result: { ...r, stdout: r.stdout.toString("base64") } });
      } catch (e) {
        answer({ ok: false, error: (e as Error).message.slice(0, 200) });
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => {
      chmodSync(socketPath, 0o660);
      resolve(server);
    });
  });
}

function call(socketPath: string, req: Request, waitMs: number, signal?: AbortSignal): Promise<Response> {
  return new Promise((resolve, reject) => {
    const sock = createConnection(socketPath);
    const chunks: string[] = [];
    const stop = (why: string) => {
      sock.destroy();
      reject(new Error(why));
    };
    const onAbort = () => stop("cancelled");
    const timer = setTimeout(() => stop("the converter did not answer"), waitMs);
    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });
    sock.setEncoding("utf8");
    sock.on("connect", () => sock.write(JSON.stringify(req) + "\n"));
    let size = 0;
    sock.on("data", (c: string) => {
      size += c.length;
      if (size > MAX_RESPONSE) stop("the converter answered too much");
      else chunks.push(c);
    });
    sock.on("error", (e) => reject(e));
    sock.on("close", () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      try {
        resolve(JSON.parse(chunks.join("")) as Response);
      } catch {
        reject(new Error("the converter stopped while working"));
      }
    });
  });
}

/** Worker side: one tool run in the converter container. */
export async function remoteExec(socketPath: string, req: ExecRequest, signal?: AbortSignal): Promise<ExecResult> {
  const r = await call(socketPath, { op: "run", ...req }, req.timeoutMs + 15_000, signal).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (!r.ok || !r.result) return { code: null, stdout: Buffer.alloc(0), stderr: "", failure: r.ok ? "no result" : r.error };
  return { ...r.result, stdout: Buffer.from(r.result.stdout, "base64") };
}

export async function remoteClean(socketPath: string, dir: string): Promise<void> {
  await call(socketPath, { op: "clean", dir }, 60_000);
}

export async function pingConverter(socketPath: string): Promise<boolean> {
  return call(socketPath, { op: "ping" }, 5_000).then((r) => r.ok, () => false);
}
