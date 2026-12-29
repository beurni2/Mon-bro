// The corrections of Mon Bro's accounts (src/corrections.ts, src/correction-lines.ts, src/correcting.ts; S12, S07; spec §16, §17; FQ127; T9, T34,
// T38, T40 to T43): against the contract's own examples, what each would do is said whole, in the server's own sums; an
// answer Studio can't read whole is refused; and nothing sent names a sum, an account or an order.
import { formatAmount } from "@monbro/domain/format";
import { StudioCaseCorrectionProposal, StudioCorrectionProposal } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import { correctionJob, waitsFor } from "../app/(studio)/finances/correct/job.ts";
import { pickCase } from "./cases.ts";
import { contractExample, contractExamples } from "./contract-examples.ts";
import { NOTHING_TYPED, proposalBody, type Typed } from "./correcting.ts";
import { effectLines, freedAlike, freedLines } from "./correction-lines.ts";
import {
  CORRECTION_KINDS,
  KINDS_OF,
  pickDecided,
  proposedIn,
  type Correcting,
  type CorrectionKind,
  type Effect,
} from "./corrections.ts";
import { pickDifference } from "./differences.ts";
import { withoutOperatorIds } from "./operators.ts";

const difference = (name: string) => {
  const picked = pickDifference(contractExample("getStudioDifference", name));
  if (picked === null) throw new Error(name);
  return picked;
};
const plain = (lines: readonly string[]) => lines.map((line) => line.replaceAll(/\s/gu, " "));
const NOTHING: Effect = {
  amountXof: 0,
  refundXof: 0,
  shopLosesXof: 0,
  shopOwesXof: 0,
  lostXof: 0,
  leftXof: 0,
  confirmsXof: null,
  order: null,
  frees: [],
};
const AT = { version: 7, proofs: false, proofHref: "/preuve", when: (at: string) => at };
const enumOf = (schema: unknown): readonly string[] =>
  (schema as { readonly properties: { readonly kind: { readonly enum: readonly string[] } } }).properties.kind.enum;

describe("what a correction would do", () => {
  it("is said for each kind, and never empty", () => {
    const said = (kind: CorrectionKind, effect: Partial<Effect>) => plain(effectLines(kind, { ...NOTHING, ...effect }));
    expect(said("keep_ours", {})).toEqual([
      "Nos comptes ne changent pas. Si le partenaire s’est trompé, c’est à lui de corriger son côté.",
    ]);
    // A refund or a payout that still waited for the partner's word is then confirmed, at our sum: something changes.
    expect(said("keep_ours", { confirmsXof: 45_000 })).toEqual(["45 000 F CFA comptent comme envoyés."]);
    expect(said("partner_fee", { amountXof: 500, confirmsXof: 45_000 })).toEqual([
      "45 000 F CFA comptent comme envoyés.",
      "Mon Bro paie 500 F CFA de frais.",
    ]);
    expect(said("partner_fee", { amountXof: 500 })).toEqual(["Mon Bro paie 500 F CFA de frais."]);
    expect(said("loss", { amountXof: 500, lostXof: 500 })).toEqual([
      "Mon Bro perd 500 F CFA. Ni l’acheteur ni la boutique ne les paient.",
    ]);
    expect(said("match_payment", { amountXof: 3_500, refundXof: 500, order: "W4BZ-9KPS" })).toEqual([
      "Ce paiement de 3 500 F CFA compte pour l’achat W4BZ-9KPS.",
      "500 F CFA de trop sont à rendre à l’acheteur.",
    ]);
    expect(said("match_payment", { amountXof: 3_500 })).toEqual(["Ce paiement de 3 500 F CFA compte pour son achat."]);
    expect(said("shop_bears", { amountXof: 3_000, shopLosesXof: 1_000, shopOwesXof: 1_500, leftXof: 500 })).toEqual([
      "1 000 F CFA en moins sur l’argent à verser à la boutique.",
      "La boutique a déjà été payée : elle devra rendre 1 500 F CFA.",
      "500 F CFA resteront à régler par une autre correction.",
    ]);
  });

  it("says every sum of the contract's examples, each the server's own (T38)", () => {
    let seen = 0;
    for (const name of Object.keys(contractExamples("getStudioDifference"))) {
      const { options, corrections } = difference(name);
      for (const { kind, effect } of [...options, ...corrections]) {
        seen += 1;
        const said = [...effectLines(kind, effect), ...freedLines(effect)].join("\n");
        expect(said, `${name} ${kind}`).not.toBe("");
        const { amountXof, refundXof, shopLosesXof, shopOwesXof, lostXof, leftXof, confirmsXof, frees } = effect;
        const sums = [
          refundXof,
          shopLosesXof,
          shopOwesXof,
          lostXof,
          leftXof,
          confirmsXof ?? 0,
          ...frees.map((one) => one.shareXof),
        ];
        for (const sum of [amountXof, ...sums].filter((xof) => xof !== 0)) expect(said).toContain(formatAmount(sum));
        for (const { reference, place } of frees) expect(said).toMatch(new RegExp(`${reference}.*${place.shop}`, "u"));
      }
    }
    expect(seen).toBeGreaterThan(10);
  });

  it("says what stays held for another reason, never that it may be paid (T42)", () => {
    const [held] = difference("twice").options;
    expect(plain(freedLines(held?.effect ?? NOTHING))).toEqual([
      "Achat N2KW-8JTB : 10 000 F CFA pour Boutique Awa · Pissy resteront bloqués pour une autre raison.",
    ]);
    const [free] = difference("amount").options;
    expect(plain(freedLines(free?.effect ?? NOTHING))).toEqual([
      "Achat H6WN-2PQD : 10 000 F CFA pour Boutique A · Gounghin ne seront plus bloqués.",
    ]);
  });

  it("says that it waits for what Mon Bro lost, and for another reason too (T42, FQ149)", () => {
    const effect = difference("amount").options[0]?.effect ?? NOTHING;
    const held = (...stillHeldBy: Effect["frees"][number]["stillHeldBy"]) =>
      plain(freedLines({ ...effect, frees: effect.frees.map((sale) => ({ ...sale, stillHeldBy })) }));
    expect(held("loss_to_cover")).toEqual([
      "Achat H6WN-2PQD : 10 000 F CFA pour Boutique A · Gounghin resteront bloqués jusqu’à ce que Mon Bro remette l’argent perdu chez le partenaire.",
    ]);
    expect(held("dispute", "loss_to_cover")).toEqual([
      "Achat H6WN-2PQD : 10 000 F CFA pour Boutique A · Gounghin resteront bloqués pour une autre raison. Mon Bro doit aussi remettre l’argent perdu chez le partenaire.",
    ]);
  });
});

describe("what's open now", () => {
  it("says once what every correction offered would free alike, and beside each when they differ", () => {
    const { options } = difference("amount");
    expect(freedAlike(options)).toHaveLength(1);
    expect(freedAlike([])).toBeNull();
    expect(freedAlike(difference("missing_payout").options)).toBeNull();
    const [first, ...others] = options;
    if (first === undefined) throw new Error("no option");
    const differ = [{ ...first, effect: { ...first.effect, frees: [] } }, ...others];
    expect(freedAlike(differ)).toBeNull();
    const job = correctionJob("difference", { options: differ, waitsFor: null, corrections: [] }, AT);
    if (job.act !== "propose") throw new Error(job.act);
    expect(job.freed).toEqual([]);
    expect(job.choices.map(({ lines }) => lines.length)).toEqual([1, 2, 2]);
  });

  it("is the correction that waits, at its own version, before any other", () => {
    const waiting = difference("to_decide");
    const [option] = difference("amount").options;
    const correcting: Correcting = { ...waiting, options: option === undefined ? [] : [option] };
    expect(correctionJob("difference", correcting, AT)).toMatchObject({
      act: "decide",
      correctionId: "cor_frais",
      version: proposedIn(waiting)?.version,
      name: "Frais gardés par le partenaire",
      canApprove: true,
    });
    expect(correctionJob("difference", correcting, { ...AT, proofs: true })).toMatchObject({ proofs: true });
    // Whoever proposed it can't approve it (FQ127).
    expect(correctionJob("difference", difference("proposed"), AT)).toMatchObject({
      act: "decide",
      canApprove: false,
      own: true,
      waitsFor: null,
    });
    // Nor can anyone while the partner has to answer first: what's waited for is said, not whose it is.
    const waits = { ...difference("proposed"), waitsFor: difference("waits").waitsFor };
    expect(correctionJob("difference", waits, AT)).toMatchObject({
      act: "decide",
      canApprove: false,
      own: false,
      waitsFor: waitsFor("difference", waits),
    });
    expect(waitsFor("difference", waits)).not.toBeNull();
    for (const over of ["settled", "refused", "outdated"]) expect(proposedIn(difference(over)), over).toBeNull();
  });

  it("is its author's to cancel, by their name on a case, where the partner may also have to confirm it first", () => {
    const proposed = difference("proposed");
    const by = (name: string): Correcting => ({
      ...proposed,
      corrections: proposed.corrections.map((correction) => ({ ...correction, by: name })),
    });
    const own = (correcting: Correcting, viewer: string | null) =>
      correctionJob("case", correcting, { ...AT, viewer }) as { readonly own?: boolean };
    expect(own(by("Awa"), "Awa").own).toBe(true);
    expect(own(by("Awa"), "Ben").own).toBe(false);
    expect(own(by("Awa"), null).own).toBe(false);
    expect(own(by(""), null).own).toBe(true);
    // Somebody else's, which they may approve.
    expect(own(difference("to_decide"), "Awa").own).toBe(false);
  });

  it("is a proposal at the record's version, with what still needs the partner's written answer", () => {
    const job = correctionJob("difference", difference("amount"), AT);
    if (job.act !== "propose") throw new Error(job.act);
    expect(job.version).toBe(7);
    expect(job.choices.map(({ kind, proof }) => [kind, proof !== null])).toEqual([
      ["partner_fee", false],
      ["keep_ours", true],
      ["loss", false],
    ]);
  });

  it("is nothing, with what's waited for, while the partner has another refund or payout to answer about", () => {
    const waits = difference("waits");
    expect(correctionJob("difference", waits, AT)).toEqual({ act: "none", waitsFor: waitsFor("difference", waits) });
    expect(waitsFor("difference", waits)).toMatchObject({
      href: "/finances/remboursements/ref_ventilateur_ecart_2",
      open: "Ouvrir le remboursement B7RX-5NJD",
    });
    const payout: Correcting = { ...waits, waitsFor: { kind: "payout", id: "po_1", reference: "T9CD-3WXK" } };
    expect(waitsFor("difference", payout)).toMatchObject({
      href: "/finances/versements/po_1",
      open: "Ouvrir le versement T9CD-3WXK",
    });
    // The same wait, in the words of what's decided there: who pays.
    expect(waitsFor("case", payout)).toEqual({
      said: "Avant de décider qui paie, il faut vérifier le versement T9CD-3WXK avec le partenaire.",
      href: "/finances/versements/po_1",
      open: "Ouvrir le versement T9CD-3WXK",
    });
    expect(waitsFor("case", waits)?.said).toBe(
      "Avant de décider qui paie, il faut savoir si le remboursement B7RX-5NJD est bien arrivé.",
    );
    expect(waitsFor("case", { ...waits, waitsFor: { kind: "payment", id: "pay_1", reference: "F6MQ-7HPA" } })).toEqual({
      said: "Avant de décider qui paie, il faut vérifier le paiement F6MQ-7HPA avec le partenaire.",
      href: "/finances/paiements/pay_1",
      open: "Ouvrir le paiement F6MQ-7HPA",
    });
    expect(correctionJob("difference", difference("settled"), AT)).toEqual({ act: "none", waitsFor: null });
  });

  it("asks for a message on a case alone, and says when there will be something to decide while there's nothing", () => {
    const { options } = difference("amount");
    const offered: Correcting = { options, waitsFor: null, corrections: [] };
    expect(correctionJob("case", offered, AT)).toMatchObject({ act: "propose", withMessage: true });
    expect(correctionJob("difference", offered, AT)).toMatchObject({ act: "propose", withMessage: false });
    const none: Correcting = { ...offered, options: [] };
    expect(correctionJob("case", none, { ...AT, soon: "Bientôt." })).toEqual({
      act: "none",
      waitsFor: null,
      soon: "Bientôt.",
    });
    expect(correctionJob("case", none, AT)).toEqual({ act: "none", waitsFor: null });
  });

  it("names nobody but operators, by their names: no id of a person, a shop or a sale reaches the page (T9)", () => {
    for (const name of ["amount", "to_decide", "proposed", "too_much"]) {
      expect(JSON.stringify(correctionJob("difference", difference(name), AT))).not.toMatch(
        /(usr|br|mer|ord|sal|pay)_/u,
      );
    }
  });
});

describe("an answer", () => {
  const settled = contractExample("decideStudioCorrection", "approved") as Readonly<Record<string, unknown>>;
  it("is taken back, not refused, when whoever proposed it refused it (FQ127)", () => {
    const answered = (name: string) => withoutOperatorIds(contractExample("decideStudioCorrection", name));
    expect(pickDecided(answered("refused"))?.state).toBe("refused");
    expect(pickDecided(answered("withdrawn"))?.state).toBe("withdrawn");
    expect(pickDecided(answered("approved"))?.state).toBe("approved");
  });

  it("is a decision's receipt, read whole or not at all", () => {
    expect(pickDecided(settled)).toMatchObject({ id: "cor_frais", state: "approved", canApprove: false });
    for (const field of ["id", "reference", "kind", "state", "effect", "reason", "by", "proposed_at", "can_approve"]) {
      expect(pickDecided({ ...settled, [field]: undefined }), field).toBeNull();
    }
    const effect = settled["effect"] as Readonly<Record<string, unknown>>;
    for (const wrong of [-500, 0.5, "500", null]) {
      expect(pickDecided({ ...settled, effect: { ...effect, amount_xof: wrong } }), String(wrong)).toBeNull();
    }
    expect(pickDecided({ ...settled, kind: "release" })).toBeNull();
  });

  it("gives a payment taken back its choices and corrections, and no other case any (FQ127)", () => {
    const taken = pickCase(contractExample("proposeStudioCaseCorrection", "proposed"));
    expect(taken?.money?.correcting).toMatchObject({ options: [], waitsFor: null });
    expect(taken?.money?.correcting?.corrections).toMatchObject([
      {
        kind: "shop_bears",
        state: "proposed",
        shopMessage: "Le paiement repris par le prestataire reste à la charge de la boutique.",
      },
    ]);
    for (const [name, value] of Object.entries(contractExamples("getStudioSupportCase"))) {
      const other = pickCase(value);
      expect(other, name).not.toBeNull();
      if (other?.money != null) expect(other.money.correcting, name).toBeNull();
    }
  });
});

describe("what's sent", () => {
  const typed = (more: Partial<Typed>): Typed => ({ ...NOTHING_TYPED, ...more });
  it("offers the contract's kinds, for a difference and for a case", () => {
    expect([...KINDS_OF.difference].sort()).toEqual([...enumOf(StudioCorrectionProposal)].sort());
    expect([...KINDS_OF.case].sort()).toEqual([...enumOf(StudioCaseCorrectionProposal)].sort());
    expect(new Set([...KINDS_OF.difference, ...KINDS_OF.case])).toEqual(new Set(CORRECTION_KINDS));
  });

  it("says what happened and why, and never a sum, an account or an order (T43)", () => {
    expect(proposalBody("difference", typed({ kind: "loss", reason: " Perdu. ", shopMessage: "Jamais lu" }))).toEqual({
      ok: true,
      body: { kind: "loss", reason: "Perdu." },
    });
    expect(proposalBody("case", typed({ kind: "shop_bears", reason: "Remis.", shopMessage: " À vous. " }))).toEqual({
      ok: true,
      body: { kind: "shop_bears", reason: "Remis.", shop_message: "À vous." },
    });
  });

  it("names each field that lacks something, in the page's order", () => {
    expect(proposalBody("case", NOTHING_TYPED)).toEqual({ ok: false, missing: ["kind", "shopMessage", "reason"] });
    expect(proposalBody("difference", NOTHING_TYPED)).toEqual({ ok: false, missing: ["kind", "reason"] });
    // One the record is never offered isn't chosen.
    expect(proposalBody("difference", typed({ kind: "shop_bears", reason: "Oui." }))).toEqual({
      ok: false,
      missing: ["kind"],
    });
    expect(
      proposalBody("case", typed({ kind: "loss", reason: "x".repeat(501), shopMessage: "x".repeat(1_001) })),
    ).toEqual({ ok: false, missing: ["shopMessage", "reason"] });
  });
});
