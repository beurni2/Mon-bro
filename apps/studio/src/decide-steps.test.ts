// S07's decision on Studio's server (app/(studio)/assistance/dossiers/[id]/decider: steps.ts and actions.ts), with the
// API client, the viewer's roles, the cookies and the sign-out replaced: it's sent only from its check, with the
// preview's id and never a sum (T43); once, whatever is lost on the way (T41, T54); a preview that no longer stands
// decides nothing; and each answer the contract allows leads to its own words.
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { decideStep } from "../app/(studio)/assistance/dossiers/[id]/decider/actions.ts";
import {
  decide,
  stateOf,
  UNSENT,
  type DecideState,
  type Outcome,
} from "../app/(studio)/assistance/dossiers/[id]/decider/steps.ts";
import { call, type ApiResult } from "./api.ts";
import type { Typed } from "./case-decision.ts";
import { pressOf } from "./command.ts";
import { contractExample } from "./contract-examples.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import { endSession } from "./sign-out.ts";

vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`);
  }),
}));
vi.mock("./cookies.ts", () => ({ sessionState: vi.fn(), mockCookie: vi.fn() }));
vi.mock("./sign-out.ts", () => ({ endSession: vi.fn() }));
vi.mock("./api.ts", () => ({ call: vi.fn() }));
vi.mock("./viewer.ts", () => ({ viewerRoles: vi.fn(() => Promise.resolve(["support"])) }));

const called = vi.mocked(call);
const example = (name: string) => contractExample("decideStudioCase", name) as Readonly<Record<string, unknown>>;
const CASE = String(example("given_back")["id"]);
const START = stateOf(UNSENT, CASE);
const WITH = { token: "tok", mock: undefined };
const TYPED: Typed = {
  choice: "given_back",
  product: "returned",
  message: "Vos 10 000 F vous reviennent.",
  shopMessage: "Le produit remis était défectueux.",
  reason: "Photos et réponse concordent.",
};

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
const pressed = (typed: Partial<Typed> = {}, more: { version?: number; previewId?: string } = {}) => ({
  caseId: CASE,
  version: 5,
  previewId: "prv_case_ben",
  handedOver: true,
  typed: { ...TYPED, ...typed },
  ...more,
});
const open = (outcome: Outcome) => {
  if (outcome.ended) throw new Error("the session ended");
  return outcome;
};
const endingOf = (outcome: Outcome) => {
  const { state, reread } = open(outcome);
  return { ending: state.last?.ending, reread };
};
const sent = () => called.mock.calls.map(([operation, options]) => ({ operation, ...options }));

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue("code=200");
});

describe("making the decision", () => {
  it("sends it once, as previewed, at the version read, and says that it's made", async () => {
    answer(took(example("given_back")));
    const outcome = await decide(START, pressed(), WITH);
    // Read again, so that the browser's way back shows the case decided.
    expect(endingOf(outcome)).toEqual({ ending: { kind: "done", choice: "given_back", waits: false }, reread: true });
    const [one, ...others] = sent();
    expect(others).toEqual([]);
    expect(one).toMatchObject({
      operation: "decideStudioCase",
      path: `/v1/studio/support-cases/${CASE}/decision`,
      ifMatch: 5,
      body: { preview_id: "prv_case_ben", decision: "given_back", product: "returned" },
    });
    expect(JSON.stringify(one?.body)).not.toContain("xof");
    expect(open(outcome).state.unanswered).toBeUndefined();
  });

  it("says that it waits while a payout is on its way (ADR-077)", async () => {
    const waiting = example("waiting");
    const caseId = String(waiting["id"]);
    answer(took(waiting));
    const outcome = await decide(stateOf(UNSENT, caseId), { ...pressed(), caseId }, WITH);
    expect(endingOf(outcome).ending).toEqual({ kind: "done", choice: "given_back", waits: true });
  });

  it("answers the buyer's appeal by the appeal's own operation when the first decision is kept", async () => {
    answer(took(example("as_agreed")));
    const outcome = await decide(START, pressed({ choice: "keep" }), WITH);
    expect(endingOf(outcome)).toEqual({ ending: { kind: "done", choice: "keep", waits: false }, reread: true });
    expect(sent()).toMatchObject([
      {
        operation: "resolveStudioSupportCase",
        path: `/v1/studio/support-cases/${CASE}/resolution`,
        body: { action: "answer_appeal", message: TYPED.message, reason: TYPED.reason },
      },
    ]);
  });

  it("sends nothing that lacks something", async () => {
    expect(endingOf(await decide(START, pressed({ reason: " ", product: null }), WITH))).toEqual({
      ending: { kind: "missing", fields: ["product", "reason"] },
      reread: false,
    });
    expect(called).not.toHaveBeenCalled();
  });

  it("stays in doubt after a lost answer, and sends the same words under the same key (T54)", async () => {
    answer(unreachable, took(example("given_back")));
    const lost = open(await decide(START, pressed(), WITH));
    expect(lost).toMatchObject({ reread: false, state: { last: { ending: { kind: "noAnswer" } } } });
    const back = stateOf(JSON.parse(JSON.stringify(lost.state)), CASE);
    expect(back.unanswered).toBe(lost.state.command?.key);
    const again = open(await decide(back, pressed(), WITH));
    expect(sent()[1]?.idempotencyKey).toBe(sent()[0]?.idempotencyKey);
    expect(again.state.unanswered).toBeUndefined();
  });

  it("sends other words, another preview or a newer version under a key of their own", async () => {
    const first = open(await (answer(unreachable), decide(START, pressed(), WITH))).state;
    for (const other of [
      pressed({ reason: "Autre motif." }),
      pressed({}, { previewId: "prv_2" }),
      pressed({}, { version: 6 }),
    ]) {
      answer(unreachable);
      await decide(first, other, WITH);
    }
    expect(new Set(sent().map(({ idempotencyKey }) => idempotencyKey)).size).toBe(4);
  });

  it("takes a receipt that isn't this case's, or that it can't read, for no answer", async () => {
    answer(took(example("waiting")), took({ odd: true }));
    for (let i = 0; i < 2; i += 1) {
      const { state } = open(await decide(START, pressed(), WITH));
      expect(state.last?.ending).toEqual({ kind: "noAnswer" });
      expect(state.unanswered).toBe(state.command?.key);
    }
  });

  it("decides nothing on sums that no longer stand, and asks for them again", async () => {
    for (const result of [refusal(409, "PREVIEW_STALE"), refusal(404, "NOT_FOUND", { param: "preview_id" })]) {
      answer(result);
      expect(endingOf(await decide(START, pressed(), WITH))).toEqual({
        ending: { kind: "stale", version: 5 },
        reread: true,
      });
    }
    // Read again, the case settles an earlier send that got no answer.
    answer(unreachable, refusal(409, "PREVIEW_STALE"));
    const lost = open(await decide(START, pressed(), WITH)).state;
    const { state } = open(await decide(lost, pressed({ reason: "Autre motif." }), WITH));
    expect(state.last?.ending).toEqual({ kind: "stale", version: 5, mine: true });
    expect(state.unanswered).toBeUndefined();
  });

  it("reads the case again when it changed, and says when its own lost send may be why", async () => {
    answer(refusal(409, "VERSION_CONFLICT"), refusal(409, "STATE_CONFLICT"));
    expect(endingOf(await decide(START, pressed(), WITH))).toEqual({ ending: { kind: "changed" }, reread: true });
    expect(endingOf(await decide(START, pressed(), WITH))).toEqual({ ending: { kind: "state" }, reread: true });
    answer(unreachable, refusal(409, "VERSION_CONFLICT"));
    const lost = open(await decide(START, pressed(), WITH)).state;
    const outcome = open(await decide(lost, pressed({ reason: "Autre motif." }), WITH));
    expect(outcome.state.last?.ending).toEqual({ kind: "changed", mine: true });
    // Read again, the case itself says whether it was decided.
    expect(outcome.state.unanswered).toBeUndefined();
    // The same words again, refused under their own key: they weren't recorded.
    answer(refusal(409, "STATE_CONFLICT"));
    expect(endingOf(await decide(lost, pressed(), WITH)).ending).toEqual({ kind: "state" });
  });

  it("asks what became of a product handed over since the page read the case", async () => {
    answer(refusal(422, "INVALID_REQUEST", { param: "product" }));
    const outcome = await decide(START, { ...pressed({ product: null }), handedOver: false }, WITH);
    expect(endingOf(outcome)).toEqual({ ending: { kind: "missing", fields: ["product"] }, reread: true });
    answer(refusal(422, "INVALID_REQUEST", { param: "shop_message" }), refusal(422, "INVALID_REQUEST"));
    expect(endingOf(await decide(START, pressed(), WITH))).toEqual({
      ending: { kind: "missing", fields: ["shopMessage"] },
      reread: false,
    });
    expect(endingOf(await decide(START, pressed(), WITH)).ending).toEqual({
      kind: "refused",
      reference: "req_invalid_request",
    });
  });

  it("takes the case off the page once it's gone or the role is, and ends a session over", async () => {
    answer(refusal(404, "NOT_FOUND"), refusal(403, "FORBIDDEN"), refusal(401, "UNAUTHENTICATED"));
    expect(endingOf(await decide(START, pressed(), WITH)).ending).toEqual({ kind: "gone" });
    expect(endingOf(await decide(START, pressed(), WITH)).ending).toEqual({
      kind: "forbidden",
      operation: "decideStudioCase",
      roles: ["support"],
      reference: "req_forbidden",
    });
    expect(await decide(START, pressed(), WITH)).toEqual({ ended: true });
  });

  it("finds a way out of a key conflict", async () => {
    answer(refusal(409, "IDEMPOTENCY_MISMATCH"));
    const { state } = open(await decide(START, pressed(), WITH));
    expect(state.command?.sentFor).toBeNull();
    expect(state.command?.key).not.toBe(sent()[0]?.idempotencyKey);
    expect(state.unanswered).toBe(sent()[0]?.idempotencyKey);
  });
});

describe("the form's action", () => {
  const form = (fields: Readonly<Record<string, string>> = {}) => {
    const data = new FormData();
    const all = {
      case: CASE,
      version: "5",
      preview: "prv_case_ben",
      "handed-over": "yes",
      choice: "given_back",
      product: "returned",
      message: TYPED.message,
      "shop-message": TYPED.shopMessage,
      reason: TYPED.reason,
      ...fields,
    };
    for (const [name, value] of Object.entries(all)) if (value !== null) data.set(name, value);
    return data;
  };

  it("shows the decision for a check, and only the check's own button sends it", async () => {
    const shown = await decideStep(UNSENT, form());
    expect(shown.last).toEqual({ typed: TYPED, ending: { kind: "review", version: 5 } });
    expect((await decideStep(shown, form({ step: "edit" }))).last?.ending).toEqual({ kind: "edit" });
    expect((await decideStep(shown, form({ reason: "" }))).last?.ending).toEqual({
      kind: "missing",
      fields: ["reason"],
    });
    expect(called).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    answer(took(example("given_back")));
    expect((await decideStep(shown, form({ step: "confirm" }))).last?.ending).toMatchObject({ kind: "done" });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("writes to the shop alone for a form without the buyer's words, and never sends them empty (FQ135)", async () => {
    const mute = form({ step: "confirm" });
    mute.delete("message");
    answer(took(example("given_back")));
    expect((await decideStep(UNSENT, mute)).last).toMatchObject({ typed: { message: null }, ending: { kind: "done" } });
    expect(sent()[0]?.body).not.toHaveProperty("message");
    expect((await decideStep(UNSENT, form({ step: "confirm", message: "" }))).last?.ending).toEqual({
      kind: "missing",
      fields: ["message"],
    });
    expect(called).toHaveBeenCalledOnce();
    // The API naming words that the form doesn't ask for: a refusal is said, never a field that isn't there.
    answer(refusal(422, "INVALID_REQUEST", { param: "message" }));
    expect((await decideStep(UNSENT, mute)).last?.ending).toEqual({
      kind: "refused",
      reference: "req_invalid_request",
    });
  });

  it("reads the sums again when asked, and keeps the words and what's in doubt", async () => {
    const doubt: DecideState = {
      caseId: CASE,
      command: { key: pressOf(null).key, sentFor: null },
      unanswered: "*",
    };
    // The fields of its own form (./flow.tsx renew): neither the preview nor whether the product was handed over.
    const asked = form({ step: "renew" });
    asked.delete("preview");
    asked.delete("handed-over");
    const renewed = await decideStep(doubt, asked);
    expect(renewed).toMatchObject({ unanswered: "*", last: { typed: TYPED, ending: { kind: "renewed", version: 5 } } });
    expect(refresh).toHaveBeenCalledOnce();
    expect(called).not.toHaveBeenCalled();
  });

  it("does nothing for a form Studio wouldn't send, or another case's state", async () => {
    expect(await decideStep(UNSENT, form({ case: "../autre", step: "confirm" }))).toEqual(UNSENT);
    expect(await decideStep(UNSENT, form({ version: "0", step: "confirm" }))).toEqual({ caseId: CASE });
    expect(await decideStep(UNSENT, form({ preview: "", step: "confirm" }))).toEqual({ caseId: CASE });
    expect(stateOf({ caseId: "cas_autre", unanswered: "*" }, CASE)).toEqual({ caseId: CASE });
    expect(called).not.toHaveBeenCalled();
  });

  it("ends a session the API no longer takes", async () => {
    vi.mocked(sessionState).mockResolvedValueOnce(null);
    await expect(decideStep(UNSENT, form({ step: "confirm" }))).rejects.toThrow("redirect");
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(decideStep(UNSENT, form({ step: "confirm" }))).rejects.toThrow("redirect");
    expect(endSession).toHaveBeenCalled();
  });
});
