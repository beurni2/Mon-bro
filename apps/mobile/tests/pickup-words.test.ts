// « Ma réservation »'s words (src/requests/pickupWords.ts; docs/plans/simple-reservation.md): the state as of
// now by the server's clock (T1), what the page shows in each, the check's amount as said aloud (T48), and
// the code heard digit by digit, never as a number.
import { formatAmount, spokenAmount } from "@monbro/domain/format";

import type { OwnReservation, TheirReservation } from "../src/api/reservations.ts";
import { tb } from "../src/copy/index.ts";
import { checkOf, codeSpoken, kindOf, reservationViewOf } from "../src/requests/pickupWords.ts";
import { dueOf } from "../src/requests/reservationWords.ts";
import { labPickup, labReserve } from "../fixtures/lab.ts";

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
/** The shop's name, once on the page: in its card, or beside the product when there is no card. */
const PLACE = "Wend Électronique · Pissy";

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

test("to collect: the amount, the shop, the deadline, then the code's card with the check naming the amount", () => {
  const view = reservationViewOf(full(), READY_AT);
  expect(view.kind).toBe("ready");
  expect(view.badge).toBe(tb("reserve.badges.reserved"));
  expect(view.status).toBeNull();
  expect(view.product.title).toBe(labPickup.reservation.product.variant.title);
  // The shop is named in its card alone.
  expect(view.product.lines).toEqual(["Neuf · quantité 1"]);
  expect(view.pickup?.title).toBe(PLACE);
  expect(view.pickup?.address).toBe(labPickup.reservation.pickup.address);
  expect(view.pay).toEqual(dueOf(125_000));
  expect(view.pay?.spoken).not.toContain(tb("reserve.payNothing"));
  expect(view.deadline?.text).toBe(tb("reserve.deadline", { date: "3\u00A0décembre à 14\u00A0h" }));
  expect(view.code).toBe("offer");
  expect(view.check).toEqual(checkOf(125_000));
  expect(view.check?.text).toContain(formatAmount(125_000));
  expect(view.check?.spoken).toContain(spokenAmount(125_000));
  expect(view.toReceipt).toBe(false);
  expect(view.resume).toBeNull();
});

test("not read now (F48): as last read, its code masked and nothing to check; from the kept list, no address", () => {
  const read = reservationViewOf(full(), READY_AT, { masked: true });
  expect(read.code).toBe("masked");
  expect(read.check).toBeNull();
  expect(read.pickup).not.toBeNull();
  const fromList = reservationViewOf(kept(), READY_AT, { masked: true });
  expect(fromList.code).toBe("masked");
  expect(fromList.pickup).toBeNull();
  // The kept card's photo, its shop and « Neuf · quantité 1 », but no address: the list has none.
  expect(fromList.product.photo.id).toBe(labPickup.reservation.product.variant.id);
  expect(fromList.product.lines).toEqual([PLACE, "Neuf · quantité 1"]);
  expect(fromList.product.title).toBe(labPickup.reservation.product.variant.title);
  expect(fromList.pay).toEqual(dueOf(125_000));
  // An ended one has no code: not read now, it reads as its state says.
  const ended = reservationViewOf(full(), Date.parse(labPickup.expiredAt), { masked: true });
  expect(ended.kind).toBe("expired");
  expect(ended.code).toBeNull();
});

test("expired and cancelled: what happened, no amount, no code, and the request it released while it's valid (F39, F41)", () => {
  const request = labReserve.request;
  const expiredAt = Date.parse(labReserve.expiredAt);
  const expired = reservationViewOf(full(), expiredAt, { request });
  expect(expired.status).toMatchObject({ icon: "clock", title: tb("reserve.expiredTitle") });
  expect(expired.status?.line?.text).toBe(tb("reserve.endedAt", { date: "3\u00A0décembre à 14\u00A0h" }));
  const cancelled = reservationViewOf(labReserve.cancelled, Date.parse(labReserve.cancelledAt), { request });
  expect(cancelled.status).toMatchObject({ icon: "check", title: tb("reserve.cancelledTitle"), line: null });
  for (const view of [expired, cancelled]) {
    expect(view.badge).toBeNull();
    expect([view.pay, view.pickup, view.deadline, view.code, view.check]).toEqual([null, null, null, null, null]);
    expect(view.product.lines).toEqual([PLACE, "Neuf · quantité 1"]);
    expect(view.resume?.title).toBe(request.title);
  }
  // Not read yet, over, or taken up again since: nothing to resume.
  expect(reservationViewOf(full(), expiredAt).resume).toBeNull();
  const over = { ...request, expiresAt: labReserve.expiredAt };
  expect(reservationViewOf(full(), expiredAt, { request: over }).resume).toBeNull();
  expect(reservationViewOf(full(), expiredAt, { request: { ...request, state: "reserved" } }).resume).toBeNull();
});

test("collected: when, once its purchase is read, and its receipt; from the kept list, no receipt (F46)", () => {
  const at = Date.parse(labPickup.collectedAt);
  expect(reservationViewOf(labPickup.collected, at).status?.line).toBeNull();
  const view = reservationViewOf(labPickup.collected, at, { handedOverAt: labPickup.handedOverAt });
  expect(view.status).toMatchObject({ icon: "check", edge: "confirmed", title: tb("pickup.collectedTitle") });
  expect(view.status?.line?.text).toBe(tb("pickup.collectedOn", { date: "3\u00A0décembre à 12\u00A0h" }));
  expect(view.code).toBeNull();
  expect(view.pay).toBeNull();
  expect(view.toReceipt).toBe(true);
  // The copy Mes réservations kept names no purchase.
  expect(reservationViewOf(kept({ state: "collected" }), READY_AT).toReceipt).toBe(false);
});

test("held by a case: the amount and the shop stay, no deadline and no code until it's decided (F47; spec §14, §17)", () => {
  const held = reservationViewOf(labPickup.held, Date.parse(labPickup.heldAt));
  expect(held.kind).toBe("held");
  expect(held.status).toMatchObject({
    icon: "warning",
    edge: "warn",
    title: tb("pickup.heldTitle"),
    body: tb("pickup.heldBody"),
  });
  expect(held.pay).toEqual(dueOf(125_000));
  expect(held.pickup).not.toBeNull();
  expect([held.badge, held.deadline, held.code, held.check]).toEqual([null, null, null, null]);
  const resolved = reservationViewOf(full({ state: "resolved" }), READY_AT);
  expect(resolved.status?.title).toBe(tb("reserve.resolvedBody"));
  expect(resolved.code).toBeNull();
});

test("an ordinary one that ended never leads to a payment: nothing was paid online (Stage 6)", () => {
  for (const state of ["expired", "cancelled", "resolved"] as const)
    expect(reservationViewOf(full({ state }), READY_AT).toPayment).toBe(false);
});

test("the shop suspended since: said while it can still be collected, never once held or ended (F43, FQ46)", () => {
  expect(reservationViewOf(labReserve.suspended, READY_AT)).toMatchObject({
    suspended: tb("reserve.suspendedBody"),
    code: "offer",
  });
  expect(reservationViewOf(full(), READY_AT).suspended).toBeNull();
  for (const more of [{ onHold: true }, { state: "cancelled" as const }])
    expect(reservationViewOf({ ...labReserve.suspended, ...more }, READY_AT).suspended).toBeNull();
});

test("the code is heard digit by digit", () => {
  const spoken = codeSpoken("000027");
  expect(spoken).toBe(tb("pickup.codeSpoken", { digits: "0, 0, 0, 0, 2, 7" }));
  expect(spoken).not.toContain("000027");
});
