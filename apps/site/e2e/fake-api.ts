// A test double of the v1 API for the site's smoke tests (playwright.config.ts): it answers W03's
// two operations from e2e/fixtures.ts by `public_id`, NOT_FOUND for any other id, and 404 for any
// other path. It remembers each request's method, path and header names, which a test reads at
// GET /__test/seen (and clears with POST /__test/reset), so a test can show what the site's server
// sent: nothing but Accept. It listens on 127.0.0.1 only and runs only under Playwright; nothing in
// the site knows it exists.
import { createServer, type ServerResponse } from "node:http";

import { error, FIXTURES, type Answer } from "./fixtures.ts";

const PORT = Number(process.argv[2] ?? "4120");

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly headers: readonly string[];
}

let seen: Seen[] = [];

function send(response: ServerResponse, answer: Answer): void {
  response.writeHead(answer.status, { "content-type": "application/json" });
  response.end(JSON.stringify(answer.body));
}

const STOREFRONT = /^\/v1\/storefronts\/([^/]+)(\/reviews)?$/u;

createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/__test/seen") {
    send(response, { status: 200, body: seen });
    return;
  }
  if (url.pathname === "/__test/reset" && request.method === "POST") {
    seen = [];
    send(response, { status: 200, body: {} });
    return;
  }
  seen.push({
    method: request.method ?? "",
    path: `${url.pathname}${url.search}`,
    headers: Object.keys(request.headers).sort(),
  });
  const match = request.method === "GET" ? STOREFRONT.exec(url.pathname) : null;
  if (match === null) {
    send(response, { status: 404, body: { message: "Not a route of this double" } });
    return;
  }
  const fixture = FIXTURES[decodeURIComponent(match[1] ?? "")];
  const answer = match[2] === undefined ? fixture?.storefront : fixture?.reviews;
  send(response, answer ?? error("NOT_FOUND"));
}).listen(PORT, "127.0.0.1");
