// A buyer's payment from its start to its end, for the payments' tests (docs/plans/stage-4-payments.md section 6): the
// API's route, the worker's jobs and the simulated partner, over one database and one clock that a test moves.
import { createHmac, randomBytes } from "node:crypto";
import { buildApp } from "@monbro/api";
import {
  askPartner,
  endOrder,
  fakeClock,
  fakeEmbedding,
  fakeLanguage,
  fakeSpeech,
  fakeStorage,
  handOver,
  lockOrder,
  openOrder,
  PartnerUnreachable,
  payoutKeys,
  post,
  recordingSms,
  recovered,
  setFinalPrice,
  SIGNATURE_HEADER,
  simulatedAdapter,
  simulatedPartner,
  simulatedPlays,
  startPayment,
  testAuth,
  workOnce,
  type EndedBecause,
  type AccountAnswer,
  type AccountQuestion,
  type Heard,
  type Movement,
  type OrderTerms,
  type PartnerAdapter,
  type PayoutInstruction,
  type Statement,
} from "@monbro/api/testing";
import type { Sql, TransactionSql } from "postgres";
import { expect } from "vitest";
import { buyerOf } from "./asks.ts";
import { holds, OPENED, terms, wrongInTheBooks } from "./orders.ts";
import { randomId } from "../random.ts";

export const SECOND = 1_000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** What a test hears of the partner: `messages` are the ones it sends, `answers` those to our questions. */
export interface Hears {
  readonly messages: boolean;
  readonly answers: boolean;
}

/** A payment as a test reads it: where it stands, and what its money is. */
export interface Seen {
  readonly id: string;
  readonly reference: string;
  readonly state: string;
  readonly trouble: string | null;
  readonly repeats: string | null;
  readonly debit: string | null;
  readonly taken: number | null;
  readonly theirs: string | null;
  readonly said: string | null;
  readonly pays: boolean;
  /** Whether its record is to be asked about something heard since its last answer. */
  readonly asks: boolean;
}

/** A refund as a test reads it. */
export interface SeenRefund {
  readonly id: string;
  readonly reference: string;
  readonly amount: number;
  readonly reason: string;
  readonly state: string;
  readonly trouble: string | null;
  /** Whether its instruction leaves next. */
  readonly sends: boolean;
  readonly replaces: string | null;
  readonly theirs: string | null;
  readonly said: string | null;
  readonly asks: boolean;
  readonly version: number;
}

export async function paymentWorld(sql: Sql, hears: Hears = { messages: true, answers: true }) {
  // What it does is committed, as it is on `dev`, so the checks at each commit run. What earlier worlds left isn't its own.
  await sql`DELETE FROM app.job`;
  await sql`UPDATE app.simulated_message SET delivered_at = next_at WHERE delivered_at IS NULL`;
  const before = await sql<{ id: string }[]>`
    SELECT id FROM app.payment UNION ALL SELECT provider_reference FROM app.debit
    UNION ALL SELECT provider_reference FROM app.simulated_movement UNION ALL SELECT id FROM app.payout`;
  const earlier = before.map(({ id }) => id);
  const clock = fakeClock(OPENED);
  const signingKey = randomBytes(32);
  const theirs = simulatedPartner({ sql, clock, signingKey });
  const simulated = simulatedAdapter(theirs, signingKey);
  const told = `SIM-PAY-${randomBytes(6).toString("hex").toUpperCase()}`;
  const asked: string[] = [];
  /** The same about refunds. */
  const askedBack: string[] = [];
  /** And about payouts. */
  const askedOut: string[] = [];
  /** Each payout it was told to make, whole. */
  const sentOut: PayoutInstruction[] = [];
  const script: {
    /** What it says of a payment, or does while it's asked. */
    answer: Heard | Error | (() => Promise<Heard>) | null;
    /** What it says of a refund: the same of each, or by its reference. */
    refund: Heard | Error | ((reference: string) => Heard) | null;
    /** What it says of a payout, later when it's a promise; or what comes of what it would say. */
    payout: Heard | Promise<Heard> | Error | ((its: () => Promise<Heard>) => Promise<Heard>) | null;
    /** What it says of an account, or does while it's asked. */
    account: ((question: AccountQuestion) => Promise<AccountAnswer>) | null;
    /** What it makes of a day's statement, from the one its books give. */
    statement: ((its: Statement | null, day: string) => Statement | null | Promise<Statement | null>) | null;
  } = { answer: null, refund: null, payout: null, account: null, statement: null };
  /** What it was asked about the shops' accounts. */
  const askedAccounts: AccountQuestion[] = [];
  /** The days whose statement it was asked for. */
  const askedDays: string[] = [];
  const partner: PartnerAdapter = {
    ...simulated,
    async startCollection(instruction) {
      asked.push(`start ${instruction.reference}`);
      return simulated.startCollection(instruction);
    },
    async lookupCollection(reference) {
      asked.push(`lookup ${reference}`);
      if (script.answer instanceof Error) throw script.answer;
      if (typeof script.answer === "function") return script.answer();
      if (script.answer !== null) return script.answer;
      if (!hears.answers) throw new PartnerUnreachable("a question of a test that hears no answer");
      return simulated.lookupCollection(reference);
    },
    async requestRefund(instruction) {
      askedBack.push(`send ${instruction.reference}`);
      if (script.refund instanceof Error) throw script.refund;
      if (typeof script.refund === "function") return script.refund(instruction.reference);
      if (script.refund !== null) return script.refund;
      // A debit that only a test spoke of: turned down, as a partner would one it doesn't hold.
      const [known] = await sql`
        SELECT 1 FROM app.simulated_movement WHERE provider_reference = ${instruction.collection}`;
      if (known === undefined) return { movements: [], declined: "NOT_ACCEPTED", raw: "a test's answer" };
      return simulated.requestRefund(instruction);
    },
    async lookupRefund(reference) {
      askedBack.push(`lookup ${reference}`);
      if (script.refund instanceof Error) throw script.refund;
      if (typeof script.refund === "function") return script.refund(reference);
      if (script.refund !== null) return script.refund;
      if (!hears.answers) throw new PartnerUnreachable("a question of a test that hears no answer");
      return simulated.lookupRefund(reference);
    },
    async submitPayout(instruction) {
      askedOut.push(`send ${instruction.reference}`);
      sentOut.push(instruction);
      if (script.payout instanceof Error) throw script.payout;
      if (typeof script.payout === "function") return script.payout(() => simulated.submitPayout(instruction));
      if (script.payout !== null) return script.payout;
      return simulated.submitPayout(instruction);
    },
    async lookupPayout(reference) {
      askedOut.push(`lookup ${reference}`);
      if (script.payout instanceof Error) throw script.payout;
      if (typeof script.payout === "function") return script.payout(() => simulated.lookupPayout(reference));
      if (script.payout !== null) return script.payout;
      if (!hears.answers) throw new PartnerUnreachable("a question of a test that hears no answer");
      return simulated.lookupPayout(reference);
    },
    async checkAccount(question) {
      askedAccounts.push(question);
      return script.account === null ? simulated.checkAccount(question) : script.account(question);
    },
    async statement(day) {
      askedDays.push(day);
      const its = await simulated.statement(day);
      return script.statement === null ? its : script.statement(its, day);
    },
  };
  const logs: string[] = [];
  const log = { write: (line: string) => void logs.push(line) };
  const auth = testAuth();
  const sms = recordingSms(auth);
  const storage = fakeStorage();
  const embedding = fakeEmbedding();
  const app = buildApp(
    {
      sql,
      clock,
      auth,
      sms,
      environment: "dev",
      storage,
      language: fakeLanguage(),
      embedding,
      speech: fakeSpeech(),
      partner,
    },
    { logStream: log },
  );
  const now = () => clock.peek();
  const post = async (body: string, headers: Record<string, string>, provider = "simulated") =>
    (await app.inject({ method: "POST", url: `/v1/provider-events/${provider}`, headers, payload: body })).statusCode;
  const sign = (body: string, key = signingKey, at = now().epochMicroseconds) => {
    const seconds = String(at / 1_000_000n);
    return `t=${seconds},v1=${createHmac("sha256", key).update(`${seconds}.${body}`).digest("hex")}`;
  };

  const world = {
    sql,
    earlier,
    clock,
    auth,
    partner,
    /** The simulated partner's own side: what it holds, and the messages it sends. */
    theirs,
    signingKey,
    storage,
    app,
    logs,
    asked,
    askedBack,
    askedOut,
    sentOut,
    askedAccounts,
    askedDays,
    script,
    /** The codes sent, instead of a message to a phone. */
    sms,
    post,
    sign,
    plays: simulatedPlays({ sql, clock }),
    now,
    /** The worker, until nothing is due, with the partner it knows. */
    async work(knows: { readonly partner?: PartnerAdapter } = { partner }) {
      for (let jobs = 0; jobs < 50; jobs += 1) {
        const rest =
          (await workOnce(
            { sql, clock, storage, embedding, payoutKeys: payoutKeys(auth.pickupKey), ...knows },
            { log },
          )) === "idle";
        // A job that fails is tried again later, and only its log line says so: here it's a bug.
        const failed = logs.find((line) => line.includes('"failure"'));
        if (failed !== undefined) throw new Error(failed);
        if (rest) return;
      }
      throw new Error("the worker never came to rest");
    },
    /** Lets time go by: each message and each job at its moment, in order. */
    async pass(ms: number) {
      const until = now().epochMicroseconds + BigInt(ms) * 1000n;
      for (let steps = 0; steps < 2_000; steps += 1) {
        const [next] = await sql<{ at: string | null }[]>`
          SELECT (extract(epoch FROM min(at)) * 1000000)::int8::text AS at FROM (
            SELECT run_at AS at FROM app.job WHERE state = 'queued'
            UNION ALL SELECT next_at FROM app.simulated_message WHERE delivered_at IS NULL AND ${hears.messages}
          ) due`;
        const at = next?.at == null ? null : BigInt(next.at);
        const here = now().epochMicroseconds;
        const stop = at === null || at > until ? until : at;
        // The clock is set to the millisecond: one more, so what's due at that moment is.
        if (stop > here) clock.advance(Number((stop - here + 999n) / 1000n));
        if (hears.messages)
          await theirs.sendDue(async ({ headers, body }) => {
            const sent = Buffer.from(body).toString("utf8");
            return (await post(sent, headers as Record<string, string>)) === 204;
          }, 100);
        await world.work();
        if (at === null || at > until) return;
      }
      throw new Error("time never came to its end");
    },
    /** An order of the spec's fan, open; its id. */
    order: (over: Partial<OrderTerms> = {}) =>
      sql.begin(async (tx) => openOrder(tx, await terms(tx, over), now())) as Promise<string>,
    /** « Payer »: what came of it, and the payment's id when there's one. */
    start: (orderId: string) =>
      sql.begin(async (tx) => {
        const started = await startPayment(tx, await lockOrder(tx, orderId), partner, now());
        return { outcome: started.outcome, id: "paymentId" in started ? started.paymentId : "" };
      }),
    /** « Vérifier le statut ». */
    check: (paymentId: string) => askPartner({ sql, clock }, partner, paymentId, "buyer"),
    async payments(orderId: string | null): Promise<Seen[]> {
      return [
        ...(await sql<Seen[]>`
          SELECT p.id, p.reference, p.state, p.trouble, p.repeats, p.debit_id AS debit, d.taken_xof::int AS taken,
                 p.provider_reference AS theirs, p.partner_status AS said, o.paid_by IS NOT DISTINCT FROM p.debit_id AND p.debit_id IS NOT NULL AS pays,
                 p.ask_since IS NOT NULL AS asks
          FROM app.payment p LEFT JOIN app.debit d ON d.id = p.debit_id LEFT JOIN app.paid_order o ON o.id = p.order_id
          WHERE p.order_id IS NOT DISTINCT FROM ${orderId} AND p.id <> ALL (${earlier}) ORDER BY p.started_at, p.repeats IS NOT NULL, p.id`),
      ];
    },
    async payment(orderId: string): Promise<Seen> {
      const [first, ...others] = await world.payments(orderId);
      if (first === undefined || others.length > 0) throw new Error(`${String(others.length + 1)} payments`);
      return first;
    },
    /** The steps of its history, with what the partner said in each. */
    async steps(paymentId: string): Promise<string[]> {
      const rows = await sql<{ step: string }[]>`
        SELECT concat_ws(' ', kind, said) AS step FROM app.payment_event WHERE payment_id = ${paymentId} ORDER BY seq`;
      return rows.map(({ step }) => step);
    },
    /** What a payment's debit is, account by account. */
    async money(payment: Seen) {
      const { debit } = payment;
      return debit === null ? {} : sql.begin((tx) => holds(tx, debit));
    },
    /** The refunds of a debit, in the order they were made. */
    async refunds(debit: string): Promise<SeenRefund[]> {
      return [
        ...(await sql<SeenRefund[]>`
          SELECT id, reference, amount_xof::int AS amount, reason, state, trouble, to_send AS sends, replaces,
                 provider_reference AS theirs, partner_status AS said, ask_since IS NOT NULL AS asks, version
          FROM app.refund WHERE debit_id = ${debit}
          ORDER BY (SELECT min(seq) FROM app.refund_event WHERE refund_id = id)`),
      ];
    },
    /** Lets only a test say what becomes of a refund: until `script.refund` says more, each call about one meets silence. */
    holdRefunds(): void {
      script.refund = new PartnerUnreachable("a test that says nothing of its refunds yet");
    },
    /** The movement the partner holds for a refund, done now, but for what a test changes. */
    refundMovement(
      refund: Pick<SeenRefund, "reference" | "amount">,
      merchant: string,
      over: Partial<Movement> = {},
    ): Movement {
      return {
        ...world.movement(refund, merchant),
        kind: "refund",
        providerReference: `SIM-REF-${refund.reference}`,
        amount: refund.amount,
        ...over,
      };
    },
    /** The steps of a refund's history, with what the partner said in each. */
    async refundSteps(refundId: string): Promise<string[]> {
      const rows = await sql<{ step: string }[]>`
        SELECT concat_ws(' ', kind, said) AS step FROM app.refund_event WHERE refund_id = ${refundId} ORDER BY seq`;
      return rows.map(({ step }) => step);
    },
    /** The movement the partner holds for a payment, done now, but for what a test changes. */
    movement(payment: Pick<Seen, "reference">, merchant: string, over: Partial<Movement> = {}): Movement {
      return {
        kind: "collection",
        providerReference: told,
        reference: payment.reference,
        status: "confirmed",
        code: "DONE",
        amount: 15_000,
        currency: "XOF",
        merchant,
        network: "Réseau A",
        effectiveAt: now().epochMicroseconds,
        reversedAt: null,
        ...over,
      };
    },
    /** A message of the partner's about `movement`, taken by our route, and applied. */
    tell: (movement: Movement, id?: string) => world.send(transactionOf(movement), id),
    /** A message that only says that something changed of one of our payments, a refund or a payout. */
    hint: ({ reference }: Pick<Seen, "reference">, kind: "collection" | "refund" | "payout" = "collection") =>
      world.send({ kind, client_reference: reference }),
    /** A signed message about `transaction`, whatever it holds, taken by our route; its id. */
    async send(transaction: Readonly<Record<string, unknown>>, id = `evt-${randomBytes(6).toString("hex")}`) {
      const body = JSON.stringify({ simulation: true, id, transaction });
      const status = await post(body, { "content-type": "application/json", [SIGNATURE_HEADER]: sign(body) });
      if (status !== 204) throw new Error(`the route answered ${String(status)}`);
      return id;
    },
    /** What came of messages, by their ids. */
    async outcomes(ids: readonly string[]): Promise<(string | null)[]> {
      const rows = await sql<{ outcome: string | null }[]>`
        SELECT outcome FROM app.partner_message WHERE event_id = ANY (${[...ids]}) ORDER BY id`;
      return rows.map(({ outcome }) => outcome);
    },
    /** What its record answers from now on; null for the simulated partner's own books. */
    record(...movements: Movement[]): void {
      script.answer = { movements, declined: null, raw: "a test's answer" };
    },
    /** The same of its refunds, whichever is asked about. */
    recordRefund(...movements: Movement[]): void {
      script.refund = { movements, declined: null, raw: "a test's answer" };
    },
    /** What its record then says of each refund: its own movements. */
    recordRefunds(...movements: Movement[]): void {
      script.refund = (asked) => ({
        ...{
          movements: movements.filter(({ reference }) => reference === asked),
          declined: null,
          raw: "a test's answer",
        },
      });
    },
    async merchantOf(orderId: string): Promise<string> {
      const [row] = await sql<[{ merchant_id: string }]>`
        SELECT b.merchant_id FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${orderId}`;
      return row.merchant_id;
    },
  };
  return world;
}
export type PaymentWorld = Awaited<ReturnType<typeof paymentWorld>>;

/** A movement in the simulated partner's words. */
function transactionOf(movement: Movement): Record<string, unknown> {
  const text = (at: bigint | null) => (at === null ? null : new Date(Number(at / 1000n)).toISOString());
  const codes = {
    pending: "IN_PROGRESS",
    confirmed: "DONE",
    failed: "REFUSED",
    reversed: "TAKEN_BACK",
    unknown: "X-1",
  };
  return {
    kind: movement.kind,
    transaction: movement.providerReference,
    client_reference: movement.reference,
    code: codes[movement.status],
    amount: movement.amount,
    currency: movement.currency,
    merchant: movement.merchant,
    network: movement.network,
    effective_at: text(movement.effectiveAt),
    taken_back_at: text(movement.reversedAt),
  };
}

/**
 * A test that runs `body` in a world of its own, then reads the books: ours add up, each debit has its payment, and
 * something will ask about each payment that waits. Then, unless a test speaks for the partner (`told` false), what the
 * simulated partner holds is what our journal says it holds.
 */
export const trialOn =
  (sql: Sql) =>
  (body: (world: PaymentWorld) => Promise<void>, hears?: Hears, told = true) =>
  async () => {
    const world = await paymentWorld(sql, hears);
    await body(world);
    expect(await wrongInTheBooks(sql)).toEqual([]);
    expect(await wrongPayments(world)).toEqual([]);
    if (told) expect(await wrongWithThePartner(world)).toEqual([]);
  };

/** Until `count` connections wait for a lock. */
async function untilWaiting(sql: Sql, count: number) {
  for (let look = 0; look < 250; look += 1) {
    const [row] = await sql<[{ n: number }]>`
      SELECT count(*)::int AS n FROM pg_catalog.pg_stat_activity
      WHERE datname = pg_catalog.current_database() AND wait_event_type = 'Lock'`;
    if (row.n >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`${String(count)} never waited`);
}
/**
 * Starts each of `acts` while the order, or what `held` locks, is another's, once the one before it waits for it, then
 * lets go: they wait at once, and go in turn. `meanwhile` runs while they all wait.
 */
export async function inTurn(
  { sql }: Pick<PaymentWorld, "sql">,
  held: string | ((tx: TransactionSql) => Promise<unknown>),
  acts: readonly (() => Promise<unknown>)[],
  meanwhile: () => void | Promise<void> = () => undefined,
): Promise<void> {
  const all: Promise<unknown>[] = [];
  await sql.begin(async (tx) => {
    await (typeof held === "string" ? lockOrder(tx, held) : held(tx));
    for (const act of acts) {
      all.push(act());
      await untilWaiting(sql, all.length);
    }
    await meanwhile();
  });
  await Promise.all(all);
}

/**
 * What the partner took back of a debit is borne by nobody, as `api/st4-reconciliation` will write it: the job that ends
 * its case is due, and not run yet.
 */
export const lost = ({ sql, now }: PaymentWorld, debit: string | null) =>
  sql.begin(async (tx) => {
    const at = now();
    if (debit === null) throw new Error("no debit to settle");
    await post(tx, debit, { kind: "taken_back_lost" }, { id: randomId("los"), happenedAt: at.epochMicroseconds }, at);
    const [its] = await tx<[{ id: string }]>`SELECT id FROM app.payment WHERE debit_id = ${debit}`;
    await recovered(tx, its.id, at);
  });

/** An order whose payment the partner was asked for, and of which it says only what a test tells. */
export async function asked(world: PaymentWorld, over: Partial<OrderTerms> = {}) {
  const order = await world.order(over);
  await world.start(order);
  await world.plays.play("collection", (await world.payment(order)).reference, "never_received");
  world.script.answer = new PartnerUnreachable("a test that says nothing yet");
  await world.pass(0);
  const payment = await world.payment(order);
  const merchant = await world.merchantOf(order);
  return { order, payment, say: (over: Partial<Movement> = {}) => world.movement(payment, merchant, over) };
}

/** What happens to an order: its price, its end, its handover. */
export const acts = (world: PaymentWorld, orderId: string) => ({
  price: (xof: number) =>
    world.sql.begin(async (tx) => setFinalPrice(tx, await lockOrder(tx, orderId), xof, world.now())),
  end: (because: EndedBecause) =>
    world.sql.begin(async (tx) => endOrder(tx, await lockOrder(tx, orderId), because, world.now())),
  handOver: () => world.sql.begin(async (tx) => handOver(tx, await lockOrder(tx, orderId), world.now())),
});
/** An order paid, a minute after it was started, with its buyer. */
export async function paid(world: PaymentWorld, over: Partial<OrderTerms> = {}) {
  const order = await world.order(over);
  await world.start(order);
  await world.pass(MINUTE);
  const payment = await world.payment(order);
  expect(payment).toMatchObject({ state: "confirmed", pays: true });
  return { order, payment, buyer: await buyerOf(world, order), ...acts(world, order) };
}

/** What's wrong between payments, debits and what the simulated partner holds: nothing, once we heard all it did. */
async function wrongWithThePartner({ sql, now, earlier }: PaymentWorld): Promise<string[]> {
  const at = now().epochMicroseconds;
  const rows = await sql<{ wrong: string }[]>`
    WITH done AS (
      SELECT * FROM app.simulated_movement
      WHERE settles_as = 'confirmed' AND NOT code_unmapped AND settles_at <= to_timestamp(${String(at)}::numeric / 1000000)
    ), theirs AS (
      SELECT c.provider_reference,
             CASE WHEN c.taken_back_at IS NULL THEN coalesce((
               -- A statement with another sum was its first word: the books have what it said, and someone is to look, for
               -- its record says otherwise, or gave back what it said.
               SELECT d.taken_xof FROM app.debit d JOIN app.simulated_misstatement x USING (provider_reference)
               JOIN app.payment p ON p.debit_id = d.id
               WHERE d.provider_reference = c.provider_reference AND x.line = c.kind AND x.amount_xof = d.taken_xof
                 AND (p.trouble = 'answers_disagree' OR EXISTS (
                        SELECT 1 FROM app.difference f
                        WHERE f.payment_id = p.id AND f.movement = 'payment' AND f.provider_reference = c.provider_reference
                          AND (f.settled_at IS NULL OR f.settled_by IN ('correction', 'given_back'))))
             ), c.amount_xof) ELSE 0 END
               - coalesce((SELECT sum(r.amount_xof) FROM done r WHERE r.kind = 'refund' AND r.collection = c.provider_reference), 0)
               - coalesce((SELECT sum(l.amount_xof) FROM done v JOIN app.payout p ON p.reference = v.reference
                           JOIN app.payout_line l ON l.payout_id = p.id JOIN app.paid_order o ON o.id = l.order_id
                           JOIN app.debit d ON d.id = o.paid_by
                           WHERE v.kind = 'payout' AND d.provider_reference = c.provider_reference), 0)
               + coalesce((SELECT sum(b.amount_xof) FROM done b JOIN app.shop_debt s ON s.reference = b.reference
                           JOIN app.debit d ON d.id = s.debit_id
                           WHERE b.kind = 'repayment' AND d.provider_reference = c.provider_reference), 0) AS amount_xof
      FROM done c WHERE c.kind = 'collection'
    ), ours AS (
      SELECT d.provider_reference, d.id,
             sum(CASE l.side WHEN 'debit' THEN l.amount_xof ELSE -l.amount_xof END)
               -- What two people said was lost left by a line a test added to a statement: these books don't have it, and
               -- ours lost exactly what they said.
               + coalesce((SELECT sum(c.amount_xof) FROM app.correction c JOIN app.difference f ON f.id = c.difference_id
                           JOIN app.payment p ON p.id = f.payment_id
                           WHERE p.debit_id = d.id AND f.movement = 'refund' AND c.kind = 'loss' AND c.state = 'approved'), 0)
               AS amount_xof
      FROM app.debit d JOIN app.journal_entry j ON j.debit_id = d.id
      JOIN app.journal_line l ON l.entry_id = j.id AND l.account = 'partner_clearing' GROUP BY d.id
    )
    SELECT coalesce(o.id, t.provider_reference) || ': the partner and the journal disagree' AS wrong
    FROM theirs t FULL JOIN ours o USING (provider_reference)
    WHERE provider_reference <> ALL (${earlier}) AND o.amount_xof IS DISTINCT FROM t.amount_xof
    UNION ALL
    SELECT v.provider_reference || ': the partner paid a shop, and no payout says so' FROM done v
    LEFT JOIN app.payout p ON p.reference = v.reference AND p.state = 'confirmed' AND p.amount_xof = v.amount_xof
                              AND p.provider_reference = v.provider_reference AND p.merchant_id = v.merchant
    WHERE v.kind = 'payout' AND p.id IS NULL AND v.provider_reference <> ALL (${earlier})`;
  return rows.map(({ wrong }) => wrong);
}

/** What's wrong among the payments, the refunds and the payouts themselves, whatever was heard. */
async function wrongPayments({ sql, earlier }: PaymentWorld): Promise<string[]> {
  const rows = await sql<{ wrong: string }[]>`
    SELECT d.id || ': a debit without its payment' AS wrong FROM app.debit d
    WHERE d.provider_reference <> ALL (${earlier}) AND NOT EXISTS (SELECT 1 FROM app.payment p WHERE p.debit_id = d.id)
    UNION ALL
    SELECT p.id || ': more than one confirmation' FROM app.payment p
    WHERE (SELECT count(*) FROM app.payment_event e WHERE e.payment_id = p.id AND e.kind = 'confirmed') > 1
    UNION ALL
    SELECT p.id || ': it waits, and nothing will ask' FROM app.payment p
    WHERE (p.state = 'pending' OR p.ask_since IS NOT NULL
           OR (p.state = 'to_verify' AND (p.debit_id IS NULL OR p.trouble = 'answers_disagree')))
      AND p.id <> ALL (${earlier})
      AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.subject_id = coalesce(p.repeats, p.id) AND j.state IN ('queued', 'running'))
    UNION ALL
    SELECT r.id || ': a refund waits, and nothing will ask' FROM app.refund r JOIN app.debit d ON d.id = r.debit_id
    WHERE (r.state IN ('due', 'submitted') OR r.trouble = 'unknown_status' OR r.ask_since IS NOT NULL)
      AND d.provider_reference <> ALL (${earlier})
      AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.subject_id = r.id AND j.state IN ('queued', 'running'))
      AND coalesce(app.debt_left(r.waits_for), 0) = 0
    UNION ALL
    -- A decision that waits for the partner's word on a payout (0069).
    SELECT w.case_id || ': a decision waits, and nothing will apply it' FROM app.waiting_decision w
    JOIN app.support_case c ON c.id = w.case_id JOIN app.payment p ON p.id = c.payment_id
    WHERE w.applied_at IS NULL AND p.id <> ALL (${earlier})
      AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.kind = 'case_decision.apply' AND j.subject_id = w.case_id
                                                AND j.state IN ('queued', 'running'))
    UNION ALL
    -- What a shop owes (0068): its case goes on until the money is back, then a job ends it. The partner may deny some of
    -- it after that.
    SELECT s.id || ': what a shop owes, and its case is ' || coalesce(c.state, 'missing')
    FROM app.shop_debt s LEFT JOIN app.support_case c ON c.debt_id = s.id JOIN app.debit d ON d.id = s.debit_id
    WHERE d.provider_reference <> ALL (${earlier})
      AND (c.id IS NULL OR CASE WHEN c.state = 'resolved' THEN s.returned_at IS NULL ELSE app.debt_left(s.id) = 0 END)
      AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.subject_id = c.id AND j.state = 'queued'
                      AND app.debt_left(s.id) = 0)
    UNION ALL
    SELECT p.id || ': a payout waits, and nothing will ask' FROM app.payout p
    WHERE (p.state = 'submitted' OR p.trouble = 'unknown_status' OR p.ask_since IS NOT NULL) AND p.id <> ALL (${earlier})
      AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.subject_id = p.id AND j.state IN ('queued', 'running'))
    UNION ALL
    -- Money taken back (0064): a case for each payment that paid its order and for whatever is left to bear, over once
    -- nothing is, unless a job is still to end it, which then closes; and no order of a payment taken back goes on before
    -- its handover.
    SELECT j.subject_id || ': the job that ends its case never closed' FROM app.job j
    WHERE j.kind = 'money_recovery.end' AND j.state NOT IN ('queued', 'done')
    UNION ALL
    SELECT p.id || ': ' || concat_ws(' ', 'taken back, with', p.left_xof, 'left and', coalesce(p.cases, 'no case')) FROM (
      SELECT p.id, o.paid_by = p.debit_id AS paid,
             coalesce((SELECT sum(app.journal_change(l.account, l.side, l.amount_xof))::int8
                       FROM app.journal_entry e JOIN app.journal_line l ON l.entry_id = e.id
                       WHERE e.debit_id = p.debit_id AND l.account = 'reversals_to_allocate'), 0) AS left_xof,
             (SELECT string_agg(CASE WHEN c.state = 'resolved' THEN 'over' ELSE 'goes on' END, ', ')
              FROM app.support_case c WHERE c.payment_id = p.id AND c.kind = 'money_recovery' AND c.debt_id IS NULL
                AND NOT EXISTS (SELECT 1 FROM app.job j WHERE j.subject_id = c.id AND j.state = 'queued')) AS cases,
             EXISTS (SELECT 1 FROM app.job j JOIN app.support_case c ON c.id = j.subject_id
                     WHERE c.payment_id = p.id AND j.state = 'queued') AS ending
      FROM app.payment p LEFT JOIN app.paid_order o ON o.id = p.order_id
      WHERE p.state = 'reversed' AND p.id <> ALL (${earlier})) p
    WHERE NOT p.ending AND p.cases IS DISTINCT FROM CASE WHEN p.left_xof > 0 THEN 'goes on' WHEN p.paid THEN 'over' END
      AND NOT (p.left_xof = 0 AND p.cases = 'over')
    UNION ALL
    SELECT p.id || ': taken back, and its order goes on' FROM app.payment p JOIN app.paid_order o ON o.paid_by = p.debit_id
    WHERE p.state = 'reversed' AND o.state IN ('open', 'successful') AND o.handed_over_at IS NULL
      AND p.id <> ALL (${earlier})`;
  return rows.map(({ wrong }) => wrong);
}
