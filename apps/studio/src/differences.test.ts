// S12's differences (src/differences.ts): the fields the list and one difference pick from the contract's own examples,
// nothing else (T9, T13); an answer Studio can't read whole is refused, never half shown; every kind, movement, state,
// step and correction the contract names has its words, so one it adds fails here first; nothing says that money went
// back to anyone (T34); and what came of asking the partner says whether it settled the difference.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { STRINGS as strings } from "./page-strings.ts";
import { contractExample, contractExamples } from "./contract-examples.ts";
import { CORRECTION_KINDS, CORRECTION_STATES } from "./corrections.ts";
import {
  choicesToCome,
  differenceWaits,
  DIFFERENCE_EVENTS,
  DIFFERENCE_KINDS,
  DIFFERENCE_STATES,
  differenceHref,
  differenceProofHref,
  differencesHref,
  differencesQuery,
  differenceStepWords,
  kindWords,
  listOf,
  meaningWords,
  MOVEMENTS,
  movementWords,
  pickAskedDifference,
  pickDifference,
  pickDifferencePage,
  SETTLED_BY,
  sideWords,
  statementDifferencesQuery,
  type DifferenceStep,
} from "./differences.ts";

const NBSP = "\u00a0";
const NNBSP = "\u202f";
const example = (operation: string, name: string) => structuredClone(contractExample(operation, name));
const difference = (name: string, more: object = {}) =>
  pickDifference({ ...example("getStudioDifference", name), ...more });
const step = (more: Partial<DifferenceStep>): DifferenceStep => ({
  kind: "found",
  at: "2026-12-08T10:00:00Z",
  amountXof: null,
  times: null,
  proofs: null,
  by: null,
  note: null,
  ...more,
});

interface Schema {
  readonly enum?: readonly string[];
  readonly properties?: Readonly<Record<string, Schema>>;
}
const doc = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve("@monbro/contracts/openapi.json"), "utf8"),
) as { readonly components: { readonly schemas: Readonly<Record<string, Schema>> } };
/** A closed list of the contract: a schema of its own, or a field of one. */
const named = (name: string, field?: string): readonly string[] => {
  const schema = doc.components.schemas[name];
  return [...((field === undefined ? schema : schema?.properties?.[field])?.enum ?? [])].sort();
};
const lettersOf = (words: unknown): readonly string[] =>
  typeof words === "string"
    ? [words]
    : Object.values(words as Readonly<Record<string, unknown>>).flatMap((value) => lettersOf(value));

describe("the contract's words", () => {
  it("are Studio's, value for value, each with its own", () => {
    const words = strings.differences;
    // Refused by whoever proposed it: Studio's own word, beside the contract's.
    const { withdrawn, ...states } = words.correction.state;
    expect(withdrawn).toBe("Annulée");
    for (const [contract, values, own] of [
      [named("DifferenceKind"), DIFFERENCE_KINDS, words.kind],
      [named("StudioDifference", "state"), DIFFERENCE_STATES, words.state],
      [named("StudioDifference", "settled_by"), SETTLED_BY, words.settledBy],
      [named("CorrectionKind"), CORRECTION_KINDS, words.correction.kind],
      [named("StudioCorrection", "state"), CORRECTION_STATES, states],
    ] as const) {
      expect(contract).toEqual([...values].sort());
      expect(Object.keys(own).sort()).toEqual([...values].sort());
    }
    expect(named("DifferenceEvent", "kind")).toEqual([...DIFFERENCE_EVENTS].sort());
    for (const kind of DIFFERENCE_EVENTS) expect(differenceStepWords(step({ kind })), kind).toMatch(/\p{L}/u);
    expect(named("MovementKind")).toEqual([...MOVEMENTS].sort());
  });

  it("never say that money went back, or was received (T34, T48)", () => {
    for (const words of lettersOf(strings.differences)) {
      expect(words).not.toMatch(/Remboursé(?!\p{L})|remboursement confirmé|réversé|reçu(?!\p{L})/iu);
    }
  });

  it("say what moved, which way when nothing explains it", () => {
    const side = difference("amount")?.partner ?? null;
    expect(movementWords({ movement: "refund", partner: side, ours: side })).toBe("Remboursement à un acheteur");
    expect(movementWords({ movement: "other", partner: side, ours: null })).toBe("Argent sorti, sans explication");
    const back = difference("not_asked")?.partner ?? null;
    expect(movementWords({ movement: "other", partner: back, ours: null })).toBe("Argent entré, sans explication");
    // Or when no statement has it.
    const [left, came] = [difference("off_statement"), difference("off_statement_in")];
    if (left === null || came === null) throw new Error("off_statement");
    expect([movementWords(left), movementWords(came)]).toEqual([
      "Argent sorti, absent des relevés",
      "Argent entré, absent des relevés",
    ]);
  });

  it("say in one sentence what moved, and what each side has of it", () => {
    const meaning = (name: string) => {
      const of = difference(name);
      if (of === null) throw new Error(name);
      return meaningWords(of).replaceAll(/\s/gu, " ");
    };
    expect(meaning("amount")).toBe(
      "Remboursement à un acheteur : 5 000 F CFA chez nous, 5 500 F CFA chez le partenaire.",
    );
    expect(meaning("twice")).toMatch(/ : 2 000 F CFA chez nous, 2 fois 2 000 F CFA chez le partenaire\.$/u);
    // Our accounts don't hold it: they only asked for it.
    expect(meaning("wrong_amount")).toMatch(/ : 3 000 F CFA demandés, 2 500 F CFA chez le partenaire\.$/u);
    expect(meaning("missing_payout")).toBe(
      "Versement à une boutique : 45 000 F CFA. Le relevé du partenaire n’a pas ce mouvement.",
    );
    const missing = difference("missing_payout");
    if (missing === null) throw new Error("missing_payout");
    expect(meaningWords({ ...missing, statementId: null })).toMatch(/\. Le partenaire n’a pas ce mouvement\.$/u);
    // Mon Bro has the payout, refused: what it doesn't have is the money moving.
    expect(meaning("paid_after_refusal")).toBe(
      "Versement à une boutique : 40 000 F CFA. Selon nos comptes, cet argent n’a pas bougé.",
    );
    // Money that came in is in our accounts, as it came.
    expect(meaning("not_asked")).toMatch(/ : 4 000 F CFA\. Mon Bro n’avait rien noté pour cet argent\.$/u);
    // No line has it: only what a day began with says it, against what the day before had ended with.
    const [left, came] = [
      "Argent sorti, absent des relevés : 1 200 F CFA.",
      "Argent entré, absent des relevés : 1 200 F CFA.",
    ];
    expect(meaning("off_statement")).toBe(
      `${left} Le 9 décembre 2026, le compte chez le partenaire a commencé avec cette somme de moins que la veille au soir.`,
    );
    expect(meaning("off_statement_in")).toBe(
      `${came} Le 9 décembre 2026, le compte chez le partenaire a commencé avec cette somme de plus que la veille au soir.`,
    );
    // The first day should have begun with nothing: no evening came before.
    const short = difference("off_statement", { first_day: true });
    if (short === null) throw new Error("off_statement");
    expect(meaning("off_statement_first")).toBe(
      "Argent entré, absent des relevés : 100 000 F CFA. " +
        "Le compte chez le partenaire avait déjà cette somme au début du 2 décembre 2026.",
    );
    expect(meaningWords(short).replaceAll(/\s/gu, " ")).toBe(
      `${left} Il manquait déjà cette somme au compte chez le partenaire au début du 9 décembre 2026.`,
    );
  });

  it("say so when the partner has it all, but in parts: no sum differs, and it still waits", () => {
    const { ours: own, ...missing } = example("getStudioDifference", "missing_payout");
    const parts = pickDifference({
      ...missing,
      kind: "amount",
      ours: { ...(own as object), recorded: false },
      partner: { ...(own as object), recorded: undefined },
      gap_xof: 0,
    });
    const other = difference("amount");
    if (parts === null || other === null) throw new Error("missing_payout");
    expect(kindWords(parts)).toBe("En plusieurs fois chez le partenaire");
    expect(meaningWords(parts).replaceAll(/\s/gu, " ")).toBe(
      "Versement à une boutique : 45 000 F CFA demandés. Le partenaire a la même somme, en plusieurs fois.",
    );
    expect(kindWords(other)).toBe("Montants différents");
    expect(kindWords({ kind: "ours_only", ours: null, partner: null })).toBe("Chez nous seulement");
  });

  it("say what each side has, each time", () => {
    const twice = difference("twice");
    expect(sideWords(twice?.ours ?? null)).toBe(`2${NNBSP}000${NBSP}F${NBSP}CFA`);
    expect(sideWords(twice?.partner ?? null)).toBe(`2 fois 2${NNBSP}000${NBSP}F${NBSP}CFA`);
    expect(sideWords(difference("missing_payout")?.partner ?? null)).toBe("Rien");
  });

  it("say what the partner answered, and how many proofs were attached", () => {
    expect(differenceStepWords(step({ kind: "answered", times: 0 }))).toMatch(/n’a pas ce mouvement$/u);
    expect(differenceStepWords(step({ kind: "answered", times: 1 }))).toBe("Réponse du partenaire");
    expect(differenceStepWords(step({ kind: "answered", times: 2 }))).toMatch(/2 fois$/u);
    expect(differenceStepWords(step({ kind: "proof_added", proofs: 1 }))).toBe("Preuve jointe");
    expect(differenceStepWords(step({ kind: "proof_added", proofs: 3 }))).toBe("3 preuves jointes");
  });
});

describe("the list", () => {
  it("keeps the two sides, the day and who follows each, and nothing else (T9, T13)", () => {
    const open = example("listStudioDifferences", "open");
    const planted = { payer_phone: "+22670000042", raw: { msisdn: "22670000042" }, buyer: "Debby" };
    open["items"] = (open["items"] as object[]).map((item) => ({ ...item, ...planted }));
    const page = pickDifferencePage(open);
    expect(page?.items[2]).toEqual({
      id: "dif_ventilateur",
      reference: "K2DP-8XHT",
      simulated: true,
      kind: "amount",
      movement: "refund",
      state: "open",
      day: "2026-12-07",
      ours: {
        reference: "SIM-REF-000240",
        direction: "out",
        amountXof: 5000,
        times: 1,
        at: "2026-12-07T09:12:00Z",
        onlyAsked: false,
      },
      partner: {
        reference: "SIM-REF-000240",
        direction: "out",
        amountXof: 5500,
        times: 1,
        at: "2026-12-07T09:12:00Z",
        onlyAsked: false,
      },
      following: { by: "", nextLookAt: "2026-12-09T10:00:00Z" },
    });
    // What Mon Bro asked for alone, which its accounts don't hold.
    expect(page?.items[1]?.ours?.onlyAsked).toBe(true);
    expect(page?.items[0]?.ours).toBeNull();
    const text = JSON.stringify(page);
    for (const secret of ["70000042", "Debby", "usr_", "ord_", "br_"]) expect(text, secret).not.toContain(secret);
  });

  it("is refused whole when one can't be read", () => {
    const first = (more: object) => {
      const page = example("listStudioDifferences", "open");
      const [item, ...others] = page["items"] as object[];
      return pickDifferencePage({ ...page, items: [{ ...item, ...more }, ...others] });
    };
    expect(first({})).not.toBeNull();
    const side = { direction: "in", amount_xof: 4000, times: 1, at: "2026-12-05T06:00:00Z" };
    expect(first({ partner: side })).not.toBeNull();
    for (const more of [
      { kind: "lost" },
      { movement: "gift" },
      { state: "closed" },
      { day: "hier" },
      { reference: "+22670000042" },
      { partner: { ...side, amount_xof: 4000.5 } },
      { partner: { ...side, times: -1 } },
      { partner: { ...side, direction: "up" } },
      { partner: { ...side, reference: { phone: "+22670000042" } } },
    ]) {
      expect(first(more), JSON.stringify(more)).toBeNull();
    }
  });
});

describe("one difference", () => {
  it("reads every example of the contract", () => {
    for (const [name, value] of Object.entries(contractExamples("getStudioDifference"))) {
      expect(pickDifference(value), name).not.toBeNull();
    }
  });

  it("keeps the money it holds, what it's about, its corrections and its history, and nothing else", () => {
    const settled = difference("settled", { payer: { phone: "+22670000042" } });
    expect(settled).toMatchObject({
      statementId: "stm_1207",
      gapXof: -500,
      blocks: [],
      payment: { id: "pay_ventilateur_ecart", reference: "Y7CG-4MNT" },
      refund: { id: "ref_ventilateur_ecart", reference: "J8SB-6XLP" },
      payout: null,
      settledBy: "correction",
      canCheck: false,
      corrections: [{ kind: "partner_fee", state: "approved", effect: { amountXof: 500 } }],
    });
    expect(difference("amount")?.blocks).toEqual([
      { reference: "H6WN-2PQD", place: { shop: "Boutique A", zone: "Gounghin" }, shareXof: 10_000 },
    ]);
    const text = JSON.stringify(settled);
    for (const secret of ["70000042", "usr_", "ord_", "br_"]) expect(text, secret).not.toContain(secret);
  });

  it("is refused whole when a field isn't one Studio reads", () => {
    for (const more of [
      { version: 0 },
      { can_check: "yes" },
      { gap_xof: 0.5 },
      { blocks: undefined },
      { settled_by: "miracle" },
      { payment: { id: "pay_1" } },
      { corrections: [{ kind: "gift" }] },
      { history: [{ kind: "lost", at: "2026-12-08T10:00:00Z" }] },
      { server_time: undefined },
    ]) {
      expect(difference("amount", more), JSON.stringify(more)).toBeNull();
    }
  });
});

describe("whoever has a part in it", () => {
  it("is said, and another person settles it (FQ150)", () => {
    const yours = pickDifference(example("getStudioDifference", "yours"));
    expect(yours?.yourPart).toBe("buyer");
    expect(yours?.options.length).toBeGreaterThan(0);
    expect(pickDifference(example("getStudioDifference", "too_much"))?.yourPart).toBeNull();
    expect(pickDifference({ ...example("getStudioDifference", "yours"), your_part: true })).toBeNull();
  });

  it("waits for that person while something may settle it, and for nobody else before nor after", () => {
    const waits = (name: string, more: object = {}) => {
      const value = pickDifference({ ...example("getStudioDifference", name), ...more });
      if (value === null) throw new Error(name);
      return differenceWaits(value);
    };
    expect(waits("yours")).toBe(true);
    expect(waits("yours", { give_back_xof: undefined })).toBe(true);
    expect(waits("yours", { options: [] })).toBe(true);
    expect(waits("yours", { options: [], give_back_xof: undefined })).toBe(false);
    expect(waits("proposed", { options: [] })).toBe(true);
    expect(waits("settled")).toBe(false);
  });
});

describe("what may be done later, when nothing may be now", () => {
  const later = (minutes: number, more: object = {}) =>
    difference("wrong_amount", {
      give_back_xof: undefined,
      server_time: `2026-12-08T10:${String(minutes).padStart(2, "0")}:00Z`,
      history: [
        { kind: "found", at: "2026-12-05T09:31:00Z" },
        { kind: "asked", at: "2026-12-08T10:00:00Z" },
      ],
      ...more,
    });
  const soon = (value: ReturnType<typeof later>) => {
    if (value === null) throw new Error("wrong_amount");
    return choicesToCome(value) === "soon";
  };

  it("may come some minutes after the question, whatever the partner answered, and not for good", () => {
    expect(soon(later(0))).toBe(true);
    expect(soon(later(9))).toBe(true);
    for (const said of [{ kind: "answered", amount_xof: 2500, times: 1 }, { kind: "no_answer" }]) {
      const at = "2026-12-08T10:00:00Z";
      expect(
        soon(
          later(1, {
            history: [
              { kind: "asked", at },
              { ...said, at },
            ],
          }),
        ),
        said.kind,
      ).toBe(true);
    }
    expect(soon(later(10))).toBe(false);
  });

  it("isn't announced when it's there, when nobody asked, or for anything but a payment of another sum", () => {
    expect(soon(later(0, { give_back_xof: 2500 }))).toBe(false);
    expect(soon(later(0, { history: [{ kind: "found", at: "2026-12-08T10:00:00Z" }] }))).toBe(false);
    expect(soon(later(0, { state: "settled" }))).toBe(false);
    expect(soon(later(0, { movement: "refund" }))).toBe(false);
    const { ours: own, partner } = example("getStudioDifference", "wrong_amount");
    expect(soon(later(0, { ours: { ...(own as object), recorded: true } }))).toBe(false);
    // Twice at the partner: it isn't one debit to give back.
    expect(soon(later(0, { partner: { ...(partner as object), times: 2 } }))).toBe(false);
  });

  it("may come with a statement or an answer, for money sent, and for money the partner has less of", () => {
    const { ours: own, ...missing } = example("getStudioDifference", "missing_payout");
    const heard = {
      ...missing,
      kind: "amount",
      ours: { ...(own as object), recorded: false },
      partner: { ...(own as object), recorded: undefined, amount_xof: 44_500 },
      gap_xof: 500,
      statement_id: undefined,
      options: [],
    };
    const toCome = (more: object) => {
      const value = pickDifference({ ...heard, ...more });
      if (value === null) throw new Error("missing_payout");
      return choicesToCome(value);
    };
    expect(toCome({})).toBe("later");
    expect(toCome({ movement: "refund" })).toBe("later");
    // Its statement is there, but something else of it is in doubt; and money that left for nothing of ours.
    expect(toCome({ statement_id: "stm_24" })).toBe("later");
    expect(toCome({ movement: "fee", kind: "partner_only", ours: undefined })).toBe("later");
    // There's something to choose already, or something else comes first.
    expect(toCome({ options: missing["options"] })).toBeNull();
    const { options_wait_for: refund } = example("getStudioDifference", "waits");
    expect(toCome({ options_wait_for: refund })).toBeNull();
    expect(toCome({ state: "settled" })).toBeNull();
    // Money that came in, with more at the partner: it's given back, or only the partner explains it.
    const received = { ours: { ...(own as object), direction: "in", recorded: true }, gap_xof: 500 };
    const more = { ...received, partner: { ...(own as object), recorded: undefined, amount_xof: 45_500 } };
    expect(toCome({ ...more, movement: "payment" })).toBeNull();
    expect(toCome({ ...more, movement: "shop_return" })).toBeNull();
    // With less, or nothing, our side may stand once its statement has come; what we only asked for never arrived.
    const less = { ...received, gap_xof: -500 };
    expect(toCome({ ...less, movement: "payment" })).toBe("later");
    expect(toCome({ ...less, movement: "shop_return" })).toBe("later");
    expect(toCome({ ...less, movement: "shop_return", kind: "ours_only", partner: undefined })).toBe("later");
    const asked = { ...less, ours: { ...less.ours, recorded: false } };
    expect(toCome({ ...asked, movement: "payment" })).toBeNull();
  });

  it("may be a fee or a loss later, for more sent than asked: only our side may stand until the statements have it all", () => {
    const toCome = (name: string, more: object) => {
      const value = difference(name, { movement: "refund", ...more });
      if (value === null) throw new Error(name);
      return choicesToCome(value);
    };
    const [option] = example("getStudioDifference", "missing_payout")["options"] as readonly [object];
    const keeps = { options: [option] };
    // Its statement has one of the two, or none has what a message alone says of another sum.
    expect(toCome("twice", { ...keeps, statement_id: "stm_24" })).toBe("others");
    expect(toCome("amount", { ...keeps, statement_id: undefined })).toBe("others");
    expect(toCome("amount", { ...keeps, movement: "payout" })).toBe("others");
    expect(toCome("amount", { options: [option, { ...option, kind: "loss" }] })).toBeNull();
    expect(toCome("amount", { ...keeps, state: "correction_proposed" })).toBeNull();
    // Less sent, or nothing: our side is all there is to choose. More received is never a fee nor a loss.
    expect(toCome("missing_payout", { ...keeps, movement: "payout" })).toBeNull();
    expect(toCome("twice", { ...keeps, movement: "payment" })).toBeNull();
    // Refused, then made: never a loss, as our accounts don't have it.
    expect(toCome("paid_after_refusal", { movement: "payout" })).toBeNull();
  });

  it("isn't written off for now when our accounts may count it already: money that left with no line, and no other", () => {
    const toCome = (name: string, more: object = {}) => {
      const value = difference(name, more);
      if (value === null) throw new Error(name);
      return choicesToCome(value);
    };
    expect(toCome("off_statement_counted")).toBe("counted");
    expect(toCome("off_statement")).toBeNull();
    const [keeps] = example("getStudioDifference", "off_statement_counted")["options"] as readonly [object];
    const other = { movement: "other", kind: "partner_only" };
    expect(toCome("off_statement_counted", other)).toBe("counted");
    expect(toCome("off_statement", { ...other, options: [keeps] })).toBe("counted");
    // Money that came in is never a fee nor a loss.
    expect(toCome("off_statement_in")).toBeNull();
    expect(toCome("off_statement_first")).toBeNull();
    // Nor is anything to come once two people settled it.
    expect(toCome("off_statement_counted", { options: [], state: "settled" })).toBeNull();
  });

  it("has no answer while a statement or a payment is missing: money that came in for nothing of ours", () => {
    const toCome = (name: string, more: object = {}) => {
      const value = difference(name, more);
      if (value === null) throw new Error(name);
      return choicesToCome(value);
    };
    const [keeps] = example("getStudioDifference", "off_statement_in")["options"] as readonly [object];
    expect(toCome("own_money", { options: [] })).toBe("own");
    expect(toCome("off_statement_in", { options: [] })).toBe("own");
    // More under a reference already named: our side is all there is to choose.
    expect(toCome("own_money", { options: [keeps] })).toBeNull();
    expect(toCome("own_money")).toBeNull();
    expect(toCome("own_money_settled")).toBeNull();
  });
});

describe("asking the partner", () => {
  it("says its reply, and that the difference is settled only when it is", () => {
    const same = example("reconcileStudioDifference", "same");
    expect(pickAskedDifference(same)).toEqual({ reply: "answered", settled: false, missing: false });
    // The partner has nothing of it yet: a statement to come may.
    const missing = { ...same, difference: example("getStudioDifference", "missing_payout") };
    expect(pickAskedDifference(missing)).toEqual({ reply: "answered", settled: false, missing: true });
    expect(pickAskedDifference({ ...same, difference: example("getStudioDifference", "settled") })).toEqual({
      reply: "answered",
      settled: true,
      missing: false,
    });
    for (const more of [{ reply: "maybe" }, { difference: undefined }, { difference: { state: "gone" } }]) {
      expect(pickAskedDifference({ ...same, ...more }), JSON.stringify(more)).toBeNull();
    }
  });
});

describe("the two lists", () => {
  it("are what's left to settle, a correction waiting for its approval included, and the settled ones", () => {
    expect(listOf({})).toBe("to_settle");
    expect(listOf({ etat: "reglees" })).toBe("settled");
    expect(listOf({ etat: ["reglees"] })).toBe("to_settle");
    expect(differencesQuery("to_settle", null)).toBe("state=open&state=correction_proposed");
    expect(differencesQuery("settled", "c1")).toBe("state=settled&cursor=c1");
    // Between them, no difference is left out.
    const queries = new URLSearchParams(`${differencesQuery("to_settle", null)}&${differencesQuery("settled", null)}`);
    expect(queries.getAll("state").sort()).toEqual([...DIFFERENCE_STATES].sort());
    expect(statementDifferencesQuery("stm_1207")).toBe("statement_id=stm_1207&limit=100");
  });

  it("are kept in the address of a difference, and of its proof", () => {
    expect(differencesHref()).toBe("/finances/differences");
    expect(differencesHref("settled", "c1")).toBe("/finances/differences?etat=reglees&curseur=c1");
    expect(differenceHref("dif_riz", "settled")).toBe("/finances/differences/dif_riz?etat=reglees");
    expect(differenceProofHref("dif_riz", "to_settle", "c1")).toBe("/finances/differences/dif_riz/preuve?curseur=c1");
  });
});
