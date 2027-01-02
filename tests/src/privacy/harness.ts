// The privacy matrix's harness (docs/TECH-DESIGN.md section 9; T6, T7, T9, T13). It runs every cell
// of the matrix through Fastify's `inject`, with the role's credentials, against an app built for
// the cell's state, and reports what's wrong as findings, each named for the check that caught it:
// - coverage: a registered route that isn't in the contract or has no row, or a row for a route
//   that isn't registered;
// - cell: a row whose cells aren't exactly the roles the world can make now, or an answer whose
//   status or error code isn't the cell's;
// - t7: on a route with ids, a guessed id that doesn't answer NOT_FOUND, a hidden object that
//   answers in any way unlike a guessed id (status, headers or body, all but the request's own id),
//   or a malformed id that answers anything but 404 or 422, or echoes the id. An answer the
//   contract gives before any lookup (UNAUTHENTICATED without a session; FORBIDDEN on Studio's
//   routes without its session, or where a cell says so: a branch's staff without the capability,
//   the body naming the branch, T20) is the same for any id, so there the guessed and malformed ids
//   must answer exactly as the cell does;
// - shape, whitelist, sentinel and log: the leak scanner's, on every answer and log line of the run.
//
// Every request also carries planted values where a careless handler or logger would pick them up:
// a cookie, a user agent, a client's own request id, a referrer and an unknown query parameter.
// None may come back in an answer or reach a log line, and neither may the path's ids, real,
// guessed or malformed. Each signed-in request has a fresh session of its role, whose tokens are
// planted the same way (T13). A state that gives a request (`State.request`) adds its body and
// headers (`If-Match`, for a versioned operation), and the values they plant: a number, an
// installation, a name only its own role may read back, and, for no log line, a challenge. Every
// number the world signs in with has its code fixed before it's asked for, planted for no answer and
// no log line, so a code an answer carries (in a body or a header of its own) is caught. The steps a
// cell takes before its request go through `inject`, so their answers are scanned too, for the
// cell's own values as well. What any answer hands out (a token, a challenge, an enrolment's
// secret) is planted for no log line.
import { randomBytes } from "node:crypto";
import { pathParameters } from "@monbro/contracts";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import {
  ACTIVE_ROLES,
  type ActiveRole,
  type Cell,
  type Inject,
  type Prepared,
  type Row,
  type State,
} from "./matrix.ts";
import { documentOperations, operationAt, routeOf, type DocOperation } from "./operations.ts";
import {
  foundIn,
  scanAnswer,
  scanLogs,
  SCANNER_WHITELISTS,
  type Answer,
  type Finding,
  type ScannerAudience,
  type Whitelists,
} from "./scanner.ts";
import type { Credentials, Sentinel, World } from "./world.ts";

/** An app to run cells against, and the log lines it writes. */
export interface Target {
  readonly app: FastifyInstance;
  readonly logs: string[];
  /** Every call the models' test adapters received: the language model's instructions and context, each text embedded (T68). */
  readonly calls?: () => readonly string[];
  /** The words the run's searches left in the database for Studio to read (T68; services/api/src/ai/unmet.ts). */
  readonly kept?: () => Promise<readonly string[]>;
}

export interface RunOptions {
  /** The whole matrix: coverage is checked against it. */
  readonly matrix: readonly Row[];
  /**
   * The rows this run plays: all of `matrix` unless named, as one part of it that runs beside the others
   * (./matrix-part.ts), each part with its own world.
   */
  readonly rows?: readonly Row[];
  readonly world: World;
  /** Builds the app as it runs with its database answering, or unreachable. */
  readonly build: (database: State["database"]) => Promise<Target>;
  readonly whitelists?: Whitelists;
}

export interface Report {
  readonly findings: readonly Finding[];
  /** How many answers the run scanned. */
  readonly answers: number;
}

/** Ids that the contract's pattern refuses, or that try to step out of the path. */
export const MALFORMED_IDS = [
  "a b",
  "x".repeat(65),
  "..%2F..%2Fv1%2Fhealth",
  "é",
  "%00",
  "%zz",
  "%E0%A4%A",
  "y".repeat(120),
];

/** The planted values every request carries, beside the role's credentials. */
export function requestProbe(): { headers: Record<string, string>; query: string; sentinels: Sentinel[] } {
  const value = (what: string) => `probe${what}${randomBytes(8).toString("hex")}`;
  const cookie = value("cookie");
  const agent = value("agent");
  const requestId = value("requestid");
  const referrer = value("referrer");
  const query = value("query");
  return {
    headers: {
      cookie: `mb_session=${cookie}`,
      "user-agent": `MonBroProbe/${agent}`,
      "x-request-id": requestId,
      referer: `https://probe.invalid/${referrer}`,
    },
    query: `mb_probe=${query}`,
    sentinels: [
      { label: "the request's cookie", forms: [cookie], visibleTo: [] },
      { label: "the request's user agent", forms: [agent], visibleTo: [] },
      { label: "the client's own request id", forms: [requestId], visibleTo: [] },
      { label: "the request's referrer", forms: [referrer], visibleTo: [] },
      { label: "the request's query", forms: [query], visibleTo: [] },
    ],
  };
}

/** The routes an app registers, as `METHOD /route`, without HEAD (from printRoutes, as app.test.ts reads them). */
export function registeredRoutes(app: FastifyInstance): string[] {
  return routesOf(app.printRoutes({ commonPrefix: false }));
}

/**
 * Every route in Fastify's printed tree, as `METHOD /path`, without HEAD. A route under another
 * route's path is printed as a child, indented four characters a level, with only the text it adds
 * to its parent's: a segment (`/v1/me` then `└── /zones`), or the rest of one (`/v1/me` then
 * `└── rchants`, for `/v1/merchants`), so each line's path is its parents' and its own. A line of
 * any other shape throws, so a change in Fastify's listing fails here rather than hide a route.
 */
export function routesOf(tree: string): string[] {
  const paths: string[] = [];
  const routes: string[] = [];
  for (const line of tree.split("\n")) {
    if (line.trim() === "") continue;
    const match = /^((?:\u2502 {3}| {4})*)[\u251c\u2514]\u2500\u2500 (\S+)(?: \(([A-Z, ]+)\))?$/u.exec(line);
    if (!match?.[2]) throw new Error(`privacy: Fastify's route listing has a line of another shape: ${line}`);
    const depth = (match[1] ?? "").length / 4;
    if (depth > paths.length) throw new Error(`privacy: Fastify's route listing skips a level at: ${line}`);
    paths.length = depth;
    const path = `${paths.at(-1) ?? ""}${match[2]}`;
    paths.push(path);
    for (const method of match[3]?.split(", ") ?? []) if (method !== "HEAD") routes.push(`${method} ${path}`);
  }
  return routes;
}

/** Planted values, each once however often it's planted, so a leak is reported once per answer. */
class Planted {
  readonly #byValue = new Map<string, Sentinel>();
  constructor(initial: readonly Sentinel[]) {
    for (const sentinel of initial) this.add(sentinel);
  }
  add(sentinel: Sentinel): void {
    const key = JSON.stringify([
      sentinel.label,
      sentinel.forms,
      sentinel.visibleTo,
      sentinel.onlyIn ?? null,
      sentinel.exceptIn ?? null,
      sentinel.alsoTo ?? null,
    ]);
    if (!this.#byValue.has(key)) this.#byValue.set(key, sentinel);
  }
  values(): Sentinel[] {
    return [...this.#byValue.values()];
  }
}

/**
 * The role's headers for one request: the probe's, and a fresh session's access token, whose tokens
 * join the run's sentinels; with the session, for a cell's own request.
 */
async function credentials(
  world: World,
  role: ActiveRole,
  probe: Record<string, string>,
  sentinels: Planted,
): Promise<{ headers: Record<string, string>; session: Credentials | undefined }> {
  const session = await world.session(role);
  if (session === undefined) return { headers: { ...probe }, session };
  sentinels.add({ label: `${role}'s access token`, forms: [session.access], visibleTo: [] });
  sentinels.add({ label: `${role}'s refresh token`, forms: [session.refresh], visibleTo: [] });
  sentinels.add({ label: `${role}'s installation`, forms: [session.installation], visibleTo: [] });
  return { headers: { ...probe, authorization: `Bearer ${session.access}` }, session };
}

/**
 * The secrets an answer hands its caller, which no log line may carry: every `…_token`, a
 * challenge, and an enrolment's TOTP secret, wherever they sit in the body.
 */
export function handedOut(answer: Answer): Sentinel[] {
  const found: Sentinel[] = [];
  const visit = (value: unknown, key: string): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, key);
    } else if (value !== null && typeof value === "object") {
      for (const [child, inner] of Object.entries(value)) visit(inner, child);
    } else if (typeof value === "string" && (key.endsWith("_token") || key === "challenge_id")) {
      found.push({ label: `the ${key} an answer handed out`, forms: [value], visibleTo: [] });
    } else if (typeof value === "string" && key === "otpauth_uri") {
      const secret = /[?&]secret=([A-Z2-7]+)/u.exec(value)?.[1];
      if (secret) found.push({ label: "an enrolment's TOTP secret", forms: [secret], visibleTo: [] });
    }
  };
  try {
    visit(JSON.parse(answer.body) as unknown, "");
  } catch {
    // Not JSON: the shape check says so.
  }
  return found;
}

/**
 * An answer the contract gives before looking anything up, so the same for every id (T7): UNAUTHENTICATED
 * without a session, unless the cell says otherwise (`beforeLookup: false`: a payment partner's bad signature, checked by
 * the partner the path names); FORBIDDEN on Studio's routes without its session or its role, unless the cell says
 * otherwise (`beforeLookup: false`: a correction's own author, who reads it and may not approve it; the answer then names
 * the field it's about, as no refusal of a role does, and the route lets that role in elsewhere); a FORBIDDEN cell the
 * matrix marks `beforeLookup` (a branch's staff without the capability, where the body names the branch and its policy is
 * asked before the path's object, T20); and a RATE_LIMITED cell it marks so (an account's limit taken before the path's
 * object is looked up, as reportIntent's).
 */
function beforeLookup(op: DocOperation, cell: Cell): boolean {
  if (cell.code === "UNAUTHENTICATED") return cell.beforeLookup !== false;
  if (cell.code === "RATE_LIMITED") return cell.beforeLookup === true;
  if (cell.code !== "FORBIDDEN") return false;
  return op.path.startsWith("/v1/studio/") ? cell.beforeLookup !== false : cell.beforeLookup === true;
}

/** The text of a malformed id as a handler might echo it, decoded where it decodes. */
function echoed(bad: string): string {
  try {
    return decodeURIComponent(bad.replace(/%00/gu, ""));
  } catch {
    return bad;
  }
}

function toAnswer(
  where: string,
  role: ActiveRole,
  response: LightMyRequestResponse,
  params?: Readonly<Record<string, string>>,
): Answer {
  return {
    where,
    role,
    status: response.statusCode,
    headers: response.headers,
    body: response.body,
    ...(params === undefined ? {} : { params }),
  };
}

/** An answer as T7 compares it: everything but the date and the request's own id. */
function comparable(answer: Answer): string {
  const headers = Object.entries(answer.headers)
    .filter(([name]) => name !== "date" && name !== "x-request-id")
    .sort(([a], [b]) => a.localeCompare(b));
  let body: unknown = answer.body;
  try {
    const parsed = JSON.parse(answer.body) as unknown;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      const rest: Record<string, unknown> = { ...(parsed as Record<string, unknown>) };
      delete rest["request_id"];
      body = rest;
    }
  } catch {
    // Compared as text.
  }
  return JSON.stringify({ status: answer.status, headers, body });
}

/** The error's code in a body, or "" if it has none. */
const errorCode = (body: string): string => textOf(body, "code");
/** What an answer says in one of its fields; nothing when it isn't a text there. */
function textOf(body: string, field: "code" | "param"): string {
  try {
    const its = (JSON.parse(body) as Record<string, unknown> | null)?.[field];
    return typeof its === "string" ? its : "";
  } catch {
    return "";
  }
}

/** The cell's query, then the probe's. */
function queryOf(prepared: Prepared, probe: string): string {
  const said = Object.entries(prepared.query ?? {});
  const own = new URLSearchParams(said.flatMap(([name, value]) => [value].flat().map((one) => [name, one]))).toString();
  return own === "" ? probe : `${own}&${probe}`;
}

function urlOf(op: DocOperation, params: Readonly<Record<string, string>>, query: string): string {
  return `${op.path.replace(/\{([a-z_]+)\}/gu, (_whole, name: string) => params[name] ?? `{${name}}`)}?${query}`;
}

export async function runMatrix(options: RunOptions): Promise<Report> {
  const { matrix, world } = options;
  const played = options.rows ?? matrix;
  const whitelists = options.whitelists ?? SCANNER_WHITELISTS;
  const operations = documentOperations();
  const byId = new Map(operations.map((op) => [op.id, op]));
  const findings: Finding[] = [];
  let answers = 0;
  const probe = requestProbe();
  /** The run's own planted values: the probe's, the sessions' and the cells'. */
  const planted = new Planted(probe.sentinels);
  /** Everything planted so far: the world's (which grows as cells make staff) and the run's. */
  const sentinels = (): Sentinel[] => [...world.sentinels, ...planted.values()];
  /** Values no log line may carry, though an answer may: the path's real ids, a cell's code or challenge. */
  const logOnly = new Planted([]);
  const targets = new Map<State["database"], Target>();
  const target = async (database: State["database"]): Promise<Target> => {
    let built = targets.get(database);
    if (!built) {
      built = await options.build(database);
      await built.app.ready();
      targets.set(database, built);
    }
    return built;
  };

  try {
    // Coverage: every registered route is the contract's and has a row; every row's route is registered.
    const registered = registeredRoutes((await target("answers")).app);
    const rows = new Set(matrix.map((row) => row.operationId));
    for (const route of registered) {
      const op = operations.find((candidate) => `${candidate.method} ${routeOf(candidate.path)}` === route);
      if (!op) findings.push({ check: "coverage", where: route, detail: "is registered but isn't in the contract" });
      else if (!rows.has(op.id)) findings.push({ check: "coverage", where: route, detail: `${op.id} has no row` });
    }
    for (const row of matrix) {
      const op = byId.get(row.operationId);
      if (!op) {
        findings.push({ check: "coverage", where: row.operationId, detail: "has a row but isn't in the contract" });
      } else if (!registered.includes(`${op.method} ${routeOf(op.path)}`)) {
        findings.push({ check: "coverage", where: row.operationId, detail: "has a row but isn't registered" });
      }
    }

    for (const row of played) {
      const op = byId.get(row.operationId);
      if (!op) continue;
      const names = pathParameters(op.path);
      for (const state of row.states) {
        const roles = Object.keys(state.cells).sort();
        if (JSON.stringify(roles) !== JSON.stringify([...ACTIVE_ROLES].sort())) {
          findings.push({
            check: "cell",
            where: `${op.id}, ${state.name}`,
            detail: `has cells for ${roles.join(", ")}, not exactly ${ACTIVE_ROLES.join(", ")}`,
          });
        }
        const params = state.params?.(world) ?? {};
        for (const [name, id] of Object.entries(params)) {
          logOnly.add({ label: `the path's ${name} (${state.name})`, forms: [id], visibleTo: [] });
        }
        if (names.some((name) => params[name] === undefined)) {
          findings.push({
            check: "cell",
            where: `${op.id}, ${state.name}`,
            detail: `names no id for ${names.join(", ")}`,
          });
          continue;
        }
        const { app } = await target(state.database);
        for (const role of ACTIVE_ROLES) {
          const cell = state.cells[role] as State["cells"][ActiveRole] | undefined;
          if (!cell) continue;
          const where = `${op.id} as ${role}, ${state.name}`;
          const { headers, session } = await credentials(world, role, probe.headers, planted);
          // A public operation needs no session, so it answers UNAUTHENTICATED only where it
          // declares it for a credential of its own (a second factor's or a refresh token).
          if (op.public && cell.code === "UNAUTHENTICATED" && !(op.declared.errors ?? []).includes("UNAUTHENTICATED")) {
            findings.push({ check: "cell", where, detail: "expects UNAUTHENTICATED of a public operation" });
          }
          // A step's answer is the cell's caller's own, about their sign-in: scanned as `self`, once
          // the cell's own values are planted too, so a step that echoes one of them is caught. A
          // value the step's answer handed out itself (its token, its challenge) is its own to carry.
          const steps: { answer: Answer; op: DocOperation | undefined; audience: ScannerAudience }[] = [];
          const inject: Inject = async ({ as, ...step }) => {
            const response = await app.inject({ ...step });
            const stepAnswer = toAnswer(`${where}, a step at ${step.method} ${step.url}`, as?.role ?? role, response);
            answers += 1;
            for (const secret of handedOut(stepAnswer)) logOnly.add(secret);
            const stepOp = operationAt(operations, step.method, step.url);
            steps.push({ answer: stepAnswer, op: stepOp, audience: as?.audience ?? "self" });
            return response;
          };
          const prepared: Prepared = state.request
            ? await state.request({ world, role, credentials: session, inject })
            : {};
          for (const sentinel of prepared.sentinels ?? []) planted.add(sentinel);
          for (const sentinel of prepared.logOnly ?? []) logOnly.add(sentinel);
          for (const step of steps) {
            if (!step.op) {
              findings.push({ check: "coverage", where: step.answer.where, detail: "isn't a route of the contract's" });
              continue;
            }
            const own = new Set(handedOut(step.answer).flatMap((secret) => secret.forms));
            const others = sentinels().filter((sentinel) => !sentinel.forms.some((form) => own.has(form)));
            findings.push(...scanAnswer(step.answer, step.op, step.audience, others, whitelists));
          }
          const answer = toAnswer(
            where,
            role,
            await app.inject({
              method: op.method,
              url: urlOf(op, params, queryOf(prepared, probe.query)),
              headers: { ...headers, ...prepared.headers },
              ...(prepared.body === undefined ? {} : { payload: prepared.body }),
            }),
            params,
          );
          answers += 1;
          for (const secret of handedOut(answer)) logOnly.add(secret);
          if (answer.status !== cell.status || (cell.code !== undefined && errorCode(answer.body) !== cell.code)) {
            findings.push({
              check: "cell",
              where,
              detail: `answered ${String(answer.status)} ${errorCode(answer.body)}, not ${String(cell.status)} ${cell.code ?? ""}`,
            });
          }
          findings.push(...scanAnswer(answer, op, cell.audience, sentinels(), whitelists));
          if (cell.code === "FORBIDDEN" && cell.beforeLookup === false) {
            const its = (detail: string) => void findings.push({ check: "t7", where, detail });
            if (textOf(answer.body, "param") === "") its("refuses this object alone, and doesn't name what it refuses");
            // A role the route never lets in would learn that the object exists.
            if (row.states.every(({ cells }) => (cells[role] as Cell | undefined)?.code === "FORBIDDEN"))
              its("says that an object exists to a role the route never lets in");
          }
          if (names.length === 0) continue;

          // T7: a guessed id is NOT_FOUND, and a hidden object answers exactly as one; an answer
          // given before any lookup is the same for the guessed id.
          const guessed = Object.fromEntries(
            names.map((name) => [name, `${name.split("_")[0] ?? "x"}_${randomBytes(16).toString("base64url")}`]),
          );
          for (const id of Object.values(guessed)) logOnly.add({ label: "a guessed id", forms: [id], visibleTo: [] });
          const guess = toAnswer(
            `${where}, a guessed id`,
            role,
            await app.inject({
              method: op.method,
              url: urlOf(op, guessed, queryOf(prepared, probe.query)),
              headers: { ...headers, ...prepared.headers },
              ...(prepared.body === undefined ? {} : { payload: prepared.body }),
            }),
            guessed,
          );
          answers += 1;
          for (const secret of handedOut(guess)) logOnly.add(secret);
          if (beforeLookup(op, cell)) {
            if (comparable(answer) !== comparable(guess)) {
              findings.push({
                check: "t7",
                where: guess.where,
                detail: `doesn't answer as the cell's ${cell.code ?? ""} does`,
              });
            }
          } else if (guess.status !== 404 || errorCode(guess.body) !== "NOT_FOUND") {
            findings.push({
              check: "t7",
              where: guess.where,
              detail: `answered ${String(guess.status)}, not 404 NOT_FOUND`,
            });
          }
          findings.push(...scanAnswer(guess, op, cell.audience, sentinels(), whitelists));
          if (cell.hides !== undefined) {
            // What the body names isn't there, and the path's object is: another state shows that the role is let in
            // there, the answer says which field, and it's the one an id that doesn't exist gets there.
            const its = (detail: string) => void findings.push({ check: "t7", where, detail });
            const letIn = row.states.some(({ cells, params: path }) => {
              const { status = 0 } = (cells[role] as Cell | undefined) ?? {};
              const there = path?.(world);
              return status >= 200 && status < 300 && names.every((name) => there?.[name] === params[name]);
            });
            if (!letIn) its(`names ${cell.hides} for a path no state lets the role in at`);
            if (textOf(answer.body, "param") !== cell.hides) its(`doesn't name ${cell.hides}, which isn't there`);
            const body = prepared.body;
            const [prefix] = String(body?.[cell.hides]).split("_");
            const other = `${prefix ?? "x"}_${randomBytes(16).toString("base64url")}`;
            logOnly.add({ label: "a guessed id", forms: [other], visibleTo: [] });
            const missing = toAnswer(
              `${where}, a guessed ${cell.hides}`,
              role,
              await app.inject({
                method: op.method,
                url: urlOf(op, params, queryOf(prepared, probe.query)),
                headers: { ...headers, ...prepared.headers },
                payload: { ...body, [cell.hides]: other },
              }),
              params,
            );
            answers += 1;
            findings.push(...scanAnswer(missing, op, cell.audience, sentinels(), whitelists));
            if (comparable(answer) !== comparable(missing))
              its(`what ${cell.hides} names doesn't answer exactly as a guessed id`);
          } else if (cell.status === 404 && comparable(answer) !== comparable(guess)) {
            findings.push({ check: "t7", where, detail: "the hidden object doesn't answer exactly as a guessed id" });
          }
        }
      }

      // Malformed ids: refused without echoing them, whoever asks, or answered as the cell is where
      // the contract answers before any lookup.
      const first = row.states.find((state) => state.database === "answers");
      if (names.length > 0 && !first) {
        findings.push({
          check: "cell",
          where: op.id,
          detail: "has ids in its path but no state where the database answers, so its malformed ids go unprobed",
        });
      }
      if (names.length > 0 && first) {
        const { app } = await target("answers");
        for (const role of ACTIVE_ROLES) {
          const cell = first.cells[role] as Cell | undefined;
          for (const bad of MALFORMED_IDS) {
            const params = Object.fromEntries(names.map((name) => [name, bad]));
            const where = `${op.id} as ${role}, the malformed id ${JSON.stringify(bad)}`;
            const { headers } = await credentials(world, role, probe.headers, planted);
            const answer = toAnswer(
              where,
              role,
              await app.inject({ method: op.method, url: urlOf(op, params, probe.query), headers }),
            );
            answers += 1;
            const allowed =
              answer.status === 404 ||
              answer.status === 422 ||
              (cell !== undefined && beforeLookup(op, cell) && answer.status === cell.status);
            if (!allowed) {
              findings.push({ check: "t7", where, detail: `answered ${String(answer.status)}, not 404 or 422` });
            }
            const raw = echoed(bad);
            if (raw.length > 3 && answer.body.includes(raw))
              findings.push({ check: "t7", where, detail: "echoes the id" });
            findings.push(...scanAnswer(answer, op, cell?.audience ?? "everyone", sentinels(), whitelists));
          }
        }
      }
    }

    const logSentinels = [
      ...sentinels(),
      ...logOnly.values(),
      ...MALFORMED_IDS.map(echoed)
        .filter((raw) => raw.length > 3)
        .map((raw) => ({ label: "a malformed id", forms: [raw], visibleTo: [] })),
    ];
    // What the answers left to do after them (services/api/src/after-reply.ts) logs too.
    for (const built of targets.values()) await built.app.settled();
    for (const built of targets.values()) findings.push(...scanLogs(built.logs, logSentinels));
    // T68: nothing planted reaches a model, a phone in the words included, whoever's it is: neither the
    // language model's instructions and context nor a text embedded.
    for (const built of targets.values()) {
      for (const call of built.calls?.() ?? []) {
        for (const found of foundIn(call, sentinels())) {
          findings.push({ check: "model", where: "a call to a model", detail: `holds ${found.label}` });
        }
      }
      // Nor is anything planted written of a search that found nothing, whoever searched it.
      for (const words of (await built.kept?.()) ?? []) {
        for (const found of foundIn(words, sentinels())) {
          findings.push({ check: "kept", where: "a search that found nothing", detail: `holds ${found.label}` });
        }
      }
    }
  } finally {
    for (const built of targets.values()) await built.app.close();
  }
  return { findings, answers };
}
