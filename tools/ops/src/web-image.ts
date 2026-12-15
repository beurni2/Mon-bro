// The check of the site's and Studio's images (docs/plans/stage-0-deploy.md section 2; T57),
// as the API's own image is checked by services/api/scripts/image.ts: what the image is configured to
// run, what it holds, and that it starts and answers. `ops deploy` runs it on the image it built,
// before anything is pushed (deploy.ts). Docker runs through `spawn`, so the tests give it a fake.
//
// Nothing an image prints is said: a failure names the check, a path count or the status asked.

import { randomBytes } from "node:crypto";
import { OpsError } from "./ops-error.ts";
import type { Spawn, Spawned } from "./spawn.ts";

export type WebApp = "site" | "studio";

interface WebImage {
  /** The path Fly's check asks (infra/<app>/fly.toml), which answers without the API. */
  readonly health: string;
  /** What the server needs to start: test values, never `dev`'s (Studio refuses to start without them). */
  readonly env: () => Record<string, string>;
}

export const WEB_IMAGES: Readonly<Record<WebApp, WebImage>> = {
  site: { health: "/", env: () => ({}) },
  studio: {
    health: "/connexion",
    // An API at a port nothing listens on, and a fresh key: the sign-in page reads neither.
    env: () => ({
      MONBRO_API_URL: "http://127.0.0.1:9",
      MONBRO_STUDIO_COOKIE_KEY: randomBytes(32).toString("base64url"),
    }),
  },
};

export const WEB_COMMAND = ["node", "--disable-sigusr1", "server.js"] as const;
const ENTRYPOINT = ["docker-entrypoint.sh"];
const PORT = "3000/tcp";
/** The packages only a build or a test needs, by the folder each installs as. */
export const DEV_TOOLS = [
  "vitest",
  "eslint",
  "typescript",
  "prettier",
  "playwright",
  "@playwright",
  "@types",
  "@axe-core",
  "@stoplight",
] as const;
const SECRET_LIKE =
  /SECRET|TOKEN|PASSWORD|API_?KEY|SERVICE_?KEY|COOKIE_KEY|SESSION_KEY|TOTP_KEY|PICKUP_KEY|DATABASE_URL|DEV_TEST_CODES/iu;
const QUICK_MS = 60_000;
const START_MS = 60_000;
const STOP_SECONDS = 10;

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

const same = (value: unknown, wanted: readonly string[]) =>
  Array.isArray(value) && value.length === wanted.length && value.every((item, index) => item === wanted[index]);

/** What's wrong with an image's configuration, from `docker image inspect`'s first entry. */
export function configProblems(app: WebApp, inspected: unknown): string[] {
  const config = record(record(Array.isArray(inspected) ? inspected[0] : undefined)?.["Config"]);
  if (config === undefined) return ["docker gave no configuration for the image"];
  const problems: string[] = [];
  if (config["User"] !== "node") problems.push("it doesn't run as node");
  if (!same(config["Entrypoint"], ENTRYPOINT)) problems.push("its entrypoint isn't the base's docker-entrypoint.sh");
  if (!same(config["Cmd"], WEB_COMMAND)) problems.push(`its command isn't ${WEB_COMMAND.join(" ")}`);
  if (config["WorkingDir"] !== `/app/apps/${app}`) problems.push(`it doesn't start in /app/apps/${app}`);
  const ports = Object.keys(record(config["ExposedPorts"]) ?? {});
  if (!same(ports, [PORT])) problems.push("it doesn't expose port 3000 alone");
  const env = Array.isArray(config["Env"]) ? (config["Env"] as unknown[]) : [];
  const names = env.map((entry) => String(entry).split("=", 1)[0] ?? "");
  const secrets = names.filter((name) => SECRET_LIKE.test(name));
  if (secrets.length > 0) problems.push(`its configuration sets ${secrets.join(", ")}, a secret's kind of name`);
  if (!env.includes("NODE_ENV=production")) problems.push("it doesn't set NODE_ENV=production");
  return problems;
}

/** The shell script run inside the image: one line per finding, each `<kind> <path>`. */
export const LISTING = [
  // A find that can't read a folder writes a line no kind names, which fails the check.
  `exec 2>&1`,
  `find /app \\( -name '.env*' -o -name '*.test.*' \\) -print | sed 's/^/stray /'`,
  `find /app ! -user root -print | sed 's/^/owner /'`,
  `find /app -perm -o+w ! -type l -print | sed 's/^/writable /'`,
  ...DEV_TOOLS.map((tool) => `find /app -path '*/node_modules/${tool}' -prune -print | sed 's/^/tool /'`),
  `test -f /app/apps/"$1"/server.js || echo 'missing server.js'`,
].join("; ");

/** What's wrong with what the image holds, from LISTING's lines. Paths are counted, never printed. */
export function listingProblems(output: string): string[] {
  const lines = output.split("\n").filter((line) => line.trim() !== "");
  const count = (kind: string) => lines.filter((line) => line.startsWith(`${kind} `)).length;
  const problems: string[] = [];
  const kinds: [string, string][] = [
    ["stray", "a .env file or a test"],
    ["owner", "a file root doesn't own"],
    ["writable", "a file anyone may write"],
    ["tool", "a build or test tool"],
  ];
  for (const [kind, what] of kinds) {
    const found = count(kind);
    if (found > 0) problems.push(`it holds ${String(found)} × ${what}`);
  }
  if (lines.includes("missing server.js")) problems.push("it has no server.js where its command starts");
  const known = lines.filter((line) => line !== "missing server.js" && !/^(stray|owner|writable|tool) /u.test(line));
  if (known.length > 0) problems.push("its listing has lines the check doesn't know");
  return problems;
}

const failed = (result: Spawned) =>
  result.timedOut ? "it ran out of time" : `exit code ${result.code === null ? "none" : String(result.code)}`;

export interface WebImageCheck {
  readonly spawn: Spawn;
  readonly fetch: typeof fetch;
  readonly app: WebApp;
  /** The image's local tag or id. */
  readonly image: string;
  /** Waits between health asks (tests pass one that returns at once). */
  readonly sleep?: (ms: number) => Promise<void>;
}

/** Checks `image`; throws an OpsError naming every problem, or returns the lines to say. */
export async function checkWebImage(input: WebImageCheck): Promise<string[]> {
  const { spawn, app, image } = input;
  const sleep = input.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const docker = (args: readonly string[], timeoutMs = QUICK_MS) => spawn("docker", args, { timeoutMs });

  const inspected = await docker(["image", "inspect", image]);
  if (inspected.code !== 0)
    throw new OpsError(`web-image: docker couldn't inspect the ${app} image: ${failed(inspected)}`);
  let config: unknown;
  try {
    config = JSON.parse(inspected.stdout);
  } catch {
    config = undefined;
  }
  const problems = configProblems(app, config);

  // Listed as root, so every folder can be read: the server's own user is checked above.
  const listed = await docker([
    "run",
    "--rm",
    "--network",
    "none",
    "--user",
    "root",
    "--entrypoint",
    "sh",
    image,
    "-c",
    LISTING,
    "sh",
    app,
  ]);
  if (listed.code !== 0) problems.push(`its listing failed: ${failed(listed)}`);
  else problems.push(...listingProblems(listed.stdout));
  if (problems.length > 0) throw new OpsError(`web-image: the ${app} image is refused: ${problems.join("; ")}`);

  // It starts, with test values only, and answers its health path; then it stops when asked.
  const env = Object.entries(WEB_IMAGES[app].env()).flatMap(([name, value]) => ["--env", `${name}=${value}`]);
  const started = await docker(["run", "--detach", "--publish", "127.0.0.1::3000", ...env, image]);
  const container = started.stdout.trim();
  if (started.code !== 0 || !/^[0-9a-f]{12,64}$/u.test(container)) {
    throw new OpsError(`web-image: the ${app} image didn't start: ${failed(started)}`);
  }
  try {
    const port = await docker(["port", container, "3000/tcp"]);
    const hostPort = /:(\d{1,5})\s*$/mu.exec(port.stdout)?.[1];
    if (port.code !== 0 || hostPort === undefined) throw new OpsError(`web-image: the ${app} container has no port`);
    const url = `http://127.0.0.1:${hostPort}${WEB_IMAGES[app].health}`;
    const deadline = Date.now() + START_MS;
    let status: number | undefined;
    while (status !== 200 && Date.now() < deadline) {
      try {
        const response = await input.fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
        status = response.status;
        await response.body?.cancel();
      } catch {
        status = undefined;
      }
      if (status !== 200) await sleep(1_000);
    }
    if (status !== 200) {
      throw new OpsError(
        `web-image: the ${app} image didn't answer ${WEB_IMAGES[app].health} with 200 within ${String(START_MS / 1000)} s (last: ${status === undefined ? "no answer" : String(status)})`,
      );
    }
    const stopped = await docker(["stop", "--time", String(STOP_SECONDS), container], (STOP_SECONDS + 20) * 1000);
    if (stopped.code !== 0) throw new OpsError(`web-image: the ${app} container didn't stop: ${failed(stopped)}`);
    const exit = await docker(["inspect", "--format", "{{.State.ExitCode}}", container]);
    // SIGTERM ends Next's server with 143 (128 + 15), as Node does; a kill after the wait would be 137.
    if (exit.code !== 0 || !["0", "143"].includes(exit.stdout.trim())) {
      throw new OpsError(`web-image: the ${app} server didn't stop on SIGTERM within ${String(STOP_SECONDS)} s`);
    }
  } finally {
    await docker(["rm", "--force", container]);
  }
  return [
    `web-image: the ${app} image passed: runs as node, holds no test, tool or .env, answers ${WEB_IMAGES[app].health}`,
  ];
}
