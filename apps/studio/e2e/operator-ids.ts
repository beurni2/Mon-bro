// Loaded into Studio's server for the smoke tests (playwright.config.ts, `NODE_OPTIONS=--import`): it
// writes down every answer Studio sends whose body holds an operator's account id (the fixtures'
// `usr_…`), whether a page's HTML, its React payload or a server action's answer, so that
// e2e/operator-ids-check.ts fails the run on any (T9; src/operators.ts keeps an operator's name alone).
// So that it reads every answer, it takes the `Accept-Encoding` off each request before Next sees it
// (the browser's own requests, and the router's, ask for gzip): an answer that is compressed anyway
// is written down too, so the check can't pass by not looking. It does nothing outside the smoke
// tests: without MONBRO_OPERATOR_IDS_LOG it changes nothing.
import { appendFileSync, writeFileSync } from "node:fs";
import { Server, ServerResponse, type IncomingMessage } from "node:http";

const log = process.env["MONBRO_OPERATOR_IDS_LOG"];
const ID = /usr_[A-Za-z0-9_]+/gu;

function scan(response: ServerResponse, chunk: unknown, file: string): void {
  if (typeof chunk !== "string" && !(chunk instanceof Uint8Array)) return;
  const where = `${response.req.method ?? "?"} ${response.req.url ?? "?"}`;
  const encoding = response.getHeader("content-encoding");
  if (encoding !== undefined && encoding !== "identity") {
    appendFileSync(file, `${where}\tcompressed (${String(encoding)}), not read\n`);
    return;
  }
  const ids = (typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8")).match(ID);
  if (ids !== null) appendFileSync(file, `${where}\t${[...new Set(ids)].join(" ")}\n`);
}

if (log !== undefined) {
  // Each process that loads it (pnpm, scripts/start.ts, then the server) starts the log afresh, all
  // before the server answers anything; the marker says it was loaded.
  writeFileSync(log, "");
  writeFileSync(`${log}.loaded`, "");
  type Emit = (this: Server, event: string | symbol, ...args: unknown[]) => boolean;
  const emit = Reflect.get(Server.prototype, "emit") as Emit;
  Server.prototype.emit = function (this: Server, event: string | symbol, ...args: unknown[]) {
    if (event === "request") delete (args[0] as IncomingMessage).headers["accept-encoding"];
    return emit.call(this, event, ...args);
  } as typeof Server.prototype.emit;
  // Node's own write and end, called on each answer as before, once its body is read.
  type Method = (this: ServerResponse, chunk?: unknown, ...rest: unknown[]) => unknown;
  const proto = ServerResponse.prototype;
  const write = Reflect.get(proto, "write") as Method;
  const end = Reflect.get(proto, "end") as Method;
  proto.write = function (this: ServerResponse, chunk: unknown, ...rest: unknown[]) {
    scan(this, chunk, log);
    return write.call(this, chunk, ...rest);
  } as typeof proto.write;
  proto.end = function (this: ServerResponse, chunk?: unknown, ...rest: unknown[]) {
    scan(this, chunk, log);
    return end.call(this, chunk, ...rest);
  } as typeof proto.end;
}
