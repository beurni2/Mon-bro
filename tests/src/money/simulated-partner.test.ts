// The simulated payment partner (ADR-009, ADR-076; T44; docs/plans/stage-4-partner.md;
// services/api/src/money/simulated-partner.ts): it passes every partner's suite, answers each way the
// plan names, never moves money twice or gives back more than it took, and can't be beside `prod`.
import { spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  fakeClock,
  OUTCOME_NAMES,
  PartnerReferenceReused,
  PartnerUnreachable,
  PartnerUnreadable,
  SIGNATURE_HEADER,
  SIGNATURE_LIFE_US,
  simulatedAdapter,
  simulatedPartner,
  simulatedPartnerPresent,
  simulatedPlays,
  type Delivery,
  type Heard,
  type InstructionKind,
  type Movement,
  type MovementStatus,
  type OutcomeName,
} from "@monbro/api/testing";
import postgres, { type Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminUrl,
  appSql,
  asPool,
  databaseUrl,
  rolledBack,
  ROOT,
  SIMULATED_PAGES_SQL,
  SIMULATED_PARTNER_SQL,
  sqlState,
} from "../database.ts";
import { newReference, partnerSuite } from "./partner-suite.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const SHOP = "SIM-BTQ-KORAA0001";
/** Our reference for its account, as it was checked. */
const ACCOUNT = "poa_korangapayouts00000001";
const OTHER = "SIM-BTQ-FASO00002";

beforeAll(() => newBooks(sql));
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

/** A partner of its own at `start`, in the same books as the others unless `pool` holds its own. */
function world(start: string, pool: Sql = sql) {
  const clock = fakeClock(start);
  const signingKey = randomBytes(32);
  const deps = { sql: pool, clock, signingKey };
  const partner = simulatedPartner(deps);
  const adapter = simulatedAdapter(partner, signingKey);
  const received: { readonly delivery: Delivery; readonly at: bigint }[] = [];
  const send = async () => {
    await partner.sendDue((delivery) => {
      received.push({ delivery, at: clock.peek().epochMicroseconds });
      return Promise.resolve(true);
    }, 100);
  };
  return {
    clock,
    signingKey,
    received,
    send,
    adapter,
    partner,
    /** One instruction of any kind, and the question about it. */
    ask: (kind: InstructionKind, reference: string, amount: number, collection = "", merchant = SHOP) =>
      kind === "collection"
        ? adapter.startCollection({ reference, amount, merchant })
        : kind === "refund"
          ? adapter.requestRefund({ reference, amount, merchant, collection })
          : adapter.submitPayout({ reference, amount, merchant, account: ACCOUNT }),
    look: (kind: InstructionKind, reference: string) =>
      kind === "collection"
        ? adapter.lookupCollection(reference)
        : kind === "refund"
          ? adapter.lookupRefund(reference)
          : adapter.lookupPayout(reference),
    /** A payment it confirmed a minute ago, by its own reference. */
    async paid(amount: number, reference = newReference()): Promise<string> {
      await adapter.startCollection({ reference, amount, merchant: SHOP });
      clock.advance(MINUTE);
      return one(await adapter.lookupCollection(reference)).providerReference;
    },
    plays: simulatedPlays(deps),
    now: () => clock.peek().epochMicroseconds,
  };
}
type World = ReturnType<typeof world>;

const one = ({ movements }: Heard): Movement => {
  const [movement] = movements;
  if (movement === undefined || movements.length > 1) throw new Error(`${String(movements.length)} movements`);
  return movement;
};
/** The events our route would keep of what was sent, in the order it came. */
function eventsOf({ adapter, received }: World, reference: string) {
  return received
    .map(({ delivery, at }) => adapter.readEvent(delivery, at))
    .map((event) => {
      if (typeof event === "string") throw new Error(`refused for its ${event}`);
      return event;
    })
    .filter((event) => (event.movement ?? event.about)?.reference === reference);
}

partnerSuite("the simulated partner", () => {
  const w = world("2027-01-04T08:00:00Z");
  const parts = { refuse: "refused", "say nothing": "silent_then_success" } as const;
  return Promise.resolve({
    adapter: w.adapter,
    merchants: [SHOP, OTHER],
    accounts: {
      right: { network: "reseau_a", phone: "+22670000012", holderName: "Boutique Wend-Kuni" },
      wrong: { network: "reseau_a", phone: "+22670000099", holderName: "Boutique Wend-Kuni" },
    },
    act: (kind, reference, part) => w.plays.play(kind, reference, parts[part]),
    settle: () => {
      w.clock.advance(15 * MINUTE);
      return Promise.resolve();
    },
    endDay: () => {
      const day = new Date(Number(w.now() / 1000n)).toISOString().slice(0, 10);
      w.clock.set(new Date(Date.parse(`${day}T00:00:00Z`) + DAY));
      return Promise.resolve(day);
    },
    async messagesOf(reference) {
      await w.send();
      return w.received
        .map(({ delivery }) => delivery)
        .filter((delivery) => Buffer.from(delivery.body).toString("utf8").includes(reference));
    },
    now: w.now,
  });
});

/**
 * Every way it can answer (docs/plans/stage-4-partner.md section 3): what's heard at first, how long that stays, what's
 * true from then on, and each message with its moment after that. `nothing` is no answer at all.
 */
const WAYS: Record<
  Exclude<OutcomeName, "never_received" | "declined" | "account_closed">,
  {
    readonly first: MovementStatus | "nothing";
    readonly after: number;
    readonly then: readonly MovementStatus[];
    readonly told: readonly (readonly [number, MovementStatus | "only that it changed"])[];
    readonly moved?: number;
  }
> = {
  success: { first: "pending", after: 20 * SECOND, then: ["confirmed"], told: [[0, "confirmed"]] },
  refused: { first: "pending", after: 20 * SECOND, then: ["failed"], told: [[0, "failed"]] },
  silent_then_success: { first: "nothing", after: 15 * MINUTE, then: ["confirmed"], told: [[0, "confirmed"]] },
  silent_then_refused: { first: "nothing", after: 15 * MINUTE, then: ["failed"], told: [[0, "failed"]] },
  late_success: { first: "pending", after: HOUR, then: ["confirmed"], told: [[0, "confirmed"]] },
  two_days: { first: "pending", after: 2 * DAY, then: ["confirmed"], told: [[0, "confirmed"]] },
  message_twice: {
    first: "pending",
    after: 20 * SECOND,
    then: ["confirmed"],
    told: [
      [0, "confirmed"],
      [30 * SECOND, "confirmed"],
    ],
  },
  messages_out_of_order: {
    first: "pending",
    after: 20 * SECOND,
    then: ["confirmed"],
    told: [
      [0, "confirmed"],
      [MINUTE, "pending"],
    ],
  },
  messages_disagree: {
    first: "pending",
    after: 20 * SECOND,
    then: ["confirmed"],
    told: [
      [0, "failed"],
      [MINUTE, "confirmed"],
    ],
  },
  bare_message: { first: "pending", after: 20 * SECOND, then: ["confirmed"], told: [[0, "only that it changed"]] },
  no_message: { first: "pending", after: 20 * SECOND, then: ["confirmed"], told: [] },
  wrong_amount: {
    first: "pending",
    after: 20 * SECOND,
    then: ["confirmed"],
    told: [[0, "confirmed"]],
    moved: 14_500,
  },
  debited_twice: {
    first: "pending",
    after: 20 * SECOND,
    then: ["confirmed", "confirmed"],
    told: [
      [0, "confirmed"],
      [0, "confirmed"],
    ],
  },
  unmapped_code: { first: "unknown", after: 20 * SECOND, then: ["unknown"], told: [[0, "unknown"]] },
};
const KINDS = ["collection", "refund", "payout"] as const;
const PLAYED = Object.keys(WAYS) as (keyof typeof WAYS)[];

describe("each way it can answer, before it changes and once it has (the plan's section 3)", () => {
  it("is one of those the plan names", async () => {
    expect([...OUTCOME_NAMES].sort()).toEqual([...PLAYED, "never_received", "declined", "account_closed"].sort());
    const { plays } = world("2027-02-01T09:00:00Z");
    await expect(plays.play("collection", newReference(), "lucky" as OutcomeName)).rejects.toThrow(/no outcome/u);
    for (const kind of ["refund", "payout"] as const)
      await expect(plays.play(kind, newReference(), "debited_twice")).rejects.toThrow(/can't be/u);
  });

  it.each(
    PLAYED.flatMap((outcome) =>
      KINDS.filter((kind) => kind === "collection" || outcome !== "debited_twice").map((kind) => ({ outcome, kind })),
    ),
  )("$outcome, for a $kind", async ({ outcome, kind }) => {
    const w = world("2027-02-01T09:00:00Z");
    const way = WAYS[outcome];
    const debit = kind === "refund" ? await w.paid(20_000) : "";
    const reference = newReference();
    await w.plays.play(kind, reference, outcome);
    const ask = () => w.ask(kind, reference, 15_000, debit);
    const amount = way.moved ?? 15_000;
    const atFirst = async (heard: Promise<Heard>) => {
      if (way.first === "nothing") {
        await expect(heard).rejects.toThrow(PartnerUnreachable);
        return;
      }
      const { movements, declined } = await heard;
      expect(declined).toBeNull();
      expect(movements).toHaveLength(way.then.length);
      for (const movement of movements)
        expect(movement).toMatchObject({ kind, status: way.first, reference, amount, effectiveAt: null });
    };
    await atFirst(ask());
    const settled = w.now() + BigInt(way.after) * 1_000n;
    w.clock.advance(way.after - 1);
    await atFirst(w.look(kind, reference));
    await atFirst(ask());
    await w.send();
    expect(eventsOf(w, reference)).toEqual([]);

    w.clock.advance(1);
    const { movements } = await w.look(kind, reference);
    expect(movements.map(({ status }) => status)).toEqual(way.then);
    for (const movement of movements) expect(movement).toMatchObject({ amount, effectiveAt: settled });
    // Asked again as it was asked, it's the same instruction.
    expect((await ask()).movements).toEqual(movements);

    const told = () =>
      eventsOf(w, reference).map(({ movement, about }) => {
        expect(about).toEqual({ kind, reference });
        return movement === null ? "only that it changed" : movement.status;
      });
    for (const [, [at]] of way.told.entries()) {
      const since = Number((w.now() - settled) / 1_000n);
      if (at > since) {
        w.clock.advance(at - since - 1);
        await w.send();
        expect(told()).toHaveLength(way.told.filter(([each]) => each < at).length);
        w.clock.advance(1);
      }
      await w.send();
      expect(told()).toEqual(way.told.filter(([each]) => each <= at).map(([, status]) => status));
    }
    w.clock.advance(3 * DAY);
    await w.send();
    expect(told()).toEqual(way.told.map(([, status]) => status));
    expect((await w.look(kind, reference)).movements).toEqual(movements);
  });

  it.each(KINDS)("never_received, for a %s: the first call is lost, and the same one again is taken", async (kind) => {
    const w = world("2027-02-01T09:00:00Z");
    const debit = kind === "refund" ? await w.paid(20_000) : "";
    const reference = newReference();
    await w.plays.play(kind, reference, "never_received");
    await expect(w.ask(kind, reference, 15_000, debit)).rejects.toThrow(PartnerUnreachable);
    expect(await w.look(kind, reference)).toMatchObject({ movements: [], declined: null });
    expect(one(await w.ask(kind, reference, 15_000, debit)).status).toBe("pending");
    w.clock.advance(MINUTE);
    expect(one(await w.look(kind, reference)).status).toBe("confirmed");
  });

  it.each(KINDS)("declined, for a %s: turned down however often it's asked, with no movement made", async (kind) => {
    const w = world("2027-02-01T09:00:00Z");
    const debit = kind === "refund" ? await w.paid(20_000) : "";
    const reference = newReference();
    await w.plays.play(kind, reference, "declined");
    for (const wait of [0, DAY]) {
      w.clock.advance(wait);
      expect(await w.ask(kind, reference, 15_000, debit)).toMatchObject({ movements: [], declined: "NOT_ACCEPTED" });
      expect(await w.look(kind, reference)).toMatchObject({ movements: [], declined: null });
    }
    await w.send();
    expect(eventsOf(w, reference)).toEqual([]);
  });

  it("a payout above what it pays at once: turned down however often it's asked, and not because of the account (FQ21)", async () => {
    const w = world("2027-02-01T09:00:00Z");
    const most = w.adapter.payoutNetworks[0]?.mostXof ?? 0;
    expect(most).toBe(4_000_000);
    expect(one(await w.ask("payout", newReference(), most)).status).toBe("pending");
    const above = newReference();
    for (const wait of [0, DAY]) {
      w.clock.advance(wait);
      expect(await w.ask("payout", above, most + 1)).toMatchObject({ movements: [], declined: "ABOVE_THE_CEILING" });
      expect(await w.look("payout", above)).toMatchObject({ movements: [], declined: null });
    }
    expect(w.adapter.refusesAccount("ABOVE_THE_CEILING")).toBe(false);
    // It debits more.
    expect(one(await w.ask("collection", newReference(), most + 1)).status).toBe("pending");
  });

  it("account_closed, for a payout alone: turned down because of the account, which only that code says (FQ129)", async () => {
    const w = world("2027-02-01T09:00:00Z");
    const reference = newReference();
    await w.plays.play("payout", reference, "account_closed");
    const { movements, declined } = await w.ask("payout", reference, 15_000);
    expect(movements).toEqual([]);
    expect(w.adapter.refusesAccount(declined ?? "")).toBe(true);
    for (const code of ["", "NOT_ACCEPTED", "REFUSED", "DONE", "X-417"])
      expect(w.adapter.refusesAccount(code), code).toBe(false);
    for (const kind of ["collection", "refund"] as const)
      await expect(w.plays.play(kind, newReference(), "account_closed")).rejects.toThrow(`a ${kind} can't be`);
  });

  it("the same message sent twice is one event, and two debits are two (F03)", async () => {
    const w = world("2027-02-02T09:00:00Z");
    const [twice, debits] = [newReference(), newReference()];
    await w.plays.play("collection", twice, "message_twice");
    await w.plays.play("collection", debits, "debited_twice");
    for (const reference of [twice, debits]) await w.ask("collection", reference, 2_000);
    w.clock.advance(20 * SECOND);
    await w.send();
    w.clock.advance(MINUTE);
    await w.send();
    const ids = (reference: string) => new Set(eventsOf(w, reference).map(({ id }) => id)).size;
    expect([ids(twice), ids(debits)]).toEqual([1, 2]);
    const { movements } = await w.look("collection", debits);
    expect(new Set(movements.map(({ providerReference }) => providerReference)).size).toBe(2);
  });
});

describe("what was decided for an instruction", () => {
  it("goes to the first it fits, by the payment or the shop, and the next one goes well", async () => {
    const w = world("2027-03-01T09:00:00Z");
    const [mine, shop] = [newReference(), `SIM-BTQ-${newReference().slice(0, 10)}`];
    await w.adapter.startCollection({ reference: mine, amount: 9_000, merchant: shop });
    w.clock.advance(MINUTE);
    const { providerReference: collection } = one(await w.adapter.lookupCollection(mine));
    await w.plays.play("refund", mine, "refused");
    await w.plays.play("payout", shop, "refused");
    const refund = (reference: string) =>
      w.adapter.requestRefund({ reference, amount: 9_000, merchant: shop, collection });
    const payout = (reference: string) =>
      w.adapter.submitPayout({ reference, amount: 9_000, merchant: shop, account: ACCOUNT });
    const [r1, r2, p1, p2] = [newReference(), newReference(), newReference(), newReference()];
    await refund(r1);
    await payout(p1);
    w.clock.advance(MINUTE);
    // A refund that was refused gives its sum back, so another can be made (FQ126).
    await refund(r2);
    await payout(p2);
    w.clock.advance(MINUTE);
    const status = async (look: Promise<Heard>) => one(await look).status;
    expect(await status(w.adapter.lookupRefund(r1))).toBe("failed");
    expect(await status(w.adapter.lookupRefund(r2))).toBe("confirmed");
    expect(await status(w.adapter.lookupPayout(p1))).toBe("failed");
    expect(await status(w.adapter.lookupPayout(p2))).toBe("confirmed");
    // Asked again, the refused one is still refused: its answer doesn't move to another.
    expect(await status(refund(r1))).toBe("failed");
  });

  it("isn't taken by an instruction it already has, and goes in the order it was decided", async () => {
    const w = world("2027-03-02T09:00:00Z");
    const mine = newReference();
    const debit = await w.paid(9_000, mine);
    const [r1, r2, r3] = [newReference(), newReference(), newReference()];
    await w.ask("refund", r1, 1_000, debit);
    await w.plays.play("refund", mine, "refused");
    w.clock.advance(SECOND);
    await w.plays.play("refund", mine, "wrong_amount");
    await w.ask("refund", r1, 1_000, debit);
    await w.ask("refund", r2, 1_000, debit);
    await w.ask("refund", r3, 1_000, debit);
    w.clock.advance(MINUTE);
    const heard = await Promise.all([r1, r2, r3].map(async (each) => one(await w.look("refund", each))));
    expect(heard.map(({ status, amount }) => [status, amount])).toEqual([
      ["confirmed", 1_000],
      ["failed", 1_000],
      ["confirmed", 500],
    ]);
  });
});

describe("races for one payment's money", () => {
  it("never gives back more than it took, whoever comes first (T40)", async () => {
    const w = world("2027-04-01T09:00:00Z");
    const mine = newReference();
    await w.adapter.startCollection({ reference: mine, amount: 10_000, merchant: SHOP });
    w.clock.advance(MINUTE);
    const { providerReference: collection } = one(await w.adapter.lookupCollection(mine));
    const references = Array.from({ length: 8 }, newReference);
    await Promise.all(
      references.map((reference) => w.adapter.requestRefund({ reference, amount: 3_000, merchant: SHOP, collection })),
    );
    w.clock.advance(MINUTE);
    const refunds = await Promise.all(references.map(async (each) => one(await w.adapter.lookupRefund(each))));
    expect(refunds.filter(({ status }) => status === "confirmed")).toHaveLength(3);
    expect(refunds.filter(({ status }) => status === "failed")).toHaveLength(5);
  });

  it("counts what it took and what it gives, not what was asked", async () => {
    const w = world("2027-04-04T09:00:00Z");
    // It took 9 500 of the 10 000 asked.
    const mine = newReference();
    await w.plays.play("collection", mine, "wrong_amount");
    const debit = await w.paid(10_000, mine);
    const [whole, rest] = [newReference(), newReference()];
    await w.ask("refund", whole, 10_000, debit);
    await w.ask("refund", rest, 9_500, debit);
    // And a wrong sum given back is a smaller one, even of a small debit.
    const small = await w.paid(500);
    const wrong = newReference();
    await w.plays.play("refund", wrong, "wrong_amount");
    await w.ask("refund", wrong, 500, small);
    w.clock.advance(MINUTE);
    expect(one(await w.look("refund", whole))).toMatchObject({ status: "failed", amount: 10_000 });
    expect(one(await w.look("refund", rest))).toMatchObject({ status: "confirmed", amount: 9_500 });
    expect(one(await w.look("refund", wrong))).toMatchObject({ status: "confirmed", amount: 250 });
  });

  it("holds a refund's sum while it's in progress, even one it will refuse (F12)", async () => {
    const w = world("2027-04-05T09:00:00Z");
    const debit = await w.paid(10_000);
    const [first, second, third] = [newReference(), newReference(), newReference()];
    await w.plays.play("refund", first, "refused");
    await w.ask("refund", first, 10_000, debit);
    await w.ask("refund", second, 10_000, debit);
    expect(one(await w.look("refund", second)).status).toBe("failed");
    w.clock.advance(20 * SECOND);
    expect(one(await w.look("refund", first)).status).toBe("failed");
    await w.ask("refund", third, 10_000, debit);
    w.clock.advance(MINUTE);
    expect(one(await w.look("refund", third)).status).toBe("confirmed");
  });

  /** Runs `act` while another transaction holds the debit's row, moves the clock on a minute, then lets go. */
  async function afterAWait(w: World, debit: string, act: () => Promise<unknown>, meanwhile = "") {
    const holder = await sql.reserve();
    try {
      await holder`BEGIN`;
      const [me] = await holder<{ pid: number }[]>`
        SELECT pg_catalog.pg_backend_pid() AS pid FROM app.simulated_movement
         WHERE provider_reference = ${debit} FOR UPDATE`;
      const acting = act();
      for (;;) {
        const waiting = await sql`
          SELECT 1 FROM pg_catalog.pg_stat_activity WHERE ${me?.pid ?? 0}::int = ANY(pg_catalog.pg_blocking_pids(pid))`;
        if (waiting.length > 0) break;
      }
      w.clock.advance(MINUTE);
      if (meanwhile !== "")
        await holder`UPDATE app.simulated_movement SET taken_back_at = ${meanwhile} WHERE provider_reference = ${debit}`;
      await holder`COMMIT`;
      await acting;
    } finally {
      holder.release();
    }
  }

  it("gives nothing back of a payment taken back while the refund waited (T1, F10)", async () => {
    const w = world("2027-04-06T09:00:00Z");
    const debit = await w.paid(10_000);
    const refund = newReference();
    // Taken back half a minute after the refund was asked, and before it was looked at.
    await afterAWait(w, debit, () => w.ask("refund", refund, 10_000, debit), "2027-04-06T09:01:30Z");
    w.clock.advance(MINUTE);
    expect(one(await w.look("refund", refund)).status).toBe("failed");
  });

  it("dates a payment taken back after its wait for a refund (T1)", async () => {
    const w = world("2027-04-07T09:00:00Z");
    const mine = newReference();
    const debit = await w.paid(10_000, mine);
    await afterAWait(w, debit, () => w.plays.takeBack(debit));
    expect(one(await w.look("collection", mine))).toMatchObject({ status: "reversed", reversedAt: w.now() });
  });

  it("makes one debit of one reference asked eight times at once (T41)", async () => {
    const w = world("2027-04-02T09:00:00Z");
    const reference = newReference();
    const answers = await Promise.all(
      Array.from({ length: 8 }, () => w.adapter.startCollection({ reference, amount: 2_000, merchant: SHOP })),
    );
    expect(new Set(answers.map((answer) => one(answer).providerReference)).size).toBe(1);
    const [row] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM app.simulated_movement WHERE reference = ${reference}`;
    expect(row?.n).toBe(1);
  });

  it("sends each message once when three workers send at once", async () => {
    const w = world("2027-04-03T09:00:00Z");
    const references = Array.from({ length: 6 }, newReference);
    for (const reference of references) await w.adapter.startCollection({ reference, amount: 2_000, merchant: SHOP });
    w.clock.advance(MINUTE);
    await Promise.all([w.send(), w.send(), w.send()]);
    for (const reference of references) expect(eventsOf(w, reference), reference).toHaveLength(1);
  });
});

describe("its messages", () => {
  it("come again until they're taken, later each time (F03)", async () => {
    const w = world("2027-05-01T09:00:00Z");
    // Whatever other tests left to send is sent first.
    await w.send();
    const reference = newReference();
    await w.adapter.startCollection({ reference, amount: 2_500, merchant: SHOP });
    w.clock.advance(20 * SECOND);
    const tries: number[] = [];
    let answer: "refuse" | "fail" | "take" = "refuse";
    const from = w.now();
    const send = () =>
      w.partner.sendDue((delivery) => {
        expect(w.adapter.readEvent(delivery, w.now())).toMatchObject({ movement: { reference } });
        tries.push(Number((w.now() - from) / 1_000_000n));
        return answer === "fail" ? Promise.reject(new Error("refused")) : Promise.resolve(answer === "take");
      });
    expect(await send()).toBe(0);
    for (let second = 1; second <= 40; second += 1) {
      if (second === 10) answer = "fail";
      if (second === 30) answer = "take";
      w.clock.advance(SECOND);
      await send();
    }
    expect(tries).toEqual([0, 5, 15, 35]);
    // Taken: never sent again.
    w.clock.advance(DAY);
    expect(await send()).toBe(0);

    // However often it fails, the next try is ten minutes away at most.
    answer = "refuse";
    const other = newReference();
    await w.ask("collection", other, 2_500);
    w.clock.advance(20 * SECOND);
    let sent = 0;
    const refuse = () =>
      w.partner.sendDue(() => {
        sent += 1;
        return Promise.resolve(false);
      });
    for (let tried = 1; tried <= 30; tried += 1) {
      await refuse();
      expect(sent).toBe(tried);
      w.clock.advance(10 * MINUTE);
    }
    await w.send();
    expect(eventsOf(w, other)).toHaveLength(1);
  });

  it("are signed over their exact bytes and their time, five minutes either way (T34)", () => {
    const w = world("2027-05-02T09:00:00Z");
    const sign = (body: string, seconds: bigint, key = w.signingKey): Delivery => ({
      headers: {
        [SIGNATURE_HEADER]: `t=${String(seconds)},v1=${createHmac("sha256", key)
          .update(`${String(seconds)}.${body}`)
          .digest("hex")}`,
      },
      body: Buffer.from(body),
    });
    const read = (delivery: Delivery) => w.adapter.readEvent(delivery, w.now());
    const seconds = w.now() / 1_000_000n;
    const life = SIGNATURE_LIFE_US / 1_000_000n;
    const body = '{"id":"sim_evt_1","transaction":null}';
    const kept = { id: "sim_evt_1", movement: null, about: null, raw: body };
    expect(read(sign(body, seconds))).toEqual(kept);
    expect(read(sign(body, seconds - life))).toEqual(kept);
    expect(read(sign(body, seconds + life))).toEqual(kept);
    expect(read(sign(body, seconds - life - 1n))).toBe("time");
    expect(read(sign(body, seconds + life + 1n))).toBe("time");
    expect(read(sign(body, seconds, randomBytes(32)))).toBe("signature");
    // Another time under the same signature.
    const { headers } = sign(body, seconds);
    const moved = String(headers[SIGNATURE_HEADER]).replace(`t=${String(seconds)}`, `t=${String(seconds + 1n)}`);
    expect(read({ headers: { [SIGNATURE_HEADER]: moved }, body: Buffer.from(body) })).toBe("signature");
    for (const header of ["", "t=,v1=", `t=${String(seconds)}`, `v1=${"0".repeat(64)}`, "null"])
      expect(read({ headers: { [SIGNATURE_HEADER]: header }, body: Buffer.from(body) }), header).toBe("signature");
  });

  it("are kept when nothing in them can be read, once each, with nothing made up", () => {
    const w = world("2027-05-03T09:00:00Z");
    const seconds = String(w.now() / 1_000_000n);
    const read = (body: string) => {
      const v1 = createHmac("sha256", w.signingKey).update(`${seconds}.${body}`).digest("hex");
      const event = w.adapter.readEvent(
        { headers: { [SIGNATURE_HEADER]: `t=${seconds},v1=${v1}` }, body: Buffer.from(body) },
        w.now(),
      );
      if (typeof event === "string") throw new Error(event);
      return event;
    };
    const good = {
      kind: "collection",
      transaction: "SIM-PAY-000000000001",
      client_reference: "ours",
      code: "DONE",
      amount: 15_000,
      currency: "XOF",
      merchant: SHOP,
      network: "Réseau A",
      effective_at: "2027-05-03T08:59:00Z",
      taken_back_at: null,
    };
    const message = (transaction: unknown) => JSON.stringify({ id: "sim_evt_1", transaction });
    expect(read(message(good)).movement).toMatchObject({ status: "confirmed", amount: 15_000 });
    // A name every object has isn't a code it knows.
    for (const code of ["DONE ", "done", "constructor", "__proto__", "X-417"])
      expect(read(message({ ...good, code })).movement, code).toMatchObject({ status: "unknown", code });
    const wrong: Record<string, unknown>[] = [
      { amount: "15000" },
      { amount: 15_000.5 },
      { amount: -1 },
      { amount: 0 },
      { amount: 1e300 },
      { kind: "gift" },
      { transaction: "" },
      { transaction: null },
      { client_reference: 7 },
      { client_reference: "x".repeat(129) },
      { code: null },
      { currency: null },
      { merchant: {} },
      { network: 3 },
      { effective_at: "yesterday" },
      { effective_at: 1 },
      // Money that moved, or was taken back, with no moment; and one said done though it was taken back.
      { effective_at: null },
      { code: "TAKEN_BACK" },
      { taken_back_at: "2027-05-03T08:59:30Z" },
      { taken_back_at: "later" },
      // Postgres refuses this in a text, so a message that held it could never be stored.
      { transaction: "SIM\u0000" },
      { merchant: "a\nb" },
    ];
    for (const change of wrong)
      expect(read(message({ ...good, ...change })), JSON.stringify(change)).toMatchObject({
        id: "sim_evt_1",
        movement: null,
      });
    // The partner can still be asked about it.
    expect(read(message({ ...good, amount: "15000" })).about).toEqual({ kind: "collection", reference: "ours" });
    for (const change of [{ kind: "repayment" }, { client_reference: null }, { client_reference: "a\u0000" }])
      expect(read(message({ ...good, ...change })).about, JSON.stringify(change)).toBeNull();
    for (const name of Object.keys(good))
      expect(read(message({ ...good, [name]: undefined })).movement, `without ${name}`).toBeNull();
    for (const body of ["", "null", "[]", "not json", '{"id":""}', '{"id":7,"transaction":null}']) {
      const event = read(body);
      expect(event, body).toMatchObject({ movement: null, raw: body });
      expect(event.id, body).toMatch(/^unreadable:[0-9a-f]{64}$/u);
      expect(read(body).id).toBe(event.id);
    }
    // Without an id that can be stored, what it tells is read all the same.
    for (const id of [7, "", "a\u0000", undefined])
      expect(read(JSON.stringify({ id, transaction: good }))).toMatchObject({
        id: expect.stringMatching(/^unreadable:/u) as string,
        movement: { status: "confirmed" },
      });
  });
});

describe("its statement", () => {
  it("has the whole account: what we asked, and what we didn't, with its balances carried from day to day", async () => {
    await rolledBack(sql, async (tx) => {
      await newBooks(tx);
      const w = world("2027-06-01T23:59:40Z", asPool(tx));
      const mine = newReference();
      const debt = newReference();
      // Asked on the 1st and done at midnight: it's in the day the money moved, the 2nd.
      await w.adapter.startCollection({ reference: mine, amount: 10_000, merchant: SHOP });
      w.clock.set("2027-06-02T10:00:00Z");
      const { providerReference: collection } = one(await w.adapter.lookupCollection(mine));
      const unasked = await w.plays.debitUnasked(null, 700);
      await w.plays.repay(debt, SHOP, 300);
      await w.plays.repay(debt, SHOP, 200);
      await w.plays.withdraw(150);
      const fee = await w.plays.charge(50);
      const back = newReference();
      await w.adapter.requestRefund({ reference: back, amount: 4_000, merchant: SHOP, collection });
      w.clock.set("2027-06-03T10:00:00Z");
      // The network took back a payment of which a part had been given back: both leave the account (F10).
      await w.plays.takeBack(collection);
      expect(one(await w.adapter.lookupCollection(mine))).toMatchObject({
        status: "reversed",
        effectiveAt: BigInt(Date.parse("2027-06-02T00:00:00Z")) * 1000n,
        reversedAt: w.now(),
      });
      await w.send();
      expect(eventsOf(w, mine).map(({ movement }) => movement?.status)).toEqual(["confirmed", "reversed"]);
      expect(eventsOf(w, debt).map(({ movement }) => movement?.kind)).toEqual(["repayment", "repayment"]);
      // Nothing more is given back of it.
      const late = newReference();
      await w.adapter.requestRefund({ reference: late, amount: 1_000, merchant: SHOP, collection });
      expect(one(await w.adapter.lookupRefund(late)).status).toBe("failed");
      expect(await w.adapter.statement("2027-06-03")).toBeNull();
      w.clock.set("2027-06-04T00:00:00Z");

      const [first, second, third] = [
        await w.adapter.statement("2027-06-01"),
        await w.adapter.statement("2027-06-02"),
        await w.adapter.statement("2027-06-03"),
      ];
      expect(first).toMatchObject({ day: "2027-06-01", opening: 0, closing: 0, lines: [] });
      expect(second).toMatchObject({ opening: 0, closing: 10_000 + 700 + 500 - 150 - 50 - 4_000 });
      expect(
        second?.lines.map(({ kind, direction, amount }) => `${kind} ${direction} ${String(amount)}`).sort(),
      ).toEqual([
        "collection in 10000",
        "collection in 700",
        "fee out 50",
        "refund out 4000",
        "repayment in 200",
        "repayment in 300",
        "withdrawal out 150",
      ]);
      expect(second?.lines.find(({ providerReference }) => providerReference === unasked)).toMatchObject({
        reference: null,
        merchant: null,
      });
      expect(third).toMatchObject({
        opening: second?.closing,
        closing: 7_000 - 10_000,
        lines: [{ kind: "reversal", direction: "out", amount: 10_000, providerReference: collection, reference: mine }],
      });

      // Its mistakes: a line left out, and another amount (F13).
      await w.plays.misstate(collection, "collection", null);
      await w.plays.misstate(fee, "fee", 60);
      const wrong = await w.adapter.statement("2027-06-02");
      expect(wrong?.lines.some(({ providerReference }) => providerReference === collection)).toBe(false);
      expect(wrong?.lines.find(({ kind }) => kind === "fee")?.amount).toBe(60);
      expect(wrong?.closing).toBe(7_000 - 10_000 - 10);
      expect((await w.adapter.statement("2027-06-03"))?.opening).toBe(wrong?.closing);
      // What it says when asked is still the truth.
      expect(one(await w.adapter.lookupRefund(back))).toMatchObject({ status: "confirmed", amount: 4_000 });
      await expect(w.plays.misstate(collection, "refund", null)).rejects.toThrow(/no such refund/u);
      await expect(w.plays.misstate(fee, "reversal", null)).rejects.toThrow(/no such reversal/u);
      for (const day of ["2027-02-30", "2027-6-1", "", "hier"])
        await expect(w.adapter.statement(day), day).rejects.toThrow(/no day/u);
    });
  });

  it("has every movement of money by what moved, whatever it's called, and none that didn't", async () => {
    await rolledBack(sql, async (tx) => {
      await newBooks(tx);
      const w = world("2027-08-01T09:00:00Z", asPool(tx));
      for (const outcome of [
        "debited_twice",
        "unmapped_code",
        "wrong_amount",
        "refused",
        "declined",
        "two_days",
      ] as const) {
        const reference = newReference();
        await w.plays.play("collection", reference, outcome);
        await w.ask("collection", reference, 10_000);
      }
      w.clock.advance(HOUR);
      const payout = newReference();
      await w.plays.play("payout", payout, "wrong_amount");
      await w.ask("payout", payout, 3_000);
      w.clock.set("2027-08-02T00:00:00Z");
      const statement = await w.adapter.statement("2027-08-01");
      expect(statement?.lines.map(({ kind, amount }) => `${kind} ${String(amount)}`).sort()).toEqual([
        "collection 10000",
        "collection 10000",
        "collection 10000",
        "collection 9500",
        "payout 2500",
      ]);
      expect(statement?.closing).toBe(39_500 - 2_500);
    });
  });
});

describe("an answer that can't be read", () => {
  /** An adapter whose partner answers `raw`, whatever it's asked. */
  const says = (raw: string) => {
    const answer = () => Promise.resolve(raw);
    return simulatedAdapter(
      {
        instruct: { collection: answer, refund: answer, payout: answer },
        lookup: answer,
        account: () => raw,
        statement: answer,
      },
      randomBytes(32),
    );
  };
  const movement = {
    kind: "collection",
    transaction: "SIM-PAY-000000000001",
    client_reference: "ours",
    code: "DONE",
    amount: 15_000,
    currency: "XOF",
    merchant: SHOP,
    network: "Réseau A",
    effective_at: "2027-05-03T08:59:00Z",
    taken_back_at: null,
  };
  const unread = async (heard: Promise<unknown>, raw: string) => {
    const error: unknown = await heard.catch((thrown: unknown) => thrown);
    expect(error, raw).toBeInstanceOf(PartnerUnreadable);
    // The text is the evidence, and stays out of what a log would print (T57).
    expect((error as PartnerUnreadable).raw).toBe(raw);
    expect(String(error)).not.toContain("SIM-");
  };

  it("of a day's statement says why: a line, a day or a balance that can't be, or nothing to read (S12, T56)", async () => {
    const line = {
      ...{ kind: "collection", direction: "in", amount: 15_000, currency: "XOF", merchant: SHOP },
      ...{ transaction: "SIM-PAY-000000000001", client_reference: "ours", effective_at: "2027-05-03T08:59:00Z" },
    };
    const day = { day: "2027-05-03", currency: "XOF", opening: 0, closing: 15_000, lines: [line] };
    const why = async (raw: string) => {
      const asked = says(raw).statement("2027-05-03");
      await unread(asked, raw);
      return asked.catch((error: unknown) => (error as PartnerUnreadable).why);
    };
    expect(await says(JSON.stringify(day)).statement("2027-05-03")).toMatchObject({ closing: 15_000 });
    for (const [its, over] of [
      ["lines", { lines: null }],
      ["lines", { lines: [{ ...line, amount: "15000" }] }],
      ["lines", { lines: [{ ...line, direction: "out" }], closing: -15_000 }],
      ["lines", { currency: "EUR" }],
      ["another_day", { day: "2027-05-02" }],
      ["another_day", { lines: [{ ...line, effective_at: "2027-05-02T23:59:59Z" }] }],
      ["sums", { closing: 15_001 }],
      ["sums", { opening: null }],
    ] as const)
      expect([over, await why(JSON.stringify({ ...day, ...over }))]).toEqual([over, its]);
    for (const raw of ["", "<html>502</html>", "null", "[]"]) expect([raw, await why(raw)]).toEqual([raw, "text"]);
  });

  it("is never taken for « it never had it », and keeps its text (T35, T56)", async () => {
    const bodies = [
      "",
      "<html>502</html>",
      "null",
      "[]",
      "{}",
      '{"transactions":null}',
      '{"transactions":{}}',
      JSON.stringify({ transactions: [{ ...movement, amount: "15000" }] }),
      // One that can be read beside one that can't.
      JSON.stringify({ transactions: [movement, { ...movement, amount: null }] }),
      JSON.stringify({ transactions: [], declined: 7 }),
      JSON.stringify({ transactions: [movement], declined: "NOT_ACCEPTED" }),
      // A page no phone should be sent to.
      ...[
        7,
        "",
        "partner.example/a",
        "http://partner.example/a",
        "https://me@partner.example/a",
        "https://partner.example/a b",
      ].map((page) => JSON.stringify({ transactions: [movement], page })),
    ];
    for (const raw of bodies) {
      const adapter = says(raw);
      const asked = { reference: "ours", amount: 15_000, merchant: SHOP };
      await unread(adapter.startCollection(asked), raw);
      await unread(adapter.lookupCollection("ours"), raw);
      await unread(adapter.requestRefund({ ...asked, collection: "x" }), raw);
      await unread(adapter.lookupRefund("ours"), raw);
      await unread(adapter.submitPayout({ ...asked, account: ACCOUNT }), raw);
      await unread(adapter.lookupPayout("ours"), raw);
    }
    const good = JSON.stringify({ transactions: [movement] });
    expect(await says(good).lookupCollection("ours")).toMatchObject({
      movements: [{ status: "confirmed" }],
      raw: good,
    });
    const page = "https://partner.example/p?t=1";
    expect(await says(JSON.stringify({ transactions: [movement], page })).lookupCollection("ours")).toMatchObject({
      page,
    });
  });

  it("is never taken for a word on an account, and is said without its text (T13)", async () => {
    const question = {
      reference: "ours",
      merchant: SHOP,
      network: "reseau_a",
      phone: "+22670000012",
      holderName: "Awa",
    };
    const check = "SIM-CPT-000000000001";
    for (const answer of [
      "",
      "<html>70000012</html>",
      "null",
      "{}",
      JSON.stringify({ code: "DONE", phone: question.phone }),
      JSON.stringify({ check, code: 7 }),
      JSON.stringify({ check: "", code: "DONE" }),
    ]) {
      const error: unknown = await says(answer)
        .checkAccount(question)
        .catch((thrown: unknown) => thrown);
      expect(error, answer).toBeInstanceOf(PartnerUnreadable);
      expect((error as PartnerUnreadable).raw).toBe("");
      expect(String(error)).not.toContain("70000012");
    }
    // A code nobody mapped isn't an answer it can't read: it's said as it is.
    for (const code of ["X-1", "toString"])
      expect(await says(JSON.stringify({ check, code })).checkAccount(question)).toEqual({
        ...{ status: "unknown", providerReference: check, code },
      });
  });

  it("is never taken for a day of the account", async () => {
    const line = {
      kind: "collection",
      transaction: "SIM-PAY-000000000001",
      client_reference: null,
      merchant: null,
      direction: "in",
      amount: 15_000,
      effective_at: "2027-05-03T08:59:00Z",
    };
    const good = { day: "2027-05-03", currency: "XOF", opening: 0, closing: 15_000, lines: [line] };
    expect(await says(JSON.stringify(good)).statement("2027-05-03")).toMatchObject({ closing: 15_000 });
    const wrong: Record<string, unknown>[] = [
      { day: "2027-05-04" },
      { currency: "EUR" },
      { opening: "0" },
      { closing: 0.5 },
      { lines: null },
      { lines: [line, { ...line, direction: "both" }] },
      { lines: [{ ...line, amount: 0 }] },
      { lines: [{ ...line, effective_at: null }] },
      { lines: [{ ...line, kind: "gift" }] },
      { lines: [{ ...line, transaction: "" }] },
    ];
    for (const change of wrong) {
      const raw = JSON.stringify({ ...good, ...change });
      await unread(says(raw).statement("2027-05-03"), raw);
    }
  });
});

describe("its books", () => {
  it("are refused by every environment but dev, and dev does without them until they're made (T44)", async () => {
    expect(await simulatedPartnerPresent("dev", sql)).toBe(true);
    await expect(simulatedPartnerPresent("prod", sql)).rejects.toThrow(/prod refuses the simulated partner/u);
    await rolledBack(sql, async (tx) => {
      await tx`DROP TABLE app.simulated_misstatement`;
      // One table left is enough to refuse.
      expect(await simulatedPartnerPresent("dev", asPool(tx))).toBe(false);
      await expect(simulatedPartnerPresent("prod", asPool(tx))).rejects.toThrow(/T44/u);
      // So is the table of its pages alone.
      await dropBooks(tx);
      await tx`CREATE TABLE app.simulated_page ()`;
      await expect(simulatedPartnerPresent("prod", asPool(tx))).rejects.toThrow(/T44/u);
      await dropBooks(tx);
      expect(await simulatedPartnerPresent("dev", asPool(tx))).toBe(false);
      expect(await simulatedPartnerPresent("prod", asPool(tx))).toBe(false);
    });
  });

  it("stop a worker started outside dev beside them (T44)", () => {
    const { status, stderr } = spawnSync(process.execPath, [join(ROOT, "services", "api", "src", "worker.ts")], {
      env: {
        PATH: process.env["PATH"],
        MONBRO_ENV: "prod",
        DATABASE_URL: databaseUrl(),
        SUPABASE_URL: `https://${"a".repeat(20)}.supabase.co`,
        SUPABASE_SECRET_KEY: `sb_secret_${"not-a-key-".repeat(2)}`,
      },
      encoding: "utf8",
      timeout: 15_000,
    });
    expect(stderr).toMatch(/money: prod refuses the simulated partner/u);
    expect(status).toBe(1);
  });

  it("are made by monbro_app alone, all or nothing (T15)", async () => {
    const admin = postgres(adminUrl(), { max: 1, onnotice: () => undefined });
    try {
      await rolledBack(admin, async (tx) => {
        await dropBooks(tx);
        for (const file of [SIMULATED_PARTNER_SQL, SIMULATED_PAGES_SQL])
          expect(await sqlState(tx, (sp) => sp.unsafe(readFileSync(file, "utf8")))).toBe("42501");
        const left = await tx`SELECT 1 FROM pg_catalog.pg_class WHERE relname LIKE 'simulated%'`;
        expect(left).toEqual([]);
      });
    } finally {
      await admin.end({ timeout: 5 });
    }
  });

  it("hold no phone, name or account number, and nobody but monbro_app reads them (T13, T15)", async () => {
    const columns = await sql<{ name: string }[]>`
      SELECT DISTINCT column_name AS name FROM information_schema.columns
       WHERE table_schema = 'app' AND table_name LIKE 'simulated%' ORDER BY name`;
    expect(columns.map(({ name }) => name)).toEqual([
      "amount_xof",
      "answer",
      "answered_at",
      "asked_xof",
      "bare",
      "calls",
      "code",
      "code_unmapped",
      "collection",
      "copy",
      "delivered_at",
      "effective_at",
      "ends_at",
      "event_id",
      "id",
      "kind",
      "line",
      "made_at",
      "merchant",
      "network",
      "next_at",
      "outcome",
      "provider_reference",
      "received_at",
      "reference",
      "settles_as",
      "settles_at",
      "silent_until",
      "subject",
      "taken_back_at",
      "token",
      "tries",
      "used_by",
    ]);
    const open = await sql`
      SELECT c.relname FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'app' AND c.relname LIKE 'simulated%' AND c.relkind = 'r'
         AND (NOT c.relrowsecurity OR c.relacl IS NOT NULL
              OR EXISTS (SELECT 1 FROM pg_catalog.pg_policy p WHERE p.polrelid = c.oid))`;
    expect(open).toEqual([]);
  });

  it("are written once, but for the moment it takes a payment back", async () => {
    const w = world("2027-07-01T09:00:00Z");
    const reference = newReference();
    await w.adapter.startCollection({ reference, amount: 2_000, merchant: SHOP });
    const { providerReference } = one(await w.adapter.lookupCollection(reference));
    await expect(w.plays.takeBack(providerReference)).rejects.toThrow(/only a payment it confirmed/u);
    w.clock.advance(MINUTE);
    await w.plays.takeBack(providerReference);
    await expect(w.plays.takeBack(providerReference)).rejects.toThrow(/once/u);
    await rolledBack(sql, async (tx) => {
      const of = tx`provider_reference = ${providerReference}`;
      expect(await sqlState(tx, (sp) => sp`UPDATE app.simulated_movement SET amount_xof = 1 WHERE ${of}`)).toBe(
        "23000",
      );
      expect(await sqlState(tx, (sp) => sp`UPDATE app.simulated_movement SET taken_back_at = NULL WHERE ${of}`)).toBe(
        "23000",
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.simulated_movement WHERE ${of}`)).not.toBe("none");
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.simulated_movement CASCADE`)).not.toBe("none");
    });
  });

  it("take only whole francs, and a debit they know", async () => {
    const w = world("2027-07-02T09:00:00Z");
    for (const amount of [0, -1, 0.5, Number.NaN, 2 ** 53])
      await expect(
        w.adapter.startCollection({ reference: newReference(), amount, merchant: SHOP }),
        String(amount),
      ).rejects.toThrow(/whole number/u);
    const nothing = { reference: newReference(), amount: 1, merchant: SHOP, collection: "SIM-PAY-000000000000" };
    await expect(w.adapter.requestRefund(nothing)).rejects.toThrow(/no collection/u);
    // A payment still in progress has nothing to give back yet.
    const mine = newReference();
    const { providerReference: collection } = one(
      await w.adapter.startCollection({ reference: mine, amount: 2_000, merchant: SHOP }),
    );
    const back = newReference();
    await w.adapter.requestRefund({ reference: back, amount: 1, merchant: SHOP, collection });
    expect(one(await w.adapter.lookupRefund(back)).status).toBe("failed");
    // And one under a refund's reference but of another debit isn't the same refund.
    const other = one(await w.adapter.startCollection({ reference: newReference(), amount: 2_000, merchant: SHOP }));
    await expect(
      w.adapter.requestRefund({ reference: back, amount: 1, merchant: SHOP, collection: other.providerReference }),
    ).rejects.toThrow(PartnerReferenceReused);
  });
});
