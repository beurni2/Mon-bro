// What the `ops` scripts ask of `flyctl` (docs/plans/stage-0-ops.md section 2; T57). One place
// knows how `flyctl` is run and what it prints, so the scripts are tested against a fake: a session
// can't run `flyctl` (docs/LIMITATIONS.md), so the argument lists and the JSON were read from its
// source (superfly/flyctl's internal/command/orgs/list.go, apps/list.go, apps/create.go and
// secrets/import.go, and superfly/fly-go's types.go, read on 8 December 2026; secrets/list.go at
// v0.5.28, the version `ops` installs, read on 15 December 2026), and the first real call is `ops
// fly-apps` on `main`. Adapted from Tadayo's tools/ops/src/fly.ts (beurni2/tadayo at
// 9e4fda0, ADR-018).
//
// A `Fly` is bound to one token and what that token is for:
// - the organization's (FLY_API_TOKEN_ORG): list the organizations and the apps, and make one of
//   `dev`'s three apps;
// - one app's deploy token (FLY_API_TOKEN_API, _SITE, _STUDIO): list the names of that app's
//   secrets (never a value: flyctl has none to give) and stage secrets on it; and,
//   for `deploy` (deploy.ts, docs/plans/stage-0-deploy.md section 3), log Docker in to that app's
//   repository of Fly's registry, deploy one commit's image there with the app's fly.toml, and list
//   the app's Machines. The token reaches `docker login` only through `flyctl auth docker`, which
//   writes it in a Docker configuration folder the deploy makes and removes.
// Every call is one of those exact argument lists, checked before any process starts. `flyctl` is
// given its token, `HOME` and `PATH`, never a shell, and runs in an empty folder of its own, so no
// `fly.toml` it finds can name an app. Secrets go on standard input, never on a command line.

import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEV_APP_NAMES, DEV_APPS, ORG_TOKEN, readVariables, type DevApp, type DevAppName } from "./environment.ts";
import { OpsError } from "./ops-error.ts";
import type { Spawn, Spawned } from "./spawn.ts";

/** An organization's slug, as Fly writes one. */
export const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/u;
/** A secret's name, as the API and Studio read theirs. */
const SECRET_NAME = /^[A-Z][A-Z0-9_]{0,63}$/u;
/**
 * A value `secrets import` reads back as written: unquoted, with no `#` (which would start a
 * comment), no quote at its start, no space and no line break (flyctl's secrets/import.go).
 */
const SECRET_VALUE = /^[A-Za-z0-9+/=:@.,_-]{1,4096}$/u;
const QUICK_MS = 120_000;
/** A rolling deploy: the image pulled, each Machine replaced and its checks passed. */
export const DEPLOY_MS = 15 * 60 * 1000;
/**
 * An image's tag in an app's repository: the commit it was built from, and the workflow run and
 * attempt that built it. A tag is never pushed twice, so Fly's API can't answer for it from a cache
 * with an earlier push's image (a rebuild of one commit makes another digest: Next's build id).
 */
export const BUILD_TAG = /^sha-[0-9a-f]{40}-run-[0-9]{1,20}-[0-9]{1,4}$/u;

/** The build an image is tagged with: its commit, and the workflow run and attempt that built it. */
export interface Build {
  readonly commit: string;
  readonly run: string;
  readonly attempt: string;
}

export type FlyScope = "org" | DevApp;

export interface Fly {
  readonly scope: FlyScope;
  /** `flyctl <args>`, if `args` is one this scope may make; else it throws before any process starts. */
  readonly run: (args: readonly string[], input?: string, timeoutMs?: number) => Promise<Spawned>;
}

/** The registry's repository of one of `dev`'s apps, and one build's tag in it. */
export const imageTag = (app: DevApp, build: Build) =>
  `registry.fly.io/${DEV_APPS[app].name}:sha-${build.commit}-run-${build.run}-${build.attempt}`;

/**
 * `flyctl deploy`'s arguments for `app`: its fly.toml (by an absolute path) and one build's image.
 * `--remote-only` has flyctl resolve the image through Fly's API alone, never from the local Docker
 * daemon, which it would otherwise prefer when `CI` is set and push again under a tag of its own
 * (flyctl v0.5.28's deploy_build.go, `NewDockerDaemonType`); with `--image` it builds nothing.
 */
export function deployArgs(app: DevApp, repo: string, build: Build): string[] {
  return [
    "deploy",
    "--config",
    join(repo, "infra", app, "fly.toml"),
    "--app",
    DEV_APPS[app].name,
    "--image",
    imageTag(app, build),
    "--remote-only",
    "--ha=false",
    "--wait-timeout",
    "10m0s",
  ];
}

const isAppName = (value: string | undefined): value is DevAppName =>
  value !== undefined && (DEV_APP_NAMES as readonly string[]).includes(value);

/** True when `args` is exactly `expected`, argument by argument. */
const exactly = (args: readonly string[], expected: readonly string[]) =>
  args.length === expected.length && args.every((arg, index) => arg === expected[index]);

/** True for an argument list `scope`'s token may be used for, and no other. */
export function allowed(scope: FlyScope, args: readonly string[]): boolean {
  if (scope === "org") {
    if (exactly(args, ["orgs", "list", "--json"]) || exactly(args, ["apps", "list", "--json"])) return true;
    const [verb, action, app, flag, org, ...rest] = args;
    return (
      verb === "apps" &&
      action === "create" &&
      isAppName(app) &&
      flag === "--org" &&
      org !== undefined &&
      SLUG.test(org) &&
      rest.length === 0
    );
  }
  const name = DEV_APPS[scope].name;
  if (exactly(args, ["secrets", "import", "--stage", "-a", name]) || exactly(args, ["auth", "docker"])) return true;
  if (exactly(args, ["secrets", "list", "-a", name, "--json"])) return true;
  if (exactly(args, ["machines", "list", "--app", name, "--json"])) return true;
  const [verb, configFlag, config, appFlag, app, imageFlag, image, ...rest] = args;
  const configPath = `/infra/${scope}/fly.toml`;
  return (
    verb === "deploy" &&
    configFlag === "--config" &&
    config !== undefined &&
    config.startsWith("/") &&
    config.endsWith(configPath) &&
    !config.split("/").includes("..") &&
    appFlag === "--app" &&
    app === name &&
    imageFlag === "--image" &&
    image !== undefined &&
    image.startsWith(`registry.fly.io/${name}:`) &&
    BUILD_TAG.test(image.slice(`registry.fly.io/${name}:`.length)) &&
    exactly(rest, ["--remote-only", "--ha=false", "--wait-timeout", "10m0s"])
  );
}

/**
 * `flyctl` for `scope`: the organization's token, or one app's deploy token. `dockerConfig`, for a
 * deploy, is the Docker configuration folder `auth docker`'s `docker login` writes to.
 */
export function flyFor(
  spawn: Spawn,
  env: Readonly<Record<string, string | undefined>>,
  scope: FlyScope,
  dockerConfig?: string,
): Fly {
  const variable = scope === "org" ? ORG_TOKEN : DEV_APPS[scope].token;
  const token = readVariables(env, [variable])[variable];
  const home = env["HOME"];
  const childEnv: Record<string, string> = { FLY_API_TOKEN: token };
  if (home !== undefined && home !== "") childEnv["HOME"] = home;
  if (dockerConfig !== undefined) childEnv["DOCKER_CONFIG"] = dockerConfig;
  return {
    scope,
    run: async (args, input, timeoutMs = QUICK_MS) => {
      if (!allowed(scope, args)) {
        throw new OpsError(`flyctl: ${variable} isn't used for that call, so it isn't made`);
      }
      const cwd = await mkdtemp(join(tmpdir(), "monbro-fly-"));
      try {
        return await spawn("flyctl", args, {
          env: childEnv,
          cwd,
          timeoutMs,
          ...(input === undefined ? {} : { input }),
        });
      } finally {
        await rm(cwd, { recursive: true, force: true });
      }
    },
  };
}

/** Why a call failed, for a message: the exit code and the first lines it printed, each cut short. */
export function why(result: Spawned): string {
  if (result.timedOut) return "it ran out of time";
  const text = result.stderr.trim() === "" ? result.stdout : result.stderr;
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .slice(0, 3)
    .map((line) => (line.length > 200 ? `${line.slice(0, 200)}…` : line));
  const code = result.code === null ? "no exit code" : `exit code ${String(result.code)}`;
  return lines.length === 0 ? code : `${code}: ${lines.join(" / ")}`;
}

function jsonOf(result: Spawned): unknown {
  try {
    return JSON.parse(result.stdout);
  } catch {
    return undefined;
  }
}

/**
 * The slugs of the organizations the token sees (`orgs list --json`: an object of slugs to names).
 * Go writes an empty map that was never made as `null`, so `null` is none.
 */
export async function organizations(fly: Fly): Promise<string[]> {
  const result = await fly.run(["orgs", "list", "--json"]);
  if (result.code !== 0) throw new OpsError(`flyctl couldn't list the organizations: ${why(result)}`);
  const answer = jsonOf(result);
  if (answer === null) return [];
  if (typeof answer !== "object" || Array.isArray(answer)) {
    throw new OpsError("flyctl's list of organizations isn't one it can read");
  }
  return Object.keys(answer).sort();
}

/**
 * Which of `dev`'s apps exist (`apps list --json`: a list of fly-go's `App`, whose fields carry no
 * JSON names, so the name is `Name`). An entry without a name is a list it can't read. Go writes
 * an empty list that was never made as `null` (flyctl did, before it began its list as `[]`), so
 * `null` is no app.
 */
export async function existingApps(fly: Fly): Promise<Set<DevAppName>> {
  const result = await fly.run(["apps", "list", "--json"]);
  if (result.code !== 0) throw new OpsError(`flyctl couldn't list the apps: ${why(result)}`);
  const answer = jsonOf(result);
  if (answer === null) return new Set();
  if (!Array.isArray(answer)) throw new OpsError("flyctl's list of apps isn't a list");
  const found = new Set<DevAppName>();
  for (const entry of answer as unknown[]) {
    const name = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>)["Name"] : undefined;
    if (typeof name !== "string") throw new OpsError("flyctl's list of apps has an entry with no Name");
    if (isAppName(name)) found.add(name);
  }
  return found;
}

/** Makes `app` in `org`, with no Machine (`apps create`, which needs `--org` without a terminal). */
export async function createApp(fly: Fly, app: DevAppName, org: string): Promise<void> {
  if (!SLUG.test(org)) throw new OpsError("an organization's slug is lowercase letters, digits and hyphens");
  const result = await fly.run(["apps", "create", app, "--org", org]);
  if (result.code !== 0) throw new OpsError(`flyctl couldn't make ${app}: ${why(result)}`);
}

/**
 * The names of the secrets the app the token is for holds, deployed or staged (`secrets list --json`: a
 * list of `{ "name", "digest", "status"?, "created_at"?, "updated_at"? }`, the digest a hash of the
 * value, never the value). Only the names are read. flyctl makes its list before writing it, so an
 * empty one is `[]`: anything but a list of named entries, `null` included, is a list it can't read, and
 * stops the run, since a caller takes a name missing here for a secret to make.
 */
export async function secretNames(fly: Fly): Promise<Set<string>> {
  if (fly.scope === "org") throw new OpsError("secrets are listed with an app's deploy token, not the organization's");
  const app = DEV_APPS[fly.scope].name;
  const result = await fly.run(["secrets", "list", "-a", app, "--json"]);
  if (result.code !== 0) throw new OpsError(`flyctl couldn't list ${app}'s secrets: ${why(result)}`);
  const answer = jsonOf(result);
  if (!Array.isArray(answer)) throw new OpsError(`flyctl's list of ${app}'s secrets isn't a list`);
  const names = new Set<string>();
  for (const entry of answer as unknown[]) {
    const name = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>)["name"] : undefined;
    if (typeof name !== "string" || name === "") {
      throw new OpsError(`flyctl's list of ${app}'s secrets has an entry with no name it can read`);
    }
    names.add(name);
  }
  return names;
}

/**
 * Stages `secrets` on the app the token is for (`secrets import --stage`): saved, applied at the
 * app's next deploy, no Machine touched. Each `NAME=VALUE` goes on standard input. A value
 * `secrets import` wouldn't read back as written is refused, by its name.
 */
export async function stageSecrets(fly: Fly, secrets: Readonly<Record<string, string>>): Promise<string[]> {
  if (fly.scope === "org") throw new OpsError("secrets are staged with an app's deploy token, not the organization's");
  const names = Object.keys(secrets).sort();
  if (names.length === 0) throw new OpsError("no secret to stage");
  const lines: string[] = [];
  for (const name of names) {
    const value = secrets[name] ?? "";
    if (!SECRET_NAME.test(name)) throw new OpsError(`${name} isn't a secret's name`);
    if (!SECRET_VALUE.test(value))
      throw new OpsError(`${name}'s value isn't one flyctl's import reads back as written`);
    lines.push(`${name}=${value}`);
  }
  const app = DEV_APPS[fly.scope].name;
  const result = await fly.run(["secrets", "import", "--stage", "-a", app], `${lines.join("\n")}\n`);
  if (result.code !== 0) throw new OpsError(`flyctl couldn't stage ${names.join(", ")} on ${app}: ${why(result)}`);
  return names;
}
