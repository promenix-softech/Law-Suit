import { startConverter } from "./converter";

/** Entry point of the converter container. It is given no keys, and refuses to start with one. */
for (const name of ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SERVICE_ROLE_KEY_FILE", "SUPABASE_SECRET_KEY"]) {
  if (process.env[name]) {
    console.error(`${name} must not be set on the converter`);
    process.exit(1);
  }
}

const socket = process.env.CONVERTER_SOCKET ?? "/ipc/converter.sock";
const root = process.env.JOB_TMP ?? "/jobs";
// Group-only access: the worker shares this group, nobody else does.
process.umask(0o007);
const server = await startConverter(socket, root);
console.log(JSON.stringify({ at: new Date().toISOString(), msg: "converter started" }));
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close();
    process.exit(0);
  });
}
