import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import type { Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkRequest, pingConverter, remoteExec, startConverter } from "./converter";
import { needsPassword, readOutput, sweepJobDirs, ToolError, withDeadline, withTempDir, writeInput } from "./tools";

const ROOT = "/jobs";
const run = { op: "run", tool: "qpdf", args: ["--version"], dir: "/jobs/cs-job-Ab12Cd", timeoutMs: 1000 };

describe("checkRequest", () => {
  it("accepts a known tool in a job directory", () => {
    expect(checkRequest(run, ROOT)).toMatchObject({ tool: "qpdf" });
  });
  it.each([
    ["another program", { ...run, tool: "sh" }],
    ["a directory outside the root", { ...run, dir: "/etc" }],
    ["traversal", { ...run, dir: "/jobs/../etc" }],
    ["the root itself", { ...run, dir: "/jobs" }],
    ["non-text arguments", { ...run, args: [1] }],
    ["an endless time limit", { ...run, timeoutMs: 1e9 }],
    ["cleaning elsewhere", { op: "clean", dir: "/home/cs-job-Ab12Cd" }],
    ["an unknown operation", { op: "eval", dir: run.dir }],
  ])("refuses %s", (_what, req) => {
    expect(() => checkRequest(req, ROOT)).toThrow();
  });
});

describe("converter over its socket", () => {
  const before = { socket: process.env.CONVERTER_SOCKET, tmp: process.env.JOB_TMP };
  let root: string;
  let socket: string;
  let server: Server;

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "conv-"));
    socket = join(root, "c.sock");
    server = await startConverter(socket, root);
    process.env.CONVERTER_SOCKET = socket;
    process.env.JOB_TMP = root;
  });
  afterAll(() => {
    server.close();
    rmSync(root, { recursive: true, force: true });
    for (const [k, v] of [["CONVERTER_SOCKET", before.socket], ["JOB_TMP", before.tmp]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("answers a ping, and a missing converter does not", async () => {
    expect(await pingConverter(socket)).toBe(true);
    expect(await pingConverter(join(root, "none.sock"))).toBe(false);
  });

  it("runs a tool and passes its exit code back", async () => {
    await withTempDir(async (dir) => {
      await writeInput(join(dir, "broken.pdf"), "not a pdf");
      const r = await remoteExec(socket, { tool: "qpdf", args: ["--check", "broken.pdf"], dir, timeoutMs: 20_000 });
      expect(r.failure).toBeNull();
      expect(r.code).toBe(2);
    });
  });

  it("starts nothing once the job's time is up", async () => {
    await expect(withDeadline(0, () => withTempDir((dir) => needsPassword(join(dir, "x.pdf"))))).rejects.toBeInstanceOf(ToolError);
  });

  it("removes what a killed worker left behind", async () => {
    const left = mkdtempSync(join(root, "cs-job-"));
    writeFileSync(join(left, "scan.pdf"), "x");
    expect(await sweepJobDirs()).toBe(1);
  });
});

describe("a converter that is down", () => {
  it("does not turn a finished or failed job into another error", async () => {
    const before = process.env.CONVERTER_SOCKET;
    process.env.CONVERTER_SOCKET = join(tmpdir(), "no-such.sock");
    try {
      expect(await withTempDir(async () => "done")).toBe("done");
      await expect(withTempDir((dir) => needsPassword(join(dir, "x.pdf")))).rejects.toBeInstanceOf(ToolError);
    } finally {
      if (before === undefined) delete process.env.CONVERTER_SOCKET;
      else process.env.CONVERTER_SOCKET = before;
    }
  });
});

describe("files shared with the converter", () => {
  it("never reads or writes through a planted link", async () => {
    await withTempDir(async (dir) => {
      const secret = join(dir, "secret");
      writeFileSync(secret, "the worker's key");
      symlinkSync(secret, join(dir, "out.pdf"));
      await expect(readOutput(join(dir, "out.pdf"))).rejects.toThrow();
      await expect(writeInput(join(dir, "out.pdf"), "x")).rejects.toThrow();
      await expect(readOutput(dir)).rejects.toThrow();
    });
  });
});
