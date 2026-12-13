// S02 / Photo retirée's step on Studio's server, with the API client and the viewer's roles replaced
// (app/(studio)/catalogue/photos/[id]/retirer/steps.ts; cat §4.3; ADR-046; T54, T72): If-Match the
// version read, one key per image, version and body, the doubt kept until its own key answers, the
// revocation made read for F27, each refusal the contract allows, and the state the browser sends
// back, checked before it's used.
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  fromForm,
  revoke,
  stateOf,
  unsent,
  versionOf,
  type RevokeOutcome,
  type RevokeState,
} from "../app/(studio)/catalogue/photos/[id]/retirer/steps.ts";
import { call, type ApiResult } from "./api.ts";
import type { RevokeTyped } from "./revocation.ts";

vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const IMAGE = "img_telesahel_43ts";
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

const founder = { user_id: "usr_founder", display_name: "Ben" };
const telesahel = { id: "cat_telesahel_43ts", kind: "variant", title: "Télésahel 43TS" };
const revocation = (id = IMAGE) => ({
  image: {
    id,
    state: "revoked",
    content_type: "image/jpeg",
    kind: "exact",
    exact_for: telesahel,
    rights_basis: "owned",
    source: "Photographie Mon Bro",
    alt_text: "Téléviseur Télésahel 43TS, vu de face",
    used_by: [],
    reason: "Droits de la photographie à vérifier.",
    uploaded_by: founder,
    uploaded_at: "2026-12-02T08:10:00Z",
    decided_by: founder,
    decided_at: "2026-12-02T11:00:00Z",
    version: 4,
  },
  entries: [{ entry: telesahel, now_shows: "placeholder" }],
  revoked_at: "2026-12-02T11:00:00Z",
  server_time: "2026-12-02T11:00:00Z",
});

const TYPED: RevokeTyped = { reason: "Droits de la photographie à vérifier.", replacement: "", confirmed: true };
const START = { view: "form", image: IMAGE } as const;
type Form = Extract<RevokeState, { view: "form" }>;

const send = (from: Form = START, typed: RevokeTyped = TYPED, version = 3): Promise<RevokeOutcome> =>
  revoke(from, version, typed, "tok", undefined);
const stateIn = (outcome: RevokeOutcome): RevokeState => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome.state;
};
const formIn = (outcome: RevokeOutcome): Form => {
  const state = stateIn(outcome);
  if (state.view !== "form") throw new Error(`not the form: ${state.view}`);
  return state;
};

beforeEach(() => {
  called.mockReset();
});

describe("the revocation", () => {
  it("sends nothing when the form lacks a field", async () => {
    const outcome = await send(START, { reason: " ", replacement: "", confirmed: false });
    expect(called).not.toHaveBeenCalled();
    expect(formIn(outcome).last?.result).toEqual({ kind: "missing", fields: ["reason", "confirm"] });
  });

  it("revokes at the version read under a new key, and shows F27 from the answer", async () => {
    called.mockResolvedValueOnce(ok(revocation()));
    const outcome = await send(START, { ...TYPED, replacement: "img_tv_43" });
    const options = sentWith();
    expect(called.mock.calls[0]?.[0]).toBe("revokeCatalogImage");
    expect(options?.method).toBe("post");
    expect(options?.path).toBe(`/v1/studio/catalog-images/${IMAGE}/revocations`);
    expect(options?.ifMatch).toBe(3);
    expect(options?.idempotencyKey).toMatch(UUID);
    expect(options?.body).toEqual({
      reason: "Droits de la photographie à vérifier.",
      replacement_image_id: "img_tv_43",
    });
    const state = stateIn(outcome);
    if (state.view !== "revoked") throw new Error(state.view);
    expect(state.named).toBe("img_tv_43");
    expect(state.at).toMatch(/^2\sdécembre\sà\s11\sh$/u);
    expect(state.revocation?.entries).toEqual([
      {
        entry: { id: "cat_telesahel_43ts", kind: "variant", title: "Télésahel 43TS" },
        nowShows: "placeholder",
        imageId: null,
      },
    ]);
    expect(!outcome.ended && outcome.reread).toBe(false);
  });

  it("shows the revocation made even when Studio can't read its answer", async () => {
    called.mockResolvedValueOnce(ok({ image: { id: IMAGE } }));
    const state = stateIn(await send());
    expect(state).toEqual({ view: "revoked", image: IMAGE, revocation: null, named: null, at: null });
  });

  it("keeps the key for the same image, version and body, and makes a new one when any changes", async () => {
    called.mockResolvedValue(unreachable);
    const first = formIn(await send());
    const key = sentWith(0)?.idempotencyKey;
    await send(first);
    expect(sentWith(1)?.idempotencyKey).toBe(key);
    await send(first, { ...TYPED, reason: "Image inexacte." });
    expect(sentWith(2)?.idempotencyKey).not.toBe(key);
    await send(first, TYPED, 4);
    expect(sentWith(3)?.idempotencyKey).not.toBe(key);
  });

  it("stays in doubt after no answer until its own key answers, and the retry gets the first receipt", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    expect(doubt.last?.result).toEqual({ kind: "unknown" });
    expect(doubt.unanswered).toBe(sentWith(0)?.idempotencyKey);
    expect(doubt.last?.typed).toEqual(TYPED);
    called.mockResolvedValueOnce(ok(revocation()));
    const state = stateIn(await send(doubt));
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
    expect(state.view).toBe("revoked");
  });

  it("reads another image's revocation as no answer: nothing done, still in doubt", async () => {
    called.mockResolvedValueOnce(ok(revocation("img_other")));
    const state = formIn(await send());
    expect(state.last?.result).toEqual({ kind: "unknown" });
    expect(state.unanswered).toBe(sentWith(0)?.idempotencyKey);
  });

  it("ends the form when the image isn't approved now, saying it may be the operator's own after a doubt", async () => {
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    const plain = await send();
    expect(stateIn(plain)).toEqual({ view: "decided", image: IMAGE });
    expect(!plain.ended && plain.reread).toBe(true);
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    called.mockResolvedValueOnce(refusal(409, "STATE_CONFLICT"));
    expect(stateIn(await send(doubt, { ...TYPED, reason: "Autre motif." }))).toEqual({
      view: "decided",
      image: IMAGE,
      uncertain: true,
    });
  });

  it("reads the page again when the image changed, with what was typed kept", async () => {
    called.mockResolvedValueOnce(refusal(409, "VERSION_CONFLICT"));
    const outcome = await send();
    expect(formIn(outcome).last).toEqual({ typed: TYPED, result: { kind: "changed" } });
    expect(!outcome.ended && outcome.reread).toBe(true);
  });

  it("says a refused replacement at its field and reads the replacements again; a refused reason at its own", async () => {
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "replacement_image_id"));
    const outcome = await send(START, { ...TYPED, replacement: "img_ecranor" });
    expect(formIn(outcome).last?.result).toEqual({
      kind: "missing",
      fields: ["replacement"],
      replacementRefused: true,
    });
    expect(!outcome.ended && outcome.reread).toBe(true);
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "reason"));
    expect(formIn(await send()).last?.result).toEqual({ kind: "missing", fields: ["reason"] });
    called.mockResolvedValueOnce(refusal(422, "INVALID_REQUEST", "other"));
    expect(formIn(await send()).last?.result).toEqual({ kind: "refused", reference: "req_invalid_request" });
  });

  it("says the image is gone, shows the refused role, and ends the session on 401", async () => {
    called.mockResolvedValueOnce(refusal(404, "NOT_FOUND"));
    expect(formIn(await send()).last?.result).toEqual({ kind: "gone" });
    called.mockResolvedValueOnce(refusal(403, "FORBIDDEN"));
    expect(stateIn(await send())).toEqual({
      view: "refused",
      image: IMAGE,
      roles: ["support"],
      reference: "req_forbidden",
    });
    called.mockResolvedValueOnce(refusal(401, "UNAUTHENTICATED"));
    expect(await send()).toEqual({ ended: true });
  });

  it("keeps the doubt through a throttle, and takes a new key after a key conflict", async () => {
    called.mockResolvedValueOnce(unreachable);
    const doubt = formIn(await send());
    const key = sentWith(0)?.idempotencyKey;
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = formIn(await send(doubt));
    expect(throttled.unanswered).toBe(key);
    expect(throttled.last?.result).toEqual({ kind: "refused", reference: "req_rate_limited" });
    called.mockResolvedValueOnce(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const conflict = formIn(await send(throttled));
    expect(conflict.command?.key).not.toBe(key);
    expect(conflict.command?.sentFor).toBeNull();
  });

  it("puts a first attempt throttled in no doubt: the throttle came before its key", async () => {
    called.mockResolvedValueOnce(refusal(429, "RATE_LIMITED"));
    const throttled = formIn(await send());
    expect(throttled.unanswered).toBeUndefined();
    expect(throttled.last?.result).toEqual({ kind: "refused", reference: "req_rate_limited" });
    // Its retry keeps the key all the same, the body being the same.
    called.mockResolvedValueOnce(ok(revocation()));
    expect(stateIn(await send(throttled)).view).toBe("revoked");
    expect(sentWith(1)?.idempotencyKey).toBe(sentWith(0)?.idempotencyKey);
  });
});

describe("the state the browser sends back", () => {
  it("keeps the key and the doubt for the same image only", () => {
    const sent = {
      view: "form",
      image: IMAGE,
      command: { key: "3f0c9a7e-2b1d-4c5e-8f6a-1b2c3d4e5f60", sentFor: "a".repeat(43) },
      unanswered: "*",
    };
    expect(stateOf(sent, IMAGE)).toEqual(sent);
    expect(stateOf(sent, "img_other")).toEqual({ view: "form", image: "img_other" });
    expect(stateOf({ ...sent, command: { key: "not a key" } }, IMAGE)).toEqual(START);
    expect(stateOf({ ...sent, view: "revoked" }, IMAGE)).toEqual(START);
    expect(stateOf(null, IMAGE)).toEqual(START);
    expect(unsent(IMAGE)).toEqual(START);
  });

  it("sends nothing from a step without a form", () => {
    expect(fromForm(START)).toBe(true);
    expect(fromForm(undefined)).toBe(true);
    expect(fromForm({ view: "revoked" })).toBe(false);
    expect(fromForm({ view: "decided" })).toBe(false);
  });

  it("takes a version only as the page writes one", () => {
    expect(versionOf("3")).toBe(3);
    expect(versionOf("0")).toBeNull();
    expect(versionOf("3.5")).toBeNull();
    expect(versionOf(3)).toBeNull();
  });
});
