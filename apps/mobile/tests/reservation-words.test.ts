// B22's words (src/requests/reservationWords.ts; docs/plans/stage-2-app-reservations.md, part 7a): the
// hold's length by FQ47's rule, the state by the server's time (T1), the refusals in the contract's
// order, and every amount whole, in F CFA, as said aloud (T47, T48). Slice 7b: the list's two parts,
// Accueil's pickup due today in branch time, and each card's words by state. Ventes' one list, its
// search and M12 / Libérée for the branch's staff (ADR-108).
import { formatAmount, spokenAmount } from "@monbro/domain/format";

import { FailureError } from "../src/api/query.ts";
import { tb } from "../src/copy/index.ts";
import {
  badgeOf,
  dueToday,
  newTotalLabel,
  payOf,
  pickupLines,
  referenceLine,
  refusalBody,
  refusalOf,
  reservationCardOf,
  splitReservations,
  stateAt,
  tickLabel,
} from "../src/requests/reservationWords.ts";
import type { OwnReservation, ShopReservation } from "../src/api/reservations.ts";
import { opensOf, releasedOf, salesFound, salesOf, shopCardOf } from "../src/pro/reservationWords.ts";
import { shownReference } from "../src/ui/reference.ts";

const SERVER = "2026-12-09T08:00:00.000Z";
const at = (iso: string) => Date.parse(iso);

test("a reservation still reserved reads expired from its deadline by the server's time, unless a case holds it (T1)", () => {
  const one = { state: "reserved" as const, deadline: "2026-12-10T08:00:00.000Z", onHold: false };
  expect(stateAt(one, at("2026-12-10T07:59:59.999Z"))).toBe("reserved");
  expect(stateAt(one, at("2026-12-10T08:00:00.000Z"))).toBe("expired");
  expect(stateAt({ ...one, onHold: true }, at("2026-12-11T08:00:00.000Z"))).toBe("reserved");
  for (const state of ["cancelled", "collected", "resolved", "expired"] as const)
    expect(stateAt({ ...one, state }, at("2026-12-11T08:00:00.000Z"))).toBe(state);
});

test("each state has its own badge", () => {
  const badges = (["reserved", "expired", "cancelled", "collected", "resolved"] as const).map(badgeOf);
  expect(new Set(badges).size).toBe(5);
  expect(badgeOf("reserved")).toBe("À retirer");
  expect(badgeOf("expired")).toBe("Réservation expirée");
  expect(badgeOf("cancelled")).toBe("Annulée");
});

test("amounts are whole F CFA, shown and said; F40 names the quantity and the total ticked", () => {
  expect(payOf(165_000).text).toBe(formatAmount(165_000));
  expect(payOf(165_000).spoken).toBe(tb("reserve.paySpoken", { amount: spokenAmount(165_000) }));
  expect(newTotalLabel(1)).toBe(tb("reserve.newTotalForOne"));
  expect(newTotalLabel(3)).toBe(tb("reserve.newTotalFor", { count: "3" }));
  expect(tickLabel(135_000).text).toBe(tb("reserve.tick", { amount: formatAmount(135_000) }));
  expect(tickLabel(135_000).spoken).toBe(tb("reserve.tick", { amount: spokenAmount(135_000) }));
});

test("the branch's card: the address, the landmark when there is one, then the week", () => {
  const hours = [{ day: "monday" as const, opens: "08:00", closes: "18:00" }];
  expect(pickupLines({ address: "Rue 12", landmark: "Face au marché", hours })).toMatchObject({
    address: "Rue 12",
    landmark: tb("reserve.landmark", { landmark: "Face au marché" }),
  });
  expect(pickupLines({ address: "Rue 12", landmark: null, hours }).landmark).toBeNull();
  expect(pickupLines({ address: "Rue 12", landmark: null, hours: [] }).hours).toEqual([]);
});

test("a shop that has moved since: its new address first, then the one agreed (FQ176; T72)", () => {
  const before = { address: "Rue 12", landmark: "Face au marché", hours: [] };
  expect(pickupLines({ ...before, movedTo: { address: "Rue 40", landmark: "Près de la station" } })).toEqual({
    address: "Nouvelle adresse\u00a0: Rue 40",
    landmark: tb("reserve.landmark", { landmark: "Près de la station" }),
    before: "Ancienne adresse\u00a0: Rue 12",
    hours: [],
  });
  // The landmark of the old address is never said of the new one.
  expect(pickupLines({ ...before, movedTo: { address: "Rue 40", landmark: null } }).landmark).toBeNull();
  // An older copy on the phone has no word of it.
  for (const same of [before, { ...before, movedTo: null }])
    expect(pickupLines(same)).toMatchObject({ address: "Rue 12", before: null });
});

test("the reference is shown kept whole and said sign by sign (FQ48)", () => {
  expect(referenceLine("K7QM-4TXD").text).toBe(tb("reserve.referenceLine", { reference: shownReference("K7QM-4TXD") }));
  expect(referenceLine("K7QM-4TXD").spoken).not.toContain("K7QM");
});

test.each([
  [{ kind: "missing", param: null }, { kind: "gone" }],
  [{ kind: "stateConflict" }, { kind: "conflict" }],
  [
    { kind: "stockConflict", available: 2 },
    { kind: "stock", available: 2 },
  ],
  [
    { kind: "stockConflict", available: null },
    { kind: "stock", available: null },
  ],
  [
    { kind: "rateLimited", waitSeconds: 30 },
    { kind: "rateLimited", waitSeconds: 30 },
  ],
  [{ kind: "offline" }, { kind: "unconfirmed" }],
  [{ kind: "unavailable" }, { kind: "unconfirmed" }],
  [{ kind: "rule", code: "OFFER_STALE", param: null, missing: [], attemptsLeft: null }, { kind: "stale" }],
  [{ kind: "rule", code: "INTENT_EXPIRED", param: null, missing: [], attemptsLeft: null }, { kind: "expired" }],
  [{ kind: "invalid", param: "accepted_total_xof" }, { kind: "failed" }],
  [{ kind: "versionConflict", currentVersion: 2 }, { kind: "failed" }],
] as const)("a refusal %j reads %j", (failure, refusal) => {
  expect(refusalOf(new FailureError(failure as never))).toEqual(refusal);
});

test("every refusal that ends the review has its own words, and none names a reason the buyer can't read (T8)", () => {
  const words = (["gone", "conflict", "stale", "expired"] as const).map(refusalBody);
  expect(new Set(words).size).toBe(4);
  for (const one of words) expect(one).not.toMatch(/budget|concurren|autre acheteur/i);
  expect(refusalBody("failed")).toBe(refusalBody("conflict"));
});

// Slice 7b: the buyer's reservations, as Mes réservations and Accueil list them.

const own = (more: Partial<OwnReservation> = {}): OwnReservation => ({
  id: "res_1",
  reference: "K7QM-4TXD",
  state: "reserved",
  branch: { id: "bra_wend", name: "Wend Électronique", zone: "Pissy" },
  title: "Hisense 43″ Smart TV Wi-Fi",
  photo: { kind: "variant", id: "var_hisense_43", title: "Hisense 43″ Smart TV Wi-Fi", attributes: [], required: [] },
  condition: "new",
  quantity: 1,
  amountDue: 125_000,
  deadline: "2026-12-09T14:00:00.000Z",
  onHold: false,
  ...more,
});

test("a pickup is due today when it is to collect, not held by a case, and its deadline falls today in branch time (ux §05)", () => {
  const now = at(SERVER);
  expect(dueToday(own(), now)).toBe(true);
  // The last minute of the day, and the first of the next (Ouagadougou is UTC+0).
  expect(dueToday(own({ deadline: "2026-12-09T23:59:00.000Z" }), now)).toBe(true);
  expect(dueToday(own({ deadline: "2026-12-10T00:00:00.000Z" }), now)).toBe(false);
  // Past its deadline by the server's time: expired, not due (T1).
  expect(dueToday(own({ deadline: "2026-12-09T08:00:00.000Z" }), now)).toBe(false);
  expect(dueToday(own({ onHold: true }), now)).toBe(false);
  for (const state of ["cancelled", "collected", "resolved", "expired"] as const)
    expect(dueToday(own({ state }), now)).toBe(false);
  // Read just after midnight, a deadline that morning is today's; the day before's is not.
  expect(dueToday(own({ deadline: "2026-12-10T09:00:00.000Z" }), at("2026-12-10T00:00:00.000Z"))).toBe(true);
});

test("À retirer keeps the server's order; one that lapsed since the read heads the history; a held one stays to collect", () => {
  const due = own({ id: "res_due" });
  const held = own({ id: "res_held", deadline: "2026-12-09T07:00:00.000Z", onHold: true });
  const lapsing = own({ id: "res_lapsing", deadline: "2026-12-09T09:00:00.000Z" });
  const cancelled = own({ id: "res_cancelled", state: "cancelled" });
  const before = splitReservations([lapsing, due, held, cancelled], at(SERVER));
  expect(before.due.map((one) => one.id)).toEqual(["res_lapsing", "res_due", "res_held"]);
  expect(before.history.map((one) => one.id)).toEqual(["res_cancelled"]);
  const after = splitReservations([lapsing, due, held, cancelled], at("2026-12-09T09:00:00.000Z"));
  expect(after.due.map((one) => one.id)).toEqual(["res_due", "res_held"]);
  expect(after.history.map((one) => one.id)).toEqual(["res_lapsing", "res_cancelled"]);
  // Two that lapsed since the read: the last ended first, as the next read gives them.
  const later = splitReservations([lapsing, due, held, cancelled], at("2026-12-09T14:00:00.000Z"));
  expect(later.history.map((one) => one.id)).toEqual(["res_due", "res_lapsing", "res_cancelled"]);
});

test("a card to collect says what the counter collects and until when; an expired one when it ended; none its reference", () => {
  const now = at(SERVER);
  const live = reservationCardOf(own(), now);
  expect(live.badge).toBe(tb("reserve.badges.reserved"));
  expect(live.place).toBe("Wend Électronique · Pissy");
  // F38's and F01's line under the branch, now that the list carries the product (the api lane's PR #184).
  expect(live.line).toBe("Neuf · quantité 1");
  expect(live.spoken).toContain("Neuf · quantité 1");
  expect(live.photo.id).toBe("var_hisense_43");
  expect(reservationCardOf(own({ condition: "used", quantity: 2 }), now).line).toBe("D’occasion · quantité 2");
  expect(live.pay).toEqual({
    text: formatAmount(125_000),
    spoken: tb("reserve.dueSpoken", { amount: spokenAmount(125_000) }),
  });
  expect(live.deadline?.text).toBe(tb("reserve.before", { date: "9\u00A0décembre à 14\u00A0h" }));
  expect(live.deadline?.spoken).toBe(tb("reserve.before", { date: "mercredi 9\u00A0décembre\u00A02026 à 14\u00A0h" }));
  expect(live.held).toBeNull();
  expect(live.ended).toBeNull();
  expect(live.spoken).toContain(live.pay?.spoken);
  // The reference is on the reservation's own page, for the counter (ADR-067).
  expect(JSON.stringify(live)).not.toMatch(/K ?7 ?Q ?M/u);

  const held = reservationCardOf(own({ onHold: true }), now);
  expect(held.held).toBe(tb("reserve.onHoldBody"));
  expect(held.pay).not.toBeNull();

  const lapsed = reservationCardOf(own({ deadline: "2026-12-09T07:00:00.000Z" }), now);
  expect(lapsed.badge).toBe(tb("reserve.badges.expired"));
  expect(lapsed.pay).toBeNull();
  expect(lapsed.deadline).toBeNull();
  expect(lapsed.ended?.text).toBe(tb("reserve.endedAt", { date: "9\u00A0décembre à 7\u00A0h" }));
  expect(lapsed.ended?.spoken).toBe(tb("reserve.endedAt", { date: "mercredi 9\u00A0décembre\u00A02026 à 7\u00A0h" }));
  expect(lapsed.spoken).toContain(lapsed.ended?.spoken);
  for (const state of ["cancelled", "collected", "resolved"] as const) {
    const card = reservationCardOf(own({ state, amountDue: 0, endedAt: "2026-12-08T11:16:00.000Z" }), now);
    expect(card.badge).toBe(badgeOf(state));
    expect(card.pay).toBeNull();
    expect(card.deadline).toBeNull();
    expect(card.ended?.text).toBe(tb("reserve.endedAt", { date: "8\u00A0décembre à 11:16" }));
    expect(card.spoken).toContain(card.ended?.spoken);
    expect(card.spoken).not.toContain("0 franc");
    // A copy kept before the list said when: no time, never its deadline in its place.
    expect(reservationCardOf(own({ state, amountDue: 0 }), now).ended).toBeNull();
  }
  // One the server read expired ended when the server says; on a copy from before, at its deadline.
  const expired = { state: "expired", deadline: "2026-12-09T07:00:00.000Z" } as const;
  expect(reservationCardOf(own({ ...expired, endedAt: "2026-12-09T07:30:00.000Z" }), now).ended?.text).toBe(
    tb("reserve.endedAt", { date: "9\u00A0décembre à 07:30" }),
  );
  expect(reservationCardOf(own(expired), now).ended).toEqual(lapsed.ended);
});

// Slice 7c: M12's words for the branch's staff (src/pro/reservationWords.ts).
/** A time's words with its no-break spaces as plain ones (« 14 h » keeps its number to its unit). */
const plain = (text: string | undefined) => text?.replace(/\s/gu, " ");
const shop = (more: Partial<ShopReservation> = {}): ShopReservation => ({
  id: "res_1",
  reference: "R3K8-4TXD",
  state: "reserved",
  variantId: "var_polo_m",
  title: "Polo en coton",
  attributes: [
    { type: "choice", label: "Taille", display: "Taille M", on_card: true },
    { type: "choice", label: "Matière", display: "coton", on_card: true },
    { type: "choice", label: "Coupe", display: "droite", on_card: false },
  ],
  condition: "new",
  quantity: 1,
  amountDue: 7_500,
  deadline: "2026-12-09T14:00:00.000Z",
  onHold: false,
  stockException: false,
  purchaseId: "pur_1",
  ...more,
});

const LATE = { late: true, simulated: true };
test("Ventes' two views go by the state as of now: to hand over by the nearest deadline, a plan's late ones after, a case's last; the rest is over", () => {
  const items = [
    shop({ id: "res_held", onHold: true, deadline: "2026-12-09T07:00:00.000Z" }),
    shop({ id: "res_late", deadline: "2026-12-09T07:30:00.000Z", plan: LATE }),
    shop({ id: "res_1", deadline: "2026-12-09T09:00:00.000Z" }),
    shop({ id: "res_2" }),
    shop({ id: "res_3", state: "collected", amountDue: 0 }),
    shop({ id: "res_4", state: "cancelled" }),
    shop({ id: "res_5", state: "expired", deadline: "2026-12-08T09:00:00.000Z" }),
  ];
  const ids = (now: string, view: "ready" | "done") => salesOf(items, at(now), view).cards.map((card) => card.id);
  const labels = (now: string) => salesOf(items, at(now), "ready").views.map((one) => plain(one.label));
  expect(ids(SERVER, "ready")).toEqual(["res_1", "res_2", "res_late", "res_held"]);
  expect(ids(SERVER, "done")).toEqual(["res_3", "res_4", "res_5"]);
  // The number is of those that can be handed over, as Accueil counts them.
  expect(labels(SERVER)).toEqual(["À remettre · 3", "Terminées"]);
  // At 09:00 the first lapses: it's over at that instant.
  expect(ids("2026-12-09T09:00:00.000Z", "ready")).toEqual(["res_2", "res_late", "res_held"]);
  expect(ids("2026-12-09T09:00:00.000Z", "done")).toEqual(["res_1", "res_3", "res_4", "res_5"]);
  expect(labels("2026-12-09T09:00:00.000Z")).toEqual(["À remettre · 2", "Terminées"]);
  const none = salesOf([], at(SERVER), "done");
  expect([none.views.map((one) => one.label), none.none]).toEqual([
    ["À remettre", "Terminées"],
    "Aucune réservation terminée.",
  ]);
});

test("a number typed in any case, with or without its dash, finds its reservation in either view", () => {
  const items = [
    shop({ id: "res_done", reference: "R3K8-9AAA", state: "collected" }),
    shop({ id: "res_due", reference: "R3K8-4TXD" }),
    shop({ id: "res_other", reference: "H6PD-2QNC" }),
  ];
  const found = (typed: string) => salesFound(items, at(SERVER), typed).map((card) => card.id);
  expect(found("r3k8")).toEqual(["res_due", "res_done"]);
  expect(found("R3K8 4TXD")).toEqual(["res_due"]);
  expect(found("84tx")).toEqual(["res_due"]);
  expect(found("ZZZZ")).toEqual([]);
  expect(found(" - ")).toEqual([]);
});

test("a card says what the counter collects while it's to hand over, and how it ended once it's over", () => {
  const now = at(SERVER);
  const due = shopCardOf(shop(), now);
  expect(due.amount).toEqual({
    text: `${formatAmount(7_500)} à encaisser`,
    spoken: `${spokenAmount(7_500)} à encaisser`,
  });
  expect(shopCardOf(shop({ amountDue: 0 }), now).amount?.text).toBe("Rien à encaisser");
  expect(plain(due.time?.text)).toBe("Retrait avant le 9 décembre à 14 h");
  expect(due.reference.text).toBe(`Réservation ${shownReference("R3K8-4TXD")}`);
  expect(due.reference.spoken).toBe("Réservation R 3 K 8, 4 T X D");
  // What the variant's card names, the condition, the quantity.
  expect(plain(due.line)).toBe("Taille M · coton · Neuf · quantité 1");
  expect(plain(shopCardOf(shop({ attributes: [], condition: "used", quantity: 2 }), now).line)).toBe(
    "D’occasion · quantité 2",
  );
  expect([due.opens, due.photo, due.status]).toEqual(["Ouvrir cette réservation", null, null]);
  const image = { kind: "exact" as const, alt: "Polo en coton", url: "https://images.example/polo.jpg" };
  expect(shopCardOf(shop({ image }), now).photo).toEqual(image);
  const held = shopCardOf(shop({ onHold: true, deadline: "2026-12-09T07:00:00.000Z" }), now);
  expect([held.time, held.held]).toEqual([null, "Ne pas remettre · problème signalé"]);
  expect(held.spoken).toContain(", Ne pas remettre · problème signalé. ");
  const short = shopCardOf(shop({ stockException: true }), now);
  expect(short.problem).toBe("Il manque des unités en stock pour cette réservation.");
  expect(short.spoken).toContain(short.problem);
  const lapsed = shopCardOf(shop({ deadline: "2026-12-09T07:00:00.000Z", stockException: true }), now);
  expect([lapsed.amount, lapsed.status, plain(lapsed.time?.text)]).toEqual([
    null,
    "Expirée",
    "Délai passé le 9 décembre à 7 h",
  ]);
  expect(lapsed.spoken).toContain(", Expirée. ");
  // A stock exception only matters while it can still be collected.
  expect(lapsed.problem).toBeNull();
  const cancelled = shopCardOf(shop({ state: "cancelled" }), now);
  expect([cancelled.amount, cancelled.time, cancelled.status]).toEqual([null, null, "Annulée"]);
  const collected = shopCardOf(shop({ state: "collected", amountDue: 0 }), now);
  expect([collected.amount, collected.time, collected.status, collected.opens]).toEqual([
    null,
    null,
    "Retirée",
    "Ouvrir le reçu",
  ]);
});

test("where a card leads: the counter for one to hand over, handed over or a plan's; its own page once released; nowhere once a case closed it", () => {
  const to = (more: Partial<ShopReservation>) => opensOf(shop(more), at(SERVER));
  expect([to({}), to({ onHold: true }), to({ state: "collected" }), to({ state: "resolved", plan: LATE })]).toEqual([
    "counter",
    "counter",
    "counter",
    "counter",
  ]);
  expect([to({ state: "expired" }), to({ state: "cancelled" }), to({ state: "resolved" })]).toEqual([
    "released",
    "released",
    null,
  ]);
  expect(shopCardOf(shop({ state: "resolved" }), at(SERVER)).opens).toBeNull();
});

test("M12 / Libérée is only for one released: its card as the list has it, which opens nothing, and its units back once", () => {
  const now = at(SERVER);
  expect(releasedOf(shop(), now)).toBeNull();
  expect(releasedOf(shop({ state: "collected" }), now)).toBeNull();
  const expired = releasedOf(shop({ deadline: "2026-12-09T07:00:00.000Z", quantity: 3 }), now);
  expect([expired?.card.title, plain(expired?.card.line), expired?.card.opens]).toEqual([
    "Polo en coton",
    "Taille M · coton · Neuf · quantité 3",
    null,
  ]);
  expect(expired?.units).toBe("3 unités sont de nouveau libres");
  expect(plain(expired?.card.time?.text)).toBe("Délai passé le 9 décembre à 7 h");
  expect(expired?.cancelled).toBeNull();
  const cancelled = releasedOf(shop({ state: "cancelled", condition: "used" }), now);
  expect(plain(cancelled?.card.line)).toBe("Taille M · coton · D’occasion · quantité 1");
  expect(cancelled?.units).toBe("1 unité est de nouveau libre");
  expect(cancelled?.card.time).toBeNull();
  expect(cancelled?.cancelled).toBe("L’acheteur a annulé cette réservation.");
});
