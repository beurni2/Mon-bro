// `pnpm start`: runs the app as its image will (`output: "standalone"` in next.config.ts), so the
// smoke tests check what ships rather than `next start` on the whole workspace. Like the image, it
// puts public/ and .next/static beside the standalone server, which leaves them out, then starts
// `node server.js` on the port given (`node scripts/start.ts <port>`), on localhost only.
import { spawn } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { basename, join } from "node:path";

const port = process.argv[2];
if (port === undefined || !/^\d+$/u.test(port)) throw new Error("usage: node scripts/start.ts <port>");

// The tracing root is the repository's (next.config.ts), so the server sits at apps/<app>/.
const root = join(".next", "standalone", "apps", basename(process.cwd()));
const server = join(root, "server.js");
if (!existsSync(server)) throw new Error(`${server} is missing: run \`pnpm build\` first`);
for (const [from, to] of [
  ["public", join(root, "public")],
  [join(".next", "static"), join(root, ".next", "static")],
] as const) {
  rmSync(to, { recursive: true, force: true });
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

const child = spawn(process.execPath, [server], {
  stdio: "inherit",
  env: { ...process.env, PORT: port, HOSTNAME: "localhost", NEXT_TELEMETRY_DISABLED: "1" },
});
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => child.kill(signal));
child.on("exit", (code) => process.exit(code ?? 1));
