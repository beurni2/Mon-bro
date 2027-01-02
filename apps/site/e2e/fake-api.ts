// A test double of the v1 API for the site's smoke tests (playwright.config.ts): it answers W03's two operations from
// e2e/fixtures.ts by `public_id`, a shop's recording by its details' id, W01's from e2e/plan-fixtures.ts by the plan's
// id, W04's two from e2e/buying-plan-fixtures.ts by theirs, NOT_FOUND for any other id, and 404 for any other path; an
// answer with `delayMs` waits that long first. It remembers each request's method, path, header names and header values,
// which a test reads at GET /__test/seen (and clears with POST /__test/reset), so a test can show what the site's
// server sent: nothing of the visitor's. It listens on 127.0.0.1 only and runs only under Playwright; nothing in the
// site knows it exists.
import { createServer, type ServerResponse } from "node:http";

import { BUYING_PLANS } from "./buying-plan-fixtures.ts";
import { error, FIXTURES, RECORDINGS, type Answer } from "./fixtures.ts";
import { PLANS } from "./plan-fixtures.ts";

const PORT = Number(process.argv[2] ?? "4120");

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly headers: readonly string[];
  /** Every header's value, joined, for a test to look for what a visitor planted. */
  readonly values: string;
}

let seen: Seen[] = [];
/** The visits, apart: each comes from the browser when it will, not with the page's own reads. */
let visits: (Omit<Seen, "method"> & { readonly body: string })[] = [];

function send(response: ServerResponse, answer: Answer): void {
  const reply = () => {
    response.writeHead(answer.status, { "content-type": "application/json" });
    response.end(JSON.stringify(answer.body));
  };
  if (answer.delayMs === undefined) reply();
  else setTimeout(reply, answer.delayMs);
}

const STOREFRONT = /^\/v1\/storefronts\/([^/]+)(\/reviews)?$/u;
const VISIT = /^\/v1\/storefronts\/([^/]+)\/visits$/u;
const RECORDING = /^\/v1\/product-details\/([^/]+)\/recording$/u;
const PLAN = /^\/v1\/campaigns\/([^/]+)$/u;
const BUYING_PLAN = /^\/v1\/buying-plans\/([^/]+)(\/proposals)?$/u;

createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/__test/seen") {
    send(response, { status: 200, body: seen });
    return;
  }
  if (url.pathname === "/__test/reset" && request.method === "POST") {
    seen = [];
    visits = [];
    send(response, { status: 200, body: {} });
    return;
  }
  if (url.pathname === "/__test/visits") {
    send(response, { status: 200, body: visits });
    return;
  }
  const visited = request.method === "POST" ? VISIT.exec(url.pathname) : null;
  if (visited !== null) {
    const { headers, rawHeaders } = request;
    let body = "";
    request.on("data", (chunk) => (body += String(chunk)));
    request.on("end", () => {
      visits.push({
        path: url.pathname,
        headers: Object.keys(headers).sort(),
        values: rawHeaders.filter((_, index) => index % 2 === 1).join("\n"),
        body,
      });
      if (Object.hasOwn(FIXTURES, decodeURIComponent(visited[1] ?? ""))) response.writeHead(204).end();
      else send(response, error("NOT_FOUND"));
    });
    return;
  }
  seen.push({
    method: request.method ?? "",
    path: `${url.pathname}${url.search}`,
    headers: Object.keys(request.headers).sort(),
    values: request.rawHeaders.filter((_, index) => index % 2 === 1).join("\n"),
  });
  const plan = request.method === "GET" ? PLAN.exec(url.pathname) : null;
  if (plan !== null) {
    const id = decodeURIComponent(plan[1] ?? "");
    send(response, (Object.hasOwn(PLANS, id) ? PLANS[id] : undefined) ?? error("NOT_FOUND"));
    return;
  }
  const wanted = request.method === "GET" ? BUYING_PLAN.exec(url.pathname) : null;
  if (wanted !== null) {
    const id = decodeURIComponent(wanted[1] ?? "");
    const both = Object.hasOwn(BUYING_PLANS, id) ? BUYING_PLANS[id] : undefined;
    send(response, (wanted[2] === undefined ? both?.plan : both?.offers) ?? error("NOT_FOUND"));
    return;
  }
  const recording = request.method === "GET" ? RECORDING.exec(url.pathname) : null;
  if (recording !== null) {
    const id = decodeURIComponent(recording[1] ?? "");
    send(response, (Object.hasOwn(RECORDINGS, id) ? RECORDINGS[id] : undefined) ?? error("NOT_FOUND"));
    return;
  }
  const match = request.method === "GET" ? STOREFRONT.exec(url.pathname) : null;
  if (match === null) {
    send(response, { status: 404, body: { message: "Not a route of this double" } });
    return;
  }
  const fixture = FIXTURES[decodeURIComponent(match[1] ?? "")];
  const answer = match[2] === undefined ? fixture?.storefront : fixture?.reviews;
  send(response, answer ?? error("NOT_FOUND"));
}).listen(PORT, "127.0.0.1");
