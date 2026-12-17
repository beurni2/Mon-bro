// B22's words (src/requests/reservationWords.ts; docs/plans/stage-2-app-reservations.md, part 7a): the
// hold's length by FQ47's rule, the state by the server's time (T1), the refusals in the contract's
// order, and every amount whole, in F CFA, as said aloud (T47, T48).
import { formatAmount, spokenAmount } from "@monbro/domain/format";

import { FailureError } from "../src/api/query.ts";
import { tb } from "../src/copy/index.ts";
import {
  badgeOf,
  holdLine,
  newTotalLabel,
  payOf,
  pickupLines,
  referenceLine,
  refusalBody,
  refusalOf,
  stateAt,
  tickLabel,
} from "../src/requests/reservationWords.ts";
import { shownReference } from "../src/ui/reference.ts";

const SERVER = "2026-12-09T08:00:00.000Z";
const at = (iso: string) => Date.parse(iso);

test("the hold lasts 24 hours, or to the end of the next opening when the deadline is later (FQ47)", () => {
  expect(holdLine("2026-12-10T08:00:00.000Z", SERVER)).toBe(tb("reserve.holdDay"));
  // A minute's leeway for the time the answer took.
  expect(holdLine("2026-12-10T08:01:00.000Z", SERVER)).toBe(tb("reserve.holdDay"));
  expect(holdLine("2026-12-10T08:01:01.000Z", SERVER)).toBe(tb("reserve.holdOpening"));
  expect(holdLine("2026-12-10T18:00:00.000Z", SERVER)).toBe(tb("reserve.holdOpening"));
});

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
