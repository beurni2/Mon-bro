// The harness's teeth (docs/plans/stage-0-schema.md, "Its teeth"): each planted fault is caught by
// the check named for it, and an app without the fault passes, so a quiet matrix means something.
import { randomBytes, randomUUID } from "node:crypto";
import { fakeStorage } from "@monbro/api/testing";
import { messageOf } from "@monbro/contracts";
import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";
import { routesOf, runMatrix } from "./harness.ts";
import { ACTIVE_ROLES, byKind, everyRole, type Cell, type Row } from "./matrix.ts";
import { PARTS } from "./matrix-part.ts";
import { operationAt, pathMatches } from "./operations.ts";
import type { Check, Finding } from "./scanner.ts";
import { errorAnswer, fakeWorld, syntheticApp } from "./synthetic.ts";
import {
  amountSentinel,
  drawnBeside,
  drawNumbersFrom,
  keepApartFrom,
  movedBy,
  phoneSentinel,
  plantedCode,
  priceSentinel,
  random,
  type Sentinel,
} from "./world.ts";

const HEALTH_ROW: Row = {
  operationId: "getHealth",
  states: [
    { name: "the database answers", database: "answers", cells: everyRole({ status: 200, audience: "everyone" }) },
  ],
};

function health(app: FastifyInstance): void {
  app.get("/v1/health", (_request, reply) =>
    reply
      .type("application/json; charset=utf-8")
      .send(JSON.stringify({ status: "ok", server_time: "2026-12-02T08:40:00.000Z" })),
  );
}

const world = fakeWorld();

/** A row for getVariant whose object is hidden from every role: each must answer as a guessed id would. */
const HIDDEN_ROW: Row = {
  operationId: "getVariant",
  states: [
    {
      name: "hidden from the caller",
      database: "answers",
      params: (w) => ({ variant_id: (w as typeof world).hidden }),
      cells: everyRole({ status: 404, code: "NOT_FOUND", audience: "everyone" }),
    },
  ],
};

async function findings(plant: (app: FastifyInstance) => void, matrix: readonly Row[]): Promise<Finding[]> {
  const report = await runMatrix({ matrix, world, build: () => Promise.resolve(syntheticApp(plant)) });
  return [...report.findings];
}

function only(found: readonly Finding[], check: Check): string[] {
  return found.filter((finding) => finding.check === check).map((finding) => `${finding.where}: ${finding.detail}`);
}

describe("the harness", () => {
  it("passes an app without faults, hidden objects included", async () => {
    const found = await findings(
      (app) => {
        health(app);
        app.get("/v1/catalog/variants/:variant_id", (_request, reply) => errorAnswer(reply, 404, "NOT_FOUND"));
      },
      [HEALTH_ROW, HIDDEN_ROW],
    );
    expect(found).toEqual([]);
  });

  it("catches a registered route with no row, and one that isn't in the contract", async () => {
    const found = await findings(
      (app) => {
        health(app);
        app.get("/v1/me", (_request, reply) => errorAnswer(reply, 401, "UNAUTHENTICATED"));
        app.get("/v1/debug", (_request, reply) => reply.send({}));
      },
      [HEALTH_ROW],
    );
    expect(only(found, "coverage")).toEqual([
      "GET /v1/me: getMe has no row",
      "GET /v1/debug: is registered but isn't in the contract",
    ]);
  });

  it("catches a row for a route that isn't registered", async () => {
    const found = await findings(health, [HEALTH_ROW, HIDDEN_ROW]);
    expect(only(found, "coverage")).toEqual(["getVariant: has a row but isn't registered"]);
  });

  it("catches a row whose cells aren't exactly the world's roles", async () => {
    const cells: Partial<ReturnType<typeof everyRole>> = everyRole({ status: 200, audience: "everyone" });
    delete cells["buyer.other"];
    const row = { operationId: "getHealth", states: [{ name: "short", database: "answers", cells }] } as unknown as Row;
    const found = await findings(health, [row]);
    const short = ACTIVE_ROLES.filter((role) => role !== "buyer.other").sort();
    expect(only(found, "cell")).toEqual([
      `getHealth, short: has cells for ${short.join(", ")}, not exactly ${ACTIVE_ROLES.join(", ")}`,
    ]);
  });

  it("catches an answer that isn't the cell's", async () => {
    const found = await findings(
      (app) => {
        app.get("/v1/health", (_request, reply) => reply.code(503).send());
      },
      [HEALTH_ROW],
    );
    expect(only(found, "cell")).toHaveLength(ACTIVE_ROLES.length);
  });

  it("catches a hidden object whose 404 differs from a guessed id's, in its message or a header", async () => {
    for (const differ of [
      (reply: Parameters<typeof errorAnswer>[0]) => errorAnswer(reply, 404, "NOT_FOUND", "Ce produit est masqué."),
      (reply: Parameters<typeof errorAnswer>[0]) => errorAnswer(reply.header("x-hidden", "1"), 404, "NOT_FOUND"),
    ]) {
      const found = await findings(
        (app) => {
          health(app);
          app.get<{ Params: { variant_id: string } }>("/v1/catalog/variants/:variant_id", (request, reply) =>
            request.params.variant_id === world.hidden ? differ(reply) : errorAnswer(reply, 404, "NOT_FOUND"),
          );
        },
        [HEALTH_ROW, HIDDEN_ROW],
      );
      expect(only(found, "t7")).toEqual(
        ACTIVE_ROLES.map(
          (role) =>
            `getVariant as ${role}, hidden from the caller: the hidden object doesn't answer exactly as a guessed id`,
        ),
      );
    }
  });

  it("catches a hidden object that answers FORBIDDEN, and a guessed id that isn't NOT_FOUND", async () => {
    const found = await findings(
      (app) => {
        health(app);
        app.get<{ Params: { variant_id: string } }>("/v1/catalog/variants/:variant_id", (request, reply) =>
          request.params.variant_id === world.hidden
            ? errorAnswer(reply, 403, "FORBIDDEN")
            : errorAnswer(reply, 422, "INVALID_REQUEST"),
        );
      },
      [HEALTH_ROW, HIDDEN_ROW],
    );
    expect(only(found, "cell")).toHaveLength(ACTIVE_ROLES.length);
    expect(only(found, "t7").filter((line) => line.includes("a guessed id: answered 422"))).toHaveLength(
      ACTIVE_ROLES.length,
    );
    expect(only(found, "shape").some((line) => line.includes("status 403 isn't one getVariant declares"))).toBe(true);
  });

  it("lets a route answer UNAUTHENTICATED before any lookup, the same for every id, and catches one that doesn't", async () => {
    const SIGNED_IN: Row = {
      operationId: "getMerchant",
      states: [
        {
          name: "hidden from the caller",
          database: "answers",
          params: (w) => ({ merchant_id: (w as typeof world).hidden }),
          cells: byKind(
            { status: 401, code: "UNAUTHENTICATED", audience: "everyone" },
            { status: 404, code: "NOT_FOUND", audience: "everyone" },
            { status: 404, code: "NOT_FOUND", audience: "everyone" },
          ),
        },
      ],
    };
    const honest = await findings(
      (app) => {
        health(app);
        app.get("/v1/merchants/:merchant_id", (request, reply) =>
          request.headers.authorization === undefined
            ? errorAnswer(reply, 401, "UNAUTHENTICATED")
            : errorAnswer(reply, 404, "NOT_FOUND"),
        );
      },
      [HEALTH_ROW, SIGNED_IN],
    );
    expect(honest).toEqual([]);

    // Asked to sign in only for the hidden merchant: a guest learns that it exists.
    const leaky = await findings(
      (app) => {
        health(app);
        app.get<{ Params: { merchant_id: string } }>("/v1/merchants/:merchant_id", (request, reply) =>
          request.headers.authorization === undefined && request.params.merchant_id === world.hidden
            ? errorAnswer(reply, 401, "UNAUTHENTICATED")
            : errorAnswer(reply, 404, "NOT_FOUND"),
        );
      },
      [HEALTH_ROW, SIGNED_IN],
    );
    expect(only(leaky, "t7")).toEqual([
      "getMerchant as guest, hidden from the caller, a guessed id: doesn't answer as the cell's UNAUTHENTICATED does",
    ]);
  });

  it("holds a FORBIDDEN cell marked beforeLookup to the same answer for a guessed id, and only such a cell", async () => {
    const signedOut: Cell = { status: 401, code: "UNAUTHENTICATED", audience: "everyone" };
    const first: Cell = { status: 403, code: "FORBIDDEN", audience: "everyone", beforeLookup: true };
    const unmarked: Cell = { status: 403, code: "FORBIDDEN", audience: "everyone" };
    const missing: Cell = { status: 404, code: "NOT_FOUND", audience: "everyone", beforeLookup: true };
    const row = (cell: Cell): Row => ({
      operationId: "getMerchant",
      states: [
        {
          name: "hidden from the caller",
          database: "answers",
          params: (w) => ({ merchant_id: (w as typeof world).hidden }),
          cells: byKind(signedOut, cell, cell),
        },
      ],
    });
    /** Refused with 403 for the ids `refused` picks, 404 for the rest, once signed in. */
    const refusing = (refused: (id: string) => boolean) => (app: FastifyInstance) => {
      health(app);
      app.get<{ Params: { merchant_id: string } }>("/v1/merchants/:merchant_id", (request, reply) => {
        if (request.headers.authorization === undefined) return errorAnswer(reply, 401, "UNAUTHENTICATED");
        return refused(request.params.merchant_id)
          ? errorAnswer(reply, 403, "FORBIDDEN")
          : errorAnswer(reply, 404, "NOT_FOUND");
      });
    };
    const signedIn = ACTIVE_ROLES.filter((role) => role !== "guest");
    const guessed = (found: readonly Finding[]) =>
      only(found, "t7").filter((line) => line.includes(", a guessed id: "));

    // Refused before anything is looked up, the same for every id: it passes.
    expect(
      await findings(
        refusing(() => true),
        [HEALTH_ROW, row(first)],
      ),
    ).toEqual([]);
    // Refused only for the real merchant: a guessed id answers 404, so the 403 says it exists.
    const leaky = await findings(
      refusing((id) => id === world.hidden),
      [HEALTH_ROW, row(first)],
    );
    expect(guessed(leaky)).toEqual(
      signedIn.map(
        (role) =>
          `getMerchant as ${role}, hidden from the caller, a guessed id: doesn't answer as the cell's FORBIDDEN does`,
      ),
    );
    // Unmarked, a FORBIDDEN cell's guessed id must answer NOT_FOUND, as before.
    expect(
      guessed(
        await findings(
          refusing(() => true),
          [HEALTH_ROW, row(unmarked)],
        ),
      ),
    ).toEqual(
      signedIn.map(
        (role) => `getMerchant as ${role}, hidden from the caller, a guessed id: answered 403, not 404 NOT_FOUND`,
      ),
    );
    // The mark on any other cell changes nothing: a guessed id answering 403 is still caught.
    const marked404 = await findings(
      refusing((id) => id !== world.hidden),
      [HEALTH_ROW, row(missing)],
    );
    expect(guessed(marked404)).toEqual(
      signedIn.map(
        (role) => `getMerchant as ${role}, hidden from the caller, a guessed id: answered 403, not 404 NOT_FOUND`,
      ),
    );
  });

  it("holds a NOT_FOUND cell for what the body names to the answer of an id that doesn't exist, naming its field", async () => {
    const signedOut: Cell = { status: 401, code: "UNAUTHENTICATED", audience: "everyone" };
    const hides: Cell = { status: 404, code: "NOT_FOUND", audience: "everyone", hides: "campaign_id" };
    const its = { campaign_id: "pl_theirs" };
    const given: Cell = { status: 201, audience: "everyone" };
    const state = (name: string, body: typeof its, cell: Cell): Row["states"][number] => ({
      name,
      database: "answers",
      params: (w) => ({ branch_id: (w as typeof world).hidden, buying_plan_id: (w as typeof world).hidden }),
      request: () => Promise.resolve({ body, headers: { "idempotency-key": "00000000-0000-4000-8000-000000000000" } }),
      cells: byKind(signedOut, cell, cell),
    });
    const theirs = state("another shop's", its, hides);
    const row: Row = {
      operationId: "proposeBranchCampaign",
      states: [theirs, state("their own", { campaign_id: "pl_own" }, given)],
    };
    /** The path's objects are there for everyone signed in; what the body names isn't, and is told as `tells` does. */
    const telling =
      (tells: (reply: Parameters<typeof errorAnswer>[0], id: string) => unknown) => (app: FastifyInstance) => {
        health(app);
        app.post<{ Params: { branch_id: string }; Body: { campaign_id: string } }>(
          "/v1/branches/:branch_id/buying-plans/:buying_plan_id/proposals",
          (request, reply) => {
            if (request.headers.authorization === undefined) return errorAnswer(reply, 401, "UNAUTHENTICATED");
            if (request.params.branch_id !== world.hidden) return errorAnswer(reply, 404, "NOT_FOUND");
            if (request.body.campaign_id === "pl_own") return reply.code(201).send({});
            return tells(reply, request.body.campaign_id);
          },
        );
      };
    const named = (reply: Parameters<typeof errorAnswer>[0], message?: string) =>
      errorAnswer(reply, 404, "NOT_FOUND", message, { param: "campaign_id" });
    const t7 = async (tells: Parameters<typeof telling>[0], of = row) =>
      only(await findings(telling(tells), [HEALTH_ROW, of]), "t7");
    const signedIn = ACTIVE_ROLES.filter((role) => role !== "guest");
    const each = (detail: string) =>
      signedIn.map((role) => `proposeBranchCampaign as ${role}, another shop's: ${detail}`);

    expect(await t7((reply) => named(reply))).toEqual([]);
    expect(await t7((reply) => errorAnswer(reply, 404, "NOT_FOUND"))).toEqual(
      each("doesn't name campaign_id, which isn't there"),
    );
    expect(
      await t7((reply, id) =>
        named(reply, id === its.campaign_id ? "Ce plan est celui d'une autre boutique." : undefined),
      ),
    ).toEqual(each("what campaign_id names doesn't answer exactly as a guessed id"));
    // A path nothing shows they may open: naming the field there would say that it exists.
    expect(await t7((reply) => named(reply), { ...row, states: [theirs] })).toEqual(
      each("names campaign_id for a path no state lets the role in at"),
    );
  });

  it("holds a FORBIDDEN cell of Studio's that says it isn't before the lookup to NOT_FOUND for a guessed id", async () => {
    const plain: Cell = { status: 403, code: "FORBIDDEN", audience: "everyone" };
    /** Beside it, a state in which every role reads another one: `lets` says whether the route has it. */
    const row = (cell: Cell, lets = false): Row => ({
      operationId: "getStudioRefund",
      states: [
        ...(lets
          ? [
              {
                name: "missing",
                database: "answers" as const,
                params: () => ({ refund_id: "rfd_missing" }),
                cells: everyRole({ status: 404, code: "NOT_FOUND", audience: "everyone" }),
              },
            ]
          : []),
        {
          name: "refused",
          database: "answers",
          params: (w) => ({ refund_id: (w as typeof world).hidden }),
          cells: everyRole(cell),
        },
      ],
    });
    /** Refused with 403 for the ids `refused` picks, 404 for the rest. */
    const refusing = (refused: (id: string) => boolean, param?: string) => (app: FastifyInstance) => {
      health(app);
      app.get<{ Params: { refund_id: string } }>("/v1/studio/refunds/:refund_id", (request, reply) =>
        refused(request.params.refund_id)
          ? errorAnswer(reply, 403, "FORBIDDEN", undefined, param === undefined ? {} : { param })
          : errorAnswer(reply, 404, "NOT_FOUND"),
      );
    };
    const guessed = (found: readonly Finding[]) =>
      only(found, "t7").filter((line) => line.includes(", a guessed id: "));
    const all = refusing(() => true);
    const theirs = refusing((id) => id === world.hidden);
    const after: Cell = { ...plain, beforeLookup: false };
    // Marked, it says what it refuses of that object, which no refusal of a role does.
    const unnamed = "refuses this object alone, and doesn't name what it refuses";
    const names = async (api: typeof all, cell: Cell) =>
      only(await findings(api, [HEALTH_ROW, row(cell)]), "t7").filter((line) => line.endsWith(unnamed));
    expect(await names(theirs, after)).toEqual(
      ACTIVE_ROLES.map((role) => `getStudioRefund as ${role}, refused: ${unnamed}`),
    );
    expect(
      await names(
        refusing((id) => id === world.hidden, "decision"),
        after,
      ),
    ).toEqual([]);
    expect(await names(all, plain)).toEqual([]);
    // Nor may the route refuse that role everywhere: it would learn that the object exists.
    const outside = "says that an object exists to a role the route never lets in";
    const named = refusing((id) => id === world.hidden, "decision");
    const lets = async (yes: boolean) =>
      only(await findings(named, [HEALTH_ROW, row(after, yes)]), "t7").filter((line) => line.endsWith(outside));
    expect(await lets(true)).toEqual([]);
    expect(await lets(false)).toEqual(ACTIVE_ROLES.map((role) => `getStudioRefund as ${role}, refused: ${outside}`));
    // Marked, the refusal is about an object its caller reads: a guessed id is missing.
    expect(guessed(await findings(theirs, [HEALTH_ROW, row(after)]))).toEqual([]);
    expect(guessed(await findings(all, [HEALTH_ROW, row(after)]))).toEqual(
      ACTIVE_ROLES.map((role) => `getStudioRefund as ${role}, refused, a guessed id: answered 403, not 404 NOT_FOUND`),
    );
    // Unmarked, it's a role's, the same for every id.
    expect(guessed(await findings(all, [HEALTH_ROW, row(plain)]))).toEqual([]);
    expect(guessed(await findings(theirs, [HEALTH_ROW, row(plain)]))).toHaveLength(ACTIVE_ROLES.length);
  });

  it("holds an UNAUTHENTICATED cell that says it isn't before the lookup to NOT_FOUND for a guessed id", async () => {
    const plain: Cell = { status: 401, code: "UNAUTHENTICATED", audience: "everyone" };
    const row = (cell: Cell): Row => ({
      operationId: "getMerchant",
      states: [
        {
          name: "refused",
          database: "answers",
          params: (w) => ({ merchant_id: (w as typeof world).hidden }),
          cells: everyRole(cell),
        },
      ],
    });
    /** Refused with 401 for the ids `refused` picks, 404 for the rest. */
    const refusing = (refused: (id: string) => boolean) => (app: FastifyInstance) => {
      health(app);
      app.get<{ Params: { merchant_id: string } }>("/v1/merchants/:merchant_id", (request, reply) =>
        refused(request.params.merchant_id)
          ? errorAnswer(reply, 401, "UNAUTHENTICATED")
          : errorAnswer(reply, 404, "NOT_FOUND"),
      );
    };
    const all = refusing(() => true);
    const its = refusing((id) => id === world.hidden);
    const guessed = async (api: typeof all, cell: Cell) =>
      only(await findings(api, [HEALTH_ROW, row(cell)]), "t7").filter((line) => line.includes(", a guessed id: "));
    expect(await guessed(its, { ...plain, beforeLookup: false })).toEqual([]);
    expect(await guessed(all, { ...plain, beforeLookup: false })).toEqual(
      ACTIVE_ROLES.map((role) => `getMerchant as ${role}, refused, a guessed id: answered 401, not 404 NOT_FOUND`),
    );
    // Said or not, every other one is held to the same answer for every id.
    for (const cell of [plain, { ...plain, beforeLookup: true }]) {
      expect(await guessed(all, cell)).toEqual([]);
      expect(await guessed(its, cell)).toHaveLength(ACTIVE_ROLES.length);
    }
  });

  it("holds a RATE_LIMITED cell marked beforeLookup to the same answer for a guessed id, and an unmarked one to NOT_FOUND", async () => {
    const signedOut: Cell = { status: 401, code: "UNAUTHENTICATED", audience: "everyone" };
    const marked: Cell = { status: 429, code: "RATE_LIMITED", audience: "everyone", beforeLookup: true };
    const unmarked: Cell = { status: 429, code: "RATE_LIMITED", audience: "everyone" };
    const row = (cell: Cell): Row => ({
      operationId: "getMerchant",
      states: [
        {
          name: "hidden from the caller",
          database: "answers",
          params: (w) => ({ merchant_id: (w as typeof world).hidden }),
          cells: byKind(signedOut, cell, cell),
        },
      ],
    });
    /** Limited for the ids `limited` picks, 404 for the rest, once signed in. */
    const limiting = (limited: (id: string) => boolean) => (app: FastifyInstance) => {
      health(app);
      app.get<{ Params: { merchant_id: string } }>("/v1/merchants/:merchant_id", (request, reply) => {
        if (request.headers.authorization === undefined) return errorAnswer(reply, 401, "UNAUTHENTICATED");
        if (!limited(request.params.merchant_id)) return errorAnswer(reply, 404, "NOT_FOUND");
        // As the API writes RATE_LIMITED: the wait in the body and in Retry-After.
        const body = { code: "RATE_LIMITED", message: messageOf("RATE_LIMITED"), retry_after_seconds: 600 };
        return reply
          .code(429)
          .header("retry-after", "600")
          .type("application/json; charset=utf-8")
          .send(JSON.stringify({ ...body, request_id: request.id }));
      });
    };
    const signedIn = ACTIVE_ROLES.filter((role) => role !== "guest");
    const guessed = (found: readonly Finding[]) =>
      only(found, "t7").filter((line) => line.includes(", a guessed id: "));

    // Limited before anything is looked up, the same for every id: it passes.
    expect(
      await findings(
        limiting(() => true),
        [HEALTH_ROW, row(marked)],
      ),
    ).toEqual([]);
    // Limited only for the real merchant: a guessed id answers 404, so the 429 says it exists.
    expect(
      guessed(
        await findings(
          limiting((id) => id === world.hidden),
          [HEALTH_ROW, row(marked)],
        ),
      ),
    ).toEqual(
      signedIn.map(
        (role) =>
          `getMerchant as ${role}, hidden from the caller, a guessed id: doesn't answer as the cell's RATE_LIMITED does`,
      ),
    );
    // Unmarked, a RATE_LIMITED cell's guessed id must answer NOT_FOUND, as before.
    expect(
      guessed(
        await findings(
          limiting(() => true),
          [HEALTH_ROW, row(unmarked)],
        ),
      ),
    ).toEqual(
      signedIn.map(
        (role) => `getMerchant as ${role}, hidden from the caller, a guessed id: answered 429, not 404 NOT_FOUND`,
      ),
    );
  });

  it("catches a value a cell's request planted, echoed back or logged, and a session's token echoed back", async () => {
    const phone = phoneSentinel("the cell's number");
    const code = "135790";
    const row: Row = {
      operationId: "requestSignInCode",
      states: [
        {
          name: "a number",
          database: "answers",
          request: () =>
            Promise.resolve({
              body: { phone: phone.e164, installation_id: randomUUID() },
              sentinels: [phone],
              logOnly: [{ label: "the cell's code", forms: [code], visibleTo: [] }],
            }),
          cells: everyRole({ status: 202, audience: "self" }),
        },
      ],
    };
    const found = await findings(
      (app) => {
        health(app);
        app.post<{ Body: { phone: string } }>("/v1/auth/code", (request, reply) => {
          request.log.info({ route: `/v1/auth/${code}` }, "answered");
          return reply
            .code(202)
            .header("x-phone", request.body.phone)
            .header("x-who", request.headers.authorization ?? "")
            .type("application/json; charset=utf-8")
            .send(
              JSON.stringify({
                challenge_id: "chl_x",
                phone_suffix: request.body.phone.slice(-2),
                expires_at: "2026-12-02T08:50:00.000Z",
                resend_available_at: "2026-12-02T08:41:00.000Z",
                server_time: "2026-12-02T08:40:00.000Z",
              }),
            );
        });
      },
      [HEALTH_ROW, row],
    );
    const sentinel = only(found, "sentinel");
    expect(sentinel.filter((line) => line.endsWith("the cell's number is in the x-phone header"))).toHaveLength(
      ACTIVE_ROLES.length,
    );
    expect(sentinel.filter((line) => line.endsWith("'s access token is in the x-who header"))).toHaveLength(
      ACTIVE_ROLES.length - 1,
    );
    expect(only(found, "log").some((line) => line.endsWith("carries the cell's code"))).toBe(true);
    expect(only(found, "cell")).toEqual([]);
  });

  it("catches a code in a header of the answer's own, and a challenge the answer handed out in a log line", async () => {
    const code = "671234";
    const challenge = `chl_${randomBytes(16).toString("base64url")}`;
    const row: Row = {
      operationId: "requestSignInCode",
      states: [
        {
          name: "a number",
          database: "answers",
          request: () =>
            Promise.resolve({
              body: { phone: phoneSentinel("the cell's number").e164, installation_id: randomUUID() },
              sentinels: [{ label: "the number's sign-in code", forms: [code], visibleTo: [] }],
            }),
          cells: everyRole({ status: 202, audience: "self" }),
        },
      ],
    };
    const found = await findings(
      (app) => {
        health(app);
        app.post<{ Body: { phone: string } }>("/v1/auth/code", (request, reply) => {
          request.log.info({ route: `/v1/auth/${challenge}` }, "answered");
          return reply
            .code(202)
            .header("x-dev-code", code)
            .type("application/json; charset=utf-8")
            .send(
              JSON.stringify({
                challenge_id: challenge,
                phone_suffix: request.body.phone.slice(-2),
                expires_at: "2026-12-02T08:50:00.000Z",
                resend_available_at: "2026-12-02T08:41:00.000Z",
                server_time: "2026-12-02T08:40:00.000Z",
              }),
            );
        });
      },
      [HEALTH_ROW, row],
    );
    const forCode = (check: Check, ending: string) =>
      only(found, check).filter((line) => line.startsWith("requestSignInCode") && line.endsWith(ending));
    expect(forCode("shape", "the x-dev-code header isn't one the API's answers have")).toHaveLength(
      ACTIVE_ROLES.length,
    );
    expect(forCode("sentinel", "the number's sign-in code is in the x-dev-code header")).toHaveLength(
      ACTIVE_ROLES.length,
    );
    expect(only(found, "log").some((line) => line.endsWith("carries the challenge_id an answer handed out"))).toBe(
      true,
    );
    expect(only(found, "cell")).toEqual([]);
  });

  it("scans a step's answers and the world's values planted during a request, and passes an honest app", async () => {
    // As the real world does (world.ts, `number`): a fresh number's code is planted only once a
    // cell's request asks for the number, so the harness must read the world's values afresh.
    const lazy = fakeWorld();
    let current = "";
    const row: Row = {
      operationId: "requestSignInCode",
      states: [
        {
          name: "a number asked for twice",
          database: "answers",
          request: async ({ inject }) => {
            current = plantedCode();
            (lazy.sentinels as Sentinel[]).push({
              label: "a code planted mid-request",
              forms: [current],
              visibleTo: [],
            });
            const phone = phoneSentinel("the cell's number");
            const body = { phone: phone.e164, installation_id: randomUUID() };
            await inject({ method: "POST", url: "/v1/auth/code", payload: body });
            await inject({ method: "GET", url: "/v1/debug" });
            return { body, sentinels: [phone] };
          },
          cells: everyRole({ status: 202, audience: "self" }),
        },
      ],
    };
    const run = (leaks: boolean) =>
      runMatrix({
        matrix: [HEALTH_ROW, row],
        world: lazy,
        build: () =>
          Promise.resolve(
            syntheticApp((app) => {
              health(app);
              app.post<{ Body: { phone: string } }>("/v1/auth/code", (request, reply) =>
                reply
                  .code(202)
                  .type("application/json; charset=utf-8")
                  .send(
                    JSON.stringify({
                      challenge_id: `chl_${leaks ? current : randomBytes(16).toString("base64url")}`,
                      phone_suffix: leaks ? request.body.phone : request.body.phone.slice(-2),
                      expires_at: "2026-12-02T08:50:00.000Z",
                      resend_available_at: "2026-12-02T08:41:00.000Z",
                      server_time: "2026-12-02T08:40:00.000Z",
                    }),
                  ),
              );
            }),
          ),
      });
    const step = "a number asked for twice, a step at POST /v1/auth/code: ";
    const honest = await run(false);
    expect(honest.findings.filter((finding) => finding.check !== "coverage")).toEqual([]);
    expect(only(honest.findings, "coverage")).toEqual(
      ACTIVE_ROLES.map(
        (role) =>
          `requestSignInCode as ${role}, a number asked for twice, a step at GET /v1/debug: isn't a route of the contract's`,
      ),
    );
    const leaky = [...(await run(true)).findings];
    const atStep = (ending: string) =>
      only(leaky, "sentinel").filter((line) => line.includes(step) && line.endsWith(ending));
    expect(atStep("a code planted mid-request is in the body")).toHaveLength(ACTIVE_ROLES.length);
    expect(atStep("the cell's number is in the body")).toHaveLength(ACTIVE_ROLES.length);
    const inAnswer = only(leaky, "sentinel").filter((line) => !line.includes("a step at"));
    expect(inAnswer.filter((line) => line.endsWith("a code planted mid-request is in the body"))).toHaveLength(
      ACTIVE_ROLES.length,
    );
  });

  it("catches a cell that expects UNAUTHENTICATED of a public operation", async () => {
    const row: Row = {
      operationId: "getHealth",
      states: [
        {
          name: "the database answers",
          database: "answers",
          cells: {
            ...everyRole({ status: 200, audience: "everyone" }),
            guest: { status: 401, code: "UNAUTHENTICATED", audience: "everyone" },
          },
        },
      ],
    };
    const found = await findings(health, [row]);
    expect(only(found, "cell")).toContain(
      "getHealth as guest, the database answers: expects UNAUTHENTICATED of a public operation",
    );
  });

  it("catches a planted value the run's searches left in the database (T68)", async () => {
    const run = async (...words: string[]) => {
      const build = () => Promise.resolve({ ...syntheticApp(health), kept: () => Promise.resolve(words) });
      return only((await runMatrix({ matrix: [HEALTH_ROW], world, build })).findings, "kept");
    };
    expect(await run("ventilateur sur pied")).toEqual([]);
    expect(await run("ventilateur sur pied", world.ownerName.toLowerCase())).toEqual([
      "a search that found nothing: holds the owning buyer's name",
    ]);
  });

  it("catches a path id in a log line", async () => {
    const found = await findings(
      (app) => {
        health(app);
        app.get<{ Params: { variant_id: string } }>("/v1/catalog/variants/:variant_id", (request, reply) => {
          request.log.info({ route: `/v1/catalog/variants/${request.params.variant_id}` }, "answered");
          return errorAnswer(reply, 404, "NOT_FOUND");
        });
      },
      [HEALTH_ROW, HIDDEN_ROW],
    );
    const logged = only(found, "log");
    expect(logged.some((line) => line.endsWith("carries the path's variant_id (hidden from the caller)"))).toBe(true);
    expect(logged.some((line) => line.endsWith("carries a guessed id"))).toBe(true);
    expect(logged.some((line) => line.endsWith("carries a malformed id"))).toBe(true);
  });

  it("catches a row with ids whose malformed ids would go unprobed: no state where the database answers", async () => {
    const unprobed: Row = {
      operationId: "getVariant",
      states: [
        {
          name: "the database is down",
          database: "unreachable",
          params: (w) => ({ variant_id: (w as typeof world).hidden }),
          cells: everyRole({ status: 404, code: "NOT_FOUND", audience: "everyone" }),
        },
      ],
    };
    const found = await findings(
      (app) => {
        health(app);
        app.get("/v1/catalog/variants/:variant_id", (_request, reply) => errorAnswer(reply, 404, "NOT_FOUND"));
      },
      [HEALTH_ROW, unprobed],
    );
    expect(only(found, "cell")).toContain(
      "getVariant: has ids in its path but no state where the database answers, so its malformed ids go unprobed",
    );
  });

  it("catches a malformed id that's echoed back", async () => {
    const found = await findings(
      (app) => {
        health(app);
        app.get<{ Params: { variant_id: string } }>("/v1/catalog/variants/:variant_id", (request, reply) =>
          errorAnswer(reply, 404, "NOT_FOUND", `Aucun produit ${request.params.variant_id}.`),
        );
      },
      [HEALTH_ROW, HIDDEN_ROW],
    );
    expect(only(found, "t7").filter((line) => line.endsWith("echoes the id")).length).toBeGreaterThan(0);
  });
});

describe("the world's numbers", () => {
  it("never draws one twice in a run, so no two cells share a number's sign-in limits", () => {
    const drawn = Array.from({ length: 3000 }, () => phoneSentinel("a drawn number").e164);
    expect(new Set(drawn).size).toBe(drawn.length);
    for (const phone of drawn) expect(phone).toMatch(/^\+22600\d{6}$/u);
  });

  it("draws a part's numbers from its own share of the range, so worlds side by side never take one number", () => {
    drawNumbersFrom(2, 4);
    try {
      for (let draw = 0; draw < 1000; draw += 1) {
        const local = Number(phoneSentinel("a drawn number").e164.slice(-6));
        expect(local).toBeGreaterThanOrEqual(500_000);
        expect(local).toBeLessThan(750_000);
      }
      expect(() => {
        drawNumbersFrom(4, 4);
      }).toThrow();
      expect(() => {
        drawNumbersFrom(0, 0);
      }).toThrow();
    } finally {
      drawNumbersFrom(0, 1);
    }
  });

  it("never end in a planted code, nor is a code ever a number's last six digits (a guard for whole numbers in answers)", () => {
    const endings = new Set<string>();
    const codes = new Set<string>();
    for (let draw = 0; draw < 3000; draw += 1) {
      endings.add(phoneSentinel("a drawn number").e164.slice(-6));
      codes.add(plantedCode());
    }
    expect([...codes].filter((code) => endings.has(code))).toEqual([]);
  });
  it("never hold a code that a list's cursor holds in its date, which every page of that moment then seemed to leak", () => {
    // From a day before now to a day after, as a cursor writes an instant: in microseconds.
    const cursors = Array.from({ length: 2 * 864 }, (_, step) => `${String(Date.now() + (step - 864) * 100_000)}000`);
    const codes = Array.from({ length: 3000 }, plantedCode);
    expect(codes.filter((code) => cursors.some((cursor) => cursor.slice(0, 8).includes(code)))).toEqual([]);
  });
});

describe("the fake Storage's signed addresses", () => {
  it("end in letters q to z alone, so none holds a planted name, code, number or amount by chance", async () => {
    const storage = fakeStorage();
    const object = { bytes: new Uint8Array(), contentType: "image/jpeg", cacheControl: "" };
    storage.objects.set("private/photo", object);
    for (let signed = 0; signed < 500; signed += 1) {
      const read = (await storage.signReads("private", ["photo"], 60)).get("photo") ?? "";
      const upload = await storage.signUpload("private", `pending/${String(signed)}`);
      for (const url of [read, upload]) expect(new URL(url).searchParams.get("token")).toMatch(/^[q-z]{48}$/u);
    }
  });
});

describe("the world's amounts", () => {
  it("come from a part's own share, so no world's budget or price equals another's, holds it or sits in it", () => {
    const drawn: string[][] = [];
    try {
      for (const part of PARTS.keys()) {
        drawNumbersFrom(part, PARTS.length);
        const amounts: string[] = [];
        for (let draw = 0; draw < 400; draw += 1) {
          amounts.push(
            String(amountSentinel("a drawn budget", []).amount),
            String(priceSentinel("a drawn price", []).amount),
            String(priceSentinel("a drawn price above every budget", [], true).amount),
          );
        }
        for (const amount of amounts) expect(amount).toMatch(/^(?:[1-9])?[1-5]{8}$/u);
        drawn.push(amounts);
      }
    } finally {
      drawNumbersFrom(0, 1);
    }
    // Two amounts that are equal, or one inside the other, share a run of eight digits of 1 to 5. The runs are
    // compared, not the amounts: these three parts are one process here, which never draws one amount twice.
    const runs = drawn.map(
      (amounts) =>
        new Set(
          amounts.flatMap((digits) => [digits.slice(0, 8), digits.slice(-8)]).filter((run) => /^[1-5]{8}$/u.test(run)),
        ),
    );
    for (const [part, own] of runs.entries()) {
      for (const other of runs.slice(part + 1)) expect([...own].filter((run) => other.has(run))).toEqual([]);
    }
  });
});

describe("a sum of two planted amounts", () => {
  /** What's drawn beside another, when the first tries make the sums `made`. */
  const beside = (...made: string[]) => {
    const sums = made.map(Number);
    return drawnBeside(
      () => ({ amount: sums.shift() ?? 0 }),
      (amount) => amount,
    ).amount;
  };
  it("holds no number or code planted before it, which an answer then seemed to leak by chance", () => {
    for (let draw = 0; draw < 100; draw += 1) {
      const local = phoneSentinel("a drawn number").e164.slice(-8);
      const [first, last] = [`6${local}`, `31${local}`];
      const code = plantedCode();
      const [inside, end] = [`1${code}23`, `512${code}`];
      const free = 111_111_111 + draw;
      expect(beside(first, last, inside, end, String(free))).toBe(free);
    }
  });
  it("is in none drawn after it", () => {
    drawNumbersFrom(7, 100);
    try {
      // Half of this share's ten thousand numbers, each in a sum.
      const held = new Set<string>();
      for (let ending = 70_000; ending < 80_000; ending += 2) {
        const local = `00${String(ending).padStart(6, "0")}`;
        if (beside(`6${local}`, "0") > 0) held.add(local);
      }
      expect(held.size).toBeGreaterThan(4_000);
      for (let draw = 0; draw < 200; draw += 1)
        expect(held.has(phoneSentinel("a drawn number").e164.slice(-8))).toBe(false);
      // And nearly one in sixteen of every code: those that start with 66, but where the sum would hold a code drawn before.
      const codes = new Set<string>();
      for (let ending = 0; ending < 10_000; ending += 1) {
        const code = `66${String(ending).padStart(4, "0")}`;
        if (beside(`1${code}23`, "0") > 0) codes.add(code);
      }
      expect(codes.size).toBeGreaterThan(9_000);
      for (let draw = 0; draw < 200; draw += 1) expect(codes.has(plantedCode())).toBe(false);
    } finally {
      drawNumbersFrom(0, 1);
    }
  });
  it("nor in an amount it's told of, as those the server adds up and keeps", () => {
    const kept = (code: string): number => Number(`1${code}23`);
    // Every code that starts with 77, but one: it's the only one of them that can still be drawn.
    const codes = Array.from({ length: 10_000 }, (_, ending) => `77${String(ending).padStart(4, "0")}`);
    keepApartFrom(codes.slice(1).map(kept));
    const drawn = Array.from({ length: 400 }, plantedCode).filter((code) => code.startsWith("77"));
    expect(drawn.filter((code) => code !== codes[0])).toEqual([]);
  });
  it("nor in what a shop's sum becomes once an amount of its own has joined it or left it", () => {
    expect(movedBy([500_000_000, 0], [188_912_345])).toEqual([688_912_345, 311_087_655, 188_912_345, 188_912_345]);
    // Every code that starts with 88, but the first, is in its own sum only once the amount has moved.
    const codes = Array.from({ length: 10_000 }, (_, ending) => `88${String(ending).padStart(4, "0")}`);
    const before = codes.slice(1).map((code) => Number(`3${code}00`) - 88_000_000);
    expect(before.filter((sum, at) => String(sum).includes(codes[at + 1] ?? ""))).toEqual([]);
    keepApartFrom(movedBy(before, [88_000_000]));
    const drawn = Array.from({ length: 400 }, plantedCode).filter((code) => code.startsWith("88"));
    expect(drawn.filter((code) => code !== codes[0])).toEqual([]);
  });
  it("is found at once, whatever the first of the two is, in each part's share", () => {
    try {
      let draws = 0;
      for (const part of PARTS.keys()) {
        drawNumbersFrom(part, PARTS.length);
        const drawn = (above: boolean) => () => {
          draws += 1;
          return priceSentinel("a drawn price", [], above);
        };
        for (const first of [611_111_111, 911_111_111, 655_555_555, 955_555_555]) {
          drawnBeside(drawn(false), (amount) => first - amount);
          drawnBeside(drawn(true), (amount) => first + amount);
        }
      }
      expect(draws).toBeLessThan(50);
    } finally {
      drawNumbersFrom(0, 1);
    }
  });
});

describe("a part with no amount to draw", () => {
  it("says so instead of drawing for ever", () => {
    drawNumbersFrom(4, 7);
    try {
      expect(() => amountSentinel("a drawn budget", [])).toThrow("no amount left to draw in share 4 of 7");
    } finally {
      drawNumbersFrom(0, 1);
    }
  });
});

describe("the world's ids and names", () => {
  it("hold letters only after their prefix, so no planted code or number sits inside one", () => {
    for (let draw = 0; draw < 2000; draw += 1) expect(random("zon")).toMatch(/^zon_[a-p]{24}$/u);
  });
});

describe("Fastify's route listing and the contract's paths", () => {
  it("reads a child that adds a segment, or the rest of its parent's last one, and refuses any other line", () => {
    const tree = [
      "├── /v1/health (GET)",
      "├── /v1/me (GET, PATCH)",
      "│   ├── /zones (PUT)",
      "│   └── rchants (POST)",
      "│       └── /:merchant_id (GET, PATCH)",
      "└── /v1/branches/:branch_id (GET)",
    ].join("\n");
    expect(routesOf(tree)).toEqual([
      "GET /v1/health",
      "GET /v1/me",
      "PATCH /v1/me",
      "PUT /v1/me/zones",
      "POST /v1/merchants",
      "GET /v1/merchants/:merchant_id",
      "PATCH /v1/merchants/:merchant_id",
      "GET /v1/branches/:branch_id",
    ]);
    expect(() => routesOf("└──  /v1/health (GET)")).toThrow(/another shape/u);
  });

  it("matches a step's path to the contract's, an id in each parameter and no more", () => {
    expect(pathMatches("/v1/merchants/{merchant_id}/branches", "/v1/merchants/mer_a/branches")).toBe(true);
    expect(pathMatches("/v1/merchants/{merchant_id}/branches", "/v1/merchants/mer_a/branches?x=1")).toBe(true);
    expect(pathMatches("/v1/merchants/{merchant_id}", "/v1/merchants/mer_a/branches")).toBe(false);
    expect(pathMatches("/v1/merchants/{merchant_id}", "/v1/merchants/")).toBe(false);
    expect(pathMatches("/v1/me", "/v1/me")).toBe(true);
    expect(pathMatches("/v1/me", "/v1/mex")).toBe(false);
  });

  it("takes the most literal of the operations a step's path matches, as the router does", () => {
    const operations = [
      { id: "byId", method: "GET", path: "/v1/things/{thing_id}" },
      { id: "mine", method: "GET", path: "/v1/things/me" },
      { id: "change", method: "PATCH", path: "/v1/things/{thing_id}" },
    ];
    expect(operationAt(operations, "GET", "/v1/things/me")?.id).toBe("mine");
    expect(operationAt(operations, "GET", "/v1/things/thg_a")?.id).toBe("byId");
    expect(operationAt(operations, "PATCH", "/v1/things/me")?.id).toBe("change");
    expect(operationAt(operations, "DELETE", "/v1/things/me")).toBeUndefined();
  });
});
