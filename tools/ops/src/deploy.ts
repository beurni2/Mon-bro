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
//   1. the checkout is clean, holds no ignored file where the image's context reads, and its HEAD is
//      GITHUB_SHA, the commit the workflow was started for;
//   2. no image is left under the local tag, then the image is built and checked: the API's by
//      services/api/scripts/image.ts, the site's and Studio's by `docker build` and web-image.ts;
//   3. `flyctl auth docker`, with that app's deploy token alone, logs Docker in to the registry in a
//      folder made here, given to flyctl and Docker as HOME and DOCKER_CONFIG and removed at the end,
//      and the login is checked to be in that folder's file, not in a credential helper;
//   4. the image is tagged `registry.fly.io/<app>:sha-<commit>-run-<run>-<attempt>` and pushed, and
//      the digest read;
//   5. `flyctl deploy` with infra/<app>/fly.toml and that tag;
//   6. every Machine of the app, started or stopped, has the pushed digest (flyctl updates a stopped
//      Machine and leaves it stopped: v0.5.28's deploy/machines_launchinput.go, `shouldSkipLaunch`),
//      and each process group infra/<app>/fly.toml names (the API's `app` and `worker`) has one, in
//      no other group (flyctl's deploy makes one for a new group and destroys those of a group no
//      longer named: Fly's docs, "Run multiple process groups in an app");
//   7. the app's public health path answers 200 over HTTPS, which starts a stopped Machine;
//   8. listed again, every Machine has the pushed digest and at least one is started, of each group
//      named: the worker has no HTTP check, so nothing else would show it stopped.
// A step that fails prints the last lines its program wrote, through the redactor (output.ts).

import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEV_APPS, readVariables, type DevApp } from "./environment.ts";
import { DEPLOY_MS, deployArgs, flyFor, imageTag, type Build } from "./fly.ts";
import { OpsError } from "./ops-error.ts";
import type { Spawn, Spawned } from "./spawn.ts";
import { checkWebImage } from "./web-image.ts";

/** The path each app's Fly check asks (infra/<app>/fly.toml), asked again once the deploy is done. */
export const HEALTH: Readonly<Record<DevApp, string>> = {
  api: "/v1/health",
  site: "/",
  studio: "/connexion",
};

/** The image each build leaves on the runner, before it is tagged for the registry (the API's: scripts/image.ts's TAG). */
export const LOCAL_TAG: Readonly<Record<DevApp, string>> = {
  api: "monbro-api:build",
  site: "monbro-site:build",
  studio: "monbro-studio:build",
};

const COMMIT = /^[0-9a-f]{40}$/u;
const RUN = /^[0-9]{1,20}$/u;
const ATTEMPT = /^[0-9]{1,4}$/u;
const DIGEST = /\bdigest: (sha256:[0-9a-f]{64})\b/u;
const BUILD_MS = 30 * 60 * 1000;
const PUSH_MS = 15 * 60 * 1000;
const QUICK_MS = 60_000;
const HEALTH_MS = 3 * 60 * 1000;
const TAIL_LINES = 20;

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

/** The last lines a program wrote (its errors, or else its output), each cut short: where a failure says why. */
export function tailOf(result: Spawned): string[] {
  const text = result.stderr.trim() === "" ? result.stdout : result.stderr;
  return text
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== "")
    .slice(-TAIL_LINES)
    .map((line) => (line.length > 300 ? `${line.slice(0, 300)}…` : line));
}

export interface Machine {
  readonly id: string;
  readonly state: string;
  readonly digest: string | undefined;
  /** Its process group (`config.metadata.fly_process_group`), if it names one. */
  readonly group: string | undefined;
}

/**
 * The process groups an app's fly.toml names in `[processes]`, by name; none when it has no such
 * table (the image's own command alone). Only `name = "command"` lines are read there; any other
 * refuses the deploy.
 */
export function processGroups(flyToml: string): string[] {
  const lines = flyToml.split("\n").map((line) => line.trim());
  const start = lines.indexOf("[processes]");
  if (start < 0) return [];
  const groups: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("[")) break;
    if (line === "" || line.startsWith("#")) continue;
    const name = /^([a-z][a-z0-9_-]{0,30}) = "[^"\\]+"$/u.exec(line)?.[1];
    if (name === undefined) throw new OpsError("deploy: fly.toml's [processes] has a line the deploy doesn't read");
    groups.push(name);
  }
  if (groups.length === 0) throw new OpsError("deploy: fly.toml's [processes] names no process group");
  return groups;
}

/** Every Machine's id, state, the digest it has and its process group, from `machines list --json`. */
export function machinesOf(stdout: string): Machine[] {
  let answer: unknown;
  try {
    answer = JSON.parse(stdout);
  } catch {
    throw new OpsError("deploy: flyctl's list of Machines isn't JSON");
  }
  if (answer === null) return [];
  if (!Array.isArray(answer)) throw new OpsError("deploy: flyctl's list of Machines isn't a list");
  return (answer as unknown[]).map((entry) => {
    const machine = record(entry);
    const id = machine?.["id"];
    if (typeof id !== "string" || !/^[0-9a-f]{14}$/u.test(id)) {
      throw new OpsError("deploy: flyctl's list of Machines has an entry without a Machine's id");
    }
    const state = machine?.["state"];
    const fromRef = record(machine?.["image_ref"])?.["digest"];
    const config = record(machine?.["config"]);
    const image = config?.["image"];
    const fromImage = typeof image === "string" ? image.split("@")[1] : undefined;
    const group = record(config?.["metadata"])?.["fly_process_group"];
    return {
      id,
      state: typeof state === "string" ? state : "unknown",
      digest: typeof fromRef === "string" && fromRef !== "" ? fromRef : fromImage,
      group: typeof group === "string" && group !== "" ? group : undefined,
    };
  });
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

/**
 * What an image's context may read, from its allowlist (infra/<app>/Dockerfile.dockerignore): the
 * paths it lets in, and the rules that then drop files inside them. Only the forms the allowlists use
 * are read (`*` first, `!<path>`, `**\/<name or *.ext>`); any other rule refuses the deploy.
 */
export function contextRules(text: string): { allowed: string[]; dropped: RegExp[] } {
  const rules = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
  if (rules[0] !== "*") throw new OpsError("deploy: the image's allowlist doesn't start by refusing everything");
  const allowed: string[] = [];
  const dropped: RegExp[] = [];
  for (const rule of rules.slice(1)) {
    if (/^![A-Za-z0-9._/-]+$/u.test(rule) && !rule.slice(1).split("/").includes("..")) allowed.push(rule.slice(1));
    else if (/^\*\*\/[A-Za-z0-9._*-]+$/u.test(rule)) {
      const name = rule.slice(3).replace(/[.]/gu, "\\.").replace(/\*/gu, "[^/]*");
      dropped.push(new RegExp(`^${name}$`, "u"));
    } else throw new OpsError("deploy: the image's allowlist has a rule the deploy doesn't read");
  }
  return { allowed, dropped };
}

/** Whether a dropping rule matches a segment of `path` (a dropped folder drops what it holds). */
const droppedPath = (path: string, dropped: readonly RegExp[]) =>
  path.split("/").some((segment) => dropped.some((rule) => rule.test(segment)));

export async function deploy(input: DeployInput): Promise<void> {
  const { app, spawn, repo, say } = input;
  const sleep = input.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const name = DEV_APPS[app].name;
  const variables = readVariables(input.env, ["GITHUB_SHA", "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"]);
  const build: Build = {
    commit: variables.GITHUB_SHA,
    run: variables.GITHUB_RUN_ID,
    attempt: variables.GITHUB_RUN_ATTEMPT,
  };
  if (!COMMIT.test(build.commit)) throw new OpsError("deploy: GITHUB_SHA isn't a commit's 40 hexadecimal digits");
  if (!RUN.test(build.run) || !ATTEMPT.test(build.attempt)) {
    throw new OpsError("deploy: GITHUB_RUN_ID and GITHUB_RUN_ATTEMPT must be numbers");
  }
  const refuse = (result: Spawned, message: string): never => {
    for (const line of tailOf(result)) say(`  | ${line}`);
    throw new OpsError(`${message}: ${failed(result)}`);
  };

  // 1. The checkout is that commit, as it is: the build takes the files, not the commit, so neither a
  //    change nor a file git ignores may stand where the image's context reads.
  const status = await spawn("git", ["-C", repo, "status", "--porcelain", "--untracked-files=all"], {
    timeoutMs: QUICK_MS,
  });
  if (status.code !== 0) refuse(status, "deploy: git couldn't read the checkout");
  if (status.stdout.trim() !== "") throw new OpsError("deploy: refused: the checkout has changes or untracked files");
  const head = await spawn("git", ["-C", repo, "rev-parse", "HEAD"], { timeoutMs: QUICK_MS });
  if (head.code !== 0 || head.stdout.trim() !== build.commit) {
    throw new OpsError("deploy: refused: the checkout's HEAD isn't GITHUB_SHA");
  }
  const rules = contextRules(await readFile(join(repo, "infra", app, "Dockerfile.dockerignore"), "utf8"));
  const groups = processGroups(await readFile(join(repo, "infra", app, "fly.toml"), "utf8"));
  const ignored = await spawn(
    "git",
    ["-C", repo, "ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--", ...rules.allowed],
    { timeoutMs: QUICK_MS },
  );
  if (ignored.code !== 0) refuse(ignored, "deploy: git couldn't list the ignored files");
  const strays = ignored.stdout.split("\0").filter((path) => path !== "" && !droppedPath(path, rules.dropped));
  if (strays.length > 0) {
    throw new OpsError(
      `deploy: refused: the checkout holds ${String(strays.length)} file(s) git ignores where the image's context reads`,
    );
  }
  say(`deploy: ${name}, commit ${build.commit.slice(0, 12)}, run ${build.run} attempt ${build.attempt}`);

  // 2. Nothing left under the local tag, then built and checked.
  const docker = (args: readonly string[], options: { timeoutMs?: number; env?: Record<string, string> } = {}) =>
    spawn("docker", args, { timeoutMs: options.timeoutMs ?? QUICK_MS, ...(options.env ? { env: options.env } : {}) });
  await docker(["image", "rm", "--force", LOCAL_TAG[app]]);
  const left = await docker(["image", "inspect", LOCAL_TAG[app]]);
  if (left.code === 0) throw new OpsError(`deploy: an earlier ${LOCAL_TAG[app]} is there and couldn't be removed`);
  if (app === "api") {
    const built = await spawn("node", ["services/api/scripts/image.ts"], { cwd: repo, timeoutMs: BUILD_MS });
    if (built.code !== 0) refuse(built, "deploy: the API's image wasn't built or failed its check");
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
        `org.opencontainers.image.revision=${build.commit}`,
        ".",
      ],
      { cwd: repo, timeoutMs: BUILD_MS },
    );
    if (built.code !== 0) refuse(built, `deploy: the ${app} image wasn't built`);
    for (const line of await checkWebImage({ spawn, fetch: input.fetch, app, image: LOCAL_TAG[app], sleep })) say(line);
  }
  say(`deploy: ${LOCAL_TAG[app]} built and checked`);

  const folder = await mkdtemp(join(tmpdir(), "monbro-deploy-"));
  try {
    // 3. Docker logged in to the registry with this app's token, in a folder of this run's, which is
    //    flyctl's home too: were docker missing from its PATH, flyctl would write $HOME/.docker/config.json,
    //    the same file. A credential helper would keep the login elsewhere, so none may be named.
    const dockerConfig = join(folder, ".docker");
    await mkdir(dockerConfig, { mode: 0o700 });
    const fly = flyFor(spawn, { ...input.env, HOME: folder }, app, dockerConfig);
    const login = await fly.run(["auth", "docker"]);
    if (login.code !== 0) refuse(login, "deploy: flyctl couldn't log Docker in to Fly's registry");
    const problem = loginProblem(await readFile(join(dockerConfig, "config.json"), "utf8").catch(() => undefined));
    if (problem !== undefined) throw new OpsError(`deploy: refused: after flyctl's login, ${problem}`);
    const pushing = { env: { DOCKER_CONFIG: dockerConfig } };

    // 4. Tagged with the build and pushed.
    const tag = imageTag(app, build);
    const tagged = await docker(["tag", LOCAL_TAG[app], tag], pushing);
    if (tagged.code !== 0) refuse(tagged, "deploy: docker couldn't tag the image");
    const pushed = await docker(["push", tag], { ...pushing, timeoutMs: PUSH_MS });
    if (pushed.code !== 0) refuse(pushed, `deploy: docker couldn't push ${tag}`);
    const digest = pushedDigest(pushed.stdout);
    if (digest === undefined) throw new OpsError(`deploy: docker's push of ${tag} named no digest`);
    say(`deploy: pushed ${tag}@${digest}`);

    // 5. Deployed by that tag.
    const deployed = await fly.run(deployArgs(app, repo, build), undefined, DEPLOY_MS);
    if (deployed.code !== 0) refuse(deployed, `deploy: flyctl's deploy of ${name} failed`);

    // 6. Every Machine, started or stopped, has what was pushed.
    const listMachines = async () => {
      const listed = await fly.run(["machines", "list", "--app", name, "--json"]);
      if (listed.code !== 0) refuse(listed, `deploy: flyctl couldn't list ${name}'s Machines`);
      const machines = machinesOf(listed.stdout);
      if (machines.length === 0) throw new OpsError(`deploy: ${name} has no Machine`);
      const other = machines.filter((machine) => machine.digest !== digest);
      if (other.length > 0) {
        throw new OpsError(
          `deploy: ${other.map((machine) => machine.id).join(", ")} of ${name} doesn't have the pushed digest`,
        );
      }
      if (groups.length > 0) {
        const stray = machines.filter((machine) => machine.group === undefined || !groups.includes(machine.group));
        if (stray.length > 0) {
          throw new OpsError(
            `deploy: ${stray.map((machine) => machine.id).join(", ")} of ${name} is in no process group fly.toml names`,
          );
        }
        const missing = groups.filter((group) => !machines.some((machine) => machine.group === group));
        if (missing.length > 0) {
          throw new OpsError(`deploy: ${name} has no Machine in its process group(s) ${missing.join(", ")}`);
        }
      }
      return machines;
    };
    const described = (machine: Machine) =>
      `${machine.id} (${machine.group === undefined ? "" : `${machine.group}, `}${machine.state})`;
    const machines = await listMachines();
    say(`deploy: ${machines.map(described).join(", ")} of ${name} have ${digest}`);

    // 7. Fly's proxy answers, over HTTPS, from the app, starting a stopped Machine.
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

    // 8. What answered runs what was pushed.
    const after = await listMachines();
    const started = after.filter((machine) => machine.state === "started");
    if (started.length === 0)
      throw new OpsError(`deploy: no Machine of ${name} is started after its health path answered`);
    const idle = groups.filter((group) => !started.some((machine) => machine.group === group));
    if (idle.length > 0) {
      throw new OpsError(`deploy: no Machine of ${name}'s process group(s) ${idle.join(", ")} is started`);
    }
    const startedNames = started.map((machine) =>
      machine.group === undefined ? machine.id : `${machine.id} (${machine.group})`,
    );
    say(`deploy: ${startedNames.join(", ")} of ${name} started on ${digest}`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** What's wrong with Docker's configuration after `auth docker`, or nothing; it never quotes the file. */
export function loginProblem(text: string | undefined): string | undefined {
  if (text === undefined) return "the run's folder holds no Docker configuration";
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return "Docker's configuration isn't JSON";
  }
  const config = record(parsed);
  if (config === undefined) return "Docker's configuration isn't an object";
  if ("credsStore" in config || "credHelpers" in config) {
    return "Docker's configuration names a credential helper, which would keep the login outside the run's folder";
  }
  const auth = record(record(config["auths"])?.["registry.fly.io"])?.["auth"];
  if (typeof auth !== "string" || auth === "") return "Docker's configuration holds no login for registry.fly.io";
  return undefined;
}
