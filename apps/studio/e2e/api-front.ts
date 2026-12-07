// A test-only front for the Prism mock, between Studio and Prism in the smoke tests
// (playwright.config.ts). It forwards every request unchanged, with two additions Prism lacks:
// - it remembers each request's method, path and bearer token, which a test reads at GET
//   /__test/seen, so a test can show which token Studio's server used (Prism accepts any);
// - a `wait=N` in the Prefer header (RFC 7240's own preference, N up to 5 seconds) holds the answer
//   N seconds, so a test can see the page while it loads.
// It listens on 127.0.0.1 only and runs only under Playwright; nothing in Studio knows it exists.
import { createServer, request as forward, type IncomingHttpHeaders } from "node:http";

const PORT = Number(process.argv[2] ?? "4111");
const UPSTREAM = Number(process.argv[3] ?? "4110");

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly bearer: string | null;
}

let seen: Seen[] = [];

/** The Prefer header without its `wait=N`, and the wait in milliseconds. */
function takeWait(headers: IncomingHttpHeaders): { prefer: string | undefined; waitMs: number } {
  const prefer = headers["prefer"];
  if (typeof prefer !== "string") return { prefer: undefined, waitMs: 0 };
  const parts = prefer.split(",").map((part) => part.trim());
  const wait = parts.find((part) => /^wait=\d+$/u.test(part));
  const rest = parts.filter((part) => part !== wait).join(", ");
  const seconds = wait === undefined ? 0 : Math.min(5, Number(wait.slice("wait=".length)));
  return { prefer: rest === "" ? undefined : rest, waitMs: seconds * 1000 };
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
    outgoing.writeHead(204);
    outgoing.end();
    return;
  }
  const authorization = incoming.headers.authorization;
  seen.push({
    method: incoming.method ?? "GET",
    path,
    bearer: authorization?.startsWith("Bearer ") === true ? authorization.slice("Bearer ".length) : null,
  });
  const { prefer, waitMs } = takeWait(incoming.headers);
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
        outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(outgoing);
      },
    );
    upstream.on("error", () => {
      outgoing.writeHead(502);
      outgoing.end();
    });
    incoming.pipe(upstream);
  }, waitMs);
});

server.listen(PORT, "127.0.0.1");
