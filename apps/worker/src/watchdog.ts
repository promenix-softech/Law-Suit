import { Worker } from "node:worker_threads";

/**
 * Ends this process when its main thread has been stuck for `limitMs`. A stuck thread answers
 * neither timers nor signals, so the lease, the job limit and the health check cannot help, and
 * Docker restarts only containers that exit. The job is then tried again, three times at most.
 */
export function startWatchdog(limitMs = 120_000): void {
  const beat = new Int32Array(new SharedArrayBuffer(4));
  const thread = new Worker(
    `const { beat, limitMs } = require("node:worker_threads").workerData;
     let last = -1, since = Date.now();
     setInterval(() => {
       const now = Atomics.load(beat, 0);
       if (now !== last) { last = now; since = Date.now(); }
       else if (Date.now() - since > limitMs) process.kill(process.pid, "SIGKILL");
     }, Math.min(5000, limitMs / 4));`,
    { eval: true, workerData: { beat, limitMs }, execArgv: [] },
  );
  thread.unref();
  setInterval(() => Atomics.add(beat, 0, 1), Math.min(1000, limitMs / 10)).unref();
}
