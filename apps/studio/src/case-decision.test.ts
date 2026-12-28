// S07's decision about what a shop supplied (src/case-decision.ts): the preview read from the contract's own
// examples and nothing more (T9); what each choice says it moves, each sum the preview's (T38, T43); what may be
// chosen, on a first decision and on a buyer's appeal (FQ128); and the body each sends, never a sum.
import { HoldReason, StudioCaseDecisionPreview, StudioCaseProduct } from "@monbro/contracts";
import { describe, expect, it } from "vitest";

import {
  asksProduct,
  decisionBody,
  NOTHING_TYPED,
  offersOf,
  pickPreview,
  typedOf,
  WAITS_FOR,
  type Preview,
  type Typed,
} from "./case-decision.ts";
import { pickMoneySide, type MoneySide } from "./case-money.ts";
import { PRODUCT_ENDS } from "./cases.ts";
import { contractExample, contractExamples } from "./contract-examples.ts";
import { HOLD_REASONS, type ShareState } from "./payments.ts";
import { t } from "./page-strings.ts";

type Body = Readonly<Record<string, unknown>>;
const SENTINEL = "SENTINEL_NE_DOIT_PAS_PARAITRE";
const example = (name: string) => contractExample("previewStudioCaseDecision", name) as Body;
const idIn = (body: Body) => String(body["case_id"]);
const read = (name: string): Preview => {
  const body = example(name);
  const preview = pickPreview(body, idIn(body));
  if (preview === null) throw new Error(`${name} should be read`);
  return preview;
};
const money = (contractExample("writeToStudioCaseShop", "asked") as Body)["money"];
/** Ben's fan, its share where `state` says. */
function moneyAt(state: ShareState, more: Partial<MoneySide["sale"]> = {}): MoneySide {
  const side = pickMoneySide(money);
  if (side.sale === null) throw new Error("the case should have a sale");
  return { ...side, sale: { ...side.sale, ...more, share: { ...side.sale.share, state } } };
}
const said = (preview: Preview, side: MoneySide, contested = false) =>
  Object.fromEntries(offersOf(preview, side, contested).map(({ choice, lines }) => [choice, lines]));
const enumOf = (schema: unknown) => (schema as { readonly enum: readonly string[] }).enum;
const amount = (words: string) =>
  words.replaceAll(" ", "\u202f").replace("\u202fF", "\u00a0F").replace("F\u202f", "F\u00a0");

const TYPED: Typed = {
  choice: "given_back",
  product: "returned",
  message: "  Vos 10 000 F vous reviennent. ",
  shopMessage: "Le produit remis était défectueux.",
  reason: "Photos et réponse concordent.",
};

describe("the preview", () => {
  it("is read from every example of the contract, with nothing it doesn't show", () => {
    for (const [name, value] of Object.entries(contractExamples("previewStudioCaseDecision"))) {
      const body = value as Body;
      const planted = {
        ...body,
        extra: SENTINEL,
        ends: (body["ends"] as Body[]).map((end) => ({ ...end, extra: SENTINEL })),
      };
      const preview = pickPreview(planted, idIn(body));
      expect(preview?.ends, name).toHaveLength((body["ends"] as Body[]).length);
      expect(JSON.stringify(preview), name).not.toContain(SENTINEL);
    }
    expect(read("appeal_shop_not_asked").ends).toEqual([]);
  });

  it("is refused whole for another case, or with a sum, an end or a reason Studio can't read", () => {
    const body = example("before_payout");
    const [first, ...rest] = body["ends"] as Body[];
    expect(pickPreview(body, "cas_autre")).toBeNull();
    for (const odd of [
      { refund_xof: 0.5 },
      { refund_xof: undefined },
      { decision: "half" },
      { still_held_by: ["sorcery"] },
    ]) {
      expect(
        pickPreview({ ...body, ends: [{ ...first, ...odd }, ...rest] }, idIn(body)),
        JSON.stringify(odd),
      ).toBeNull();
    }
    expect(pickPreview({ ...body, given_back_waits_for: "luck" }, idIn(body))).toBeNull();
    expect(pickPreview({ ...body, expires_at: "bientôt" }, idIn(body))).toBeNull();
    expect(pickPreview("non", idIn(body))).toBeNull();
  });

  it("names every value of the contract", () => {
    expect([...HOLD_REASONS].sort()).toEqual([...enumOf(HoldReason)].sort());
    expect([...PRODUCT_ENDS].sort()).toEqual([...enumOf(StudioCaseProduct)].sort());
    const properties = (StudioCaseDecisionPreview as unknown as { properties: Record<string, unknown> }).properties;
    expect([...WAITS_FOR].sort()).toEqual([...enumOf(properties["given_back_waits_for"])].sort());
  });
});

describe("what each choice says it moves", () => {
  const TEN = amount("10 000 F CFA");

  it("before the shop is paid: its money goes back to the buyer, or can leave 48 hours later (FQ125)", () => {
    expect(said(read("before_payout"), moneyAt("held", { collectedAt: "2026-12-07T10:00:00Z" }))).toEqual({
      supplied_as_agreed: [t("cases.decide.noRefund"), t("cases.decide.shopFree")],
      given_back: [`${TEN} à rendre à l’acheteur.`, t("cases.decide.shopLoses", { amount: TEN })],
    });
    expect(said(read("before_payout"), moneyAt("held", { collectedAt: null }))["supplied_as_agreed"]).toEqual([
      t("cases.decide.noRefund"),
      t("cases.decide.shopFreeAfterPickup"),
    ]);
  });

  it("promises a shop nothing when the sale gives it nothing", () => {
    const [agreed] = [said(read("before_payout"), moneyAt("none"))["supplied_as_agreed"]];
    expect(agreed).toEqual([t("cases.decide.noRefund"), t("cases.decide.shopNone")]);
    // Its money leaves 48 hours after the pickup when that's still to come, not after the decision (FQ125).
    expect(t("cases.decide.shopFreeAfterPickup")).toMatch(/48\sheures après le retrait du produit\.$/u);
  });

  it("names what else holds the shop's money, never that it's free", () => {
    const preview = read("before_payout");
    const [agreed, ...others] = preview.ends;
    if (agreed === undefined) throw new Error("both ends should be open");
    const held: Preview = {
      ...preview,
      ends: [{ ...agreed, stillHeldBy: ["account_not_verified", "shop_restricted"] }, ...others],
    };
    expect(said(held, moneyAt("held"))["supplied_as_agreed"]).toEqual([
      t("cases.decide.noRefund"),
      t("cases.decide.shopHeld"),
      t("payments.hold.account_not_verified"),
      t("payments.hold.shop_restricted"),
    ]);
  });

  it("changes nothing of the shop's money, decided on a sale reported again that held none (FQ145)", () => {
    const again = pickMoneySide((contractExample("updateStudioSupportCase", "taken_again") as Body)["money"]);
    expect([again.holdsShare, again.sale?.share.state]).toEqual([false, "waiting"]);
    const preview = read("reported_again");
    const nothing = [t("cases.decide.noRefund"), t("cases.decide.shopUnchanged")];
    expect(said(preview, again)).toEqual({ supplied_as_agreed: nothing });
    // Contested in its turn, the same: never the hours of a decision that held nothing.
    expect(said(read("appeal_shop_not_asked"), again, true)).toEqual({ keep: nothing });
    // Another case holds it, and is said to be another.
    const [agreed] = preview.ends;
    if (agreed === undefined) throw new Error("one end should be open");
    const held = [t("cases.decide.noRefund"), t("cases.decide.shopHeld"), t("cases.money.otherCase")];
    expect(said({ ...preview, ends: [{ ...agreed, stillHeldBy: ["dispute"] }] }, again)).toEqual({
      supplied_as_agreed: held,
    });
    const beside = { ...moneyAt("held"), holdsShare: false };
    expect(beside.sale?.share.reasons).toEqual(["dispute"]);
    expect(said(read("appeal_shop_not_asked"), beside, true)).toEqual({ keep: held });
    // Once it left with a payout, what's said of any other.
    expect(said(preview, { ...moneyAt("paid"), holdsShare: false })["supplied_as_agreed"]).toEqual([
      t("cases.decide.noRefund"),
      t("cases.decide.shopPaid"),
    ]);
  });

  it("once the shop was paid: it keeps that money, or owes it, and the refund waits for it (FQ128)", () => {
    expect(said(read("after_payout"), moneyAt("paid"))).toEqual({
      supplied_as_agreed: [t("cases.decide.noRefund"), t("cases.decide.shopPaid")],
      given_back: [
        `${TEN} à rendre à l’acheteur.`,
        t("cases.decide.shopOwes", { amount: TEN }),
        t("cases.decide.refundWaits"),
      ],
    });
  });

  it("while its payout is on its way: neither end is said to be settled (ADR-077)", () => {
    expect(said(read("payout_on_its_way"), moneyAt("in_payout"))).toEqual({
      supplied_as_agreed: [t("cases.decide.noRefund"), t("cases.decide.shopInPayout")],
      given_back: [
        `${TEN} à rendre à l’acheteur.`,
        t("cases.decide.shopMayOwe", { amount: TEN }),
        t("cases.decide.waitsForPayout"),
      ],
    });
  });

  it("a payout confirmed, then said otherwise of: neither end says that the shop was paid (T34)", () => {
    const lines = said(read("payout_on_its_way"), moneyAt("paid"), true);
    expect(lines["supplied_as_agreed"]).toEqual([t("cases.decide.noRefund"), t("cases.decide.shopInPayout")]);
    expect(lines["keep"]).toEqual([t("cases.decide.noRefund"), t("cases.decide.shopInPayout")]);
    expect(lines["given_back"]).toContain(t("cases.decide.shopMayOwe", { amount: TEN }));
  });

  it("says when nothing is left to give back", () => {
    const preview = read("appeal");
    const nothing: Preview = {
      ...preview,
      ends: preview.ends.map((end) => ({ ...end, refundXof: 0, shopLosesXof: 0 })),
    };
    expect(said(nothing, moneyAt("held"))["given_back"]).toEqual([t("cases.decide.nothingLeft")]);
    // Nor promises it twice, while a decision made before about that sale waits for the same payout to give it (FQ145).
    const waits = read("payout_on_its_way");
    const twice = { ...waits, ends: waits.ends.map((end) => ({ ...end, refundXof: 0, shopOwesXof: 0 })) };
    expect(said(twice, moneyAt("in_payout"))["given_back"]).toEqual([t("cases.decide.waitsAfterAnother")]);
  });

  it("offers a buyer who contests: the first decision kept, or the money given back once the shop was heard", () => {
    const offers = said(read("appeal"), moneyAt("held", { collectedAt: "2026-12-07T10:00:00Z" }), true);
    expect(Object.keys(offers)).toEqual(["keep", "given_back"]);
    // The case's own hold ends with the answer: it isn't named as another. The answer starts no 48 hours; from when they
    // run, it doesn't say: another decision since, or the pickup, may have been later.
    expect(offers["keep"]).toEqual([t("cases.decide.noRefund"), t("cases.decide.shopFreeKept")]);
    expect(t("cases.decide.shopFreeKept")).toMatch(/ne fait pas repartir les 48\sheures/u);
    // They run from a pickup still to come.
    expect(said(read("appeal"), moneyAt("held", { collectedAt: null }), true)["keep"]).toEqual([
      t("cases.decide.noRefund"),
      t("cases.decide.shopFreeAfterPickup"),
    ]);
    expect(Object.keys(said(read("appeal_shop_not_asked"), moneyAt("held"), true))).toEqual(["keep"]);
    expect(Object.keys(said(read("too_early"), moneyAt("held")))).toEqual(["supplied_as_agreed"]);
  });
});

describe("a purchase nobody collected (FQ135)", () => {
  const alone = () => {
    const preview = read("appeal");
    return { ...preview, ends: preview.ends.filter(({ decision }) => decision === "given_back") };
  };

  it("gives the money back or nothing: what the shop loses, and that the piece may be sold again", () => {
    const side = moneyAt("undecided", { collectedAt: null });
    const [offer, ...others] = offersOf(alone(), side, false, true);
    expect(others).toEqual([]);
    expect(offer?.choice).toBe("given_back");
    expect(offer?.lines).toEqual([...(said(alone(), side)["given_back"] ?? []), t("cases.decide.soldAgain")]);
    // Its shop is asked first: nothing to choose until then.
    expect(offersOf({ ...alone(), ends: [], givenBackWaitsFor: "shop_question" }, side, false, true)).toEqual([]);
  });

  it("writes to its shop alone, and asks nothing for its buyer", () => {
    const typed: Typed = { ...TYPED, message: null, product: null };
    const built = decisionBody(typed, "prv_1", false);
    if (!built.ok) throw new Error("nothing should be missing");
    expect(built.value).toEqual({
      operation: "decideStudioCase",
      body: {
        preview_id: "prv_1",
        decision: "given_back",
        shop_message: "Le produit remis était défectueux.",
        reason: "Photos et réponse concordent.",
      },
    });
    expect(decisionBody({ ...typed, shopMessage: " ", reason: "" }, "prv_1", false)).toEqual({
      ok: false,
      missing: ["shopMessage", "reason"],
    });
    // Answering a buyer who contests always writes to them.
    expect(decisionBody({ ...typed, choice: "keep" }, "prv_1", false)).toEqual({ ok: false, missing: ["message"] });
  });
});

describe("what a choice sends", () => {
  it("is the previewed decision by its id, with the words of each side, and no sum (T43)", () => {
    expect(decisionBody(TYPED, "prv_1", true)).toEqual({
      ok: true,
      value: {
        operation: "decideStudioCase",
        body: {
          preview_id: "prv_1",
          decision: "given_back",
          product: "returned",
          message: "Vos 10 000 F vous reviennent.",
          shop_message: "Le produit remis était défectueux.",
          reason: "Photos et réponse concordent.",
        },
      },
    });
  });

  it("asks what became of the product only once it was handed over and its money goes back", () => {
    expect(asksProduct("given_back", true)).toBe(true);
    expect(decisionBody({ ...TYPED, product: null }, "prv_1", true)).toEqual({ ok: false, missing: ["product"] });
    for (const [choice, handedOver] of [
      ["given_back", false],
      ["supplied_as_agreed", true],
    ] as const) {
      const built = decisionBody({ ...TYPED, choice }, "prv_1", handedOver);
      if (!built.ok) throw new Error("nothing should be missing");
      expect(built.value.body).not.toHaveProperty("product");
    }
  });

  it("keeps the first decision with an answer to the buyer alone: nothing is written to the shop", () => {
    expect(decisionBody({ ...TYPED, choice: "keep", shopMessage: "" }, "prv_1", true)).toEqual({
      ok: true,
      value: {
        operation: "resolveStudioSupportCase",
        body: {
          action: "answer_appeal",
          message: "Vos 10 000 F vous reviennent.",
          reason: "Photos et réponse concordent.",
        },
      },
    });
  });

  it("names everything it lacks, in the order of the page, and a text too long", () => {
    expect(decisionBody(NOTHING_TYPED, "prv_1", true)).toEqual({
      ok: false,
      missing: ["choice", "message", "shopMessage", "reason"],
    });
    const long = typedOf({
      choice: "given_back",
      product: "never_received",
      message: "a".repeat(5_000),
      shopMessage: " ",
      reason: "b".repeat(5_000),
    });
    expect(long.message).toHaveLength(1_100);
    expect(decisionBody(long, "prv_1", true)).toEqual({ ok: false, missing: ["message", "shopMessage", "reason"] });
    expect(typedOf({ choice: "refund", product: 1, message: "", shopMessage: undefined, reason: {} })).toEqual(
      NOTHING_TYPED,
    );
    // A form that doesn't ask for the buyer's words has no such field: that isn't one left empty.
    expect(typedOf({ choice: null, product: null, message: null, shopMessage: "", reason: "" }).message).toBeNull();
  });
});
