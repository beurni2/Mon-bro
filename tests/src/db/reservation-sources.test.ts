// A reservation made at a day's price or a private answer holds the shapes db/migrations/0052_reservation_sources.sql
// gives it, whatever the API sends (ADR-072; spec §9, §14; FQ108, FQ115; T1, T2, T11, T27, T59, T64, T72;
// docs/plans/stage-3-reserve-price.md section 5): it names its one source and no other's, at that source's current
// version and terms, within its 24 hours; an answer's is its own buyer's; new goods, no fee, 5 units at most, one
// held for a buyer, a branch and a pack; it keeps them all; and it's whole at the commit without a request. An
// offer's reservation keeps 0027's rules (./reservations.test.ts). Each test writes its own rows, with random ids,
// in a transaction that is rolled back.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const REQUEST = `req_${"d".repeat(22)}`;
const KEY = "00000000-0000-4000-8000-000000000000";
const PRICE = 14_000;
/** A time `hours` after the price's confirmation and the answer, both at `AT`. */
const at = (hours: number, ms = 0) => new Date(Date.parse(AT) + hours * 3_600_000 + ms).toISOString();

const KINDS = ["daily_price", "price_answer"] as const;
type Kind = (typeof KINDS)[number];

/** A shop's pack, new, 5 units free, at 14 000 F CFA for everyone and for one buyer, both said at `AT`. */
interface World {
  readonly buyer: string;
  readonly other: string;
  readonly branch: string;
  readonly variant: string;
  readonly registration: string;
  readonly price: string;
  readonly answer: string;
}

const registered = async (tx: TransactionSql, brn: string, vrt: string): Promise<string> => {
  const made = id("bpr");
  await tx`
    INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                    registered_at, updated_at, version)
    VALUES (${made}, ${brn}, ${vrt}, 'new', 'active', 'available', ${AT}, ${AT}, ${AT}, 1)`;
  return made;
};

async function world(tx: TransactionSql): Promise<World> {
  const [buyer, other, price, answer, inquiry] = [id("usr"), id("usr"), id("prc"), id("pra"), id("piq")];
  for (const user of [buyer, other])
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${AT}, ${AT})`;
  const [vrt, { id: brn }] = [await variant(tx), await branch(tx)];
  const registration = await registered(tx, brn, vrt);
  await tx`INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version)
           VALUES (${brn}, ${vrt}, 'new', 0, 0, 0, 0, 0)`;
  await tx`
    INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta, reserved_delta,
                                pooled_delta, on_hand_after, free_after, reserved_after, pooled_after, version_after,
                                source, recorder_id, grant_id, idempotency_key, request_id, recorded_at)
    VALUES (${id("smv")}, ${brn}, ${vrt}, 'new', 'received', 5, 5, 0, 0, 5, 5, 0, 0, 1, 'branch', 'usr_awa', 'grt_x',
            ${KEY}, ${REQUEST}, ${AT})`;
  await tx`UPDATE app.branch_stock SET on_hand = 5, free = 5, version = 1, updated_at = ${AT}
           WHERE branch_id = ${brn} AND variant_id = ${vrt}`;
  await priced(tx, { price, branch: brn, variant: vrt });
  await tx`INSERT INTO app.price_inquiry (id, user_id, variant_id, asked_at, expires_at)
           VALUES (${inquiry}, ${buyer}, ${vrt}, ${AT}, ${at(24)})`;
  const said = {
    version: 1,
    state: "held",
    amount_xof: PRICE,
    variant_id: vrt,
    catalog_version: 1,
    answered_at: AT,
  };
  await tx`INSERT INTO app.price_answer ${tx({ id: answer, inquiry_id: inquiry, branch_id: brn, ...said })}`;
  await tx`INSERT INTO app.price_answer_version
           ${tx({ answer_id: answer, ...said, said_at: AT, person_id: "usr_awa", request_id: REQUEST })}`;
  return { buyer, other, branch: brn, variant: vrt, registration, price, answer };
}

/** A price of the day, confirmed at `AT`, with its version. */
async function priced(tx: TransactionSql, one: { price: string; branch: string; variant: string }): Promise<void> {
  const said = {
    version: 1,
    availability: "in_stock",
    amount_xof: PRICE,
    amount_version: 1,
    catalog_version: 1,
    confirmed_at: AT,
  };
  await tx`INSERT INTO app.retail_quote
           ${tx({ id: one.price, branch_id: one.branch, variant_id: one.variant, ...said })}`;
  await tx`INSERT INTO app.retail_quote_version
           ${tx({ quote_id: one.price, ...said, person_id: "usr_awa", request_id: REQUEST })}`;
}

/** The price confirmed again, or the answer given again, an hour later, at `amount`: version 2. */
async function saidAgain(tx: TransactionSql, w: World, kind: Kind, amount: number, state = "held"): Promise<void> {
  if (kind === "daily_price") {
    const next = { version: 2, availability: "in_stock", amount_xof: amount, amount_version: 2, confirmed_at: at(1) };
    await tx`UPDATE app.retail_quote SET ${tx(next)} WHERE id = ${w.price}`;
    await tx`INSERT INTO app.retail_quote_version
             ${tx({ quote_id: w.price, ...next, catalog_version: 1, person_id: "usr_awa", request_id: REQUEST })}`;
    return;
  }
  const next = { version: 2, state, amount_xof: amount, answered_at: state === "held" ? at(1) : AT };
  await tx`UPDATE app.price_answer SET ${tx(next)} WHERE id = ${w.answer}`;
  const of = { variant_id: w.variant, catalog_version: 1, said_at: at(1), person_id: "usr_awa", request_id: REQUEST };
  await tx`INSERT INTO app.price_answer_version ${tx({ answer_id: w.answer, ...next, ...of })}`;
}

/** Inserts a reservation of one unit at the price, or at the answer, made a minute after it, unless `r` says otherwise. */
function row(w: World, kind: Kind, r: Readonly<Record<string, unknown>> = {}) {
  const made = {
    id: id("rsv"),
    user_id: w.buyer,
    source: kind,
    ...(kind === "daily_price" ? { price_id: w.price, price_version: 1 } : { answer_id: w.answer, answer_version: 1 }),
    branch_id: w.branch,
    registration_id: w.registration,
    variant_id: w.variant,
    catalog_version: 1,
    condition: "new",
    alternative: false,
    quantity: 1,
    unit_price_xof: PRICE,
    deadline: at(48),
    pickup_address: "Rue 12",
    pickup_landmark: null,
    state: "reserved",
    on_hold: false,
    version: 1,
    created_at: at(0, 60_000),
    ...r,
  };
  const total = made.unit_price_xof * made.quantity;
  return async (sp: TransactionSql) => {
    const { fees = [], ...columns } = { ...made } as Record<string, unknown> & { fees?: { amount_xof: number }[] };
    const values = {
      total_xof: total + fees.reduce((sum, fee) => sum + fee.amount_xof, 0),
      updated_at: made.created_at,
      ...columns,
    };
    await sp`INSERT INTO app.reservation ${sp({ ...values, fees: sp.json(fees), pickup_hours: sp.json([]) } as never)}`;
    return made.id;
  };
}

/** The error the transaction would meet at its commit, or "none": its deferred checks run now. */
const atCommit = (tx: TransactionSql) =>
  sqlState(tx, async (sp) => {
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
  });

describe.each(KINDS)("a reservation at a price (app.reservation), %s", (kind) => {
  it("names its own source, whole, and no other's", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const refused = (r: Readonly<Record<string, unknown>>) => sqlState(tx, row(w, kind, r));
      const theirs = kind === "daily_price" ? ["answer_id", "answer_version"] : ["price_id", "price_version"];
      const [other, version] = theirs as [string, string];
      expect(await refused({ [other]: kind === "daily_price" ? w.answer : w.price, [version]: 1 })).toBe(CHECK);
      for (const field of ["intent_id", "offer_id"]) expect(await refused({ [field]: id("int") })).toBe(CHECK);
      expect(await refused({ offer_version: 1 })).toBe(CHECK);
      const own = kind === "daily_price" ? "price" : "answer";
      for (const field of [`${own}_id`, `${own}_version`]) expect(await refused({ [field]: null })).toBe(REFUSED);
      expect(await refused({ source: "gift" })).not.toBe("none");
      expect(await sqlState(tx, row(w, kind))).toBe("none");
    });
  });

  it("is new goods, the pack itself, without a fee, 5 units at most (FQ108, FQ115)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const refused = (r: Readonly<Record<string, unknown>>) => sqlState(tx, row(w, kind, r));
      expect(await refused({ alternative: true })).toBe(CHECK);
      expect(await refused({ quantity: 6 })).toBe(CHECK);
      expect(await refused({ fees: [{ label: "Livraison", amount_xof: 500 }] })).toBe(CHECK);
      expect(await refused({ condition: "used" })).toBe(REFUSED);
      expect(await refused({ total_xof: PRICE + 1 })).toBe(CHECK);
      expect(await refused({ quantity: 5 })).toBe("none");
    });
  });

  it("is made with what its source says now, from the branch's own registration of the pack (T27, T72)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const refused = (r: Readonly<Record<string, unknown>>) => sqlState(tx, row(w, kind, r));
      const { id: elsewhere } = await branch(tx);
      const [pack, there] = [await variant(tx), await registered(tx, elsewhere, w.variant)];
      expect(await refused({ unit_price_xof: PRICE - 1 })).toBe(REFUSED);
      expect(await refused({ catalog_version: 2 })).toBe(REFUSED);
      expect(await refused({ branch_id: elsewhere, registration_id: there })).toBe(REFUSED);
      expect(await refused({ registration_id: there })).toBe(REFUSED);
      expect(await refused({ variant_id: pack })).toBe(REFUSED);
      expect(await refused({ registration_id: await registered(tx, w.branch, pack) })).toBe(REFUSED);
      expect(await refused({ state: "collected", ended_at: at(1) })).toBe(REFUSED);
      expect(await refused({ version: 2 })).toBe(REFUSED);
      expect(await refused({ on_hold: true })).toBe(REFUSED);
      // Another amount since: at the version read before, or at the new one with the old amount, nothing.
      const own = kind === "daily_price" ? "price_version" : "answer_version";
      await saidAgain(tx, w, kind, PRICE + 500);
      expect(await refused({ created_at: at(2) })).toBe(REFUSED);
      expect(await refused({ created_at: at(2), [own]: 2 })).toBe(REFUSED);
      expect(await refused({ created_at: at(2), [own]: 2, unit_price_xof: PRICE + 500 })).toBe("none");
    });
  });

  it("is made within its source's 24 hours, the last instant excluded (T2)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const made = (when: string) => sqlState(tx, row(w, kind, { created_at: when, deadline: at(72) }));
      expect(await made(at(0, -1))).toBe(REFUSED);
      expect(await made(at(24))).toBe(REFUSED);
      expect(await made(at(24, -1))).toBe("none");
    });
  });

  it("is one held for a buyer, a branch and a pack, whichever price it's at; once it ended, another (FQ115)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = await row(w, kind)(tx);
      for (const again of KINDS) expect(await sqlState(tx, row(w, again))).toBe(UNIQUE);
      if (kind === "daily_price") expect(await sqlState(tx, row(w, kind, { user_id: w.other }))).toBe("none");
      const ended = { state: "cancelled", ended_at: at(1), updated_at: at(1), version: 2 };
      await tx`UPDATE app.reservation SET ${tx(ended)} WHERE id = ${rsv}`;
      expect(await sqlState(tx, row(w, kind))).toBe("none");
    });
  });

  it("keeps its source and its terms (T72)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = await row(w, kind)(tx);
      await saidAgain(tx, w, kind, PRICE + 500);
      const changed = (to: Record<string, unknown>) =>
        sqlState(
          tx,
          (sp) =>
            sp`UPDATE app.reservation SET ${sp({ ...to, version: 2, updated_at: at(2) } as never)} WHERE id = ${rsv}`,
        );
      const [own, source] =
        kind === "daily_price"
          ? (["price_version", "price_answer"] as const)
          : (["answer_version", "daily_price"] as const);
      expect(await changed({ [own]: 2 })).toBe(REFUSED);
      expect(await changed({ source })).toBe(REFUSED);
      expect(await changed({ unit_price_xof: PRICE + 500, total_xof: PRICE + 500 })).toBe(REFUSED);
      expect(await changed({ deadline: at(60) })).toBe("none");
    });
  });

  it("is whole at the commit with its units, its purchase and its code, and no request (T22, T23)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const rsv = await row(w, kind)(tx);
      const made = at(0, 60_000);
      const parts = {
        units: async (sp: TransactionSql) => {
          await sp`
            INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                        reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after,
                                        pooled_after, version_after, source, recorder_id, grant_id, idempotency_key,
                                        request_id, recorded_at, reservation_id)
            VALUES (${id("smv")}, ${w.branch}, ${w.variant}, 'new', 'reserve', 0, -1, 1, 0, 5, 4, 1, 0, 2, 'reservation',
                    ${w.buyer}, NULL, ${KEY}, ${REQUEST}, ${made}, ${rsv})`;
          await sp`UPDATE app.branch_stock SET free = 4, reserved = 1, version = 2, updated_at = ${made}
                   WHERE branch_id = ${w.branch} AND variant_id = ${w.variant}`;
        },
        purchase: async (sp: TransactionSql) => {
          await sp`INSERT INTO app.purchase (id, reservation_id, reference, amount_due_xof, state, created_at)
                   VALUES (${id("pur")}, ${rsv}, 'ABCD-2345', ${PRICE}, 'pending', ${made})`;
        },
        code: async (sp: TransactionSql) => {
          await sp`INSERT INTO app.pickup_credential (id, reservation_id, digest, sealed, issued_by, request_id, issued_at)
                   VALUES (${id("pkc")}, ${rsv}, ${Buffer.alloc(32, 7)}, ${Buffer.alloc(34, 9)}, ${w.buyer}, ${REQUEST},
                           ${made})`;
        },
      };
      const names = Object.keys(parts) as (keyof typeof parts)[];
      for (const missing of names) {
        const state = await sqlState(tx, async (sp) => {
          for (const name of names) if (name !== missing) await parts[name](sp);
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
        expect([missing, state]).toEqual([missing, REFUSED]);
      }
      for (const name of names) await parts[name](tx);
      expect(await atCommit(tx)).toBe("none");
    });
  });
});

describe("a reservation at a private answer", () => {
  it("is the buyer's the answer was given to, while it's held (T11)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      expect(await sqlState(tx, row(w, "price_answer", { user_id: w.other }))).toBe(REFUSED);
      await saidAgain(tx, w, "price_answer", PRICE, "withdrawn");
      expect(await sqlState(tx, row(w, "price_answer", { created_at: at(2), answer_version: 2 }))).toBe(REFUSED);
    });
  });

  it("given for a pack merged since, is of the one kept, as it's published now (T64)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const kept = await variant(tx);
      const [preview, merge] = [id("vmp"), id("vmg")];
      await tx`
        INSERT INTO app.variant_merge_preview (id, operator_id, source_variant_id, target_variant_id, source_version,
                                               target_version, branches, stock_lines, units, lines, created_at,
                                               expires_at)
        VALUES (${preview}, 'usr_admin', ${w.variant}, ${kept}, 1, 1, 0, 0, 0, '[]'::jsonb, ${AT}, ${at(1)})`;
      await tx`
        INSERT INTO app.variant_merge (id, preview_id, source_variant_id, target_variant_id, reason, operator_id,
                                       movements, merged_at)
        VALUES (${merge}, ${preview}, ${w.variant}, ${kept}, 'Doublon du même riz', 'usr_admin', 0, ${AT})`;
      await tx`UPDATE app.variant SET status = 'merged', merged_into = ${kept}, version = 2, updated_at = ${AT}
               WHERE id = ${w.variant}`;
      const there = await registered(tx, w.branch, kept);
      const at1 = (r: Readonly<Record<string, unknown>>) => sqlState(tx, row(w, "price_answer", r));
      expect(await at1({})).toBe(REFUSED);
      expect(await at1({ variant_id: kept, registration_id: there, catalog_version: 2 })).toBe(REFUSED);
      expect(await at1({ variant_id: kept, registration_id: there })).toBe("none");
    });
  });
});

describe("a reservation made so far", () => {
  it("is an offer's unless it says so, and an offer's without its request and its offer is refused (T59)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const [column] = await tx<{ said: string; required: string }[]>`
        SELECT column_default AS said, is_nullable AS required FROM information_schema.columns
        WHERE table_schema = 'app' AND table_name = 'reservation' AND column_name = 'source'`;
      expect(column).toEqual({ said: "'offer'::text", required: "NO" });
      const nothing = { price_id: null, price_version: null, source: "offer" };
      expect(await sqlState(tx, row(w, "daily_price", nothing))).toBe(REFUSED);
    });
  });
});
