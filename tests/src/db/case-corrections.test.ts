// Who bears a payment the partner took back holds the shape db/migrations/0073_case_corrections.sql gives it, whatever the
// server does (spec §12, §16, §17; T38, T40, T43; FQ127, FQ128; docs/plans/stage-4-corrections.md section 5): two people
// for each, and at the commit its entry, its case, its shop's side and its shop's debt say the same. The server opens the
// case (../support/recovery-cases.ts); each test then writes its own rows in a transaction that's rolled back.
import { post } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql, sqlState } from "../database.ts";
import { people, someone } from "../money/asks.ts";
import { removeOrders } from "../money/orders.ts";
import { trialOn, type PaymentWorld } from "../money/payment-world.ts";
import { reference } from "../money/payout-rows.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";
import { report } from "../support/money-cases.ts";
import { answeredCase, givenBack, paidOut } from "../support/paid-cases.ts";
import { recoveryOf, saleAt, takenBack } from "../support/recovery-cases.ts";

const sql = appSql(6);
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
const trial = trialOn(sql);

const CHECK = "23514";
const REFUSED = "23000";
const UNIQUE = "23505";
type Row = Readonly<Record<string, unknown>>;
type Step = (tx: TransactionSql) => Promise<unknown>;

class Undo extends Error {}
/** What the commit of these alone would say: its refusal, or "none". Nothing stays. */
async function atCommit(...steps: readonly Step[]): Promise<string> {
  let said = "none";
  await sql
    .begin(async (tx) => {
      said = await sqlState(tx, async (sp) => {
        for (const step of steps) await step(sp);
        await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        throw new Undo();
      });
      throw new Undo();
    })
    .catch((error: unknown) => {
      if (!(error instanceof Undo)) throw error;
    });
  return said === `not a database error: ${String(new Undo())}` ? "none" : said;
}

const TOLD = "Ce paiement reste à la charge de la boutique.";
/** Each step by which the server settles who bears `amount`, one by one, but for what a test changes. */
function settling(
  world: PaymentWorld,
  of: { readonly caseId: string; readonly debit: string; readonly author: string; readonly approver: string },
  its: {
    kind?: "shop_bears" | "loss";
    amount?: number;
    left?: number;
    loses?: number;
    owes?: number;
    kept?: number;
  } = {},
) {
  const { caseId, debit, author, approver } = of;
  const { kind = "shop_bears", amount = 15_000, left = 0, owes = 0, kept = 0 } = its;
  const { loses = amount - left } = its;
  const now = world.now();
  const at = new Date(Number(now.epochMicroseconds / 1000n)).toISOString();
  const correction = { id: id("cor"), reference: reference() };
  const decision = kind === "shop_bears" ? "loss_to_shop" : "loss_not_to_shop";
  const effect = { amount_xof: amount, shop_loses_xof: loses, shop_owes_xof: owes, left_xof: left };
  const proposes =
    (over: Row = {}): Step =>
    (tx) =>
      tx`INSERT INTO app.correction ${tx({
        ...{ ...correction, case_id: caseId, kind, amount_xof: amount, effect: tx.json(effect), state: "proposed" },
        ...{ reason: "Repris par le partenaire.", shop_message: TOLD, by_operator: author, version: 1 },
        ...{ proposed_at: at, updated_at: at, ...over },
      })}`;
  const approves =
    (over: Row = {}): Step =>
    (tx) =>
      tx`UPDATE app.correction SET ${tx({
        ...{ state: "approved", decided_by: approver, decided_at: at, decision_note: "Vu.", stated: true },
        ...{ updated_at: at, version: 2, ...over },
      })} WHERE id = ${correction.id}`;
  const posts =
    (bears = kind, source = correction.id): Step =>
    (tx) =>
      post(
        tx,
        debit,
        bears === "shop_bears" ? { kind: "taken_back_borne_by_shop", kept } : { kind: "taken_back_lost" },
        { id: source, happenedAt: now.epochMicroseconds },
        now,
      );
  const says =
    (over: Row = {}): Step =>
    (tx) =>
      tx`UPDATE app.support_case SET ${tx({
        ...(left > 0
          ? { decision }
          : {
              ...{ state: "resolved", outcome: "closed", decision, resolution_message: TOLD, resolved_at: at },
              ...{ resolution_reason: correction.reference, resolved_by: approver },
            }),
        ...{ updated_at: at, ...over },
      })}, version = version + 1 WHERE id = ${caseId}`;
  const tells =
    (over: Row = {}): Step =>
    (tx) =>
      tx`UPDATE app.branch_case SET ${tx({
        ...{ state: "resolved", outcome: decision, decided_at: at, updated_at: at },
        ...{ not_paid_xof: loses === 0 ? null : loses, ...over },
      })}, version = version + 1 WHERE case_id = ${caseId}`;
  const debt = id("sdt");
  const charges =
    (over: Row = {}): Step =>
    async (tx) => {
      const partner = { provider: "simulated", environment: "simulation", simulated: true };
      await tx`INSERT INTO app.shop_debt ${tx({
        ...{ id: debt, reference: reference(), ...partner, debit_id: debit, owed_xof: owes, currency: "XOF" },
        ...{ decided_case_id: caseId, owed_since: at, ...over },
      })}`;
      const [payment] = await tx<[{ id: string }]>`SELECT id FROM app.payment WHERE debit_id = ${debit}`;
      await tx`INSERT INTO app.support_case ${tx({
        ...{ id: id("cas"), reference: reference(), kind: "money_recovery", opened_by: "studio", debt_id: debt },
        ...{ payment_id: payment.id, state: "open", version: 1, opened_at: at, updated_at: at },
      })}`;
    };
  return { correction, at, proposes, approves, posts, says, tells, charges, debt };
}

/** A sale of 15 000 taken back, and its case: what the shop can bear of it is its final price. */
async function openCase(world: PaymentWorld, sale?: Awaited<ReturnType<typeof saleAt>>) {
  const its = sale ?? (await saleAt(world));
  await takenBack(world, its.payment);
  const caseId = await recoveryOf(world, its.author, its.payment.id);
  return { ...its, caseId, debit: its.payment.debit ?? "" };
}

describe("one proposed on a case (FQ127; T43)", () => {
  it(
    "is about that case alone, says its shop's words, and waits alone",
    trial(async (world) => {
      const its = await openCase(world);
      const { proposes, correction } = settling(world, its);
      expect(await atCommit(proposes())).toBe("none");
      // A report of its buyer's about the same payment is a case of another kind.
      const beside = (await report(world, its.buyer, its.payment.id, "other"))["id"];
      for (const [what, over, refusal] of [
        ["about nothing", { case_id: null }, REFUSED],
        ["about another kind of case", { case_id: beside }, REFUSED],
        ["of a difference's kind", { kind: "keep_ours" }, CHECK],
        ["of what Mon Bro puts in itself", { kind: "own_money" }, CHECK],
        ["with no word for its shop", { shop_message: null }, CHECK],
        ["with a blank one", { shop_message: " " }, CHECK],
        ["with one too long", { shop_message: "é".repeat(1_001) }, CHECK],
        ["approved from the start", { state: "approved" }, REFUSED],
      ] as const)
        expect(await atCommit(proposes(over)), what).toBe(refusal);
      const second = settling(world, its, { kind: "loss" });
      expect(await atCommit(proposes(), second.proposes())).toBe(UNIQUE);
      const rewords: Step = (tx) => tx`
        UPDATE app.correction SET shop_message = 'Autre chose.', state = 'refused', version = 2,
               decided_by = ${its.approver}, decided_at = proposed_at, decision_note = 'Vu.' WHERE id = ${correction.id}`;
      expect(await atCommit(proposes(), rewords)).toBe(REFUSED);
    }),
  );
  it(
    "ends with its case, once the sale's own money bore it all",
    trial(async (world) => {
      const sale = await saleAt(world);
      const { caseId: dispute } = await answeredCase(world, { ...sale, admin: sale.approver });
      const its = await openCase(world, sale);
      const { proposes, at } = settling(world, its);
      const ends: Step = (tx) => tx`
        UPDATE app.support_case SET state = 'resolved', resolved_at = ${at}, updated_at = ${at}, version = version + 1
        WHERE id = ${its.caseId}`;
      const closes: Step = (tx) => tx`
        UPDATE app.branch_case SET state = 'resolved', outcome = 'closed', decided_at = ${at}, updated_at = ${at},
               version = version + 1 WHERE case_id = ${its.caseId}`;
      // Not before.
      expect(await atCommit(ends, closes)).toBe(REFUSED);
      await givenBack(world, { admin: its.approver, caseId: dispute });
      expect(await atCommit(ends, closes)).toBe("none");
      expect(await atCommit(proposes(), ends, closes)).toBe(REFUSED);
      expect(await atCommit(ends, closes, proposes())).toBe(REFUSED);
      await world.work();
    }),
  );
});

describe("one approved (T38, T40, T43)", () => {
  it(
    "posted what it says, and its case and its shop's side say so with it, or nothing of it stays",
    trial(async (world) => {
      const its = await openCase(world);
      const { proposes, approves, posts, says, tells } = settling(world, its);
      const whole = [proposes(), approves(), posts(), says(), tells()];
      expect(await atCommit(...whole)).toBe("none");
      const without = (gone: number) => whole.filter((_, at) => at !== gone);
      const instead = (at: number, step: Step) => whole.map((each, where) => (where === at ? step : each));
      const later = new Date(Number(world.now().epochMicroseconds / 1000n) + 60_000).toISOString();
      for (const [what, steps, refusal] of [
        ["not approved", without(1), REFUSED],
        ["without its entry", without(2), REFUSED],
        ["without its case's word", without(3), REFUSED],
        ["without its shop's", without(4), REFUSED],
        ["by its own author", instead(1, approves({ decided_by: its.author })), CHECK],
        ["posting a loss instead", instead(2, posts("loss")), REFUSED],
        ["posted for another's", instead(2, posts("shop_bears", id("cor"))), REFUSED],
        ["its case ended by another", instead(3, says({ resolved_by: its.author })), REFUSED],
        ["at another time", instead(3, says({ resolved_at: later, updated_at: later })), REFUSED],
        ["in other words", instead(3, says({ resolution_message: "Autre chose." })), REFUSED],
        ["for another reason", instead(3, says({ resolution_reason: "Autre" })), REFUSED],
        ["its case saying that nobody bears it", instead(3, says({ decision: "loss_not_to_shop" })), REFUSED],
        ["its case saying a dispute's end", instead(3, says({ decision: "given_back" })), REFUSED],
        ["its case without an outcome", instead(3, says({ outcome: null })), CHECK],
        ["its shop told another end", instead(4, tells({ outcome: "loss_not_to_shop", not_paid_xof: null })), REFUSED],
        ["told a dispute's", instead(4, tells({ outcome: "given_back" })), CHECK],
        ["told another sum", instead(4, tells({ not_paid_xof: 14_000 })), REFUSED],
        ["told none", instead(4, tells({ not_paid_xof: null })), REFUSED],
      ] as const)
        expect(await atCommit(...steps), what).toBe(refusal);
      // A loss tells the shop no sum of its own.
      const lost = settling(world, its, { kind: "loss", loses: 0 });
      const all = [lost.proposes(), lost.approves(), lost.posts(), lost.says()];
      expect(await atCommit(...all, lost.tells())).toBe("none");
      expect(await atCommit(...all, lost.tells({ not_paid_xof: 15_000 }))).toBe(CHECK);
    }),
  );
  it(
    "leaves the case open for what its shop couldn't bear: a loss alone then says the rest, once",
    trial(async (world) => {
      const its = await openCase(world, await saleAt(world, 10_000));
      const part = settling(world, its, { left: 5_000 });
      const first = [part.proposes(), part.approves(), part.posts(), part.says(), part.tells()];
      expect(await atCommit(...first)).toBe("none");
      const whole = settling(world, its, {});
      expect(await atCommit(whole.proposes(), whole.approves(), whole.posts(), whole.says(), whole.tells())).toBe(
        REFUSED,
      );
      const rest = settling(world, its, { kind: "loss", amount: 5_000, loses: 0 });
      const ends = (over: Row = {}) => rest.says({ decision: "loss_to_shop", ...over });
      const then = [...first, rest.proposes(), rest.approves(), rest.posts()];
      expect(await atCommit(...then, ends())).toBe("none");
      expect(await atCommit(...then, ends({ decision: "loss_not_to_shop" }))).toBe(REFUSED);
      expect(await atCommit(...then)).toBe(REFUSED);
      const again = settling(world, its, { amount: 5_000 });
      expect(await atCommit(...first, again.proposes(), again.approves())).toBe(UNIQUE);
    }),
  );
  it(
    "charges a shop it had been paid as much as it says, with a case that follows it (FQ128)",
    trial(async (world) => {
      const its = await paidOut(world);
      const author = await someone(world, "finance");
      await takenBack(world, its.payment);
      const caseId = await recoveryOf(world, author, its.payment.id);
      const of = { caseId, debit: its.payment.debit ?? "", author, approver: its.admin };
      const { proposes, approves, posts, says, tells, charges } = settling(world, of, {
        ...{ loses: 0, owes: 15_000, kept: 15_000 },
      });
      const settled = [proposes(), approves(), posts(), says(), tells()];
      expect(await atCommit(...settled, charges())).toBe("none");
      expect(await atCommit(...settled)).toBe(REFUSED);
      expect(await atCommit(...settled, charges({ owed_xof: 14_000 }))).toBe(REFUSED);
      expect(await atCommit(...settled, charges(), charges({ id: id("sdt") }))).not.toBe("none");
      // A loss charges nobody.
      const lost = settling(world, of, { kind: "loss", loses: 0, owes: 15_000 });
      const loses = [lost.proposes(), lost.approves(), lost.posts(), lost.says(), lost.tells()];
      expect(await atCommit(...loses)).toBe("none");
      expect(await atCommit(...loses, lost.charges())).toBe(REFUSED);
    }),
  );
  it(
    "is all that says who bears it: neither an entry, a case, nor a step says so without it",
    trial(async (world) => {
      const its = await openCase(world);
      const { posts, says, tells, proposes, at } = settling(world, its);
      for (const kind of ["shop_bears", "loss"] as const) expect(await atCommit(posts(kind)), kind).toBe(REFUSED);
      expect(await atCommit(proposes(), posts())).toBe(REFUSED);
      expect(await atCommit(says(), tells())).toBe(REFUSED);
      const step = (text: string | null, operator: string | null): Step => {
        const position = sql`(SELECT count(*) + 1 FROM app.support_case_event WHERE case_id = ${its.caseId})`;
        return (tx) => tx`
          INSERT INTO app.support_case_event (case_id, position, kind, at, text, photos, operator_id)
          VALUES (${its.caseId}, ${position}, 'resolved', ${at}, ${text}, 0, ${operator})`;
      };
      expect(await atCommit(step(null, null))).toBe("none");
      expect(await atCommit(step(TOLD, its.approver))).toBe(REFUSED);
    }),
  );
});
