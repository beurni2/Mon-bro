// B23's words (src/requests/pickupWords.ts; docs/plans/stage-2-app-pickup.md, part 8a): the state as
// of now by the server's clock (T1), each of F44 to F48's views, the check's amount as said aloud
// (T48), and the code heard digit by digit, never as a number.
import { formatAmount, spokenAmount } from "@monbro/domain/format";

import type { OwnReservation, TheirReservation } from "../src/api/reservations.ts";
import { tb } from "../src/copy/index.ts";
import { checkOf, codeSpoken, kindOf, pickupViewOf, validOf } from "../src/requests/pickupWords.ts";
import { dueOf } from "../src/requests/reservationWords.ts";
import { labPickup } from "../fixtures/lab.ts";

const READY_AT = Date.parse(labPickup.readyAt);
const full = (more: Partial<TheirReservation> = {}): TheirReservation => ({ ...labPickup.reservation, ...more });
const kept = (more: Partial<OwnReservation> = {}): OwnReservation => ({
  id: labPickup.reservation.id,
  reference: labPickup.reservation.reference,
  state: "reserved",
  branch: labPickup.reservation.branch,
  title: labPickup.reservation.product.variant.title,
  photo: labPickup.reservation.product.variant,
  condition: "new",
  quantity: 1,
  amountDue: 125_000,
  deadline: labPickup.reservation.deadline,
  onHold: false,
  ...more,
});
const online = { offline: false, handedOverAt: null };

test("the state is the reservation's as of now: ready, held by a case, or expired at its deadline (T1)", () => {
  const deadline = Date.parse(labPickup.reservation.deadline);
  expect(kindOf(full(), READY_AT)).toBe("ready");
  expect(kindOf(full(), deadline - 1)).toBe("ready");
  expect(kindOf(full(), deadline)).toBe("expired");
  // A case holds it past its deadline: it waits for the decision (spec §14, §17).
  expect(kindOf(full({ onHold: true }), deadline + 3_600_000)).toBe("held");
  for (const state of ["collected", "cancelled", "resolved", "expired"] as const)
    expect(kindOf(full({ state }), READY_AT)).toBe(state);
});

test("F44, as part 5's F07 draws it: ready, the product's head, the amount without « Rien à payer maintenant. », the code's card with the check naming the amount, B22 one tap away", () => {
  const view = pickupViewOf(full(), READY_AT, online);
  expect(view.kind).toBe("ready");
  expect(view.badge).toBe(tb("pickup.badges.ready"));
  expect(view.heading).toBe(tb("pickup.readyTitle"));
  expect(view.product?.title).toBe(labPickup.reservation.product.variant.title);
  expect(view.now).toBeNull();
  expect(view.pay).toEqual(dueOf(125_000));
  expect(view.pay?.spoken).not.toContain(tb("reserve.payNothing"));
  expect(view.pickup?.address).toBe(labPickup.reservation.pickup.address);
  expect(view.deadline).not.toBeNull();
  expect(view.code).toBe("offer");
  expect(view.check).toEqual(checkOf(125_000));
  expect(view.check?.text).toContain(formatAmount(125_000));
  expect(view.check?.spoken).toContain(spokenAmount(125_000));
  expect(view.toReservation).toBe(true);
});

test("F48: offline, a reservation to collect is shown as last read, its code masked; from the kept list, no address", () => {
  const read = pickupViewOf(full(), READY_AT, { offline: true, handedOverAt: null });
  expect(read.code).toBe("masked");
  expect(read.heading).toBe(tb("pickup.offlineTitle"));
  expect(read.badge).toBeNull();
  expect(read.check).toBeNull();
  expect(read.pickup).not.toBeNull();
  expect(read.toReservation).toBe(false);
  const fromList = pickupViewOf(kept(), READY_AT, { offline: true, handedOverAt: null });
  expect(fromList.code).toBe("masked");
  expect(fromList.pickup).toBeNull();
  // The kept card's photo and « Neuf · quantité 1 » (the list carries the product since the api
  // lane's PR #184), but no address: the list has none.
  expect(fromList.product?.photo.id).toBe(labPickup.reservation.product.variant.id);
  expect(fromList.product?.lines).toContain("Neuf · quantité 1");
  expect(fromList.product?.title).toBe(labPickup.reservation.product.variant.title);
  // An ended one needs no code: offline, it reads as its state says.
  const ended = pickupViewOf(full(), Date.parse(labPickup.expiredAt), { offline: true, handedOverAt: null });
  expect(ended.kind).toBe("expired");
  expect(ended.code).toBe("held");
});

test("F45, F46, F47: expired, handed over and held each hold the code back and lead to B22", () => {
  const expired = pickupViewOf(full(), Date.parse(labPickup.expiredAt), online);
  expect(expired.heading).toBe(tb("pickup.expiredTitle"));
  expect(expired.status?.title).toBe(tb("pickup.expiredCard"));
  expect(expired.status?.line?.text).toBe(tb("pickup.expiredLine", { date: "3\u00A0décembre à 14\u00A0h" }));
  expect(expired.code).toBe("held");
  expect(expired.check).toBeNull();

  const collectedAt = Date.parse(labPickup.collectedAt);
  const unread = pickupViewOf(labPickup.collected, collectedAt, online);
  expect(unread.collectedOn).toBeNull();
  const collected = pickupViewOf(labPickup.collected, collectedAt, {
    offline: false,
    handedOverAt: labPickup.handedOverAt,
  });
  expect(collected.heading).toBe(tb("pickup.collectedTitle"));
  expect(collected.collectedOn?.text).toBe(tb("pickup.collectedOn", { date: "3\u00A0décembre à 12\u00A0h" }));
  expect(collected.code).toBeNull();

  const held = pickupViewOf(labPickup.held, Date.parse(labPickup.heldAt), online);
  expect(held.kind).toBe("held");
  expect(held.status?.warn).toBe(true);
  expect(held.pay).not.toBeNull();
  expect(held.code).toBe("held");
  expect(held.check).toBeNull();
  for (const view of [expired, held]) expect(view.toReservation).toBe(true);
  for (const view of [expired, held]) expect(view.toReceipt).toBe(false);
  // Slice 8c: F46's « Voir mon reçu », read with its purchase; the copy Mes réservations kept names none.
  expect(collected.toReceipt).toBe(true);
  expect(collected.toReservation).toBe(false);
  const keptCollected = pickupViewOf(kept({ state: "collected" }), READY_AT, { offline: false, handedOverAt: null });
  expect(keptCollected.kind).toBe("collected");
  expect(keptCollected.toReceipt).toBe(false);
  expect(keptCollected.toReservation).toBe(true);
});

test("the code is heard digit by digit, and its validity is its reservation's deadline", () => {
  const spoken = codeSpoken("000027");
  expect(spoken).toBe(tb("pickup.codeSpoken", { digits: "0, 0, 0, 0, 2, 7" }));
  expect(spoken).not.toContain("000027");
  expect(validOf(labPickup.reservation.deadline, READY_AT).text).toBe(
    tb("pickup.valid", { date: "3\u00A0décembre à 14\u00A0h" }),
  );
});
