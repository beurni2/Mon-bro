// The pinned TLS through postgres.js, against a server on the loopback (./tls.ts; docs/plans/stage-0-ops.md
// section 3; T57). The server answers postgres.js's SSLRequest and records whether the client's
// StartupMessage, the first thing it sends once it trusts the server, ever arrives. Certificates are
// made by openssl when the tests start; nothing leaves the machine.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TLSSocket } from "node:tls";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tlsPinnedTo } from "./tls.ts";

const dir = mkdtempSync(join(tmpdir(), "monbro-handshake-"));
const file = (name: string) => join(dir, name);
const openssl = (...args: string[]) => execFileSync("openssl", args, { stdio: "ignore" });
const NAME = "/O=Supabase Inc/CN=Supabase Root 2021 CA";

/** A root with Supabase's root's name, its key and certificate in `dir`. */
function makeRoot(label: string): void {
  openssl(
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    file(`${label}.key`),
    "-out",
    file(`${label}.crt`),
    "-days",
    "2",
    "-subj",
    NAME,
    "-addext",
    "basicConstraints=critical,CA:TRUE",
    "-addext",
    "keyUsage=critical,keyCertSign",
  );
}

/** A server certificate for `dns`, issued by the root `issuer`. */
function makeLeaf(label: string, issuer: string, dns: string): void {
  openssl(
    "req",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    file(`${label}.key`),
    "-out",
    file(`${label}.csr`),
    "-subj",
    `/CN=${dns}`,
  );
  writeFileSync(file(`${label}.ext`), `subjectAltName=DNS:${dns}\nbasicConstraints=CA:FALSE\n`);
  openssl(
    "x509",
    "-req",
    "-in",
    file(`${label}.csr`),
    "-CA",
    file(`${issuer}.crt`),
    "-CAkey",
    file(`${issuer}.key`),
    "-CAcreateserial",
    "-out",
    file(`${label}.crt`),
    "-days",
    "2",
    "-extfile",
    file(`${label}.ext`),
  );
}

type Answer = "tls" | "refuse";

interface Seen {
  startup: boolean;
  plaintextStartup: boolean;
}

/** A front end on the loopback: it answers the SSLRequest with `S` and TLS under `leaf`, or with `N`. */
async function frontEnd(answer: Answer, leaf: string): Promise<{ server: Server; port: number; seen: Seen }> {
  const seen: Seen = { startup: false, plaintextStartup: false };
  const server = createServer((socket: Socket) => {
    socket.once("data", (request: Buffer) => {
      // An SSLRequest: length 8, code 80877103.
      if (request.length !== 8 || request.readInt32BE(4) !== 80877103) {
        seen.plaintextStartup = true;
        socket.destroy();
        return;
      }
      if (answer === "refuse") {
        socket.write("N");
        socket.on("data", () => {
          seen.plaintextStartup = true;
          socket.destroy();
        });
        return;
      }
      socket.write("S");
      const secure = new TLSSocket(socket, {
        isServer: true,
        key: readFileSync(file(`${leaf}.key`)),
        cert: readFileSync(file(`${leaf}.crt`)),
      });
      secure.on("error", () => socket.destroy());
      secure.once("data", () => {
        seen.startup = true;
        // A FATAL ErrorResponse, so the client fails at once instead of dialling again.
        const fields = Buffer.from("SFATAL\0C28000\0Mstopped by the test\0\0");
        const header = Buffer.alloc(5);
        header.write("E", 0);
        header.writeInt32BE(fields.length + 4, 1);
        secure.end(Buffer.concat([header, fields]));
      });
    });
    socket.on("error", () => undefined);
  });
  // Both loopback addresses, as `localhost` may resolve to either; IPv4 alone where IPv6 is off.
  await new Promise<void>((resolve, reject) => {
    server.once("error", () => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    server.listen({ port: 0, host: "::", ipv6Only: false }, resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  return { server, port: address.port, seen };
}

/** Dials `host` through postgres.js with TLS pinned to `root`, and returns what the front end saw. */
async function dial(answer: Answer, leaf: string, root: string, host = "localhost"): Promise<Seen> {
  const { server, port, seen } = await frontEnd(answer, leaf);
  const sql = postgres({
    host,
    port,
    database: "postgres",
    username: "monbro_app",
    password: "never-sent",
    ssl: tlsPinnedTo(readFileSync(file(`${root}.crt`), "utf8")),
    max: 1,
    connect_timeout: 3,
    onnotice: () => undefined,
  });
  try {
    await sql`SELECT 1`.catch(() => undefined);
  } finally {
    await sql.end({ timeout: 1 }).catch(() => undefined);
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  }
  return seen;
}

const saved = process.env["NODE_TLS_REJECT_UNAUTHORIZED"];

beforeAll(() => {
  makeRoot("root");
  makeRoot("impostor");
  makeLeaf("good", "root", "localhost");
  makeLeaf("misnamed", "root", "elsewhere.example");
  makeLeaf("forged", "impostor", "localhost");
});

afterAll(() => {
  if (saved === undefined) Reflect.deleteProperty(process.env, "NODE_TLS_REJECT_UNAUTHORIZED");
  else process.env["NODE_TLS_REJECT_UNAUTHORIZED"] = saved;
});

describe("the pinned TLS, through postgres.js", () => {
  it("sends the StartupMessage, inside TLS, to a server whose chain ends at the root and whose name is the host", async () => {
    expect(await dial("tls", "good", "root")).toEqual({ startup: true, plaintextStartup: false });
  });

  for (const relaxed of [false, true]) {
    const when = relaxed ? ", even with NODE_TLS_REJECT_UNAUTHORIZED=0" : "";
    it(`sends nothing to a server from another root with the same name, under another name, or offering no TLS${when}`, async () => {
      if (relaxed) process.env["NODE_TLS_REJECT_UNAUTHORIZED"] = "0";
      try {
        expect(await dial("tls", "forged", "root")).toEqual({ startup: false, plaintextStartup: false });
        expect(await dial("tls", "misnamed", "root")).toEqual({ startup: false, plaintextStartup: false });
        expect(await dial("refuse", "good", "root")).toEqual({ startup: false, plaintextStartup: false });
      } finally {
        Reflect.deleteProperty(process.env, "NODE_TLS_REJECT_UNAUTHORIZED");
      }
    });
  }
});
