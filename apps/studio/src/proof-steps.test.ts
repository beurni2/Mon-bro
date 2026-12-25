// S07 / Joindre une preuve on Studio's server, with the API client and the viewer's roles replaced
// (app/(studio)/assistance/dossiers/[id]/preuve/steps.ts): the file's door and its check, and the proof itself, at the
// version read under one key per case, version, file and note, the doubt kept until its own key answers, each
// refusal the contract allows (T6, T7, T14, T15, T54); and what the browser sends back, checked before it's used.
import { StudioProofUpload, StudioProofUploadCreate } from "@monbro/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  attachProof,
  attachStateOf,
  PROOF_DOOR,
  readFile,
  type AttachOutcome,
  type AttachState,
  type Proof,
} from "../app/(studio)/assistance/dossiers/[id]/preuve/steps.ts";
import { askTicket } from "../app/(studio)/upload-steps.ts";
import { call, type ApiResult } from "./api.ts";
import { contractExample } from "./contract-examples.ts";
import { PROOF_TYPES, REJECTIONS } from "./proof.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const attached = contractExample("addStudioCaseProofs", "attached") as Readonly<Record<string, unknown>>;
const uploadAt = (name: string) => contractExample("getStudioProofUpload", name) as Readonly<Record<string, unknown>>;
const CASE = String(attached["id"]);
const UPLOAD = String(uploadAt("ready")["id"]);
const WITH = { token: "tok", mock: undefined };
const PROOF: Proof = { to: "case", recordId: CASE, version: 3, uploadId: UPLOAD, note: "  La réponse du partenaire. " };

const took = (data: unknown, status = 201): ApiResult<unknown> => ({ ok: true, status, data });
const unreachable: ApiResult<never> = { ok: false, kind: "unreachable" };
const refusal = (status: number, code: string, more: object = {}): ApiResult<never> => ({
  ok: false,
  kind: "error",
  status,
  error: { code, message: "refused", request_id: `req_${code.toLowerCase()}`, ...more } as never,
});
const answer = (...results: ApiResult<unknown>[]) => {
  for (const result of results) called.mockResolvedValueOnce(result);
};
const sent = (index = 0) => called.mock.calls[index]?.[1];
const stateIn = (outcome: AttachOutcome): AttachState => {
  if (outcome.kind === "ended") throw new Error("the session ended");
  return outcome.state;
};
const enumOf = (schema: unknown) => (schema as { readonly enum: readonly string[] }).enum;
const propertyOf = (schema: unknown, name: string) =>
  (schema as { readonly properties: Readonly<Record<string, unknown>> }).properties[name];

beforeEach(() => {
  called.mockReset();
});

describe("the file", () => {
  it("is of the contract's types, and refused for its reasons", () => {
    expect([...PROOF_TYPES].sort()).toEqual([...enumOf(propertyOf(StudioProofUploadCreate, "content_type"))].sort());
    expect([...REJECTIONS].sort()).toEqual([...enumOf(propertyOf(StudioProofUpload, "rejection"))].sort());
  });

  it("has its own door: a ticket for a private proof, kept only under the storage origin (T15)", async () => {
    const STORAGE = "https://storage.monbro.test";
    const url = `${STORAGE}/storage/v1/object/upload/sign/monbro-private/pending/upl_proof_1?token=t`;
    const ticket = contractExample("createStudioProofUpload", "issued") as Readonly<Record<string, unknown>>;
    const facts = { type: "application/pdf", size: 48_213, sha256: "a".repeat(64) };
    answer(took({ ...ticket, upload_url: url }), took(ticket));
    expect(await askTicket(PROOF_DOOR, {}, facts, "tok", undefined, STORAGE)).toMatchObject({
      kind: "ticket",
      ticket: { id: "upl_proof_1", url },
    });
    expect(called.mock.calls[0]?.[0]).toBe("createStudioProofUpload");
    expect(sent()).toMatchObject({
      path: "/v1/studio/proof-uploads",
      body: { content_type: "application/pdf", byte_size: 48_213 },
    });
    // The mock's own storage isn't the project's: nothing is sent there.
    expect(await askTicket(PROOF_DOOR, {}, facts, "tok", undefined, STORAGE)).toMatchObject({ kind: "mismatch" });
  });

  it("can be attached once the worker has checked it, and says why it can't be", async () => {
    answer(took(uploadAt("ready"), 200), took(uploadAt("checking"), 200), took(uploadAt("refused"), 200));
    expect(await readFile(UPLOAD, WITH)).toEqual({ kind: "ready" });
    expect(sent()).toMatchObject({ method: "get", path: `/v1/studio/proof-uploads/${UPLOAD}` });
    expect(await readFile(UPLOAD, WITH)).toEqual({ kind: "waiting" });
    expect(await readFile(UPLOAD, WITH)).toEqual({ kind: "rejected", rejection: "type" });
    // Not arrived yet; another one's answer, or one it can't read, says nothing.
    answer(
      took({ ...uploadAt("ready"), status: "pending" }, 200),
      took({ ...uploadAt("ready"), id: "upl_other" }, 200),
    );
    expect(await readFile(UPLOAD, WITH)).toEqual({ kind: "waiting" });
    expect(await readFile(UPLOAD, WITH)).toEqual({ kind: "unknown" });
    answer(unreachable, refusal(404, "NOT_FOUND"), refusal(429, "RATE_LIMITED"), refusal(401, "UNAUTHENTICATED"));
    expect(await readFile(UPLOAD, WITH)).toEqual({ kind: "unknown" });
    expect(await readFile(UPLOAD, WITH)).toEqual({ kind: "lost" });
    expect(await readFile(UPLOAD, WITH)).toEqual({ kind: "refused", reference: "req_rate_limited" });
    expect(await readFile(UPLOAD, WITH)).toEqual({ kind: "ended" });
    answer(refusal(403, "FORBIDDEN"));
    expect(await readFile(UPLOAD, WITH)).toMatchObject({ kind: "forbidden", roles: ["support"] });
  });
});

describe("the proof", () => {
  it("goes to its case with its note, at the version read, under a key", async () => {
    answer(took(attached));
    const outcome = await attachProof({}, PROOF, WITH);
    expect(outcome.kind).toBe("done");
    expect(called.mock.calls[0]?.[0]).toBe("addStudioCaseProofs");
    expect(sent()).toMatchObject({
      method: "post",
      path: `/v1/studio/support-cases/${CASE}/proofs`,
      body: { proof_upload_ids: [UPLOAD], note: "La réponse du partenaire." },
      ifMatch: 3,
      idempotencyKey: stateIn(outcome).command?.key,
    });
  });

  it("goes to a difference the same way, and takes only that difference's receipt (S12)", async () => {
    const difference = contractExample("addStudioDifferenceProofs", "attached") as Readonly<Record<string, unknown>>;
    const proof: Proof = { ...PROOF, to: "difference", recordId: String(difference["id"]) };
    answer(took(difference), took(attached), took({ ...difference, id: "dif_autre" }));
    expect((await attachProof({}, proof, WITH)).kind).toBe("done");
    expect(called.mock.calls[0]?.[0]).toBe("addStudioDifferenceProofs");
    expect(sent()).toMatchObject({
      method: "post",
      path: `/v1/studio/differences/${proof.recordId}/proofs`,
      body: { proof_upload_ids: [UPLOAD], note: "La réponse du partenaire." },
      ifMatch: 3,
    });
    expect((await attachProof({}, proof, WITH)).kind).toBe("maybe");
    expect((await attachProof({}, proof, WITH)).kind).toBe("maybe");
  });

  it("isn't sent without a note", async () => {
    expect((await attachProof({}, { ...PROOF, note: "  " }, WITH)).kind).toBe("note");
    expect((await attachProof({}, { ...PROOF, note: "a".repeat(1001) }, WITH)).kind).toBe("note");
    expect(called).not.toHaveBeenCalled();
  });

  it("is attached once whatever is lost: the same press keeps its key, and other words stay in doubt (T54)", async () => {
    answer(unreachable, took(attached), refusal(409, "VERSION_CONFLICT"));
    const lost = await attachProof({}, PROOF, WITH);
    expect(lost.kind).toBe("maybe");
    expect(stateIn(lost).unanswered).toBe(sent()?.idempotencyKey);
    const again = await attachProof(stateIn(lost), PROOF, WITH);
    expect(again.kind).toBe("done");
    expect(sent(1)?.idempotencyKey).toBe(sent()?.idempotencyKey);
    expect(stateIn(again).unanswered).toBeUndefined();
    const other = await attachProof(stateIn(lost), { ...PROOF, note: "Autre texte." }, WITH);
    expect(other.kind).toBe("changed");
    expect(sent(2)?.idempotencyKey).not.toBe(sent()?.idempotencyKey);
    expect(stateIn(other).unanswered).toBe(sent()?.idempotencyKey);
  });

  it("takes only this case's receipt for an answer", async () => {
    answer(took({ ...attached, id: "cas_autre" }), took({}));
    expect((await attachProof({}, PROOF, WITH)).kind).toBe("maybe");
    expect((await attachProof({}, PROOF, WITH)).kind).toBe("maybe");
  });

  it("gives each refusal of the contract its own end", async () => {
    const ends = async (result: ApiResult<never>) => {
      answer(result);
      const outcome = await attachProof({}, PROOF, WITH);
      return outcome.kind;
    };
    expect(await ends(refusal(404, "NOT_FOUND"))).toBe("gone");
    expect(await ends(refusal(404, "NOT_FOUND", { param: "proof_upload_ids" }))).toBe("lost");
    expect(await ends(refusal(409, "MEDIA_NOT_READY"))).toBe("waiting");
    expect(await ends(refusal(409, "STATE_CONFLICT"))).toBe("refused");
    expect(await ends(refusal(422, "INVALID_REQUEST", { param: "note" }))).toBe("note");
    expect(await ends(refusal(422, "INVALID_REQUEST"))).toBe("refused");
    expect(await ends(refusal(403, "FORBIDDEN"))).toBe("forbidden");
    expect(await ends(refusal(401, "UNAUTHENTICATED"))).toBe("ended");
  });

  it("checks the state the browser sends back", () => {
    const command = { key: "0b8e5a0e-6f0c-4f43-9d0c-3c8a1f6f2a11", sentFor: null };
    expect(attachStateOf({ command, unanswered: "*", other: 1 })).toEqual({ command, unanswered: "*" });
    expect(attachStateOf({ command: { key: "x" } })).toEqual({});
    expect(attachStateOf("non")).toEqual({});
  });
});
