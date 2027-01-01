/**
 * Keeps a claimed job ours while it runs. The database hands a job to another worker when its
 * lease is not renewed for 15 minutes (batches: 30), so the lease is renewed every minute. When
 * the lease turns out to be lost, or the worker is told to stop, the work is abandoned at once.
 */
export class LeaseLost extends Error {
  constructor() {
    super("The job was taken over");
    this.name = "LeaseLost";
  }
}

export interface Lease {
  /** Renews; false when the job is no longer ours. May throw on network trouble (tried again). */
  beat(): Promise<boolean>;
  /** Aborts when the worker must stop. */
  stop?: AbortSignal;
  everyMs?: number;
}

export async function underLease<T>(lease: Lease, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const lost = new AbortController();
  const signal = lease.stop ? AbortSignal.any([lost.signal, lease.stop]) : lost.signal;
  const timer = setInterval(() => {
    lease.beat().then(
      (ours) => ours || lost.abort(new LeaseLost()),
      () => undefined,
    );
  }, lease.everyMs ?? 60_000);
  let onAbort = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason ?? new Error("Stopped"));
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
  });
  const running = fn(signal);
  // When we stop waiting, the work still unwinds (converters are killed, temp dirs removed).
  running.catch(() => undefined);
  try {
    return await Promise.race([running, aborted]);
  } catch (e) {
    if (signal.aborted) await Promise.race([running.catch(() => undefined), new Promise((r) => setTimeout(r, 10_000))]);
    throw e;
  } finally {
    clearInterval(timer);
    signal.removeEventListener("abort", onAbort);
  }
}
