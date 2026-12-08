// `deploy`: puts one commit's image of one of `dev`'s apps on Fly (docs/plans/stage-0-deploy.md
// section 3; docs/TECH-DESIGN.md section 8; T57). What runs on Fly is the image that was checked:
// it is built and checked here, pushed to the app's repository of Fly's registry under the commit's
// tag, deployed by that tag, and each started Machine is then read back to run the pushed digest
// (flyctl resolves a tag through Fly's API and records `<tag>@<digest>`: its
// internal/build/imgsrc/remote_image_resolver.go at v0.5.28). Adapted from Tadayo's
// tools/ops/src/deploy-branch.ts (beurni2/tadayo at 9e4fda0, ADR-018), which builds on Fly's builder
// instead.
//
// In this order, each step stopping the rest:
//   1. the checkout is clean and its HEAD is GITHUB_SHA, the commit the workflow was started for;
//   2. the image is built and checked: the API's by services/api/scripts/image.ts, the site's and
//      Studio's by `docker build` and web-image.ts;
//   3. `flyctl auth docker`, with that app's deploy token alone, logs Docker in to the registry in a
//      configuration folder made here and removed at the end, so the credential outlives no run;
//   4. the image is tagged `registry.fly.io/<app>:sha-<commit>` and pushed, and the digest read;
//   5. `flyctl deploy` with infra/<app>/fly.toml and that tag;
//   6. every started Machine runs the pushed digest, and at least one is started;
//   7. the app's public health path answers 200 over HTTPS.

import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEV_APPS, readVariables, type DevApp } from "./environment.ts";
import { DEPLOY_MS, deployArgs, flyFor, imageTag, why } from "./fly.ts";
import { OpsError } from "./ops-error.ts";
import type { Spawn, Spawned } from "./spawn.ts";
import { checkWebImage } from "./web-image.ts";

/** The path each app's Fly check asks (infra/<app>/fly.toml), asked again once the deploy is done. */
export const HEALTH: Readonly<Record<DevApp, string>> = {
  api: "/v1/health",
  site: "/",
  studio: "/connexion",
};

/** The image each build leaves on the runner, before it is tagged for the registry. */
export const LOCAL_TAG: Readonly<Record<DevApp, string>> = {
  api: "monbro-api:build",
  site: "monbro-site:build",
  studio: "monbro-studio:build",
};

const COMMIT = /^[0-9a-f]{40}$/u;
const DIGEST = /\bdigest: (sha256:[0-9a-f]{64})\b/u;
const BUILD_MS = 30 * 60 * 1000;
const PUSH_MS = 15 * 60 * 1000;
const QUICK_MS = 60_000;
const HEALTH_MS = 3 * 60 * 1000;

export interface DeployInput {
  readonly app: DevApp;
  readonly spawn: Spawn;
  readonly fetch: typeof fetch;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** The checkout the workflow made: where git, docker and the API's image script run. */
  readonly repo: string;
  readonly say: (line: string) => void;
  /** Waits between health asks (tests pass one that returns at once). */
  readonly sleep?: (ms: number) => Promise<void>;
}

const failed = (result: Spawned) =>
  result.timedOut ? "it ran out of time" : `exit code ${result.code === null ? "none" : String(result.code)}`;

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

/** Each started Machine's id and the digest it runs, from `machines list --json`. */
export function startedMachines(stdout: string): { id: string; digest: string | undefined }[] {
  let answer: unknown;
  try {
    answer = JSON.parse(stdout);
  } catch {
    throw new OpsError("deploy: flyctl's list of Machines isn't JSON");
  }
  if (answer === null) return [];
  if (!Array.isArray(answer)) throw new OpsError("deploy: flyctl's list of Machines isn't a list");
  const started: { id: string; digest: string | undefined }[] = [];
  for (const entry of answer as unknown[]) {
    const machine = record(entry);
    const id = machine?.["id"];
    if (typeof id !== "string" || !/^[0-9a-f]{14}$/u.test(id)) {
      throw new OpsError("deploy: flyctl's list of Machines has an entry without a Machine's id");
    }
    if (machine?.["state"] !== "started") continue;
    const fromRef = record(machine["image_ref"])?.["digest"];
    const image = record(machine["config"])?.["image"];
    const fromImage = typeof image === "string" ? image.split("@")[1] : undefined;
    const digest = typeof fromRef === "string" && fromRef !== "" ? fromRef : fromImage;
    started.push({ id, digest });
  }
  return started;
}

/** The pushed digest, from `docker push`'s last lines (`<tag>: digest: sha256:… size: …`). */
export function pushedDigest(stdout: string): string | undefined {
  const lines = stdout.trim().split("\n").reverse();
  for (const line of lines) {
    const found = DIGEST.exec(line)?.[1];
    if (found !== undefined) return found;
  }
  return undefined;
}

export async function deploy(input: DeployInput): Promise<void> {
  const { app, spawn, repo, say } = input;
  const sleep = input.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const name = DEV_APPS[app].name;
  const commit = readVariables(input.env, ["GITHUB_SHA"]).GITHUB_SHA;
  if (!COMMIT.test(commit)) throw new OpsError("deploy: GITHUB_SHA isn't a commit's 40 hexadecimal digits");

  // 1. The checkout is that commit, as it is: the build takes the files, not the commit.
  const status = await spawn("git", ["-C", repo, "status", "--porcelain", "--untracked-files=all"], {
    timeoutMs: QUICK_MS,
  });
  if (status.code !== 0) throw new OpsError(`deploy: git couldn't read the checkout: ${failed(status)}`);
  if (status.stdout.trim() !== "") throw new OpsError("deploy: refused: the checkout has changes or untracked files");
  const head = await spawn("git", ["-C", repo, "rev-parse", "HEAD"], { timeoutMs: QUICK_MS });
  if (head.code !== 0 || head.stdout.trim() !== commit) {
    throw new OpsError("deploy: refused: the checkout's HEAD isn't GITHUB_SHA");
  }
  say(`deploy: ${name}, commit ${commit.slice(0, 12)}`);

  // 2. Built and checked.
  if (app === "api") {
    const built = await spawn("node", ["services/api/scripts/image.ts"], { cwd: repo, timeoutMs: BUILD_MS });
    if (built.code !== 0)
      throw new OpsError(`deploy: the API's image wasn't built or failed its check: ${failed(built)}`);
  } else {
    const built = await spawn(
      "docker",
      [
        "build",
        "--file",
        `infra/${app}/Dockerfile`,
        "--tag",
        LOCAL_TAG[app],
        "--label",
        `org.opencontainers.image.revision=${commit}`,
        ".",
      ],
      { cwd: repo, timeoutMs: BUILD_MS },
    );
    if (built.code !== 0) throw new OpsError(`deploy: the ${app} image wasn't built: ${failed(built)}`);
    for (const line of await checkWebImage({ spawn, fetch: input.fetch, app, image: LOCAL_TAG[app], sleep })) say(line);
  }
  say(`deploy: ${LOCAL_TAG[app]} built and checked`);

  const folder = await mkdtemp(join(tmpdir(), "monbro-deploy-"));
  try {
    // 3. Docker logged in to the registry with this app's token, in a folder of this run's.
    const dockerConfig = join(folder, "docker");
    await mkdir(dockerConfig, { mode: 0o700 });
    const fly = flyFor(spawn, input.env, app, dockerConfig);
    const login = await fly.run(["auth", "docker"]);
    if (login.code !== 0) throw new OpsError(`deploy: flyctl couldn't log Docker in to Fly's registry: ${why(login)}`);
    const docker = (args: readonly string[], timeoutMs = QUICK_MS) =>
      spawn("docker", args, { env: { DOCKER_CONFIG: dockerConfig }, timeoutMs });

    // 4. Tagged with the commit and pushed.
    const tag = imageTag(app, commit);
    const tagged = await docker(["tag", LOCAL_TAG[app], tag]);
    if (tagged.code !== 0) throw new OpsError(`deploy: docker couldn't tag the image: ${failed(tagged)}`);
    const pushed = await docker(["push", tag], PUSH_MS);
    if (pushed.code !== 0) throw new OpsError(`deploy: docker couldn't push ${tag}: ${failed(pushed)}`);
    const digest = pushedDigest(pushed.stdout);
    if (digest === undefined) throw new OpsError(`deploy: docker's push of ${tag} named no digest`);
    say(`deploy: pushed ${tag}@${digest}`);

    // 5. Deployed by that tag.
    const deployed = await fly.run(deployArgs(app, repo, commit), undefined, DEPLOY_MS);
    if (deployed.code !== 0) throw new OpsError(`deploy: flyctl's deploy of ${name} failed: ${why(deployed)}`);

    // 6. Every started Machine runs what was pushed.
    const listed = await fly.run(["machines", "list", "--app", name, "--json"]);
    if (listed.code !== 0) throw new OpsError(`deploy: flyctl couldn't list ${name}'s Machines: ${why(listed)}`);
    const started = startedMachines(listed.stdout);
    if (started.length === 0) throw new OpsError(`deploy: no Machine of ${name} is started`);
    const other = started.filter((machine) => machine.digest !== digest);
    if (other.length > 0) {
      throw new OpsError(
        `deploy: ${other.map((machine) => machine.id).join(", ")} of ${name} doesn't run the pushed digest`,
      );
    }
    say(`deploy: ${started.map((machine) => machine.id).join(", ")} of ${name} run ${digest}`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }

  // 7. Fly's proxy answers, over HTTPS, from the app.
  const url = `https://${name}.fly.dev${HEALTH[app]}`;
  const deadline = Date.now() + HEALTH_MS;
  let last: number | undefined;
  for (;;) {
    try {
      const response = await input.fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
      last = response.status;
      await response.body?.cancel();
    } catch {
      last = undefined;
    }
    if (last === 200 || Date.now() >= deadline) break;
    await sleep(5_000);
  }
  if (last !== 200) {
    throw new OpsError(`deploy: ${url} didn't answer 200 (last: ${last === undefined ? "no answer" : String(last)})`);
  }
  say(`deploy: ${url} answered 200`);
}
