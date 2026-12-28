// The script `money` and `dev`'s simulated partner (ADR-009, ADR-076; T13, T32, T36, T44, T56;
// docs/plans/stage-4-money-script.md section 5): what the script plays, what it refuses, that what it prints names nobody,
// and the partner's messages, which reach our public route over HTTP as a real partner's would.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { actsOf, MoneyScriptError, playMoney } from "@monbro/api";
import {
  devPartner,
  fakeClock,
  OUTCOME_NAMES,
  payoutKeys,
  routeOf,
  runSender,
  sealNumber,
  SIGNATURE_HEADER,
  signedAt,
  simulatedPagesPresent,
  simulatedPartnerPresent,
} from "@monbro/api/testing";
import { runScript } from "@monbro/ops";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql, databaseUrl, DEV_CLOCK_SQL, ROOT } from "../database.ts";
import { AT, branch, variant } from "../db/pack-rows.ts";
import { randomId } from "../random.ts";
import { removeOrders } from "./orders.ts";
import { HOUR, paymentWorld, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { nextDay, onlyDifference } from "./statement-world.ts";

const sql = appSql(8);
beforeEach(() => newBooks(sql));
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await sql`DELETE FROM app.user_phone WHERE user_id IN (SELECT user_id FROM app.paid_order)`;
  await removeOrders(sql);
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});
const trial = trialOn(sql);

/** An account of a shop's, as its owner's change leaves it: its number sealed under `pickupKey`, and its job due. */
async function accountToCheck(merchant: string, pickupKey: Buffer): Promise<string> {
  const [account, name] = [randomId("pac"), randomId("vnm")];
  const sealed = sealNumber(payoutKeys(pickupKey), account, "+22670000012");
  await sql.begin(async (tx) => {
    await tx`
      INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, version, created_at, updated_at)
      VALUES (${randomId("ver")}, ${merchant}, 'approved', '{}', '[]'::jsonb, 1, ${AT}, ${AT})`;
    await tx`
      INSERT INTO app.verified_name (id, merchant_id, holder, name, recorded_at)
      VALUES (${name}, ${merchant}, 'shop', 'Maison Awa', ${AT})`;
    await tx`
      INSERT INTO app.payout_account (id, merchant_id, provider, environment, simulated, network_id, network,
                                      number_suffix, number_sealed, holder, verified_name_id, state, given_at, given_by,
                                      version)
      VALUES (${account}, ${merchant}, 'simulated', 'simulation', true, 'reseau_a', 'Réseau A', '12', ${sealed}, 'shop',
              ${name}, 'checking', ${AT}, 'usr_owner', 1)`;
    await tx`
      INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
      VALUES (${randomId("job")}, 'payout_account.check', ${account}, 'queued', 0, 0, 0, ${AT}, ${AT}, ${AT})`;
  });
  return account;
}

/** What the acts of a test are about: a test number that has an account, a shop's branch and a published product. */
async function stage(world: PaymentWorld) {
  const phone = `+2267${String(randomBytes(4).readUInt32BE() % 10_000_000).padStart(7, "0")}`;
  const buyer = randomId("usr");
  const { branchId, publicId, merchant, product } = await sql.begin(async (tx) => {
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${buyer}, 1, ${AT}, ${AT})`;
    await tx`INSERT INTO app.user_phone (user_id, phone_e164, verified_at) VALUES (${buyer}, ${phone}, ${AT})`;
    const { id, merchant } = await branch(tx);
    const [row] = await tx<{ public_id: string }[]>`SELECT public_id FROM app.branch WHERE id = ${id}`;
    return { branchId: id, publicId: row?.public_id ?? "", merchant, product: await variant(tx) };
  });
  const said: string[] = [];
  const names = [phone, phone.slice(4), buyer, branchId, publicId, merchant, "Maison Awa", product];
  /** Plays `text`; whatever it says, a refusal's words included, names nobody (T13). */
  const play = async (text: string) => {
    const refused = await playMoney(
      {
        ...{ sql, clock: world.clock, plays: world.plays },
        pause: () => Promise.resolve(),
        numberAt: (position) => {
          if (position !== "1") throw new MoneyScriptError("buyer= takes a place");
          return phone;
        },
      },
      actsOf(text),
      (line) => said.push(line),
    ).then(
      () => undefined,
      (error: unknown) => (error instanceof Error ? error : new Error(String(error))),
    );
    const all = [...said, ...(refused === undefined ? [] : [refused.message])].join("\n");
    for (const name of names) if (all.includes(name)) throw new Error(`the script named ${name}`);
    if (refused !== undefined) throw refused;
  };
  return {
    ...{ phone, buyer, publicId, merchant, product, said, play },
    open: `open; buyer=1; branch=${publicId}; product=${product}; maximum=15000`,
    /** The last order made here, as `app.paid_order` holds it. */
    async order() {
      const [row] = await sql<{ id: string; reference: string }[]>`
        SELECT id, reference FROM app.paid_order WHERE user_id = ${buyer} ORDER BY opened_at DESC, id DESC LIMIT 1`;
      if (row === undefined) throw new Error("the script made no order");
      return row;
    },
  };
}

/** Our books and the partner's, whole: what a refused act must leave as it was. */
const everything = async () => {
  const [row] = await sql<[{ all: unknown }]>`
    SELECT jsonb_build_object(
      'orders', (SELECT jsonb_agg(o ORDER BY o.id) FROM app.paid_order o),
      'payments', (SELECT jsonb_agg(p ORDER BY p.id) FROM app.payment p),
      'journal', (SELECT jsonb_agg(l ORDER BY l.entry_id, l.account, l.side) FROM app.journal_line l),
      'steps', (SELECT jsonb_agg(e ORDER BY e.payment_id, e.seq) FROM app.payment_event e),
      'refunds', (SELECT jsonb_agg(r ORDER BY r.id) FROM app.refund r),
      'heard', (SELECT jsonb_agg(m ORDER BY m.id) FROM app.partner_message m),
      'said', (SELECT jsonb_agg(m ORDER BY m.id) FROM app.simulated_message m),
      'theirs', (SELECT jsonb_agg(m ORDER BY m.provider_reference) FROM app.simulated_movement m),
      'plays', (SELECT jsonb_agg(m ORDER BY m::text) FROM app.simulated_play m),
      'wrong', (SELECT jsonb_agg(m ORDER BY m::text) FROM app.simulated_misstatement m),
      'jobs', (SELECT jsonb_agg(j ORDER BY j.id) FROM app.job j)) AS all`;
  return row.all;
};

/** Looks again until `look` answers something, for what goes on outside the test's clock. */
async function until<T>(look: () => T | undefined | Promise<T | undefined>): Promise<T> {
  for (let tries = 0; tries < 1_500; tries += 1) {
    const found = await look();
    if (found !== undefined && found !== false) return found;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("it never came");
}

describe("what the script reads", () => {
  it("takes acts and details in any order, and spaces around them", () => {
    expect(actsOf("  pay ;outcome=success;  order=CMD-1 | show")).toEqual([
      {
        name: "pay",
        given: new Map([
          ["outcome", "success"],
          ["order", "CMD-1"],
        ]),
      },
      { name: "show", given: new Map() },
    ]);
  });

  it("refuses the whole of a text with one wrong word in it, by its place, without saying it back (T13)", () => {
    const typed = "+22670123456";
    for (const [text, why] of [
      ["", /^act 1 isn't one of open, pay, /u],
      [`show | ${typed}`, /^act 2 isn't one of /u],
      ["constructor", /^act 1 isn't one of /u],
      [`pay; buyer=${typed}`, /^act 1, pay, takes order=…, outcome=…, refund=…, and its detail 1 is none of them$/u],
      [`pay; order=CMD-1; ${typed}`, /its detail 2 is none of them$/u],
      ["pay; order=", /its detail 1 is none of them$/u],
      [`pay; order=${"X".repeat(101)}`, /its detail 1 is none of them$/u],
      [`show; order=${typed}; order=${typed}`, /^act 1, show, has order twice$/u],
    ] as const) {
      const refused = (() => {
        try {
          actsOf(text);
        } catch (error) {
          return error;
        }
        return undefined;
      })();
      expect(refused, text).toBeInstanceOf(MoneyScriptError);
      expect((refused as Error).message, text).toMatch(why);
      expect((refused as Error).message, text).not.toContain(typed);
    }
  });
});

describe("what it plays, on made-up money", () => {
  it(
    "opens an order, starts its payment, and after the partner's word gives its price, hands it over and has it taken back",
    trial(async (world) => {
      const at = await stage(world);
      await at.play(`${at.open} | pay; outcome=success | show`);
      const { id, reference } = await at.order();
      const { reference: paid } = await world.payment(id);
      expect(at.said.splice(0)).toEqual([
        `open: made the order ${reference}, 15000 F CFA to pay now of 15000 at most`,
        `pay: started the payment ${paid} of ${reference}; the partner will answer: success`,
        `show: ${reference}: open`,
        `show: ${reference}: payment ${paid} pending`,
      ]);
      // The script wrote no debit and called nobody: the worker does, and the partner's word confirms (T34).
      expect(world.asked).toEqual([]);
      expect(await world.payment(id)).toMatchObject({ state: "pending", debit: null, taken: null });
      await world.pass(20 * SECOND);
      expect(world.asked).toContain(`start ${paid}`);
      // An order's reference is read however it was typed.
      await at.play(
        `show; order=${reference.toLowerCase()} | price; order=${reference}; amount=12000 | show; order=${reference}`,
      );
      const { debit } = await world.payment(id);
      const refund = async () => (await world.refunds(debit ?? ""))[0]?.reference ?? "";
      expect(at.said.splice(0)).toEqual([
        `show: ${reference}: open`,
        `show: ${reference}: payment ${paid} confirmed, 15000 F CFA taken, pays the order`,
        `price: ${reference} succeeded at 12000 F CFA`,
        `show: ${reference}: successful, at 12000 F CFA`,
        `show: ${reference}: payment ${paid} confirmed, 15000 F CFA taken, pays the order, 3000 F CFA owed back`,
        `show: ${reference}: refund ${await refund()} due, 3000 F CFA, price_difference`,
      ]);
      // The script sent nothing: the worker does.
      expect(world.askedBack).toEqual([]);
      await world.pass(20 * SECOND);
      await at.play(`hand-over; order=${reference} | show; order=${reference}`);
      expect(at.said.splice(0)).toEqual([
        `hand-over: ${reference} is handed over`,
        `show: ${reference}: successful, at 12000 F CFA, handed over`,
        `show: ${reference}: payment ${paid} confirmed, 15000 F CFA taken, pays the order`,
        `show: ${reference}: refund ${await refund()} confirmed, 3000 F CFA, price_difference`,
      ]);
      await at.play(`take-back; payment=${paid}`);
      expect(at.said.splice(0)).toEqual([`take-back: the partner took back ${paid}, and will say so`]);
      expect((await world.payment(id)).state).toBe("confirmed");
      await world.pass(HOUR);
      // They have all their money again, so nothing is owed any more.
      await at.play(`show; order=${reference}`);
      expect(at.said).toEqual([
        `show: ${reference}: successful, at 12000 F CFA, handed over`,
        `show: ${reference}: payment ${paid} reversed, taken_back, 15000 F CFA taken, pays the order`,
        `show: ${reference}: refund ${await refund()} confirmed, 3000 F CFA, price_difference`,
      ]);
    }),
  );

  it(
    "has the partner's statement give a payment another sum, until that statement comes (F13)",
    trial(async (world) => {
      const at = await stage(world);
      await at.play(`${at.open} | pay`);
      const { id } = await at.order();
      const { reference: paid } = await world.payment(id);
      await expect(at.play(`misstate; payment=${paid}; amount=14000`)).rejects.toThrow(
        /^misstate: the partner knows no payment of that reference$/u,
      );
      await world.pass(20 * SECOND);
      at.said.length = 0;
      const refuses = async (payment: string, amount: number, why: string) => {
        const before = await everything();
        await expect(at.play(`misstate; payment=${payment}; amount=${String(amount)}`)).rejects.toThrow(
          new MoneyScriptError(`misstate: ${why}`),
        );
        expect(await everything()).toEqual(before);
      };
      await refuses(paid, 15_000, "that's the sum it took: give another");
      await at.play(`misstate; payment=${paid.toLowerCase()}; amount=14000`);
      expect(at.said).toEqual([`misstate: the partner's statement will have 14000 F CFA for ${paid}`]);
      await refuses(paid, 13_000, "its statement already has a wrong sum for it");
      await at.play(`${at.open} | pay`);
      const { reference: next } = await world.payment((await at.order()).id);
      await nextDay(world);
      expect(await onlyDifference(world)).toMatchObject({ kind: "amount", ours: 15_000, theirs: 14_000 });
      await refuses(next, 13_000, "only on the day of the payment, before its statement");
    }),
  );

  it(
    "takes a deposit, whose order may end at no less than it, and what an order that ends owes back",
    trial(async (world) => {
      const at = await stage(world);
      await at.play(`${at.open}; deposit=3000; condition=used | pay`);
      const { id, reference } = await at.order();
      const [order] = await sql<{ condition: string; payment_model: string; source: string }[]>`
        SELECT condition, payment_model, source FROM app.paid_order WHERE id = ${id}`;
      expect(order).toEqual({ condition: "used", payment_model: "deposit", source: "simulation" });
      expect(at.said.splice(0)[0]).toBe(`open: made the order ${reference}, 3000 F CFA to pay now of 15000 at most`);
      await world.pass(20 * SECOND);
      for (const amount of ["2999", "15001"])
        await expect(at.play(`price; order=${reference}; amount=${amount}`)).rejects.toThrow(
          /^price: it's from 3000 to 15000 F CFA, as the buyer accepted$/u,
        );
      await at.play(`end; order=${reference}; because=minimum_not_met | show; order=${reference}`);
      const { reference: paid } = await world.payment(id);
      expect(at.said).toEqual([
        `end: ${reference} ended, minimum_not_met`,
        expect.stringMatching(new RegExp(`^show: ${reference}: [a-z_]+, minimum_not_met$`, "u")),
        `show: ${reference}: payment ${paid} confirmed, 3000 F CFA taken, pays the order, 3000 F CFA owed back`,
        expect.stringMatching(new RegExp(`^show: ${reference}: refund \\S{9} due, 3000 F CFA, minimum_not_met$`, "u")),
      ]);
    }),
  );

  it(
    "has the partner refuse the refund a payment will owe, and that refund alone",
    trial(async (world) => {
      const at = await stage(world);
      await at.play(`${at.open} | pay; refund=refused`);
      const { id, reference } = await at.order();
      expect(at.said.splice(0)[1]).toMatch(/; the partner will answer: success, then to its refund: refused$/u);
      await world.pass(20 * SECOND);
      await at.play(`price; order=${reference}; amount=12000`);
      await world.pass(HOUR);
      await at.play(`end; order=${reference}; because=not_supplied`);
      await world.pass(HOUR);
      at.said.splice(0);
      await at.play(`show; order=${reference}`);
      const refunds = await world.refunds((await world.payment(id)).debit ?? "");
      expect(at.said.slice(2)).toEqual([
        `show: ${reference}: refund ${refunds[0]?.reference ?? ""} exception, refused, 3000 F CFA, price_difference`,
        `show: ${reference}: refund ${refunds[1]?.reference ?? ""} confirmed, 12000 F CFA, not_supplied`,
      ]);
    }),
  );

  it(
    "starts no second payment of an order, and says which one waits",
    trial(async (world) => {
      const at = await stage(world);
      await at.play(`${at.open} | pay; outcome=never_received | pay; outcome=success`);
      const { id, reference } = await at.order();
      const { reference: paid } = await world.payment(id);
      expect(at.said[2]).toBe(
        `pay: ${reference} already has the payment ${paid}, not settled yet; nothing was started`,
      );
      expect(await sql`SELECT outcome FROM app.simulated_play WHERE subject = ${paid}`).toEqual([
        { outcome: "never_received" },
      ]);
    }),
  );

  it(
    "has the partner answer in each of its ways",
    trial(async (world) => {
      const at = await stage(world);
      const ways = OUTCOME_NAMES.filter((outcome) => outcome !== "account_closed");
      for (const outcome of ways) await at.play(`${at.open} | pay; outcome=${outcome}`);
      const rows = await sql<{ outcome: string }[]>`
        SELECT s.outcome FROM app.paid_order o JOIN app.payment p ON p.order_id = o.id
        JOIN app.simulated_play s ON s.subject = p.reference WHERE o.user_id = ${at.buyer} ORDER BY p.started_at, p.id`;
      expect(rows.map(({ outcome }) => outcome).sort()).toEqual([...ways].sort());
    }),
  );

  it(
    "has the partner answer a shop's next payout in one of its ways",
    trial(async (world) => {
      const at = await stage(world);
      await at.play(`payout; branch=${at.publicId}; outcome=account_closed`);
      expect(at.said).toEqual(["payout: the partner will answer the shop's next payout: account_closed"]);
      const [shop] = await sql<
        { id: string }[]
      >`SELECT merchant_id AS id FROM app.branch WHERE public_id = ${at.publicId}`;
      expect(
        await sql`SELECT kind, outcome, used_by FROM app.simulated_play WHERE subject = ${shop?.id ?? ""}`,
      ).toEqual([{ kind: "payout", outcome: "account_closed", used_by: null }]);
    }),
  );

  it(
    "has the partner debit what nobody asked for, for the shop's own account",
    trial(async (world) => {
      const at = await stage(world);
      await at.play(`debit; branch=${at.publicId}; amount=700`);
      expect(at.said).toEqual(["debit: the partner debited 700 F CFA that nobody asked for, and will say so"]);
      await world.pass(HOUR);
      expect(await world.payments(null)).toMatchObject([{ state: "to_verify", taken: 700, pays: false }]);
    }),
  );

  it(
    "refuses what can't be done, and changes nothing",
    trial(async (world) => {
      const at = await stage(world);
      await at.play(`${at.open} | pay; outcome=success`);
      const { id, reference } = await at.order();
      const { reference: paid } = await world.payment(id);
      const archived = await sql.begin(variant);
      await sql`UPDATE app.catalog_entry SET archived_at = updated_at WHERE id = ${archived}`;
      const before = await everything();
      const unknown = "+22670999999";
      for (const [text, why] of [
        [`open; branch=${at.publicId}; product=${at.product}; maximum=15000`, "open needs buyer=…"],
        [at.open.replace("buyer=1", "buyer=2"), "buyer= takes a place"],
        [at.open.replace(at.publicId, "Maison Awa"), "open: no branch has that public id"],
        [at.open.replace(at.product, unknown), "open: no published product has that id"],
        [at.open.replace(at.product, archived), "open: no published product has that id"],
        [at.open.replace("15000", "15000.5"), "open: maximum is whole francs, such as 15000, 1000000000 at most"],
        [at.open.replace("15000", "1000000001"), "open: maximum is whole francs, such as 15000, 1000000000 at most"],
        [at.open.replace("15000", "0"), "open: maximum is whole francs, such as 15000, 1000000000 at most"],
        [`${at.open}; deposit=15001`, "open: the deposit is more than the highest price"],
        [`${at.open}; condition=neuf`, "open: condition is one of new, used"],
        ["pay; outcome=success", "pay needs order=…, or an open before it"],
        [`pay; order=${unknown}`, "pay: no order has that reference"],
        [`pay; order=${reference}; outcome=${unknown}`, /^pay: outcome is one of success, (?!.*account_closed)/u],
        [`pay; order=${reference}; refund=debited_twice`, /^pay: refund is one of success, (?!.*debited_twice)/u],
        [`payout; branch=${at.publicId}`, /^payout: outcome is one of success, (?!.*debited_twice)/u],
        [`payout; branch=${unknown}; outcome=refused`, "payout: no branch has that public id"],
        [`price; order=${reference}`, "price needs amount=…"],
        [`price; order=${reference}; amount=12000`, `price: ${reference} isn't open and paid, so it takes no price`],
        [`end; order=${reference}`, /^end: because is one of minimum_not_met, /u],
        [`hand-over; order=${reference}`, `hand-over: ${reference} has nothing to hand over`],
        [`take-back; payment=${paid}`, "take-back: the partner knows no payment of that reference"],
        [`take-back; payment=${unknown}`, "take-back: the partner knows no payment of that reference"],
        [`debit; branch=${unknown}; amount=700`, "debit: no branch has that public id"],
        [
          `debit; branch=${at.publicId}; amount=-700`,
          "debit: amount is whole francs, such as 15000, 1000000000 at most",
        ],
        // The first act that can't be done stops the rest.
        [`show; order=${unknown} | ${at.open}`, "show: no order has that reference"],
      ] as const) {
        const refused = await at.play(text).then(
          () => undefined,
          (error: unknown) => error,
        );
        expect(refused, text).toBeInstanceOf(MoneyScriptError);
        const { message } = refused as Error;
        if (typeof why === "string") expect(message, text).toBe(why);
        else expect(message, text).toMatch(why);
        expect(message, text).not.toContain(unknown);
        expect(await everything(), text).toEqual(before);
      }
      // A payment the partner refused, or already took back, isn't taken back.
      await world.pass(20 * SECOND);
      await at.play(`take-back; payment=${paid}`);
      await expect(at.play(`take-back; payment=${paid}`)).rejects.toThrow(
        /^take-back: only a payment it confirmed can be taken back, once$/u,
      );
      await world.pass(HOUR);
      // Any other error of its is ours to look at, not the operator's words.
      const broken = new Error("something else");
      await expect(
        playMoney(
          {
            ...{ sql, clock: world.clock, numberAt: () => at.phone, pause: () => Promise.resolve() },
            plays: { ...world.plays, takeBack: () => Promise.reject(broken) },
          },
          actsOf(`take-back; payment=${paid}`),
          () => undefined,
        ),
      ).rejects.toBe(broken);
    }),
  );
});

describe("the script, through the ops tool's own entry, on a database with dev's clock", () => {
  /** `ops money` with these arguments, on this Postgres in the pooler's place; what it said. */
  async function ops(phone: string, ...args: string[]): Promise<string[]> {
    const said: string[] = [];
    await runScript("money", {
      env: {
        DATABASE_ADMIN_URL:
          "postgresql://postgres.abcdefghijklmnopqrst:not-used@aws-1-eu-west-3.pooler.supabase.com:5432/postgres",
        DATABASE_APP_PASSWORD: "abcdef-ghijkl-mnopqr",
        SUPABASE_PROJECT_REF: "abcdefghijklmnopqrst",
        DEV_TEST_CODES: `${phone}:123456`,
      },
      ...{ args, repo: ROOT, spawn: () => Promise.reject(new Error("it runs no program")), fetch },
      connect: () => appSql(4),
      random: () => Buffer.alloc(0),
      say: (line) => said.push(line),
      hold: () => undefined,
    });
    return said;
  }
  beforeAll(async () => {
    await sql.unsafe(await readFile(DEV_CLOCK_SQL, "utf8"));
  });
  // The test database is `prod`'s: what follows this file finds no dev clock.
  afterAll(async () => {
    await sql`DROP TABLE app.dev_clock`;
    await sql`DROP FUNCTION app.dev_clock_forward()`;
  });

  it(
    "makes the partner's books at its first run, and keeps them at the next",
    trial(async (world) => {
      const at = await stage(world);
      await dropBooks(sql);
      expect(await ops(at.phone)).toEqual(["money: made the simulated partner's books"]);
      const said = await ops(at.phone, "--play", `${at.open} | show`);
      const { reference } = await at.order();
      expect(said).toEqual([
        "money: the simulated partner's books are there",
        `money: open: made the order ${reference}, 15000 F CFA to pay now of 15000 at most`,
        `money: show: ${reference}: open`,
      ]);
      // Books made before the partner had pages of its own get them, and lose nothing.
      await sql`DROP TABLE app.simulated_page`;
      await sql`DROP FUNCTION app.simulated_page_kept()`;
      expect(await simulatedPagesPresent(sql)).toBe(false);
      expect(await ops(at.phone)).toEqual([
        "money: the simulated partner's books are there",
        "money: made its pages, which they lacked",
      ]);
      expect(await simulatedPagesPresent(sql)).toBe(true);
      await expect(ops(at.phone, "--play", at.open.replace("buyer=1", "buyer=2"))).rejects.toThrow(
        /^money: DEV_TEST_CODES lists 1 numbers, not 2$/u,
      );
      await expect(ops(at.phone, "--play", "pay")).rejects.toThrow(/^money: pay needs order=…, or an open before it$/u);
    }),
  );

  it(
    "does nothing while the schema is open to someone else, and leaves no books behind (T15)",
    trial(async (world) => {
      const at = await stage(world);
      const open = /^money: the schema app isn't closed \(T15\), so nothing is changed: /u;
      await sql`GRANT USAGE ON SCHEMA app TO PUBLIC`;
      try {
        await expect(ops(at.phone, "--play", at.open)).rejects.toThrow(open);
        await dropBooks(sql);
        await expect(ops(at.phone)).rejects.toThrow(open);
        expect(await simulatedPartnerPresent("dev", sql)).toBe(false);
      } finally {
        await sql`REVOKE USAGE ON SCHEMA app FROM PUBLIC`;
        await newBooks(sql);
      }
      expect(await sql`SELECT 1 FROM app.paid_order WHERE user_id = ${at.buyer}`).toHaveLength(0);
    }),
  );

  it(
    "says of a database error its code alone, never its words, which quote a row (T13)",
    trial(async (world) => {
      const at = await stage(world);
      await sql`ALTER TABLE app.paid_order ADD CONSTRAINT a_test_refuses CHECK (maximum_xof <> 4321) NOT VALID`;
      try {
        const refused = await ops(at.phone, "--play", at.open.replace("15000", "4321")).then(
          () => "",
          (error: unknown) => String(error),
        );
        expect(refused).toMatch(
          /money: failed \(SQLSTATE 23514, constraint a_test_refuses\b[^)]*\); look at the order \(show\)/u,
        );
        for (const word of [at.buyer, at.product, "4321", "Failing row"]) expect(refused).not.toContain(word);
      } finally {
        await sql`ALTER TABLE app.paid_order DROP CONSTRAINT a_test_refuses`;
      }
    }),
  );

  it(
    "reaches the books through the API's process and the worker's, started as on dev",
    { timeout: 40_000 },
    async () => {
      const world = await paymentWorld(sql);
      const at = await stage(world);
      const free = createServer();
      await new Promise<void>((resolve) => free.listen(0, "127.0.0.1", resolve));
      const port = String((free.address() as AddressInfo).port);
      await new Promise((resolve) => free.close(resolve));
      const key = () => randomBytes(32).toString("base64url");
      const env = {
        PATH: process.env["PATH"],
        MONBRO_ENV: "dev",
        DATABASE_URL: databaseUrl(),
        SUPABASE_URL: `https://${"a".repeat(20)}.supabase.co`,
        SUPABASE_SECRET_KEY: `sb_secret_${"not-a-key-".repeat(2)}`,
        SIMULATED_PARTNER_KEY: key(),
        PICKUP_KEY: key(),
      };
      const heard: string[] = [];
      const start = (file: string, more: Record<string, string>) => {
        const child = spawn(process.execPath, [join(ROOT, "services", "api", "src", file)], {
          env: { ...env, ...more },
          stdio: ["ignore", "pipe", "pipe"],
        });
        for (const stream of [child.stdout, child.stderr])
          stream.setEncoding("utf8").on("data", (text: string) => heard.push(text));
        return child;
      };
      const api = start("server.ts", { PORT: port, SESSION_KEY: key(), TOTP_KEY: key() });
      const worker = start("worker.ts", { MONBRO_API_URL: `http://127.0.0.1:${port}` });
      try {
        await ops(at.phone, "--play", `debit; branch=${at.publicId}; amount=700`);
        const payment = await until(async () => (await world.payments(null))[0]).catch((error: unknown) => {
          throw new Error(`${String(error)}: ${heard.join("")}`);
        });
        expect(payment).toMatchObject({ state: "to_verify", taken: 700, pays: false });
        // The worker speaks to the partner too: a payment asked for has the partner's reference.
        await ops(at.phone, "--play", `${at.open} | pay`);
        const { id } = await at.order();
        await until(async () => (await world.payment(id)).theirs ?? undefined);
        // And with the API's own PICKUP_KEY, opens the number of an account the partner is asked about.
        const account = await accountToCheck(at.merchant, Buffer.from(env.PICKUP_KEY, "base64url"));
        await until(async () => {
          const [row] = await sql<{ state: string }[]>`SELECT state FROM app.payout_account WHERE id = ${account}`;
          return row?.state === "verified" ? row : undefined;
        }).catch((error: unknown) => {
          throw new Error(`${String(error)}: ${heard.join("")}`);
        });
        // And the API serves the partner's own page for a place (B18).
        const token = key();
        await sql`
          INSERT INTO app.simulated_page
            (token, provider_reference, reference, merchant, network, amount_xof, outcome, made_at, ends_at)
          VALUES (${token}, 'SIM-PAY-0123456789AB', 'QKZ5-C4GT', 'mer_a', 'reseau_a', 3000, 'success', ${AT}, '2099-01-01T00:00:00Z')`;
        const page = await fetch(`http://127.0.0.1:${port}/simulation/paiement/${token}`);
        expect([page.status, await page.text()]).toEqual([200, expect.stringContaining("QKZ5-C4GT")]);
        for (const secret of [env.SIMULATED_PARTNER_KEY, env.PICKUP_KEY, token])
          expect(heard.join("")).not.toContain(secret);
      } finally {
        const over = [api, worker].map((child) => new Promise((resolve) => child.once("exit", resolve)));
        api.kill("SIGTERM");
        worker.kill("SIGTERM");
        await Promise.all(over);
      }
      // Both stopped by themselves, asked to.
      expect([api.exitCode, worker.exitCode]).toEqual([0, 0]);
    },
  );
});

describe("the partner's messages, over HTTP", () => {
  /** A server that answers each message as `answers` says, in turn, then 204; what it was sent. */
  async function listener(answers: (number | Promise<number>)[] = []) {
    const heard: { path: string; headers: IncomingHttpHeaders; body: Buffer }[] = [];
    const server = createServer((request, response) => {
      const parts: Buffer[] = [];
      request.on("data", (part: Buffer) => parts.push(part));
      request.on("end", () => {
        heard.push({
          path: `${request.method ?? ""} ${request.url ?? ""}`,
          headers: request.headers,
          body: Buffer.concat(parts),
        });
        void Promise.resolve(answers.shift() ?? 204).then((status) => {
          response.writeHead(status, status === 302 ? { location: "/elsewhere" } : {}).end();
        });
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const route = routeOf(`http://127.0.0.1:${String((server.address() as AddressInfo).port)}`);
    return { heard, route, close: () => new Promise((resolve) => server.close(resolve)) };
  }
  /** The sender beside a test, until the test ends. It waits `answerMs` for each answer. */
  async function sending(
    given: Parameters<typeof runSender>[0],
    body: (logs: readonly string[], stop: () => Promise<void>) => Promise<void>,
    answerMs = 300,
  ) {
    const abort = new AbortController();
    const logs: string[] = [];
    const running = runSender(given, abort.signal, {
      ...{ lookEveryMs: 5, laterMs: 20, answerMs },
      log: { write: (line) => void logs.push(line) },
    });
    const stop = () => {
      abort.abort();
      return running;
    };
    try {
      await body(logs, stop);
    } finally {
      await stop();
    }
  }
  const waiting = async () => {
    const [row] = await sql<
      [{ n: number }]
    >`SELECT count(*)::int AS n FROM app.simulated_message WHERE delivered_at IS NULL`;
    return row.n;
  };
  /** A payment that the partner has been asked for and has settled, with its message still to go. */
  async function settled(world: PaymentWorld) {
    const at = await stage(world);
    await at.play(`${at.open} | pay; outcome=success`);
    await world.work();
    world.clock.advance(20 * SECOND + 1);
    return at;
  }

  it(
    "go from dev's worker to our public route, signed with the one key both read, and confirm a payment",
    trial(async (world) => {
      const at = await settled(world);
      const address = await world.app.listen({ host: "127.0.0.1", port: 0 });
      const paying = devPartner(
        "dev",
        { SIMULATED_PARTNER_KEY: world.signingKey.toString("base64url") },
        sql,
        world.clock,
      );
      if (paying === undefined) throw new Error("dev has no partner");
      try {
        const heard = async (logs: readonly string[]) => {
          await until(async () => ((await waiting()) === 0 ? true : undefined));
          await world.work({ partner: paying.partner });
          expect(await world.payment((await at.order()).id)).toMatchObject({ state: "confirmed", taken: 15_000 });
          expect(logs).toEqual([]);
        };
        // The real server answers here, on a machine that may be busy.
        await sending({ sql, theirs: paying.theirs, route: routeOf(address) }, heard, 5_000);
      } finally {
        await world.app.close();
      }
    }),
  );

  it(
    "go again until a 204: a refusal, any other answer and none at all aren't it, and the log says so",
    trial(async (world) => {
      await settled(world);
      const { heard, route, close } = await listener([500, 200, 302, new Promise(() => undefined)]);
      try {
        await sending({ sql, theirs: world.theirs, route }, async (logs) => {
          for (const [tries, wait] of [
            [1, 5],
            [2, 10],
            [3, 20],
            [4, 40],
          ] as const) {
            await until(() => (logs.length === tries ? true : undefined));
            expect([heard.length, await waiting()]).toEqual([tries, 1]);
            world.clock.advance(wait * SECOND + 1);
          }
          await until(async () => ((await waiting()) === 0 ? true : undefined));
          const lines = logs.map((line) => JSON.parse(line) as Record<string, unknown>);
          expect(lines.map(({ msg, error }) => [msg, error])).toEqual([
            ["simulated_message_not_taken", "500"],
            ["simulated_message_not_taken", "200"],
            ["simulated_message_not_taken", "Error"],
            ["simulated_message_not_taken", "TimeoutError"],
          ]);
          expect(lines.every((line) => Object.keys(line).join() === "level,time,msg,error")).toBe(true);
        });
        expect(heard.map(({ path }) => path)).toEqual(Array(5).fill("POST /v1/provider-events/simulated"));
        // The same message each time, signed anew.
        for (const { headers, body } of heard) {
          expect(headers["content-type"]).toBe("application/json");
          expect(body).toEqual(heard[0]?.body);
          expect(signedAt(world.signingKey, String(headers[SIGNATURE_HEADER]), body)).not.toBeNull();
        }
      } finally {
        await close();
      }
      await world.pass(HOUR);
    }),
  );

  it(
    "wait for the partner's books, and go on after an error that says nothing of its words",
    trial(async (world) => {
      const { heard, route, close } = await listener();
      await dropBooks(sql);
      try {
        await sending({ sql, theirs: world.theirs, route }, async (logs) => {
          await new Promise((resolve) => setTimeout(resolve, 60));
          expect(logs).toEqual([]);
          await newBooks(sql);
          await settled(world);
          await until(() => (heard.length === 1 ? true : undefined));
          await until(async () => ((await waiting()) === 0 ? true : undefined));
          await sql`ALTER TABLE app.simulated_message RENAME TO simulated_message_away`;
          await until(() => (logs.length > 0 ? true : undefined));
          await sql`ALTER TABLE app.simulated_message_away RENAME TO simulated_message`;
          const line = JSON.parse(logs[0] ?? "") as Record<string, unknown>;
          expect(line).toEqual({
            level: 50,
            time: expect.any(Number) as number,
            msg: "simulated_partner_failed",
            error: "PostgresError:42P01",
          });
          await settled(world);
          await until(() => (heard.length === 2 ? true : undefined));
          await until(async () => ((await waiting()) === 0 ? true : undefined));
        });
      } finally {
        await close();
      }
      await world.pass(HOUR);
    }),
  );

  it(
    "stop with the worker, once the one in hand is answered, and leave the others",
    trial(async (world) => {
      await settled(world);
      await settled(world);
      let answer: (status: number) => void = () => undefined;
      const { heard, route, close } = await listener([new Promise((resolve) => (answer = resolve))]);
      try {
        await sending({ sql, theirs: world.theirs, route }, async (_, stop) => {
          await until(() => (heard.length === 1 ? true : undefined));
          let over = false;
          const stopped = stop().then(() => (over = true));
          await new Promise((resolve) => setTimeout(resolve, 50));
          expect(over).toBe(false);
          answer(204);
          await stopped;
          expect([heard.length, await waiting()]).toEqual([1, 1]);
        });
      } finally {
        await close();
      }
      await world.pass(HOUR);
    }),
  );

  it(
    "are looked for once a wait, not without end",
    trial(async (world) => {
      let looks = 0;
      const theirs = { ...world.theirs, sendDue: () => Promise.resolve(((looks += 1), 0)) };
      const abort = new AbortController();
      const running = runSender({ sql, theirs, route: "http://127.0.0.1:9" }, abort.signal, { lookEveryMs: 50 });
      await new Promise((resolve) => setTimeout(resolve, 400));
      abort.abort();
      await running;
      expect(looks).toBeGreaterThan(1);
      expect(looks).toBeLessThan(10);
    }),
  );

  it("need an address of ours: HTTPS, or a test's own machine", () => {
    expect(routeOf("https://monbro-api-dev.fly.dev")).toBe(
      "https://monbro-api-dev.fly.dev/v1/provider-events/simulated",
    );
    for (const bad of [
      undefined,
      "",
      "http://monbro-api-dev.fly.dev",
      "https://a.example/v1",
      "ftp://a.example",
      "https://",
    ])
      expect(() => routeOf(bad), bad).toThrow(/^money: MONBRO_API_URL must be the API's address/u);
  });
});

describe("dev's partner", () => {
  it("gives a page for a place, at the API's own address, and none where that isn't HTTPS (B18)", async () => {
    const world = await paymentWorld(sql);
    const asked = async (address: string) => {
      const theirs = devPartner(
        "dev",
        { SIMULATED_PARTNER_KEY: world.signingKey.toString("base64url"), MONBRO_API_URL: address },
        sql,
        world.clock,
      );
      const { epochMicroseconds: now } = await sql.begin((tx) => world.clock.sample(tx));
      const place = { network: "reseau_a", until: now + 300_000_000n };
      const reference = randomId("pay").slice(4, 24);
      return theirs?.partner.startCollection({ reference, amount: 3_000, merchant: "mer_a", place });
    };
    expect((await asked("https://monbro-api-dev.fly.dev"))?.page).toMatch(
      /^https:\/\/monbro-api-dev\.fly\.dev\/simulation\/paiement\/[A-Za-z0-9_-]{43}$/u,
    );
    const none = await asked("http://monbro-api-dev.fly.dev");
    expect(none?.movements).toHaveLength(1);
    expect(none).not.toHaveProperty("page");
  });

  const key = randomBytes(32).toString("base64url");
  const clock = fakeClock("2027-01-04T08:00:00Z");

  it("is there once its key is, on dev and nowhere else (T44)", () => {
    expect(devPartner("dev", {}, sql, clock)).toBeUndefined();
    expect(devPartner("prod", {}, sql, clock)).toBeUndefined();
    expect(devPartner("dev", { SIMULATED_PARTNER_KEY: key }, sql, clock)?.partner).toMatchObject({
      provider: "simulated",
      environment: "simulation",
      simulated: true,
    });
    expect(() => devPartner("prod", { SIMULATED_PARTNER_KEY: key }, sql, clock)).toThrow(
      /^money: prod refuses SIMULATED_PARTNER_KEY/u,
    );
    for (const bad of ["", "short", Buffer.alloc(32).toString("base64url")]) {
      expect(() => devPartner("dev", { SIMULATED_PARTNER_KEY: bad }, sql, clock)).toThrow(/SIMULATED_PARTNER_KEY/u);
    }
  });
});
