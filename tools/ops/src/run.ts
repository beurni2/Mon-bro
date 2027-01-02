// The one entry for every `ops` script (docs/plans/stage-0-ops.md section 2):
// `node tools/ops/src/main.ts <script> [--option value …]`. Each script reads its variables from the
// environment, takes its options from the arguments, and prints lines through `say`, which main.ts
// runs through the redactor (output.ts). Every effect on the world comes through the context's
// `connect`, `spawn` and `fetch`, so a test gives each a fake. A script acts on `dev` and nothing
// else (environment.ts). Adapted from Tadayo's tools/ops/src/run.ts (beurni2/tadayo at 9e4fda0,
// ADR-018).

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  actsOf,
  closedProblems,
  describeDatabaseError,
  errorKind,
  migrate,
  MONEY_ACTS,
  MoneyScriptError,
  playMoney,
  prepareClock,
  readKey,
  readTestCodes,
  runStaffCommand,
  simulatedPagesPresent,
  simulatedPartnerPresent,
  simulatedPlays,
  STAFF_COMMANDS,
  StaffCommandError,
  type StaffCommand,
} from "@monbro/api";
import type postgres from "postgres";
import { aiEval } from "./ai-eval.ts";
import { checkCloudflareKeys, cloudflareKeys } from "./ai-keys.ts";
import { runBootstrap } from "./bootstrap.ts";
import { devClock, instantMicroseconds, instantText } from "./dev-clock.ts";
import {
  adminDatabase,
  appDatabaseUrl,
  DEV_APP_NAMES,
  DEV_APPS,
  pgEnv,
  projectRef,
  readVariables,
  type DatabaseParts,
  type DevApp,
} from "./environment.ts";
import { createApp, existingApps, flyFor, organizations, secretNames, SLUG, stageSecrets, type Fly } from "./fly.ts";
import { deploy } from "./deploy.ts";
import { OpsError } from "./ops-error.ts";
import { seed } from "./seed.ts";
import { putBuckets, secretKey } from "./storage.ts";
import type { Spawn } from "./spawn.ts";
import { databaseChecks, probeChecks, probeOutcome, reportLine } from "./supabase-probe.ts";

export interface OpsContext {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly args: readonly string[];
  /** The repository's root: where `db/` is. */
  readonly repo: string;
  readonly spawn: Spawn;
  readonly fetch: typeof fetch;
  /**
   * Opens a connection as `monbro_app` (main.ts gives the API's own, services/api/src/db/connection.ts);
   * the server's notices go to `onnotice`, when given, and nowhere otherwise.
   */
  readonly connect: (url: string, onnotice?: (message: string) => void) => postgres.Sql;
  /** `bytes` random bytes: the keys' source. */
  readonly random: (bytes: number) => Buffer;
  readonly say: (line: string) => void;
  /** Tells the redactor of a secret the script made, so no line can print it. */
  readonly hold: (value: string) => void;
  /** Waits `ms` milliseconds (the probe, past a signed URL's expiry); real time unless a test passes one. */
  readonly sleep?: (ms: number) => Promise<void>;
}

interface Script {
  readonly about: string;
  readonly run: (ctx: OpsContext) => Promise<void>;
}

/** The arguments as options, or an OpsError that names what's wrong; no positional argument is taken. */
function optionsOf<Spec extends Record<string, { type: "string" }>>(
  args: readonly string[],
  spec: Spec,
  script: string,
) {
  let parsed;
  try {
    parsed = parseArgs({ args: [...args], options: spec, strict: true, allowPositionals: false, tokens: true });
  } catch (error) {
    // Its words quote an argument without its option, which could be a number typed by mistake (T13).
    const stray = (error as { code?: unknown }).code === "ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL";
    const why = error instanceof Error && !stray ? error.message : "an argument has no option before it";
    throw new OpsError(`${script}: ${why}`);
  }
  // parseArgs keeps the last of an option given twice; which one was meant isn't ours to guess.
  const seen = new Set<string>();
  for (const token of parsed.tokens) {
    if (token.kind !== "option") continue;
    if (seen.has(token.name)) throw new OpsError(`${script}: --${token.name} is given more than once`);
    seen.add(token.name);
  }
  return parsed.values;
}

// ---- The database.

interface DevDatabase {
  readonly admin: DatabaseParts;
  /** `monbro_app`'s URL, built (environment.ts, `appDatabaseUrl`) and held back from every line. */
  readonly appUrl: string;
  readonly password: string;
}

/**
 * `dev`'s database from DATABASE_ADMIN_URL, DATABASE_APP_PASSWORD and SUPABASE_PROJECT_REF. Only
 * `bootstrap` connects with the admin URL; the other scripts read it for the pooler's host.
 */
function devDatabase(ctx: OpsContext): DevDatabase {
  const variables = readVariables(ctx.env, ["DATABASE_ADMIN_URL", "DATABASE_APP_PASSWORD", "SUPABASE_PROJECT_REF"]);
  const ref = projectRef(variables.SUPABASE_PROJECT_REF);
  const admin = adminDatabase(variables.DATABASE_ADMIN_URL, ref);
  const appUrl = appDatabaseUrl(admin, ref, variables.DATABASE_APP_PASSWORD);
  ctx.hold(appUrl);
  return { admin, appUrl, password: variables.DATABASE_APP_PASSWORD };
}

/** Node's codes for a server certificate the pin refused, and its name check's. */
const CERTIFICATE = /CERT|SELF_SIGNED|ISSUER|HOSTNAME|ALTNAME|UNABLE_TO_VERIFY|INVALID_CA|UNSPECIFIED/u;

/** Why a connection failed, without the driver's words, which can quote what was sent. */
function connectionFailure(error: unknown): string {
  const kind = errorKind(error);
  if (CERTIFICATE.test(kind)) {
    return `the pooler's certificate didn't check out against Supabase's root (${kind}), so no password was sent`;
  }
  const code = (error as { code?: unknown } | null)?.code;
  const named = typeof code === "string" && /^[0-9A-Z]{5}$/u.test(code) ? describeDatabaseError(error) : kind;
  return `${named}. Has ops bootstrap run, and does DATABASE_APP_PASSWORD hold the password it set?`;
}

/** Real time's wait, unless a test passes its own. */
const sleepOf = (ctx: OpsContext) =>
  ctx.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

/**
 * Bootstrap's waits before it asks again when the pooler refuses `monbro_app`'s password (SQLSTATE 28P01).
 * Supavisor, Supabase's pooler, keeps a role's SCRAM verifier for a while, and bootstrap sets the password
 * again with a new salt even when it's the same password, so the first sign-ins after it can be refused
 * (docs/LIMITATIONS.md). A few spaced tries, never a burst: the pooler's circuit breaker counts failures.
 */
export const SIGN_IN_WAITS_MS: readonly number[] = [20_000, 40_000, 80_000];

const refusedPassword = (error: unknown) => (error as { code?: unknown } | null)?.code === "28P01";

/**
 * Runs `body` on a connection as `monbro_app`, after one query that shows the connection itself works. A
 * refused password, and that alone, is asked again after each of `waits`, on a new connection each time.
 */
async function asApp<T>(
  ctx: OpsContext,
  script: string,
  url: string,
  body: (sql: postgres.Sql) => Promise<T>,
  onnotice?: (message: string) => void,
  waits: readonly number[] = [],
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    const sql = ctx.connect(url, onnotice);
    let wait: number | undefined;
    try {
      let me: string | undefined;
      try {
        me = (await sql<{ me: string }[]>`SELECT current_user AS me`)[0]?.me;
      } catch (error) {
        wait = refusedPassword(error) ? waits[attempt] : undefined;
        if (wait === undefined) {
          throw new OpsError(`${script}: couldn't connect as monbro_app: ${connectionFailure(error)}`);
        }
      }
      if (wait === undefined) {
        if (me !== "monbro_app") throw new OpsError(`${script}: the connection is not monbro_app's`);
        return await body(sql);
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
    ctx.say(
      `${script}: the pooler refused monbro_app's password (SQLSTATE 28P01), as it can until it drops the one it kept; asking again in ${String(wait / 1000)} s`,
    );
    await sleepOf(ctx)(wait);
  }
}

// ---- The scripts.

const flyAppsScript: Script = {
  about:
    "make each of monbro-api-dev, monbro-site-dev and monbro-studio-dev that's missing, with no Machine (--org <slug> when the token sees several organizations)",
  async run(ctx) {
    const { org } = optionsOf(ctx.args, { org: { type: "string" } }, "fly-apps");
    if (org !== undefined && !SLUG.test(org)) {
      throw new OpsError("fly-apps: --org takes an organization's slug: lowercase letters, digits and hyphens");
    }
    const fly = flyFor(ctx.spawn, ctx.env, "org");
    const there = await existingApps(fly);
    const missing = DEV_APP_NAMES.filter((app) => !there.has(app));
    for (const app of DEV_APP_NAMES) if (there.has(app)) ctx.say(`fly-apps: ${app} is there`);
    if (missing.length === 0) return;
    let slug = org;
    if (slug === undefined) {
      const slugs = await organizations(fly);
      if (slugs.length !== 1) {
        throw new OpsError(
          `fly-apps: the token sees ${String(slugs.length)} organizations; say which with --org <slug>`,
        );
      }
      slug = slugs[0] ?? "";
    }
    for (const app of missing) {
      await createApp(fly, app, slug);
      ctx.say(`fly-apps: made ${app} in ${slug}, with no Machine`);
    }
  },
};

const bootstrapScript: Script = {
  about:
    "give monbro_app its password and make the schema app (db/bootstrap.sql), check monbro_app logs in, and stage DATABASE_URL on monbro-api-dev",
  async run(ctx) {
    optionsOf(ctx.args, {}, "bootstrap");
    const db = devDatabase(ctx);
    // Read before anything changes, so a missing token fails the run before the database is touched.
    const fly = flyFor(ctx.spawn, ctx.env, "api");
    await runBootstrap({
      pgEnv: pgEnv(db.admin),
      password: db.password,
      file: join(ctx.repo, "db", "bootstrap.sql"),
      spawn: ctx.spawn,
    });
    ctx.say("bootstrap: db/bootstrap.sql ran: monbro_app has the password, and owns the schema app");
    await asApp(ctx, "bootstrap", db.appUrl, () => Promise.resolve(), undefined, SIGN_IN_WAITS_MS);
    ctx.say("bootstrap: monbro_app logs in through the session pooler, under the pinned root");
    const staged = await stageSecrets(fly, { DATABASE_URL: db.appUrl });
    ctx.say(`bootstrap: staged ${staged.join(", ")} on ${DEV_APPS.api.name}, for its next deploy`);
  },
};

const migrateScript: Script = {
  about: "apply db/migrations to dev as monbro_app",
  async run(ctx) {
    optionsOf(ctx.args, {}, "migrate");
    const db = devDatabase(ctx);
    // A migration's notices are printed (0015 names a category it leaves out of the catalog).
    const applied = await asApp(
      ctx,
      "migrate",
      db.appUrl,
      (sql) => migrate(sql, join(ctx.repo, "db", "migrations"), ctx.say),
      (message) => {
        ctx.say(`migrate: notice: ${message}`);
      },
    );
    ctx.say(applied.length === 0 ? "migrate: nothing to apply" : `migrate: ${String(applied.length)} applied`);
  },
};

const seedScript: Script = {
  about: "apply the files in db/seed, each in its own transaction, as monbro_app",
  async run(ctx) {
    optionsOf(ctx.args, {}, "seed");
    const db = devDatabase(ctx);
    await asApp(ctx, "seed", db.appUrl, (sql) => seed(sql, join(ctx.repo, "db", "seed"), ctx.say));
  },
};

const devClockScript: Script = {
  about: "make app.dev_clock if it's missing, and with --to <instant> move it forward to then",
  async run(ctx) {
    const { to } = optionsOf(ctx.args, { to: { type: "string" } }, "dev-clock");
    const target = to === undefined ? undefined : instantMicroseconds(to);
    const db = devDatabase(ctx);
    const makeSql = await readFile(join(ctx.repo, "db", "dev", "dev_clock.sql"), "utf8");
    const report = await asApp(ctx, "dev-clock", db.appUrl, (sql) =>
      sql.begin((tx) => devClock(tx, target === undefined ? { makeSql } : { makeSql, to: target })),
    );
    ctx.say(`dev-clock: ${report.made ? "made app.dev_clock" : "app.dev_clock was there"}`);
    ctx.say(
      `dev-clock: Postgres reads ${instantText(report.postgresNow)}, and dev's clock ` +
        `${instantText(report.postgresNow + report.offset)}, ${String(report.offset / 1_000_000n)} seconds ahead`,
    );
  },
};

/** A 32-byte key in base64url, as the API (`readKey`) and Studio read theirs. */
function newKey(ctx: OpsContext, name: string): string {
  const key = ctx.random(32).toString("base64url");
  ctx.hold(key);
  try {
    readKey(name, key);
  } catch {
    throw new OpsError(`keys: the ${name} made isn't one the API would take, so nothing is staged`);
  }
  return key;
}

/**
 * The server keys each app reads, each a 32-byte key made here. `PICKUP_KEY` (slice 5k) is the pickup
 * code's own, apart from the sign-in's, so that a new SESSION_KEY or TOTP_KEY never voids a code.
 * `SIMULATED_PARTNER_KEY` (Stage 4) signs the simulated payment partner's messages, on `dev` alone (T44).
 */
const KEYS = {
  api: ["SESSION_KEY", "TOTP_KEY", "PICKUP_KEY", "SIMULATED_PARTNER_KEY"],
  studio: ["MONBRO_STUDIO_COOKIE_KEY"],
} as const satisfies Partial<Record<DevApp, readonly string[]>>;
/**
 * The secret `bootstrap` stages on the API before any key: a list of the API's secrets without it isn't
 * the app's, and would have `keys` replace every key (everyone signed out, Studio's second factors
 * unreadable, every pickup code void), so nothing is staged.
 */
const API_ANCHOR = "DATABASE_URL";

const keysScript: Script = {
  about:
    "after bootstrap, make each of SESSION_KEY, TOTP_KEY, PICKUP_KEY and SIMULATED_PARTNER_KEY that monbro-api-dev lacks, and MONBRO_STUDIO_COOKIE_KEY if monbro-studio-dev lacks it, and stage them, printing none; a key an app has, deployed or staged, is kept, so running it again signs no one out and voids no pickup code",
  async run(ctx) {
    optionsOf(ctx.args, {}, "keys");
    // Each token named as it is read (tools/ci/ops_steps_test.py reads the variables a script's flyFor calls name).
    const apps = [
      { app: "api", fly: flyFor(ctx.spawn, ctx.env, "api") },
      { app: "studio", fly: flyFor(ctx.spawn, ctx.env, "studio") },
    ] as const;
    // Every list first: nothing is made or staged unless both apps answered.
    const lacking: { app: "api" | "studio"; fly: Fly; kept: string[]; missing: string[] }[] = [];
    for (const { app, fly } of apps) {
      const held = await secretNames(fly);
      if (app === "api" && !held.has(API_ANCHOR)) {
        throw new OpsError(
          `keys: ${DEV_APPS.api.name}'s list of secrets doesn't name ${API_ANCHOR}, which bootstrap stages first, so it isn't trusted and nothing is staged`,
        );
      }
      const names: readonly string[] = KEYS[app];
      lacking.push({
        app,
        fly,
        kept: names.filter((name) => held.has(name)),
        missing: names.filter((name) => !held.has(name)),
      });
    }
    const made = lacking.map(({ missing }) =>
      Object.fromEntries(missing.map((name) => [name, newKey(ctx, name)] as const)),
    );
    const values = made.flatMap((keys) => Object.values(keys));
    if (new Set(values).size !== values.length)
      throw new OpsError("keys: two keys came out the same, so nothing is staged");
    for (const [index, { app, fly, kept }] of lacking.entries()) {
      const name = DEV_APPS[app].name;
      const keys = made[index] ?? {};
      if (kept.length > 0) ctx.say(`keys: kept ${kept.join(", ")} on ${name}, as it has them`);
      if (Object.keys(keys).length === 0) {
        ctx.say(`keys: nothing to stage on ${name}`);
        continue;
      }
      const staged = await stageSecrets(fly, keys);
      ctx.say(`keys: staged ${staged.join(", ")} on ${name}, for its next deploy`);
    }
  },
};

/** DEV_TEST_CODES, checked as the API checks it at start (services/api/src/auth/config.ts). */
function testCodes(ctx: Pick<OpsContext, "env">, script: string): Map<string, string> {
  const { DEV_TEST_CODES: listed } = readVariables(ctx.env, ["DEV_TEST_CODES"]);
  try {
    return readTestCodes(listed);
  } catch (error) {
    // readTestCodes names the pair by its position, never its value.
    throw new OpsError(`${script}: ${error instanceof Error ? error.message : "DEV_TEST_CODES isn't a list of pairs"}`);
  }
}

const testCodesScript: Script = {
  about: "check DEV_TEST_CODES as the API does, and stage it on monbro-api-dev",
  async run(ctx) {
    optionsOf(ctx.args, {}, "test-codes");
    const codes = testCodes(ctx, "test-codes");
    const fly = flyFor(ctx.spawn, ctx.env, "api");
    const listed = [...codes].map(([phone, code]) => `${phone}:${code}`).join(",");
    ctx.hold(listed);
    await stageSecrets(fly, { DEV_TEST_CODES: listed });
    ctx.say(
      `test-codes: staged DEV_TEST_CODES (${String(codes.size)} ${codes.size === 1 ? "number" : "numbers"}) on ${DEV_APPS.api.name}, for its next deploy`,
    );
  },
};

const aiKeysScript: Script = {
  about:
    "check CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN against Workers AI, listing a model, and stage them on monbro-api-dev (FQ59)",
  async run(ctx) {
    optionsOf(ctx.args, {}, "ai-keys");
    const read = readVariables(ctx.env, ["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_AI_TOKEN"]);
    const keys = cloudflareKeys(read.CLOUDFLARE_ACCOUNT_ID, read.CLOUDFLARE_AI_TOKEN);
    ctx.hold(keys.accountId);
    ctx.hold(keys.token);
    const fly = flyFor(ctx.spawn, ctx.env, "api");
    await checkCloudflareKeys(ctx.fetch, keys);
    await stageSecrets(fly, { CLOUDFLARE_ACCOUNT_ID: keys.accountId, CLOUDFLARE_AI_TOKEN: keys.token });
    ctx.say(
      `ai-keys: Workers AI takes them; staged CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_AI_TOKEN on ${DEV_APPS.api.name}, for its next deploy`,
    );
  },
};

const aiEvalScript: Script = {
  about:
    "ask dev's worker for a run of the AI evaluation's synthetic cases, wait for it, and write its report (--out <folder>; --run <id> takes up one asked before; ai §18.1, FQ93)",
  async run(ctx) {
    const { out, run } = optionsOf(ctx.args, { out: { type: "string" }, run: { type: "string" } }, "ai-eval");
    if (out === undefined || out === "") throw new OpsError("ai-eval: --out takes the folder the report goes in");
    if (run !== undefined && !/^aev_[A-Za-z0-9_-]{1,60}$/u.test(run)) {
      throw new OpsError("ai-eval: --run takes a run's id, aev_…");
    }
    const db = devDatabase(ctx);
    await asApp(ctx, "ai-eval", db.appUrl, (sql) =>
      aiEval({
        sql,
        out,
        run,
        sleep: sleepOf(ctx),
        say: (line) => {
          ctx.say(`ai-eval: ${line}`);
        },
      }),
    );
  },
};

/**
 * The `position`-th number of DEV_TEST_CODES, from 1. The staff number comes from the secret, by its
 * position, never from an input: a workflow's inputs are public in a public repository (T13).
 */
export function nthTestNumber(
  ctx: Pick<OpsContext, "env">,
  position: string,
  script = "staff",
  option = "--number",
): string {
  if (!/^[1-9][0-9]{0,2}$/u.test(position)) {
    throw new OpsError(`${script}: ${option} takes the position of a number in DEV_TEST_CODES, from 1`);
  }
  const phones = [...testCodes(ctx, script).keys()];
  const phone = phones[Number(position) - 1];
  if (phone === undefined)
    throw new OpsError(`${script}: DEV_TEST_CODES lists ${String(phones.length)} numbers, not ${position}`);
  return phone;
}

const isCommand = (value: string | undefined): value is StaffCommand =>
  value !== undefined && (STAFF_COMMANDS as readonly string[]).includes(value);

const staffScript: Script = {
  about: `run the staff-grant script as monbro_app: --command ${STAFF_COMMANDS.join("|")} --number <n> (the n-th number of DEV_TEST_CODES) [--role admin|support|finance]`,
  async run(ctx) {
    const options = optionsOf(
      ctx.args,
      { command: { type: "string" }, number: { type: "string" }, role: { type: "string" } },
      "staff",
    );
    if (!isCommand(options.command)) throw new OpsError(`staff: --command takes ${STAFF_COMMANDS.join(", ")}`);
    const position = options.number;
    if (position === undefined)
      throw new OpsError("staff: --number takes the position of a number in DEV_TEST_CODES, from 1");
    const phone = nthTestNumber(ctx, position);
    const db = devDatabase(ctx);
    const command = options.command;
    const lines = await asApp(ctx, "staff", db.appUrl, async (sql) => {
      const clock = await prepareClock("dev", sql);
      try {
        return await runStaffCommand({ sql, clock }, command, phone, options.role);
      } catch (error) {
        if (error instanceof StaffCommandError) throw new OpsError(`staff: ${error.message}`);
        throw new OpsError(
          `staff: failed (${describeDatabaseError(error)}); its one transaction was most likely rolled back, so check before running it again`,
        );
      }
    });
    for (const line of lines) ctx.say(`staff: ${line}`);
  },
};

const moneyScript: Script = {
  about: `make the simulated payment partner's books on dev if they're missing, then play --play "<act>; key=value; … | <act> …" on made-up money: ${MONEY_ACTS.join(", ")} (docs/plans/stage-4-money-script.md)`,
  async run(ctx) {
    const { play = "" } = optionsOf(ctx.args, { play: { type: "string" } }, "money");
    const say = (line: string) => {
      ctx.say(`money: ${line}`);
    };
    const refused = (error: unknown) =>
      error instanceof MoneyScriptError ? new OpsError(`money: ${error.message}`) : error;
    let acts: ReturnType<typeof actsOf>;
    try {
      acts = play.trim() === "" ? [] : actsOf(play);
    } catch (error) {
      throw refused(error);
    }
    const db = devDatabase(ctx);
    const books = (file: string) => readFile(join(ctx.repo, "db", "dev", file), "utf8");
    const [makeSql, pagesSql] = [await books("simulated_partner.sql"), await books("simulated_pages.sql")];
    await asApp(ctx, "money", db.appUrl, async (sql) => {
      const clock = await prepareClock("dev", sql);
      const there = await simulatedPartnerPresent("dev", sql);
      // Books made before the partner had pages lack them alone.
      const pages = await sql.begin(async (tx) => {
        if (!there) await tx.unsafe(makeSql);
        const already = await simulatedPagesPresent(tx);
        if (!already) await tx.unsafe(pagesSql);
        const open = await closedProblems(tx);
        if (open.length > 0) {
          throw new OpsError(`money: the schema app isn't closed (T15), so nothing is changed: ${open.join("; ")}`);
        }
        return already;
      });
      say(there ? "the simulated partner's books are there" : "made the simulated partner's books");
      if (there && !pages) say("made its pages, which they lacked");
      try {
        await playMoney(
          {
            ...{ sql, clock, plays: simulatedPlays({ sql, clock }) },
            numberAt: (position) => nthTestNumber(ctx, position, "money", "buyer="),
            pause: () => sleepOf(ctx)(1_000),
          },
          acts,
          say,
        );
      } catch (error) {
        if (error instanceof MoneyScriptError || error instanceof OpsError) throw refused(error);
        throw new OpsError(
          `money: failed (${describeDatabaseError(error)}); look at the order (show) or at the plan (plan, or demand for a Plan d'achat) before playing that act again`,
        );
      }
    });
  },
};

const supabaseProbeScript: Script = {
  about:
    "check that dev's Supabase project is closed: its Data API's settings, its database as monbro_app reads it, its public doors and Auth's sign-ups, then with SUPABASE_SECRET_KEY Auth's users and Storage's buckets, a test object and a signed URL's expiry (ADR-038)",
  async run(ctx) {
    optionsOf(ctx.args, {}, "supabase-probe");
    const variables = readVariables(ctx.env, [
      "SUPABASE_ACCESS_TOKEN",
      "SUPABASE_PUBLISHABLE_KEY",
      "SUPABASE_PROJECT_REF",
      "SUPABASE_SECRET_KEY",
    ]);
    const ref = projectRef(variables.SUPABASE_PROJECT_REF);
    const key = secretKey(variables.SUPABASE_SECRET_KEY);
    ctx.hold(key);
    const db = devDatabase(ctx);
    const checks = await probeChecks(
      ctx.fetch,
      ref,
      {
        accessToken: variables.SUPABASE_ACCESS_TOKEN,
        publishableKey: variables.SUPABASE_PUBLISHABLE_KEY,
        secretKey: key,
      },
      {
        random: ctx.random,
        sleep: sleepOf(ctx),
        hold: ctx.hold,
      },
      () => asApp(ctx, "supabase-probe", db.appUrl, (sql) => databaseChecks(sql)),
    );
    for (const check of checks) ctx.say(`supabase-probe: ${reportLine(check)}`);
    // Readings are printed and assert nothing, so they are counted neither way.
    const outcome = probeOutcome(checks);
    if (outcome.failed > 0)
      throw new OpsError(`supabase-probe: ${String(outcome.failed)} of ${String(outcome.checks)} checks failed`);
    const readings =
      outcome.readings === 0
        ? ""
        : `, beside ${String(outcome.readings)} ${outcome.readings === 1 ? "reading" : "readings"}`;
    ctx.say(`supabase-probe: all ${String(outcome.checks)} checks passed${readings}`);
  },
};

const storageScript: Script = {
  about:
    "make dev's two Storage buckets through Storage's API with SUPABASE_SECRET_KEY, or put their settings back, then stage the key on monbro-api-dev for its next deploy (ADR-038)",
  async run(ctx) {
    optionsOf(ctx.args, {}, "storage");
    const variables = readVariables(ctx.env, ["SUPABASE_PROJECT_REF", "SUPABASE_SECRET_KEY", "FLY_API_TOKEN_API"]);
    const ref = projectRef(variables.SUPABASE_PROJECT_REF);
    const key = secretKey(variables.SUPABASE_SECRET_KEY);
    ctx.hold(key);
    // The buckets first: Storage's first answer to the key is ADR-038's check, and a key it refuses is
    // never staged on the API.
    await putBuckets(ctx.fetch, ref, key, ctx.say);
    await stageSecrets(flyFor(ctx.spawn, ctx.env, "api"), { SUPABASE_SECRET_KEY: key });
    ctx.say(
      `storage: staged SUPABASE_SECRET_KEY on ${DEV_APPS.api.name}, for its next deploy (ops deploy --app api, or the next deploy-dev)`,
    );
  },
};

const deployScript: Script = {
  about:
    "build and check one commit's image of monbro-<app>-dev, push it to Fly's registry, deploy it, and check what runs (--app api|site|studio)",
  async run(ctx) {
    const { app } = optionsOf(ctx.args, { app: { type: "string" } }, "deploy");
    if (app !== "api" && app !== "site" && app !== "studio") {
      throw new OpsError("deploy: --app takes api, site or studio");
    }
    await deploy({ app, spawn: ctx.spawn, fetch: ctx.fetch, env: ctx.env, repo: ctx.repo, say: ctx.say });
  },
};

/** Every script, by the name it's run with. */
export const SCRIPTS: Readonly<Record<string, Script>> = {
  "ai-eval": aiEvalScript,
  "ai-keys": aiKeysScript,
  bootstrap: bootstrapScript,
  deploy: deployScript,
  "dev-clock": devClockScript,
  "fly-apps": flyAppsScript,
  keys: keysScript,
  migrate: migrateScript,
  money: moneyScript,
  seed: seedScript,
  staff: staffScript,
  storage: storageScript,
  "supabase-probe": supabaseProbeScript,
  "test-codes": testCodesScript,
};

/** Runs the script `name`, or throws an OpsError: an unknown name lists the ones there are. */
export async function runScript(name: string | undefined, ctx: OpsContext): Promise<void> {
  const script = name !== undefined && Object.hasOwn(SCRIPTS, name) ? SCRIPTS[name] : undefined;
  if (!script) {
    const lines = Object.entries(SCRIPTS).map(([key, value]) => `  ${key}: ${value.about}`);
    throw new OpsError(
      `ops: ${name === undefined ? "name a script" : "no script has that name"}; they are:\n${lines.join("\n")}`,
    );
  }
  await script.run(ctx);
}
