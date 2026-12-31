// Sales of several pieces (ADR-095) for Studio's smoke tests: the contract's own answers, each with more than one piece
// where its example has one (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each
// against the contract).
import { contractExample } from "../src/contract-examples.ts";
import { CASE_MONEY_FIXTURES } from "./case-money-fixtures.ts";
import type { WebFixture } from "./fixtures.ts";

type Body = Readonly<Record<string, unknown>>;
const get = { method: "GET", status: 200 } as const;

/** The answer with `quantity` pieces for the first of `list`. */
const first = (body: Body, list: string, quantity: number): Body => {
  const [item, ...others] = body[list] as Body[];
  return { ...body, [list]: [{ ...item, quantity }, ...others] };
};
const payment = contractExample("getStudioPayment", "confirmed");
/** The sale a payment is for, of three pieces. */
const ofThree = (order: Body): Body => ({ ...order, for: { ...(order["for"] as Body), quantity: 3 } });
const toDecide = CASE_MONEY_FIXTURES["web-decide-case"]?.body as Body;
const paid = toDecide["money"] as Body;
const held = contractExample("getStudioSupportCase", "in_review");
const asked = contractExample("writeToStudioCaseShop", "asked");
/** A case its shop opened: it has no buyer, and nothing of a payment's to decide. */
const shops: Body = Object.fromEntries(
  Object.entries(asked).filter(([field]) => !["account", "money", "can_decide"].includes(field)),
);

export const PIECES_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // S09: a search's payment, and the payment itself.
  "web-pieces-found": {
    operation: "searchStudioPayments",
    method: "POST",
    path: "/v1/studio/payment-searches",
    status: 200,
    body: first(contractExample("searchStudioPayments", "account"), "items", 3),
  },
  "web-pieces-payment": {
    ...get,
    operation: "getStudioPayment",
    path: "/v1/studio/payments/{payment_id}",
    body: { ...payment, order: ofThree(payment["order"] as Body) },
  },
  // S10: a refund in its list, and the refund itself.
  "web-pieces-refunds": {
    ...get,
    operation: "listStudioRefunds",
    path: "/v1/studio/refunds",
    body: first(contractExample("listStudioRefunds", "to_check"), "items", 3),
  },
  "web-pieces-refund": {
    ...get,
    operation: "getStudioRefund",
    path: "/v1/studio/refunds/{refund_id}",
    body: { ...contractExample("getStudioRefund", "late"), quantity: 3 },
  },
  // S11: a payout's sales, and those whose money can't leave yet.
  "web-pieces-payout": {
    ...get,
    operation: "getStudioPayout",
    path: "/v1/studio/payouts/{payout_id}",
    body: first(contractExample("getStudioPayout", "paid"), "lines", 3),
  },
  "web-pieces-held": {
    ...get,
    operation: "listStudioHeldSales",
    path: "/v1/studio/held-sales",
    body: first(contractExample("listStudioHeldSales", "held"), "items", 3),
  },
  // S04: a case about a reservation, one a shop opened about a sale, and one about a payment, to decide.
  "web-pieces-case": {
    ...get,
    operation: "getStudioSupportCase",
    path: "/v1/studio/support-cases/{case_id}",
    body: { ...held, subject: { ...(held["subject"] as Body), quantity: 3 } },
  },
  "web-pieces-shop-case": {
    ...get,
    operation: "getStudioSupportCase",
    path: "/v1/studio/support-cases/{case_id}",
    body: {
      ...shops,
      kind: "shop_sale",
      can_ask_shop: true,
      opened_by: "shop",
      state: "open",
      shop: {
        ...(shops["shop"] as Body),
        sale: { ...(contractExample("createBranchCase", "sale")["sale"] as Body), quantity: 3 },
      },
    },
  },
  "web-pieces-decide-case": {
    ...get,
    operation: "getStudioSupportCase",
    path: "/v1/studio/support-cases/{case_id}",
    body: { ...toDecide, money: { ...paid, order: ofThree(paid["order"] as Body) } },
  },
};
