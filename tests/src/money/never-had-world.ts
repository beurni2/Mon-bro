// Instructions the partner never had, for their tests (docs/plans/stage-4-never-had.md section 3), over a payment's world
// (./payment-world.ts): a refund or a payout that left, of which the partner's record has nothing, while its statement of
// each day comes. Whatever else it says of one, only the test says it.
import { ensureStatements, PartnerUnreachable, type Movement } from "@monbro/api/testing";
import { expect } from "vitest";
import {
  answerShop,
  deciding,
  operator,
  previewed,
  report,
  SHOPS_WORDS,
  staff,
  studioStep,
} from "../support/money-cases.ts";
import { answered, someone, type Json } from "./asks.ts";
import { MINUTE, paid, type PaymentWorld, type SeenRefund } from "./payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  payoutSteps,
  prepare,
  recordPayout,
  sendNow,
  sendsOf,
  sold,
  type PaidShop,
  type SeenPayout,
} from "./payout-world.ts";

export const KINDS = ["refund", "payout"] as const;
export type Kind = (typeof KINDS)[number];

/** One of the two, as a test follows it. */
export interface Lost {
  readonly id: string;
  readonly look: () => Promise<SeenRefund | SeenPayout | undefined>;
  /** How often it left. */
  readonly sends: () => number;
  /** The steps of its history. */
  readonly steps: () => Promise<string[]>;
  /** The movement the partner would hold for it, done now, but for what a test changes. */
  readonly movement: (over?: Partial<Movement>) => Movement;
  /** What its record holds of it from now on. */
  readonly record: (...movements: Movement[]) => void;
}
/** How each reads once it's closed as one that failed. */
export const CLOSED = {
  refund: { state: "exception", trouble: "refused", sends: false, asks: false },
  payout: { state: "refused", refusal: "other", trouble: null, sends: false, asks: false, pays: [] },
} as const satisfies Record<Kind, object>;

/** A payment of 15 000 with 5 000 of it to give back, whose instruction left; or, of one not `heard` of, met silence. */
export async function refundLost(world: PaymentWorld, heard = true) {
  const sale = await paid(world);
  await sale.price(10_000);
  if (heard) world.recordRefund();
  else world.holdRefunds();
  await world.work();
  await ensureStatements(world);
  const merchant = await world.merchantOf(sale.order);
  const all = () => world.refunds(sale.payment.debit ?? "");
  const [refund, ...others] = await all();
  if (refund === undefined || others.length > 0) throw new Error("not one refund");
  expect(refund).toMatchObject({ state: "submitted", sends: false, said: heard ? "not_received" : null });
  const its: Lost = {
    id: refund.id,
    look: async () => (await all()).find(({ id }) => id === refund.id),
    sends: () => world.askedBack.filter((call) => call === `send ${refund.reference}`).length,
    steps: () => world.refundSteps(refund.id),
    movement: (over) => world.refundMovement(refund, merchant, over),
    record: (...movements) => {
      world.recordRefund(...movements);
    },
  };
  return { ...its, sale, refund, all };
}

/** A shop's sales, of `sums`, handed over and past their time, in a payout that an operator sent; the same of `heard`. */
export async function payoutLost(world: PaymentWorld, sums: readonly number[] = [15_000], heard = true) {
  const admin = await operator(world, "admin");
  const shop = await paidShop(world);
  const sales = [];
  for (const sum of sums) sales.push(await sold(world, shop, sum));
  const [sale] = sales;
  if (sale === undefined) throw new Error("no sale");
  await world.pass(HELD_FOR);
  await prepare(world);
  if (heard) recordPayout(world);
  else world.script.payout = new PartnerUnreachable("a test that says nothing of its payouts yet");
  await sendNow(world, admin, [(await onlyPayout(world, shop)).id]);
  await world.work();
  await ensureStatements(world);
  const payout = await onlyPayout(world, shop);
  expect(payout).toMatchObject({ state: "submitted", sends: false, said: heard ? "not_received" : null });
  const its: Lost = {
    id: payout.id,
    look: async () => (await payoutsOf(world, shop)).find(({ id }) => id === payout.id),
    sends: () => sendsOf(world, payout),
    steps: () => payoutSteps(world, payout.id),
    movement: (over) => payoutMovement(world, payout, shop.merchant, over),
    record: (...movements) => {
      recordPayout(world, ...movements);
    },
  };
  return { ...its, admin, shop, sale, sales, payout };
}
export type PayoutLost = Awaited<ReturnType<typeof payoutLost>>;

export const lost = (world: PaymentWorld, kind: Kind, heard = true): Promise<Lost> =>
  kind === "refund" ? refundLost(world, heard) : payoutLost(world, undefined, heard);

/** « Vérifier le statut », pressed now: what the partner answered, and what the page then reads. */
export async function pressed(world: PaymentWorld, kind: Kind, id: string): Promise<Json> {
  const finance = await someone(world, "finance");
  const [path, name] = [`/v1/studio/${kind}s/${id}`, kind === "refund" ? "StudioRefund" : "StudioPayout"];
  const asked = await answered(world, finance, `reconcile${name}`, `${path}/reconcile`, {
    reason: "Cet argent est toujours attendu.",
  });
  expect(asked["reply"]).toBe("answered");
  const read = await answered(world, finance, `get${name}`, path);
  expect((asked[kind] as Json)["next_sending"]).toBe(read["next_sending"]);
  return read;
}

/** Why a sale's money is held for its shop, as Studio's list of what's held says it; null when it isn't there. */
export async function heldBy(world: PaymentWorld, who: string, orderId: string): Promise<unknown> {
  const list = await answered(world, who, "listStudioHeldSales", "/v1/studio/held-sales?limit=50");
  const sale = (list["items"] as Json[]).find((each) => each["sale_id"] === orderId);
  return sale === undefined ? null : (sale["holds"] as Json[]).map((hold) => hold["reason"]);
}

/** The buyer of `sale` reports it, `shop`'s owner says what happened, and Studio decides it; the owner. */
export async function decided(
  world: PaymentWorld,
  { admin, shop, sale }: { readonly admin: string; readonly shop: PaidShop; readonly sale: PayoutLost["sale"] },
  decision: "given_back" | "supplied_as_agreed",
): Promise<string> {
  const owner = await staff(world, shop, "owner");
  const caseId = (await report(world, sale.buyer, sale.payment.id, "defective"))["id"] as string;
  await studioStep(world, admin, caseId, "shop-messages", { text: "Que s'est-il passé ?", question: true });
  const [{ id: side }] = await world.sql<[{ id: string }]>`SELECT id FROM app.branch_case WHERE case_id = ${caseId}`;
  world.clock.advance(MINUTE);
  await answerShop(world, owner, shop, side, { text: SHOPS_WORDS });
  world.clock.advance(MINUTE);
  const more = decision === "given_back" ? { product: "returned" } : {};
  await studioStep(world, admin, caseId, "decision", deciding(await previewed(world, admin, caseId), decision, more));
  return owner;
}
