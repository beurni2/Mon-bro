// The site's and Studio's images' check (web-image.ts), against fakes of docker and HTTP. The real
// images were built and checked in the session, with seven broken ones refused
// (docs/plans/stage-0-deploy.md section 5).
import { describe, expect, it } from "vitest";
import { failed, ok, recordingFetch, recordingSpawn, type SpawnCall } from "./fakes.ts";
import type { Spawned } from "./spawn.ts";
import { checkWebImage, configProblems, DEV_TOOLS, LISTING, listingProblems, WEB_COMMAND } from "./web-image.ts";

const GOOD_CONFIG = {
  User: "node",
  Entrypoint: ["docker-entrypoint.sh"],
  Cmd: [...WEB_COMMAND],
  WorkingDir: "/app/apps/site",
  ExposedPorts: { "3000/tcp": {} },
  Env: ["PATH=/usr/local/bin:/usr/bin", "NODE_ENV=production", "PORT=3000", "HOSTNAME=0.0.0.0"],
};
const inspect = (config: Record<string, unknown> = GOOD_CONFIG) => JSON.stringify([{ Config: config }]);
const CONTAINER = "0123456789abcdef0123456789abcdef";

describe("the image's configuration", () => {
  it("passes the site's as built", () => {
    expect(configProblems("site", JSON.parse(inspect()))).toEqual([]);
  });

  it.each([
    ["root", { User: "" }, "it doesn't run as node"],
    ["another entrypoint", { Entrypoint: ["sh"] }, "its entrypoint isn't the base's docker-entrypoint.sh"],
    ["no inspector guard", { Cmd: ["node", "server.js"] }, "its command isn't node --disable-sigusr1 server.js"],
    ["another folder", { WorkingDir: "/app" }, "it doesn't start in /app/apps/site"],
    ["another port", { ExposedPorts: { "8080/tcp": {} } }, "it doesn't expose port 3000 alone"],
    [
      "a secret set in the image",
      { Env: ["NODE_ENV=production", "MONBRO_STUDIO_COOKIE_KEY=x"] },
      "its configuration sets MONBRO_STUDIO_COOKIE_KEY, a secret's kind of name",
    ],
    ["no production mode", { Env: ["PORT=3000"] }, "it doesn't set NODE_ENV=production"],
  ])("refuses %s", (_, change, problem) => {
    expect(configProblems("site", JSON.parse(inspect({ ...GOOD_CONFIG, ...change })))).toEqual([problem]);
  });

  it("refuses Studio's folder for the site, and an answer with no configuration", () => {
    expect(configProblems("studio", JSON.parse(inspect()))).toEqual(["it doesn't start in /app/apps/studio"]);
    expect(configProblems("site", [])).toEqual(["docker gave no configuration for the image"]);
    expect(configProblems("site", undefined)).toEqual(["docker gave no configuration for the image"]);
  });
});

describe("what the image holds", () => {
  it("passes an empty listing, and counts each kind of finding without naming a path", () => {
    expect(listingProblems("")).toEqual([]);
    const problems = listingProblems(
      [
        "stray /app/apps/site/.env.local",
        "stray /app/apps/site/a.test.ts",
        "owner /app/apps/site/server.js",
        "writable /app/x",
        "tool /app/node_modules/vitest",
        "missing server.js",
      ].join("\n"),
    );
    expect(problems).toEqual([
      "it holds 2 × a .env file or a test",
      "it holds 1 × a file root doesn't own",
      "it holds 1 × a file anyone may write",
      "it holds 1 × a build or test tool",
      "it has no server.js where its command starts",
    ]);
    expect(problems.join(" ")).not.toMatch(/\/app/u);
  });

  it("refuses a line it doesn't know rather than passing it: a find's error among them", () => {
    expect(listingProblems("something else")).toEqual(["its listing has lines the check doesn't know"]);
    expect(listingProblems("find: '/app/x': Permission denied")).toEqual([
      "its listing has lines the check doesn't know",
    ]);
    // The script sends its errors to the lines the check reads.
    expect(LISTING.startsWith("exec 2>&1; ")).toBe(true);
  });

  it("looks for every dev tool by its package folder, not by any folder of that name", () => {
    for (const tool of DEV_TOOLS) expect(LISTING).toContain(`-path '*/node_modules/${tool}' -prune`);
    expect(LISTING).toContain(`test -f /app/apps/"$1"/server.js`);
  });
});

/** A docker that answers each call by its first arguments. */
function docker(overrides: (call: SpawnCall) => Spawned | undefined = () => undefined) {
  return recordingSpawn((call) => {
    const answer = overrides(call);
    if (answer !== undefined) return answer;
    const [verb, second] = call.args;
    if (verb === "image" && second === "inspect") return ok(inspect());
    if (verb === "run" && second === "--rm") return ok("");
    if (verb === "run") return ok(`${CONTAINER}\n`);
    if (verb === "port") return ok("127.0.0.1:49153\n");
    if (verb === "inspect") return ok("143\n");
    return ok();
  });
}

describe("checkWebImage", () => {
  it("inspects, lists without a network, starts with test values, asks the health path until 200, stops and removes", async () => {
    const studio = inspect({ ...GOOD_CONFIG, WorkingDir: "/app/apps/studio" });
    const { spawn, calls } = docker((call) => (call.args[0] === "image" ? ok(studio) : undefined));
    let asked = 0;
    const { fetch, calls: asks } = recordingFetch(() => ({ status: (asked += 1) < 3 ? 503 : 200 }));
    const lines = await checkWebImage({
      spawn,
      fetch,
      app: "studio",
      image: "monbro-studio:build",
      sleep: async () => {},
    });
    expect(lines).toEqual([
      "web-image: the studio image passed: runs as node, holds no test, tool or .env, answers /connexion",
    ]);
    expect(calls.map((call) => call.command)).toEqual(Array(calls.length).fill("docker"));
    expect(calls[0]?.args).toEqual(["image", "inspect", "monbro-studio:build"]);
    expect(calls[1]?.args).toEqual([
      "run",
      "--rm",
      "--network",
      "none",
      "--user",
      "root",
      "--entrypoint",
      "sh",
      "monbro-studio:build",
      "-c",
      LISTING,
      "sh",
      "studio",
    ]);
    const start = calls[2]?.args ?? [];
    expect(start.slice(0, 4)).toEqual(["run", "--detach", "--publish", "127.0.0.1::3000"]);
    expect(start.at(-1)).toBe("monbro-studio:build");
    const values = start.filter((_, index) => start[index - 1] === "--env");
    expect(values.map((value) => value.split("=", 1)[0])).toEqual(["MONBRO_API_URL", "MONBRO_STUDIO_COOKIE_KEY"]);
    expect(values[0]).toBe("MONBRO_API_URL=http://127.0.0.1:9");
    expect(asks.map((call) => call.url)).toEqual(Array(3).fill("http://127.0.0.1:49153/connexion"));
    expect(calls.slice(3).map((call) => call.args)).toEqual([
      ["port", CONTAINER, "3000/tcp"],
      ["stop", "--time", "10", CONTAINER],
      ["inspect", "--format", "{{.State.ExitCode}}", CONTAINER],
      ["rm", "--force", CONTAINER],
    ]);
    // Docker is given no environment of the caller's: no token reaches it.
    for (const call of calls) expect(call.options.env).toBeUndefined();
  });

  it("refuses an image with every problem named, before it is started", async () => {
    const { spawn, calls } = docker((call) =>
      call.args[0] === "image"
        ? ok(inspect({ ...GOOD_CONFIG, User: "root" }))
        : call.args[1] === "--rm"
          ? ok("tool /app/node_modules/eslint\n")
          : undefined,
    );
    await expect(
      checkWebImage({ spawn, fetch: recordingFetch(() => ({ status: 200 })).fetch, app: "site", image: "x" }),
    ).rejects.toThrow(
      "web-image: the site image is refused: it doesn't run as node; it holds 1 × a build or test tool",
    );
    expect(calls).toHaveLength(2);
  });

  it("removes the container when the health path never answers 200", async () => {
    const { spawn, calls } = docker();
    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;
    try {
      const promise = checkWebImage({
        spawn,
        fetch: recordingFetch(() => ({ status: 500 })).fetch,
        app: "site",
        image: "x",
        sleep: () => {
          now += 30_000;
          return Promise.resolve();
        },
      });
      await expect(promise).rejects.toThrow(
        "web-image: the site image didn't answer / with 200 within 60 s (last: 500)",
      );
    } finally {
      Date.now = realNow;
    }
    expect(calls.at(-1)?.args).toEqual(["rm", "--force", CONTAINER]);
  });

  it("refuses a server that doesn't stop on SIGTERM, or a start with no container id", async () => {
    const killed = docker((call) => (call.args[0] === "inspect" ? ok("137\n") : undefined));
    await expect(
      checkWebImage({
        spawn: killed.spawn,
        fetch: recordingFetch(() => ({ status: 200 })).fetch,
        app: "site",
        image: "x",
      }),
    ).rejects.toThrow("web-image: the site server didn't stop on SIGTERM within 10 s");
    expect(killed.calls.at(-1)?.args).toEqual(["rm", "--force", CONTAINER]);
    const noStart = docker((call) => (call.args[1] === "--detach" ? failed("no", 125) : undefined));
    await expect(
      checkWebImage({
        spawn: noStart.spawn,
        fetch: recordingFetch(() => ({ status: 200 })).fetch,
        app: "site",
        image: "x",
      }),
    ).rejects.toThrow("web-image: the site image didn't start: exit code 125");
  });
});
