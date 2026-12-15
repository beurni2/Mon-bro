// What the scripts ask of `flyctl` (fly.ts), against a recording fake: no session can run `flyctl`.
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { failed, ok, recordingSpawn } from "./fakes.ts";
import {
  allowed,
  createApp,
  deployArgs,
  existingApps,
  flyFor,
  imageTag,
  organizations,
  secretNames,
  stageSecrets,
} from "./fly.ts";

const ENV = {
  FLY_API_TOKEN_ORG: "org-token-value",
  FLY_API_TOKEN_API: "api-token-value",
  FLY_API_TOKEN_STUDIO: "studio-token-value",
  HOME: "/home/runner",
  DATABASE_ADMIN_URL: "not for flyctl",
  PATH: "/usr/bin",
};

describe("the calls each token may make", () => {
  it.each([
    ["org", ["orgs", "list", "--json"], true],
    ["org", ["apps", "list", "--json"], true],
    ["org", ["apps", "create", "monbro-api-dev", "--org", "mon-bro"], true],
    ["org", ["apps", "create", "monbro-studio-dev", "--org", "personal"], true],
    ["org", ["apps", "create", "monbro-api", "--org", "mon-bro"], false],
    ["org", ["apps", "create", "monbro-api-dev"], false],
    ["org", ["apps", "create", "monbro-api-dev", "--org", "Mon Bro"], false],
    ["org", ["apps", "create", "monbro-api-dev", "--org", "mon-bro", "--network", "x"], false],
    ["org", ["apps", "destroy", "monbro-api-dev", "--yes"], false],
    ["org", ["secrets", "import", "--stage", "-a", "monbro-api-dev"], false],
    ["org", ["orgs", "list"], false],
    ["api", ["secrets", "import", "--stage", "-a", "monbro-api-dev"], true],
    ["api", ["secrets", "import", "--stage", "-a", "monbro-studio-dev"], false],
    ["api", ["secrets", "import", "-a", "monbro-api-dev"], false],
    ["api", ["secrets", "import", "--stage", "-a", "monbro-api-dev", "-a", "other"], false],
    ["api", ["secrets", "list", "-a", "monbro-api-dev"], false],
    ["api", ["secrets", "list", "-a", "monbro-api-dev", "--json"], true],
    ["studio", ["secrets", "list", "-a", "monbro-studio-dev", "--json"], true],
    ["api", ["secrets", "list", "-a", "monbro-studio-dev", "--json"], false],
    ["org", ["secrets", "list", "-a", "monbro-api-dev", "--json"], false],
    ["api", ["secrets", "list", "--json", "-a", "monbro-api-dev"], false],
    ["api", ["secrets", "unset", "SESSION_KEY", "-a", "monbro-api-dev"], false],
    ["api", ["apps", "list", "--json"], false],
    ["studio", ["secrets", "import", "--stage", "-a", "monbro-studio-dev"], true],
    ["site", ["secrets", "import", "--stage", "-a", "monbro-site-dev"], true],
    ["api", ["auth", "docker"], true],
    ["org", ["auth", "docker"], false],
    ["api", ["auth", "token"], false],
    ["api", ["machines", "list", "--app", "monbro-api-dev", "--json"], true],
    ["api", ["machines", "list", "--app", "monbro-site-dev", "--json"], false],
    ["api", ["machines", "destroy", "--app", "monbro-api-dev", "--force"], false],
    ["org", ["machines", "list", "--app", "monbro-api-dev", "--json"], false],
    // Argument by argument: words joined into one argument, or split, are another call.
    ["api", ["auth docker"], false],
    ["api", ["machines list", "--app", "monbro-api-dev", "--json"], false],
    ["org", ["orgs list --json"], false],
    ["api", ["secrets", "import", "--stage", "-a monbro-api-dev"], false],
  ] as const)("%s: %j is %s", (scope, args, yes) => {
    expect(allowed(scope, args)).toBe(yes);
  });

  const COMMIT = "0123456789abcdef0123456789abcdef01234567";
  const BUILD = { commit: COMMIT, run: "12345678901", attempt: "2" };
  const TAG = `sha-${COMMIT}-run-12345678901-2`;
  it("lets an app's token deploy that app's image of one build with that app's fly.toml, and nothing else", () => {
    const args = deployArgs("studio", "/home/runner/work/Mon-bro/Mon-bro", BUILD);
    expect(args).toEqual([
      "deploy",
      "--config",
      "/home/runner/work/Mon-bro/Mon-bro/infra/studio/fly.toml",
      "--app",
      "monbro-studio-dev",
      "--image",
      `registry.fly.io/monbro-studio-dev:${TAG}`,
      "--remote-only",
      "--ha=false",
      "--wait-timeout",
      "10m0s",
    ]);
    expect(imageTag("api", BUILD)).toBe(`registry.fly.io/monbro-api-dev:${TAG}`);
    expect(allowed("studio", args)).toBe(true);
    expect(allowed("api", args)).toBe(false);
    expect(allowed("org", args)).toBe(false);
    const swap = (index: number, value: string) => args.map((arg, at) => (at === index ? value : arg));
    for (const changed of [
      swap(2, "infra/studio/fly.toml"),
      swap(2, "/repo/infra/api/fly.toml"),
      swap(2, "/repo/../elsewhere/infra/studio/fly.toml"),
      swap(4, "monbro-api-dev"),
      swap(6, `registry.fly.io/monbro-api-dev:${TAG}`),
      swap(6, "registry.fly.io/monbro-studio-dev:latest"),
      swap(6, `registry.fly.io/monbro-studio-dev:sha-${COMMIT}`),
      swap(6, `registry.fly.io/monbro-studio-dev:${TAG}@sha256:${"a".repeat(64)}`),
      swap(6, "docker.io/library/node:26"),
      swap(7, "--local-only"),
      swap(8, "--ha=true"),
      [...args.slice(0, 7), ...args.slice(8)],
      [...args, "--build-arg", "X=1"],
      args.slice(0, -2),
      [...args.slice(0, -2), "--wait-timeout 10m0s"],
    ]) {
      expect(allowed("studio", changed), changed.join(" ")).toBe(false);
    }
  });
});

describe("flyFor", () => {
  it("gives flyctl a deploy's Docker configuration folder, and a deploy its own timeout", async () => {
    const { spawn, calls } = recordingSpawn(() => ok());
    const fly = flyFor(spawn, ENV, "api", "/tmp/monbro-deploy-x/docker");
    await fly.run(["auth", "docker"]);
    await fly.run(
      deployArgs("api", "/repo", { commit: "0123456789abcdef0123456789abcdef01234567", run: "1", attempt: "1" }),
      undefined,
      900_000,
    );
    expect(calls[0]?.options.env).toEqual({
      FLY_API_TOKEN: "api-token-value",
      HOME: "/home/runner",
      DOCKER_CONFIG: "/tmp/monbro-deploy-x/docker",
    });
    expect(calls[0]?.options.timeoutMs).toBe(120_000);
    expect(calls[1]?.options.timeoutMs).toBe(900_000);
  });

  it("reads only its scope's token, and names a missing one", () => {
    expect(() => flyFor(recordingSpawn().spawn, ENV, "site")).toThrow(/^set FLY_API_TOKEN_SITE$/u);
    expect(() => flyFor(recordingSpawn().spawn, {}, "org")).toThrow(/^set FLY_API_TOKEN_ORG$/u);
  });

  it("gives flyctl its token as FLY_API_TOKEN and HOME, nothing else, in an empty folder of its own", async () => {
    const { spawn, calls } = recordingSpawn((call) => {
      expect(existsSync(call.options.cwd ?? "")).toBe(true);
      return ok("{}");
    });
    await flyFor(spawn, ENV, "org").run(["orgs", "list", "--json"]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.command).toBe("flyctl");
    expect(calls[0]?.options.env).toEqual({ FLY_API_TOKEN: "org-token-value", HOME: "/home/runner" });
    expect(calls[0]?.options.cwd).toMatch(/monbro-fly-/u);
    expect(existsSync(calls[0]?.options.cwd ?? "")).toBe(false);
  });

  it("refuses a call its token isn't for before any process starts", async () => {
    const { spawn, calls } = recordingSpawn();
    await expect(flyFor(spawn, ENV, "api").run(["apps", "destroy", "monbro-api-dev"])).rejects.toThrow(
      /FLY_API_TOKEN_API isn't used for that call/u,
    );
    await expect(
      flyFor(spawn, ENV, "org").run(["secrets", "import", "--stage", "-a", "monbro-api-dev"]),
    ).rejects.toThrow(/FLY_API_TOKEN_ORG isn't used/u);
    expect(calls).toHaveLength(0);
  });
});

describe("what the scripts read of flyctl's answers", () => {
  it("lists the organizations by slug", async () => {
    const { spawn } = recordingSpawn(() => ok('{"personal":"Me","mon-bro":"Mon Bro"}'));
    expect(await organizations(flyFor(spawn, ENV, "org"))).toEqual(["mon-bro", "personal"]);
    const broken = recordingSpawn(() => ok("[]"));
    await expect(organizations(flyFor(broken.spawn, ENV, "org"))).rejects.toThrow(/isn't one it can read/u);
    const none = recordingSpawn(() => ok("null\n"));
    expect(await organizations(flyFor(none.spawn, ENV, "org"))).toEqual([]);
  });

  it("finds which of dev's apps exist by their Name, and refuses a list it can't read", async () => {
    const list = JSON.stringify([
      { ID: "monbro-api-dev", Name: "monbro-api-dev", Organization: { Slug: "mon-bro" } },
      { ID: "something-else", Name: "something-else" },
    ]);
    const { spawn } = recordingSpawn(() => ok(list));
    expect([...(await existingApps(flyFor(spawn, ENV, "org")))]).toEqual(["monbro-api-dev"]);
    for (const empty of ["[]\n", "null\n"]) {
      const none = recordingSpawn(() => ok(empty));
      expect([...(await existingApps(flyFor(none.spawn, ENV, "org")))], empty).toEqual([]);
    }
    for (const answer of ['{"Name":"monbro-api-dev"}', '[{"name":"monbro-api-dev"}]', "not json", ""]) {
      const odd = recordingSpawn(() => ok(answer));
      await expect(existingApps(flyFor(odd.spawn, ENV, "org")), answer).rejects.toThrow(/list of apps/u);
    }
    const down = recordingSpawn(() => failed("Error: unauthorized"));
    await expect(existingApps(flyFor(down.spawn, ENV, "org"))).rejects.toThrow(
      /couldn't list the apps: exit code 1: Error: unauthorized/u,
    );
  });

  it("reads the names of an app's secrets, deployed or staged, never anything else, and refuses a list it can't read", async () => {
    const list = JSON.stringify([
      { name: "SESSION_KEY", digest: "a1b2c3d4", status: "Deployed", created_at: "2026-12-08T03:00:00Z" },
      { name: "PICKUP_KEY", digest: "e5f6a7b8", status: "Staged" },
      { name: "DATABASE_URL", digest: "c9d0e1f2" },
    ]);
    const { spawn, calls } = recordingSpawn(() => ok(`${list}\n`));
    expect([...(await secretNames(flyFor(spawn, ENV, "api")))]).toEqual(["SESSION_KEY", "PICKUP_KEY", "DATABASE_URL"]);
    expect(calls[0]?.args).toEqual(["secrets", "list", "-a", "monbro-api-dev", "--json"]);
    expect(calls[0]?.options.env?.["FLY_API_TOKEN"]).toBe("api-token-value");
    expect(calls[0]?.options.input).toBeUndefined();
    const none = recordingSpawn(() => ok("[]\n"));
    expect([...(await secretNames(flyFor(none.spawn, ENV, "studio")))]).toEqual([]);
    // Anything else is refused, `null` too: flyctl never writes it, and a caller takes a missing name for a key to make.
    for (const answer of [
      "null\n",
      '{"name":"SESSION_KEY"}',
      '[{"Name":"SESSION_KEY"}]',
      '[{"name":""}]',
      "[null]",
      "not json",
      "",
    ]) {
      const odd = recordingSpawn(() => ok(answer));
      await expect(secretNames(flyFor(odd.spawn, ENV, "api")), answer).rejects.toThrow(
        /list of monbro-api-dev's secrets/u,
      );
    }
    const down = recordingSpawn(() => failed("Error: unauthorized"));
    await expect(secretNames(flyFor(down.spawn, ENV, "api"))).rejects.toThrow(
      /couldn't list monbro-api-dev's secrets: exit code 1: Error: unauthorized/u,
    );
    await expect(secretNames(flyFor(spawn, ENV, "org"))).rejects.toThrow(/deploy token, not the organization's/u);
  });

  it("makes an app in the organization named, and says why it couldn't", async () => {
    const { spawn, calls } = recordingSpawn();
    await createApp(flyFor(spawn, ENV, "org"), "monbro-site-dev", "mon-bro");
    expect(calls[0]?.args).toEqual(["apps", "create", "monbro-site-dev", "--org", "mon-bro"]);
    const taken = recordingSpawn(() => failed("Error: Name has already been taken"));
    await expect(createApp(flyFor(taken.spawn, ENV, "org"), "monbro-site-dev", "mon-bro")).rejects.toThrow(
      /couldn't make monbro-site-dev: exit code 1: Error: Name has already been taken/u,
    );
  });
});

describe("staging secrets", () => {
  it("sends NAME=VALUE lines on standard input, with the app's own token, and nothing on the command line", async () => {
    const { spawn, calls } = recordingSpawn();
    const names = await stageSecrets(flyFor(spawn, ENV, "api"), {
      TOTP_KEY: "t".repeat(43),
      SESSION_KEY: "s".repeat(43),
    });
    expect(names).toEqual(["SESSION_KEY", "TOTP_KEY"]);
    expect(calls[0]?.args).toEqual(["secrets", "import", "--stage", "-a", "monbro-api-dev"]);
    expect(calls[0]?.options.env).toEqual({ FLY_API_TOKEN: "api-token-value", HOME: "/home/runner" });
    expect(calls[0]?.options.input).toBe(`SESSION_KEY=${"s".repeat(43)}\nTOTP_KEY=${"t".repeat(43)}\n`);
    expect(calls[0]?.args.join(" ")).not.toContain("sss");
  });

  it("stages a database URL as written", async () => {
    const { spawn, calls } = recordingSpawn();
    const url =
      "postgresql://monbro_app.abcdefghijklmnopqrst:abcdef-ghijkl-mnopqr@aws-1-eu-west-3.pooler.supabase.com:5432/postgres";
    await stageSecrets(flyFor(spawn, ENV, "api"), { DATABASE_URL: url });
    expect(calls[0]?.options.input).toBe(`DATABASE_URL=${url}\n`);
  });

  it("refuses a value flyctl wouldn't read back as written, naming it and not quoting it", async () => {
    for (const value of ["has#hash", "has space", '"quoted"', "line\nbreak", "'single'", ""]) {
      const { spawn, calls } = recordingSpawn();
      let message = "";
      try {
        await stageSecrets(flyFor(spawn, ENV, "api"), { SESSION_KEY: value });
      } catch (error) {
        message = error instanceof Error ? error.message : "";
      }
      expect(message, JSON.stringify(value)).toBe(
        "SESSION_KEY's value isn't one flyctl's import reads back as written",
      );
      expect(calls).toHaveLength(0);
    }
    await expect(stageSecrets(flyFor(recordingSpawn().spawn, ENV, "api"), { "bad name": "x" })).rejects.toThrow(
      /isn't a secret's name/u,
    );
  });

  it("isn't done with the organization's token, and says why flyctl refused", async () => {
    await expect(stageSecrets(flyFor(recordingSpawn().spawn, ENV, "org"), { A: "b" })).rejects.toThrow(
      /with an app's deploy token/u,
    );
    const refused = recordingSpawn(() => failed("Error: app not found"));
    await expect(
      stageSecrets(flyFor(refused.spawn, ENV, "studio"), { MONBRO_STUDIO_COOKIE_KEY: "k".repeat(43) }),
    ).rejects.toThrow(
      /couldn't stage MONBRO_STUDIO_COOKIE_KEY on monbro-studio-dev: exit code 1: Error: app not found/u,
    );
  });
});
