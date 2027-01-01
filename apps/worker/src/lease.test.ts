import { describe, expect, it } from "vitest";
import { LeaseLost, underLease } from "./lease";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Work that only ends when told to, like a converter run. */
const untilAborted = (signal: AbortSignal) => new Promise<void>((_, no) => signal.addEventListener("abort", () => no(new Error("killed"))));

describe("underLease", () => {
  it("renews while the work runs and stops renewing afterwards", async () => {
    let beats = 0;
    const res = await underLease({ everyMs: 5, beat: async () => !!++beats }, async () => (await sleep(40), "done"));
    expect(res).toBe("done");
    expect(beats).toBeGreaterThan(1);
    const after = beats;
    await sleep(20);
    expect(beats).toBe(after);
  });

  it("abandons the work when the job was taken over", async () => {
    await expect(underLease({ everyMs: 5, beat: async () => false }, untilAborted)).rejects.toBeInstanceOf(LeaseLost);
  });

  it("keeps going through network trouble", async () => {
    const beat = async () => {
      throw new Error("offline");
    };
    expect(await underLease({ everyMs: 5, beat }, async () => (await sleep(25), 1))).toBe(1);
  });

  it("abandons the work on shutdown", async () => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(new Error("Stopping")), 10);
    await expect(underLease({ beat: async () => true, stop: stop.signal }, untilAborted)).rejects.toThrow("Stopping");
  });
});
