// A payment the partner took back, and what two people settle on its case, for their tests (spec §17; FQ127;
// docs/plans/stage-4-corrections.md section 5), over a payment's world (../money/payment-world.ts).
import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { answered, ask, readAs, someone, type Json } from "../money/asks.ts";
import { decided, two, WHY } from "../money/correction-world.ts";
import { MINUTE, paid, type PaymentWorld, type Seen } from "../money/payment-world.ts";
import { paidShop } from "../money/payout-world.ts";
import { nextDay } from "../money/statement-world.ts";
import { send, shopsCases, staff, studioCase, studioPath, type Shop } from "./money-cases.ts";

export type Bears = "shop_bears" | "loss";
/** What a shop reads of each. */
export const TOLD = {
  shop_bears: "Le paiement repris par le prestataire reste à la charge de la boutique.",
  loss: "Le paiement repris n'est pas à la charge de la boutique.",
} as const satisfies Record<Bears, string>;

/**
 * A sale of 15 000 at `xof` in the end, handed over or not, whose refund the partner makes as `refund` says, with its shop's
 * owner and two people of finance's.
 */
export async function saleAt(
  world: PaymentWorld,
  xof = 15_000,
  handedOver = true,
  refund: Parameters<PaymentWorld["plays"]["play"]>[2] = "success",
) {
  const shop = await paidShop(world);
  const its = await paid(world, { branchId: shop.branch, variantId: shop.variant });
  await world.plays.play("refund", its.payment.reference, refund);
  await its.price(xof);
  if (handedOver) expect(await its.handOver()).toBe(true);
  await world.pass(MINUTE);
  return { ...its, shop, owner: await staff(world, shop, "owner"), ...(await two(world)) };
}
/** The partner takes a payment back, and says so in a message. */
export async function takenBack(world: PaymentWorld, { theirs }: Pick<Seen, "theirs">): Promise<void> {
  await world.plays.takeBack(theirs ?? "");
  await world.pass(MINUTE);
}
/** And its statement of that day says so too. */
export async function takenBackOnStatement(world: PaymentWorld, payment: Pick<Seen, "theirs">): Promise<void> {
  await takenBack(world, payment);
  await nextDay(world);
}

/** The case about a payment taken back, as that payment's page names it. */
export async function recoveryOf(world: PaymentWorld, who: string, paymentId: string): Promise<string> {
  const page = readAs("getStudioPayment", await ask(world, who, "GET", `/v1/studio/payments/${paymentId}`));
  return (page["recovery_case"] as { id: string }).id;
}
export const moneyOf = async (world: PaymentWorld, who: string, caseId: string) =>
  (await studioCase(world, who, caseId))["money"] as Json;
/** What may be proposed on it, by kind, with what each would do. */
export const offeredOn = async (world: PaymentWorld, who: string, caseId: string): Promise<Json> => {
  const options = (await moneyOf(world, who, caseId))["correction_options"] as { kind: string; effect: Json }[];
  return Object.fromEntries(options.map(({ kind, effect }) => [kind, effect]));
};
/** The shop's own case about it, among those of its branch. */
export async function shopsOf(world: PaymentWorld, who: string, shop: Shop): Promise<Json> {
  const items = (await shopsCases(world, who, shop))["items"] as Json[];
  const [its, ...others] = items.filter(({ kind }) => kind === "payment_taken_back");
  if (its === undefined || others.length > 0) throw new Error(`${String(others.length + 1)} such cases, or none`);
  return answered(world, who, "getBranchCase", `/v1/branches/${shop.branch}/support-cases/${its["id"] as string}`);
}

/** Who bears it, proposed on a case read at `version`. */
export const proposingOn = (
  world: PaymentWorld,
  who: string,
  caseId: string,
  kind: string,
  version: unknown,
  {
    key = randomUUID(),
    told = kind === "shop_bears" ? TOLD.shop_bears : TOLD.loss,
  }: { key?: string; told?: string } = {},
) =>
  send(
    ...([
      world,
      who,
      `${studioPath}/${caseId}/corrections`,
      { kind, reason: WHY, shop_message: told },
      { version: Number(version), key },
    ] as const),
  );
/** The same, as the case reads now: the correction that then waits. */
export async function proposedOn(world: PaymentWorld, who: string, caseId: string, kind: Bears): Promise<Json> {
  const { version } = await studioCase(world, who, caseId);
  const after = readAs("proposeStudioCaseCorrection", await proposingOn(world, who, caseId, kind, version));
  const all = (after["money"] as Json)["corrections"] as Json[];
  const waiting = all.find(({ state }) => state === "proposed");
  expect(waiting).toMatchObject({ kind, case_id: caseId });
  return waiting ?? {};
}
/** One person proposes it, another approves it: the correction, approved. */
export const settledOn = async (
  world: PaymentWorld,
  { author, approver }: { readonly author: string; readonly approver: string },
  caseId: string,
  kind: Bears,
): Promise<Json> => decided(world, approver, (await proposedOn(world, author, caseId, kind))["id"], "approve");

/** Someone of support's. */
export const support = (world: PaymentWorld) => someone(world, "support");
