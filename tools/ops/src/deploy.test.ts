// `deploy` (deploy.ts), against fakes of git, docker, flyctl and HTTP: what it asks of each, in
// order, with which token; what it refuses; and that the registry's credential outlives no run
// (docs/plans/stage-0-deploy.md section 5). The real calls are made first by PR 2's workflow
// (plan section 6).
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { deploy, HEALTH, LOCAL_TAG, pushedDigest, startedMachines } from "./deploy.ts";
import type { DevApp } from "./environment.ts";
import { failed, ok, recordingFetch, recordingSpawn, type FetchCall, type SpawnCall } from "./fakes.ts";
import { deployArgs, imageTag } from "./fly.ts";
import type { Spawned } from "./spawn.ts";
import { LISTING, WEB_COMMAND } from "./web-image.ts";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const DIGEST = `sha256:${"ab".repeat(32)}`;
const OTHER = `sha256:${"cd".repeat(32)}`;
const REPO = "/home/runner/work/Mon-bro/Mon-bro";
const TOKENS = {
  FLY_API_TOKEN_API: "api-token-value",
  FLY_API_TOKEN_SITE: "site-token-value",
  FLY_API_TOKEN_STUDIO: "studio-token-value",
};
const ENV = { GITHUB_SHA: COMMIT, HOME: "/home/runner", ...TOKENS };
const CONTAINER = "0123456789abcdef0123456789abcdef";
const MACHINE = "148ed123a12389";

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

const machines = (...entries: { id?: string; state?: string; digest?: string; image?: string }[]) =>
  JSON.stringify(
    entries.map(({ id = MACHINE, state = "started", digest, image }) => ({
      id,
      state,
      ...(digest === undefined ? {} : { image_ref: { registry: "registry.fly.io", digest } }),
      config: { image: image ?? "registry.fly.io/x:sha-y" },
    })),
  );

/** The world as a deploy of `app` finds it when all goes well; `change` answers a call differently. */
function world(app: DevApp, change: (call: SpawnCall) => Spawned | undefined = () => undefined) {
  return recordingSpawn((call) => {
    const changed = change(call);
    if (changed !== undefined) return changed;
    const [first, second] = call.args;
    if (call.command === "git") return call.args.includes("rev-parse") ? ok(`${COMMIT}\n`) : ok("");
    if (call.command === "flyctl") {
      if (first === "machines") return ok(machines({ digest: DIGEST }));
      return ok();
    }
    if (call.command === "docker") {
      if (first === "image" && second === "inspect") return ok(webConfig(app));
      if (first === "run" && second === "--rm") return ok("");
      if (first === "run") return ok(`${CONTAINER}\n`);
      if (first === "port") return ok("127.0.0.1:49153\n");
      if (first === "inspect") return ok("143\n");
      if (first === "push")
        return ok(`The push refers to repository [registry.fly.io/x]\nsha-${COMMIT}: digest: ${DIGEST} size: 2203\n`);
      return ok();
    }
    return ok();
  });
}

const allOk = () => recordingFetch(() => ({ status: 200 }));
const run = (
  app: DevApp,
  spawn: ReturnType<typeof world>["spawn"],
  fetcher = allOk().fetch,
  env: Record<string, string> = ENV,
) => {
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
};
const tokensIn = (call: SpawnCall) =>
  Object.values(TOKENS).filter((token) => Object.values(call.options.env ?? {}).includes(token));
const dockerConfigOf = (calls: SpawnCall[]) =>
  calls.find((call) => call.command === "flyctl")?.options.env?.["DOCKER_CONFIG"];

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

    const steps = calls.map((call) => `${call.command} ${call.args.slice(0, 2).join(" ")}`);
    expect(steps).toEqual([
      "git -C /home/runner/work/Mon-bro/Mon-bro",
      "git -C /home/runner/work/Mon-bro/Mon-bro",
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
      `docker push ${imageTag("site", COMMIT)}`,
      "flyctl deploy --config",
      "flyctl machines list",
    ]);
    expect(calls[0]?.args).toEqual(["-C", REPO, "status", "--porcelain", "--untracked-files=all"]);
    expect(calls[1]?.args).toEqual(["-C", REPO, "rev-parse", "HEAD"]);
    expect(calls[2]?.args).toEqual([
      "build",
      "--file",
      "infra/site/Dockerfile",
      "--tag",
      "monbro-site:build",
      "--label",
      `org.opencontainers.image.revision=${COMMIT}`,
      ".",
    ]);
    expect(calls[2]?.options.cwd).toBe(REPO);
    expect(calls[4]?.args).toEqual([
      "run",
      "--rm",
      "--network",
      "none",
      "--entrypoint",
      "sh",
      "monbro-site:build",
      "-c",
      LISTING,
      "sh",
      "site",
    ]);
    expect(calls[11]?.args).toEqual(["tag", "monbro-site:build", `registry.fly.io/monbro-site-dev:sha-${COMMIT}`]);
    expect(calls[13]?.args).toEqual(deployArgs("site", REPO, COMMIT));
    expect(calls[14]?.args).toEqual(["machines", "list", "--app", "monbro-site-dev", "--json"]);

    // One token, the site's, reaches flyctl and nothing else; Docker gets only its configuration
    // folder, which `auth docker` writes to and which is gone at the end.
    const dockerConfig = dockerConfigOf(calls);
    expect(dockerConfig).toMatch(/monbro-deploy-[^/]+\/docker$/u);
    for (const call of calls) {
      if (call.command === "flyctl") {
        expect(call.options.env).toEqual({
          FLY_API_TOKEN: "site-token-value",
          HOME: "/home/runner",
          DOCKER_CONFIG: dockerConfig,
        });
      } else {
        expect(tokensIn(call)).toEqual([]);
      }
    }
    for (const call of calls.slice(11, 13)) expect(call.options.env).toEqual({ DOCKER_CONFIG: dockerConfig });
    expect(existsSync(dirname(dockerConfig ?? "/nonexistent/x"))).toBe(false);

    // The image's own check asked it locally; then Fly's proxy was asked over HTTPS.
    expect(asks.map((ask: FetchCall) => ask.url)).toEqual([
      "http://127.0.0.1:49153/",
      "https://monbro-site-dev.fly.dev/",
    ]);
    // A redirect is an answer, not the app's: neither ask follows one.
    expect(redirects).toEqual(["manual", "manual"]);
    expect(said).toEqual([
      `deploy: monbro-site-dev, commit ${COMMIT.slice(0, 12)}`,
      "web-image: the site image passed: runs as node, holds no test, tool or .env, answers /",
      "deploy: monbro-site:build built and checked",
      `deploy: pushed registry.fly.io/monbro-site-dev:sha-${COMMIT}@${DIGEST}`,
      `deploy: ${MACHINE} of monbro-site-dev run ${DIGEST}`,
      "deploy: https://monbro-site-dev.fly.dev/ answered 200",
    ]);
  });

  it("builds the API with its own image script, which checks it, and uses the API's token", async () => {
    const { spawn, calls } = world("api");
    const { fetch, calls: asks } = allOk();
    await run("api", spawn, fetch).done;
    expect(calls[2]).toMatchObject({
      command: "node",
      args: ["services/api/scripts/image.ts"],
      options: { cwd: REPO },
    });
    expect(calls[2]?.options.env).toBeUndefined();
    expect(calls.slice(3).map((call) => `${call.command} ${call.args[0] ?? ""}`)).toEqual([
      "flyctl auth",
      "docker tag",
      "docker push",
      "flyctl deploy",
      "flyctl machines",
    ]);
    expect(calls[4]?.args).toEqual(["tag", LOCAL_TAG.api, `registry.fly.io/monbro-api-dev:sha-${COMMIT}`]);
    for (const call of calls.filter((each) => each.command === "flyctl")) {
      expect(call.options.env?.["FLY_API_TOKEN"]).toBe("api-token-value");
    }
    expect(asks.map((ask) => ask.url)).toEqual([`https://monbro-api-dev.fly.dev${HEALTH.api}`]);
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
    [
      "a GITHUB_SHA that isn't a commit",
      { ...ENV, GITHUB_SHA: "main" },
      () => undefined,
      "deploy: GITHUB_SHA isn't a commit's 40 hexadecimal digits",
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
      "an image that doesn't build",
      ENV,
      (call: SpawnCall) => (call.args[0] === "build" ? failed("no", 1) : undefined),
      "deploy: the site image wasn't built: exit code 1",
      3,
    ],
  ])("refuses %s, and builds or deploys nothing after it", async (_, env, change, message, made) => {
    const { spawn, calls } = world("site", change);
    await expect(run("site", spawn, allOk().fetch, env).done).rejects.toThrow(message);
    expect(calls).toHaveLength(made);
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
    expect(calls).toHaveLength(3);
  });

  it("removes the registry's credential when the login, the push or the deploy fails", async () => {
    const cases: [(call: SpawnCall) => Spawned | undefined, string, string][] = [
      [
        (call) => (call.args[0] === "auth" ? failed("unauthorized", 1) : undefined),
        "deploy: flyctl couldn't log Docker in to Fly's registry: exit code 1: unauthorized",
        "flyctl auth",
      ],
      [
        (call) => (call.args[0] === "push" ? failed("denied", 1) : undefined),
        `deploy: docker couldn't push registry.fly.io/monbro-site-dev:sha-${COMMIT}: exit code 1`,
        "docker push",
      ],
      [
        (call) => (call.args[0] === "push" ? ok("pushed, no digest line\n") : undefined),
        `deploy: docker's push of registry.fly.io/monbro-site-dev:sha-${COMMIT} named no digest`,
        "docker push",
      ],
      [
        (call) => (call.args[0] === "deploy" ? failed("health checks failed", 1) : undefined),
        "deploy: flyctl's deploy of monbro-site-dev failed: exit code 1: health checks failed",
        "flyctl deploy",
      ],
    ];
    for (const [change, message, last] of cases) {
      const { spawn, calls } = world("site", change);
      await expect(run("site", spawn).done).rejects.toThrow(message);
      expect(`${calls.at(-1)?.command ?? ""} ${calls.at(-1)?.args[0] ?? ""}`).toBe(last);
      expect(existsSync(dirname(dockerConfigOf(calls) ?? "/nonexistent/x"))).toBe(false);
    }
  });

  it("refuses a deploy whose started Machines don't all run the pushed digest, or of which none is started", async () => {
    const answer = (list: string) => (call: SpawnCall) => (call.args[0] === "machines" ? ok(list) : undefined);
    const other = world("site", answer(machines({ digest: DIGEST }, { id: "3d8d9a1b2c3d4e", digest: OTHER })));
    await expect(run("site", other.spawn).done).rejects.toThrow(
      "deploy: 3d8d9a1b2c3d4e of monbro-site-dev doesn't run the pushed digest",
    );
    const none = world("site", answer(machines({ state: "stopped", digest: DIGEST })));
    await expect(run("site", none.spawn).done).rejects.toThrow("deploy: no Machine of monbro-site-dev is started");
    const failing = world("site", (call) => (call.args[0] === "machines" ? failed("unauthorized", 1) : undefined));
    await expect(run("site", failing.spawn).done).rejects.toThrow(
      "deploy: flyctl couldn't list monbro-site-dev's Machines: exit code 1: unauthorized",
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
        const said: string[] = [];
        const done = deploy({
          app: "site",
          spawn: world("site").spawn,
          fetch: fetcher.fetch,
          env: ENV,
          repo: REPO,
          say: (line) => said.push(line),
          sleep: () => {
            now += 60_000;
            return Promise.resolve();
          },
        });
        await expect(done).rejects.toThrow(
          `deploy: https://monbro-site-dev.fly.dev/ didn't answer 200 (last: ${last})`,
        );
      }
    } finally {
      Date.now = realNow;
    }
  });
});

describe("startedMachines", () => {
  it("reads each started Machine's digest, from its image reference or else its configured image", () => {
    expect(
      startedMachines(
        machines(
          { digest: DIGEST },
          { id: "3d8d9a1b2c3d4e", image: `registry.fly.io/monbro-site-dev:sha-${COMMIT}@${OTHER}` },
          { id: "5e8d9a1b2c3d4e", state: "stopped", digest: OTHER },
          { id: "6e8d9a1b2c3d4e", image: "registry.fly.io/monbro-site-dev:latest" },
        ),
      ),
    ).toEqual([
      { id: MACHINE, digest: DIGEST },
      { id: "3d8d9a1b2c3d4e", digest: OTHER },
      { id: "6e8d9a1b2c3d4e", digest: undefined },
    ]);
  });

  it("reads Go's null as none, and refuses what isn't a list of Machines", () => {
    expect(startedMachines("null")).toEqual([]);
    expect(() => startedMachines("not json")).toThrow("deploy: flyctl's list of Machines isn't JSON");
    expect(() => startedMachines("{}")).toThrow("deploy: flyctl's list of Machines isn't a list");
    expect(() => startedMachines(machines({ id: "../etc" }))).toThrow(
      "deploy: flyctl's list of Machines has an entry without a Machine's id",
    );
  });
});

describe("pushedDigest", () => {
  it("reads the last digest docker push printed, and nothing from a push that printed none", () => {
    expect(pushedDigest(`a: digest: ${OTHER} size: 1\nsha-x: digest: ${DIGEST} size: 2203\n`)).toBe(DIGEST);
    expect(pushedDigest("Pushed\n")).toBeUndefined();
    expect(pushedDigest("digest: sha256:short size: 1")).toBeUndefined();
  });
});
