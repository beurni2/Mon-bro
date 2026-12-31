// A migration that carries rows over is proven on rows made before it (T59): in a database of its own,
// made as ci's db-bootstrap makes the test database (db/bootstrap.sql, as `postgres`), the migrations up
// to the one before run, the rows an earlier stage wrote are planted as that stage wrote them, then the
// rest run and the rows are read as the later migration says they read. Each test's scratch database is
// dropped at its end; the shared test database is never touched.
import { execFileSync } from "node:child_process";
import { copyFile, mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "@monbro/api";
import { balances, posting, type Line, type MoneyEvent } from "@monbro/domain/money";
import postgres, { type Sql, type TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminUrl, BOOTSTRAP_SQL, databaseUrl, MIGRATIONS, sqlState, supabaseExtensionsSql } from "../database.ts";
import { reported } from "../money/debt-rows.ts";
import { newBooks } from "../money/simulated-books.ts";
import { letters, randomId } from "../random.ts";
import { branch, variant } from "./pack-rows.ts";

const AT = "2026-12-02T08:40:00Z";
const LATER = "2026-12-03T08:40:00Z";
const LAST = "2026-12-04T08:40:00Z";
/** Between LATER and LAST, for 0077: an address added, then Studio's decision. */
const BETWEEN = "2026-12-03T10:00:00Z";
const DECIDED = "2026-12-03T15:00:00Z";
const REQUEST = `req_${"u".repeat(22)}`;
const REFUSED = "23000";

/** The number of the last migration before the one named `name`, whose own number is fixed only when it merges. */
async function before(name: string): Promise<number> {
  const file = (await readdir(MIGRATIONS)).find((one) => one.slice(5) === `${name}.sql`);
  if (file === undefined) throw new Error(`no migration is named ${name}`);
  return Number(file.slice(0, 4)) - 1;
}

/** `url` naming a scratch database instead of its own. */
function inScratch(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

/** A directory holding the repository's migrations numbered up to `last`. */
async function migrationsUpTo(last: number): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "monbro-upgrade-"));
  for (const name of await readdir(MIGRATIONS)) {
    if (Number(name.slice(0, 4)) <= last) await copyFile(join(MIGRATIONS, name), join(dir, name));
  }
  return dir;
}

const admin = postgres(adminUrl(), { max: 1, onnotice: () => undefined });
beforeAll(async () => {
  // As `postgres`, which isn't a superuser but may make databases (ADR-020), as on Supabase.
  await admin.unsafe("SET ROLE postgres");
});
afterAll(() => admin.end({ timeout: 5 }));

/** A test on a database of its own, empty but for what ci's db-bootstrap puts there. */
const onScratch = (body: (sql: Sql) => Promise<void>) => async () => {
  const name = `monbro_upgrade_${letters(8)}`;
  await admin.unsafe(`CREATE DATABASE ${name}`);
  try {
    // Supabase's schema `extensions` with `vector` in it, made by the admin as ci's db-bootstrap makes
    // them, before db/bootstrap.sql uses them.
    const extensions = postgres(inScratch(adminUrl(), name), { max: 1, onnotice: () => undefined });
    try {
      await extensions.unsafe(supabaseExtensionsSql());
    } finally {
      await extensions.end({ timeout: 5 });
    }
    execFileSync(
      "psql",
      [
        inScratch(adminUrl(), name),
        "-X",
        "-q",
        "-v",
        "ON_ERROR_STOP=1",
        "-v",
        `app_password=${decodeURIComponent(new URL(databaseUrl()).password)}`,
        "-c",
        "SET ROLE postgres",
        "-f",
        BOOTSTRAP_SQL,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    const app = postgres(inScratch(databaseUrl(), name), {
      max: 1,
      onnotice: () => undefined,
      connection: { default_transaction_isolation: "read committed" },
    });
    try {
      await body(app);
    } finally {
      await app.end({ timeout: 5 });
    }
  } finally {
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  }
};

describe("0020 on Stage 1's proposals (cat §6.1; FQ54, FQ79)", () => {
  it(
    "carries each over as Stage 1 wrote it: new, without consent, a wait at version 1, a decision at 2 as FQ79's default reads it",
    onScratch(async (sql) => {
      await migrate(sql, await migrationsUpTo(19));
      const [loc, zon, mer, brn, cat, prd, vrt] = [
        randomId("loc"),
        randomId("zon"),
        randomId("mer"),
        randomId("brn"),
        randomId("cat"),
        randomId("prd"),
        randomId("var"),
      ];
      await sql`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
              VALUES (${loc}, 'Ouagadougou', 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
      await sql`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
              VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
      await sql`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
              VALUES (${mer}, 'Maison Awa', '+22670123456', 1, ${AT}, ${AT})`;
      await sql`
      INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                              created_at, updated_at)
      VALUES (${brn}, ${mer}, ${randomId("bq")}, 'Maison Awa', ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
      await sql`INSERT INTO app.category (id, name, active, created_at, updated_at)
              VALUES (${cat}, 'Riz et céréales', true, ${AT}, ${AT})`;
      await sql`INSERT INTO app.product (id, category_id, name, name_key, created_at)
              VALUES (${prd}, ${cat}, 'Riz parfumé', 'riz parfume', ${AT})`;
      await sql`
      INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                               created_at, updated_at)
      VALUES (${vrt}, ${prd}, 'Riz parfumé · sac de 25 kg', 1, '[]'::jsonb, 'riz parfume 25 kg', 'riz parfume',
              'active', 1, ${AT}, ${AT})`;
      // Stage 1's four states, each as Stage 1's commands wrote it: made submitted, then decided once.
      const ids = {
        submitted: randomId("cpr"),
        accepted: randomId("cpr"),
        matched: randomId("cpr"),
        rejected: randomId("cpr"),
      };
      for (const proposal of Object.values(ids)) {
        await sql`
        INSERT INTO app.catalog_proposal (id, merchant_id, branch_id, proposer_id, category_id, product_name,
                                          pack_count, specs, equivalence_key, request_id, created_at, status)
        VALUES (${proposal}, ${mer}, ${brn}, 'usr_x', ${cat}, 'Riz parfumé', 1, '[]'::jsonb, 'riz parfume 25 kg',
                ${REQUEST}, ${AT}, 'submitted')`;
      }
      for (const status of ["accepted", "matched"] as const) {
        await sql`UPDATE app.catalog_proposal SET status = ${status}, variant_id = ${vrt}, decided_by = 'usr_y',
                       decided_at = ${LATER} WHERE id = ${ids[status]}`;
      }
      await sql`UPDATE app.catalog_proposal SET status = 'rejected', reason = 'Doublon.', decided_by = 'usr_y',
                     decided_at = ${LATER} WHERE id = ${ids.rejected}`;

      await migrate(sql, MIGRATIONS);

      const rows = await sql<
        {
          id: string;
          status: string;
          version: number;
          condition: string;
          consented_at: Date | null;
          as_described: boolean | null;
          registration: string | null;
          branch_product_id: string | null;
        }[]
      >`
      SELECT id, status, version, condition, consented_at, as_described, registration, branch_product_id
      FROM app.catalog_proposal ORDER BY id`;
      const read = (proposal: string) => rows.find((row) => row.id === proposal);
      // A wait at version 1; a decision one version up, as its Stage 1 outbox event said.
      const carried = { condition: "new", consented_at: null, branch_product_id: null };
      expect(read(ids.submitted)).toMatchObject({
        ...carried,
        version: 1,
        status: "submitted",
        as_described: null,
        registration: null,
      });
      expect(read(ids.accepted)).toMatchObject({
        ...carried,
        version: 2,
        status: "accepted",
        as_described: true,
        registration: "no_consent",
      });
      expect(read(ids.matched)).toMatchObject({
        ...carried,
        version: 2,
        status: "matched",
        as_described: false,
        registration: "no_consent",
      });
      expect(read(ids.rejected)).toMatchObject({
        ...carried,
        version: 2,
        status: "rejected",
        as_described: null,
        registration: null,
      });

      // A carried-over decision stays final; a carried-over wait moves as 0020 says, one version up.
      await sql.begin(async (tx) => {
        expect(
          await sqlState(
            tx,
            (sp) => sp`UPDATE app.catalog_proposal SET status = 'withdrawn', version = 3,
                                      withdrawn_at = ${LATER}, withdrawn_by = 'usr_x' WHERE id = ${ids.accepted}`,
          ),
        ).toBe(REFUSED);
        expect(
          await sqlState(
            tx,
            (sp) => sp`UPDATE app.catalog_proposal SET status = 'withdrawn', version = 2,
                                      withdrawn_at = ${LATER}, withdrawn_by = 'usr_x' WHERE id = ${ids.submitted}`,
          ),
        ).toBe("none");
      });
    }),
  );
});

/** A reference as ours are drawn. */
const reference = () => `${letters(2)}-${letters(2)}`.toUpperCase().replaceAll(/[IO]/gu, "Z");
/** An order of a fan, 15 000 F paid in full, its debit, and what then happened, as slice 4b's server wrote it. */
const plant = (tx: TransactionSql, shop: { branch: string; zone: string; variant: string }) => {
  const held = new Map<string, Line[]>();
  const enter = async (debit: string, event: MoneyEvent, at: string, source = debit) => {
    const before = held.get(debit) ?? [];
    const lines = posting(balances(before), event);
    held.set(debit, [...before, ...lines]);
    const entry = randomId("jre");
    const moved = lines.reduce((sum, { side, amount }) => (side === "debit" ? sum + amount : sum), 0);
    await tx`
      INSERT INTO app.journal_entry (id, kind, source_id, debit_id, provider, environment, amount_xof, currency,
                                     happened_at, posted_at)
      VALUES (${entry}, ${event.kind}, ${source}, ${debit}, 'simulated', 'simulation', ${moved}, 'XOF', ${at}, ${at})`;
    for (const { account, side, amount } of lines)
      await tx`INSERT INTO app.journal_line (entry_id, account, side, amount_xof)
               VALUES (${entry}, ${account}, ${side}, ${amount})`;
  };
  const debit = async (order: string | null, taken = 15_000) => {
    const made = randomId("deb");
    await tx`
      INSERT INTO app.debit (id, provider, environment, provider_reference, simulated, order_id, taken_xof, currency,
                             taken_at, recorded_at)
      VALUES (${made}, 'simulated', 'simulation', ${randomId("SIM")}, true, ${order}, ${taken}, 'XOF', ${AT}, ${AT})`;
    const first: MoneyEvent =
      order === null
        ? { kind: "payment_unexplained", taken }
        : { kind: "payment_confirmed", principal: taken, buyerFees: 0 };
    await enter(made, first, AT);
    return made;
  };
  /** `later`: the columns a later slice's server wrote too. */
  const order = async (later: Record<string, unknown> = {}) => {
    const [made, buyer] = [randomId("ord"), randomId("usr")];
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${buyer}, 1, ${AT}, ${AT})`;
    const sold = {
      ...{ id: made, reference: reference(), source: "simulation", user_id: buyer, branch_id: shop.branch },
      ...{ branch_name: "Maison Awa", zone_id: shop.zone, zone_name: "Gounghin", variant_id: shop.variant },
      ...{ catalog_version: 1, condition: "new", payment_model: "full", maximum_xof: 15_000, due_now_xof: 15_000 },
      ...{ buyer_fees_xof: 0, currency: "XOF", opened_at: AT, state: "open", version: 1, updated_at: AT, ...later },
    };
    await tx`INSERT INTO app.paid_order ${tx(sold)}`;
    const paid = await debit(made);
    const move = (columns: Record<string, unknown>) => tx`
      UPDATE app.paid_order SET ${tx({ updated_at: LATER, ...columns })}, version = version + 1 WHERE id = ${made}`;
    await move({ paid_by: paid });
    const priced = async () => {
      await move({ state: "successful", final_price_xof: 10_000, priced_at: LATER });
      await enter(paid, { kind: "order_succeeded", finalPrice: 10_000 }, LATER, made);
    };
    const ended = async (because: string, kind: "pending_owed_back" | "share_owed_back") => {
      const state = because === "minimum_not_met" ? "failed" : "cancelled";
      await move({ state, ended_because: because, ended_at: LATER });
      await enter(paid, { kind }, LATER, made);
    };
    return { id: made, paid, priced, ended };
  };
  return { order, debit, enter };
};

describe("0061 on the money of the slices before it (T34, T39, T59; docs/plans/stage-4-refunds.md section 2)", () => {
  it(
    "makes one refund, due and to be sent, of each sum the journal owes a buyer, and none of any other",
    onScratch(async (sql) => {
      await migrate(sql, await migrationsUpTo(60));
      await newBooks(sql);

      const expected = await sql.begin(async (tx) => {
        const { id } = await branch(tx);
        const [zone] = await tx<[{ id: string }]>`SELECT zone_id AS id FROM app.branch WHERE id = ${id}`;
        const { order, debit, enter } = plant(tx, { branch: id, zone: zone.id, variant: await variant(tx) });
        const owes: [debit: string, amount: number, reason: string][] = [];
        // Still open, and one nobody asked for: nothing is owed.
        await order();
        await debit(null);
        // Its price is under what was paid; then the shop couldn't supply it.
        const priced = await order();
        await priced.priced();
        owes.push([priced.paid, 5_000, "price_difference"]);
        const unsupplied = await order();
        await unsupplied.priced();
        await unsupplied.ended("not_supplied", "share_owed_back");
        owes.push([unsupplied.paid, 5_000, "price_difference"], [unsupplied.paid, 10_000, "not_supplied"]);
        for (const because of ["minimum_not_met", "seller_cancelled", "buyer_cancelled"]) {
          const each = await order();
          await each.ended(because, "pending_owed_back");
          owes.push([each.paid, 15_000, because]);
        }
        // Paid twice.
        const twice = await order();
        const second = await debit(twice.id, 14_000);
        await enter(second, { kind: "pending_owed_back" }, LATER);
        owes.push([second, 14_000, "no_place"]);
        // The partner took it back by itself, before the slice that would have closed its refund.
        const back = await order();
        await back.ended("buyer_cancelled", "pending_owed_back");
        await enter(back.paid, { kind: "payment_taken_back", amount: 15_000 }, LATER);
        await enter(back.paid, { kind: "taken_back_covered", refundsSent: 0, handedOver: false }, LATER);
        return owes;
      });

      await migrate(sql, MIGRATIONS);
      const refunds = await sql`
        SELECT r.*, r.amount_xof::int AS amount, o.reference AS theirs, j.kind AS job, j.state AS job_state,
               ARRAY(SELECT kind FROM app.refund_event e WHERE e.refund_id = r.id) AS steps
        FROM app.refund r JOIN app.debit d ON d.id = r.debit_id LEFT JOIN app.paid_order o ON o.id = d.order_id
        LEFT JOIN app.job j ON j.subject_id = r.id`;
      const sorted = (rows: readonly (readonly unknown[])[]) => rows.map((row) => row.join(" ")).sort();
      expect(sorted(refunds.map((row): unknown[] => [row["debit_id"], row["amount"], row["reason"]]))).toEqual(
        sorted(expected),
      );
      for (const refund of refunds) {
        expect(refund).toMatchObject({
          ...{
            state: "due",
            to_send: true,
            trouble: null,
            version: 1,
            provider: "simulated",
            environment: "simulation",
          },
          ...{ simulated: true, currency: "XOF", replaces: null, sent_at: null, assignee_id: null },
          ...{ owed_since: new Date(LATER), created_at: new Date(LATER), updated_at: new Date(LATER) },
          ...{ job: "refund.follow", job_state: "queued", steps: ["created"] },
        });
        expect(refund["reference"]).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u);
        expect(refund["reference"]).not.toBe(refund["theirs"]);
      }
      expect(new Set(refunds.map((row) => row["reference"] as string)).size).toBe(refunds.length);
      // What the next change of any of them is checked against holds already.
      await sql.begin(async (tx) => {
        await tx`UPDATE app.refund SET state = 'submitted', to_send = false, first_sent_at = updated_at, sent_at = updated_at,
                        version = 2`;
        await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      });
    }),
  );
});

describe("0065 on the shops Studio decided before it (FQ129; docs/plans/stage-4-payout-account.md section 2)", () => {
  it(
    "keeps the name each approved or restricted shop has that day, and none of any other",
    onScratch(async (sql) => {
      await migrate(sql, await migrationsUpTo(64));
      const shops = new Map<string, string>();
      for (const status of ["draft", "submitted", "needs_information", "approved", "restricted", "rejected"]) {
        const merchant = randomId("mer");
        shops.set(status, merchant);
        const why = ["needs_information", "restricted", "rejected"].includes(status) ? "Un justificatif manque." : null;
        await sql`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
                  VALUES (${merchant}, ${`Maison ${status}`}, '+22670123456', 1, ${AT}, ${AT})`;
        await sql`
          INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, reason, version,
                                        decided_at, created_at, updated_at)
          VALUES (${randomId("ver")}, ${merchant}, ${status}, '{}', '[]'::jsonb, ${why}, 1,
                  ${status === "approved" ? LATER : null}, ${AT}, ${AT})`;
      }
      await migrate(sql, MIGRATIONS);
      const names = await sql`
        SELECT merchant_id, holder, name, recorded_by, recorded_at FROM app.verified_name ORDER BY name`;
      expect(names).toEqual([
        {
          ...{ merchant_id: shops.get("approved"), holder: "shop", name: "Maison approved" },
          ...{ recorded_by: null, recorded_at: new Date(LATER) },
        },
        {
          ...{ merchant_id: shops.get("restricted"), holder: "shop", name: "Maison restricted" },
          ...{ recorded_by: null, recorded_at: new Date(AT) },
        },
      ]);
    }),
  );
});

describe("0066 on the orders and refunds of the slices before it (T42, T59; FQ125; docs/plans/stage-4-settlements.md)", () => {
  it(
    "gives each order the forty-eight hours it was read with, and each doubt the moment it was found",
    onScratch(async (sql) => {
      await migrate(sql, await migrationsUpTo(65));
      await newBooks(sql);
      const doubtful = await sql.begin(async (tx) => {
        const { id } = await branch(tx);
        const [zone] = await tx<[{ id: string }]>`SELECT zone_id AS id FROM app.branch WHERE id = ${id}`;
        const { order } = plant(tx, { branch: id, zone: zone.id, variant: await variant(tx) });
        const refund = async (state: "due" | "exception") => {
          const { paid, priced } = await order();
          await priced();
          const made = randomId("rfd");
          await tx`
            INSERT INTO app.refund (id, reference, provider, environment, simulated, debit_id, amount_xof, currency, reason,
                                    owed_since, created_at, state, to_send, version, updated_at)
            VALUES (${made}, ${reference()}, 'simulated', 'simulation', true, ${paid}, 5000, 'XOF', 'price_difference',
                    ${LATER}, ${LATER}, 'due', true, 1, ${LATER})`;
          if (state === "due") return made;
          await tx`UPDATE app.refund SET state = 'submitted', to_send = false, first_sent_at = ${LATER},
                          sent_at = ${LATER}, version = 2 WHERE id = ${made}`;
          await tx`UPDATE app.refund SET state = 'exception', trouble = 'refused', version = 3, updated_at = ${LAST}
                   WHERE id = ${made}`;
          return made;
        };
        await refund("due");
        return refund("exception");
      });
      await migrate(sql, MIGRATIONS);
      const orders = await sql`SELECT share_waits_hours AS hours, version FROM app.paid_order`;
      expect([...orders]).toEqual(Array.from({ length: 2 }, () => ({ hours: 48, version: 3 })));
      const refunds = await sql`SELECT id, trouble, trouble_since AS since, version FROM app.refund ORDER BY state`;
      expect(refunds).toMatchObject([
        { trouble: null, since: null, version: 1 },
        { id: doubtful, trouble: "refused", since: new Date(LAST), version: 4 },
      ]);
    }),
  );
});

describe("0068 and 0069 on the refunds, cases and previews before them (T38, T39, T59; FQ128; docs/plans/stage-4-paid-decisions.md)", () => {
  it(
    "read each preview as leaving its shop nothing to give back, and as waiting for nothing, and let each refund leave as before",
    onScratch(async (sql) => {
      await migrate(sql, await migrationsUpTo(67));
      await newBooks(sql);
      const [refund, operator] = [randomId("rfd"), randomId("usr")];
      await sql.begin(async (tx) => {
        const { id } = await branch(tx);
        const [zone] = await tx<[{ id: string }]>`SELECT zone_id AS id FROM app.branch WHERE id = ${id}`;
        const { order } = plant(tx, { branch: id, zone: zone.id, variant: await variant(tx) });
        const { id: sale, paid, priced } = await order({ share_waits_hours: 48 });
        await priced();
        await tx`
          INSERT INTO app.refund (id, reference, provider, environment, simulated, debit_id, amount_xof, currency, reason,
                                  owed_since, created_at, state, to_send, version, updated_at)
          VALUES (${refund}, ${reference()}, 'simulated', 'simulation', true, ${paid}, 5000, 'XOF', 'price_difference',
                  ${LATER}, ${LATER}, 'due', true, 1, ${LATER})`;
        const { caseId } = await reported(tx, { order: sale, debit: paid });
        await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${operator}, 1, ${AT}, ${AT})`;
        // What an operator read that could be known, and what they read when it couldn't.
        for (const [refunded, loses] of [
          [15_000, 10_000],
          [null, null],
        ])
          await tx`
            INSERT INTO app.case_decision_preview (id, case_id, operator_id, refund_xof, shop_loses_xof, still_held_by,
                                                   created_at, expires_at)
            VALUES (${randomId("dpv")}, ${caseId}, ${operator}, ${refunded ?? null}, ${loses ?? null}, '{}', ${LATER},
                    ${LAST})`;
      });
      await migrate(sql, await migrationsUpTo(68));
      const previews = await sql`
        SELECT shop_loses_xof::int AS loses, shop_owes_xof::int AS owes FROM app.case_decision_preview
        ORDER BY shop_loses_xof`;
      expect([...previews]).toEqual([
        { loses: 10_000, owes: 0 },
        { loses: null, owes: 0 },
      ]);
      // The server before it still runs for a minute (T59), and says nothing of what a shop owes.
      await sql`
        INSERT INTO app.case_decision_preview (id, case_id, operator_id, refund_xof, shop_loses_xof, still_held_by,
                                               created_at, expires_at)
        SELECT ${randomId("dpv")}, case_id, operator_id, 15000, 10000, '{}', created_at, expires_at
        FROM app.case_decision_preview WHERE refund_xof IS NULL`;
      expect([...(await sql`SELECT waits_for, version FROM app.refund`)]).toEqual([{ waits_for: null, version: 1 }]);
      const sent = { state: "submitted", to_send: false, first_sent_at: LAST, sent_at: LAST, updated_at: LAST };
      const [left] = await sql`
        UPDATE app.refund SET ${sql({ ...sent, version: 2 })} WHERE id = ${refund} RETURNING state`;
      expect(left).toEqual({ state: "submitted" });
      expect([...(await sql`SELECT debt_id FROM app.support_case`)]).toEqual([{ debt_id: null }]);

      await migrate(sql, MIGRATIONS);
      // The server before 0069 says what the shop would owe, and nothing of a payout: it never offers to wait for one.
      await sql`
        INSERT INTO app.case_decision_preview (id, case_id, operator_id, refund_xof, shop_loses_xof, shop_owes_xof,
                                               still_held_by, created_at, expires_at)
        SELECT ${randomId("dpv")}, case_id, operator_id, 15000, 0, 15000, '{}', created_at, expires_at
        FROM app.case_decision_preview WHERE refund_xof IS NULL`;
      const waiting = await sql`SELECT waits_for_payout AS waits, count(*)::int AS previews
                                FROM app.case_decision_preview GROUP BY 1`;
      expect([...waiting]).toEqual([{ waits: false, previews: 4 }]);
    }),
  );
  it(
    "leave a case already decided for its buyer as it was, and let it be contested and answered",
    onScratch(async (sql) => {
      await migrate(sql, await migrationsUpTo(67));
      await newBooks(sql);
      const operator = randomId("usr");
      // The report is opened later than the sale (../money/debt-rows.ts).
      const [read, resolved, contested, ends] = ["05", "06", "07", "08"].map((day) => `2027-01-${day}T08:00:00Z`);
      const decided = await sql.begin(async (tx) => {
        const { id } = await branch(tx);
        const [at] = await tx<[{ zone: string; merchant: string }]>`
          SELECT zone_id AS zone, merchant_id AS merchant FROM app.branch WHERE id = ${id}`;
        const { order } = plant(tx, { branch: id, zone: at.zone, variant: await variant(tx) });
        const { id: sale, paid, priced, ended } = await order({ share_waits_hours: 48 });
        await priced();
        const { caseId } = await reported(tx, { order: sale, debit: paid }, "defective", {
          ...{ id: randomId("bca"), reference: reference(), branch_id: id, merchant_id: at.merchant, kind: "dispute" },
          ...{ order_id: sale, state: "open", version: 1, opened_at: AT, updated_at: AT },
        });
        await ended("not_supplied", "share_owed_back");
        for (const [amount, reason] of [
          [5_000, "price_difference"],
          [10_000, "dispute"],
        ] as const)
          await tx`
            INSERT INTO app.refund (id, reference, provider, environment, simulated, debit_id, amount_xof, currency, reason,
                                    owed_since, created_at, state, to_send, version, updated_at)
            VALUES (${randomId("rfd")}, ${reference()}, 'simulated', 'simulation', true, ${paid}, ${amount}, 'XOF',
                    ${reason}, ${LATER}, ${LATER}, 'due', true, 1, ${LATER})`;
        await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${operator}, 1, ${AT}, ${AT})`;
        const preview = randomId("dpv");
        await tx`
          INSERT INTO app.case_decision_preview (id, case_id, operator_id, refund_xof, shop_loses_xof, still_held_by,
                                                 created_at, expires_at)
          VALUES (${preview}, ${caseId}, ${operator}, 10000, 10000, '{}', ${read ?? ""}, ${ends ?? ""})`;
        const decision = {
          ...{ state: "resolved", outcome: "closed", resolution_message: "Vous êtes remboursé.", version: 2 },
          ...{ resolution_reason: "Vu.", resolved_by: operator, resolved_at: resolved, updated_at: resolved },
          ...{ decision: "given_back", decision_preview_id: preview, given_back_xof: 10_000 },
        };
        await tx`UPDATE app.support_case SET ${tx(decision)} WHERE id = ${caseId}`;
        const side = {
          state: "resolved",
          outcome: "given_back",
          not_paid_xof: 10_000,
          decided_at: resolved,
          version: 2,
        };
        await tx`UPDATE app.branch_case SET ${tx({ ...side, updated_at: resolved })} WHERE case_id = ${caseId}`;
        return caseId;
      });
      await migrate(sql, MIGRATIONS);
      expect([...(await sql`SELECT count(*)::int AS debts FROM app.shop_debt`)]).toEqual([{ debts: 0 }]);
      const appealed = {
        state: "appealed",
        appeal_statement: "Je n'ai rien reçu.",
        appealed_at: contested,
        version: 3,
      };
      const answered = {
        appeal_answer: "Il est parti.",
        appeal_reason: "Vu.",
        answered_by: operator,
        answered_at: contested,
      };
      for (const step of [appealed, { ...answered, state: "resolved", version: 4 }])
        await sql`UPDATE app.support_case SET ${sql({ ...step, updated_at: contested })} WHERE id = ${decided}`;
      expect([...(await sql`SELECT state, version FROM app.support_case`)]).toEqual([
        { state: "resolved", version: 4 },
      ]);
    }),
  );
});

describe("0077 on the shops sent or decided before it (FQ88, FQ146; docs/plans/stage-4-branch-check.md section 2)", () => {
  it(
    "keeps public each address that was, and gives the others a check of their own",
    onScratch(async (sql) => {
      await migrate(sql, await migrationsUpTo(76));
      const branches = new Map<string, { first: string; between: string; second: string }>();
      // `reopened`: approved, then taken up again and sent once more. Its addresses are those of its approval.
      await sql.begin(async (tx) => {
        for (const case_ of [
          "draft",
          "submitted",
          "needs_information",
          "approved",
          "restricted",
          "rejected",
          "reopened",
        ]) {
          const status = case_ === "reopened" ? "submitted" : case_;
          const one = await branch(tx, AT);
          // Added after the file was sent and before Studio's decision: public until now, where there was one.
          const between = await branch(tx, BETWEEN, one.merchant);
          const two = await branch(tx, LAST, one.merchant);
          branches.set(case_, { first: one.id, between: between.id, second: two.id });
          const verification = randomId("ver");
          const decided = ["approved", "restricted"].includes(status);
          await tx`
            INSERT INTO app.verification (id, merchant_id, status, permitted_activities, requested_items, reason, version,
                                          submitted_at, decided_at, created_at, updated_at)
            VALUES (${verification}, ${one.merchant}, ${status}, '{}', '[]'::jsonb, NULL, 2,
                    ${status === "draft" ? null : LATER}, ${decided ? DECIDED : null}, ${AT}, ${AT})`;
          if (status !== "draft") {
            await tx`
              INSERT INTO app.verification_event (id, verification_id, status, by_party, actor_id, requested_items,
                                                  permitted_activities, request_id, occurred_at, version)
              VALUES (${randomId("evt")}, ${verification}, 'submitted', 'merchant', 'usr_x', '[]'::jsonb, '{}', ${REQUEST},
                      ${LATER}, 2)`;
          }
          if (case_ === "reopened") {
            await tx`
              INSERT INTO app.verification_event (id, verification_id, status, by_party, actor_id, requested_items,
                                                  permitted_activities, request_id, occurred_at, version)
              VALUES (${randomId("evt")}, ${verification}, 'approved', 'studio', 'usr_x', '[]'::jsonb,
                      '{answer_requests}', ${REQUEST}, ${DECIDED}, 3)`;
          }
        }
      });
      const published = async () => sql<{ id: string; published: boolean }[]>`
        SELECT id, app.branch_published(id) AS published FROM app.branch ORDER BY id`;
      const before = await published();
      await migrate(sql, MIGRATIONS);
      expect(await published()).toEqual(before);
      // Four of them: the first and the one added before the decision, of the shop approved and of the one restricted.
      expect(before.filter((one) => one.published)).toHaveLength(4);
      for (const [status, { first, between, second }] of branches) {
        const [row] = await sql<Record<"first" | "between" | "second", string | null>[]>`
          SELECT app.branch_check_state(${first}) AS first, app.branch_check_state(${between}) AS between,
                 app.branch_check_state(${second}) AS second`;
        const draft = status === "draft";
        const judged = draft || ["approved", "restricted", "reopened"].includes(status);
        expect(row, status).toEqual({
          first: null,
          between: judged ? null : "to_send",
          second: draft ? null : "to_send",
        });
      }
    }),
  );
});

describe("the first use of an access token, on the tokens issued before it was kept (ADR-080, FQ147; T59)", () => {
  it(
    "counts each as used, and nothing of a refresh token",
    onScratch(async (sql) => {
      await migrate(sql, await migrationsUpTo(await before("session_token_used")));
      const [user, session] = [randomId("usr"), randomId("ses")];
      const hash = (letter: string) => Buffer.from(letter.repeat(32));
      await sql`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${AT}, ${AT})`;
      await sql`
        INSERT INTO app.session (id, user_id, client, installation_id, created_at)
        VALUES (${session}, ${user}, 'app', '3f0c6f0e-6d1b-4e0f-9d56-0a4b1c2d3e4f', ${AT})`;
      await sql`
        INSERT INTO app.session_token (token_hash, session_id, kind, issued_at, expires_at, spent_at, successor_seed)
        VALUES (${hash("a")}, ${session}, 'access', ${AT}, ${LATER}, NULL, NULL),
               (${hash("r")}, ${session}, 'refresh', ${AT}, ${LAST}, ${LATER}, ${hash("s")}),
               (${hash("n")}, ${session}, 'refresh', ${LATER}, ${LAST}, NULL, NULL)`;
      await migrate(sql, MIGRATIONS);
      const rows = await sql<{ kind: string; at_issue: boolean | null }[]>`
        SELECT kind, used_at = issued_at AS at_issue FROM app.session_token ORDER BY kind, issued_at`;
      expect([...rows]).toEqual([
        { kind: "access", at_issue: true },
        { kind: "refresh", at_issue: null },
        { kind: "refresh", at_issue: null },
      ]);
    }),
  );
});

describe("0111 on the products shops listed before it (ADR-099, FQ163; T59; docs/plans/stage-6-boutiques.md)", () => {
  it(
    "counts each one there, or out, as there since it was listed, so that none is news; the server of before goes on",
    onScratch(async (sql) => {
      await migrate(sql, await migrationsUpTo(await before("product_back")));
      const listed = new Map<string, string>();
      const HERE = "2026-12-24T08:40:00Z";
      const later = (hours: number) => new Date(Date.parse(HERE) + hours * 3_600_000).toISOString();
      // As the server of before writes a registration, and its change.
      const list = (tx: TransactionSql, shop: string, pack: string, state: string, availability: string) =>
        tx<{ id: string }[]>`
          INSERT INTO app.branch_product (id, branch_id, variant_id, condition, state, availability, confirmed_at,
                                          registered_at, updated_at, version)
          VALUES (${randomId("bpr")}, ${shop}, ${pack}, 'new', ${state}, ${availability}, ${HERE}, ${HERE}, ${HERE}, 1)
          RETURNING id`;
      const say = (id: string, availability: string, hours: number) => sql`
        UPDATE app.branch_product SET availability = ${availability}, version = version + 1, updated_at = ${later(hours)}
        WHERE id = ${id}`;
      const shop = await sql.begin(async (tx) => {
        const { id } = await branch(tx);
        for (const availability of ["available", "unavailable", "unknown", "gone"]) {
          const [row] = await list(
            tx,
            id,
            await variant(tx),
            "active",
            availability === "gone" ? "available" : availability,
          );
          listed.set(availability, row?.id ?? "");
        }
        await tx`UPDATE app.branch_product SET state = 'removed', version = 2, updated_at = ${later(1)}
                 WHERE id = ${listed.get("gone") ?? ""}`;
        return id;
      });
      await migrate(sql, MIGRATIONS);
      const times = async (what: string) => {
        const [row] = await sql<{ there: Date | null; out: Date | null; back: Date | null; version: number }[]>`
          SELECT available_at AS there, out_since AS out, back_at AS back, version FROM app.branch_product
          WHERE id = ${listed.get(what) ?? ""}`;
        return [row?.there, row?.out, row?.back]
          .map((time) => time?.toISOString() ?? null)
          .concat(String(row?.version));
      };
      const since = later(0);
      expect(await times("available")).toEqual([since, null, null, "1"]);
      expect(await times("unavailable")).toEqual([since, null, null, "1"]);
      expect(await times("unknown")).toEqual([null, null, null, "1"]);
      expect(await times("gone")).toEqual([since, null, null, "2"]);
      // The guard set aside for that one statement is back.
      expect(
        await sql.begin((tx) =>
          sqlState(tx, (sp) => sp`UPDATE app.branch_product SET registered_at = ${LATER} WHERE branch_id = ${shop}`),
        ),
      ).toBe(REFUSED);
      // What the server of before writes from here on is timed too.
      await say(listed.get("available") ?? "", "unavailable", 2);
      await say(listed.get("unknown") ?? "", "available", 2);
      const [added] = await sql.begin(async (tx) => list(tx, shop, await variant(tx), "active", "available"));
      listed.set("added", added?.id ?? "");
      expect(await times("available")).toEqual([since, later(2), null, "2"]);
      expect(await times("unknown")).toEqual([later(2), null, null, "2"]);
      expect(await times("added")).toEqual([since, null, null, "1"]);
      await say(listed.get("available") ?? "", "available", 8);
      expect(await times("available")).toEqual([since, null, later(8), "3"]);
    }),
  );
});
