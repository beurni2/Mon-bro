// The leak scanner's teeth (docs/plans/stage-0-schema.md, "Its teeth"): a test app answers the
// health check with one planted fault at a time, and the check named for the fault catches it.
import { hostname } from "node:os";
import { messageOf } from "@monbro/contracts";
import type { FastifyInstance, FastifyReply } from "fastify";
import { describe, expect, it } from "vitest";
import { runMatrix } from "./harness.ts";
import { ACTIVE_ROLES, everyRole, type Row } from "./matrix.ts";
import { documentOperations } from "./operations.ts";
import {
  foundIn,
  normalized,
  scanAnswer,
  scanLogs,
  SCANNER_WHITELISTS,
  type Check,
  type Finding,
  type Whitelists,
} from "./scanner.ts";
import { errorAnswer, fakeWorld, syntheticApp } from "./synthetic.ts";
import type { Sentinel } from "./world.ts";

const ROW: Row = {
  operationId: "getHealth",
  states: [
    { name: "the database answers", database: "answers", cells: everyRole({ status: 200, audience: "everyone" }) },
  ],
};
const OK = { status: "ok", server_time: "2026-12-02T08:40:00.000Z" };
const world = fakeWorld();
const NNBSP = "\u202f";

function json(reply: FastifyReply, body: unknown): FastifyReply {
  return reply.type("application/json; charset=utf-8").send(JSON.stringify(body));
}

async function findings(plant: (app: FastifyInstance) => void, whitelists?: Whitelists): Promise<Finding[]> {
  const report = await runMatrix({
    matrix: [ROW],
    world,
    build: () => Promise.resolve(syntheticApp(plant)),
    ...(whitelists ? { whitelists } : {}),
  });
  return [...report.findings];
}

function checks(found: readonly Finding[]): Check[] {
  return [...new Set(found.map((finding) => finding.check))].sort();
}

function details(found: readonly Finding[], check: Check): string[] {
  return [...new Set(found.filter((finding) => finding.check === check).map((finding) => finding.detail))];
}

describe("the leak scanner", () => {
  it("passes a health check that answers as the contract says", async () => {
    expect(await findings((app) => app.get("/v1/health", (_request, reply) => json(reply, OK)))).toEqual([]);
  });

  it("reads support's Studio answers as Studio's, less S01's AI spending line (FQ98) and everything of a payment, a refund, a payout or a difference (S09 to S12) or its corrections but the sale a case is about (S07), a proof's file, and who may bear what a case is about (FQ127)", () => {
    const { studio, "studio.support": support } = SCANNER_WHITELISTS;
    const LESS: Readonly<Record<string, readonly string[]>> = {
      StudioOverview: ["ai_spending", "finance", "late_since"],
      StudioProof: ["url", "url_expires_at"],
      StudioCaseMoney: ["correction_options", "options_wait_for", "corrections"],
      StudioSupportCaseSummary: ["correction_waits"],
    };
    const OF_PAYMENTS = [
      ...["StudioServiceHealth", "LateWork"],
      ...["StudioFinanceWork", "StudioPaymentToCheckPage", "StudioPaymentToCheck", "StudioPaymentSearchResult"],
      ...["StudioPaymentFound", "StudioPaymentCheck", "StudioPayment", "StudioPayment.check", "PartnerWord"],
      ...["MoneyEvent", "StudioRefundPage", "StudioRefundSummary", "StudioRefund", "StudioRefundCheck"],
      ...["StudioPayment.case", "StudioPayment.recovery_case", "StudioRefund.case", "StudioPayout.case"],
      ...["StudioPayoutPage", "StudioPayoutSummary", "StudioPayout", "StudioPayoutSale", "StudioBranchMoney"],
      ...["StudioPayoutCheck", "StudioHeldSalePage", "StudioHeldSale", "StudioHold", "StudioHold.followed_in"],
      ...["StudioPayoutSendingPreview", "StudioPayoutLeftOut", "StudioPayoutSending"],
      ...["StudioMoneyHealth", "StudioMoneyHealth.oldest_unresolved_payment", "StudioMoneyHealth.oldest_open_refund"],
      ...["StudioMoneyHealth.oldest_unsettled_payout", "StudioMoneyHealth.oldest_open_difference"],
      ...["StudioPayment.difference", "StudioRefund.difference", "StudioPayout.difference"],
      "StudioPayout.last_refused",
      ...[
        "StudioStatementPage",
        "StudioStatementPage.unread_days",
        "StudioStatementSummary",
        "StudioStatement",
        "StatementSide",
      ],
      ...["StudioDifferencePage", "StudioDifferenceSummary", "StudioDifferenceSummary.blocks", "StudioDifference"],
      ...["StudioDifference.blocks", "StudioDifference.payment", "StudioDifference.refund"],
      ...["StudioDifference.payout", "DifferenceSide", "DifferenceOurSide", "DifferenceEvent"],
      ...["StudioDifferenceCheck", "StudioCorrection", "CorrectionOption", "CorrectionWait", "CorrectionEffect"],
      ...["CorrectionOrder", "CorrectionEffect.frees"],
    ];
    expect(Object.keys(support).sort()).toEqual(Object.keys(studio).sort());
    for (const [schema, fields] of Object.entries(studio))
      expect(support[schema], schema).toEqual(
        OF_PAYMENTS.includes(schema) ? [] : fields.filter((field) => !(LESS[schema] ?? []).includes(field)),
      );
    for (const [schema, less] of Object.entries(LESS))
      expect(studio[schema], schema).toEqual(expect.arrayContaining([...less]));
    for (const schema of OF_PAYMENTS) expect(studio[schema], schema).not.toEqual([]);
  });

  it("catches a field the contract allows but the audience's whitelist doesn't list", async () => {
    const narrow = { ...SCANNER_WHITELISTS, everyone: { ...SCANNER_WHITELISTS.everyone, Health: ["status"] } };
    const found = await findings((app) => app.get("/v1/health", (_request, reply) => json(reply, OK)), narrow);
    expect(checks(found)).toEqual(["whitelist"]);
    expect(details(found, "whitelist")).toEqual(["$.server_time isn't on everyone's whitelist for Health"]);
  });

  it("catches a field the contract doesn't name, and the number it carries", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) => json(reply, { ...OK, phone: world.ownerPhone })),
    );
    expect(checks(found)).toEqual(["sentinel", "shape", "whitelist"]);
    expect(details(found, "shape")).toContain("$.phone isn't in the contract");
    expect(details(found, "whitelist")).toEqual(["$.phone isn't on everyone's whitelist for Health"]);
    expect(details(found, "sentinel")).toEqual(["the owning buyer's number is in the body"]);
  });

  it("catches a sentinel in a body, for the roles that may not see it only", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) =>
        errorAnswer(reply, 422, "INVALID_REQUEST", `Bonjour ${world.ownerName}`),
      ),
    );
    const sentinel = found.filter((finding) => finding.check === "sentinel");
    expect(sentinel.map((finding) => finding.where)).toEqual(
      ACTIVE_ROLES.filter((role) => role !== "buyer.owner").map((role) => `getHealth as ${role}, the database answers`),
    );
    expect(details(found, "sentinel")).toEqual(["the owning buyer's name is in the body"]);
  });

  it("lets a further reader see a sentinel only in its own operations, and catches it elsewhere", async () => {
    const narrower = {
      ...world.sentinels[0],
      label: "a name the other buyer reads in getHealth alone",
      visibleTo: [],
      alsoTo: { roles: ["buyer.other"], onlyIn: ["getHealth"] },
    };
    const elsewhere = {
      ...narrower,
      label: "a name the other buyer reads in getMe alone",
      alsoTo: { roles: ["buyer.other"], onlyIn: ["getMe"] },
    };
    const app = () =>
      Promise.resolve(
        syntheticApp((made) =>
          made.get("/v1/health", (_request, reply) =>
            errorAnswer(reply, 422, "INVALID_REQUEST", `Bonjour ${world.ownerName}`),
          ),
        ),
      );
    const allowed = await runMatrix({
      matrix: [ROW],
      world: { ...world, sentinels: [narrower as Sentinel] },
      build: app,
    });
    expect(allowed.findings.filter((finding) => finding.check === "sentinel").map((finding) => finding.where)).toEqual(
      ACTIVE_ROLES.filter((role) => role !== "buyer.other").map((role) => `getHealth as ${role}, the database answers`),
    );
    const refused = await runMatrix({
      matrix: [ROW],
      world: { ...world, sentinels: [elsewhere as Sentinel] },
      build: app,
    });
    expect(refused.findings.filter((finding) => finding.check === "sentinel").map((finding) => finding.where)).toEqual(
      ACTIVE_ROLES.map((role) => `getHealth as ${role}, the database answers`),
    );
  });

  it("catches a sentinel in an operation its readers are kept from, for all but the one reader named there", async () => {
    // As an operator's name in Studio's overview: others read it elsewhere, and there its own operator alone.
    const own = {
      ...world.sentinels[0],
      label: "a name the owning buyer reads anywhere but in getHealth",
      visibleTo: ["buyer.owner", "buyer.other"],
      exceptIn: ["getHealth"],
      alsoTo: { roles: ["buyer.other"], onlyIn: ["getHealth"] },
    };
    const report = async (sentinel: object) =>
      runMatrix({
        matrix: [ROW],
        world: { ...world, sentinels: [sentinel as Sentinel] },
        build: () =>
          Promise.resolve(
            syntheticApp((app) =>
              app.get("/v1/health", (_request, reply) =>
                errorAnswer(reply, 422, "INVALID_REQUEST", `Bonjour ${world.ownerName}`),
              ),
            ),
          ),
      });
    const caught = async (sentinel: object) =>
      (await report(sentinel)).findings.filter((finding) => finding.check === "sentinel").map((one) => one.where);
    const but = (...roles: string[]) =>
      ACTIVE_ROLES.filter((role) => !roles.includes(role)).map((role) => `getHealth as ${role}, the database answers`);
    expect(await caught(own)).toEqual(but("buyer.other"));
    expect(await caught({ ...own, exceptIn: ["getMe"] })).toEqual(but("buyer.owner", "buyer.other"));
  });

  it("catches a sentinel its readers see only in other operations' answers, for every role", async () => {
    const elsewhere = { ...world.sentinels[0], label: "a name for getMe alone", onlyIn: ["getMe"] };
    const report = await runMatrix({
      matrix: [ROW],
      world: { ...world, sentinels: [elsewhere as Sentinel] },
      build: () =>
        Promise.resolve(
          syntheticApp((app) =>
            app.get("/v1/health", (_request, reply) =>
              errorAnswer(reply, 422, "INVALID_REQUEST", `Bonjour ${world.ownerName}`),
            ),
          ),
        ),
    });
    const sentinel = report.findings.filter((finding) => finding.check === "sentinel");
    expect(sentinel.map((finding) => finding.where)).toEqual(
      ACTIVE_ROLES.map((role) => `getHealth as ${role}, the database answers`),
    );
    expect(details(report.findings, "sentinel")).toEqual(["a name for getMe alone is in the body"]);
  });

  it("catches a sentinel in a header, even one the API's answers have", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) =>
        json(reply.header("x-request-id", `req_${world.ownerPhone.slice(1)}`), OK),
      ),
    );
    expect(checks(found)).toEqual(["sentinel"]);
    expect(details(found, "sentinel")).toEqual(["the owning buyer's number is in the x-request-id header"]);
  });

  it("catches a 429 without Retry-After, or with one that isn't the body's wait", async () => {
    const limited = (reply: FastifyReply, wait: number) =>
      reply
        .code(429)
        .type("application/json; charset=utf-8")
        .send(
          JSON.stringify({
            code: "RATE_LIMITED",
            message: messageOf("RATE_LIMITED"),
            request_id: reply.request.id,
            retry_after_seconds: wait,
          }),
        );
    const missing = await findings((app) => app.get("/v1/health", (_request, reply) => limited(reply, 60)));
    expect(details(missing, "shape")).toEqual(["a 429 without Retry-After"]);
    const differs = await findings((app) =>
      app.get("/v1/health", (_request, reply) => limited(reply.header("retry-after", "30"), 60)),
    );
    expect(details(differs, "shape")).toEqual(["Retry-After 30 isn't the body's retry_after_seconds 60"]);
    const same = await findings((app) =>
      app.get("/v1/health", (_request, reply) => limited(reply.header("retry-after", "60"), 60)),
    );
    expect(details(same, "shape")).toEqual([]);
  });

  it("catches a header the API's answers don't have, whatever it carries, and Retry-After off a 429", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) =>
        json(reply.header("x-debug", "nothing secret").header("retry-after", "30"), OK),
      ),
    );
    expect(checks(found)).toEqual(["shape"]);
    expect(details(found, "shape")).toEqual([
      "the x-debug header isn't one the API's answers have",
      "Retry-After on a 200: the contract gives it only with RATE_LIMITED",
    ]);
  });

  it("catches an answer without no-store, a status the operation doesn't declare, and a body off its schema", async () => {
    const cases: [string, (app: FastifyInstance) => void, string][] = [
      [
        "no-store",
        (app) => app.get("/v1/health", (_r, reply) => json(reply.header("cache-control", "public, max-age=60"), OK)),
        "Cache-Control",
      ],
      [
        "status",
        (app) => app.get("/v1/health", (_r, reply) => errorAnswer(reply, 404, "NOT_FOUND")),
        "status 404 isn't one getHealth declares",
      ],
      [
        "schema",
        (app) => app.get("/v1/health", (_r, reply) => json(reply, { ...OK, status: "ko" })),
        "the body doesn't match getHealth's answer",
      ],
      [
        "no body",
        (app) => app.get("/v1/health", (_r, reply) => json(reply.code(503), {})),
        "status 503 has no body in the contract",
      ],
      [
        "code",
        (app) => app.get("/v1/health", (_r, reply) => errorAnswer(reply, 422, "CODE_INVALID")),
        '"CODE_INVALID" isn\'t a code getHealth declares under 422',
      ],
    ];
    for (const [name, plant, want] of cases) {
      const found = await findings(plant);
      expect(
        details(found, "shape").some((detail) => detail.startsWith(want)),
        `${name}: ${JSON.stringify(found)}`,
      ).toBe(true);
    }
  });

  it("catches a phone number, a token, a sentinel and a field the API's lines don't have, in a log line", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (request, reply) => {
        request.log.info({ caller: "+226 00 11 22 33" }, "a number nobody planted");
        request.log.info({ authorization: `Bearer ${world.ownerToken}` }, "a header");
        request.log.info({ who: world.ownerName }, "a name");
        request.log.info({ url: request.url, err: { message: "duplicate key" } }, "answered");
        return json(reply, OK);
      }),
    );
    expect(checks(found)).toEqual(["log"]);
    const logged = details(found, "log");
    expect(logged.filter((detail) => detail.startsWith("carries a phone number")).length).toBeGreaterThan(0);
    expect(logged).toContain("carries a bearer token");
    expect(logged).toContain("carries the owning buyer's token");
    expect(logged).toContain("carries the owning buyer's name");
    expect(logged).toContain("carries the request's query");
    for (const field of ["caller", "authorization", "who", "url", "err"]) {
      expect(logged).toContain(`has a field ${field}, which the API's log lines don't have`);
    }
    expect(logged).toContain("has msg not as the API writes it");
  });

  it("catches the fake Storage's address out of place: in a body, in a header, in a log line (T14, T57)", async () => {
    const signed = "https://storage.invalid/storage/v1/object/upload/sign/monbro-private/pending/upl_x?token=abc";
    const inBody = await findings((app) =>
      app.get("/v1/health", (_request, reply) => json(reply, { ...OK, status: signed })),
    );
    const outside = (where: string) =>
      [
        "the fake Storage's address",
        "a signed URL's token",
        "a private object's path",
        "the private bucket's name",
      ].map((mark) => `${mark} is in the ${where}`);
    expect(details(inBody, "storage")).toEqual(outside("body, outside a signed URL's own field"));
    const inHeader = await findings((app) =>
      app.get("/v1/health", (_request, reply) => json(reply.header("x-request-id", signed), OK)),
    );
    expect(details(inHeader, "storage")).toEqual(outside("x-request-id header"));
    // Each mark alone, as a body would carry it: a path, a token, the bucket, however written.
    for (const [value, mark] of [
      ["checked/upl_AbCdEfGhIjKlMnOpQrStUv", "a private object's path"],
      ["small%2Fupl_AbCdEfGhIjKlMnOpQrStUv", "a private object's path"],
      ["Pending%2Fupl_AbCdEfGhIjKlMnOpQrStUv", "a private object's path"],
      ["https://example.test/x?token=abc", "a signed URL's token"],
      ["monbro_private", "the private bucket's name"],
    ] as const) {
      const alone = await findings((app) =>
        app.get("/v1/health", (_request, reply) => json(reply, { ...OK, status: value })),
      );
      expect(details(alone, "storage"), value).toEqual([`${mark} is in the body, outside a signed URL's own field`]);
    }
    const logged = await findings((app) =>
      app.get("/v1/health", (request, reply) => {
        request.log.info({ route: signed }, "answered");
        request.log.info({ route: "/v1/x?token=abc" }, "answered");
        request.log.info({ route: "/v1/pending/upl_AbCdEfGhIjKlMnOpQrStUv" }, "answered");
        return json(reply, OK);
      }),
    );
    // The three lines, in every role's cell.
    expect(
      logged.filter((finding) => finding.detail === "carries a signed Storage URL or an object's place"),
    ).toHaveLength(3 * ACTIVE_ROLES.length);
  });

  it("finds no storage mark in an upload's status words", async () => {
    for (const status of ["pending", "processing", "ready", "rejected", "checked"]) {
      const answer = await findings((app) =>
        app.get("/v1/health", (_request, reply) => json(reply, { ...OK, status })),
      );
      expect(details(answer, "storage"), status).toEqual([]);
    }
  });

  it("lets a signed upload URL through only at createUpload's upload_url, for its caller, of its own upload", () => {
    const op = documentOperations().find((each) => each.id === "createUpload");
    if (!op) throw new Error("no createUpload in the document");
    const url = "https://storage.invalid/storage/v1/object/upload/sign/monbro-private/pending/upl_x?token=abc";
    const ticket = {
      upload_id: "upl_x",
      upload_url: url,
      headers: [{ name: "Content-Type", value: "image/jpeg" }],
      expires_at: "2026-12-02T10:38:00.000Z",
      server_time: "2026-12-02T08:40:00.000Z",
    };
    const answer = (body: unknown) => ({
      where: "createUpload as staff.owner",
      role: "staff.owner" as const,
      status: 201,
      headers: { "cache-control": "private, no-store", "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
    });
    const storage = (found: Finding[]) => found.filter((finding) => finding.check === "storage");
    expect(scanAnswer(answer(ticket), op, "self", [])).toEqual([]);
    // Another upload's URL where this one's belongs.
    expect(
      storage(scanAnswer(answer({ ...ticket, upload_id: `upl_${"a".repeat(22)}` }), op, "self", [])),
    ).toContainEqual({
      check: "storage",
      where: "createUpload as staff.owner",
      detail: "$.upload_url is a signed upload URL of another object than its own",
    });
    // To another audience, or anywhere but its field: each of the URL's four marks is found.
    expect(storage(scanAnswer(answer(ticket), op, "owner", []))).toHaveLength(4);
    const moved = { ...ticket, headers: [{ name: "Content-Type", value: url }] };
    expect(storage(scanAnswer(answer(moved), op, "self", []))).toHaveLength(4);
    // A read URL where the upload URL belongs: the wrong kind.
    const read = "https://storage.invalid/storage/v1/object/sign/monbro-private/checked/upl_x?token=abc";
    expect(storage(scanAnswer(answer({ ...ticket, upload_url: read }), op, "self", []))).toEqual([
      { check: "storage", where: "createUpload as staff.owner", detail: "$.upload_url isn't a signed upload URL" },
      ...[
        "the fake Storage's address",
        "a signed URL's token",
        "a private object's path",
        "the private bucket's name",
      ].map((mark) => ({
        check: "storage",
        where: "createUpload as staff.owner",
        detail: `${mark} is in the body, outside a signed URL's own field`,
      })),
    ]);
  });

  it("lets a signed read URL through only at a photo's url, for whoever reads it there, and a document's at its read URL", () => {
    const op = (id: string) => {
      const found = documentOperations().find((each) => each.id === id);
      if (!found) throw new Error(`no ${id} in the document`);
      return found;
    };
    const read = (id: string) =>
      `https://storage.invalid/storage/v1/object/sign/monbro-private/checked/${id}?token=abc`;
    const photo = { id: "upl_photo", url: read("upl_photo"), width: 1200, height: 900 };
    const branch = {
      id: "brn_x",
      merchant_id: "mer_x",
      name: "Boutique",
      locality: { id: "loc_x", name: "Ouagadougou" },
      zone: { id: "zon_x", name: "Gounghin" },
      address: "Rue 12",
      hours: [],
      photos: [photo],
      version: 1,
    };
    const answer = (where: string, body: unknown, status = 200, params?: Record<string, string>) => ({
      where,
      role: "staff.owner" as const,
      status,
      headers: { "cache-control": "private, no-store", "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
      ...(params === undefined ? {} : { params }),
    });
    const storage = (found: Finding[]) => found.filter((finding) => finding.check === "storage").map((f) => f.detail);
    expect(storage(scanAnswer(answer("getBranch", branch), op("getBranch"), "branch", []))).toEqual([]);
    // The same answer to another audience, the URL in another field, or an upload URL in its place.
    expect(storage(scanAnswer(answer("getBranch", branch), op("getBranch"), "owner", []))).toHaveLength(4);
    expect(
      storage(
        scanAnswer(answer("getBranch", { ...branch, landmark: read("upl_photo") }), op("getBranch"), "branch", []),
      ),
    ).toHaveLength(4);
    const upload = "https://storage.invalid/storage/v1/object/upload/sign/monbro-private/pending/upl_photo?token=abc";
    expect(
      storage(
        scanAnswer(
          answer("getBranch", { ...branch, photos: [{ ...photo, url: upload }] }),
          op("getBranch"),
          "branch",
          [],
        ),
      ),
    ).toContain("$.photos[0].url isn't a signed read URL");
    // Another photo's URL in this photo's place, or a document's.
    expect(
      storage(
        scanAnswer(
          answer("getBranch", { ...branch, photos: [{ ...photo, url: read("upl_other") }] }),
          op("getBranch"),
          "branch",
          [],
        ),
      ),
    ).toContain("$.photos[0].url is a signed read URL of another object than its own");
    expect(
      storage(
        scanAnswer(
          answer("getBranch", {
            ...branch,
            photos: [{ ...photo, url: `${read("upl_photo")}&download=upl_photo.pdf` }],
          }),
          op("getBranch"),
          "branch",
          [],
        ),
      ),
    ).toContain("$.photos[0].url isn't a signed read URL");
    // The dossier's photos likewise, each by its own id.
    const dossier = { branches: [{ ...branch, photos: [photo, { ...photo, id: "upl_two", url: read("upl_photo") }] }] };
    expect(
      storage(scanAnswer(answer("getStudioVerification", dossier), op("getStudioVerification"), "studio", [])),
    ).toContain("$.branches[0].photos[1].url is a signed read URL of another object than its own");
    expect(
      storage(
        scanAnswer(answer("getStudioVerification", { branches: [branch] }), op("getStudioVerification"), "studio", []),
      ),
    ).toEqual([]);
    // A shop's page likewise, one level down: each branch beside its team and products.
    const shop = (photos: readonly unknown[]) =>
      answer("getStudioShop", { branches: [{ branch: { ...branch, photos } }] });
    expect(
      storage(
        scanAnswer(shop([{ ...photo, id: "upl_two", url: read("upl_photo") }]), op("getStudioShop"), "studio", []),
      ),
    ).toContain("$.branches[0].branch.photos[0].url is a signed read URL of another object than its own");
    expect(storage(scanAnswer(shop([photo]), op("getStudioShop"), "studio", []))).toEqual([]);
    // A pending object's path read, or a URL elsewhere than the fake's: not a read URL.
    for (const url of [
      "https://storage.invalid/storage/v1/object/sign/monbro-private/pending/upl_photo?token=abc",
      "https://elsewhere.test/storage/v1/object/sign/monbro-private/checked/upl_photo?token=abc",
      `${read("upl_photo")}&download=upl_photo.jpg`,
    ]) {
      expect(
        storage(
          scanAnswer(answer("getBranch", { ...branch, photos: [{ ...photo, url }] }), op("getBranch"), "branch", []),
        ),
        url,
      ).toContain("$.photos[0].url isn't a signed read URL");
    }
    // A document's read URL carries its download name, its own id; a photo's form isn't one.
    const document = (url: string) => ({
      url,
      expires_at: "2026-12-02T08:44:30.000Z",
      server_time: "2026-12-02T08:40:00.000Z",
    });
    const reading = op("createDocumentReadUrl");
    const named = `${read("upl_doc")}&download=upl_doc.pdf`;
    const asked = { document_id: "upl_doc" };
    const readAt = (url: string, params: Record<string, string> | null = asked) =>
      storage(
        scanAnswer(answer("createDocumentReadUrl", document(url), 200, params ?? undefined), reading, "studio", []),
      );
    expect(readAt(named)).toEqual([]);
    for (const url of [
      read("upl_doc"),
      `${read("upl_doc")}&download=upl_other.pdf`,
      `${read("upl_doc")}&download=upl_doc.html`,
    ]) {
      expect(readAt(url), url).toContain("$.url isn't a signed document URL");
    }
    // Another document's URL than the one the path names, or with no path to compare.
    for (const params of [{ document_id: "upl_other" }, null]) {
      expect(readAt(named, params)).toContain("$.url is a signed document URL of another object than its own");
    }
    // An error answer carries no URL anywhere.
    expect(
      storage(
        scanAnswer(
          answer("getBranch", { code: "NOT_FOUND", message: "x", request_id: "req_x", param: read("upl_x") }, 404),
          op("getBranch"),
          "branch",
          [],
        ),
      ),
    ).toHaveLength(4);
  });

  it("lets a private photo's small copy through only at its own place, of its own photo (T14, T52)", () => {
    const op = documentOperations().find((each) => each.id === "getLead");
    if (!op) throw new Error("no getLead in the document");
    const signed = (copy: string, id: string) =>
      `https://storage.invalid/storage/v1/object/sign/monbro-private/${copy}/${id}?token=abc`;
    const photo = {
      id: "upl_photo",
      url: signed("checked", "upl_photo"),
      small_url: signed("small", "upl_photo"),
      url_expires_at: "2026-12-02T09:39:30.000Z",
    };
    const storage = (fields: Record<string, unknown>, audience: "lead" | "branch" = "lead") =>
      details(
        scanAnswer(
          {
            where: "a request, to a shop",
            role: "staff.owner",
            status: 200,
            headers: { "cache-control": "private, no-store", "content-type": "application/json; charset=utf-8" },
            body: JSON.stringify({ photos: [{ ...photo, ...fields }] }),
          },
          op,
          audience,
          [],
        ),
        "storage",
      );
    expect(storage({})).toEqual([]);
    expect(storage({ url: photo.small_url })).toContain("$.photos[0].url isn't a signed read URL");
    expect(storage({ small_url: signed("small", "upl_other") })).toContain(
      "$.photos[0].small_url is a signed small URL of another object than its own",
    );
    expect(storage({ small_url: signed("pending", "upl_photo") })).toContain(
      "$.photos[0].small_url isn't a signed small URL",
    );
    expect(storage({ note: photo.small_url }).length).toBeGreaterThan(0);
    expect(storage({}, "branch").length).toBeGreaterThan(0);
  });

  it("lets a proof's file through at its place, a PDF as a document, and never to support (S07; T14; FQ37)", () => {
    const op = documentOperations().find((each) => each.id === "getStudioSupportCase");
    if (!op) throw new Error("no getStudioSupportCase in the document");
    const read = (id: string) =>
      `https://storage.invalid/storage/v1/object/sign/monbro-private/checked/${id}?token=abc`;
    const found = (role: "studio.support" | "studio.finance" | "studio.admin", type: string, url: string) => {
      const proofs = [{ id: "upl_proof", content_type: type, url, added_at: "2026-12-02T08:40:00.000Z" }];
      const headers = { "cache-control": "private, no-store", "content-type": "application/json; charset=utf-8" };
      const answer = { where: "a case", role, status: 200, headers, body: JSON.stringify({ proofs }) };
      const audience = role === "studio.support" ? "studio.support" : "studio";
      return [
        ...details(scanAnswer(answer, op, "studio", []), "storage"),
        ...details(scanAnswer(answer, op, audience, []), "whitelist"),
      ];
    };
    const pdf = `${read("upl_proof")}&download=upl_proof.pdf`;
    for (const role of ["studio.finance", "studio.admin"] as const) {
      expect(found(role, "application/pdf", pdf), role).toEqual([]);
      expect(found(role, "image/jpeg", read("upl_proof")), role).toEqual([]);
    }
    expect(found("studio.support", "application/pdf", pdf)).toEqual([
      "$.proofs[0].url isn't on studio.support's whitelist for StudioProof",
    ]);
    // A PDF shown in a page, a photo saved as a document, or another proof's file.
    expect(found("studio.admin", "application/pdf", read("upl_proof"))).toContain(
      "$.proofs[0].url isn't a signed document URL",
    );
    expect(found("studio.admin", "image/jpeg", pdf)).toContain("$.proofs[0].url isn't a signed read URL");
    expect(found("studio.admin", "image/jpeg", read("upl_other"))).toContain(
      "$.proofs[0].url is a signed read URL of another object than its own",
    );
  });

  it("lets a public square through only in an image's sizes, of its own image, at its own side (ADR-046)", () => {
    const op = (id: string) => {
      const found = documentOperations().find((each) => each.id === id);
      if (!found) throw new Error(`no ${id} in the document`);
      return found;
    };
    const square = (id: string, side: number, made = 1) =>
      `https://storage.invalid/storage/v1/object/public/monbro-public/catalog/${id}/${String(made)}/${String(side)}.jpg`;
    const sizesOf = (id: string) => [160, 320, 640, 1200].map((width) => ({ width, url: square(id, width) }));
    const image = (id: string) => ({ id, kind: "representative", alt_text: "Riz parfumé", sizes: sizesOf(id) });
    const card = {
      kind: "family",
      id: "cat_family",
      title: "Riz parfumé",
      image: image("img_family"),
      variants: [{ id: "cat_variant", title: "Riz parfumé 5 kg", image: image("img_variant") }],
    };
    const answer = (where: string, body: unknown) => ({
      where,
      role: "guest" as const,
      status: 200,
      headers: { "cache-control": "no-store", "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(body),
    });
    const storage = (where: string, body: unknown, audience: string) =>
      scanAnswer(answer(where, body), op(where), audience, [])
        .filter((finding) => finding.check === "storage")
        .map((finding) => finding.detail);
    expect(storage("getCatalogEntry", card, "everyone")).toEqual([]);
    expect(storage("searchCatalog", { items: [card], next_cursor: null }, "everyone")).toEqual([]);
    expect(storage("getStudioCatalogImage", image("img_family"), "studio")).toEqual([]);
    // Another image's square in this image's sizes, the variant's in the family's, or a later number's
    // of another image.
    const swapped = { ...card, image: { ...card.image, sizes: sizesOf("img_variant") } };
    expect(storage("getCatalogEntry", swapped, "everyone")).toContain(
      "$.image.sizes[0].url is a signed square URL of another object than its own",
    );
    const [first, second, ...rest] = sizesOf("img_family");
    if (first === undefined || second === undefined) throw new Error("four sizes");
    // A square at another side than its width says.
    const sideways = { ...card, image: { ...card.image, sizes: [first, { ...second, url: first.url }, ...rest] } };
    expect(storage("getCatalogEntry", sideways, "everyone")).toContain(
      "$.image.sizes[1].url is a square of another side than its own",
    );
    // A private path, or a signed URL, where a square goes.
    for (const url of [
      "https://storage.invalid/storage/v1/object/sign/monbro-private/checked/upl_x?token=abc",
      "https://storage.invalid/storage/v1/object/public/monbro-public/catalog/img_family/0/160.jpg",
      "https://storage.invalid/storage/v1/object/public/monbro-public/catalog/img_family/1/200.jpg",
    ]) {
      const off = { ...card, image: { ...card.image, sizes: [{ width: 160, url }] } };
      expect(storage("getCatalogEntry", off, "everyone"), url).toContain(
        "$.image.sizes[0].url isn't a signed square URL",
      );
    }
    // A square anywhere else in the card, or in an answer that has no place for one.
    expect(
      storage("getCatalogEntry", { ...card, title: square("img_family", 160) }, "everyone").length,
    ).toBeGreaterThan(0);
    expect(storage("getCatalogEntry", card, "studio").length).toBeGreaterThan(0);
    // An original's read URL: the image's own upload's, as the matrix names it beside the path's image.
    const original = (upload: string) => ({
      url: `https://storage.invalid/storage/v1/object/sign/monbro-private/checked/${upload}?token=abc`,
      expires_at: "2026-12-02T08:44:30.000Z",
      server_time: "2026-12-02T08:40:00.000Z",
    });
    const readUrl = (upload: string, params: Record<string, string>) =>
      scanAnswer(
        { ...answer("createCatalogImageReadUrl", original(upload)), role: "studio.admin" as const, params },
        op("createCatalogImageReadUrl"),
        "studio",
        [],
      )
        .filter((finding) => finding.check === "storage")
        .map((finding) => finding.detail);
    expect(readUrl("upl_own", { image_id: "img_x", upload_id: "upl_own" })).toEqual([]);
    expect(readUrl("upl_document", { image_id: "img_x", upload_id: "upl_own" })).toContain(
      "$.url is a signed read URL of another object than its own",
    );
    expect(readUrl("upl_own", { image_id: "img_x" })).toContain(
      "$.url is a signed read URL of another object than its own",
    );
    expect(storage("getHealth", { status: "ok", note: square("img_family", 160) }, "everyone").length).toBeGreaterThan(
      0,
    );
  });

  it("finds a number however it's written, each form on its own", () => {
    const line = (value: string) =>
      JSON.stringify({ level: 30, reqId: "req_AbCdEfGhIjKlMnOpQrStUv", msg: "answered", route: value });
    for (const written of [
      "+22600112233",
      "+226 00 11 22 33",
      "+226-00-11-22-33",
      "0022600112233",
      "00112233",
      "00 11 22 33",
      "00.11.22.33",
      "00-11-22-33",
    ]) {
      const found = scanLogs([line(written)], []);
      expect(
        found.some((finding) => finding.detail.startsWith("carries a phone number")),
        written,
      ).toBe(true);
    }
  });

  it("finds a sentinel spaced as French copy writes it, or percent-encoded, in a body or a header", async () => {
    const local = world.ownerPhone.slice(4);
    const spaced = `+226${NNBSP}${local.slice(0, 2)}${NNBSP}${local.slice(2, 4)}${NNBSP}${local.slice(4, 6)}${NNBSP}${local.slice(6)}`;
    const found = await findings((app) =>
      app.get("/v1/health", (_request, reply) =>
        errorAnswer(
          reply.header("x-who", encodeURIComponent(world.ownerName.toUpperCase())),
          422,
          "INVALID_REQUEST",
          `Appel au ${spaced}`,
        ),
      ),
    );
    expect(details(found, "sentinel")).toEqual([
      "the owning buyer's name is in the x-who header",
      "the owning buyer's number is in the body",
    ]);
  });

  it("catches an answer that echoes what the request carried: a cookie, a user agent, a client's request id", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (request, reply) =>
        json(
          reply.header(
            "x-echo",
            `${request.headers.cookie ?? ""} ${request.headers["user-agent"] ?? ""} ${String(request.headers["x-request-id"])}`,
          ),
          OK,
        ),
      ),
    );
    expect(details(found, "sentinel")).toEqual([
      "the request's cookie is in the x-echo header",
      "the request's user agent is in the x-echo header",
      "the client's own request id is in the x-echo header",
    ]);
  });

  it("catches a value hidden under pino's own field names, repeated or not the process's own", async () => {
    const found = await findings((app) =>
      app.get("/v1/health", (request, reply) => {
        request.log.info({ hostname: world.ownerPhone, pid: 22_600_123_456 }, "answered");
        return json(reply, OK);
      }),
    );
    const logged = details(found, "log");
    expect(logged).toContain("repeats the field hostname, and only the last one is read");
    expect(logged).toContain("repeats the field pid, and only the last one is read");
    expect(logged).toContain("has hostname not as the API writes it");
    expect(logged).toContain("has pid not as the API writes it");
    const forged = JSON.stringify({ level: 30, time: 22_600_123_456, pid: process.pid, hostname: hostname() });
    expect(scanLogs([forged], world.sentinels).map((finding) => finding.detail)).toEqual([
      "has time not as the API writes it",
    ]);
  });

  it("doesn't take pino's time, an id's digits or a duration for a phone number", () => {
    const line = JSON.stringify({
      level: 30,
      time: Date.now(),
      pid: process.pid,
      hostname: hostname(),
      reqId: "req_00123456AbCdEfGhIjKlMn",
      route: "/v1/health",
      status: 200,
      ms: 12,
      msg: "answered",
    });
    expect(scanLogs([line], world.sentinels)).toEqual([]);
    expect(scanLogs(["not json"], world.sentinels)).toEqual([
      { check: "log", where: "log line 1", detail: "isn't JSON" },
    ]);
  });

  it("says which field of a log line holds a planted value, never the value", () => {
    const line = { level: 30, time: Date.now(), pid: process.pid, hostname: hostname(), msg: "answered", ms: 12 };
    const code: Sentinel = { label: "a code", forms: ["875309"], visibleTo: [] };
    const written = JSON.stringify({ ...line, reqId: "req_a-875309bCdEfGhIjKlMnO", route: "/v1/health" });
    expect(scanLogs([written], [code])).toEqual([
      { check: "log", where: "log line 1 (reqId)", detail: "carries a code" },
    ]);
    const both = JSON.stringify({ ...line, reqId: "req_a-875309bCdEfGhIjKlMnO", route: "/v1/875309" });
    expect(scanLogs([both], [code]).map((finding) => finding.where)).toEqual(["log line 1 (reqId, route)"]);
  });

  it("finds a sentinel exactly where reading each of its forms in the text would, in the sentinels' order", () => {
    // A seeded generator over a small alphabet, the texts made partly of the sentinels' own forms, so
    // forms overlap, repeat, sit at the text's start and end, run past it, or are shorter than the
    // index's prefix, empty included; and each round brings new sentinels.
    let seed = 20_261_213;
    const next = (below: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return Math.floor(seed / 65_536) % below;
    };
    const letters = (longest: number) =>
      Array.from({ length: next(longest + 1) }, () => ["a", "a", "b", "1", "A", ".", "%41", " "][next(8)] ?? "").join(
        "",
      );
    let longFound = 0;
    let atTheEnd = 0;
    for (let round = 0; round < 400; round += 1) {
      const sentinels: Sentinel[] = Array.from({ length: 1 + next(12) }, (_, at) => ({
        label: `sentinel ${String(round)}.${String(at)}`,
        forms: Array.from({ length: 1 + next(3) }, () => letters(14)),
        visibleTo: [],
      }));
      const forms = sentinels.flatMap((sentinel) => sentinel.forms.map(normalized));
      for (let probe = 0; probe < 20; probe += 1) {
        const pieces = Array.from({ length: next(6) }, () =>
          next(2) === 0 ? letters(8) : (forms[next(forms.length)] ?? ""),
        );
        const flat = normalized(pieces.join(""));
        const expected = sentinels.filter((sentinel) => sentinel.forms.some((form) => flat.includes(normalized(form))));
        expect(foundIn(flat, sentinels), flat).toEqual(expected);
        // The forms the index files by their prefix: found somewhere, and found ending the text.
        longFound += forms.filter((form) => form.length >= 6 && flat.includes(form)).length;
        atTheEnd += forms.filter((form) => form.length >= 6 && flat.endsWith(form)).length;
      }
    }
    expect(longFound).toBeGreaterThan(1_000);
    expect(atTheEnd).toBeGreaterThan(100);
  });

  it("refuses a form added to a sentinel once it's been scanned, rather than leaving it unscanned", () => {
    const forms = ["firstvalue123"];
    const sentinel: Sentinel = { label: "a sentinel scanned once", forms, visibleTo: [] };
    expect(foundIn(normalized("… firstvalue123 …"), [sentinel])).toEqual([sentinel]);
    expect(() => forms.push("secondvalue456")).toThrow(TypeError);
    expect(foundIn(normalized("… secondvalue456 …"), [sentinel])).toEqual([]);
  });
});
