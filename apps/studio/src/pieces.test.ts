// How many pieces a sale is of (ADR-095), on every page of Studio that names what was sold beside its amounts, which are
// for all of them: S04's cases, S09's payments, S10's refunds, S11's payouts and the sales not payable yet. Each reads
// it from the contract's own examples: said once there are several, and never of a product no answer names.
import { describe, expect, it } from "vitest";

import { pickCase } from "./cases.ts";
import { contractExample } from "./contract-examples.ts";
import { pickFoundPayments, pickPayment } from "./payments.ts";
import { pickHeldPage, pickPayout } from "./payouts.ts";
import { pickRefund, pickRefundPage } from "./refunds.ts";

type Body = Record<string, unknown>;
const example = (operation: string, name: string): Body => structuredClone(contractExample(operation, name));
/** The answer with the first of `list` changed. */
const first = (body: Body, list: string, more: Body): Body => {
  const [item, ...others] = body[list] as Body[];
  return { ...body, [list]: [{ ...item, ...more }, ...others] };
};
const without = (body: Body, field: string): Body =>
  Object.fromEntries(Object.entries(body).filter(([name]) => name !== field));

/** Each answer that names what was sold: what its page says of it, read with that `quantity`; undefined when the answer
 * isn't read at all. */
const SAYS: Readonly<Record<string, (more: Body) => string | null | undefined>> = {
  "a payment found (S09)": (more) =>
    pickFoundPayments(first(example("searchStudioPayments", "one"), "items", more))?.items[0]?.product,
  "a payment (S09)": (more) => {
    const payment = example("getStudioPayment", "confirmed");
    const order = payment["order"] as Body;
    return pickPayment({ ...payment, order: { ...order, for: { ...(order["for"] as Body), ...more } } })?.sale?.product;
  },
  "a refund in its list (S10)": (more) =>
    pickRefundPage(first(example("listStudioRefunds", "to_check"), "items", more))?.items[0]?.product,
  "a refund (S10)": (more) => pickRefund({ ...example("getStudioRefund", "late"), ...more })?.product,
  "a payout's sale (S11)": (more) =>
    pickPayout(first(example("getStudioPayout", "paid"), "lines", more))?.sales[0]?.product,
  "a sale not payable yet (S11)": (more) =>
    pickHeldPage(first(example("listStudioHeldSales", "all"), "items", more))?.items[0]?.product,
  "a case's reservation (S04)": (more) => {
    const one = example("getStudioSupportCase", "in_review");
    const read = pickCase({ ...one, subject: { ...(one["subject"] as Body), ...more } });
    return read === null ? undefined : (read.subject?.title ?? null);
  },
  "the sale a shop's case is about (S04)": (more) => {
    const one = example("writeToStudioCaseShop", "asked");
    const sale = { ...(example("createBranchCase", "sale")["sale"] as Body), ...more };
    const read = pickCase({ ...one, shop: { ...(one["shop"] as Body), sale } });
    return read === null ? undefined : (read.shop?.sale?.product ?? null);
  },
};

describe("how many pieces a sale is of", () => {
  it.each(Object.entries(SAYS))("is said beside the product of %s, once there are several", (_, says) => {
    const alone = says({ quantity: 1 });
    expect(alone).toEqual(expect.stringMatching(/\S/u));
    expect(alone).not.toContain("quantité");
    expect(says({ quantity: 2 })).toBe(`${alone ?? ""} · quantité\u00A02`);
    expect(says({ quantity: 1_000 })).toBe(`${alone ?? ""} · quantité\u00A01000`);
    // An answer from before the contract said it.
    expect(says({ quantity: undefined })).toBe(alone);
  });

  it.each(Object.entries(SAYS))("is a whole number of pieces, or the answer with %s isn't read", (_, says) => {
    for (const quantity of [0, -1, 1.5, "2", null]) expect(says({ quantity }), String(quantity)).toBeUndefined();
  });

  it("isn't said where no product is named", () => {
    const search = example("searchStudioPayments", "one");
    const [found] = search["items"] as Body[];
    const nameless = without(without(found ?? {}, "product_title"), "quantity");
    expect(pickFoundPayments({ ...search, items: [nameless] })?.items[0]?.product).toBeNull();
    const refund = without(without(example("getStudioRefund", "late"), "product_title"), "quantity");
    expect(pickRefund(refund)?.product).toBeNull();
  });
});
