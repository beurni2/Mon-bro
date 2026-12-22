// The API's image, built and checked (docs/plans/stage-0-image.md; ADR-024). `ci`'s `web` step runs
// every workspace package's `build` script, so this runs there on every branch (tools/ci/ci_steps.py):
//
//   node scripts/image.ts              build infra/api/Dockerfile from the repository's root, then check it
//   node scripts/image.ts check <tag>  check an image already built
//
// The checks run the image with no network and no configuration, as `docker run` gives it, and fail
// on the first that doesn't hold: it runs as `node`, at the Node the Dockerfile pins, through the base
// image's own entrypoint and the API's command; every module the API serves from loads, and the
// worker's (infra/api/fly.toml's second process group), with `sharp` checking an image inside it; a
// bare start of either refuses for want of DATABASE_URL, with no inspector, so it holds no
// configuration of its own; no
// test, test double, dev tool, dotfile or other stray file is inside; the API can change none of its
// files; and its settings name no secret (T57). Running it against a database is the session's check
// and `dev`'s (docs/JOURNAL.md).

import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const DOCKERFILE = "infra/api/Dockerfile";
const TAG = "monbro-api:build";
/** The base image's entrypoint, which runs the command as given, and the API's command. */
const ENTRYPOINT = ["docker-entrypoint.sh"];
const COMMAND = ["node", "--disable-sigusr1", "src/server.ts"];
/** The worker's command, infra/api/fly.toml's process group `worker` (ADR-024). */
const WORKER_COMMAND = ["node", "--disable-sigusr1", "src/worker.ts"];
/**
 * Loads the worker's modules, reads one of the evaluation's recordings and checks a small PNG with them:
 * `sharp`'s prebuilt libvips for x86-64 Linux, which only this image's platform loads, decodes and writes it
 * again.
 */
const WORKER_LOADS = [
  'const { checkFile } = await import("/app/services/api/src/media/check.ts");',
  'await import("/app/services/api/src/worker-loop.ts");',
  'const { recordingOf } = await import("/app/services/api/src/ai/eval/spoken.ts");',
  'await recordingOf("spoken-001");',
  'const sharp = (await import("sharp")).default;',
  'const png = new Uint8Array(await sharp({ create: { width: 3, height: 2, channels: 3, background: "#f5c518" } }).png().toBuffer());',
  'const checked = await checkFile(png, { contentType: "image/png", byteSize: png.length });',
  'if (!checked.ok || checked.width !== 3 || checked.height !== 2) throw new Error("sharp refused a PNG");',
].join(" ");
/** A check that runs longer than this has hung: a module that blocks as it loads, say. */
const RUN_TIMEOUT_MS = 120_000;
/** Packages only a developer or a test uses: none may reach the image. */
/** The one file in the image, but for the recordings, that isn't code or data: Supabase's root (src/db/tls.ts). */
const ROOT_CA = "/app/services/api/src/db/supabase-root-2021.crt";
const DEV_TOOLS = ["vitest", "@stoplight", "eslint", "typescript", "prettier", "@types"];
const SECRET_LIKE =
  /SECRET|TOKEN|PASSWORD|API_?KEY|SERVICE_?KEY|SESSION_KEY|TOTP_KEY|PICKUP_KEY|DATABASE_URL|DEV_TEST_CODES/i;

function fail(message: string): never {
  console.error(`image: ${message}`);
  process.exit(1);
}

/**
 * `find` tests for a dev tool anywhere under a node_modules folder: as pnpm stores it
 * (`.pnpm/vitest@…`, `.pnpm/@types+…`) and under its own name, linked or copied.
 */
export function devToolPaths(): string {
  return DEV_TOOLS.flatMap((tool) => [
    `-path '*/node_modules/${tool}'`,
    `-path '*/node_modules/.pnpm/${tool}${tool.startsWith("@") ? "+" : "@"}*'`,
  ]).join(" -o ");
}

/** A command's output; a failure ends the script with its output. */
function run(command: string, args: readonly string[]): string {
  const result = spawnSync(command, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (result.error) fail(`${command} couldn't start: ${result.error.message}`);
  if (result.status !== 0) {
    process.stderr.write(result.stdout + result.stderr);
    fail(`${command} ${args.slice(0, 2).join(" ")} failed (exit ${String(result.status)})`);
  }
  return result.stdout;
}

/** The image run once with no network and no configuration: its exit code and what it printed. */
function inside(image: string, args: readonly string[]): { status: number | null; output: string } {
  const result = spawnSync("docker", ["run", "--rm", "--network", "none", image, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: RUN_TIMEOUT_MS,
  });
  if (result.error) fail(`\`docker run ${image} ${args.join(" ")}\` failed: ${result.error.message}`);
  return { status: result.status, output: result.stdout + result.stderr };
}

/** The image run with a shell command that must succeed: what it printed. */
function shell(image: string, script: string): string {
  const { status, output } = inside(image, ["sh", "-c", script]);
  if (status !== 0) fail(`\`${script}\` failed in the image (exit ${String(status)}): ${output.trim()}`);
  return output;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The Node version infra/api/Dockerfile's base names. */
export function pinnedNode(dockerfile: string): string {
  const version = /^ARG NODE_IMAGE=node:(\d+\.\d+\.\d+)-[a-z0-9-]+@sha256:[0-9a-f]{64}$/m.exec(dockerfile)?.[1];
  if (version === undefined) fail(`${DOCKERFILE} names no base as node:<version>-<variant>@sha256:<digest>`);
  return version;
}

/** The evaluation's machine-made recordings, which the worker reads (src/ai/eval/spoken.ts; FQ97). */
const RECORDING = /^\/app\/services\/api\/src\/ai\/eval\/recordings\/spoken-\d{3}\.m4a$/;

/** The paths, outside node_modules, that aren't the source, a manifest, the lockfile or the workspace's file. */
export function strayFiles(listing: string): string[] {
  return listing
    .split("\n")
    .filter((path) => path !== "" && path !== ROOT_CA && !RECORDING.test(path))
    .filter((path) => !/\.(?:ts|json|yaml)$/.test(path) || /\/\./.test(path));
}

export function check(image: string): void {
  const config = JSON.parse(run("docker", ["image", "inspect", "--format", "{{json .Config}}", image])) as {
    User?: string;
    Env?: string[];
    Entrypoint?: string[] | null;
    Cmd?: string[] | null;
  };
  if (config.User !== "node") fail(`the image runs as ${JSON.stringify(config.User ?? "")}, not node`);
  if (!same(config.Entrypoint, ENTRYPOINT)) {
    fail(
      `the image's entrypoint is ${JSON.stringify(config.Entrypoint)}, not the base's ${JSON.stringify(ENTRYPOINT)}`,
    );
  }
  if (!same(config.Cmd, COMMAND))
    fail(`the image's command is ${JSON.stringify(config.Cmd)}, not ${JSON.stringify(COMMAND)}`);
  const uid = shell(image, "id -u").trim();
  if (uid === "0" || uid === "") fail(`a process in the image runs as uid ${uid}`);

  const node = pinnedNode(readFileSync(join(ROOT, DOCKERFILE), "utf8"));
  const version = shell(image, "node --version").trim();
  if (version !== `v${node}`) fail(`the image runs Node ${version}, not the Dockerfile's ${node}`);

  // app.ts builds the server from every route, so importing it loads every module the API serves from.
  const loaded = inside(image, ["node", "--input-type=module", "-e", 'await import("/app/services/api/src/app.ts")']);
  if (loaded.status !== 0) fail(`the API's modules don't load in the image: ${loaded.output.trim()}`);
  const worker = inside(image, ["node", "--input-type=module", "-e", WORKER_LOADS]);
  if (worker.status !== 0) fail(`the worker's modules don't load or check an image in it: ${worker.output.trim()}`);

  // The pooler's TLS reads its root only when it first connects, so a missing or changed root would
  // otherwise show only on dev.
  const pinned = inside(image, [
    "node",
    "--input-type=module",
    "-e",
    'const tls = await import("/app/services/api/src/db/tls.ts"); tls.supabaseRootCa();',
  ]);
  if (pinned.status !== 0) fail(`Supabase's root isn't in the image as src/db/tls.ts pins it: ${pinned.output.trim()}`);

  const bare = inside(image, []);
  if (
    bare.status === 0 ||
    !bare.output.includes("server: DATABASE_URL is missing") ||
    bare.output.includes("Debugger")
  ) {
    fail(
      `a bare start should refuse for want of DATABASE_URL; it said (exit ${String(bare.status)}): ${bare.output.trim()}`,
    );
  }
  const bareWorker = inside(image, WORKER_COMMAND);
  if (
    bareWorker.status === 0 ||
    !bareWorker.output.includes("worker: DATABASE_URL is missing") ||
    bareWorker.output.includes("Debugger")
  ) {
    fail(
      `a bare start of the worker should refuse for want of DATABASE_URL; it said (exit ${String(bareWorker.status)}): ${bareWorker.output.trim()}`,
    );
  }

  const tests = shell(
    image,
    "find /app -path '*/node_modules' -prune -o \\( -name '*.test.ts' -o -name testing.ts \\) -print",
  );
  if (tests.trim() !== "") fail(`test code is in the image:\n${tests}`);
  const stray = strayFiles(shell(image, "find /app -path '*/node_modules' -prune -o -type f -print"));
  if (stray.length > 0) fail(`files that aren't the API's source or manifests are in the image:\n${stray.join("\n")}`);
  const tools = shell(image, `find /app \\( ${devToolPaths()} \\) -prune -print`).trim();
  if (tools !== "") fail(`dev tools are in the image:\n${tools}`);

  const writable = shell(image, "find /app -writable -print");
  if (writable.trim() !== "") fail(`the API can change files of the image:\n${writable}`);

  const named = (config.Env ?? []).map((entry) => entry.split("=")[0] ?? "");
  const secrets = named.filter((name) => SECRET_LIKE.test(name));
  if (secrets.length > 0) fail(`the image's settings name a secret: ${secrets.join(", ")}`);

  console.log(
    `image: ${image} checked: runs \`${COMMAND.join(" ")}\` as node (uid ${uid}) on Node ${version}, loads the API, the worker ` +
      `(sharp checking a PNG) and Supabase's pinned root, refuses a bare start of either, holds no test, dev tool or stray file, ` +
      `can't change its files, and sets ${named.join(", ")}`,
  );
}

function main(argv: readonly string[]): void {
  if (argv[0] === "check") {
    if (argv[1] === undefined || argv.length !== 2) fail("usage: node scripts/image.ts check <tag>");
    check(argv[1]);
    return;
  }
  if (argv.length !== 0) fail("usage: node scripts/image.ts [check <tag>]");
  const revision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  console.log(`image: building ${DOCKERFILE} at ${revision}`);
  const built = spawnSync(
    "docker",
    ["build", "--file", DOCKERFILE, "--tag", TAG, "--label", `org.opencontainers.image.revision=${revision}`, "."],
    { cwd: ROOT, stdio: "inherit" },
  );
  if (built.error) fail(`docker couldn't start: ${built.error.message}`);
  if (built.status !== 0) fail(`docker build failed (exit ${String(built.status)})`);
  check(TAG);
}

if (import.meta.main) main(process.argv.slice(2));
