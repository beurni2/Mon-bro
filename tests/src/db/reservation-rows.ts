// A shop's pack at a price of the day and at a private answer, and a reservation at either, written as the database
// takes them, for the tests of 0052 and 0055 (./reservation-sources.test.ts, ./savings.test.ts), each in a transaction
// rolled back.
import type { TransactionSql } from "postgres";
import { randomId as id } from "../random.ts";
import { AT, branch, variant } from "./pack-rows.ts";

export const REQUEST = `req_${"d".repeat(22)}`;
export const KEY = "00000000-0000-4000-8000-000000000000";
export const PRICE = 14_000;
/** A time `hours` after the price's confirmation and the answer, both at `AT`. */
export const at = (hours: number, ms = 0) => new Date(Date.parse(AT) + hours * 3_600_000 + ms).toISOString();

export const KINDS = ["daily_price", "price_answer"] as const;
export type Kind = (typeof KINDS)[number];

/** A shop's pack, new, 5 units free, at 14 000 F CFA for everyone and for one buyer, both said at `AT`. */
export interface World {
  readonly buyer: string;
  readonly other: string;
  readonly branch: string;
  readonly variant: string;
  readonly registration: string;
  readonly price: string;
  readonly answer: string;
}

export const registered = async (tx: TransactionSql, brn: string, vrt: string): Promise<string> => {
  const made = id("bpr");
  await tx`
    INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                    registered_at, updated_at, version)
    VALUES (${made}, ${brn}, ${vrt}, 'new', 'active', 'available', ${AT}, ${AT}, ${AT}, 1)`;
  return made;
};

export async function world(tx: TransactionSql): Promise<World> {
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

/** A price of the day, confirmed at `AT` unless `confirmed` says when, with its version. */
export async function priced(
  tx: TransactionSql,
  one: { price: string; branch: string; variant: string },
  confirmed = AT,
): Promise<void> {
  const said = {
    version: 1,
    availability: "in_stock",
    amount_xof: PRICE,
    amount_version: 1,
    catalog_version: 1,
    confirmed_at: confirmed,
  };
  await tx`INSERT INTO app.retail_quote
           ${tx({ id: one.price, branch_id: one.branch, variant_id: one.variant, ...said })}`;
  await tx`INSERT INTO app.retail_quote_version
           ${tx({ quote_id: one.price, ...said, person_id: "usr_awa", request_id: REQUEST })}`;
}

/** Inserts a reservation of one unit at the price, or at the answer, made a minute after it, unless `r` says otherwise. */
export function row(w: World, kind: Kind, r: Readonly<Record<string, unknown>> = {}) {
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
