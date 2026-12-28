// The journal's rules (T38, T40; spec §16): the spec's own worked example, franc for franc, the plan's
// two orders (docs/plans/stage-4-api.md section 4), each way a payment can go wrong, and generated
// histories of several buyers' payments, whatever the order things happen in.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ACCOUNTS, balances, posting, type Account, type Balances, type Line, type MoneyEvent } from "./index.ts";

/** One debit's lines, as the journal keeps them, and what they hold. */
class Books {
  readonly lines: Line[] = [];
  get held(): Balances {
    return balances(this.lines);
  }
  post(event: MoneyEvent): readonly Line[] {
    const lines = posting(this.held, event);
    this.lines.push(...lines);
    return lines;
  }
  /** Only the accounts that hold something. */
  get left(): Balances {
    return Object.fromEntries(Object.entries(this.held).filter(([, amount]) => amount !== 0));
  }
}
const books = (...events: MoneyEvent[]): Books => {
  const all = new Books();
  for (const event of events) all.post(event);
  return all;
};
const confirmed = (principal: number, buyerFees = 0): MoneyEvent => ({
  kind: "payment_confirmed",
  principal,
  buyerFees,
});
const debit = (account: Account, amount: number): Line => ({ account, side: "debit", amount });
const credit = (account: Account, amount: number): Line => ({ account, side: "credit", amount });
/** 15 000 F paid, 10 000 F the final price, 5 000 F given back. */
const FAN: MoneyEvent[] = [
  confirmed(15_000),
  { kind: "order_succeeded", finalPrice: 10_000 },
  { kind: "refund_confirmed", amount: 5_000 },
];
const PAID: MoneyEvent[] = [
  ...FAN,
  { kind: "share_payable" },
  { kind: "payout_confirmed", amount: 10_000, merchantFees: 0 },
];

describe("the spec's worked example (spec §16)", () => {
  it("posts the prepaid fan's five entries, franc for franc", () => {
    const fan = new Books();
    expect(fan.post(confirmed(15_000))).toEqual([
      debit("partner_clearing", 15_000),
      credit("customer_funds_pending", 15_000),
    ]);
    expect(fan.post({ kind: "order_succeeded", finalPrice: 10_000 })).toEqual([
      debit("customer_funds_pending", 15_000),
      credit("buyer_refund_payable", 5_000),
      credit("conditional_merchant_payable", 10_000),
    ]);
    expect(fan.post({ kind: "refund_confirmed", amount: 5_000 })).toEqual([
      debit("buyer_refund_payable", 5_000),
      credit("partner_clearing", 5_000),
    ]);
    expect(fan.post({ kind: "share_payable" })).toEqual([
      debit("conditional_merchant_payable", 10_000),
      credit("merchant_eligible", 10_000),
    ]);
    expect(fan.post({ kind: "payout_confirmed", amount: 10_000, merchantFees: 0 })).toEqual([
      debit("merchant_eligible", 10_000),
      credit("partner_clearing", 10_000),
    ]);
    expect(fan.left).toEqual({});
  });

  it("mirrors a deposit's 3 000 F and nothing of the 7 000 F paid at the counter", () => {
    const fan = books(confirmed(3_000), { kind: "order_succeeded", finalPrice: 10_000 });
    expect(fan.left).toEqual({ partner_clearing: 3_000, conditional_merchant_payable: 3_000 });
  });

  it("gives back 10 000 F more, or the 3 000 F, when the shop can't supply", () => {
    const prepaid = books(...FAN, { kind: "share_owed_back" });
    expect(prepaid.left).toEqual({ partner_clearing: 10_000, buyer_refund_payable: 10_000 });
    const deposit = books(confirmed(3_000), { kind: "order_succeeded", finalPrice: 10_000 });
    expect(deposit.post({ kind: "share_owed_back" })).toEqual([
      debit("conditional_merchant_payable", 3_000),
      credit("buyer_refund_payable", 3_000),
    ]);
  });
});

describe("what else happens to a payment", () => {
  it("keeps each fee in its own account, apart from the principal (T38)", () => {
    const paid = books(
      confirmed(10_000, 150),
      { kind: "order_succeeded", finalPrice: 10_000 },
      { kind: "share_payable" },
    );
    expect(paid.left).toEqual({ partner_clearing: 10_150, merchant_eligible: 10_000, buyer_fees: 150 });
    expect(paid.post({ kind: "payout_confirmed", amount: 9_800, merchantFees: 200 })).toEqual([
      debit("merchant_eligible", 10_000),
      credit("partner_clearing", 9_800),
      credit("merchant_fees", 200),
    ]);
    paid.post({ kind: "partner_fee", amount: 100 });
    expect(paid.left).toEqual({ partner_clearing: 250, buyer_fees: 150, merchant_fees: 200, partner_fees: 100 });
  });

  it("owes back all that's left when the order fails, or when a second debit has none to serve (T35, T39)", () => {
    expect(books(confirmed(3_000), { kind: "pending_owed_back" }).left).toEqual({
      partner_clearing: 3_000,
      buyer_refund_payable: 3_000,
    });
  });

  it("holds a sum we can't match apart from any order, until someone looks into it (F13)", () => {
    const wrong = books({ kind: "payment_unexplained", taken: 2_500 });
    expect(wrong.left).toEqual({ partner_clearing: 2_500, unexplained_funds: 2_500 });
    expect(posting(wrong.held, { kind: "unexplained_matched", principal: 2_450, buyerFees: 50 })).toEqual([
      debit("unexplained_funds", 2_500),
      credit("customer_funds_pending", 2_450),
      credit("buyer_fees", 50),
    ]);
    // Taken 2 500 for a deposit of 2 000: the order keeps what it asked for, and the rest goes back.
    expect(posting(wrong.held, { kind: "unexplained_matched", principal: 2_000, buyerFees: 0 })).toEqual([
      debit("unexplained_funds", 2_500),
      credit("customer_funds_pending", 2_000),
      credit("buyer_refund_payable", 500),
    ]);
    expect(posting(wrong.held, { kind: "unexplained_owed_back" })).toEqual([
      debit("unexplained_funds", 2_500),
      credit("buyer_refund_payable", 2_500),
    ]);
    // Money out that nothing explains shows as a negative sum, never as someone's.
    expect(books({ kind: "money_out_unexplained", amount: 400 }).left).toEqual({
      partner_clearing: -400,
      unexplained_funds: -400,
    });
  });

  it("writes off money the partner sent by mistake, and never owes its buyer again what they had of it (T39)", () => {
    // A refund of 5 000 that left twice: the second is lost, and the shop still has its 10 000.
    const fan = books(...FAN);
    expect(fan.post({ kind: "money_out_lost", amount: 5_000 })).toEqual([
      debit("losses_allocated", 5_000),
      credit("partner_clearing", 5_000),
    ]);
    expect(fan.left).toEqual({
      partner_clearing: 5_000,
      conditional_merchant_payable: 10_000,
      losses_allocated: 5_000,
    });
    // The shop then can't supply: its buyer is owed the 5 000 they haven't had, and nothing is lost any more.
    expect(fan.post({ kind: "share_owed_back" })).toEqual([
      debit("conditional_merchant_payable", 10_000),
      credit("buyer_refund_payable", 5_000),
      credit("losses_allocated", 5_000),
    ]);
    fan.post({ kind: "refund_confirmed", amount: 5_000 });
    expect(fan.left).toEqual({});
    // No buyer had it: it's lost, whole.
    expect(books({ kind: "money_out_lost", amount: 400 }).left).toEqual({
      partner_clearing: -400,
      losses_allocated: 400,
    });
  });

  it("holds what Mon Bro puts in for what it bears apart from any payment: nobody's but its own (FQ128)", () => {
    const own = books({ kind: "own_money_in", amount: 5_100 });
    expect(own.lines).toEqual([debit("partner_clearing", 5_100), credit("own_funds", 5_100)]);
    // Beside a loss of 5 000 and a fee of 100, the partner holds again what the buyers and the shops are owed.
    const borne = [books({ kind: "money_out_lost", amount: 5_000 }), books({ kind: "partner_fee", amount: 100 })];
    expect(balances([own, ...borne].flatMap(({ lines }) => lines))).toEqual({
      partner_clearing: 0,
      own_funds: 5_100,
      losses_allocated: 5_000,
      partner_fees: 100,
    });
  });

  it("writes what a paid shop owes beside what its buyer waits for, and settles both (FQ128)", () => {
    const upheld = books(...PAID, { kind: "paid_share_owed_back", kept: 10_000 });
    expect(upheld.left).toEqual({ merchant_receivable: 10_000, buyer_refund_payable: 10_000 });
    upheld.post({ kind: "debt_returned", amount: 4_000 });
    upheld.post({ kind: "debt_returned", amount: 6_000 });
    upheld.post({ kind: "refund_confirmed", amount: 10_000 });
    expect(upheld.left).toEqual({});
  });
});

describe("a payment the partner takes back (spec §17; F10)", () => {
  const takenBack: MoneyEvent = { kind: "payment_taken_back", amount: 15_000 };
  const cover = (refundsSent: number, handedOver: boolean): MoneyEvent => ({
    kind: "taken_back_covered",
    refundsSent,
    handedOver,
  });

  it("comes out of what's pending when there's no final price yet", () => {
    const early = books(confirmed(15_000), takenBack);
    expect(early.left).toEqual({ customer_funds_pending: 15_000, reversals_to_allocate: 15_000 });
    early.post(cover(0, false));
    expect(early.left).toEqual({});
  });

  it("comes out of money nobody matched, too", () => {
    expect(books({ kind: "payment_unexplained", taken: 15_000 }, takenBack, cover(0, false)).left).toEqual({});
  });

  it("then out of the refund not sent, then of the shop's share, before the handover", () => {
    const priced = books(confirmed(15_000), { kind: "order_succeeded", finalPrice: 10_000 }, takenBack);
    expect(priced.post(cover(0, false))).toEqual([
      debit("buyer_refund_payable", 5_000),
      debit("conditional_merchant_payable", 10_000),
      credit("reversals_to_allocate", 15_000),
    ]);
    expect(priced.left).toEqual({});
  });

  it("never out of a refund already on its way: what the buyer then has twice waits for a person", () => {
    const sent = books(confirmed(15_000), { kind: "order_succeeded", finalPrice: 10_000 }, takenBack);
    sent.post(cover(5_000, false));
    sent.post({ kind: "refund_confirmed", amount: 5_000 });
    expect(sent.left).toEqual({ partner_clearing: -5_000, reversals_to_allocate: 5_000 });
    sent.post({ kind: "taken_back_lost" });
    expect(sent.left).toEqual({ partner_clearing: -5_000, losses_allocated: 5_000 });
  });

  it("takes nothing from a shop that handed the goods over, until a correction says so (FQ127)", () => {
    const collected = books(confirmed(15_000), { kind: "order_succeeded", finalPrice: 10_000 }, takenBack);
    collected.post(cover(0, true));
    expect(collected.left).toEqual({ conditional_merchant_payable: 10_000, reversals_to_allocate: 10_000 });
    expect(posting(collected.held, { kind: "taken_back_lost" })).toEqual([
      debit("losses_allocated", 10_000),
      credit("reversals_to_allocate", 10_000),
    ]);
    expect(() => collected.post(cover(0, true))).toThrow(/still holds must be above zero/u);
    collected.post({ kind: "taken_back_borne_by_shop", kept: 0 });
    expect(collected.left).toEqual({});
  });

  it("makes it a paid shop's debt, for no more than it kept, and once", () => {
    const paid = books(...PAID, takenBack);
    expect(paid.left).toEqual({ partner_clearing: -15_000, reversals_to_allocate: 15_000 });
    expect(paid.post({ kind: "taken_back_borne_by_shop", kept: 10_000 })).toEqual([
      debit("merchant_receivable", 10_000),
      credit("reversals_to_allocate", 10_000),
    ]);
    expect(() => paid.post({ kind: "taken_back_borne_by_shop", kept: 10_000 })).toThrow(/the shop can bear/u);
    paid.post({ kind: "debt_returned", amount: 10_000 });
    // It gave everything back: it kept nothing more to bear.
    expect(() => paid.post({ kind: "taken_back_borne_by_shop", kept: 0 })).toThrow(/the shop can bear/u);
    paid.post({ kind: "taken_back_lost" });
    expect(paid.left).toEqual({ partner_clearing: -5_000, losses_allocated: 5_000 });
  });

  it("in part, comes out of the refund not sent before the shop's share", () => {
    const priced = books(confirmed(15_000), { kind: "order_succeeded", finalPrice: 10_000 });
    priced.post({ kind: "payment_taken_back", amount: 6_000 });
    priced.post(cover(0, false));
    expect(priced.left).toEqual({ partner_clearing: 9_000, conditional_merchant_payable: 9_000 });
  });

  it("is borne by no one while the debit still holds something of its buyer's (FQ127)", () => {
    const early = books(confirmed(15_000), { kind: "order_succeeded", finalPrice: 10_000 });
    early.post({ kind: "payment_taken_back", amount: 5_000 });
    for (const event of [{ kind: "taken_back_lost" }, { kind: "taken_back_borne_by_shop", kept: 0 }] as const)
      expect(() => early.post(event)).toThrow(/covers it first/u);
    early.post(cover(0, true));
    expect(early.left).toEqual({ partner_clearing: 10_000, conditional_merchant_payable: 10_000 });
  });

  describe("then the money becomes the buyer's again: nothing is owed to them twice (T39)", () => {
    // 15 000 paid, 5 000 given back and 3 000 taken back: 7 000 is left to give, of the shop's 10 000.
    const part: MoneyEvent = { kind: "payment_taken_back", amount: 3_000 };
    const owed = [credit("buyer_refund_payable", 7_000)];
    const waits = credit("reversals_to_allocate", 3_000);
    const lost = credit("losses_allocated", 3_000);

    it("by a dispute, before the shop is paid or after, whether what was taken back waits or was lost", () => {
      const before = books(...FAN, part);
      expect(posting(before.held, { kind: "share_owed_back" }).slice(1)).toEqual([...owed, waits]);
      before.post({ kind: "taken_back_lost" });
      expect(posting(before.held, { kind: "share_owed_back" }).slice(1)).toEqual([...owed, lost]);
      const after = books(...PAID, part);
      const upheld: MoneyEvent = { kind: "paid_share_owed_back", kept: 10_000 };
      expect(posting(after.held, upheld)).toEqual([debit("merchant_receivable", 10_000), ...owed, waits]);
      after.post({ kind: "taken_back_lost" });
      expect(posting(after.held, upheld)).toEqual([debit("merchant_receivable", 10_000), ...owed, lost]);
    });

    it("by a failure, by the final price, or by someone who looked into a wrong sum", () => {
      expect(posting(books(confirmed(15_000), part).held, { kind: "pending_owed_back" })).toEqual([
        debit("customer_funds_pending", 15_000),
        credit("buyer_refund_payable", 12_000),
        waits,
      ]);
      expect(posting(books(confirmed(15_000), part).held, { kind: "order_succeeded", finalPrice: 10_000 })).toEqual([
        debit("customer_funds_pending", 15_000),
        credit("buyer_refund_payable", 2_000),
        credit("conditional_merchant_payable", 10_000),
        waits,
      ]);
      const wrong = books({ kind: "payment_unexplained", taken: 15_000 }, part);
      expect(posting(wrong.held, { kind: "unexplained_matched", principal: 10_000, buyerFees: 0 })).toEqual([
        debit("unexplained_funds", 15_000),
        credit("customer_funds_pending", 10_000),
        credit("buyer_refund_payable", 2_000),
        waits,
      ]);
      expect(posting(wrong.held, { kind: "unexplained_owed_back" })).toEqual([
        debit("unexplained_funds", 15_000),
        credit("buyer_refund_payable", 12_000),
        waits,
      ]);
    });
  });
});

describe("refusals", () => {
  const refused = (held: Balances, event: MoneyEvent, why: RegExp): void => {
    expect(() => posting(held, event)).toThrow(RangeError);
    expect(() => posting(held, event)).toThrow(why);
  };

  it("refuses a second first entry, and an amount that isn't whole francs above zero", () => {
    refused(books(confirmed(3_000)).held, confirmed(3_000), /already has its first entry/u);
    refused(books(confirmed(3_000)).held, { kind: "payment_unexplained", taken: 1 }, /already has its first entry/u);
    // All of it given back: still the same debit.
    refused(books(...PAID).held, confirmed(3_000), /already has its first entry/u);
    for (const amount of [0, -1, 0.5, Number.NaN, 2 ** 53]) {
      refused({}, confirmed(amount), /whole|above zero/u);
      refused({}, { kind: "payment_unexplained", taken: amount }, /whole|above zero/u);
      refused({}, { kind: "partner_fee", amount }, /whole|above zero/u);
      refused({}, { kind: "money_out_unexplained", amount }, /whole|above zero/u);
      refused({}, { kind: "money_out_lost", amount }, /whole|above zero/u);
      refused(books(...PAID).held, { kind: "payment_taken_back", amount }, /whole|above zero/u);
    }
    refused({}, confirmed(1, -1), /whole/u);
    refused({ customer_funds_pending: 0.5 }, { kind: "pending_owed_back" }, /whole/u);
    refused({ merchant_eligible: -1 }, { kind: "payout_confirmed", amount: 1, merchantFees: 0 }, /whole/u);
    refused({ unexplained_funds: 0.5 }, { kind: "unexplained_owed_back" }, /whole/u);
  });

  it("refuses more than there is: a refund, fees, a debt's return, a refund on its way", () => {
    const owed = books(confirmed(15_000), { kind: "order_succeeded", finalPrice: 10_000 });
    refused(owed.held, { kind: "refund_confirmed", amount: 5_001 }, /more than what's owed back/u);
    refused(owed.held, { kind: "debt_returned", amount: 1 }, /more than what's owed by the shop/u);
    owed.post({ kind: "share_payable" });
    for (const [amount, merchantFees] of [
      [10_001, 0],
      [9_999, 0],
      [10_000, 1],
    ] as const)
      refused(owed.held, { kind: "payout_confirmed", amount, merchantFees }, /isn't the shop's share, whole/u);
    owed.post({ kind: "payment_taken_back", amount: 1 });
    refused(owed.held, { kind: "taken_back_covered", refundsSent: 5_001, handedOver: false }, /more than/u);
    const wrong = books({ kind: "payment_unexplained", taken: 50 });
    refused(
      wrong.held,
      { kind: "unexplained_matched", principal: 50, buyerFees: 1 },
      /more than what's there to match/u,
    );
    refused(wrong.held, { kind: "unexplained_matched", principal: 0, buyerFees: 50 }, /above zero/u);
  });

  it("refuses to owe back the paid share while the partner still holds it, or what's owed already", () => {
    refused(books(...FAN).held, { kind: "paid_share_owed_back", kept: 10_000 }, /still holds/u);
    // Nor a debt beside a share the partner still holds: it would be borne twice.
    const collected = books(...FAN, { kind: "payment_taken_back", amount: 15_000 });
    refused(collected.held, { kind: "taken_back_borne_by_shop", kept: 10_000 }, /still holds/u);
    const upheld = books(...PAID, { kind: "paid_share_owed_back", kept: 10_000 });
    refused(upheld.held, { kind: "paid_share_owed_back", kept: 10_000 }, /doesn't owe yet/u);
  });

  it("refuses a line that isn't an amount, and a sum too large to be exact", () => {
    for (const amount of [0, -1, 0.5]) expect(() => balances([debit("partner_fees", amount)])).toThrow(RangeError);
    const most = Number.MAX_SAFE_INTEGER;
    expect(() => balances([debit("partner_fees", most), debit("partner_fees", 1)])).toThrow(/too large/u);
  });
});

// Generated histories. Several buyers' payments, each its own books, and whatever happens to them in
// any order. The test keeps the partner's side by itself, from the partner's events alone, and what
// each person was given, so the journal is compared with facts and not with itself.
const KINDS = [
  "payment_confirmed",
  "payment_unexplained",
  "unexplained_matched",
  "unexplained_owed_back",
  "order_succeeded",
  "pending_owed_back",
  "share_owed_back",
  "share_payable",
  "refund_confirmed",
  "payout_confirmed",
  "paid_share_owed_back",
  "debt_returned",
  "payment_taken_back",
  "taken_back_covered",
  "taken_back_borne_by_shop",
  "taken_back_lost",
  "partner_fee",
  "money_out_unexplained",
  "money_out_lost",
  "own_money_in",
] as const satisfies readonly MoneyEvent["kind"][];
type Kind = (typeof KINDS)[number];
/** Every kind is in the list: a new one that isn't fails the typecheck. */
const everyKind: Exclude<MoneyEvent["kind"], Kind> extends never ? true : false = true;

interface Step {
  readonly debit: number;
  readonly kind: Kind;
  /** Where in what's possible the amount falls: 0 the least, 1 the most. */
  readonly part: number;
  readonly flag: boolean;
}
const step = fc.record({
  debit: fc.integer({ min: 0, max: 2 }),
  kind: fc.constantFrom(...KINDS),
  part: fc.oneof(fc.constantFrom(0, 1), fc.double({ min: 0, max: 1, noNaN: true })),
  flag: fc.boolean(),
});
/** The ways a payment usually goes, each from its first entry to its last. */
const PAID_OUT: readonly Kind[] = [
  "payment_confirmed",
  "order_succeeded",
  "refund_confirmed",
  "share_payable",
  "payout_confirmed",
];
const COURSES: readonly (readonly Kind[])[] = [
  PAID_OUT,
  ["payment_confirmed", "pending_owed_back", "refund_confirmed"],
  ["payment_confirmed", "order_succeeded", "share_owed_back", "refund_confirmed"],
  ["payment_unexplained", "unexplained_matched", "order_succeeded", "share_payable"],
  ["payment_unexplained", "unexplained_owed_back", "refund_confirmed"],
  [...PAID_OUT, "paid_share_owed_back", "debt_returned", "refund_confirmed"],
  ["payment_confirmed", "order_succeeded", "payment_taken_back", "taken_back_covered", "taken_back_borne_by_shop"],
  [...PAID_OUT, "payment_taken_back", "taken_back_borne_by_shop", "debt_returned", "taken_back_lost"],
  [...PAID_OUT, "payment_taken_back", "taken_back_lost", "paid_share_owed_back", "debt_returned", "refund_confirmed"],
  [
    "payment_confirmed",
    "order_succeeded",
    "refund_confirmed",
    "payment_taken_back",
    "taken_back_lost",
    "share_owed_back",
  ],
];
/** One course for each debit, or none, with anything at all in between and after. */
const history = fc
  .record({
    courses: fc.tuple(...[0, 1, 2].map(() => fc.constantFrom(...COURSES, []))),
    parts: fc.array(step, { minLength: 30, maxLength: 30 }),
    others: fc.array(step, { maxLength: 40 }),
    gaps: fc.array(fc.nat(2), { minLength: 30, maxLength: 30 }),
  })
  .map(({ courses, parts, others, gaps }): Step[] => {
    const all: Step[] = [];
    const rest = [...others];
    const longest = Math.max(...courses.map((course) => course.length));
    for (let i = 0; i < longest; i += 1) {
      courses.forEach((course, number) => {
        const kind = course[i];
        const chosen = parts[(i * 3 + number) % parts.length];
        if (kind === undefined || chosen === undefined) return;
        const whole = kind === "refund_confirmed" ? { part: 1, flag: true } : {};
        all.push(
          { ...chosen, debit: number, kind, ...whole },
          ...rest.splice(0, gaps[(i * 3 + number) % gaps.length] ?? 0),
        );
      });
    }
    return [...all, ...rest];
  });

/** What really happened to one debit, by the partner's word and each person's hands. */
class Facts {
  taken = 0;
  fees = 0;
  refunded = 0;
  takenBack = 0;
  /** What went to the shop, its fees included, and what it gave back. */
  paidShop = 0;
  shopFees = 0;
  shopReturned = 0;
  partnerFees = 0;
  unexplainedOut = 0;
  /** What left again, or for too much, and its buyer had. */
  givenByMistake = 0;
  /** What Mon Bro put in: books of its own, whose first entry it is. */
  ownMoney = 0;
  finalPrice: number | undefined;
  get partnerHolds(): number {
    return (
      this.taken +
      this.fees +
      this.ownMoney +
      this.shopReturned -
      this.refunded -
      this.takenBack -
      (this.paidShop - this.shopFees) -
      this.partnerFees -
      this.unexplainedOut -
      this.givenByMistake
    );
  }
  get kept(): number {
    return this.paidShop - this.shopReturned;
  }
}

const between = (part: number, least: number, most: number): number =>
  most <= least ? least : least + Math.round(part * (most - least));

/** The step as an event, and whether what the debit holds allows it. */
function asEvent({ kind, part, flag }: Step, held: Balances, facts: Facts): { event: MoneyEvent; possible: boolean } {
  const of = (account: Account): number => held[account] ?? 0;
  const pending = of("customer_funds_pending");
  const owed = of("buyer_refund_payable");
  const waiting = of("conditional_merchant_payable");
  const ready = of("merchant_eligible");
  const debt = of("merchant_receivable");
  const open = of("reversals_to_allocate");
  const unmatched = of("unexplained_funds");
  const untouched = Object.keys(held).length === 0;
  const nothingOfTheirs = unmatched <= 0 && pending === 0 && owed === 0;
  const amount = between(part, 1, 30_000);
  switch (kind) {
    case "payment_confirmed":
      return { event: { kind, principal: amount, buyerFees: flag ? 100 : 0 }, possible: untouched };
    case "payment_unexplained":
      return { event: { kind, taken: amount }, possible: untouched };
    case "unexplained_matched": {
      const principal = between(part, 1, Math.max(unmatched, 1) + (flag ? 0 : 1));
      return { event: { kind, principal, buyerFees: 0 }, possible: principal <= unmatched };
    }
    case "unexplained_owed_back":
      return { event: { kind }, possible: unmatched > 0 };
    case "order_succeeded":
      return { event: { kind, finalPrice: amount }, possible: pending > 0 };
    case "pending_owed_back":
      return { event: { kind }, possible: pending > 0 };
    case "share_owed_back":
      return { event: { kind }, possible: waiting + ready > 0 };
    case "share_payable":
      return { event: { kind }, possible: waiting > 0 };
    case "refund_confirmed": {
      const back = between(part, 1, owed + (flag ? 0 : 1));
      return { event: { kind, amount: back }, possible: back <= owed };
    }
    case "payout_confirmed": {
      const merchantFees = flag ? 0 : between(part, 0, Math.min(300, ready));
      const paid = Math.max(ready - merchantFees + (part === 1 && !flag ? 1 : 0), 0);
      return {
        event: { kind, amount: paid, merchantFees },
        possible: ready > 0 && paid + merchantFees === ready,
      };
    }
    case "paid_share_owed_back":
      return { event: { kind, kept: facts.kept }, possible: waiting + ready === 0 && facts.kept > debt };
    case "debt_returned": {
      const back = between(part, 1, debt + (flag ? 0 : 1));
      return { event: { kind, amount: back }, possible: back <= debt };
    }
    case "payment_taken_back": {
      // The partner takes back no more than it took (services/api/src/money/simulated-partner.ts).
      const most = facts.taken - facts.takenBack;
      return { event: { kind, amount: between(flag ? 1 : part, 1, most) }, possible: true };
    }
    case "taken_back_covered": {
      const sent = flag ? 0 : between(part, 0, owed);
      const handedOver = part > 0.5;
      const free = Math.max(unmatched, 0) + pending + owed - sent + (handedOver ? 0 : waiting + ready);
      return { event: { kind, refundsSent: sent, handedOver }, possible: open > 0 && free > 0 };
    }
    case "taken_back_borne_by_shop":
      return {
        event: { kind, kept: facts.kept },
        possible: open > 0 && nothingOfTheirs && (waiting + ready > 0 || facts.kept > debt),
      };
    case "taken_back_lost":
      return { event: { kind }, possible: open > 0 && nothingOfTheirs };
    case "partner_fee":
      return { event: { kind, amount: between(part, 1, 500) }, possible: true };
    case "money_out_unexplained":
      return { event: { kind, amount: between(part, 1, 500) }, possible: true };
    case "money_out_lost":
      return { event: { kind, amount: between(part, 1, flag ? 500 : 30_000) }, possible: true };
    case "own_money_in":
      return { event: { kind, amount }, possible: untouched };
  }
}

/** What the event did, by the partner's word. */
function happened(event: MoneyEvent, lines: readonly Line[], facts: Facts): void {
  const moved = (account: Account): number => lines.find((line) => line.account === account)?.amount ?? 0;
  if (event.kind === "payment_confirmed") {
    facts.taken += event.principal;
    facts.fees += event.buyerFees;
  } else if (event.kind === "payment_unexplained") facts.taken += event.taken;
  else if (event.kind === "order_succeeded") facts.finalPrice = event.finalPrice;
  else if (event.kind === "refund_confirmed") facts.refunded += event.amount;
  else if (event.kind === "payout_confirmed") {
    facts.paidShop += moved("merchant_eligible");
    facts.shopFees += event.merchantFees;
  } else if (event.kind === "debt_returned") facts.shopReturned += event.amount;
  else if (event.kind === "payment_taken_back") facts.takenBack += event.amount;
  else if (event.kind === "partner_fee") facts.partnerFees += event.amount;
  else if (event.kind === "money_out_unexplained") facts.unexplainedOut += event.amount;
  else if (event.kind === "money_out_lost") facts.givenByMistake += event.amount;
  else if (event.kind === "own_money_in") facts.ownMoney += event.amount;
}

/** Plays the steps, checking each entry as it's posted. */
function play(steps: readonly Step[]): {
  debits: { books: Books; facts: Facts }[];
  posted: Set<Kind>;
  refused: number;
} {
  const debits = [0, 1, 2].map(() => ({ books: new Books(), facts: new Facts() }));
  const posted = new Set<Kind>();
  let refused = 0;
  for (const one of steps) {
    const { books: own, facts } = debits[one.debit] as { books: Books; facts: Facts };
    if (one.kind === "payment_taken_back" && facts.taken - facts.takenBack <= 0) continue;
    // A second payment on the same debit is another debit's: the database's key refuses it (T35).
    if ((one.kind === "payment_confirmed" || one.kind === "payment_unexplained") && facts.taken > 0) continue;
    const before = own.held;
    const { event, possible } = asEvent(one, before, facts);
    if (!possible) {
      expect(() => own.post(event), event.kind).toThrow(RangeError);
      refused += 1;
      continue;
    }
    const lines = own.post(event);
    happened(event, lines, facts);
    posted.add(event.kind);
    checkEntry(lines);
    checkDebit(own.held, facts, lines);
  }
  return { debits, posted, refused };
}

function checkEntry(lines: readonly Line[]): void {
  const sum = (side: Line["side"]): number =>
    lines.filter((line) => line.side === side).reduce((total, line) => total + line.amount, 0);
  expect(sum("debit")).toBe(sum("credit"));
  expect(sum("debit")).toBeGreaterThan(0);
  expect(lines.every(({ amount }) => Number.isSafeInteger(amount) && amount > 0)).toBe(true);
  expect(new Set(lines.map(({ account }) => account)).size).toBe(lines.length);
}

function checkDebit(held: Balances, facts: Facts, lines: readonly Line[]): void {
  const of = (account: Account): number => held[account] ?? 0;
  // The journal mirrors the partner (T40).
  expect(of("partner_clearing")).toBe(facts.partnerHolds);
  for (const account of ACCOUNTS)
    if (account !== "partner_clearing" && account !== "unexplained_funds")
      expect(of(account), account).toBeGreaterThanOrEqual(0);
  // Mon Bro's own money is what it put in, and nothing else (FQ149).
  expect(of("own_funds")).toBe(facts.ownMoney);
  // Whenever something more is owed to the buyer, it, what they were given, by mistake too, and all
  // that they took back come to no more than they paid (T39). They can have more only by taking back
  // a payment already refunded, or by the partner's mistake: then nothing more is owed to them.
  if (lines.some(({ account, side }) => account === "buyer_refund_payable" && side === "credit"))
    expect(facts.refunded + facts.givenByMistake + facts.takenBack + of("buyer_refund_payable")).toBeLessThanOrEqual(
      facts.taken,
    );
  expect(facts.refunded + of("buyer_refund_payable")).toBeLessThanOrEqual(facts.taken);
  // The shop never has more than the final price, nor owes more than it kept.
  const share = of("conditional_merchant_payable") + of("merchant_eligible") + facts.paidShop;
  expect(share).toBeLessThanOrEqual(Math.min(facts.taken, facts.finalPrice ?? 0));
  expect(of("merchant_receivable")).toBeLessThanOrEqual(facts.kept);
}

/** Brings one debit to its end: what's owed is paid, and each open sum goes to someone. */
function settle({ books: own, facts }: { books: Books; facts: Facts }): void {
  const of = (account: Account): number => own.held[account] ?? 0;
  const post = (event: MoneyEvent): void => {
    const lines = own.post(event);
    happened(event, lines, facts);
    checkDebit(own.held, facts, lines);
  };
  if (of("unexplained_funds") > 0) post({ kind: "unexplained_owed_back" });
  if (of("customer_funds_pending") > 0) post({ kind: "pending_owed_back" });
  if (of("conditional_merchant_payable") > 0) post({ kind: "share_payable" });
  if (of("merchant_eligible") > 0) post({ kind: "payout_confirmed", amount: of("merchant_eligible"), merchantFees: 0 });
  if (of("merchant_receivable") > 0) post({ kind: "debt_returned", amount: of("merchant_receivable") });
  if (of("reversals_to_allocate") > 0 && of("buyer_refund_payable") > 0)
    post({ kind: "taken_back_covered", refundsSent: 0, handedOver: true });
  if (of("buyer_refund_payable") > 0) post({ kind: "refund_confirmed", amount: of("buyer_refund_payable") });
  if (of("reversals_to_allocate") > 0) post({ kind: "taken_back_lost" });
}

describe("generated histories, over several payments", () => {
  it("balance every entry, mirror the partner after each, and refuse what the debit can't have", () => {
    fc.assert(
      fc.property(history, (steps) => {
        play(steps);
      }),
      { numRuns: 1_000 },
    );
  });

  it("leave only the fees, the losses and money out that nothing explains, once all is settled", () => {
    fc.assert(
      fc.property(history, (steps) => {
        for (const one of play(steps).debits) {
          settle(one);
          const {
            partner_clearing,
            buyer_fees,
            merchant_fees,
            partner_fees,
            losses_allocated,
            own_funds,
            unexplained_funds,
            ...rest
          } = {
            partner_clearing: 0,
            buyer_fees: 0,
            merchant_fees: 0,
            partner_fees: 0,
            losses_allocated: 0,
            own_funds: 0,
            unexplained_funds: 0,
            ...one.books.held,
          };
          expect(Object.values(rest).every((amount) => amount === 0)).toBe(true);
          expect(unexplained_funds).toBeLessThanOrEqual(0);
          expect(partner_clearing).toBe(
            buyer_fees + merchant_fees + own_funds - partner_fees - losses_allocated + unexplained_funds,
          );
        }
      }),
      { numRuns: 1_000 },
    );
  });

  it("reach every kind of event, and refusals too, so the two above mean something", () => {
    expect(everyKind).toBe(true);
    const runs = fc.sample(history, { numRuns: 400, seed: 20261225 }).map(play);
    for (const kind of KINDS) expect(runs.filter(({ posted }) => posted.has(kind)).length, kind).toBeGreaterThan(20);
    expect(runs.filter(({ refused }) => refused > 0).length).toBeGreaterThan(200);
  });
});
