import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";

const run = (body: string) =>
  spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `import { startWatchdog } from "./src/watchdog.ts"; startWatchdog(400); ${body}`], {
    cwd: new URL("..", import.meta.url).pathname,
    timeout: 15_000,
  });

it("ends a process whose main thread is stuck, and leaves a busy one alone", () => {
  expect(run("setTimeout(() => { for (;;); }, 100)").signal).toBe("SIGKILL");
  expect(run("setTimeout(() => process.exit(7), 1500)").status).toBe(7);
}, 30_000);
