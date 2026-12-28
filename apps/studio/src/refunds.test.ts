// S10's refunds (src/refunds.ts): the fields the lists and one refund pick from the contract's own examples,
// nothing else (T9); an answer Studio can't read whole is refused, never half shown; every trouble and step the
// contract names has its words, so one it adds fails here first; "Remboursé" with the partner's confirmation
// alone (T34); another refund never offered while the partner can still be asked about this one (T41); the three
// lists, whose queries leave no refund out; and the four dates of « Suivi », on the API's clock (T1).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { STRINGS as strings } from "./page-strings.ts";
import { contractExample, contractExamples } from "./contract-examples.ts";
import { EVENT_KINDS, REFUND_STATES, type Step } from "./payments.ts";
import {
  headWords,
  isOver,
  listOf,
  listValue,
  pickAskedRefund,
  pickRefund,
  pickRefundPage,
  REFUND_LISTS,
  REFUND_TROUBLES,
  refundHref,
  refundsHref,
  refundsQuery,
  refundStepWords,
  waitsForDifference,
  whatBecomes,
} from "./refunds.ts";

const example = (operation: string, name: string) => structuredClone(contractExample(operation, name));
const refund = (name: string, more: object = {}) => pickRefund({ ...example("getStudioRefund", name), ...more });
const doc = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve("@monbro/contracts/openapi.json"), "utf8"),
) as { readonly components: { readonly schemas: Readonly<Record<string, { readonly enum?: readonly string[] }>> } };

describe("the contract's troubles and steps", () => {
  it("are Studio's, value for value, each with its words", () => {
    const troubles = [...REFUND_TROUBLES].sort();
    expect([...(doc.components.schemas["RefundTrouble"]?.enum ?? [])].sort()).toEqual(troubles);
    expect(Object.keys(strings.refunds.trouble).sort()).toEqual(troubles);
    expect(Object.keys(strings.refunds.meaning).sort()).toEqual(troubles);
    for (const kind of EVENT_KINDS) {
      expect(refundStepWords({ kind, said: null } as Step), kind).not.toMatch(/paiement/iu);
    }
  });

  it("say « remboursé » of one the partner confirmed, and of no other (T34)", () => {
    const given = REFUND_STATES.flatMap((state) =>
      [true, false].flatMap((awaitingRecovery) =>
        [null, ...REFUND_TROUBLES].map((trouble) => ({ state, awaitingRecovery, trouble, noTrace: false })),
      ),
    ).filter((one) => /remboursé|confirmé/iu.test(headWords(one)));
    expect(given).toEqual([{ state: "confirmed", awaitingRecovery: false, trouble: null, noTrace: false }]);
    for (const kind of ["created", "sent", "asked", "no_answer", "followed", "failed", "relaunched"] as const) {
      expect(refundStepWords({ kind, said: null } as Step)).not.toMatch(/remboursé|confirmé|versé|reçu/iu);
    }
  });
});

describe("one the partner never had (T41)", () => {
  const closed = { state: "to_verify", trouble: "refused", awaitingRecovery: false } as const;
  it("is never said to have been refused, in the list and in its history", () => {
    const said = (status: "failed" | "not_received") => {
      const history = [
        { kind: "sent", said: null },
        { kind: "answered", said: status },
        { kind: "failed", said: null },
      ] as Step[];
      return [
        headWords({ ...closed, noTrace: status === "not_received" }),
        ...history.slice(-1).map((step) => refundStepWords(step, history)),
      ];
    };
    expect(said("failed")).toEqual(["Refusé par le partenaire", "Remboursement refusé par le partenaire"]);
    expect(said("not_received")).toEqual([
      "Aucune trace chez le partenaire",
      "Toujours aucune trace chez le partenaire après deux jours",
    ]);
    // Late, and never had: it isn't closed yet.
    expect(headWords({ ...closed, trouble: "late", noTrace: false })).toBe("Pas de confirmation après 24 heures");
    // One that the partner had told us of isn't said to be another than was asked.
    expect(headWords({ ...closed, trouble: "mismatch", noTrace: true })).toBe("Aucune trace chez le partenaire");
    expect(headWords({ ...closed, trouble: "mismatch", noTrace: false })).toBe(
      "Réponse qui ne correspond pas à la demande",
    );
    // How it ended is the API's to say, never the partner's last word.
    const ended = refund("refused", { no_trace: true });
    expect(ended?.partner?.status).toBe("failed");
    expect(ended && headWords(ended)).toBe("Aucune trace chez le partenaire");
  });
  it("is said to leave again, or to be kept here and where that shows, or to leave no more and why", () => {
    const read = (next_sending: string | undefined, more: object = {}) => {
      const picked = pickRefund({ ...example("getStudioRefund", "late"), next_sending, ...more });
      if (picked === null) throw new Error("Studio couldn't read the refund");
      return whatBecomes(picked);
    };
    const about = (resolved: boolean) => ({ difference: { id: "dif_1", reference: "K2DP-8XHT", resolved } });
    const gone = { taken_back_xof: 6_000 };
    expect(read("again")).toBe("again");
    expect(read("none")).toBe("none");
    // The partner had told us of it: it didn't leave twice, and may have moved the money.
    const lost = { trouble: "mismatch", no_trace: true };
    expect(read("none", lost)).toBe("toldOf");
    expect(read("none", { ...lost, ...gone })).toBe("takenBack");
    expect(read("kept", about(false))).toBe("keptByDifference");
    // Another word of the partner's keeps it: its payment's page says which.
    expect(read("kept")).toBe("keptByAnswer");
    expect(read("kept", about(true))).toBe("keptByAnswer");
    // Its shop's money is awaited again: its page says so, as before it first left.
    for (const more of [{}, about(false), gone]) expect(read("kept", { awaiting_recovery: true, ...more })).toBeNull();
    // The partner has taken the payment back: none will be made in its place.
    for (const next of ["kept", "none"]) expect(read(next, { ...gone, ...about(false) }), next).toBe("takenBack");
    expect(read(undefined, { ...gone, ...about(false) })).toBeNull();
    expect(pickRefund({ ...example("getStudioRefund", "late"), next_sending: "twice" })).toBeNull();
  });
});

describe("a difference with the partner about its payment (S12, F13)", () => {
  const about = (resolved: boolean) => ({ difference: { id: "dif_1", reference: "K2DP-8XHT", resolved } });
  const waits = (body: object, more: object) => {
    const picked = pickRefund({ ...body, ...more });
    if (picked === null) throw new Error("Studio couldn't read the refund");
    return waitsForDifference(picked);
  };
  const read = (name: string) => example("getStudioRefund", name);
  // Owed, and never sent.
  const made = example("relaunchStudioRefund", "made");
  const day = { state: "to_verify", late: true, trouble: "late" };

  it("holds one still to leave, however late, and one refused that can't be made again", () => {
    expect(waits(made, about(false))).toBe(true);
    expect(waits(made, { ...about(false), ...day })).toBe(true);
    expect(waits(read("refused"), { ...about(false), can_resend: false })).toBe(true);
  });

  it("holds nothing once it's settled, nor one that has left or that has none", () => {
    expect(waits(made, {})).toBe(false);
    expect(waits(made, about(true))).toBe(false);
    expect(waits(made, { ...about(true), ...day })).toBe(false);
    expect(waits(read("refused"), { ...about(true), can_resend: false })).toBe(false);
    expect(waits(read("refused"), about(false))).toBe(false);
    for (const gone of ["late", "in_progress", "confirmed"]) expect(waits(read(gone), about(false)), gone).toBe(false);
    // One the partner never had says itself what keeps it here.
    expect(waits(read("late"), { ...about(false), next_sending: "kept" })).toBe(false);
  });
});

describe("a list of refunds", () => {
  it("keeps what's wrong, the sum, the shop and who follows it, and nothing else (T9)", () => {
    const page = pickRefundPage(example("listStudioRefunds", "all"));
    expect(page?.items.length).toBeGreaterThan(1);
    const late = page?.items.find((item) => item.trouble === "late");
    expect(late).toEqual({
      id: "ref_debby_huile",
      reference: expect.stringMatching(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/u) as string,
      simulated: true,
      amountXof: 6_000,
      reason: expect.any(String) as string,
      state: "to_verify",
      awaitingRecovery: false,
      trouble: "late",
      noTrace: false,
      product: expect.any(String) as string,
      place: { shop: expect.any(String) as string, zone: expect.any(String) as string },
      partner: { status: "pending", at: "2026-12-04T18:00:00Z" },
      following: { by: expect.any(String) as string, nextLookAt: "2026-12-05T16:00:00Z" },
      owedSince: expect.any(String) as string,
      endedAt: null,
    });
    const planted = { phone: "+22670000027", buyer: "Debby", raw: { msisdn: "22670000027" } };
    const first = example("listStudioRefunds", "to_check");
    first["items"] = (first["items"] as object[]).map((item) => ({ ...item, ...planted }));
    const text = JSON.stringify(pickRefundPage(first));
    for (const secret of ["70000027", "Debby", "br_", "zone_", "pay_", "stf_"]) {
      expect(text, secret).not.toContain(secret);
    }
  });

  it("is refused whole when one can't be read", () => {
    const first = (more: object) => {
      const page = example("listStudioRefunds", "to_check");
      const [item, ...others] = page["items"] as object[];
      return pickRefundPage({ ...page, items: [{ ...item, ...more }, ...others] });
    };
    expect(first({})).not.toBeNull();
    for (const more of [
      { trouble: "lost" },
      { state: "paid" },
      { reason: "because" },
      { amount_xof: 5_000.5 },
      { awaiting_recovery: undefined },
      { owed_since: "hier" },
      { branch: { name: "Alimentation Wend" } },
      { reference: "+22670000027" },
    ]) {
      expect(first(more), JSON.stringify(more)).toBeNull();
    }
    expect(pickRefundPage(example("listStudioRefunds", "none"))?.items).toEqual([]);
  });

  it("dates a finished one by the partner's word, or by when it was closed", () => {
    const said = { status: "confirmed", heard_at: "2026-12-05T10:01:00Z", effective_at: "2026-12-05T09:58:00Z" };
    const updated_at = "2026-12-05T10:05:00Z";
    expect(refund("confirmed", { partner: said, updated_at })?.endedAt).toBe("2026-12-05T09:58:00Z");
    expect(refund("refused", { state: "cancelled", updated_at })?.endedAt).toBe(updated_at);
    expect(refund("late")?.endedAt).toBeNull();
  });

  it("is one of three, and every refund is in one: those finished, or all the others", () => {
    expect(REFUND_LISTS.map((list) => listOf({ etat: listValue(list) }))).toEqual([...REFUND_LISTS]);
    for (const etat of [undefined, "", "tous", ["en-cours", "termines"]]) {
      expect(listOf(etat === undefined ? {} : { etat })).toBe("to_check");
    }
    expect(refundsQuery("to_check", null)).toBe("to_check=true");
    expect(refundsQuery("to_check", "p 2")).toBe("to_check=true&cursor=p+2");
    const states = (list: "open" | "over") => new URLSearchParams(refundsQuery(list, null)).getAll("state");
    expect([...states("open"), ...states("over")].sort()).toEqual([...REFUND_STATES].sort());
    for (const state of REFUND_STATES) expect(states("over").includes(state)).toBe(isOver({ state }));
  });

  it("keeps its place in its refunds' addresses, and never a reference (T13)", () => {
    expect(refundsHref()).toBe("/finances/remboursements");
    expect(refundsHref("open", "p 2")).toBe("/finances/remboursements?etat=en-cours&curseur=p+2");
    expect(refundHref("ref_ben_kit")).toBe("/finances/remboursements/ref_ben_kit");
    expect(refundHref("ref_ben_kit", "over")).toBe("/finances/remboursements/ref_ben_kit?etat=termines");
  });
});

describe("one refund", () => {
  it("reads each of the contract's examples", () => {
    for (const [name, value] of Object.entries(contractExamples("getStudioRefund"))) {
      expect(pickRefund(value), name).not.toBeNull();
    }
  });

  it("keeps each sum as the API gives it, and works none out (T38)", () => {
    expect(refund("in_progress")).toMatchObject({
      amountXof: 5_000,
      receivedXof: 15_000,
      feesXof: 0,
      finalXof: 10_000,
      givenBackXof: 0,
      owedBackXof: 5_000,
      takenBackXof: 0,
    });
    expect(refund("in_progress", { refund_owed_xof: 1 })?.owedBackXof).toBe(1);
    // What could still go back beyond all that limits the server, not a page.
    expect(JSON.stringify(refund("in_progress"))).not.toMatch(/still|refundable/iu);
  });

  it("says whether the partner was ever asked for it, which the state doesn't: late, it may never have left", () => {
    expect(refund("late")?.wasSent).toBe(true);
    expect(refund("late", { sent_at: undefined })).toMatchObject({ wasSent: false, state: "to_verify" });
  });

  it("never offers another while the partner can still be asked about this one (T41)", () => {
    expect(refund("late")).toMatchObject({ canCheck: true, canResend: false });
    expect(refund("refused")).toMatchObject({ canCheck: false, canResend: true });
    expect(refund("refused", { can_check: true })).toMatchObject({ canCheck: true, canResend: false });
    expect(refund("awaiting_recovery")).toMatchObject({ canCheck: false, canResend: false, awaitingRecovery: true });
  });

  it("leads to the buyer's case about it, when there's one", () => {
    const about = { id: "cas_ben_kit", reference: "C7JY-4RTP", resolved: false };
    expect(refund("late")?.case).toBeNull();
    expect(refund("late", { case: about })?.case).toEqual(about);
  });

  it("says the operator's own part in it, and is refused whole with one Studio doesn't know (FQ150)", () => {
    expect(refund("refused")?.yourPart).toBeNull();
    // The API's answer stays: it's the page that offers nothing.
    expect(refund("yours")).toMatchObject({ yourPart: "buyer", canResend: true });
    expect(refund("yours", { your_part: "friend" })).toBeNull();
  });

  it("is refused whole when a field isn't one Studio reads", () => {
    for (const more of [
      { version: 0 },
      { version: "3" },
      { received_xof: undefined },
      { can_resend: undefined },
      { history: [{ kind: "guessed", at: "2026-12-05T10:00:00Z" }] },
      { replaced_by: "../x" },
      { case: { id: "cas_x", reference: "C7JY-4RTP" } },
    ]) {
      expect(refund("late", more), JSON.stringify(more)).toBeNull();
    }
  });

  it("reads an API older than Studio, which doesn't say how one the partner never had stands", () => {
    expect(refund("refused", { no_trace: undefined })).toMatchObject({ noTrace: false, next: null });
  });

  it("keeps the reply to a question and what the partner said, apart from where the refund stands (T34)", () => {
    expect(pickAskedRefund(example("reconcileStudioRefund", "confirmed"))).toEqual({
      reply: "answered",
      said: "confirmed",
      state: "confirmed",
    });
    expect(pickAskedRefund(example("reconcileStudioRefund", "unreachable"))).toMatchObject({ reply: "unreachable" });
    const elsewhere = { ...example("getStudioRefund", "confirmed"), state: "to_verify", trouble: "mismatch" };
    expect(pickAskedRefund({ reply: "answered", refund: elsewhere })).toMatchObject({
      said: "confirmed",
      state: "to_verify",
    });
    expect(pickAskedRefund({ reply: "sent", refund: elsewhere })).toBeNull();
    expect(pickAskedRefund({ reply: "answered" })).toBeNull();
  });
});
