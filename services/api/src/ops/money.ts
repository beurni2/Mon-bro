// The script `money` (`ops money`; ADR-009, ADR-076; T32, T34, T36, T41, T43, T44; docs/plans/stage-4-money-script.md):
// what Stage 6 will do to a payment, played on `dev` until then, on made-up money. It opens a paid order for a test
// account, starts its payment, gives its final price, ends it or hands it over, by the functions Stage 6 will call; and
// it says what the simulated partner does by itself. It never says what became of a payment, nor calls the partner:
// `dev`'s worker does, and the partner's own word confirms the money. Nor does it send a payout: an operator does, in
// Studio; it only chooses how the partner answers a shop's next one. A Plan d'offre fills with sample buyers, who join it
// by the app's own routes (./sample-buyers.ts; docs/plans/stage-6-sample-buyers.md); and so does a Plan d'achat, where no
// money is (docs/plans/stage-7-sample-members.md).
//
// What it's told and what it prints are public (the runs of a public repository): our references, states, made-up sums
// and ids that are public already. A buyer is named by their number's place among `dev`'s test numbers (T13).

import type postgres from "postgres";
import { endOrder, handOver, lockOrder, openOrder, setFinalPrice, type EndedBecause } from "../money/paid-orders.ts";
import { startPayment } from "../money/payments.ts";
import { us } from "../money/reads.ts";
import { canPlay, OUTCOME_NAMES, type OutcomeName } from "../money/simulated-outcomes.ts";
import { SIMULATED, type SimulatedPlays } from "../money/simulated-partner.ts";
import type { Clock } from "../time/clock.ts";
import { dayOf } from "../time/instants.ts";
import { ANSWERS, MOST_SAMPLES, SampleBuyers, SampleRefused } from "./sample-buyers.ts";

type Tx = postgres.TransactionSql;

/** What the script refuses, in words it may print. */
export class MoneyScriptError extends Error {}

export interface MoneyDeps {
  readonly sql: postgres.Sql;
  readonly clock: Clock;
  readonly plays: SimulatedPlays;
  /** The n-th of `dev`'s test numbers, from 1; it throws in words of its own for one that isn't there. */
  readonly numberAt: (position: string) => string;
  /** Waits a second, for what `dev`'s worker does meanwhile. */
  readonly pause: () => Promise<void>;
}

/** An act and what it takes: `order=…` may be left out after an `open` of the same run. */
const ACTS = {
  open: ["buyer", "branch", "product", "maximum", "deposit", "condition"],
  pay: ["order", "outcome", "refund"],
  price: ["order", "amount"],
  end: ["order", "because"],
  "hand-over": ["order"],
  "take-back": ["payment"],
  misstate: ["payment", "amount"],
  debit: ["branch", "amount"],
  payout: ["branch", "outcome"],
  show: ["order"],
  join: ["plan", "buyers", "answer"],
  leave: ["plan", "buyers"],
  plan: ["plan"],
  interest: ["plan", "people"],
  "lose-interest": ["plan", "people"],
  demand: ["plan"],
} as const satisfies Record<string, readonly string[]>;
type ActName = keyof typeof ACTS;
export const MONEY_ACTS = Object.keys(ACTS) as readonly ActName[];

/** The ways each instruction can go, of all the partner's. */
const outcomesOf = (kind: "collection" | "refund" | "payout") =>
  OUTCOME_NAMES.filter((outcome) => canPlay(kind, outcome));

/** The most an order may cost, as `app.paid_order` says. */
const MOST_XOF = 1_000_000_000;

const ENDS: readonly EndedBecause[] = [
  "minimum_not_met",
  "seller_cancelled",
  "buyer_cancelled",
  "no_place",
  "not_supplied",
];

interface Act {
  readonly name: ActName;
  readonly given: ReadonlyMap<string, string>;
}

/**
 * The acts of `text`, in order: `open; buyer=1; branch=brp_x; product=var_x; maximum=15000 | pay; outcome=success`.
 * All of it is read before anything is done, so a word it doesn't know changes nothing. What was typed is never said
 * back: it could be a number typed by mistake (T13).
 */
export function actsOf(text: string): Act[] {
  return text.split("|").map((part, place) => {
    const act = `act ${String(place + 1)}`;
    const [name = "", ...words] = part.split(";").map((word) => word.trim());
    if (!Object.hasOwn(ACTS, name)) throw new MoneyScriptError(`${act} isn't one of ${MONEY_ACTS.join(", ")}`);
    const takes: readonly string[] = ACTS[name as ActName];
    const given = new Map<string, string>();
    for (const [at, word] of words.entries()) {
      const [, key = "", value = ""] = /^([a-z]+)=(\S.{0,99})$/u.exec(word) ?? [];
      if (!takes.includes(key))
        throw new MoneyScriptError(
          `${act}, ${name}, takes ${takes.join("=…, ")}=…, and its detail ${String(at + 1)} is none of them`,
        );
      if (given.has(key)) throw new MoneyScriptError(`${act}, ${name}, has ${key} twice`);
      given.set(key, value);
    }
    return { name: name as ActName, given };
  });
}

/** Plays `acts` in order, each on its own, and says what came of each; the first that can't be done stops the rest. */
export async function playMoney(deps: MoneyDeps, acts: readonly Act[], say: (line: string) => void): Promise<void> {
  const buyers = acts.some(({ name }) => PLAN_ACTS.has(name)) ? new SampleBuyers(deps) : undefined;
  try {
    await playEach(deps, acts, say, buyers);
  } finally {
    await buyers?.close();
  }
}
/** Those about a Plan d'offre, or a Plan d'achat, which its sample buyers do. */
const PLAN_ACTS: ReadonlySet<ActName> = new Set(["join", "leave", "plan", "interest", "lose-interest", "demand"]);

async function playEach(
  deps: MoneyDeps,
  acts: readonly Act[],
  say: (line: string) => void,
  buyers: SampleBuyers | undefined,
): Promise<void> {
  let opened: string | undefined;
  for (const { name, given } of acts) {
    const need = (key: string): string => {
      const value = given.get(key);
      if (value === undefined) throw new MoneyScriptError(`${name} needs ${key}=…`);
      return value;
    };
    const francs = (key: string): number => {
      const text = need(key);
      const amount = /^[1-9]\d{0,9}$/u.test(text) ? Number(text) : 0;
      if (amount < 1 || amount > MOST_XOF)
        throw new MoneyScriptError(`${name}: ${key} is whole francs, such as 15000, ${String(MOST_XOF)} at most`);
      return amount;
    };
    const one = <T extends string>(key: string, values: readonly T[], otherwise?: T): T => {
      const value = given.get(key) ?? otherwise;
      const found = values.find((each) => each === value);
      if (found === undefined) throw new MoneyScriptError(`${name}: ${key} is one of ${values.join(", ")}`);
      return found;
    };
    const { sql, clock, plays } = deps;
    /** Does `step` to the order the act names, or the one just opened, under its lock. */
    const onOrder = async <T>(step: (tx: Tx, order: Awaited<ReturnType<typeof lockOrder>>) => Promise<T>) => {
      const reference = given.get("order")?.toUpperCase() ?? opened;
      if (reference === undefined) throw new MoneyScriptError(`${name} needs order=…, or an open before it`);
      return sql.begin(async (tx) => {
        const [row] = await tx<{ id: string; source: string }[]>`
          SELECT id, source FROM app.paid_order WHERE reference = ${reference}`;
        if (row === undefined) throw new MoneyScriptError(`${name}: no order has that reference`);
        // Its place and its money go together (../campaign-places.ts), which this script doesn't do.
        if (row.source === "campaign") throw new MoneyScriptError(`${name}: ${reference} is a place in a plan`);
        return { reference, value: await step(tx, await lockOrder(tx, row.id)) };
      });
    };

    switch (name) {
      case "open": {
        const phone = deps.numberAt(need("buyer"));
        const maximumXof = francs("maximum");
        const dueNowXof = given.has("deposit") ? francs("deposit") : maximumXof;
        if (dueNowXof > maximumXof) throw new MoneyScriptError("open: the deposit is more than the highest price");
        const condition = one("condition", ["new", "used"], "new");
        const variantId = need("product");
        opened = await sql.begin(async (tx) => {
          const [buyer] = await tx<
            { id: string }[]
          >`SELECT user_id AS id FROM app.user_phone WHERE phone_e164 = ${phone}`;
          if (buyer === undefined) throw new MoneyScriptError("open: that test number has never signed in to the app");
          const [product] = await tx<{ number: number }[]>`
            SELECT v.number FROM app.catalog_version v JOIN app.catalog_entry e ON e.id = v.entry_id
            WHERE v.entry_id = ${variantId} AND e.kind = 'variant' AND e.archived_at IS NULL AND v.state = 'published'
            ORDER BY v.number DESC LIMIT 1`;
          if (product === undefined) throw new MoneyScriptError("open: no published product has that id");
          const { id: branchId } = await branchOf(tx, name, need("branch"));
          const id = await openOrder(
            tx,
            {
              ...{
                source: "simulation",
                buyerId: buyer.id,
                branchId,
                variantId,
                catalogVersion: product.number,
                condition,
              },
              ...{ paymentModel: given.has("deposit") ? "deposit" : "full", maximumXof, dueNowXof, buyerFeesXof: 0 },
            },
            await clock.sample(tx),
          );
          const [made] = await tx<{ reference: string }[]>`SELECT reference FROM app.paid_order WHERE id = ${id}`;
          return made?.reference;
        });
        say(
          `open: made the order ${opened ?? ""}, ${String(dueNowXof)} F CFA to pay now of ${String(maximumXof)} at most`,
        );
        break;
      }
      case "pay": {
        const outcome = one<OutcomeName>("outcome", outcomesOf("collection"), "success");
        // The first refund this payment then owes, whenever that is.
        const refund = given.has("refund") ? one<OutcomeName>("refund", outcomesOf("refund")) : undefined;
        const { reference, value } = await onOrder(async (tx, order) => {
          const started = await startPayment(tx, order, SIMULATED, await clock.sample(tx));
          if (!("paymentId" in started)) return { outcome: started.outcome, payment: undefined };
          const [row] = await tx<
            { reference: string }[]
          >`SELECT reference FROM app.payment WHERE id = ${started.paymentId}`;
          // Decided at the partner's before the payment is committed, so before the worker can send it.
          if (started.outcome === "started" && row !== undefined) {
            await plays.play("collection", row.reference, outcome);
            if (refund !== undefined) await plays.play("refund", row.reference, refund);
          }
          return { outcome: started.outcome, payment: row?.reference };
        });
        if (value.outcome === "started")
          say(
            `pay: started the payment ${value.payment ?? ""} of ${reference}; the partner will answer: ${outcome}` +
              (refund === undefined ? "" : `, then to its refund: ${refund}`),
          );
        else if (value.outcome === "found")
          say(`pay: ${reference} already has the payment ${value.payment ?? ""}, not settled yet; nothing was started`);
        else throw new MoneyScriptError(`pay: ${reference} waits for no payment (${value.outcome})`);
        break;
      }
      case "price": {
        const amount = francs("amount");
        const { reference, value } = await onOrder(async (tx, order) => {
          const { least, most } = await pricesOf(tx, order.id);
          if (amount < least || amount > most)
            throw new MoneyScriptError(
              `price: it's from ${String(least)} to ${String(most)} F CFA, as the buyer accepted`,
            );
          return setFinalPrice(tx, order, amount, await clock.sample(tx));
        });
        if (!value) throw new MoneyScriptError(`price: ${reference} isn't open and paid, so it takes no price`);
        say(`price: ${reference} succeeded at ${String(amount)} F CFA`);
        break;
      }
      case "end": {
        const because = one("because", ENDS);
        const { reference, value } = await onOrder(async (tx, order) =>
          endOrder(tx, order, because, await clock.sample(tx)),
        );
        if (!value) throw new MoneyScriptError(`end: ${reference} can't end as ${because} where it stands`);
        say(`end: ${reference} ended, ${because}`);
        break;
      }
      case "hand-over": {
        const { reference, value } = await onOrder(async (tx, order) => handOver(tx, order, await clock.sample(tx)));
        if (!value) throw new MoneyScriptError(`hand-over: ${reference} has nothing to hand over`);
        say(`hand-over: ${reference} is handed over`);
        break;
      }
      case "take-back": {
        const { reference, theirs } = await paymentOf(sql, name, need("payment"));
        await plays.takeBack(theirs).catch(refusedBy(name));
        say(`take-back: the partner took back ${reference}, and will say so`);
        break;
      }
      case "misstate": {
        const amount = francs("amount");
        const { reference, theirs } = await paymentOf(sql, name, need("payment"));
        const { movement, now } = await sql.begin(async (tx) => {
          const [movement] = await tx<{ amount: number; settles_us: string; wrong: boolean }[]>`
            SELECT m.amount_xof::float8 AS amount, ${us(tx, tx`m.settles_at`)} AS settles_us, x.line IS NOT NULL AS wrong
            FROM app.simulated_movement m
            LEFT JOIN app.simulated_misstatement x ON x.provider_reference = m.provider_reference AND x.line = 'collection'
            WHERE m.provider_reference = ${theirs}`;
          return { movement, now: (await clock.sample(tx)).epochMicroseconds };
        });
        if (movement?.wrong === true)
          throw new MoneyScriptError("misstate: its statement already has a wrong sum for it");
        if (movement?.amount === amount) throw new MoneyScriptError("misstate: that's the sum it took: give another");
        // Its statement may come, or be compared, from the next day on.
        if (movement === undefined || dayOf(BigInt(movement.settles_us)) !== dayOf(now))
          throw new MoneyScriptError("misstate: only on the day of the payment, before its statement");
        await plays.misstate(theirs, "collection", amount).catch(refusedBy(name));
        say(`misstate: the partner's statement will have ${String(amount)} F CFA for ${reference}`);
        break;
      }
      case "debit": {
        const amount = francs("amount");
        const { merchant } = await branchOf(sql, name, need("branch"));
        await plays.debitUnasked(merchant, amount);
        say(`debit: the partner debited ${String(amount)} F CFA that nobody asked for, and will say so`);
        break;
      }
      case "payout": {
        const outcome = one<OutcomeName>("outcome", outcomesOf("payout"));
        const { merchant } = await branchOf(sql, name, need("branch"));
        // The first payout sent to that branch's shop, whoever sends it and whenever that is.
        await plays.play("payout", merchant, outcome);
        say(`payout: the partner will answer the shop's next payout: ${outcome}`);
        break;
      }
      case "show": {
        const { reference, value } = await onOrder((tx, order) => shown(tx, order.id));
        for (const line of value) say(`show: ${reference}: ${line}`);
        break;
      }
      case "join":
      case "leave":
      case "plan":
      case "interest":
      case "lose-interest":
      case "demand": {
        if (buyers === undefined) throw new Error("money: no sample buyers for an act about a plan");
        const planId = need("plan");
        const count = (key: "buyers" | "people"): number => {
          const text = need(key);
          const many = /^[1-9]\d?$/u.test(text) ? Number(text) : 0;
          if (many < 1 || many > MOST_SAMPLES)
            throw new MoneyScriptError(`${name}: ${key} is a number from 1 to ${String(MOST_SAMPLES)}`);
          return many;
        };
        const told = (line: string) => {
          say(`${name}: ${line}`);
        };
        try {
          if (name === "join") await buyers.join(planId, count("buyers"), one("answer", ANSWERS, "paid"), told);
          else if (name === "leave") await buyers.leave(planId, count("buyers"), told);
          else if (name === "plan") told(await buyers.standing(planId));
          else if (name === "interest") await buyers.want(planId, count("people"), told);
          else if (name === "lose-interest") await buyers.unwant(planId, count("people"), told);
          else told(await buyers.demand(planId));
        } catch (error) {
          throw error instanceof SampleRefused ? new MoneyScriptError(`${name}: ${error.message}`) : error;
        }
        break;
      }
    }
  }
}

/** A payment by our reference, and the partner's own. */
async function paymentOf(sql: postgres.Sql, act: string, given: string) {
  const reference = given.toUpperCase();
  const [row] = await sql<{ theirs: string | null }[]>`
    SELECT provider_reference AS theirs FROM app.payment WHERE reference = ${reference}`;
  if (row?.theirs == null) throw new MoneyScriptError(`${act}: the partner knows no payment of that reference`);
  return { reference, theirs: row.theirs };
}
/** The partner's own refusal, in its module's words; any other error as it is. */
const refusedBy = (act: string) => (error: unknown) => {
  const refused = error instanceof Error && error.message.startsWith("simulated partner: ");
  throw refused ? new MoneyScriptError(`${act}: ${error.message.slice(19)}`) : error;
};

/** A branch by its storefront's own public id. Who may sell what to whom is for Stage 6 to ask, not for this script. */
async function branchOf(tx: Tx | postgres.Sql, act: string, publicId: string) {
  const [branch] = await tx<{ id: string; merchant: string }[]>`
    SELECT id, merchant_id AS merchant FROM app.branch WHERE public_id = ${publicId}`;
  if (branch === undefined) throw new MoneyScriptError(`${act}: no branch has that public id`);
  return branch;
}

/** The prices an order may end at: never less than its deposit nor more than the highest price accepted (T36). */
async function pricesOf(tx: Tx, orderId: string): Promise<{ readonly least: number; readonly most: number }> {
  const [row] = await tx<{ least: number; most: number }[]>`
    SELECT CASE payment_model WHEN 'deposit' THEN due_now_xof ELSE 1 END::float8 AS least, maximum_xof::float8 AS most
    FROM app.paid_order WHERE id = ${orderId}`;
  if (row === undefined) throw new Error("money: the order went missing");
  return row;
}

/** An order, its payments and their refunds, by our references. */
async function shown(tx: Tx, orderId: string): Promise<string[]> {
  const [order] = await tx<{ state: string; final: number | null; handed: boolean; because: string | null }[]>`
    SELECT state, final_price_xof::float8 AS final, handed_over_at IS NOT NULL AS handed, ended_because AS because
    FROM app.paid_order WHERE id = ${orderId}`;
  const payments = await tx<
    {
      reference: string;
      state: string;
      trouble: string | null;
      taken: number | null;
      pays: boolean;
      owed: number;
      refunds: { reference: string; state: string; trouble: string | null; amount: number; reason: string }[];
    }[]
  >`
    SELECT p.reference, p.state, p.trouble, d.taken_xof::float8 AS taken,
           d.id IS NOT NULL AND o.paid_by IS NOT DISTINCT FROM d.id AS pays,
           coalesce((SELECT sum(app.journal_change(l.account, l.side, l.amount_xof))
                     FROM app.journal_entry j JOIN app.journal_line l ON l.entry_id = j.id
                     WHERE j.debit_id = d.id AND l.account = 'buyer_refund_payable'), 0)::float8 AS owed,
           ARRAY(SELECT json_build_object('reference', r.reference, 'state', r.state, 'trouble', r.trouble,
                                          'amount', r.amount_xof, 'reason', r.reason)
                 FROM app.refund r WHERE r.debit_id = d.id ORDER BY r.created_at, r.id) AS refunds
    FROM app.payment p JOIN app.paid_order o ON o.id = p.order_id LEFT JOIN app.debit d ON d.id = p.debit_id
    WHERE p.order_id = ${orderId} ORDER BY p.started_at, p.id`;
  return [
    [
      order?.state,
      ...(order?.final == null ? [] : [`at ${String(order.final)} F CFA`]),
      ...(order?.handed === true ? ["handed over"] : []),
      ...(order?.because == null ? [] : [order.because]),
    ].join(", "),
    ...payments.flatMap(({ reference, state, trouble, taken, pays, owed, refunds }) => [
      [
        `payment ${reference} ${state}`,
        ...(trouble === null ? [] : [trouble]),
        ...(taken === null ? [] : [`${String(taken)} F CFA taken`]),
        ...(pays ? ["pays the order"] : []),
        ...(owed === 0 ? [] : [`${String(owed)} F CFA owed back`]),
      ].join(", "),
      ...refunds.map((refund) =>
        [
          `refund ${refund.reference} ${refund.state}`,
          ...(refund.trouble === null ? [] : [refund.trouble]),
          `${String(refund.amount)} F CFA`,
          refund.reason,
        ].join(", "),
      ),
    ]),
  ];
}
