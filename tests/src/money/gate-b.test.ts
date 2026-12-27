// Gate B's money, from end to end (docs/MILESTONES.md, "Gate B"; T34, T39 to T44; F04, F12, F13, F14, F16; UX10): one week
// of five buyers and a shop, played by the server, its worker and the simulated partner in one set of books. After every
// step the whole journal is read again on its own: each entry balances, and no sum is anywhere it shouldn't be. Each rule's
// own cases are beside this file. `GATE_B_OUT=<file>` writes the steps for the gate's report. The money is made up.
import { writeFileSync } from "node:fs";
import { balances, type Account } from "@monbro/domain/money";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { deciding, previewed, report, studioStep } from "../support/money-cases.ts";
import { recoveryOf, settledOn, takenBack } from "../support/recovery-cases.ts";
import { answered, ask, people, readAs, someone, type Json } from "./asks.ts";
import { correct } from "./correction-world.ts";
import { removeOrders, wrongInTheBooks } from "./orders.ts";
import { acts, DAY, HOUR, MINUTE, trialOn, type PaymentWorld } from "./payment-world.ts";
import { onlyPayout, paidShop, payoutsOf, prepare, sendNow, sold } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { compared, nextDay, onlyDifference, today } from "./statement-world.ts";

const sql = appSql(8);
beforeAll(() => removeOrders(sql));
beforeEach(() => newBooks(sql));
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

/** The accounts as the report names them. */
const NAMES: Partial<Record<Account, string>> = {
  partner_clearing: "at the partner",
  customer_funds_pending: "paid, price not final",
  conditional_merchant_payable: "the shop's share",
  buyer_refund_payable: "owed to buyers",
  reversals_to_allocate: "taken back, not settled",
};
type Side = "debit" | "credit";

/** The week, told step by step. */
class Diary {
  private readonly rows: string[] = [];
  private readonly world: PaymentWorld;
  constructor(world: PaymentWorld) {
    this.world = world;
  }
  /** What the whole journal holds, by account. */
  async holds(): Promise<Partial<Record<Account, number>>> {
    const lines = await sql<{ account: Account; side: Side; amount: number }[]>`
      SELECT account, side, amount_xof::int AS amount FROM app.journal_line`;
    return Object.fromEntries(Object.entries(balances([...lines])).filter(([, sum]) => sum !== 0));
  }
  async step(said: string, holds: Partial<Record<Account, number>>): Promise<void> {
    expect(await wrongInTheBooks(sql)).toEqual([]);
    const its = await this.holds();
    expect(its, said).toEqual(holds);
    const at = new Date(Number(this.world.now().epochMicroseconds / 1000n)).toISOString();
    const books = Object.entries(its).map(
      ([name, sum]) => `${NAMES[name as Account] ?? name} ${sum.toLocaleString("fr-FR")}`,
    );
    this.rows.push(
      `| ${String(this.rows.length + 1)} | ${at.slice(5, 16).replace("T", " ")} | ${said} | ${books.join("; ") || "nothing"} |`,
    );
  }
  write(): void {
    const out = process.env["GATE_B_OUT"];
    if (out !== undefined)
      writeFileSync(
        out,
        `Simulation: aucun argent réel.\n\n| Step | Server's time | What happened | The journal, F CFA |\n|---|---|---|---|\n${this.rows.join("\n")}\n`,
      );
  }
}
const payment = (world: PaymentWorld, who: string, id: string): Promise<Json> =>
  answered(world, who, "getStudioPayment", `/v1/studio/payments/${id}`);
/** The entries about a debit, in turn. */
const entries = async (debit: string | null) =>
  (await sql<{ kind: string }[]>`SELECT kind FROM app.journal_entry WHERE debit_id = ${debit} ORDER BY seq`).map(
    ({ kind }) => kind,
  );
/** What the partner holds under a reference. */
const atPartner = async (reference: string) =>
  (await sql<[{ n: number }]>`SELECT count(*)::int AS n FROM app.simulated_movement WHERE reference = ${reference}`)[0]
    .n;

const hears = { messages: true, answers: true };
it(
  "Gate B: a week of money that adds up at every step",
  { timeout: 120_000 },
  trialOn(sql)(async (world) => {
    // The partner's first message is lost for an hour.
    hears.messages = false;
    const diary = new Diary(world);
    const [finance, admin] = [await someone(world, "finance"), await someone(world, "admin")];
    const shop = await paidShop(world);
    const at = { branchId: shop.branch, variantId: shop.variant };

    // A debit whose answer is late (F04, F16).
    const late = await world.order(at);
    await world.start(late);
    const asked = await world.payment(late);
    await world.plays.play("collection", asked.reference, "silent_then_success");
    await world.pass(11 * MINUTE);
    expect(await payment(world, finance, asked.id)).toMatchObject({ state: "to_verify" });
    await diary.step("A buyer is asked for 15 000. The partner says nothing for ten minutes: « À vérifier ».", {});
    await world.pass(HOUR);
    expect(await payment(world, finance, asked.id)).toMatchObject({ state: "confirmed" });
    expect(world.asked.filter((call) => call === `start ${asked.reference}`)).toHaveLength(1);
    expect(world.asked.at(-1)).toBe(`lookup ${asked.reference}`);
    const first = await world.payment(late);
    await diary.step("We ask it again about that same payment, and it answers that it was paid. Confirmed.", {
      ...{ partner_clearing: 15_000, customer_funds_pending: 15_000 },
    });

    // The partner's own message at last, then again and again (F03).
    hears.messages = true;
    await world.pass(MINUTE);
    const said = { ...world.movement(asked, shop.merchant), providerReference: first.theirs ?? "" };
    await world.tell(said, "evt-again");
    await world.tell(said, "evt-again");
    await world.tell(said);
    await world.work();
    expect(await entries(first.debit)).toEqual(["payment_confirmed"]);
    expect(await atPartner(asked.reference)).toBe(1);
    await diary.step("Its message comes at last, then three times more. Still one debit, and one entry.", {
      ...{ partner_clearing: 15_000, customer_funds_pending: 15_000 },
    });

    // A partial refund the partner never received the first time, then the rest (F12, F16; T41).
    await world.plays.play("refund", asked.reference, "never_received");
    await acts(world, late).price(10_000);
    await diary.step("The final price is 10 000: 5 000 is owed to the buyer.", {
      ...{ partner_clearing: 15_000, conditional_merchant_payable: 10_000, buyer_refund_payable: 5_000 },
    });
    await world.pass(2 * HOUR);
    const [partial] = await world.refunds(first.debit ?? "");
    expect(partial).toMatchObject({ state: "confirmed", amount: 5_000 });
    /** What the partner was asked of a refund, in turn: sent, or looked up. */
    const askedOf = (reference = "") =>
      world.askedBack.flatMap((call) => (call.endsWith(` ${reference}`) ? [call.split(" ")[0]] : [])).join(" ");
    expect(askedOf(partial?.reference)).toMatch(/^send( lookup)+ send( lookup)*$/u);
    expect(await atPartner(partial?.reference ?? "")).toBe(1);
    await diary.step(
      "The refund's instruction is lost on its way. The partner says it never had it, and the same one leaves again: one refund of 5 000, confirmed.",
      { partner_clearing: 10_000, conditional_merchant_payable: 10_000 },
    );
    await world.plays.play("refund", asked.reference, "silent_then_success");
    await acts(world, late).end("not_supplied");
    await world.pass(MINUTE);
    const rest = (await world.refunds(first.debit ?? "")).find(({ id }) => id !== partial?.id);
    if (rest === undefined) throw new Error("the rest isn't owed");
    expect(rest).toMatchObject({ state: "submitted", amount: 10_000 });
    await diary.step(
      "The shop can't supply it: the other 10 000 is owed too, 15 000 in all. The partner doesn't answer.",
      {
        ...{ partner_clearing: 10_000, buyer_refund_payable: 10_000 },
      },
    );
    // Finance presses « Vérifier » twice (S10; UX10).
    const verify = async () => {
      const body = { reason: "L’acheteur dit n’avoir rien reçu." };
      return readAs(
        "reconcileStudioRefund",
        await ask(world, finance, "POST", `/v1/studio/refunds/${rest.id}/reconcile`, body),
      )["reply"];
    };
    world.clock.advance(MINUTE);
    expect([await verify(), await verify()]).toEqual(["unreachable", "asked_recently"]);
    await world.pass(HOUR);
    expect((await world.refunds(first.debit ?? "")).map(({ state }) => state)).toEqual(["confirmed", "confirmed"]);
    expect(askedOf(rest.reference)).toMatch(/^send( lookup)+$/u);
    expect(await atPartner(rest.reference)).toBe(1);
    await diary.step(
      "« Vérifier », twice: it asks about that same refund and sends none. The partner then confirms it: sent once.",
      {},
    );

    // Four sales: one that goes well, one the statement contradicts (F13), one in dispute (F14), one whose payment the partner
    // takes back (F10).
    const four = [];
    for (let sale = 0; sale < 4; sale += 1) four.push(await sold(world, shop, 15_000));
    const [good, wrong, disputed, back] = four;
    if (good === undefined || wrong === undefined || disputed === undefined || back === undefined)
      throw new Error("four");
    await world.plays.misstate(wrong.payment.theirs ?? "", "collection", 14_000);
    const day = today(world);
    await diary.step("Four more buyers pay 15 000 each, and have their goods.", {
      ...{ partner_clearing: 60_000, conditional_merchant_payable: 60_000 },
    });
    const caseId = (await report(world, disputed.buyer, disputed.payment.id, "defective"))["id"] as string;
    await takenBack(world, back.payment);
    const recovery = await recoveryOf(world, finance, back.payment.id);
    const held45 = { partner_clearing: 45_000, conditional_merchant_payable: 60_000, reversals_to_allocate: 15_000 };
    await diary.step(
      "One buyer says that it's faulty. The partner takes back the payment of another: a case opens by itself.",
      held45,
    );
    await nextDay(world);
    const difference = await onlyDifference(world);
    expect(difference).toMatchObject({
      kind: "amount",
      ours: 15_000,
      theirs: 14_000,
      about: wrong.payment.id,
      settled: false,
    });
    expect(await compared(world, day)).toMatchObject({ ours: 45_000, theirs: 44_000 });
    await diary.step(
      "The partner's statement has 14 000 for the second sale: 44 000 at the day's end, against our 45 000. A difference opens.",
      held45,
    );
    await world.pass(2 * DAY + 6 * HOUR);
    await prepare(world);
    const payout = await onlyPayout(world, shop);
    expect(payout.pays).toEqual([good.order]);
    const held = await answered(world, finance, "listStudioHeldSales", "/v1/studio/held-sales?state=held");
    expect(
      (held["items"] as Json[])
        .map(({ sale_id: id, holds }) => [id, (holds as Json[]).map(({ reason }) => reason)])
        .sort(),
    ).toEqual(
      [
        [wrong.order, ["partner_difference"]],
        [disputed.order, ["dispute"]],
        [back.order, ["payment_reversed"]],
      ].sort(),
    );
    await sendNow(world, finance, [payout.id]);
    await world.pass(HOUR);
    expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", amount: 15_000 });
    await diary.step(
      "The 48 hours after the handover are over: finance sends the shop its first sale alone, 15 000. The three others are held, each with its reason.",
      { partner_clearing: 30_000, conditional_merchant_payable: 45_000, reversals_to_allocate: 15_000 },
    );

    // The difference and the payment taken back, each settled by two people; the dispute, decided.
    await correct(world, { author: finance, approver: admin }, difference.id, "keep_ours");
    expect(await onlyDifference(world)).toMatchObject({ settled: true });
    const decision = deciding(await previewed(world, admin, caseId), "supplied_as_agreed");
    expect(await studioStep(world, admin, caseId, "decision", decision)).toMatchObject({
      money: { decision: "supplied_as_agreed" },
    });
    await diary.step(
      "With the partner's written answer, one person proposes to keep our 15 000, and another approves. The dispute is decided for the shop.",
      { partner_clearing: 30_000, conditional_merchant_payable: 45_000, reversals_to_allocate: 15_000 },
    );
    await settledOn(world, { author: finance, approver: admin }, recovery, "shop_bears");
    await diary.step("Two people settle that the payment taken back is the shop's to bear: it isn't paid that sale.", {
      ...{ partner_clearing: 30_000, conditional_merchant_payable: 30_000 },
    });
    await world.pass(2 * DAY + 6 * HOUR);
    await prepare(world);
    for (const { id, state } of await payoutsOf(world, shop))
      if (state === "preparing") await sendNow(world, finance, [id]);
    await world.pass(HOUR);
    expect((await payoutsOf(world, shop)).map(({ state, pays }) => [state, pays.length])).toEqual([
      ["confirmed", 1],
      ["confirmed", 2],
    ]);
    await diary.step(
      "48 hours after the decision, finance sends the two sales left, 30 000. Nobody is owed anything, and our journal has nothing left at the partner.",
      {},
    );
    // The partner's books, on that day's statement: the 1 000 two people settled, and nothing else, sets them apart from ours.
    const last = today(world);
    await nextDay(world);
    expect(await compared(world, last)).toMatchObject({ ours: 0, theirs: -1_000, compared: true });
    expect(await onlyDifference(world)).toMatchObject({ settled: true });
    await diary.step(
      "The partner's statement of that day ends 1 000 below our journal: it's the wrong sum of the first day, settled, which the partner has yet to correct in its own books. No new difference.",
      {},
    );
    diary.write();
  }),
);
