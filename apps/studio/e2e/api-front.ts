// A test-only front for the Prism mock, between Studio and Prism in the smoke tests
// (playwright.config.ts). It forwards every request unchanged, with three additions Prism lacks:
// - it remembers each request's method, path, bearer token, Idempotency-Key and If-Match, and from
//   its JSON body the `installation_id`, a geography change's fields (`action`, `target_id`,
//   `preview_id`, `reason`), a switch's (`key`, `scope`, `scope_id`, `enabled`) and a verification
//   decision's or its owner's name's (`decision`, `owner_name`, and its `permitted_activities` and
//   `requested_items` joined by commas) and a catalog publication's (`draft_number`, `reason`, and
//   its `not_duplicate_ids` joined by commas), and the whole JSON body, for the catalog editor's saves and creations, which
//   a test reads at GET /__test/seen, so a test can show what Studio's server sent (Prism checks
//   none of these values); the bodies are the tests' synthetic data (T60);
// - a fixture can answer in turn (`inTurn`): one body a request since the last reset, so an entry
//   read before a save reads as saved after it; a request it answers by id (`bodies`, as a
//   variant's family) takes no turn;
// - a `wait=N` in the Prefer header (RFC 7240's own preference, N up to 5 seconds) holds the answer
//   N seconds, so a test can see the page while it loads;
// - an `example=web-<name>` in the Prefer header answers with that fixture of e2e/fixtures.ts, for
//   states the contract's examples don't have: the request still goes to Prism, with
//   `code=<status>`, so Prism checks it against the contract, and only an answer with the fixture's
//   status is replaced (anything else passes through, and the test fails on it). Prism refuses a
//   request that breaks the contract with 422 and an `sl-violations` header, which an error
//   fixture's 422 would otherwise hide: such an answer always passes through.
// It also says it's 31 December 2026 at noon on every answer, whatever the day the tests run: Studio reads the day from the
// API's `Date` (T1), and a date of another year shows its year (T48), so that the same pages would read otherwise from
// 1 January 2027.
// It listens on 127.0.0.1 only and runs only under Playwright; nothing in Studio knows it exists.
import {
  createServer,
  request as forward,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";

import { WEB_FIXTURES, type WebFixture } from "./fixtures.ts";

const PORT = Number(process.argv[2] ?? "4111");
const UPSTREAM = Number(process.argv[3] ?? "4110");

/** The API's clock: in the fixtures' year, and not one of their days, which would read « Aujourd'hui ». */
const NOW = new Date("2026-12-31T12:00:00Z").toUTCString();

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly bearer: string | null;
  readonly installation: string | null;
  readonly idempotencyKey: string | null;
  readonly ifMatch: string | null;
  /** A geography change's, a switch's or a decision's fields, as sent ("true" for true). */
  readonly fields: Readonly<Record<string, string>>;
  /** The body's JSON object as sent, or null: an editor's whole body (the catalog's saves and
   * creations), compared as it is. */
  readonly body: Record<string, unknown> | null;
}

const FIELDS = [
  "action",
  "target_id",
  "preview_id",
  "reason",
  "decision",
  "owner_name",
  "outcome",
  "variant_id",
  "source_variant_id",
  "target_variant_id",
  "key",
  "scope",
  "scope_id",
  "enabled",
  "draft_number",
] as const;
const LISTS = ["permitted_activities", "requested_items", "not_duplicate_ids"] as const;

/** The body's JSON object, or null. */
function jsonOf(body: Buffer): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(body.toString("utf8"));
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function header(headers: IncomingHttpHeaders, name: string): string | null {
  const value = headers[name];
  return typeof value === "string" ? value : null;
}

let seen: Seen[] = [];
/** How many times each list of bodies in turn has answered since the last reset. */
const turns = new Map<readonly unknown[], number>();

/** A path's last segment, decoded: the id a fixture's `bodies` answers by. A malformed escape
 * stays as sent, and then matches no id. */
function lastSegment(path: string): string {
  const segment = (path.split("?")[0] ?? "").split("/").at(-1) ?? "";
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** True when a request's path is the fixture's operation path, its `{parameters}` any one segment. */
function matches(template: string, path: string): boolean {
  const pattern = template
    .split(/\{[a-z_]+\}/u)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"))
    .join("[^/]+");
  return new RegExp(`^${pattern}$`, "u").test(path);
}

/** The Prefer header without its `wait=N` and `example=web-<name>`, the wait in milliseconds, and
 * the fixture asked for, whose status Prism is asked for instead. */
function takeWait(headers: IncomingHttpHeaders): {
  prefer: string | undefined;
  waitMs: number;
  fixture: WebFixture | null;
} {
  const prefer = headers["prefer"];
  if (typeof prefer !== "string") return { prefer: undefined, waitMs: 0, fixture: null };
  const parts = prefer.split(",").map((part) => part.trim());
  const wait = parts.find((part) => /^wait=\d+$/u.test(part));
  const web = parts.find((part) => /^example=web-[\w-]+$/u.test(part));
  const fixture = web === undefined ? null : (WEB_FIXTURES[web.slice("example=".length)] ?? null);
  if (web !== undefined && fixture === null) throw new Error(`e2e/fixtures.ts has no ${web}`);
  const rest = parts.filter((part) => part !== wait && part !== web);
  if (fixture !== null) rest.push(`code=${String(fixture.status)}`);
  const seconds = wait === undefined ? 0 : Math.min(5, Number(wait.slice("wait=".length)));
  return { prefer: rest.length === 0 ? undefined : rest.join(", "), waitMs: seconds * 1000, fixture };
}

const server = createServer((incoming, outgoing) => {
  const path = incoming.url ?? "/";
  if (path === "/__test/seen") {
    outgoing.writeHead(200, { "Content-Type": "application/json" });
    outgoing.end(JSON.stringify(seen));
    return;
  }
  if (path === "/__test/reset") {
    seen = [];
    turns.clear();
    outgoing.writeHead(204);
    outgoing.end();
    return;
  }
  const chunks: Buffer[] = [];
  incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
  incoming.on("end", () => {
    relay(incoming, outgoing, path, Buffer.concat(chunks));
  });
});

function relay(incoming: IncomingMessage, outgoing: ServerResponse, path: string, body: Buffer): void {
  const authorization = incoming.headers.authorization;
  const json = jsonOf(body);
  const fields: Record<string, string> = {};
  for (const name of FIELDS) {
    const value = json?.[name];
    if (typeof value === "string" || typeof value === "boolean" || typeof value === "number") {
      fields[name] = String(value);
    }
  }
  for (const name of LISTS) {
    const value = json?.[name];
    if (Array.isArray(value)) fields[name] = value.map(String).join(",");
  }
  const installation = json?.["installation_id"];
  seen.push({
    method: incoming.method ?? "GET",
    path,
    bearer: authorization?.startsWith("Bearer ") === true ? authorization.slice("Bearer ".length) : null,
    installation: typeof installation === "string" ? installation : null,
    idempotencyKey: header(incoming.headers, "idempotency-key"),
    ifMatch: header(incoming.headers, "if-match"),
    body: json,
    fields,
  });
  let asked: ReturnType<typeof takeWait>;
  try {
    asked = takeWait(incoming.headers);
  } catch (error) {
    outgoing.writeHead(500, { "Content-Type": "text/plain" });
    outgoing.end(String(error));
    return;
  }
  const { prefer, waitMs, fixture } = asked;
  if (fixture !== null && (fixture.method !== incoming.method || !matches(fixture.path, path.split("?")[0] ?? ""))) {
    outgoing.writeHead(500, { "Content-Type": "text/plain" });
    outgoing.end(
      `${fixture.operation}'s fixture answers ${fixture.method} ${fixture.path}, not ${incoming.method ?? ""} ${path}`,
    );
    return;
  }
  const headers: Record<string, string | string[]> = {};
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value !== undefined && name !== "prefer" && name !== "host") headers[name] = value;
  }
  headers["host"] = `127.0.0.1:${String(UPSTREAM)}`;
  if (prefer !== undefined) headers["prefer"] = prefer;
  setTimeout(() => {
    const upstream = forward(
      { host: "127.0.0.1", port: UPSTREAM, method: incoming.method, path, headers },
      (answer) => {
        if (fixture === null || answer.statusCode !== fixture.status || answer.headers["sl-violations"] !== undefined) {
          outgoing.writeHead(answer.statusCode ?? 502, { ...answer.headers, date: NOW });
          answer.pipe(outgoing);
          return;
        }
        // Prism took the request; the fixture answers it, with Prism's other headers.
        answer.resume();
        // A fixture can answer per id: the body named by the path's last segment; or in turn, one
        // body a request since the last reset, for each id or for any other; else its body.
        // A request answered by its id's one body doesn't take a turn.
        const id = lastSegment(path);
        const byId = fixture.bodies?.[id];
        const inTurn = fixture.inTurnById?.[id] ?? (byId === undefined ? fixture.inTurn : undefined);
        const turn = (inTurn === undefined ? undefined : turns.get(inTurn)) ?? 0;
        if (inTurn !== undefined) turns.set(inTurn, turn + 1);
        const text = JSON.stringify(inTurn?.[Math.min(turn, inTurn.length - 1)] ?? byId ?? fixture.body);
        const headers = { ...answer.headers };
        delete headers["content-length"];
        delete headers["transfer-encoding"];
        outgoing.writeHead(fixture.status, {
          ...headers,
          date: NOW,
          "content-type": "application/json",
          "content-length": String(Buffer.byteLength(text)),
        });
        outgoing.end(text);
      },
    );
    upstream.on("error", () => {
      outgoing.writeHead(502);
      outgoing.end();
    });
    upstream.end(body);
  }, waitMs);
}

server.listen(PORT, "127.0.0.1");
