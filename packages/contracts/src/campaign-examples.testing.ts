// What every example of a plan must agree on, whoever reads it: its buyers (./campaigns.test.ts) or its shop
// (./branch-campaigns.test.ts). Sources: spec §10 to §12; T1, T28, T31, T36.
import { expect } from "vitest";

import type { JsonObject } from "./document.ts";

const xof = (row: JsonObject, field: string) => row[field] as number;

/** `buyers` people who took `pieces` pieces of the plan `value`: one at least and `max_each` at most for each (ADR-095). */
export function apart(where: string, value: JsonObject, buyers: number, pieces: number): void {
  expect(buyers, where).toBeLessThanOrEqual(pieces);
  expect(pieces, where).toBeLessThanOrEqual(buyers * xof(value, "max_each"));
}

/** Its prices, from its minimum of buyers to its last place; the one marked, which is the price it gives; the next (ADR-085). */
export function pricesAgree(where: string, value: JsonObject): void {
  const tiers = value.tiers as JsonObject[];
  const confirmed = value.confirmed as number;
  // Made up for as long as the partner is the simulated one (T44).
  expect(value.simulated, where).toBe(true);
  expect(xof(value, "minimum"), where).toBeLessThanOrEqual(xof(value, "places"));
  expect(xof(value, "max_each"), where).toBeLessThanOrEqual(xof(value, "places"));
  if (value.state === "successful") expect(confirmed, where).toBeGreaterThanOrEqual(xof(value, "minimum"));
  if (value.state === "unsuccessful") expect(confirmed, where).toBeLessThan(xof(value, "minimum"));
  tiers.forEach((tier, i) => {
    const before = tiers[i - 1];
    expect(tier.from, where).toBe(before === undefined ? value.minimum : xof(before, "to") + 1);
    if (before !== undefined) expect(xof(tier, "unit_xof"), where).toBeLessThan(xof(before, "unit_xof"));
  });
  expect(tiers.at(-1)?.to, where).toBe(value.places);
  expect(tiers[0]?.unit_xof, where).toBe(value.maximum_xof);
  // No longer said by the server (ADR-107); while an example has one, it's above every price, for the pages that read it.
  if (value.starting_xof !== undefined) {
    expect(xof(value, "starting_xof"), where).toBeGreaterThan(xof(value, "maximum_xof"));
    expect(xof(value, "starting_xof"), where).toBeLessThanOrEqual(2 * xof(value, "maximum_xof"));
  }
  const online = value.upfront as JsonObject;
  // A deposit never passes the lowest price it can end at (T31).
  if (online.kind === "deposit")
    expect(xof(online, "amount_xof"), where).toBeLessThanOrEqual(tiers.at(-1)?.unit_xof as number);
  else expect(online.amount_xof, where).toBe(value.maximum_xof);
  const current = tiers.filter((tier) => tier.current === true);
  const over = ["unsuccessful", "cancelled"].includes(value.state as string);
  expect(current.length, where).toBe(over ? 0 : 1);
  if (current[0] === undefined) return;
  const reached = Math.max(xof(value, "minimum"), confirmed);
  expect(xof(current[0], "from") <= reached && reached <= xof(current[0], "to"), where).toBe(true);
  expect(current[0].unit_xof, where).toBe(value.final_xof ?? value.provisional_xof);
  const following = tiers[tiers.indexOf(current[0]) + 1];
  expect(value.next, where).toEqual(
    !["scheduled", "open"].includes(value.state as string) || following === undefined
      ? undefined
      : { missing: xof(following, "from") - confirmed, unit_xof: following.unit_xof },
  );
}

/** Its instants in their order, and its state where the server's clock puts it (T1). */
export function datesAgree(where: string, value: JsonObject, now: string): void {
  const opens = value.opens_at as string;
  const closes = value.closes_at as string;
  const pickup = value.pickup as JsonObject;
  expect(opens < closes && (value.cancel_before as string) <= closes, where).toBe(true);
  expect(closes < (value.result_expected_at as string), where).toBe(true);
  expect((value.result_expected_at as string) < (pickup.from as string), where).toBe(true);
  expect((pickup.from as string) < (pickup.until as string), where).toBe(true);
  const state = value.state as string;
  if (state === "scheduled") expect(now < opens, where).toBe(true);
  if (state === "open") expect(opens <= now && now < closes, where).toBe(true);
  if (["verifying", "successful", "unsuccessful"].includes(state)) expect(closes <= now, where).toBe(true);
  expect("decided_at" in value, where).toBe(["successful", "unsuccessful"].includes(state));
}
