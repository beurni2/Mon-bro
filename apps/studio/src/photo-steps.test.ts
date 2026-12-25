// S02 / Photothèque's steps on Studio's server, with the API client and the viewer's roles replaced:
// the upload's ticket (app/(studio)/catalogue/photos/nouvelle/steps.ts: one key per file kept across
// retries, the replay after the file arrived, nothing asked or sent without the storage origin or to
// a URL elsewhere; T15, T54) and an image's decision (app/(studio)/catalogue/photos/[id]/steps.ts:
// If-Match the version read, one key per image, version and body, the doubt kept until its own key
// answers, each refusal the contract allows; T54, T71), and the state the browser sends back,
// checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  decide,
  stateOf,
  UNSENT,
  versionOf,
  type DecisionOutcome,
  type DecisionState,
  type Result,
} from "../app/(studio)/catalogue/photos/[id]/steps.ts";
import { PHOTO_DOOR } from "../app/(studio)/catalogue/photos/nouvelle/steps.ts";
import { askTicket, uploadStateOf, type TicketOutcome, type UploadState } from "../app/(studio)/upload-steps.ts";
import { call, type ApiResult } from "./api.ts";
import { CONTENT_TYPES, type DecisionTyped } from "./photos.ts";
import { factsOf, type FileFacts } from "./upload.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const STORAGE = "https://storage.monbro.test";
const UPLOAD_URL = `${STORAGE}/storage/v1/object/upload/sign/monbro-private/pending/upl_new?token=t`;

const ok = (data: unknown, status = 201): ApiResult<never> => ({ ok: true, status, data: data as never });
const refusal = (status: number, code: string, param?: string): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: {
    code,
    message: "refused",
    request_id: `req_${code.toLowerCase()}`,
    ...(param === undefined ? {} : { param }),
  } as never,
});
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };
const sentWith = (index = 0) => called.mock.calls[index]?.[1];

beforeEach(() => {
  called.mockReset();
});

describe("the upload's ticket", () => {
  const JPEG: FileFacts = { type: "image/jpeg", size: 482_113, sha256: "a".repeat(64) };
  const ticket = (contentType = "image/jpeg", url = UPLOAD_URL) => ({
    image_id: "img_new",
    upload: {
      upload_id: "upl_new",
      upload_url: url,
      headers: [
        { name: "Content-Type", value: contentType },
        { name: "Cache-Control", value: "no-store" },
      ],
      expires_at: "2026-12-02T08:50:00Z",
      server_time: "2026-12-02T08:40:00Z",
    },
  });
  const ask = (from: UploadState, facts = JPEG, storage: string | null = STORAGE): Promise<TicketOutcome> =>
    askTicket(PHOTO_DOOR, from, facts, "tok", undefined, storage);
  const stateIn = (outcome: TicketOutcome): UploadState => {
    if (outcome.kind === "ended") throw new Error("the session ended");
    return outcome.state;
  };

  it("asks with the file's type and exact size under a new key, and keeps the ticket for the page", async () => {
    called.mockResolvedValueOnce(ok(ticket()));
    const outcome = await ask({});
    expect(called.mock.calls[0]?.[0]).toBe("createStudioCatalogUpload");
    expect(sentWith()).toMatchObject({
      method: "post",
      path: "/v1/studio/catalog-images",
      body: { content_type: "image/jpeg", byte_size: 482_113 },
      token: "tok",
    });
    expect(sentWith()?.idempotencyKey).toMatch(UUID);
    expect(outcome).toMatchObject({
      kind: "ticket",
      state: { made: "img_new", command: { key: sentWith()?.idempotencyKey } },
      ticket: { id: "img_new", url: UPLOAD_URL },
    });
  });

  it("asks again under the same key for the same file, and gets the same image with a fresh URL", async () => {
    called.mockResolvedValueOnce(ok(ticket())).mockResolvedValueOnce(ok(ticket()));
    const first = stateIn(await ask({}));
    await ask(first);
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
  });

  it("takes a new key for another file, and forgets the image the last one made", async () => {
    called.mockResolvedValueOnce(ok(ticket())).mockResolvedValueOnce(unreachable);
    const first = stateIn(await ask({}));
    const second = await ask(first, { ...JPEG, sha256: "b".repeat(64) });
    expect(sentWith(1)?.idempotencyKey).not.toBe(sentWith(0)?.idempotencyKey);
    // The new file's send got no answer: it stays in doubt, under its own key.
    expect(second).toEqual({
      kind: "unknown",
      state: { command: stateIn(second).command, unanswered: sentWith(1)?.idempotencyKey },
    });
  });

  it("keeps a send that got no answer in doubt through another file's refusal, which settles nothing of it", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(422, "INVALID_REQUEST"));
    const lost = stateIn(await ask({}));
    expect(lost.unanswered).toBe(sentWith(0)?.idempotencyKey);
    const refused = await ask(lost, { ...JPEG, sha256: "b".repeat(64) });
    expect(refused).toMatchObject({ kind: "refused", state: { unanswered: sentWith(0)?.idempotencyKey } });
    expect(sentWith(1)?.idempotencyKey).not.toBe(sentWith(0)?.idempotencyKey);
  });

  it("is settled by its own key's answer, and puts a first send throttled in no doubt", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(422, "INVALID_REQUEST"));
    const lost = stateIn(await ask({}));
    expect(stateIn(await ask(lost))).not.toHaveProperty("unanswered");
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(stateIn(await ask({}))).not.toHaveProperty("unanswered");
  });

  it("sends under the page's own key, unsent yet, so a send whose answer never came back to the page goes again under it", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(ok(ticket()));
    const page: UploadState = { command: { key: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", sentFor: null } };
    // Studio's own answer was lost: the page still holds the state it had, and sends it again.
    await ask(page);
    await ask(page);
    expect(sentWith(0)?.idempotencyKey).toBe(page.command?.key);
    expect(sentWith(1)?.idempotencyKey).toBe(page.command?.key);
  });

  it("keeps the key after no answer, so the retry makes no second image", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(ok(ticket()));
    const lost = await ask({});
    expect(lost.kind).toBe("unknown");
    await ask(stateIn(lost));
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
  });

  it("goes to the image once its file arrived (STATE_CONFLICT on the same key)", async () => {
    called.mockResolvedValueOnce(ok(ticket())).mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const first = stateIn(await ask({}));
    expect(await ask(first)).toMatchObject({ kind: "arrived", made: "img_new" });
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(await ask({})).toMatchObject({ kind: "arrived", made: null });
  });

  it("asks nothing without the storage origin", async () => {
    expect(await ask({}, JPEG, null)).toEqual({ kind: "unconfigured", state: {} });
    expect(called).not.toHaveBeenCalled();
  });

  it("sends nothing to a URL elsewhere, or one declaring another type (T15)", async () => {
    called.mockResolvedValueOnce(ok(ticket("image/jpeg", "https://storage.example.invalid/upload/sign/x?token=mock")));
    // The image was made: the page names it, and says nothing was sent rather than a missing setting.
    expect(await ask({})).toMatchObject({ kind: "mismatch", made: "img_new" });
    called.mockResolvedValueOnce(ok(ticket("image/png")));
    const outcome = await ask({});
    expect(outcome).toMatchObject({ kind: "mismatch", made: "img_new" });
    // The image made is known, so a retry under the same key names it.
    expect(stateIn(outcome).made).toBe("img_new");
  });

  it("says the API's refusal of the file at the file, and each other refusal", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "content_type"));
    expect(await ask({})).toMatchObject({ kind: "file", problem: "type" });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "byte_size"));
    expect(await ask({})).toMatchObject({ kind: "file", problem: "size" });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(await ask({})).toMatchObject({ kind: "forbidden", roles: ["support"], reference: "req_forbidden" });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await ask({})).toEqual({ kind: "ended" });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "Idempotency-Key"));
    expect(await ask({})).toMatchObject({ kind: "refused", reference: "req_invalid_request" });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    // A new key is the way out; the conflicting one stays in doubt, since the API keeps a key only
    // for a command it made.
    const mismatch = await ask({ command: { key: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", sentFor: null } });
    expect(mismatch).toMatchObject({
      kind: "refused",
      state: { unanswered: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", command: { sentFor: null } },
      reference: "req_idempotency_mismatch",
    });
    expect(stateIn(mismatch).command?.key).toMatch(UUID);
    expect(stateIn(mismatch).command?.key).not.toBe("0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a");
  });

  it("reads the file's facts and the state the browser sent back, refusing what it wouldn't send", () => {
    expect(factsOf({ type: "image/webp", size: 10, sha256: "f".repeat(64) }, CONTENT_TYPES)).toEqual({
      type: "image/webp",
      size: 10,
      sha256: "f".repeat(64),
    });
    for (const value of [
      { type: "image/gif", size: 10, sha256: "f".repeat(64) },
      { type: "image/png", size: 0, sha256: "f".repeat(64) },
      { type: "image/png", size: 10_000_001, sha256: "f".repeat(64) },
      { type: "image/png", size: 1.5, sha256: "f".repeat(64) },
      { type: "image/png", size: 10, sha256: "F".repeat(64) },
      null,
    ]) {
      expect(factsOf(value, CONTENT_TYPES)).toBeNull();
    }
    const command = { key: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", sentFor: null };
    expect(uploadStateOf({ command, made: "img_new" })).toEqual({ command, made: "img_new" });
    expect(uploadStateOf({ command, made: "../x" })).toEqual({ command });
    expect(uploadStateOf({ command: { key: "x" }, made: "img_new" })).toEqual({});
    expect(uploadStateOf("x")).toEqual({});
    expect(uploadStateOf({ command, unanswered: command.key })).toEqual({ command, unanswered: command.key });
    expect(uploadStateOf({ command, unanswered: "*" })).toEqual({ command, unanswered: "*" });
    expect(uploadStateOf({ command, unanswered: "../x" })).toEqual({ command });
  });
});

describe("an image's decision", () => {
  const IMAGE = "img_telesahel_43ts";
  const APPROVE: DecisionTyped = {
    outcome: "approve",
    identity: true,
    kind: "exact",
    variant: "cat_telesahel_43ts",
    rights: "owned",
    source: "Photographie Mon Bro, prise en boutique le 1er décembre 2026",
    alt: "Téléviseur Télésahel 43TS, vu de face",
    reason: "",
  };
  const REJECT: DecisionTyped = { ...APPROVE, outcome: "reject", reason: "Un numéro de téléphone est visible." };
  const run = (from: DecisionState, typed: DecisionTyped, version = 2, image = IMAGE): Promise<DecisionOutcome> =>
    decide(from, image, version, typed, "tok", undefined);
  const stateIn = (outcome: DecisionOutcome): DecisionState => {
    if (outcome.ended) throw new Error("the session ended");
    return outcome.state;
  };
  const resultIn = (outcome: DecisionOutcome): Result | undefined => stateIn(outcome).last?.result;
  const rereads = (outcome: DecisionOutcome): boolean => !outcome.ended && outcome.reread;

  it("approves on the image's path, If-Match its version, with what it shows and its rights", async () => {
    called.mockResolvedValueOnce(ok({}));
    const outcome = await run(UNSENT, APPROVE);
    expect(called.mock.calls[0]?.[0]).toBe("decideCatalogImage");
    expect(sentWith()).toMatchObject({
      method: "post",
      path: "/v1/studio/catalog-images/img_telesahel_43ts/decisions",
      ifMatch: 2,
      token: "tok",
      body: {
        outcome: "approve",
        shows: { kind: "exact", variant_id: "cat_telesahel_43ts" },
        rights_basis: "owned",
        source: APPROVE.source,
        alt_text: APPROVE.alt,
        identity_checked: true,
      },
    });
    expect(sentWith()?.idempotencyKey).toMatch(UUID);
    expect(resultIn(outcome)).toEqual({ kind: "done", outcome: "approve" });
    expect(rereads(outcome)).toBe(true);
  });

  it("refuses with the reason alone", async () => {
    called.mockResolvedValueOnce(ok({}));
    const outcome = await run(UNSENT, REJECT);
    expect(sentWith()?.body).toEqual({ outcome: "reject", reason: "Un numéro de téléphone est visible." });
    expect(resultIn(outcome)).toEqual({ kind: "done", outcome: "reject" });
  });

  it("puts a first decision throttled in no doubt, and keeps one through a throttle", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    expect(stateIn(await run(UNSENT, REJECT)).unanswered).toBeUndefined();
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const first = await run(UNSENT, REJECT);
    const key = sentWith(1)?.idempotencyKey;
    expect(stateIn(await run(stateIn(first), REJECT)).unanswered).toBe(key);
  });

  it("sends nothing while a field is missing, and keeps what was typed", async () => {
    const outcome = await run(UNSENT, { ...APPROVE, identity: false, rights: null });
    expect(called).not.toHaveBeenCalled();
    expect(resultIn(outcome)).toEqual({ kind: "missing", fields: ["identity", "rights"] });
    expect(stateIn(outcome).last?.typed.source).toBe(APPROVE.source);
  });

  it("keeps the key across a retry with nothing changed, and settles the doubt with its answer", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(ok({}));
    const lost = await run(UNSENT, APPROVE);
    expect(resultIn(lost)).toEqual({ kind: "unknown" });
    expect(stateIn(lost).unanswered).toBe(sentWith(0)?.idempotencyKey);
    const settled = await run(stateIn(lost), APPROVE);
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
    expect(stateIn(settled).unanswered).toBeUndefined();
  });

  it("takes a new key for another body or another version, the doubt kept", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const lost = await run(UNSENT, APPROVE);
    const edited = await run(stateIn(lost), { ...APPROVE, alt: "Téléviseur Télésahel 43TS" });
    expect(sentWith(1)?.idempotencyKey).not.toBe(sentWith(0)?.idempotencyKey);
    // The first attempt may be the decision recorded: the conflict says so.
    expect(resultIn(edited)).toEqual({ kind: "conflict", uncertain: true });
    expect(rereads(edited)).toBe(true);
    called.mockResolvedValueOnce(ok({}));
    await run(stateIn(edited), { ...APPROVE, alt: "Téléviseur Télésahel 43TS" }, 3);
    expect(sentWith(2)?.idempotencyKey).not.toBe(sentWith(1)?.idempotencyKey);
    expect(sentWith(2)?.ifMatch).toBe(3);
  });

  it("reads the image again after a conflict, without doubt when none was left", async () => {
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    const moved = await run(UNSENT, APPROVE);
    expect(resultIn(moved)).toEqual({ kind: "conflict", uncertain: false });
    expect(rereads(moved)).toBe(true);
  });

  it("says a refused variant, alt text, source or reason at its field", async () => {
    for (const [param, field] of [
      ["shows", "variant"],
      ["shows.variant_id", "variant"],
      ["alt_text", "alt"],
      ["source", "source"],
      ["reason", "reason"],
      ["rights_basis", "rights"],
    ] as const) {
      called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", param));
      const outcome = await run(UNSENT, APPROVE);
      expect(resultIn(outcome), param).toEqual({
        kind: "missing",
        fields: [field],
        ...(field === "variant" ? { variantRefused: true } : {}),
      });
    }
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "If-Match"));
    expect(resultIn(await run(UNSENT, APPROVE))).toEqual({ kind: "refused", reference: "req_invalid_request" });
  });

  it("ends the step on an image gone or a role refused, and the session on 401", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(resultIn(await run(UNSENT, APPROVE))).toEqual({ kind: "gone" });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(resultIn(await run(UNSENT, APPROVE))).toEqual({
      kind: "forbidden",
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await run(UNSENT, APPROVE)).toEqual({ ended: true });
  });

  it("takes a new key after a key conflict", async () => {
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const outcome = await run(UNSENT, APPROVE);
    expect(resultIn(outcome)).toEqual({ kind: "refused", reference: "req_idempotency_mismatch" });
    expect(stateIn(outcome).command?.key).not.toBe(sentWith()?.idempotencyKey);
    expect(stateIn(outcome).command?.sentFor).toBeNull();
  });

  it("keeps nothing of another image's state", async () => {
    called.mockResolvedValueOnce(unreachable).mockResolvedValueOnce(ok({}));
    const lost = await run(UNSENT, APPROVE);
    await run(stateIn(lost), APPROVE, 2, "img_other");
    expect(sentWith(1)?.idempotencyKey).not.toBe(sentWith(0)?.idempotencyKey);
  });

  it("reads the state and the version the browser sent back, refusing what it wouldn't send", () => {
    const command = { key: "0b7b2d0e-8a51-4e8b-9e3e-2a0c4d6f8b1a", sentFor: null };
    expect(stateOf({ image: IMAGE, command, unanswered: "*", last: { anything: 1 } })).toEqual({
      image: IMAGE,
      command,
      unanswered: "*",
    });
    expect(stateOf({ image: "../x", command })).toEqual(UNSENT);
    expect(stateOf({ image: IMAGE, command: { key: "nope" } })).toEqual(UNSENT);
    expect(versionOf("3")).toBe(3);
    for (const value of ["0", "-1", "1.5", "x", "", "1234567890", null]) expect(versionOf(value)).toBeNull();
  });
});
