// The scripts as `ops` runs them (run.ts), against fakes of flyctl, psql, Supabase and the database
// link: what each reads, what it refuses before touching anything, what it asks, and that no secret
// reaches a line it says. tests/src/db/ops.test.ts runs their database halves against Postgres.
import { join } from "node:path";
import type postgres from "postgres";
import { describe, expect, it } from "vitest";
import { failed, ok, recordingFetch, recordingSpawn, type SpawnCall } from "./fakes.ts";
import { nthTestNumber, runScript, SCRIPTS, SIGN_IN_WAITS_MS, type OpsContext } from "./run.ts";
import type { Spawn } from "./spawn.ts";

const REF = "abcdefghijklmnopqrst";
const HOST = "aws-1-eu-west-3.pooler.supabase.com";
const ADMIN_PASSWORD = "Adm1nPassword0123";
const APP_PASSWORD = "abcdef-ghijkl-mnopqr";
const APP_URL = `postgresql://monbro_app.${REF}:${APP_PASSWORD}@${HOST}:5432/postgres`;
const REPO = join(import.meta.dirname, "..", "..", "..");
const ENV = {
  DATABASE_ADMIN_URL: `postgresql://postgres.${REF}:${ADMIN_PASSWORD}@${HOST}:5432/postgres`,
  DATABASE_APP_PASSWORD: APP_PASSWORD,
  SUPABASE_PROJECT_REF: REF,
  SUPABASE_ACCESS_TOKEN: "a-made-up-access-token",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_AbCdEf0123456789",
  SUPABASE_SECRET_KEY: "sb_secret_AbCdEf0123456789_xyz",
  DEV_TEST_CODES: "+22670000001:123456,+22670000002:654321",
  CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  CLOUDFLARE_AI_TOKEN: `cfut_${"MadeUpToken".repeat(4)}`,
  FLY_API_TOKEN_ORG: "org-token-value",
  FLY_API_TOKEN_API: "api-token-value",
  FLY_API_TOKEN_SITE: "site-token-value",
  FLY_API_TOKEN_STUDIO: "studio-token-value",
  HOME: "/home/runner",
};

/** A database link that answers by the query's text, or fails with `error`. */
function fakeSql(answer: (query: string) => readonly object[] | Error): postgres.Sql {
  const sql = (strings: TemplateStringsArray) => {
    const rows = answer(strings.join("?"));
    return rows instanceof Error ? Promise.reject(rows) : Promise.resolve(rows);
  };
  return Object.assign(sql, { end: () => Promise.resolve() }) as unknown as postgres.Sql;
}

/** The test's n-th "random" bytes: not one byte repeated, which the API refuses as a key. */
const fakeKey = (n: number, bytes = 32) => Buffer.from(Array.from({ length: bytes }, (_, i) => (i * 7 + n) % 256));

const asMonbroApp = () => fakeSql((query) => (query.includes("current_user") ? [{ me: "monbro_app" }] : []));

interface Run {
  readonly said: string[];
  readonly held: string[];
  readonly connected: string[];
  readonly calls: SpawnCall[];
}

async function run(
  script: string,
  args: readonly string[] = [],
  options: {
    env?: Readonly<Record<string, string | undefined>>;
    spawn?: (call: SpawnCall) => ReturnType<typeof ok>;
    connect?: (onnotice?: (message: string) => void) => postgres.Sql;
    random?: (bytes: number) => Buffer;
    fetch?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<Run & { error: Error | undefined }> {
  const recording = recordingSpawn(options.spawn);
  const said: string[] = [];
  const held: string[] = [];
  const connected: string[] = [];
  let counter = 0;
  const ctx: OpsContext = {
    env: options.env ?? ENV,
    args,
    repo: REPO,
    spawn: recording.spawn satisfies Spawn,
    fetch: options.fetch ?? recordingFetch(() => undefined).fetch,
    connect: (url, onnotice) => {
      connected.push(url);
      return (options.connect ?? asMonbroApp)(onnotice);
    },
    random: options.random ?? ((bytes) => fakeKey((counter += 1), bytes)),
    say: (line) => said.push(line),
    hold: (value) => held.push(value),
    ...(options.sleep === undefined ? {} : { sleep: options.sleep }),
  };
  let error: Error | undefined;
  try {
    await runScript(script, ctx);
  } catch (caught) {
    error = caught instanceof Error ? caught : new Error(String(caught));
  }
  return { said, held, connected, calls: recording.calls, error };
}

/** Nothing secret in what a run said or failed with. */
function expectNoSecret(result: { said: string[]; error: Error | undefined }, also: readonly string[] = []) {
  const text = [...result.said, result.error?.message ?? ""].join("\n");
  for (const secret of [ADMIN_PASSWORD, APP_PASSWORD, "token-value", "123456", "654321", ...also]) {
    expect(text).not.toContain(secret);
  }
}

describe("the entry", () => {
  it("lists the scripts when none, or an unknown one, is named", async () => {
    for (const name of [undefined, "deploy-prod", "__proto__", "toString"]) {
      const result = await run(name as string);
      expect(result.error?.message, String(name)).toMatch(
        /^ops: (?:name a script|no script has that name); they are:\n/u,
      );
      for (const script of Object.keys(SCRIPTS)) expect(result.error?.message).toContain(`  ${script}: `);
    }
  });

  it("refuses a positional argument or an option a script doesn't take", async () => {
    expect((await run("migrate", ["extra"])).error?.message).toMatch(/^migrate: /u);
    expect((await run("keys", ["--app", "monbro-api-dev"])).error?.message).toMatch(/^keys: .*--app/u);
  });

  it("refuses an option given twice, rather than keeping the last", async () => {
    const twice = await run("staff", ["--command", "grant", "--number", "1", "--number", "2", "--role", "admin"]);
    expect(twice.error?.message).toBe("staff: --number is given more than once");
    expect(twice.connected).toHaveLength(0);
  });
});

describe("fly-apps", () => {
  const list = (names: string[]) => ok(JSON.stringify(names.map((name) => ({ ID: name, Name: name }))));

  it("makes nothing when the three apps are there", async () => {
    const result = await run("fly-apps", [], {
      spawn: () => list(["monbro-api-dev", "monbro-site-dev", "monbro-studio-dev", "other"]),
    });
    expect(result.error).toBeUndefined();
    expect(result.calls.map((call) => call.args.join(" "))).toEqual(["apps list --json"]);
    expect(result.said).toEqual([
      "fly-apps: monbro-api-dev is there",
      "fly-apps: monbro-site-dev is there",
      "fly-apps: monbro-studio-dev is there",
    ]);
  });

  it("makes each missing app in the one organization the token sees, with the organization's token", async () => {
    const result = await run("fly-apps", [], {
      spawn: (call) =>
        call.args[0] === "orgs"
          ? ok('{"mon-bro":"Mon Bro"}')
          : call.args[1] === "list"
            ? list(["monbro-api-dev"])
            : ok(),
    });
    expect(result.error).toBeUndefined();
    expect(result.calls.map((call) => call.args.join(" "))).toEqual([
      "apps list --json",
      "orgs list --json",
      "apps create monbro-site-dev --org mon-bro",
      "apps create monbro-studio-dev --org mon-bro",
    ]);
    for (const call of result.calls)
      expect(call.options.env).toEqual({ FLY_API_TOKEN: "org-token-value", HOME: "/home/runner" });
    expect(result.said.slice(1)).toEqual([
      "fly-apps: made monbro-site-dev in mon-bro, with no Machine",
      "fly-apps: made monbro-studio-dev in mon-bro, with no Machine",
    ]);
  });

  it("won't guess between organizations, and takes --org", async () => {
    const several = await run("fly-apps", [], {
      spawn: (call) => (call.args[0] === "orgs" ? ok('{"personal":"Me","mon-bro":"Mon Bro"}') : list([])),
    });
    expect(several.error?.message).toBe("fly-apps: the token sees 2 organizations; say which with --org <slug>");
    expect(several.calls.some((call) => call.args[1] === "create")).toBe(false);
    const named = await run("fly-apps", ["--org", "mon-bro"], {
      spawn: (call) => (call.args[1] === "list" ? list([]) : ok()),
    });
    expect(named.calls.map((call) => call.args.join(" "))).toEqual([
      "apps list --json",
      "apps create monbro-api-dev --org mon-bro",
      "apps create monbro-site-dev --org mon-bro",
      "apps create monbro-studio-dev --org mon-bro",
    ]);
    const odd = await run("fly-apps", ["--org", "Mon Bro"]);
    expect(odd.error?.message).toMatch(/--org takes an organization's slug/u);
    expect(odd.calls).toHaveLength(0);
  });

  it("needs the organization's token", async () => {
    const result = await run("fly-apps", [], { env: { ...ENV, FLY_API_TOKEN_ORG: undefined } });
    expect(result.error?.message).toBe("set FLY_API_TOKEN_ORG");
    expect(result.calls).toHaveLength(0);
  });
});

describe("bootstrap", () => {
  it("runs the file as postgres with a verifier, checks monbro_app logs in, then stages DATABASE_URL", async () => {
    const result = await run("bootstrap");
    expect(result.error).toBeUndefined();
    const [psql, fly] = result.calls;
    expect(psql?.command).toBe("psql");
    expect(psql?.args).toEqual(["-X", "-w", "-q", "-v", "ON_ERROR_STOP=1", "-f", "-"]);
    expect(psql?.options.env?.["PGUSER"]).toBe(`postgres.${REF}`);
    expect(psql?.options.env?.["PGPASSWORD"]).toBe(ADMIN_PASSWORD);
    expect(psql?.options.env?.["PGSSLMODE"]).toBe("verify-full");
    expect(psql?.options.input).toMatch(
      new RegExp(
        `^\\\\set app_password 'SCRAM-SHA-256\\$4096:[^']+'\\n\\\\i '${join(REPO, "db", "bootstrap.sql")}'\\n$`,
        "u",
      ),
    );
    expect(psql?.options.input).not.toContain(APP_PASSWORD);
    expect(result.connected).toEqual([APP_URL]);
    expect(result.held).toContain(APP_URL);
    expect(fly?.args).toEqual(["secrets", "import", "--stage", "-a", "monbro-api-dev"]);
    expect(fly?.options.env).toEqual({ FLY_API_TOKEN: "api-token-value", HOME: "/home/runner" });
    expect(fly?.options.input).toBe(`DATABASE_URL=${APP_URL}\n`);
    expect(result.said).toEqual([
      "bootstrap: db/bootstrap.sql ran: monbro_app has the password, and owns the schema app",
      "bootstrap: monbro_app logs in through the session pooler, under the pinned root",
      "bootstrap: staged DATABASE_URL on monbro-api-dev, for its next deploy",
    ]);
    expectNoSecret(result);
  });

  it("touches nothing until every variable it needs is there and checked", async () => {
    for (const [env, message] of [
      [{ ...ENV, FLY_API_TOKEN_API: undefined }, "set FLY_API_TOKEN_API"],
      [
        { ...ENV, DATABASE_APP_PASSWORD: "short" },
        "DATABASE_APP_PASSWORD must be 20 to 128 letters, digits and hyphens",
      ],
      [
        { ...ENV, SUPABASE_PROJECT_REF: "zyxwvutsrqponmlkjihg" },
        /^DATABASE_ADMIN_URL isn't the session pooler's connection as postgres to SUPABASE_PROJECT_REF/u,
      ],
    ] as const) {
      const result = await run("bootstrap", [], { env });
      expect(result.error?.message).toMatch(message);
      expect(result.calls).toHaveLength(0);
      expect(result.connected).toHaveLength(0);
      expectNoSecret(result);
    }
  });

  it("says why psql failed, with the verifier held back, and stages nothing", async () => {
    let verifier = "";
    const result = await run("bootstrap", [], {
      spawn: (call) => {
        verifier = /'(SCRAM-SHA-256[^']+)'/u.exec(call.options.input ?? "")?.[1] ?? "";
        return failed(`psql: ERROR: near ${verifier}\npsql: FATAL: password authentication failed`, 3);
      },
    });
    expect(result.error?.message).toMatch(
      /^bootstrap: psql failed \(exit 3\), and the file keeps nothing of a failed run:\n/u,
    );
    expect(result.error?.message).toContain("[redacted]");
    expect(result.error?.message).not.toContain(verifier);
    expect(result.calls).toHaveLength(1);
    expect(result.connected).toHaveLength(0);
  });

  it("stops before staging when monbro_app can't log in, and says a refused certificate sent no password", async () => {
    const refusal = Object.assign(new Error("self-signed certificate in certificate chain"), {
      code: "SELF_SIGNED_CERT_IN_CHAIN",
    });
    const slept: number[] = [];
    const result = await run("bootstrap", [], {
      connect: () => fakeSql(() => refusal),
      sleep: (ms) => {
        slept.push(ms);
        return Promise.resolve();
      },
    });
    expect(result.error?.message).toBe(
      "bootstrap: couldn't connect as monbro_app: the pooler's certificate didn't check out against Supabase's root (Error:SELF_SIGNED_CERT_IN_CHAIN), so no password was sent",
    );
    expect(result.calls.map((call) => call.command)).toEqual(["psql"]);
    // Only a refused password is asked again.
    expect(result.connected).toEqual([APP_URL]);
    expect(slept).toEqual([]);
  });

  const refusedPassword = () =>
    Object.assign(new Error(`password authentication failed for user "monbro_app.${REF}"`), { code: "28P01" });
  const asking = (refusals: number) => {
    let asked = 0;
    return () => {
      asked += 1;
      return asked <= refusals ? fakeSql(() => refusedPassword()) : asMonbroApp();
    };
  };
  const retried = (wait: number) =>
    `bootstrap: the pooler refused monbro_app's password (SQLSTATE 28P01), as it can until it drops the one it kept; asking again in ${String(wait / 1000)} s`;

  it("asks again, spaced out, while the pooler still refuses the password it set, then stages DATABASE_URL", async () => {
    expect(SIGN_IN_WAITS_MS).toEqual([20_000, 40_000, 80_000]);
    const slept: number[] = [];
    const result = await run("bootstrap", [], {
      connect: asking(2),
      sleep: (ms) => {
        slept.push(ms);
        return Promise.resolve();
      },
    });
    expect(result.error).toBeUndefined();
    expect(slept).toEqual([20_000, 40_000]);
    expect(result.connected).toEqual([APP_URL, APP_URL, APP_URL]);
    expect(result.said).toEqual([
      "bootstrap: db/bootstrap.sql ran: monbro_app has the password, and owns the schema app",
      retried(20_000),
      retried(40_000),
      "bootstrap: monbro_app logs in through the session pooler, under the pinned root",
      "bootstrap: staged DATABASE_URL on monbro-api-dev, for its next deploy",
    ]);
    expect(result.calls.map((call) => call.command)).toEqual(["psql", "flyctl"]);
    expectNoSecret(result);
  });

  it("stops before staging once its last wait still ends in a refused password, saying so as any script does", async () => {
    const slept: number[] = [];
    const result = await run("bootstrap", [], {
      connect: asking(Number.POSITIVE_INFINITY),
      sleep: (ms) => {
        slept.push(ms);
        return Promise.resolve();
      },
    });
    expect(result.error?.message).toBe(
      "bootstrap: couldn't connect as monbro_app: SQLSTATE 28P01. Has ops bootstrap run, and does DATABASE_APP_PASSWORD hold the password it set?",
    );
    expect(slept).toEqual([20_000, 40_000, 80_000]);
    expect(result.connected).toHaveLength(4);
    expect(result.calls.map((call) => call.command)).toEqual(["psql"]);
    expectNoSecret(result);
  });
});

describe("the scripts that connect as monbro_app", () => {
  it("say a refused password by its code and point at bootstrap, without the driver's words", async () => {
    const refused = Object.assign(new Error(`password authentication failed for user "monbro_app.${REF}"`), {
      code: "28P01",
    });
    for (const script of ["migrate", "seed", "dev-clock", "supabase-probe"]) {
      const result = await run(script, [], {
        connect: () => fakeSql(() => refused),
        fetch: recordingFetch(() => ({ status: 200, json: { db_schema: "" } })).fetch,
      });
      expect(result.error?.message, script).toBe(
        `${script}: couldn't connect as monbro_app: SQLSTATE 28P01. Has ops bootstrap run, and does DATABASE_APP_PASSWORD hold the password it set?`,
      );
      expect(result.connected).toEqual([APP_URL]);
    }
  });

  it("print what migrate's connection hears from the server, and no other script's", async () => {
    const hearing = (onnotice?: (message: string) => void) => {
      onnotice?.("app.catalog_entry: category cat_x left out");
      return fakeSql(() => [{ me: "postgres" }]);
    };
    const migrating = await run("migrate", [], { connect: hearing });
    expect(migrating.said).toContain("migrate: notice: app.catalog_entry: category cat_x left out");
    const seeding = await run("seed", [], { connect: hearing });
    expect(seeding.said.join("\n")).not.toContain("cat_x");
  });

  it("refuse a connection that isn't monbro_app's", async () => {
    const result = await run("migrate", [], { connect: () => fakeSql(() => [{ me: "postgres" }]) });
    expect(result.error?.message).toBe("migrate: the connection is not monbro_app's");
  });

  it("refuse dev-clock's --to before connecting", async () => {
    const result = await run("dev-clock", ["--to", "tomorrow"]);
    expect(result.error?.message).toMatch(/--to takes an instant with its offset/u);
    expect(result.connected).toHaveLength(0);
  });
});

describe("keys", () => {
  const key = (n: number) => fakeKey(n).toString("base64url");
  /** flyctl answering each app's `secrets list` with the names given, and anything else as `ok()`. */
  const holding =
    (api: readonly string[], studio: readonly string[]) =>
    (call: SpawnCall): ReturnType<typeof ok> => {
      if (call.args[1] !== "list") return ok();
      const names = call.args[3] === "monbro-api-dev" ? api : studio;
      return ok(JSON.stringify(names.map((name, i) => ({ name, digest: `d1g35t${String(i)}`, status: "Deployed" }))));
    };
  const lists = [
    ["secrets", "list", "-a", "monbro-api-dev", "--json"],
    ["secrets", "list", "-a", "monbro-studio-dev", "--json"],
  ];

  it("lists both apps' secrets first, then makes and stages every key each lacks, each with its own token, printing none", async () => {
    const result = await run("keys", [], { spawn: holding(["DATABASE_URL"], []) });
    expect(result.error).toBeUndefined();
    expect(result.calls.map((call) => call.args)).toEqual([
      ...lists,
      ["secrets", "import", "--stage", "-a", "monbro-api-dev"],
      ["secrets", "import", "--stage", "-a", "monbro-studio-dev"],
    ]);
    const [listApi, listStudio, api, studio] = result.calls;
    expect(listApi?.options.env?.["FLY_API_TOKEN"]).toBe("api-token-value");
    expect(listStudio?.options.env?.["FLY_API_TOKEN"]).toBe("studio-token-value");
    expect(api?.options.env?.["FLY_API_TOKEN"]).toBe("api-token-value");
    expect(api?.options.input).toBe(
      `PICKUP_KEY=${key(3)}\nSESSION_KEY=${key(1)}\nSIMULATED_PARTNER_KEY=${key(4)}\nTOTP_KEY=${key(2)}\n`,
    );
    expect(studio?.options.env?.["FLY_API_TOKEN"]).toBe("studio-token-value");
    expect(studio?.options.input).toBe(`MONBRO_STUDIO_COOKIE_KEY=${key(5)}\n`);
    expect(result.held).toEqual([key(1), key(2), key(3), key(4), key(5)]);
    expect(result.said).toEqual([
      "keys: staged PICKUP_KEY, SESSION_KEY, SIMULATED_PARTNER_KEY, TOTP_KEY on monbro-api-dev, for its next deploy",
      "keys: staged MONBRO_STUDIO_COOKIE_KEY on monbro-studio-dev, for its next deploy",
    ]);
    expectNoSecret(result, [key(1), key(2), key(3), key(4), key(5), "d1g35t"]);
  });

  it("keeps every key an app has, deployed or staged, and stages only the one it lacks: SIMULATED_PARTNER_KEY on dev today", async () => {
    const result = await run("keys", [], {
      spawn: holding(["DATABASE_URL", "SESSION_KEY", "TOTP_KEY", "PICKUP_KEY"], ["MONBRO_STUDIO_COOKIE_KEY"]),
    });
    expect(result.error).toBeUndefined();
    expect(result.calls.map((call) => call.args)).toEqual([
      ...lists,
      ["secrets", "import", "--stage", "-a", "monbro-api-dev"],
    ]);
    expect(result.calls[2]?.options.input).toBe(`SIMULATED_PARTNER_KEY=${key(1)}\n`);
    expect(result.held).toEqual([key(1)]);
    expect(result.said).toEqual([
      "keys: kept SESSION_KEY, TOTP_KEY, PICKUP_KEY on monbro-api-dev, as it has them",
      "keys: staged SIMULATED_PARTNER_KEY on monbro-api-dev, for its next deploy",
      "keys: kept MONBRO_STUDIO_COOKIE_KEY on monbro-studio-dev, as it has them",
      "keys: nothing to stage on monbro-studio-dev",
    ]);
    expectNoSecret(result, [key(1), "d1g35t"]);

    // Run again once it's staged: nothing is made, nothing staged, no one signed out.
    const again = await run("keys", [], {
      spawn: holding(
        ["DATABASE_URL", "SESSION_KEY", "TOTP_KEY", "PICKUP_KEY", "SIMULATED_PARTNER_KEY"],
        ["MONBRO_STUDIO_COOKIE_KEY"],
      ),
    });
    expect(again.error).toBeUndefined();
    expect(again.calls.map((call) => call.args)).toEqual(lists);
    expect(again.held).toEqual([]);
    expect(again.said).toEqual([
      "keys: kept SESSION_KEY, TOTP_KEY, PICKUP_KEY, SIMULATED_PARTNER_KEY on monbro-api-dev, as it has them",
      "keys: nothing to stage on monbro-api-dev",
      "keys: kept MONBRO_STUDIO_COOKIE_KEY on monbro-studio-dev, as it has them",
      "keys: nothing to stage on monbro-studio-dev",
    ]);
  });

  it("leaves what one app staged when the other's import fails, and a second run finishes the job without making it again", async () => {
    // Studio's import fails after the API's staged: the error names Studio; a run after it makes only Studio's key.
    const studioDown = await run("keys", [], {
      spawn: (call) =>
        call.args[1] === "import" && call.args[4] === "monbro-studio-dev"
          ? failed("Error: unauthorized")
          : holding(["DATABASE_URL"], [])(call),
    });
    expect(studioDown.error?.message).toBe(
      "flyctl couldn't stage MONBRO_STUDIO_COOKIE_KEY on monbro-studio-dev: exit code 1: Error: unauthorized",
    );
    expect(studioDown.calls.map((call) => call.args)).toEqual([
      ...lists,
      ["secrets", "import", "--stage", "-a", "monbro-api-dev"],
      ["secrets", "import", "--stage", "-a", "monbro-studio-dev"],
    ]);
    const after = await run("keys", [], {
      spawn: holding(["DATABASE_URL", "PICKUP_KEY", "SESSION_KEY", "SIMULATED_PARTNER_KEY", "TOTP_KEY"], []),
    });
    expect(after.error).toBeUndefined();
    expect(after.calls.map((call) => call.args)).toEqual([
      ...lists,
      ["secrets", "import", "--stage", "-a", "monbro-studio-dev"],
    ]);
    expect(after.calls[2]?.options.input).toBe(`MONBRO_STUDIO_COOKIE_KEY=${key(1)}\n`);
    // The API's import fails: Studio's is never tried.
    const apiDown = await run("keys", [], {
      spawn: (call) =>
        call.args[1] === "import" && call.args[4] === "monbro-api-dev"
          ? failed("Error: unauthorized")
          : holding(["DATABASE_URL"], [])(call),
    });
    expect(apiDown.error?.message).toBe(
      "flyctl couldn't stage PICKUP_KEY, SESSION_KEY, SIMULATED_PARTNER_KEY, TOTP_KEY on monbro-api-dev: exit code 1: Error: unauthorized",
    );
    expect(apiDown.calls.map((call) => call.args)).toEqual([
      ...lists,
      ["secrets", "import", "--stage", "-a", "monbro-api-dev"],
    ]);
    for (const result of [studioDown, after, apiDown]) {
      expectNoSecret(result, [key(1), key(2), key(3), key(4), key(5)]);
    }
  });

  it("stages nothing when a token is missing, a list fails or can't be read or isn't the API's, or a key isn't random", async () => {
    const missing = await run("keys", [], { env: { ...ENV, FLY_API_TOKEN_STUDIO: undefined } });
    expect(missing.error?.message).toBe("set FLY_API_TOKEN_STUDIO");
    expect(missing.calls).toHaveLength(0);
    // Studio's list fails after the API's answered: nothing made, nothing staged on either.
    const down = await run("keys", [], {
      spawn: (call) =>
        call.args[3] === "monbro-studio-dev" ? failed("Error: unauthorized") : holding(["DATABASE_URL"], [])(call),
    });
    expect(down.error?.message).toBe(
      "flyctl couldn't list monbro-studio-dev's secrets: exit code 1: Error: unauthorized",
    );
    expect(down.calls.map((call) => call.args)).toEqual(lists);
    expect(down.held).toEqual([]);
    for (const answer of ["not json", "null"]) {
      const odd = await run("keys", [], { spawn: () => ok(answer) });
      expect(odd.error?.message, answer).toBe("flyctl's list of monbro-api-dev's secrets isn't a list");
      expect(odd.calls, answer).toHaveLength(1);
    }
    // A list of the API's secrets without the DATABASE_URL bootstrap staged isn't the app's: no key replaced.
    for (const api of [[], ["SESSION_KEY", "TOTP_KEY"]]) {
      const stranger = await run("keys", [], { spawn: holding(api, []) });
      expect(stranger.error?.message).toBe(
        "keys: monbro-api-dev's list of secrets doesn't name DATABASE_URL, which bootstrap stages first, so it isn't trusted and nothing is staged",
      );
      expect(stranger.calls.map((call) => call.args)).toEqual(lists.slice(0, 1));
      expect(stranger.held).toEqual([]);
    }
    const zeros = await run("keys", [], {
      spawn: holding(["DATABASE_URL"], []),
      random: (bytes) => Buffer.alloc(bytes),
    });
    expect(zeros.error?.message).toBe("keys: the SESSION_KEY made isn't one the API would take, so nothing is staged");
    expect(zeros.calls.map((call) => call.args)).toEqual(lists);
    const counting = (bytes: number) => Buffer.from(Array.from({ length: bytes }, (_, i) => i));
    const same = await run("keys", [], { spawn: holding(["DATABASE_URL", "SESSION_KEY"], []), random: counting });
    expect(same.error?.message).toBe("keys: two keys came out the same, so nothing is staged");
    expect(same.calls.map((call) => call.args)).toEqual(lists);
    // Alike across the two apps alone: the API lacks only PICKUP_KEY, Studio its cookie key.
    const across = await run("keys", [], {
      spawn: holding(["DATABASE_URL", "SESSION_KEY", "TOTP_KEY"], []),
      random: counting,
    });
    expect(across.error?.message).toBe("keys: two keys came out the same, so nothing is staged");
    expect(across.calls.map((call) => call.args)).toEqual(lists);
  });
});

describe("test-codes", () => {
  it("checks the list as the API does and stages it on the API", async () => {
    const result = await run("test-codes", [], {
      env: { ...ENV, DEV_TEST_CODES: "+22670000001:123456, +22670000002:654321" },
    });
    expect(result.error).toBeUndefined();
    expect(result.calls[0]?.options.input).toBe("DEV_TEST_CODES=+22670000001:123456,+22670000002:654321\n");
    expect(result.said).toEqual([
      "test-codes: staged DEV_TEST_CODES (2 numbers) on monbro-api-dev, for its next deploy",
    ]);
    expectNoSecret(result);
  });

  it("refuses a malformed list by the pair's position, quoting nothing, and stages nothing", async () => {
    const result = await run("test-codes", [], {
      env: { ...ENV, DEV_TEST_CODES: "+22670000001:123456,+33612345678:654321" },
    });
    expect(result.error?.message).toBe(
      "test-codes: auth: DEV_TEST_CODES's pair 2 isn't +226 and 8 digits, a colon and 6 digits",
    );
    expect(result.calls).toHaveLength(0);
  });
});

describe("ai-eval", () => {
  it("refuses a run without a folder for its report, or an id that isn't a run's, before it connects", async () => {
    for (const [args, message] of [
      [[], "ai-eval: --out takes the folder the report goes in"],
      [["--out", ""], "ai-eval: --out takes the folder the report goes in"],
      [["--out", "ai", "--run", "'; DROP"], "ai-eval: --run takes a run's id, aev_…"],
    ] as const) {
      const result = await run("ai-eval", [...args]);
      expect(result.error?.message).toBe(message);
      expect(result.connected).toEqual([]);
    }
  });
});

describe("ai-keys", () => {
  const SEARCH = `https://api.cloudflare.com/client/v4/accounts/${ENV.CLOUDFLARE_ACCOUNT_ID}/ai/models/search?per_page=1`;
  const BOTH = [ENV.CLOUDFLARE_ACCOUNT_ID, ENV.CLOUDFLARE_AI_TOKEN];
  const cloudflare = (status: number, json: unknown) => recordingFetch(() => ({ status, json }));

  it("lists a model with the keys, then stages both on the API for its next deploy, printing neither", async () => {
    const asked = cloudflare(200, { success: true, result: [{ name: "@cf/a/model" }] });
    const result = await run("ai-keys", [], { fetch: asked.fetch });
    expect(result.error).toBeUndefined();
    expect(result.held).toEqual(BOTH);
    expect(asked.calls).toHaveLength(1);
    expect(asked.calls[0]).toMatchObject({
      method: "GET",
      url: SEARCH,
      headers: { authorization: `Bearer ${ENV.CLOUDFLARE_AI_TOKEN}` },
      redirect: "error",
    });
    expect(result.calls).toHaveLength(1);
    expect(result.calls[0]?.args).toEqual(["secrets", "import", "--stage", "-a", "monbro-api-dev"]);
    expect(result.calls[0]?.options.input).toBe(
      `CLOUDFLARE_ACCOUNT_ID=${ENV.CLOUDFLARE_ACCOUNT_ID}\nCLOUDFLARE_AI_TOKEN=${ENV.CLOUDFLARE_AI_TOKEN}\n`,
    );
    expect(result.said).toEqual([
      "ai-keys: Workers AI takes them; staged CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN on monbro-api-dev, for its next deploy",
    ]);
    expectNoSecret(result, BOTH);
  });

  it("stages nothing when Cloudflare refuses them, fails or doesn't answer, quoting nothing it said", async () => {
    const said = { success: false, errors: [{ code: 10000, message: `no ${ENV.CLOUDFLARE_AI_TOKEN}` }] };
    for (const [asked, message] of [
      [cloudflare(401, said), /refused the account id and the token together \(status 401\)/u],
      [cloudflare(200, said), /\(status 200\)/u],
      [cloudflare(502, undefined), /\(status 502\)/u],
      [recordingFetch(() => undefined), /^ai-keys: Cloudflare didn't answer; nothing was staged$/u],
    ] as const) {
      const result = await run("ai-keys", [], { fetch: asked.fetch });
      expect(result.error?.message).toMatch(message);
      expect(result.calls).toHaveLength(0);
      expectNoSecret(result, BOTH);
    }
  });

  it("refuses a value of another shape before asking anyone, the global key among them", async () => {
    for (const [name, value] of [
      ["CLOUDFLARE_ACCOUNT_ID", "0123456789ABCDEF0123456789ABCDEF"],
      ["CLOUDFLARE_ACCOUNT_ID", "monbro"],
      ["CLOUDFLARE_AI_TOKEN", `cfk_${"MadeUpToken".repeat(4)}`],
      ["CLOUDFLARE_AI_TOKEN", "0123456789abcdef".repeat(3).slice(0, 40)],
      ["CLOUDFLARE_AI_TOKEN", "Z".repeat(37)],
      ["CLOUDFLARE_AI_TOKEN", `Bearer ${"a".repeat(40)}`],
    ] as const) {
      const asked = cloudflare(200, { success: true });
      const result = await run("ai-keys", [], { env: { ...ENV, [name]: value }, fetch: asked.fetch });
      expect(result.error?.message, value).toMatch(new RegExp(`^${name} isn't a Cloudflare `, "u"));
      expect(result.error?.message).not.toContain(value);
      expect([asked.calls, result.calls]).toEqual([[], []]);
    }
    const missing = await run("ai-keys", [], { env: { ...ENV, CLOUDFLARE_AI_TOKEN: undefined } });
    expect(missing.error?.message).toBe("set CLOUDFLARE_AI_TOKEN");
    const old = cloudflare(200, { success: true });
    const before2026 = { ...ENV, CLOUDFLARE_AI_TOKEN: "Ab-_".repeat(10) };
    expect((await run("ai-keys", [], { env: before2026, fetch: old.fetch })).error).toBeUndefined();
  });
});

describe("storage", () => {
  const BASE = `https://${REF}.supabase.co/storage/v1`;
  /** A Storage with no bucket, which keeps what it is told to make. */
  function emptyStorage(refuseList?: number) {
    const buckets: object[] = [];
    return recordingFetch((call) => {
      if (call.method === "GET" && call.url === `${BASE}/bucket`)
        return refuseList === undefined ? { status: 200, json: buckets } : { status: refuseList, json: {} };
      if (call.method === "POST" && call.url === `${BASE}/bucket`) {
        const body = JSON.parse(call.body ?? "{}") as Record<string, unknown>;
        buckets.push({ ...body, owner: "" });
        return { status: 200, json: { name: body["id"] } };
      }
      return { status: 404, json: {} };
    });
  }

  it("makes the buckets, then stages the key on the API for its next deploy, printing no key", async () => {
    const supabase = emptyStorage();
    const result = await run("storage", [], { fetch: supabase.fetch });
    expect(result.error).toBeUndefined();
    expect(result.held).toEqual([ENV.SUPABASE_SECRET_KEY]);
    expect(supabase.calls.map((call) => call.method)).toEqual(["GET", "POST", "POST", "GET"]);
    expect(result.calls).toHaveLength(1);
    expect(result.calls[0]?.args).toEqual(["secrets", "import", "--stage", "-a", "monbro-api-dev"]);
    expect(result.calls[0]?.options.input).toBe(`SUPABASE_SECRET_KEY=${ENV.SUPABASE_SECRET_KEY}\n`);
    expect(result.calls[0]?.options.env?.["FLY_API_TOKEN"]).toBe(ENV.FLY_API_TOKEN_API);
    expect(result.said).toEqual([
      "storage: made monbro-private (private, at most 10000000 bytes, image/jpeg, image/png, image/webp, application/pdf, audio/mp4)",
      "storage: made monbro-public (public, at most 2000000 bytes, image/jpeg)",
      "storage: staged SUPABASE_SECRET_KEY on monbro-api-dev, for its next deploy (ops deploy --app api, or the next deploy-dev)",
    ]);
    expectNoSecret(result, [ENV.SUPABASE_SECRET_KEY]);
  });

  it("stages nothing when Storage refuses the key", async () => {
    const result = await run("storage", [], { fetch: emptyStorage(401).fetch });
    expect(result.error?.message).toMatch(/HTTP 401 to the secret key's list of buckets, so nothing was made/u);
    expect(result.calls).toHaveLength(0);
    expectNoSecret(result, [ENV.SUPABASE_SECRET_KEY]);
  });

  it("touches nothing until every variable it needs is there and the key is a secret key", async () => {
    for (const [env, message] of [
      [{ ...ENV, SUPABASE_SECRET_KEY: undefined }, "set SUPABASE_SECRET_KEY"],
      [{ ...ENV, FLY_API_TOKEN_API: "" }, "set FLY_API_TOKEN_API"],
      [{ ...ENV, SUPABASE_PROJECT_REF: undefined }, "set SUPABASE_PROJECT_REF"],
      [
        { ...ENV, SUPABASE_SECRET_KEY: ENV.SUPABASE_PUBLISHABLE_KEY },
        "SUPABASE_SECRET_KEY isn't a Supabase secret key",
      ],
    ] as const) {
      const supabase = emptyStorage();
      const result = await run("storage", [], { env, fetch: supabase.fetch });
      expect(result.error?.message, message).toContain(message);
      expect(supabase.calls).toHaveLength(0);
      expect(result.calls).toHaveLength(0);
      expectNoSecret(result, [ENV.SUPABASE_SECRET_KEY, ENV.SUPABASE_PUBLISHABLE_KEY]);
    }
    const extra = await run("storage", ["--app", "api"], { fetch: emptyStorage().fetch });
    expect(extra.error?.message).toMatch(/^storage: /u);
  });
});

describe("staff", () => {
  it("takes the number from DEV_TEST_CODES by its position", () => {
    expect(nthTestNumber({ env: ENV }, "1")).toBe("+22670000001");
    expect(nthTestNumber({ env: ENV }, "2")).toBe("+22670000002");
    expect(() => nthTestNumber({ env: ENV }, "3")).toThrow(/^staff: DEV_TEST_CODES lists 2 numbers, not 3$/u);
    for (const bad of ["0", "-1", "+22670000001", "1.5", "", "1000"]) {
      expect(() => nthTestNumber({ env: ENV }, bad), bad).toThrow(/--number takes the position/u);
    }
  });

  it("refuses a command, a number or a role it can't run before connecting", async () => {
    for (const [args, message] of [
      [["--command", "delete", "--number", "1"], /--command takes grant, revoke, reset-second-factor, unlock/u],
      [["--command", "grant"], /--number takes the position/u],
      [["--command", "grant", "--number", "+22670000001", "--role", "admin"], /--number takes the position/u],
      [["--command", "grant", "--number", "9", "--role", "admin"], /lists 2 numbers, not 9/u],
    ] as const) {
      const result = await run("staff", args);
      expect(result.error?.message, args.join(" ")).toMatch(message);
      expect(result.connected).toHaveLength(0);
      expectNoSecret(result);
    }
  });

  it("refuses on a database without the dev clock, as the API would", async () => {
    const result = await run("staff", ["--command", "grant", "--number", "1", "--role", "admin"], {
      connect: () =>
        fakeSql((query) =>
          query.includes("current_user")
            ? [{ me: "monbro_app" }]
            : query.includes("dev_clock")
              ? [{ present: false }]
              : [],
        ),
    });
    expect(result.error?.message).toMatch(/^time: dev's clock reads app\.dev_clock/u);
  });
});

describe("money", () => {
  it("refuses an act, a detail or an option it doesn't know before connecting, and never says what was typed", async () => {
    const typed = "+22670000001";
    for (const [args, message] of [
      [["--play", `give; to=${typed}`], /^money: /u],
      [["--play", `pay; order=ord_01J8Z3K4M5N6P7Q8R9S0T1V2W3; outcome=confirm; phone=${typed}`], /^money: /u],
      [["--play", `show | ${typed}`], /^money: act 2 isn't one of /u],
      [["--amount", typed], /^money: /u],
      [["--play", "show", typed.slice(4)], /^money: an argument has no option before it$/u],
    ] as const) {
      const result = await run("money", args);
      expect(result.error?.message, args.join(" ")).toMatch(message);
      expect(result.error?.message, args.join(" ")).not.toContain(typed.slice(4));
      expect(result.connected, args.join(" ")).toHaveLength(0);
      expectNoSecret(result);
    }
  });

  it("refuses on a database without the dev clock: there's no made-up money elsewhere (T44)", async () => {
    const result = await run("money", [], {
      connect: () =>
        fakeSql((query) =>
          query.includes("current_user")
            ? [{ me: "monbro_app" }]
            : query.includes("dev_clock")
              ? [{ present: false }]
              : [],
        ),
    });
    expect(result.error?.message).toMatch(/^time: dev's clock reads app\.dev_clock/u);
  });
});

describe("supabase-probe", () => {
  it("needs its four Supabase variables, the secret key a secret key, before it asks anything", async () => {
    for (const [env, message] of [
      [{ ...ENV, SUPABASE_PUBLISHABLE_KEY: undefined }, "set SUPABASE_PUBLISHABLE_KEY"],
      [{ ...ENV, SUPABASE_SECRET_KEY: undefined }, "set SUPABASE_SECRET_KEY"],
      [
        { ...ENV, SUPABASE_SECRET_KEY: "eyJhbGciOiJIUzI1NiJ9.legacy.service-role" },
        "SUPABASE_SECRET_KEY isn't a Supabase secret key (sb_secret_…): ADR-038 asks for one, not the legacy service_role key or the publishable key",
      ],
    ] as const) {
      const fetching = recordingFetch(() => ({ status: 200 }));
      const result = await run("supabase-probe", [], { env, fetch: fetching.fetch });
      expect(result.error?.message).toBe(message);
      expect(fetching.calls).toHaveLength(0);
      expect(result.connected).toHaveLength(0);
    }
  });
});

describe("deploy", () => {
  it("deploys only one of dev's three apps, named by --app, and touches nothing before it knows which", async () => {
    for (const args of [
      [],
      ["--app", "prod"],
      ["--app", "monbro-api-dev"],
      ["--app", "api", "--app", "site"],
      ["api"],
    ]) {
      const result = await run("deploy", args, { env: { ...ENV, GITHUB_SHA: "0".repeat(40) } });
      expect(result.error?.message, args.join(" ")).toMatch(/^deploy: /u);
      expect(result.calls, args.join(" ")).toHaveLength(0);
    }
  });

  it("passes the app to deploy, which checks the checkout first", async () => {
    const result = await run("deploy", ["--app", "studio"], {
      env: { ...ENV, GITHUB_SHA: "0".repeat(40), GITHUB_RUN_ID: "1", GITHUB_RUN_ATTEMPT: "1" },
      spawn: (call) => ok(call.args.includes("status") ? "M x\n" : ""),
    });
    expect(result.error?.message).toBe("deploy: refused: the checkout has changes or untracked files");
    expect(result.calls.map((call) => [call.command, ...call.args])).toEqual([
      ["git", "-C", REPO, "status", "--porcelain", "--untracked-files=all"],
    ]);
  });
});
