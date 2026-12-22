// `deploy` (deploy.ts), against fakes of git, docker, flyctl and HTTP: what it asks of each, in
// order, with which token; what it refuses; and that the registry's credential outlives no run
// (docs/plans/stage-0-deploy.md section 5). The real calls are made first by PR 2's workflow
// (plan section 6). The repository is this one, so the allowlists read are the real ones.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { commitOfImage } from "@monbro/api";
import { describe, expect, it } from "vitest";
import {
  contextRules,
  deploy,
  HEALTH,
  LOCAL_TAG,
  loginProblem,
  machinesOf,
  processGroups,
  pushedDigest,
  tailOf,
} from "./deploy.ts";
import type { DevApp } from "./environment.ts";
import { failed, ok, recordingFetch, recordingSpawn, type SpawnCall } from "./fakes.ts";
import { deployArgs, imageTag } from "./fly.ts";
import type { Spawned } from "./spawn.ts";
import { LISTING, WEB_COMMAND } from "./web-image.ts";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const BUILD = { commit: COMMIT, run: "48100000001", attempt: "1" };
const TAG = `sha-${COMMIT}-run-48100000001-1`;
const DIGEST = `sha256:${"ab".repeat(32)}`;
const OTHER = `sha256:${"cd".repeat(32)}`;
const REPO = join(import.meta.dirname, "..", "..", "..");
const TOKENS = {
  FLY_API_TOKEN_API: "api-token-value",
  FLY_API_TOKEN_SITE: "site-token-value",
  FLY_API_TOKEN_STUDIO: "studio-token-value",
};
const ENV = {
  GITHUB_SHA: COMMIT,
  GITHUB_RUN_ID: BUILD.run,
  GITHUB_RUN_ATTEMPT: BUILD.attempt,
  HOME: "/home/runner",
  ...TOKENS,
};
const CONTAINER = "0123456789abcdef0123456789abcdef";
const MACHINE = "148ed123a12389";
const WORKER = "2a8ed123a12389";
const LOGIN = JSON.stringify({ auths: { "registry.fly.io": { auth: "eDpmYWtl" } } });

const webConfig = (app: DevApp) =>
  JSON.stringify([
    {
      Config: {
        User: "node",
        Entrypoint: ["docker-entrypoint.sh"],
        Cmd: [...WEB_COMMAND],
        WorkingDir: `/app/apps/${app}`,
        ExposedPorts: { "3000/tcp": {} },
        Env: ["NODE_ENV=production", "PORT=3000", "HOSTNAME=0.0.0.0"],
      },
    },
  ]);

const machines = (...entries: { id?: string; state?: string; digest?: string; image?: string; group?: string }[]) =>
  JSON.stringify(
    entries.map(({ id = MACHINE, state = "started", digest, image, group }) => ({
      id,
      state,
      ...(digest === undefined ? {} : { image_ref: { registry: "registry.fly.io", digest } }),
      config: {
        image: image ?? "registry.fly.io/x:sha-y",
        ...(group === undefined ? {} : { metadata: { fly_process_group: group } }),
      },
    })),
  );
/** The API's two Machines, one in each process group infra/api/fly.toml names. */
const apiMachines = (worker: { state?: string; digest?: string; group?: string } = {}) =>
  machines({ digest: DIGEST, group: "app" }, { id: WORKER, digest: DIGEST, group: "worker", ...worker });

/** flyctl's `auth docker`: `docker login` writes the configuration folder it was given. */
const login =
  (text = LOGIN) =>
  (call: SpawnCall): Spawned => {
    const folder = call.options.env?.["DOCKER_CONFIG"];
    if (folder !== undefined) writeFileSync(join(folder, "config.json"), text);
    return ok("Login Succeeded\n");
  };

/** The world as a deploy of `app` finds it when all goes well; `change` answers a call differently. */
function world(app: DevApp, change: (call: SpawnCall) => Spawned | undefined = () => undefined) {
  let built = false;
  return recordingSpawn((call) => {
    const changed = change(call);
    if (changed !== undefined) return changed;
    const [first, second] = call.args;
    if (call.command === "git") return call.args.includes("rev-parse") ? ok(`${COMMIT}\n`) : ok("");
    if (call.command === "node") {
      built = true;
      return ok();
    }
    if (call.command === "flyctl") {
      if (first === "auth") return login()(call);
      if (first === "machines") return ok(app === "api" ? apiMachines() : machines({ digest: DIGEST }));
      return ok();
    }
    if (call.command === "docker") {
      if (first === "build") built = true;
      if (first === "image" && second === "inspect") return built ? ok(webConfig(app)) : failed("No such image", 1);
      if (first === "run" && second === "--rm") return ok("");
      if (first === "run") return ok(`${CONTAINER}\n`);
      if (first === "port") return ok("127.0.0.1:49153\n");
      if (first === "inspect") return ok("143\n");
      if (first === "push") {
        return ok(`The push refers to repository [registry.fly.io/x]\n${TAG}: digest: ${DIGEST} size: 2203\n`);
      }
      return ok();
    }
    return ok();
  });
}

const allOk = () => recordingFetch(() => ({ status: 200 }));
function run(
  app: DevApp,
  spawn: ReturnType<typeof world>["spawn"],
  fetcher = allOk().fetch,
  env: Record<string, string> = ENV,
) {
  const said: string[] = [];
  const done = deploy({
    app,
    spawn,
    fetch: fetcher,
    env,
    repo: REPO,
    say: (line) => said.push(line),
    sleep: async () => {},
  });
  return { done, said };
}
const tokensIn = (call: SpawnCall) =>
  Object.values(TOKENS).filter((token) => Object.values(call.options.env ?? {}).includes(token));
const runFolderOf = (calls: SpawnCall[]) => {
  const config = calls.find((call) => call.command === "flyctl")?.options.env?.["DOCKER_CONFIG"];
  return config === undefined ? undefined : dirname(config);
};
const step = (call: SpawnCall) => `${call.command} ${call.args.slice(0, 2).join(" ")}`;
const allowlist = (app: DevApp) =>
  contextRules(readFileSync(join(REPO, `infra/${app}/Dockerfile.dockerignore`), "utf8")).allowed;

describe("deploy", () => {
  it("builds, checks, pushes, deploys and reads back the site, with the site's token alone", async () => {
    const { spawn, calls } = world("site");
    const { fetch: recorded, calls: asks } = allOk();
    const redirects: (string | undefined)[] = [];
    const fetch: typeof globalThis.fetch = (url, init) => {
      redirects.push(init?.redirect);
      return recorded(url, init);
    };
    const { done, said } = run("site", spawn, fetch);
    await done;

    expect(calls.map(step)).toEqual([
      `git -C ${REPO}`,
      `git -C ${REPO}`,
      `git -C ${REPO}`,
      "docker image rm",
      "docker image inspect",
      "docker build --file",
      "docker image inspect",
      "docker run --rm",
      "docker run --detach",
      "docker port " + CONTAINER,
      "docker stop --time",
      "docker inspect --format",
      "docker rm --force",
      "flyctl auth docker",
      "docker tag monbro-site:build",
      `docker push ${imageTag("site", BUILD)}`,
      "flyctl deploy --config",
      "flyctl machines list",
      "flyctl machines list",
    ]);
    expect(calls[0]?.args).toEqual(["-C", REPO, "status", "--porcelain", "--untracked-files=all"]);
    expect(calls[1]?.args).toEqual(["-C", REPO, "rev-parse", "HEAD"]);
    // The ignored files are asked for where the site's allowlist lets the context read, and only there.
    expect(allowlist("site")).toContain("apps/site/app");
    expect(calls[2]?.args).toEqual([
      "-C",
      REPO,
      "ls-files",
      "--others",
      "--ignored",
      "--exclude-standard",
      "-z",
      "--",
      ...allowlist("site"),
    ]);
    expect(calls[3]?.args).toEqual(["image", "rm", "--force", "monbro-site:build"]);
    expect(calls[4]?.args).toEqual(["image", "inspect", "monbro-site:build"]);
    expect(calls[5]?.args).toEqual([
      "build",
      "--file",
      "infra/site/Dockerfile",
      "--tag",
      "monbro-site:build",
      "--label",
      `org.opencontainers.image.revision=${COMMIT}`,
      ".",
    ]);
    expect(calls[5]?.options.cwd).toBe(REPO);
    expect(calls[7]?.args).toEqual([
      "run",
      "--rm",
      "--network",
      "none",
      "--user",
      "root",
      "--entrypoint",
      "sh",
      "monbro-site:build",
      "-c",
      LISTING,
      "sh",
      "site",
    ]);
    expect(calls[14]?.args).toEqual(["tag", "monbro-site:build", `registry.fly.io/monbro-site-dev:${TAG}`]);
    expect(calls[16]?.args).toEqual(deployArgs("site", REPO, BUILD));
    expect(calls[17]?.args).toEqual(["machines", "list", "--app", "monbro-site-dev", "--json"]);

    // One token, the site's, reaches flyctl and nothing else. flyctl's home and Docker's
    // configuration are a folder of the run's, gone at the end.
    const folder = runFolderOf(calls) ?? "/nonexistent";
    expect(folder).toMatch(/monbro-deploy-[^/]+$/u);
    for (const call of calls) {
      if (call.command === "flyctl") {
        expect(call.options.env).toEqual({
          FLY_API_TOKEN: "site-token-value",
          HOME: folder,
          DOCKER_CONFIG: `${folder}/.docker`,
        });
      } else {
        expect(tokensIn(call)).toEqual([]);
      }
    }
    for (const call of calls.slice(14, 16)) expect(call.options.env).toEqual({ DOCKER_CONFIG: `${folder}/.docker` });
    for (const call of calls.slice(0, 13)) expect(call.options.env).toBeUndefined();
    expect(existsSync(folder)).toBe(false);

    // The image's own check asked it locally; then Fly's proxy was asked over HTTPS. A redirect is
    // an answer, not the app's: neither ask follows one.
    expect(asks.map((ask) => ask.url)).toEqual(["http://127.0.0.1:49153/", "https://monbro-site-dev.fly.dev/"]);
    expect(redirects).toEqual(["manual", "manual"]);
    expect(said).toEqual([
      `deploy: monbro-site-dev, commit ${COMMIT.slice(0, 12)}, run ${BUILD.run} attempt 1`,
      "web-image: the site image passed: runs as node, holds no test, tool or .env, answers /",
      "deploy: monbro-site:build built and checked",
      `deploy: pushed registry.fly.io/monbro-site-dev:${TAG}@${DIGEST}`,
      `deploy: ${MACHINE} (started) of monbro-site-dev have ${DIGEST}`,
      "deploy: https://monbro-site-dev.fly.dev/ answered 200",
      `deploy: ${MACHINE} of monbro-site-dev started on ${DIGEST}`,
    ]);
  });

  it("builds the API with its own image script, which checks it, and uses the API's token", async () => {
    const { spawn, calls } = world("api");
    const { fetch, calls: asks } = allOk();
    await run("api", spawn, fetch).done;
    expect(calls[2]?.args).toEqual([
      "-C",
      REPO,
      "ls-files",
      "--others",
      "--ignored",
      "--exclude-standard",
      "-z",
      "--",
      ...allowlist("api"),
    ]);
    expect(calls[3]?.args).toEqual(["image", "rm", "--force", "monbro-api:build"]);
    expect(calls[5]).toMatchObject({
      command: "node",
      args: ["services/api/scripts/image.ts"],
      options: { cwd: REPO },
    });
    expect(calls[5]?.options.env).toBeUndefined();
    expect(calls.slice(6).map((call) => `${call.command} ${call.args[0] ?? ""}`)).toEqual([
      "flyctl auth",
      "docker tag",
      "docker push",
      "flyctl deploy",
      "flyctl machines",
      "flyctl machines",
    ]);
    expect(calls[7]?.args).toEqual(["tag", LOCAL_TAG.api, `registry.fly.io/monbro-api-dev:${TAG}`]);
    for (const call of calls.filter((each) => each.command === "flyctl")) {
      expect(call.options.env?.["FLY_API_TOKEN"]).toBe("api-token-value");
    }
    expect(asks.map((ask) => ask.url)).toEqual([`https://monbro-api-dev.fly.dev${HEALTH.api}`]);
  });

  it("requires a Machine of each process group the API's fly.toml names, in no other, and the worker's started", async () => {
    const { spawn } = world("api");
    const { done, said } = run("api", spawn);
    await done;
    expect(said).toContain(
      `deploy: ${MACHINE} (app, started), ${WORKER} (worker, started) of monbro-api-dev have ${DIGEST}`,
    );
    expect(said.at(-1)).toBe(`deploy: ${MACHINE} (app), ${WORKER} (worker) of monbro-api-dev started on ${DIGEST}`);
    const answer = (...lists: string[]) => {
      let index = 0;
      return (call: SpawnCall) =>
        call.args[0] === "machines" ? ok(lists[Math.min((index += 1) - 1, lists.length - 1)]) : undefined;
    };
    const noWorker = world("api", answer(machines({ digest: DIGEST, group: "app" })));
    await expect(run("api", noWorker.spawn).done).rejects.toThrow(
      "deploy: monbro-api-dev has no Machine in its process group(s) worker",
    );
    const stray = world("api", answer(apiMachines({ group: "cron" })));
    await expect(run("api", stray.spawn).done).rejects.toThrow(
      `deploy: ${WORKER} of monbro-api-dev is in no process group fly.toml names`,
    );
    const unnamed = world("api", answer(machines({ digest: DIGEST, group: "app" }, { id: WORKER, digest: DIGEST })));
    await expect(run("api", unnamed.spawn).done).rejects.toThrow(
      `deploy: ${WORKER} of monbro-api-dev is in no process group fly.toml names`,
    );
    const staleWorker = world("api", answer(apiMachines({ digest: OTHER })));
    await expect(run("api", staleWorker.spawn).done).rejects.toThrow(
      `deploy: ${WORKER} of monbro-api-dev doesn't have the pushed digest`,
    );
    // The health path starts the API's Machine, never the worker's: a stopped worker is refused.
    const asleep = world("api", answer(apiMachines({ state: "stopped" })));
    await expect(run("api", asleep.spawn).done).rejects.toThrow(
      "deploy: no Machine of monbro-api-dev's process group(s) worker is started",
    );
  });

  it("removes the API's image under the tag its image script builds", () => {
    expect(readFileSync(join(REPO, "services/api/scripts/image.ts"), "utf8")).toContain(
      `const TAG = "${LOCAL_TAG.api}";`,
    );
  });

  it("deploys Studio with Studio's token, and checks Studio's image at /connexion", async () => {
    const { spawn, calls } = world("studio");
    const { fetch, calls: asks } = allOk();
    await run("studio", spawn, fetch).done;
    expect(calls.find((call) => call.args[0] === "build")?.args).toContain("infra/studio/Dockerfile");
    for (const call of calls.filter((each) => each.command === "flyctl")) {
      expect(call.options.env?.["FLY_API_TOKEN"]).toBe("studio-token-value");
    }
    expect(asks.map((ask) => ask.url)).toEqual([
      "http://127.0.0.1:49153/connexion",
      "https://monbro-studio-dev.fly.dev/connexion",
    ]);
  });

  it.each([
    ["no GITHUB_SHA", { ...ENV, GITHUB_SHA: "" }, () => undefined, "set GITHUB_SHA", 0],
    ["no GITHUB_RUN_ID", { ...ENV, GITHUB_RUN_ID: "" }, () => undefined, "set GITHUB_RUN_ID", 0],
    [
      "a GITHUB_SHA that isn't a commit",
      { ...ENV, GITHUB_SHA: "main" },
      () => undefined,
      "deploy: GITHUB_SHA isn't a commit's 40 hexadecimal digits",
      0,
    ],
    [
      "a run that isn't a number",
      { ...ENV, GITHUB_RUN_ATTEMPT: "1;x" },
      () => undefined,
      "deploy: GITHUB_RUN_ID and GITHUB_RUN_ATTEMPT must be numbers",
      0,
    ],
    [
      "a checkout with changes",
      ENV,
      (call: SpawnCall) => (call.args.includes("status") ? ok("?? stray.txt\n") : undefined),
      "deploy: refused: the checkout has changes or untracked files",
      1,
    ],
    [
      "a checkout git can't read",
      ENV,
      (call: SpawnCall) => (call.args.includes("status") ? failed("not a repository", 128) : undefined),
      "deploy: git couldn't read the checkout: exit code 128",
      1,
    ],
    [
      "a checkout at another commit",
      ENV,
      (call: SpawnCall) => (call.args.includes("rev-parse") ? ok(`${"f".repeat(40)}\n`) : undefined),
      "deploy: refused: the checkout's HEAD isn't GITHUB_SHA",
      2,
    ],
    [
      "a file git ignores where the image's context reads",
      ENV,
      (call: SpawnCall) =>
        call.args.includes("ls-files") ? ok("apps/site/next-env.d.ts\0apps/site/app/x.ts\0") : undefined,
      "deploy: refused: the checkout holds 2 file(s) git ignores where the image's context reads",
      3,
    ],
    [
      "an earlier image under the local tag that stays",
      ENV,
      (call: SpawnCall) => (call.args[0] === "image" && call.args[1] === "inspect" ? ok("[]") : undefined),
      "deploy: an earlier monbro-site:build is there and couldn't be removed",
      5,
    ],
    [
      "an image that doesn't build",
      ENV,
      (call: SpawnCall) => (call.args[0] === "build" ? failed("no", 1) : undefined),
      "deploy: the site image wasn't built: exit code 1",
      6,
    ],
  ])("refuses %s, and builds or deploys nothing after it", async (_, env, change, message, made) => {
    const { spawn, calls } = world("site", change);
    await expect(run("site", spawn, allOk().fetch, env).done).rejects.toThrow(message);
    expect(calls).toHaveLength(made);
  });

  it("passes ignored files the allowlist drops anyway: installed packages, dotfiles, tests", async () => {
    const { spawn } = world("site", (call) =>
      call.args.includes("ls-files")
        ? ok("apps/site/app/node_modules/x/index.js\0apps/site/app/.env.local\0apps/site/src/a.test.ts\0")
        : undefined,
    );
    await run("site", spawn).done;
  });

  it("prints the last lines a failing step wrote, not the first", async () => {
    const lines = Array.from({ length: 30 }, (_, index) => `#${String(index + 1)} step`);
    const { spawn } = world("site", (call) =>
      call.args[0] === "build" ? { code: 1, timedOut: false, stdout: "", stderr: lines.join("\n") } : undefined,
    );
    const { done, said } = run("site", spawn);
    await expect(done).rejects.toThrow("deploy: the site image wasn't built: exit code 1");
    expect(said.filter((line) => line.startsWith("  | "))).toEqual(lines.slice(10).map((line) => `  | ${line}`));
  });

  it("pushes nothing when the image fails its check, and logs in to no registry", async () => {
    const { spawn, calls } = world("site", (call) =>
      call.args[1] === "--rm" ? ok("tool /app/node_modules/vitest\n") : undefined,
    );
    await expect(run("site", spawn).done).rejects.toThrow(
      "web-image: the site image is refused: it holds 1 × a build or test tool",
    );
    expect(calls.some((call) => call.command === "flyctl")).toBe(false);
  });

  it("stops when the API's image script fails, before any token is read", async () => {
    const { spawn, calls } = world("api", (call) => (call.command === "node" ? failed("refused", 1) : undefined));
    await expect(run("api", spawn).done).rejects.toThrow(
      "deploy: the API's image wasn't built or failed its check: exit code 1",
    );
    expect(calls).toHaveLength(6);
  });

  it("refuses a login kept anywhere but the run's folder, and pushes nothing", async () => {
    const cases: [(call: SpawnCall) => Spawned, string][] = [
      [login(JSON.stringify({ auths: {}, credsStore: "pass" })), "names a credential helper"],
      [
        login(JSON.stringify({ auths: { "registry.fly.io": {} }, credHelpers: { "registry.fly.io": "pass" } })),
        "names a credential helper",
      ],
      [() => ok("Login Succeeded\n"), "the run's folder holds no Docker configuration"],
      [login(JSON.stringify({ auths: { "other.io": { auth: "eDpmYWtl" } } })), "holds no login for registry.fly.io"],
    ];
    for (const [answer, message] of cases) {
      const { spawn, calls } = world("site", (call) => (call.args[0] === "auth" ? answer(call) : undefined));
      await expect(run("site", spawn).done).rejects.toThrow(message);
      expect(calls.some((call) => call.args[0] === "push")).toBe(false);
      expect(existsSync(runFolderOf(calls) ?? "/nonexistent")).toBe(false);
    }
  });

  it("removes the run's folder when the login, the push or the deploy fails, saying what the program said last", async () => {
    const cases: [(call: SpawnCall) => Spawned | undefined, string, string, boolean][] = [
      [
        (call) => (call.args[0] === "auth" ? failed("unauthorized", 1) : undefined),
        "deploy: flyctl couldn't log Docker in to Fly's registry: exit code 1",
        "flyctl auth",
        true,
      ],
      [
        (call) => (call.args[0] === "push" ? failed("denied", 1) : undefined),
        `deploy: docker couldn't push registry.fly.io/monbro-site-dev:${TAG}: exit code 1`,
        "docker push",
        true,
      ],
      [
        (call) => (call.args[0] === "push" ? ok("pushed, no digest line\n") : undefined),
        `deploy: docker's push of registry.fly.io/monbro-site-dev:${TAG} named no digest`,
        "docker push",
        false,
      ],
      [
        (call) => (call.args[0] === "deploy" ? failed("health checks failed", 1) : undefined),
        "deploy: flyctl's deploy of monbro-site-dev failed: exit code 1",
        "flyctl deploy",
        true,
      ],
    ];
    for (const [change, message, last, tail] of cases) {
      const { spawn, calls } = world("site", change);
      const { done, said } = run("site", spawn);
      await expect(done).rejects.toThrow(message);
      expect(`${calls.at(-1)?.command ?? ""} ${calls.at(-1)?.args[0] ?? ""}`).toBe(last);
      expect(existsSync(runFolderOf(calls) ?? "/nonexistent")).toBe(false);
      if (tail) expect(said.at(-1)).toMatch(/^ {2}\| (unauthorized|denied|health checks failed)$/u);
    }
  });

  it("checks stopped Machines too: a stopped one on the pushed digest passes once the health path starts one", async () => {
    let listed = 0;
    const { spawn, calls } = world("site", (call) =>
      call.args[0] === "machines"
        ? ok(machines({ state: (listed += 1) === 1 ? "stopped" : "started", digest: DIGEST }))
        : undefined,
    );
    const { done, said } = run("site", spawn);
    await done;
    expect(calls.filter((call) => call.args[0] === "machines")).toHaveLength(2);
    expect(said).toContain(`deploy: ${MACHINE} (stopped) of monbro-site-dev have ${DIGEST}`);
    expect(said.at(-1)).toBe(`deploy: ${MACHINE} of monbro-site-dev started on ${DIGEST}`);
  });

  it("refuses any Machine, started or stopped, without the pushed digest, an app with none, and none started after", async () => {
    const answer = (...lists: string[]) => {
      let index = 0;
      return (call: SpawnCall) =>
        call.args[0] === "machines" ? ok(lists[Math.min((index += 1) - 1, lists.length - 1)]) : undefined;
    };
    const stale = world(
      "site",
      answer(machines({ digest: DIGEST }, { id: "3d8d9a1b2c3d4e", state: "stopped", digest: OTHER })),
    );
    await expect(run("site", stale.spawn).done).rejects.toThrow(
      "deploy: 3d8d9a1b2c3d4e of monbro-site-dev doesn't have the pushed digest",
    );
    const none = world("site", answer("null"));
    await expect(run("site", none.spawn).done).rejects.toThrow("deploy: monbro-site-dev has no Machine");
    const asleep = world("site", answer(machines({ state: "stopped", digest: DIGEST })));
    await expect(run("site", asleep.spawn).done).rejects.toThrow(
      "deploy: no Machine of monbro-site-dev is started after its health path answered",
    );
    const changed = world("site", answer(machines({ digest: DIGEST }), machines({ digest: OTHER })));
    await expect(run("site", changed.spawn).done).rejects.toThrow(
      `deploy: ${MACHINE} of monbro-site-dev doesn't have the pushed digest`,
    );
    const failing = world("site", (call) => (call.args[0] === "machines" ? failed("unauthorized", 1) : undefined));
    await expect(run("site", failing.spawn).done).rejects.toThrow(
      "deploy: flyctl couldn't list monbro-site-dev's Machines: exit code 1",
    );
  });

  it("waits for Fly's proxy to answer 200, and refuses a redirect or silence at the deadline", async () => {
    let asked = 0;
    const slow = recordingFetch((call) =>
      call.url.startsWith("http://127.0.0.1") ? { status: 200 } : (asked += 1) < 3 ? { status: 503 } : { status: 200 },
    );
    await run("site", world("site").spawn, slow.fetch).done;
    expect(slow.calls.filter((call) => call.url.startsWith("https://"))).toHaveLength(3);

    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;
    try {
      for (const [reply, last] of [
        [{ status: 302 }, "302"],
        [undefined, "no answer"],
      ] as const) {
        const fetcher = recordingFetch((call) => (call.url.startsWith("http://127.0.0.1") ? { status: 200 } : reply));
        const { spawn, calls } = world("site");
        const done = deploy({
          app: "site",
          spawn,
          fetch: fetcher.fetch,
          env: ENV,
          repo: REPO,
          say: () => undefined,
          sleep: () => {
            now += 60_000;
            return Promise.resolve();
          },
        });
        await expect(done).rejects.toThrow(
          `deploy: https://monbro-site-dev.fly.dev/ didn't answer 200 (last: ${last})`,
        );
        expect(existsSync(runFolderOf(calls) ?? "/nonexistent")).toBe(false);
      }
    } finally {
      Date.now = realNow;
    }
  });
});

describe("machinesOf", () => {
  it("reads every Machine's state and digest, from its image reference or else its configured image", () => {
    expect(
      machinesOf(
        machines(
          { digest: DIGEST },
          { id: "3d8d9a1b2c3d4e", image: `registry.fly.io/monbro-site-dev:${TAG}@${OTHER}` },
          { id: "5e8d9a1b2c3d4e", state: "stopped", digest: OTHER },
          { id: "6e8d9a1b2c3d4e", image: "registry.fly.io/monbro-site-dev:latest" },
        ),
      ),
    ).toEqual([
      { id: MACHINE, state: "started", digest: DIGEST, group: undefined },
      { id: "3d8d9a1b2c3d4e", state: "started", digest: OTHER, group: undefined },
      { id: "5e8d9a1b2c3d4e", state: "stopped", digest: OTHER, group: undefined },
      { id: "6e8d9a1b2c3d4e", state: "started", digest: undefined, group: undefined },
    ]);
    expect(machinesOf(machines({ digest: DIGEST, group: "worker" }))).toEqual([
      { id: MACHINE, state: "started", digest: DIGEST, group: "worker" },
    ]);
  });

  it("reads Go's null as none, and refuses what isn't a list of Machines", () => {
    expect(machinesOf("null")).toEqual([]);
    expect(() => machinesOf("not json")).toThrow("deploy: flyctl's list of Machines isn't JSON");
    expect(() => machinesOf("{}")).toThrow("deploy: flyctl's list of Machines isn't a list");
    expect(() => machinesOf(machines({ id: "../etc" }))).toThrow(
      "deploy: flyctl's list of Machines has an entry without a Machine's id",
    );
  });
});

describe("processGroups", () => {
  it("reads the groups each fly.toml names: the API's two, none for the web apps", () => {
    const read = (app: DevApp) => processGroups(readFileSync(join(REPO, `infra/${app}/fly.toml`), "utf8"));
    expect(read("api")).toEqual(["app", "worker"]);
    expect(read("site")).toEqual([]);
    expect(read("studio")).toEqual([]);
  });

  it("refuses a [processes] table it doesn't read, or one that names no group", () => {
    expect(() => processGroups('[processes]\n  app = ["node", "x"]\n')).toThrow(
      "deploy: fly.toml's [processes] has a line the deploy doesn't read",
    );
    expect(() => processGroups("[processes]\n\n[http_service]\n")).toThrow(
      "deploy: fly.toml's [processes] names no process group",
    );
  });
});

describe("imageTag", () => {
  it("is where a worker reads the commit it was built from, whatever Fly adds, and none in another image", () => {
    const tag = imageTag("api", BUILD);
    expect([tag, `${tag}@${DIGEST}`].map(commitOfImage)).toEqual([COMMIT, COMMIT]);
    expect([undefined, "", `registry.fly.io/monbro-api-dev@${DIGEST}`, "api:deployment-01"].map(commitOfImage)).toEqual(
      [undefined, undefined, undefined, undefined],
    );
  });
});

describe("pushedDigest", () => {
  it("reads the last digest docker push printed, and nothing from a push that printed none", () => {
    expect(pushedDigest(`a: digest: ${OTHER} size: 1\n${TAG}: digest: ${DIGEST} size: 2203\n`)).toBe(DIGEST);
    expect(pushedDigest("Pushed\n")).toBeUndefined();
    expect(pushedDigest("digest: sha256:short size: 1")).toBeUndefined();
  });
});

describe("contextRules", () => {
  it("reads each allowlist as written", () => {
    for (const app of ["api", "site", "studio"] as const) {
      const { allowed, dropped } = contextRules(
        readFileSync(join(REPO, `infra/${app}/Dockerfile.dockerignore`), "utf8"),
      );
      expect(allowed).toContain("package.json");
      expect(dropped.some((rule) => rule.test("node_modules"))).toBe(true);
      expect(dropped.some((rule) => rule.test(".env.local"))).toBe(true);
      expect(dropped.some((rule) => rule.test("x.test.ts"))).toBe(true);
      expect(dropped.some((rule) => rule.test("server.ts"))).toBe(false);
    }
  });

  it("refuses an allowlist that doesn't refuse everything first, or a rule it doesn't read", () => {
    expect(() => contextRules("!package.json\n")).toThrow("doesn't start by refusing everything");
    for (const rule of ["!../secrets", "apps/site/.env", "!apps/*", "**/a/b"]) {
      expect(() => contextRules(`*\n${rule}\n`), rule).toThrow("has a rule the deploy doesn't read");
    }
  });
});

describe("loginProblem and tailOf", () => {
  it("passes a login in the file itself, and names what's wrong without quoting the file", () => {
    expect(loginProblem(LOGIN)).toBeUndefined();
    expect(loginProblem("not json")).toBe("Docker's configuration isn't JSON");
    expect(loginProblem("[]")).toBe("Docker's configuration isn't an object");
    expect(loginProblem(JSON.stringify({ auths: { "registry.fly.io": { auth: "" } } }))).toBe(
      "Docker's configuration holds no login for registry.fly.io",
    );
  });

  it("keeps the last 20 lines of the errors, or else of the output, each cut short", () => {
    const many = Array.from({ length: 25 }, (_, index) => `line ${String(index)}`).join("\n");
    expect(tailOf({ code: 1, timedOut: false, stdout: "out", stderr: many })).toHaveLength(20);
    expect(tailOf({ code: 1, timedOut: false, stdout: "out\n\n", stderr: " \n" })).toEqual(["out"]);
    expect(tailOf({ code: 1, timedOut: false, stdout: "", stderr: "x".repeat(400) })[0]).toHaveLength(301);
  });
});
