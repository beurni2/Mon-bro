// The privacy matrix's harness (docs/TECH-DESIGN.md section 9; T6, T7, T9, T13). It runs every cell
// of the matrix through Fastify's `inject`, with the role's credentials, against an app built for
// the cell's state, and reports what's wrong as findings, each named for the check that caught it:
// - coverage: a registered route that isn't in the contract or has no row, or a row for a route
//   that isn't registered;
// - cell: a row whose cells aren't exactly the roles the world can make now, or an answer whose
//   status or error code isn't the cell's;
// - t7: on a route with ids, a guessed id that doesn't answer NOT_FOUND, a hidden object that
//   answers in any way unlike a guessed id (status, headers or body, all but the request's own id),
//   or a malformed id that answers anything but 404 or 422, or echoes the id;
// - shape, whitelist, sentinel and log: the leak scanner's, on every answer and log line of the run.
import { randomBytes } from "node:crypto";
import { pathParameters } from "@monbro/contracts";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { ACTIVE_ROLES, type ActiveRole, type Row, type State } from "./matrix.ts";
import { documentOperations, routeOf, type DocOperation } from "./operations.ts";
import { scanAnswer, scanLogs, SCANNER_WHITELISTS, type Answer, type Finding, type Whitelists } from "./scanner.ts";
import type { World } from "./world.ts";

/** An app to run cells against, and the log lines it writes. */
export interface Target {
  readonly app: FastifyInstance;
  readonly logs: string[];
}

export interface RunOptions {
  readonly matrix: readonly Row[];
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
export const MALFORMED_IDS = ["a b", "x".repeat(65), "..%2F..%2Fv1%2Fhealth", "é", "%00"];

/** The routes an app registers, as `METHOD /route`, without HEAD (from printRoutes, as app.test.ts reads them). */
export function registeredRoutes(app: FastifyInstance): string[] {
  return app
    .printRoutes({ commonPrefix: false })
    .split("\n")
    .flatMap((line) => {
      const match = /(\/\S*) \(([A-Z, ]+)\)/u.exec(line);
      return match?.[1] && match[2]
        ? match[2]
            .split(", ")
            .filter((method) => method !== "HEAD")
            .map((method) => `${method} ${match[1] ?? ""}`)
        : [];
    });
}

function credentials(world: World, role: ActiveRole): Record<string, string> {
  const token = world.tokens[role];
  return token === undefined ? {} : { authorization: `Bearer ${token}` };
}

function toAnswer(where: string, role: ActiveRole, response: LightMyRequestResponse): Answer {
  return { where, role, status: response.statusCode, headers: response.headers, body: response.body };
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
function errorCode(body: string): string {
  try {
    const code = (JSON.parse(body) as Record<string, unknown> | null)?.["code"];
    return typeof code === "string" ? code : "";
  } catch {
    return "";
  }
}

function urlOf(op: DocOperation, params: Readonly<Record<string, string>>): string {
  return op.path.replace(/\{([a-z_]+)\}/gu, (_whole, name: string) => params[name] ?? `{${name}}`);
}

export async function runMatrix(options: RunOptions): Promise<Report> {
  const { matrix, world } = options;
  const whitelists = options.whitelists ?? SCANNER_WHITELISTS;
  const operations = documentOperations();
  const byId = new Map(operations.map((op) => [op.id, op]));
  const findings: Finding[] = [];
  let answers = 0;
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

    for (const row of matrix) {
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
          const headers = credentials(world, role);
          const answer = toAnswer(
            where,
            role,
            await app.inject({ method: op.method, url: urlOf(op, params), headers }),
          );
          answers += 1;
          if (answer.status !== cell.status || (cell.code !== undefined && errorCode(answer.body) !== cell.code)) {
            findings.push({
              check: "cell",
              where,
              detail: `answered ${String(answer.status)} ${errorCode(answer.body)}, not ${String(cell.status)} ${cell.code ?? ""}`,
            });
          }
          findings.push(...scanAnswer(answer, op, cell.audience, world.sentinels, whitelists));
          if (names.length === 0) continue;

          // T7: a guessed id is NOT_FOUND, and a hidden object answers exactly as one.
          const guessed = Object.fromEntries(
            names.map((name) => [name, `${name.split("_")[0] ?? "x"}_${randomBytes(16).toString("base64url")}`]),
          );
          const guess = toAnswer(
            `${where}, a guessed id`,
            role,
            await app.inject({ method: op.method, url: urlOf(op, guessed), headers }),
          );
          answers += 1;
          if (guess.status !== 404 || errorCode(guess.body) !== "NOT_FOUND") {
            findings.push({
              check: "t7",
              where: guess.where,
              detail: `answered ${String(guess.status)}, not 404 NOT_FOUND`,
            });
          }
          findings.push(...scanAnswer(guess, op, cell.audience, world.sentinels, whitelists));
          if (cell.status === 404 && comparable(answer) !== comparable(guess)) {
            findings.push({ check: "t7", where, detail: "the hidden object doesn't answer exactly as a guessed id" });
          }
        }
      }

      // Malformed ids: refused without echoing them, whoever asks.
      if (names.length > 0) {
        const { app } = await target("answers");
        for (const role of ACTIVE_ROLES) {
          for (const bad of MALFORMED_IDS) {
            const params = Object.fromEntries(names.map((name) => [name, bad]));
            const where = `${op.id} as ${role}, the malformed id ${JSON.stringify(bad)}`;
            const answer = toAnswer(
              where,
              role,
              await app.inject({ method: op.method, url: urlOf(op, params), headers: credentials(world, role) }),
            );
            answers += 1;
            if (answer.status !== 404 && answer.status !== 422) {
              findings.push({ check: "t7", where, detail: `answered ${String(answer.status)}, not 404 or 422` });
            }
            const raw = decodeURIComponent(bad.replace(/%00/gu, ""));
            if (raw.length > 3 && answer.body.includes(raw))
              findings.push({ check: "t7", where, detail: "echoes the id" });
            findings.push(...scanAnswer(answer, op, "everyone", world.sentinels, whitelists));
          }
        }
      }
    }

    for (const built of targets.values()) findings.push(...scanLogs(built.logs, world.sentinels));
  } finally {
    for (const built of targets.values()) await built.app.close();
  }
  return { findings, answers };
}
