// What every payment partner's adapter must do (spec §15, §40; ADR-009; T34, T41, T44, T56), written
// against the interface alone: the simulated partner passes it today, and the contracted one passes the
// same suite in its test environment before any real money. A partner that can't be made to act one of
// these parts there has that test proven another way, in the evidence of its own integration.
import { randomBytes } from "node:crypto";
import {
  PartnerReferenceReused,
  PartnerUnreachable,
  statementOf,
  type Delivery,
  type AccountQuestion,
  type PartnerAdapter,
} from "@monbro/api/testing";
import { beforeAll, describe, expect, it } from "vitest";

/** A key of ours at the partner, as a command draws one: 128 random bits. */
export const newReference = (): string => randomBytes(16).toString("base64url");

/** An adapter with its partner's test environment around it. */
export interface PartnerBench {
  readonly adapter: PartnerAdapter;
  /** A shop the partner knows, and another. */
  readonly merchants: readonly [string, string];
  /** An account in the name given with it, and one in somebody else's, where the partner pays out. */
  readonly accounts: Readonly<Record<"right" | "wrong", Omit<AccountQuestion, "reference" | "merchant">>>;
  /** Decides how the partner takes the instruction that will have this reference. */
  act(kind: "collection" | "refund" | "payout", reference: string, part: "refuse" | "say nothing"): Promise<void>;
  /** Lets the time pass that the partner takes to finish what it has begun. */
  settle(): Promise<void>;
  /** Lets the day end, and answers which it was. */
  endDay(): Promise<string>;
  /** The messages it sent of our reference since the start, in the order they came. */
  messagesOf(reference: string): Promise<readonly Delivery[]>;
  /** The server's time now, in epoch microseconds. */
  now(): bigint;
}

export function partnerSuite(name: string, prepare: () => Promise<PartnerBench>): void {
  describe(`${name}, as every partner's adapter`, () => {
    let bench: PartnerBench;
    let adapter: PartnerAdapter;
    let merchant: string;
    beforeAll(async () => {
      bench = await prepare();
      ({ adapter } = bench);
      [merchant] = bench.merchants;
    });

    const look = {
      collection: (reference: string) => adapter.lookupCollection(reference),
      refund: (reference: string) => adapter.lookupRefund(reference),
      payout: (reference: string) => adapter.lookupPayout(reference),
    };
    /** A payment the partner confirmed. */
    async function paid(amount: number) {
      const reference = newReference();
      await adapter.startCollection({ reference, amount, merchant });
      await bench.settle();
      const [movement] = (await adapter.lookupCollection(reference)).movements;
      if (movement?.status !== "confirmed") throw new Error("the payment isn't confirmed");
      return movement;
    }

    it("says its money is made up, whoever it is, unless it's in `live` (T44)", () => {
      expect(adapter.simulated).toBe(adapter.environment !== "live");
    });

    it("debits a buyer, and says so only once it's done", async () => {
      const began = bench.now();
      const reference = newReference();
      const asked = await adapter.startCollection({ reference, amount: 15_000, merchant });
      expect(asked.declined).toBeNull();
      expect(asked.movements).toMatchObject([{ kind: "collection", reference, amount: 15_000 }]);
      // Some partners answer once it's done, others before.
      const [first] = asked.movements;
      expect(["pending", "confirmed"]).toContain(first?.status);
      expect(first?.effectiveAt === null).toBe(first?.status === "pending");
      await bench.settle();
      const { movements, raw } = await adapter.lookupCollection(reference);
      expect(movements).toMatchObject([
        {
          kind: "collection",
          status: "confirmed",
          reference,
          amount: 15_000,
          currency: "XOF",
          merchant,
          reversedAt: null,
        },
      ]);
      const [done] = movements;
      expect(done?.providerReference).toBe(asked.movements[0]?.providerReference);
      expect(done?.effectiveAt).toBeGreaterThanOrEqual(began);
      expect(done?.effectiveAt).toBeLessThanOrEqual(bench.now());
      // Its own words, whole, are the evidence kept.
      expect(raw).toContain(done?.providerReference);
      expect(raw).toContain(done?.code);
    });

    it("answers a refusal as final, with no money moved", async () => {
      for (const kind of ["collection", "payout"] as const) {
        const reference = newReference();
        await bench.act(kind, reference, "refuse");
        const instruction = { reference, amount: 4_000, merchant };
        await (kind === "collection"
          ? adapter.startCollection(instruction)
          : adapter.submitPayout({ ...instruction, account: newReference() }));
        await bench.settle();
        const found = await look[kind](reference);
        expect(found.movements, kind).toMatchObject([{ kind, status: "failed" }]);
      }
    });

    it("moves money once, however often it's asked with one reference (T41)", async () => {
      const debit = await paid(20_000);
      const account = newReference();
      const ask = {
        collection: (reference: string, amount: number, to: string) =>
          adapter.startCollection({ reference, amount, merchant: to }),
        refund: (reference: string, amount: number, to: string) =>
          adapter.requestRefund({ reference, amount, merchant: to, collection: debit.providerReference }),
        payout: (reference: string, amount: number, to: string) =>
          adapter.submitPayout({ reference, amount, merchant: to, account }),
      };
      for (const kind of ["collection", "refund", "payout"] as const) {
        const reference = newReference();
        // Two at once, then a third once it's done.
        const [first, second] = await Promise.all([
          ask[kind](reference, 3_000, merchant),
          ask[kind](reference, 3_000, merchant),
        ]);
        await bench.settle();
        const third = await ask[kind](reference, 3_000, merchant);
        const found = await look[kind](reference);
        const mine = found.movements.map((movement) => movement.providerReference);
        expect(mine, kind).toHaveLength(1);
        for (const answer of [first, second, third])
          expect(answer.movements.map((movement) => movement.providerReference)).toEqual(mine);
        expect(found.movements).toMatchObject([{ kind, status: "confirmed", amount: 3_000 }]);

        // Another amount or another shop under the same reference is refused, and changes nothing.
        await expect(ask[kind](reference, 3_001, merchant), kind).rejects.toThrow(PartnerReferenceReused);
        await expect(ask[kind](reference, 3_000, bench.merchants[1]), kind).rejects.toThrow(PartnerReferenceReused);
        expect((await look[kind](reference)).movements).toEqual(found.movements);
      }
    });

    it("says whether an account is in a name, however often it's asked, and moves no money (FQ129)", async () => {
      const { right, wrong } = bench.accounts;
      expect(adapter.payoutNetworks.map(({ id }) => id)).toEqual(
        expect.arrayContaining([right.network, wrong.network]),
      );
      for (const [account, status] of [
        [right, "verified"],
        [wrong, "refused"],
      ] as const) {
        const question = { ...account, reference: newReference(), merchant };
        await adapter.checkAccount(question);
        await bench.settle();
        const answer = await adapter.checkAccount(question);
        expect(answer).toMatchObject({ status });
        expect(await adapter.checkAccount(question)).toEqual(answer);
        // Nothing it answers may repeat the number or the name: what's kept of it would (T13).
        expect(JSON.stringify(answer)).not.toContain(account.phone.slice(-8));
        expect(JSON.stringify(answer)).not.toContain(account.holderName);
        expect((await adapter.lookupPayout(question.reference)).movements).toEqual([]);
      }
    });

    it("says the most it pays at once on each network, and moves nothing above it, whatever the account (FQ21)", async () => {
      const { right } = bench.accounts;
      for (const { id, mostXof } of adapter.payoutNetworks)
        expect([id, mostXof === null || (Number.isSafeInteger(mostXof) && mostXof > 0)]).toEqual([id, true]);
      const most = adapter.payoutNetworks.find(({ id }) => id === right.network)?.mostXof ?? null;
      // One that names none has nothing to keep to, until its contract does.
      if (most === null) return;
      const account = newReference();
      await adapter.checkAccount({ ...right, reference: account, merchant });
      await bench.settle();
      const [whole, above] = [newReference(), newReference()];
      await adapter.submitPayout({ reference: whole, amount: most, merchant, account });
      const { declined } = await adapter.submitPayout({ reference: above, amount: most + 1, merchant, account });
      await bench.settle();
      expect((await adapter.lookupPayout(whole)).movements).toMatchObject([{ status: "confirmed", amount: most }]);
      // Refused as a movement of its own, or turned down with none made, and never because of the account.
      const [refused] = (await adapter.lookupPayout(above)).movements;
      expect(["failed", undefined]).toContain(refused?.status);
      const code = refused?.code ?? declined;
      expect(code).not.toBeNull();
      expect(adapter.refusesAccount(code ?? "")).toBe(false);
    });

    it("says it never had an instruction it never had", async () => {
      for (const kind of ["collection", "refund", "payout"] as const)
        expect((await look[kind](newReference())).movements, kind).toEqual([]);
    });

    it("keeps each kind's references apart", async () => {
      const debit = await paid(5_000);
      expect((await adapter.lookupRefund(debit.reference ?? "")).movements).toEqual([]);
      expect((await adapter.lookupPayout(debit.reference ?? "")).movements).toEqual([]);
    });

    it("gives no answer rather than a guess, and has the truth when asked again (T35)", async () => {
      const debit = await paid(6_000);
      const reference = newReference();
      await bench.act("collection", reference, "say nothing");
      await expect(adapter.startCollection({ reference, amount: 6_000, merchant })).rejects.toThrow(PartnerUnreachable);
      await expect(adapter.lookupCollection(reference)).rejects.toThrow(PartnerUnreachable);
      const back = newReference();
      await bench.act("refund", back, "say nothing");
      const refund = { reference: back, amount: 6_000, merchant, collection: debit.providerReference };
      await expect(adapter.requestRefund(refund)).rejects.toThrow(PartnerUnreachable);
      await bench.settle();
      expect((await adapter.lookupCollection(reference)).movements).toMatchObject([{ status: "confirmed" }]);
      expect((await adapter.lookupRefund(back)).movements).toMatchObject([{ status: "confirmed", amount: 6_000 }]);
    });

    it("gives back no more than it debited (T40)", async () => {
      const debit = await paid(10_000);
      const give = async (amount: number) => {
        const reference = newReference();
        await adapter.requestRefund({ reference, amount, merchant, collection: debit.providerReference });
        return reference;
      };
      const [part, rest] = [await give(4_000), await give(6_000)];
      const [beyond, more] = [await give(1), await give(10_000)];
      await bench.settle();
      const status = async (reference: string) => (await adapter.lookupRefund(reference)).movements[0]?.status;
      expect([await status(part), await status(rest)]).toEqual(["confirmed", "confirmed"]);
      // Refused as a movement of its own, or turned down with none made.
      for (const reference of [beyond, more]) expect(["failed", undefined]).toContain(await status(reference));
      // What it debited, it still says it debited.
      expect((await adapter.lookupCollection(debit.reference ?? "")).movements).toMatchObject([
        { status: "confirmed", amount: 10_000 },
      ]);
    });

    it("sends a signed message that says what a question would, or what to ask about", async () => {
      const debit = await paid(7_000);
      const reference = debit.reference ?? "";
      const sent = await bench.messagesOf(reference);
      expect(sent.length).toBeGreaterThan(0);
      for (const delivery of sent) {
        const event = adapter.readEvent(delivery, bench.now());
        if (typeof event === "string") throw new Error(`refused for its ${event}`);
        expect(event.id).toMatch(/\S/u);
        expect(event.about).toEqual({ kind: "collection", reference });
        if (event.movement?.status === "confirmed") expect(event.movement).toEqual(debit);
        expect(event.raw).toBe(Buffer.from(delivery.body).toString("utf8"));
        expect(adapter.readEvent(delivery, bench.now())).toEqual(event);
      }
    });

    it("refuses a message it didn't sign, one changed on the way and one from another time (T34)", async () => {
      const debit = await paid(7_500);
      const [delivery] = await bench.messagesOf(debit.reference ?? "");
      if (delivery === undefined) throw new Error("no message came");
      const now = bench.now();
      const text = Buffer.from(delivery.body).toString("utf8");
      // One of its letters or figures, wherever it is.
      const changed = text.replace(/[0-9A-Za-z](?=[^0-9A-Za-z]*$)/u, (last) => (last === "9" ? "8" : "9"));
      expect(changed).not.toBe(text);
      expect(adapter.readEvent({ ...delivery, body: Buffer.from(changed) }, now)).toBe("signature");
      expect(adapter.readEvent({ ...delivery, body: Buffer.from(`${text} `) }, now)).toBe("signature");
      expect(adapter.readEvent({ ...delivery, headers: {} }, now)).toBe("signature");
      const doubled = Object.fromEntries(
        Object.entries(delivery.headers).map(([key, value]) => [key, [String(value), String(value)]]),
      );
      expect(adapter.readEvent({ ...delivery, headers: doubled }, now)).toBe("signature");
      const day = 86_400_000_000n;
      expect(adapter.readEvent(delivery, now + day)).toBe("time");
      expect(adapter.readEvent(delivery, now - day)).toBe("time");
    });

    it("closes a day with every movement of money in it, and balances that add up (T43)", async () => {
      const debit = await paid(9_000);
      const give = newReference();
      await adapter.requestRefund({ reference: give, amount: 2_000, merchant, collection: debit.providerReference });
      const pay = newReference();
      await adapter.submitPayout({ reference: pay, amount: 1_500, merchant, account: newReference() });
      const refused = newReference();
      await bench.act("collection", refused, "refuse");
      await adapter.startCollection({ reference: refused, amount: 8_000, merchant });
      await bench.settle();
      const day = await bench.endDay();
      const statement = await adapter.statement(day);
      if (statement === null) throw new Error(`the day ${day} isn't closed`);
      const lineOf = (reference: string | null) => statement.lines.filter((line) => line.reference === reference);
      expect(lineOf(debit.reference)).toMatchObject([
        { kind: "collection", direction: "in", amount: 9_000, providerReference: debit.providerReference, merchant },
      ]);
      expect(lineOf(give)).toMatchObject([{ kind: "refund", direction: "out", amount: 2_000 }]);
      expect(lineOf(pay)).toMatchObject([{ kind: "payout", direction: "out", amount: 1_500, merchant }]);
      expect(lineOf(refused)).toEqual([]);
      expect(statement.day).toBe(day);
      // Whole: each line on its day and going its kind's way, and the balances made of them (`statementOf`).
      expect(statementOf(statement)).toBe(statement);
      expect(statement.raw).toContain(debit.providerReference);
      // The day after isn't over.
      const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      expect(await adapter.statement(next)).toBeNull();
    });
  });
}
