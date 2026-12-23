// B09 in words (src/requests/matchWords.ts), from the contract's own offers as src/api/matches.ts reads
// them: an offer's state at the server's time (T1), every card the same fields in the same order (T73),
// offers for an earlier version apart (T26), a withdrawal's words never saying why (FQ69), F33's
// changes, and which offers the buyer may still decline. Nothing of the offer the screens don't show
// (its note) gets past `theirOffer` (T9).
import { formatAmount } from "@monbro/domain/format";
import openapi from "@monbro/contracts/openapi.json";

import { theirOffer, type TheirOffer } from "../src/api/matches.ts";
import type { BuyerOfferBody } from "../src/api/shapes.ts";
import { tb } from "../src/copy/index.ts";
import {
  cardOf,
  changesOf,
  compareOf,
  isHistory,
  mayDecline,
  priceRowsOf,
  quantityOf,
  stateAt,
  statusOf,
  termsRowsOf,
  type RequestFacts,
} from "../src/requests/matchWords.ts";

type Operation = {
  operationId?: string;
  responses?: Record<string, { content?: Record<string, { examples?: Record<string, { value: unknown }> }> }>;
};

/** The contract's example of `getOffer` by its name (`active`, `revised`). */
function example(name: string): BuyerOfferBody {
  for (const methods of Object.values(openapi.paths as unknown as Record<string, Record<string, Operation>>))
    for (const operation of Object.values(methods))
      if (operation.operationId === "getOffer") {
        const value = operation.responses?.["200"]?.content?.["application/json"]?.examples?.[name]?.value;
        if (value) return value as BuyerOfferBody;
      }
  throw new Error(`no getOffer example ${name}`);
}

const at = (iso: string) => Date.parse(iso);
const active = theirOffer(example("active"));
const revised = theirOffer(example("revised"));
const offer = (more: Partial<TheirOffer> = {}): TheirOffer => ({ ...active, ...more });
const NOW = at("2026-12-02T09:30:00Z");
const request: RequestFacts = {
  title: "Téléviseur 43 pouces",
  revision: 1,
  quantity: 1,
  acceptsAlternatives: true,
};

test("only what B09 shows gets past theirOffer: never the shop's note; the buyer's own thread and the branch's public storefront by their ids (T9, 6c, slice 9)", () => {
  const body = example("active");
  const kept = JSON.stringify(theirOffer(body));
  expect(kept).not.toContain(body.note ?? "note");
  // Slice 9: the branch's public page (B31), opened from B09 by « Voir la boutique »; none without one.
  expect(theirOffer(body).storefrontId).toBe((body as unknown as { storefront_id: string }).storefront_id);
  const without = { ...body };
  delete without.storefront_id;
  expect(theirOffer(without).storefrontId).toBeNull();
  // Slice 6c: the thread between the buyer and this branch, opened from B09 (`thread_id`, the buyer's own).
  expect(theirOffer(body).threadId).toBe((body as unknown as { thread_id: string }).thread_id);
  expect(kept).not.toContain("merchant");
  expect(Object.keys(theirOffer(body)).sort()).toEqual(
    [
      "alternative",
      "branch",
      "condition",
      "fees",
      "id",
      "intentId",
      "intentRevision",
      "photos",
      "previous",
      "quantity",
      "receivedAt",
      "revisedAt",
      "state",
      "storefrontId",
      "threadId",
      "total",
      "unitPrice",
      "validUntil",
      "variant",
      "version",
      "warrantyMonths",
    ].sort(),
  );
  expect(revised.previous?.total).toBe(170_000);
  expect(revised.total).toBe(165_000);
});

test("an active offer reads expired from the instant its validity ends, by the server's time; any other state stays (T1)", () => {
  const until = at(active.validUntil);
  expect(stateAt(active, until - 1)).toBe("active");
  expect(stateAt(active, until)).toBe("expired");
  for (const state of ["to_reconfirm", "withdrawn", "declined", "reserved", "suspended"] as const)
    expect(stateAt(offer({ state }), until + 1)).toBe(state);
  // Past its validity, the card says so and when, and the stock no longer answers it.
  const card = cardOf(active, until);
  expect(card.state).toBe(tb("compare.badges.expired"));
  expect(card.rows.at(-1)?.value).toBe(tb("compare.notAvailable"));
  expect(card.expires.text.startsWith(tb("compare.expiredOn", { date: "" }).trim())).toBe(true);
});

test("every card has the same fields in the same order, whatever its state or kind; fees are summed (T73)", () => {
  const states = ["active", "to_reconfirm", "withdrawn", "declined", "reserved", "suspended"] as const;
  const labels = states.map((state) => cardOf(offer({ state }), NOW).rows.map((row) => row.label));
  for (const one of labels) expect(one).toEqual(labels[0]);
  expect(labels[0]).toEqual([
    tb("compare.condition"),
    tb("compare.warranty"),
    tb("compare.fees"),
    tb("compare.availability"),
  ]);
  const card = cardOf(
    offer({
      fees: [
        { label: "Installation", amount: 5_000 },
        { label: "Livraison", amount: 2_500 },
      ],
    }),
    NOW,
  );
  expect(card.rows[2]?.value).toBe(formatAmount(7_500));
  expect(card.total.text).toBe(formatAmount(170_000));
  expect(cardOf(offer({ alternative: true }), NOW).badge).toBe(tb("compare.badges.alternative"));
  expect(cardOf(active, NOW).badge).toBe(tb("compare.badges.active"));
  expect(cardOf(active, NOW).state).toBeNull();
  expect(cardOf(offer({ state: "reserved" }), NOW).rows[3]?.value).toBe(tb("compare.inStock"));
  expect(cardOf(offer({ state: "withdrawn" }), NOW).rows[3]?.value).toBe(tb("compare.notAvailable"));
});

test("offers for an earlier version of the request wait apart, after the change, in the server's order (T26; F31)", () => {
  const now = compareOf([active], request, NOW);
  expect(now.changed).toBeNull();
  expect(now.older).toEqual([]);
  expect(now.current.map((card) => card.id)).toEqual([active.id]);

  const edited: RequestFacts = { ...request, revision: 2, quantity: 2 };
  const waiting = offer({ id: "off_old", intentRevision: 1, state: "to_reconfirm" });
  const fresh = offer({ id: "off_new", intentRevision: 2, quantity: 2 });
  const view = compareOf([waiting, fresh], edited, NOW);
  expect(view.current.map((card) => card.id)).toEqual(["off_new"]);
  expect(view.older.map((group) => group.cards.map((card) => card.id))).toEqual([["off_old"]]);
  expect(view.older[0]?.heading).toBe(tb("compare.older", { count: "1" }));
  expect(view.changed).toBe(tb("compare.changedQuantity", { count: "2" }));
  // An edit that kept the quantity says only that the request changed.
  expect(compareOf([waiting], { ...request, revision: 2 }, NOW).changed).toBe(tb("compare.changedBody"));
  // An older offer no longer waiting (withdrawn) stays apart, without the change's card.
  expect(compareOf([offer({ intentRevision: 1, state: "withdrawn" })], edited, NOW).changed).toBeNull();
  // Offers for several earlier versions: one group for each quantity asked, the latest first.
  const third: RequestFacts = { ...request, revision: 3, quantity: 3 };
  const groups = compareOf(
    [
      offer({ id: "off_v1", intentRevision: 1, quantity: 1 }),
      offer({ id: "off_v2", intentRevision: 2, quantity: 2 }),
      offer({ id: "off_v3", intentRevision: 3, quantity: 3 }),
    ],
    third,
    NOW,
  ).older;
  expect(groups.map((group) => [group.heading, group.cards.map((card) => card.id)])).toEqual([
    [tb("compare.older", { count: "2" }), ["off_v2"]],
    [tb("compare.older", { count: "1" }), ["off_v1"]],
  ]);
  // Two versions that asked for the same quantity read as one group, never the same title twice.
  const same = compareOf(
    [offer({ id: "off_v1", intentRevision: 1 }), offer({ id: "off_v2", intentRevision: 2 })],
    third,
    NOW,
  ).older;
  expect(same.map((group) => group.cards.map((card) => card.id))).toEqual([["off_v1", "off_v2"]]);
});

test("a card kept as history says until when it was valid, never that it expires (F32)", () => {
  for (const state of ["withdrawn", "declined", "suspended"] as const)
    expect(
      cardOf(offer({ state }), NOW).expires.text.startsWith(tb("compare.oldValidUntil", { date: "" }).trim()),
    ).toBe(true);
  for (const state of ["active", "to_reconfirm", "reserved"] as const)
    expect(cardOf(offer({ state }), NOW).expires.text.startsWith(tb("compare.expires", { date: "" }).trim())).toBe(
      true,
    );
});

test("a withdrawal says FQ69's words for an earlier version and the neutral ones otherwise, never why", () => {
  const edited = { ...request, revision: 2 };
  const older = statusOf(offer({ state: "withdrawn", intentRevision: 1 }), edited, NOW);
  const current = statusOf(offer({ state: "withdrawn", intentRevision: 2 }), edited, NOW);
  expect(older?.title).toBe(tb("compare.withdrawnRevised"));
  expect(current?.title).toBe(tb("compare.withdrawnOther"));
  for (const status of [older, current]) expect(status?.body).toBe(tb("compare.historyNote"));
  expect(statusOf(active, request, NOW)).toBeNull();
  expect(statusOf(active, request, at(active.validUntil))?.title).toBe(tb("compare.expiredTitle"));
  expect(isHistory("withdrawn") && isHistory("declined") && isHistory("suspended")).toBe(true);
  expect(isHistory("active") || isHistory("expired") || isHistory("reserved") || isHistory("to_reconfirm")).toBe(false);
});

test("F33 states the total before and after, and each term changed or « inchangé » (T27)", () => {
  expect(changesOf(active, NOW)).toBeNull();
  const changes = changesOf(revised, NOW);
  expect(changes?.beforeLabel).toBe(tb("compare.before"));
  expect(changes?.before.text).toBe(formatAmount(170_000));
  expect(changes?.after.text).toBe(formatAmount(165_000));
  expect(changes?.totalChanged).toBe(true);
  expect(changes?.rows.map((row) => row.changed)).toEqual([false, false, false]);
  expect(changes?.rows[1]?.value).toBe(tb("compare.unchangedF", { value: tb("compare.months", { count: "12" }) }));
  const longer = changesOf({ ...revised, warrantyMonths: 24, condition: "used" }, NOW);
  expect(longer?.rows.map((row) => row.changed)).toEqual([true, true, false]);
  expect(longer?.rows[1]?.value).toBe(tb("compare.months", { count: "24" }));
});

test("a reconfirmation for another quantity labels the earlier total with its own quantity, read back from its terms", () => {
  expect(quantityOf({ unitPrice: 60_000, fees: [{ label: "Livraison", amount: 5_000 }], total: 125_000 })).toBe(2);
  expect(quantityOf({ unitPrice: 0, fees: [], total: 0 })).toBeNull();
  expect(quantityOf({ unitPrice: 60_000, fees: [], total: 100_000 })).toBeNull();
  const forTwo = offer({
    quantity: 2,
    unitPrice: 160_000,
    total: 325_000,
    previous: { ...(revised.previous as NonNullable<TheirOffer["previous"]>) },
  });
  const changes = changesOf(forTwo, NOW);
  expect(changes?.beforeLabel).toBe(tb("compare.oldTotalForOne"));
  expect(changes?.totalLabel).toBe(tb("compare.totalFor", { count: "2" }));
  expect(changes?.beforeSpoken.startsWith(tb("compare.oldTotalForOne"))).toBe(true);
});

test("the earlier version's own quantity, when the answer says it, wins over the one read back", () => {
  const before = revised.previous as NonNullable<TheirOffer["previous"]>;
  // Terms that read back as 2 articles, said to be for 1: the answer's word stands.
  const said = offer({
    quantity: 2,
    previous: { ...before, unitPrice: 60_000, fees: [], total: 120_000, quantity: 1 },
  });
  expect(changesOf(said, NOW)?.beforeLabel).toBe(tb("compare.oldTotalForOne"));
  // The same terms with no quantity said read back as 2, the offer's own: « Avant ».
  const unsaid = offer({
    quantity: 2,
    previous: { ...before, unitPrice: 60_000, fees: [], total: 120_000, quantity: null },
  });
  expect(changesOf(unsaid, NOW)?.beforeLabel).toBe(tb("compare.before"));
});

test("F29's price rows: the unit price, then each fee, or « Frais obligatoires » at 0 F CFA", () => {
  expect(priceRowsOf(active)).toEqual([
    { label: tb("compare.unitPrice"), value: formatAmount(165_000) },
    { label: "Installation", value: formatAmount(5_000) },
  ]);
  expect(priceRowsOf(offer({ fees: [] }))).toEqual([
    { label: tb("compare.unitPrice"), value: formatAmount(165_000) },
    { label: tb("compare.feesOwed"), value: formatAmount(0) },
  ]);
  // The terms start with the condition and end with the declared warranty, the variant's own
  // attributes between them.
  const terms = termsRowsOf(active);
  expect(terms[0]?.label).toBe(tb("compare.condition"));
  expect(terms.at(-1)?.label).toBe(tb("compare.warrantyDeclared"));
  expect(terms.slice(1, -1).map((row) => row.value)).toEqual(active.variant.attributes.map((one) => one.display));
});

test("the buyer may decline only an offer still in the comparison", () => {
  expect(mayDecline("active")).toBe(true);
  expect(mayDecline("to_reconfirm")).toBe(true);
  for (const state of ["withdrawn", "expired", "declined", "reserved", "suspended"] as const)
    expect(mayDecline(state)).toBe(false);
});
