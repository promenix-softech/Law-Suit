import { writeFileSync } from "node:fs";
import { pingConverter } from "./converter";
import { applyBatch, splitBatch } from "./intake";
import { JobError, runJob, type Job } from "./jobs";
import { underLease } from "./lease";
import {
  claim,
  claimBatch,
  complete,
  expireExports,
  fail,
  failBatch,
  heartbeat,
  heartbeatBatch,
  purgeBatchOriginals,
  purgeIntakeLeftovers,
  release,
  releaseBatch,
  serviceClient,
  supabaseDb,
  supabaseIntakeDb,
  supabaseStore,
  type ClaimedBatch,
} from "./supabase";
import { sweepJobDirs, ToolError, withDeadline } from "./tools";
import { startWatchdog } from "./watchdog";

const IDLE_MS = Number(process.env.POLL_INTERVAL_MS ?? 5000);
/** Wall clock of one job; a converter still running then is killed. */
const JOB_MAX_MS = Number(process.env.JOB_MAX_MINUTES ?? 60) * 60_000;
/** After SIGTERM the running job gets this long, then it goes back to the queue. */
const SHUTDOWN_MS = Number(process.env.SHUTDOWN_SECONDS ?? 60) * 1000;
/** Touched whenever the queue answered; the container's health check reads its age. */
const HEALTH_FILE = process.env.HEALTH_FILE;
const CONVERTER = process.env.CONVERTER_SOCKET;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Logs ids and outcomes only: never names, paths of scans or document text. */
const log = (msg: string, extra: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ at: new Date().toISOString(), msg, ...extra }));

const healthy = () => {
  if (HEALTH_FILE) writeFileSync(HEALTH_FILE, new Date().toISOString());
};

const shutdown = new AbortController();
let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    if (stopping) return;
    stopping = true;
    log("stopping", { signal: sig });
    setTimeout(() => shutdown.abort(new Error("Stopping")), SHUTDOWN_MS).unref();
  });
}

/** What may be shown to the office. Tool output and storage errors can carry names or text. */
const publicMessage = (e: unknown) => (e instanceof JobError || e instanceof ToolError ? e.message : "Internal error");
/** For the log: the tool, or the kind of error and the line it came from. Never its text. */
function errorCode(e: unknown): string {
  if (e instanceof ToolError) return e.tool;
  const { name, code, stack } = e as Error & { code?: string };
  const at = /([\w-]+\.ts:\d+)/.exec(stack ?? "")?.[1];
  return [code ?? name, at].filter(Boolean).join(" at ");
}
const mayRetry = (e: unknown) => !(e instanceof JobError) || e.retry;

/** Runs one claimed piece of work under its lease, time limit and the shutdown signal. */
function work<T>(beat: () => Promise<boolean>, fn: () => Promise<T>): Promise<T> {
  const lease = {
    beat: async () => {
      const ours = await beat();
      healthy();
      return ours;
    },
    stop: shutdown.signal,
  };
  return underLease(lease, (signal) => withDeadline(JOB_MAX_MS, fn, signal));
}

async function main() {
  startWatchdog();
  const sb = serviceClient();
  const store = supabaseStore(sb);
  const db = supabaseDb(sb);
  const intakeDb = supabaseIntakeDb(sb);

  async function doJob(job: Job) {
    const started = Date.now();
    const ids = { job: job.id, kind: job.kind };
    try {
      const res = await work(() => heartbeat(sb, job), () => runJob(job, store, db));
      await complete(sb, job, res.path, res.meta);
      log("job done", { ...ids, ms: Date.now() - started });
    } catch (e) {
      if (shutdown.signal.aborted) {
        await release(sb, job);
        return log("job handed back", ids);
      }
      await fail(sb, job, publicMessage(e), mayRetry(e));
      log("job failed", { ...ids, error: publicMessage(e), code: errorCode(e) });
    }
  }

  async function doBatch(batch: ClaimedBatch) {
    const started = Date.now();
    const ids = { batch: batch.id, step: batch.status };
    const step = batch.status === "splitting" ? splitBatch : applyBatch;
    try {
      const count = await work(() => heartbeatBatch(sb, batch), () => step(batch, store, intakeDb));
      log("batch done", { ...ids, count, ms: Date.now() - started });
    } catch (e) {
      if (shutdown.signal.aborted) {
        await releaseBatch(sb, batch);
        return log("batch handed back", ids);
      }
      await failBatch(sb, batch, publicMessage(e), mayRetry(e));
      log("batch failed", { ...ids, error: publicMessage(e), code: errorCode(e) });
    }
  }

  async function housekeeping() {
    const removed = {
      exports: await expireExports(sb).catch(() => 0),
      batchOriginals: await purgeBatchOriginals(sb).catch(() => 0),
      intakeLeftovers: await purgeIntakeLeftovers(sb).catch(() => 0),
    };
    if (Object.values(removed).some(Boolean)) log("old files removed", removed);
  }

  /** Each takes one piece of work if there is any, and says whether it did. */
  const turns = [
    async () => {
      const job = await claim(sb);
      healthy();
      if (job) await doJob(job);
      return !!job;
    },
    async () => {
      const batch = await claimBatch(sb);
      if (batch) await doBatch(batch);
      return !!batch;
    },
  ];

  // Without the converter every job would fail and use up its attempts, so wait for it first.
  while (CONVERTER && !stopping && !(await pingConverter(CONVERTER))) await sleep(1000);
  log("worker started");

  let lastSweep = 0;
  while (!stopping) {
    try {
      if (CONVERTER && !(await pingConverter(CONVERTER))) throw new Error("converter is not answering");
      const leftovers = await sweepJobDirs();
      if (leftovers) log("leftover job files removed", { count: leftovers });
      if (Date.now() - lastSweep > 3_600_000) {
        lastSweep = Date.now();
        await housekeeping();
      }
      // Case jobs and bulk uploads take turns, so a run of either never starves the other.
      turns.reverse();
      const worked = (await turns[0]!()) || (!stopping && (await turns[1]!()));
      if (!worked && !stopping) await sleep(IDLE_MS);
    } catch (e) {
      // Nothing is lost: a job whose lease runs out is taken up again.
      log("queue error", { error: (e as Error).message.slice(0, 200) });
      if (!stopping) await sleep(IDLE_MS * 4);
    }
  }
  log("worker stopped");
  process.exit(0);
}

main().catch((e) => {
  log("fatal", { error: (e as Error).message });
  process.exit(1);
});
