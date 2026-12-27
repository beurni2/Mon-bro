// Loaded into Studio's server for the smoke tests (playwright.config.ts, `NODE_OPTIONS=--import`): it
// writes down every answer Studio sends whose body holds an operator's account id (the fixtures'
// `usr_…`), whether a page's HTML, its React payload or a server action's answer, so that
// e2e/operator-ids-check.ts fails the run on any (T9; src/operators.ts keeps an operator's name alone).
// So that it reads every answer, it takes the `Accept-Encoding` off each request before Next sees it
// (the browser's own requests, and the router's, ask for gzip): an answer that is compressed anyway
// is written down too, so the check can't pass by not looking. The server writes the marker
// (`<log>.loaded`) when it answers its first request, so the check knows the scan ran there. A known
// limit: an id cut in two by the server's own chunks (React's payload goes out in 4096-byte pieces)
// isn't seen; a real leak repeats the id in every answer of its page, so one such cut can't hide it.
// It does nothing outside the smoke tests: without MONBRO_OPERATOR_IDS_LOG it changes nothing.
import { appendFileSync, rmSync, writeFileSync } from "node:fs";
import { Server, ServerResponse, type IncomingMessage } from "node:http";

const log = process.env["MONBRO_OPERATOR_IDS_LOG"];
const ID = /usr_[A-Za-z0-9_]+/gu;
/** Next gives a page's payload a random name of 21 characters, and writes it there twice, as the key of its viewport,
 * ending in "v", and of its metadata, ending in "m". About once in a million payloads that name holds `usr_`. */
const NAME = /(?<=\["\$","\$L[0-9a-f]+",")(?!usr_)([A-Za-z0-9_-]{21})[vm](?=",)/gu;

/** The accounts' ids in what Studio sends. Next's own pair of keys is left out, and nothing else. */
export function operatorIdsIn(sent: string): readonly string[] {
  const read = sent.replace(NAME, (key, name: string) =>
    key.includes("usr_") && sent.includes(`"${name}v",`) && sent.includes(`"${name}m",`) ? "" : key,
  );
  return [...new Set(read.match(ID))];
}

function scan(response: ServerResponse, chunk: unknown, file: string): void {
  if (typeof chunk !== "string" && !(chunk instanceof Uint8Array)) return;
  const where = `${response.req.method ?? "?"} ${response.req.url ?? "?"}`;
  const encoding = response.getHeader("content-encoding");
  if (encoding !== undefined && encoding !== "identity") {
    appendFileSync(file, `${where}\tcompressed (${String(encoding)}), not read\n`);
    return;
  }
  const ids = operatorIdsIn(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
  if (ids.length > 0) appendFileSync(file, `${where}\t${ids.join(" ")}\n`);
}

if (log !== undefined) {
  // The first process that loads it (pnpm, before scripts/start.ts and the server, which inherit its
  // environment) starts the log afresh and takes away an earlier run's marker; the others leave both.
  if (process.env["MONBRO_OPERATOR_IDS_STARTED"] === undefined) {
    writeFileSync(log, "");
    rmSync(`${log}.loaded`, { force: true });
    process.env["MONBRO_OPERATOR_IDS_STARTED"] = "1";
  }
  let answered = false;
  type Emit = (this: Server, event: string | symbol, ...args: unknown[]) => boolean;
  const emit = Reflect.get(Server.prototype, "emit") as Emit;
  Server.prototype.emit = function (this: Server, event: string | symbol, ...args: unknown[]) {
    if (event === "request") {
      if (!answered) {
        answered = true;
        writeFileSync(`${log}.loaded`, "");
      }
      delete (args[0] as IncomingMessage).headers["accept-encoding"];
    }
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
