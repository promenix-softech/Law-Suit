// Container health: `worker` is healthy while the job queue has answered in the last 5 minutes,
// `converter` while it answers on its socket. Plain node, no dependencies. Exit 0 = healthy.
import { statSync } from "node:fs";
import { createConnection } from "node:net";

const fail = (why) => {
  console.error(why);
  process.exit(1);
};

if (process.argv[2] === "worker") {
  try {
    const age = Date.now() - statSync(process.env.HEALTH_FILE ?? "/tmp/healthy").mtimeMs;
    if (age > 5 * 60_000) fail(`no answer from the queue for ${Math.round(age / 60_000)} min`);
  } catch {
    fail("the queue has not answered yet");
  }
} else {
  const sock = createConnection(process.env.CONVERTER_SOCKET ?? "/ipc/converter.sock");
  setTimeout(() => fail("no answer"), 5000).unref();
  sock.on("connect", () => sock.write('{"op":"ping"}\n'));
  sock.on("error", (e) => fail(e.message));
  sock.on("data", (b) => process.exit(b.toString().includes('"ok":true') ? 0 : 1));
}
