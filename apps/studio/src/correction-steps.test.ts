// Correcting Mon Bro's accounts on Studio's server (app/(studio)/finances/correct: steps.ts and actions.ts; S12, S07; spec
// §16, §17; FQ127; T6, T7, T34, T43, T54), with the API client, the viewer's roles, the cookies and the sign-out
// replaced: each command once, at the version read and under one key; a lost answer kept in doubt until that key is
// answered; another record's receipt settling nothing; and each refusal in its own words.
import { refresh } from "next/cache";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { correctStep } from "../app/(studio)/finances/correct/actions.ts";
import {
  correct,
  recordOf,
  stateOf,
  UNSENT,
  type CorrectState,
  type Pressed,
} from "../app/(studio)/finances/correct/steps.ts";
import { call, type ApiResult } from "./api.ts";
import { contractExample } from "./contract-examples.ts";
import { mockCookie, sessionState } from "./cookies.ts";
import { NOTHING_TYPED, type Decision, type Typed } from "./correcting.ts";
import { withoutOperatorIds } from "./operators.ts";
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
const AUTH = { token: "tok", mock: undefined };
const REASON = "Le partenaire a gardé ses frais.";
const PRESS = { key: "11111111-1111-4111-8111-111111111111", again: false };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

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
const typed = (more: Partial<Typed>): Typed => ({ ...NOTHING_TYPED, ...more });
const propose = (more: Partial<Pressed> = {}): Pressed => ({
  about: "difference",
  recordId: "dif_ventilateur",
  act: "propose",
  version: 4,
  correctionId: null,
  decision: null,
  typed: typed({ kind: "partner_fee", reason: ` ${REASON} ` }),
  ...more,
});
const decide = (decision: Decision, more: Partial<Pressed> = {}): Pressed =>
  propose({ act: "decide", correctionId: "cor_frais", decision, version: 1, typed: typed({ reason: "Vu." }), ...more });
const giveBack = (more: Partial<Pressed> = {}): Pressed =>
  propose({
    act: "giveBack",
    recordId: "dif_sans_demande",
    version: 1,
    typed: typed({ reason: "Reçu par erreur." }),
    ...more,
  });
const PROPOSED = contractExample("proposeStudioDifferenceCorrection", "proposed");
const sent = (index = 0) => {
  const [operation, request] = called.mock.calls[index] ?? [];
  if (request === undefined) throw new Error(`no call ${String(index)}`);
  return { operation, request };
};
async function run(from: CorrectState, pressed: Pressed, press = PRESS) {
  const outcome = await correct(from, pressed, { ...AUTH, press });
  if (outcome.ended) throw new Error("ended");
  return outcome;
}

beforeEach(() => {
  vi.clearAllMocks();
  called.mockReset();
  vi.mocked(sessionState).mockResolvedValue({ access_token: "tok" } as never);
  vi.mocked(mockCookie).mockResolvedValue(undefined);
});

describe("« Proposer la correction »", () => {
  it("sends what happened and why at the version read, under a key, and no sum (T43, T54)", async () => {
    answer(took(PROPOSED));
    const { state, reread } = await run(UNSENT, propose());
    expect(called).toHaveBeenCalledExactlyOnceWith("proposeStudioDifferenceCorrection", {
      method: "post",
      path: "/v1/studio/differences/dif_ventilateur/corrections",
      body: { kind: "partner_fee", reason: REASON },
      token: "tok",
      idempotencyKey: expect.stringMatching(UUID) as string,
      ifMatch: 4,
      mock: undefined,
    });
    expect(state.last?.ending).toEqual({ kind: "done", what: "proposed" });
    expect(reread).toBe(true);
  });

  it("for a payment taken back, sends its case the words its shop will read", async () => {
    answer(took(contractExample("proposeStudioCaseCorrection", "proposed")));
    const { state } = await run(
      UNSENT,
      propose({
        about: "case",
        recordId: "cas_recovery_polo",
        typed: typed({ kind: "shop_bears", reason: "Polo remis.", shopMessage: "Cette somme est à votre charge." }),
      }),
    );
    expect(sent()).toMatchObject({
      operation: "proposeStudioCaseCorrection",
      request: {
        path: "/v1/studio/support-cases/cas_recovery_polo/corrections",
        body: { kind: "shop_bears", reason: "Polo remis.", shop_message: "Cette somme est à votre charge." },
      },
    });
    expect(state.last?.ending).toEqual({ kind: "done", what: "proposed" });
  });

  it("without what happened or why, asks for them and sends nothing", async () => {
    const { state, reread } = await run(UNSENT, propose({ typed: NOTHING_TYPED }));
    expect(state.last?.ending).toEqual({ kind: "missing", fields: ["kind", "reason"] });
    expect(reread).toBe(false);
    expect(called).not.toHaveBeenCalled();
  });

  it("keeps its key across a lost answer, and changes it with the words (T54)", async () => {
    answer(unreachable, unreachable, took(PROPOSED));
    const first = await run(UNSENT, propose());
    expect(first.state.last?.ending).toEqual({ kind: "noAnswer" });
    expect(first.state.unanswered).toBe(first.state.command?.key);
    const second = await run(first.state, propose(), { ...PRESS, key: "22222222-2222-4222-8222-222222222222" });
    expect(sent(1).request.idempotencyKey).toBe(sent(0).request.idempotencyKey);
    const third = await run(second.state, propose({ typed: typed({ kind: "partner_fee", reason: "Frais écrits." }) }), {
      ...PRESS,
      key: "33333333-3333-4333-8333-333333333333",
    });
    expect(sent(2).request.idempotencyKey).not.toBe(sent(0).request.idempotencyKey);
    // Done, at the version every earlier send had: nothing is in doubt any more.
    expect(third.state.unanswered).toBeUndefined();
  });

  it("takes no receipt but its own: another record's, or its record without this very proposal", async () => {
    const wrong = [
      ...["twice", "amount", "settled", "refused"].map((name) => ({ name, kind: "partner_fee" as const })),
      { name: "to_decide", kind: "loss" as const },
    ];
    for (const { name, kind } of wrong) {
      answer(took(contractExample("getStudioDifference", name)));
      const { state, reread } = await run(UNSENT, propose({ typed: typed({ kind, reason: REASON }) }));
      expect(state.last?.ending, name).toEqual({ kind: "noAnswer" });
      expect(state.unanswered, name).toBe(state.command?.key);
      expect(reread, name).toBe(false);
    }
    // Of a case, the other end proposed.
    answer(took(contractExample("proposeStudioCaseCorrection", "proposed")));
    const loss = typed({ kind: "loss", reason: "Polo remis.", shopMessage: "Rien à payer." });
    const { state } = await run(UNSENT, propose({ about: "case", recordId: "cas_recovery_polo", typed: loss }));
    expect(state.last?.ending).toEqual({ kind: "noAnswer" });
  });
});

describe("the correction that waits", () => {
  it("is approved or refused at its own version, with the reason as its note", async () => {
    answer(took(contractExample("decideStudioCorrection", "approved")));
    const approved = await run(UNSENT, decide("approve"));
    expect(sent()).toEqual({
      operation: "decideStudioCorrection",
      request: {
        method: "post",
        path: "/v1/studio/corrections/cor_frais/decision",
        body: { decision: "approve", note: "Vu." },
        token: "tok",
        idempotencyKey: expect.stringMatching(UUID) as string,
        ifMatch: 1,
        mock: undefined,
      },
    });
    expect(approved.state.last?.ending).toEqual({ kind: "done", what: "approved" });
    answer(took(contractExample("decideStudioCorrection", "refused")));
    const refused = await run(UNSENT, decide("refuse"));
    expect(refused.state.last?.ending).toEqual({ kind: "done", what: "refused" });
    // By whoever had proposed it: taken back.
    answer(took(withoutOperatorIds(contractExample("decideStudioCorrection", "withdrawn"))));
    const withdrawn = await run(UNSENT, decide("refuse"));
    expect(withdrawn.state.last?.ending).toEqual({ kind: "done", what: "withdrawn" });
  });

  it("is never said approved on a receipt that says otherwise", async () => {
    answer(took(contractExample("decideStudioCorrection", "refused")));
    expect((await run(UNSENT, decide("approve"))).state.last?.ending).toEqual({ kind: "noAnswer" });
  });

  it("asks for a reason, and does nothing without a correction or a button", async () => {
    expect((await run(UNSENT, decide("approve", { typed: NOTHING_TYPED }))).state.last?.ending).toEqual({
      kind: "missing",
      fields: ["reason"],
    });
    const none = await run(UNSENT, decide("approve", { correctionId: null }));
    const unpressed = await run(UNSENT, propose({ act: "decide", correctionId: "cor_frais" }));
    expect([none.state, unpressed.state]).toEqual([UNSENT, UNSENT]);
    expect(called).not.toHaveBeenCalled();
  });

  it("whose effect moved since it was shown moves nothing, and is read again", async () => {
    answer(refusal(409, "PREVIEW_STALE"));
    const { state, reread } = await run(UNSENT, decide("approve"));
    expect(state.last?.ending).toEqual({ kind: "stale" });
    expect(reread).toBe(true);
  });
});

describe("« Rendre cet argent »", () => {
  it("is asked once with why, and leads to its refund", async () => {
    answer(took(contractExample("giveBackStudioDifference", "given_back")));
    const { state } = await run(UNSENT, giveBack());
    expect(sent()).toMatchObject({
      operation: "giveBackStudioDifference",
      request: {
        path: "/v1/studio/differences/dif_sans_demande/returns",
        body: { reason: "Reçu par erreur." },
        ifMatch: 1,
      },
    });
    expect(state.last?.ending).toMatchObject({ kind: "done", what: "givenBack", refund: { reference: "T5NR-2CXG" } });
  });

  it("isn't done while the difference isn't settled that way, and isn't a case's to do", async () => {
    answer(took(contractExample("getStudioDifference", "not_asked")));
    expect((await run(UNSENT, giveBack())).state.last?.ending).toEqual({ kind: "noAnswer" });
    called.mockClear();
    await run(UNSENT, giveBack({ about: "case" }));
    expect(called).not.toHaveBeenCalled();
  });
});

describe("a refusal", () => {
  it.each([
    [refusal(404, "NOT_FOUND"), { kind: "gone" }, false],
    [refusal(409, "VERSION_CONFLICT"), { kind: "changed" }, true],
    [refusal(409, "STATE_CONFLICT"), { kind: "changed" }, true],
    [
      refusal(422, "INVALID_REQUEST", { param: "reason" }),
      { kind: "missing", fields: ["reason"], refused: true },
      false,
    ],
    [refusal(422, "INVALID_REQUEST", { param: "kind" }), { kind: "missing", fields: ["kind"], refused: true }, false],
    [refusal(422, "INVALID_REQUEST", { param: "other" }), { kind: "refused", reference: "req_invalid_request" }, false],
    [refusal(500, "INTERNAL"), { kind: "refused", reference: "req_internal" }, false],
  ] as const)("%o is said for what it is", async (result, ending, reread) => {
    answer(result);
    const outcome = await run(UNSENT, propose());
    expect(outcome.state.last?.ending).toEqual(ending);
    expect(outcome.state.unanswered).toBeUndefined();
    expect(outcome.reread).toBe(reread);
  });

  it("names the command another role can't do", async () => {
    answer(refusal(403, "FORBIDDEN"));
    expect((await run(UNSENT, decide("approve"))).state.last?.ending).toEqual({
      kind: "forbidden",
      operation: "decideStudioCorrection",
      roles: ["support"],
      reference: "req_forbidden",
    });
  });

  it("after a lost answer, says that the first send may be what changed it", async () => {
    for (const code of ["VERSION_CONFLICT", "STATE_CONFLICT", "PREVIEW_STALE"]) {
      answer(unreachable, refusal(409, code));
      const first = await run(UNSENT, decide("approve"));
      const second = await run(first.state, decide("approve", { typed: typed({ reason: "Vu, encore." }) }), {
        ...PRESS,
        key: "22222222-2222-4222-8222-222222222222",
      });
      expect(second.state.last?.ending, code).toEqual({ kind: "changed", mine: true });
      expect(second.state.unanswered, code).toBeUndefined();
    }
  });

  it("ends the session on a 401", async () => {
    answer(refusal(401, "UNAUTHENTICATED"));
    expect(await correct(UNSENT, propose(), AUTH)).toEqual({ ended: true });
  });
});

describe("the page's action", () => {
  const form = (fields: Readonly<Record<string, string>>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  };
  const FIELDS = {
    about: "difference",
    record: "dif_ventilateur",
    act: "propose",
    version: "4",
    kind: "partner_fee",
    reason: REASON,
  };
  it("sends the form pressed, and reads the record again", async () => {
    answer(took(PROPOSED));
    const state = await correctStep(UNSENT, form(FIELDS));
    expect(state.last?.ending).toEqual({ kind: "done", what: "proposed" });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("does nothing with a form Studio wouldn't send", async () => {
    for (const wrong of [{ about: "shop" }, { record: "../x" }, { act: "release" }, { version: "0" }]) {
      const state = await correctStep(UNSENT, form({ ...FIELDS, ...wrong }));
      expect(state.last, JSON.stringify(wrong)).toBeUndefined();
    }
    expect(called).not.toHaveBeenCalled();
  });

  it("forgets a session the API no longer takes", async () => {
    answer(refusal(401, "UNAUTHENTICATED"));
    await expect(correctStep(UNSENT, form(FIELDS))).rejects.toThrow(/redirect \/connexion/u);
    expect(endSession).toHaveBeenCalledOnce();
  });

  it("keeps a key for its own record alone", () => {
    const record = recordOf("difference", "dif_ventilateur");
    const command = { key: PRESS.key, sentFor: null };
    expect(stateOf({ record, command, unanswered: PRESS.key }, record)).toEqual({
      record,
      command,
      unanswered: PRESS.key,
    });
    expect(stateOf({ record: recordOf("case", "dif_ventilateur"), command }, record)).toEqual({ record });
    expect(stateOf("x", record)).toEqual({ record });
  });
});
