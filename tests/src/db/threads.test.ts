// A request's threads hold the shapes db/migrations/0026_threads.sql gives them, whatever the API sends
// (docs/plans/stage-2-threads.md section 2; spec §5, §19; FQ48; T10, T13, T46, T59): one thread per request
// and branch, opened by one side, kept as opened; each message its thread's, its side, the account that
// sent it and the delivery id that account chose (once per account), a trimmed text of at most 1 000
// characters, written shown and only ever hidden, once, never changed or removed; each report of the other
// side's message, keeping its text as sent, a reason Studio knows and the reporter's note, kept as received.
// No budget, phone or name. The read limit's third scope and a thread's three events. Row-level security
// is on, as on every `app` table (closed.test.ts). Each test writes its own rows, with random ids, in a
// transaction that is rolled back.
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { randomId } from "../random.ts";

const sql = appSql(2);
afterAll(() => sql.end({ timeout: 5 }));

const AT = "2026-12-02T08:40:00Z";
const BEFORE = "2026-12-02T08:39:00Z";
const LATER = "2026-12-02T09:40:00Z";
const WEEK = "2026-12-09T08:40:00Z";
const CHECK = "23514";
const FOREIGN = "23503";
const UNIQUE = "23505";
const REFUSED = "23000";
const REQUEST = `req_${"c".repeat(22)}`;

const id = (prefix: string) => randomId(prefix);
const reference = () => {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const pick = () => Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  return `${pick()}-${pick()}`;
};

interface World {
  readonly int: string;
  readonly usr: string;
  readonly clerk: string;
  readonly brn: string;
  readonly rivalBrn: string;
}

/** A buyer's active request, and two shops' branches in its zone; a clerk of the first. */
async function world(tx: TransactionSql): Promise<World> {
  const [usr, clerk, cat, prd, vrt, loc, zon, int] = [
    id("usr"),
    id("usr"),
    id("cat"),
    id("prd"),
    id("var"),
    id("loc"),
    id("zon"),
    id("int"),
  ];
  for (const user of [usr, clerk])
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category (id, name, active, created_at, updated_at)
           VALUES (${cat}, ${`Rayon ${cat}`}, true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.category_schema (category_id, number, state, attributes, saved_at, saved_by,
                                            published_at, published_by)
           VALUES (${cat}, 1, 'draft', '[]'::jsonb, ${AT}, 'usr_admin', NULL, NULL)`;
  await tx`UPDATE app.category_schema SET state = 'published', published_at = ${AT}, published_by = 'usr_admin'
           WHERE category_id = ${cat} AND number = 1`;
  await tx`INSERT INTO app.product (id, category_id, name, name_key, created_at)
           VALUES (${prd}, ${cat}, 'Smart TV', ${`smart tv ${prd.slice(-6).toLowerCase()}`}, ${AT})`;
  await tx`
    INSERT INTO app.variant (id, product_id, label, pack_count, specs, equivalence_key, search_text, status, version,
                             created_at, updated_at)
    VALUES (${vrt}, ${prd}, ${`Smart TV · ${vrt}`}, 1, '[]'::jsonb, ${id("key")}, 'smart tv', 'active', 1, ${AT},
            ${AT})`;
  await tx`SELECT app.adopt_catalog_variant(${vrt}, ${AT}, NULL)`;
  await tx`INSERT INTO app.locality (id, name, country_code, time_zone, active, created_at, updated_at)
           VALUES (${loc}, ${`Ville ${loc}`}, 'BF', 'Africa/Ouagadougou', true, ${AT}, ${AT})`;
  await tx`INSERT INTO app.zone (id, locality_id, name, active, created_at, updated_at)
           VALUES (${zon}, ${loc}, 'Gounghin', true, ${AT}, ${AT})`;
  const shop = async (name: string) => {
    const [mer, brn] = [id("mer"), id("brn")];
    await tx`INSERT INTO app.merchant (id, business_name, business_phone_e164, version, created_at, updated_at)
             VALUES (${mer}, ${name}, '+22670123456', 1, ${AT}, ${AT})`;
    await tx`
      INSERT INTO app.branch (id, merchant_id, public_id, name, zone_id, locality_id, address, hours, version,
                              created_at, updated_at)
      VALUES (${brn}, ${mer}, ${id("bq")}, ${name}, ${zon}, ${loc}, 'Rue 12', '[]'::jsonb, 1, ${AT}, ${AT})`;
    return brn;
  };
  const brn = await shop("Maison Awa");
  const rivalBrn = await shop("Wend Électro");
  await tx`
    INSERT INTO app.intent (id, user_id, reference, state, revision, routing, max_total_xof, description, version,
                            expires_at, created_at, updated_at)
    VALUES (${int}, ${usr}, ${reference()}, 'active', 1, 1, 175000, 'Un téléviseur pour le salon', 1, ${WEEK},
            ${AT}, ${AT})`;
  await tx`
    INSERT INTO app.intent_revision (intent_id, revision, entry_id, entry_version, requirements, condition, quantity,
                                     warranty, accepts_alternatives, created_at)
    VALUES (${int}, 1, ${vrt}, 1, '[]'::jsonb, 'new', 1, 'preferred', false, ${AT})`;
  return { int, usr, clerk, brn, rivalBrn };
}

/** Opens the thread between `w.int` and `branch`, by `side`. */
const opened =
  (w: World, branch: string, side = "branch", thr = id("thr")) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.thread (id, intent_id, branch_id, opened_by, created_at)
       VALUES (${thr}, ${w.int}, ${branch}, ${side}, ${AT})`;

interface Sent {
  readonly id?: string;
  readonly author?: string;
  readonly by?: string;
  readonly delivery?: string;
  readonly body?: string;
  readonly at?: string;
  readonly hidden?: string | null;
}

/** Sends a message in `thr`: the buyer's unless said, with a fresh delivery id. */
const sent =
  (w: World, thr: string, message: Sent = {}) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.thread_message (id, thread_id, author, sent_by, delivery_id, body, sent_at, hidden_at)
       VALUES (${message.id ?? id("msg")}, ${thr}, ${message.author ?? "buyer"},
               ${message.by ?? (message.author === "branch" ? w.clerk : w.usr)},
               ${message.delivery ?? randomUUID()}, ${message.body ?? "Il est encore sous garantie ?"},
               ${message.at ?? AT}, ${message.hidden ?? null})`;

interface Reported {
  readonly message: string;
  readonly thread: string;
  readonly side?: string;
  readonly by?: string;
  readonly reason?: string;
  readonly note?: string | null;
  readonly body?: string;
}

/** Reports a message: by the branch's clerk unless said, keeping the buyer's default text. */
const reported = (w: World, report: Reported) => (sp: TransactionSql) =>
  sp`INSERT INTO app.thread_message_report (id, message_id, thread_id, reported_by, user_id, reason, note, body,
                                            created_at)
     VALUES (${id("rpt")}, ${report.message}, ${report.thread}, ${report.side ?? "branch"},
             ${report.by ?? (report.side === "buyer" ? w.usr : w.clerk)}, ${report.reason ?? "contact_details"},
             ${report.note === undefined ? "Il donne son numéro" : report.note},
             ${report.body ?? "Il est encore sous garantie ?"}, ${LATER})`;

const columns = async (table: string) =>
  (
    await sql<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'app' AND table_name = ${table} ORDER BY column_name`
  ).map((column) => column.column_name);

describe("app.thread", () => {
  it("is one per request and branch, opened by the buyer or the branch, of a request and a branch that exist", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      await opened(w, w.brn)(tx);
      expect(await sqlState(tx, opened(w, w.brn, "buyer"))).toBe(UNIQUE);
      expect(await sqlState(tx, opened(w, w.rivalBrn, "buyer"))).toBe("none");
      expect(await sqlState(tx, opened({ ...w, int: id("int") }, w.brn))).toBe(FOREIGN);
      expect(await sqlState(tx, opened(w, id("brn")))).toBe(FOREIGN);
      const other = await world(tx);
      expect(await sqlState(tx, opened(other, other.brn, "studio"))).toBe(CHECK);
    });
  });

  it("is kept as opened: no update, delete or truncate", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const thr = id("thr");
      await opened(w, w.brn, "branch", thr)(tx);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.thread SET opened_by = 'buyer' WHERE id = ${thr}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.thread SET branch_id = ${w.rivalBrn} WHERE id = ${thr}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.thread WHERE id = ${thr}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.thread CASCADE`)).toBe(REFUSED);
      expect(await tx`SELECT opened_by FROM app.thread WHERE id = ${thr}`).toEqual([{ opened_by: "branch" }]);
    });
  });
});

describe("app.thread_seen", () => {
  it("is one per thread, moves only forward, and holds a thread and a time alone (0048; T8, T13)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const [thr, other] = [id("thr"), id("thr")];
      await opened(w, w.brn, "branch", thr)(tx);
      await opened(w, w.rivalBrn, "branch", other)(tx);
      const seen = (thread: string) => (sp: TransactionSql) =>
        sp`INSERT INTO app.thread_seen (thread_id, seen_until) VALUES (${thread}, ${AT})`;
      const moved = (to: string) => (sp: TransactionSql) =>
        sp`UPDATE app.thread_seen SET seen_until = ${to} WHERE thread_id = ${thr}`;
      expect(await sqlState(tx, seen(id("thr")))).toBe(FOREIGN);
      await seen(thr)(tx);
      expect(await sqlState(tx, seen(thr))).toBe(UNIQUE);
      for (const to of [BEFORE, AT]) expect(await sqlState(tx, moved(to))).toBe(REFUSED);
      expect(await sqlState(tx, moved(LATER))).toBe("none");
      expect(
        await sqlState(
          tx,
          (sp) => sp`UPDATE app.thread_seen SET thread_id = ${other}, seen_until = ${WEEK} WHERE thread_id = ${thr}`,
        ),
      ).toBe(REFUSED);
    });
    expect(await columns("thread_seen")).toEqual(["seen_until", "thread_id"]);
  });
});

describe("app.thread_message", () => {
  it("is its thread's, by a side, from an account, its text trimmed and at most 1 000 characters", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const thr = id("thr");
      await opened(w, w.brn, "branch", thr)(tx);
      expect(await sqlState(tx, sent(w, thr))).toBe("none");
      expect(await sqlState(tx, sent(w, thr, { author: "branch", body: "Oui, un an." }))).toBe("none");
      expect(await sqlState(tx, sent(w, thr, { body: "é".repeat(1000) }))).toBe("none");
      for (const body of ["", " Bonjour", "Bonjour ", "\nBonjour", "é".repeat(1001)]) {
        expect(await sqlState(tx, sent(w, thr, { body })), JSON.stringify(body)).toBe(CHECK);
      }
      expect(await sqlState(tx, sent(w, thr, { author: "studio" }))).toBe(CHECK);
      expect(await sqlState(tx, sent(w, id("thr")))).toBe(FOREIGN);
      expect(await sqlState(tx, sent(w, thr, { by: id("usr") }))).toBe(FOREIGN);
    });
  });

  it("is once per account and delivery id, a delivery id of 1 to 255 characters (spec §5)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const thr = id("thr");
      const rival = id("thr");
      await opened(w, w.brn, "branch", thr)(tx);
      await opened(w, w.rivalBrn, "buyer", rival)(tx);
      const delivery = randomUUID();
      await sent(w, thr, { delivery })(tx);
      expect(await sqlState(tx, sent(w, thr, { delivery, body: "Autre chose" }))).toBe(UNIQUE);
      expect(await sqlState(tx, sent(w, rival, { delivery }))).toBe(UNIQUE);
      // Another account may choose the same one.
      expect(await sqlState(tx, sent(w, thr, { delivery, author: "branch" }))).toBe("none");
      expect(await sqlState(tx, sent(w, thr, { delivery: "" }))).toBe(CHECK);
      expect(await sqlState(tx, sent(w, thr, { delivery: "k".repeat(255) }))).toBe("none");
      expect(await sqlState(tx, sent(w, thr, { delivery: "k".repeat(256) }))).toBe(CHECK);
    });
  });

  it("is sent shown, and only becomes hidden, once, no earlier than sent; never changed, removed or truncated (spec §19)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const thr = id("thr");
      const msg = id("msg");
      await opened(w, w.brn, "branch", thr)(tx);
      expect(await sqlState(tx, sent(w, thr, { hidden: LATER }))).toBe(REFUSED);
      await sent(w, thr, { id: msg })(tx);
      const change = (set: (sp: TransactionSql) => Promise<unknown>) => sqlState(tx, set);
      expect(await change((sp) => sp`UPDATE app.thread_message SET body = 'Rien' WHERE id = ${msg}`)).toBe(REFUSED);
      expect(
        await change(
          (sp) => sp`UPDATE app.thread_message SET author = 'branch', sent_by = ${w.clerk} WHERE id = ${msg}`,
        ),
      ).toBe(REFUSED);
      expect(
        await change((sp) => sp`UPDATE app.thread_message SET hidden_at = ${LATER}, body = 'Rien' WHERE id = ${msg}`),
      ).toBe(REFUSED);
      expect(await change((sp) => sp`UPDATE app.thread_message SET hidden_at = ${BEFORE} WHERE id = ${msg}`)).toBe(
        CHECK,
      );
      expect(await change((sp) => sp`UPDATE app.thread_message SET hidden_at = ${LATER} WHERE id = ${msg}`)).toBe(
        "none",
      );
      expect(await change((sp) => sp`UPDATE app.thread_message SET hidden_at = NULL WHERE id = ${msg}`)).toBe(REFUSED);
      expect(await change((sp) => sp`UPDATE app.thread_message SET hidden_at = ${WEEK} WHERE id = ${msg}`)).toBe(
        REFUSED,
      );
      expect(await change((sp) => sp`DELETE FROM app.thread_message WHERE id = ${msg}`)).toBe(REFUSED);
      expect(await change((sp) => sp`TRUNCATE app.thread_message CASCADE`)).toBe(REFUSED);
      expect(await tx`SELECT body, hidden_at IS NOT NULL AS hidden FROM app.thread_message WHERE id = ${msg}`).toEqual([
        { body: "Il est encore sous garantie ?", hidden: true },
      ]);
    });
  });
});

describe("app.thread_message_report", () => {
  it("is of the other side's message in its own thread, keeping its text as sent, a reason Studio knows, a trimmed note", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const thr = id("thr");
      const rival = id("thr");
      const mine = id("msg");
      const theirs = id("msg");
      await opened(w, w.brn, "branch", thr)(tx);
      await opened(w, w.rivalBrn, "buyer", rival)(tx);
      await sent(w, thr, { id: mine })(tx);
      await sent(w, thr, { id: theirs, author: "branch", body: "Appelez-moi" })(tx);
      expect(await sqlState(tx, reported(w, { message: mine, thread: thr }))).toBe("none");
      expect(
        await sqlState(tx, reported(w, { message: theirs, thread: thr, side: "buyer", body: "Appelez-moi" })),
      ).toBe("none");
      // Twice, by the same side: each report is its own.
      expect(await sqlState(tx, reported(w, { message: mine, thread: thr, reason: "spam", note: null }))).toBe("none");
      // One's own side's message, or a text that isn't the message's.
      expect(await sqlState(tx, reported(w, { message: mine, thread: thr, side: "buyer" }))).toBe(REFUSED);
      expect(await sqlState(tx, reported(w, { message: mine, thread: thr, body: "Autre chose" }))).toBe(REFUSED);
      // In another thread, or a message that isn't there.
      expect(await sqlState(tx, reported(w, { message: mine, thread: rival }))).toBe(FOREIGN);
      expect(await sqlState(tx, reported(w, { message: id("msg"), thread: thr }))).toBe(REFUSED);
      // A reason or side Studio doesn't know, a note untrimmed or too long, an account that isn't there.
      expect(await sqlState(tx, reported(w, { message: mine, thread: thr, reason: "rude" }))).toBe(CHECK);
      expect(await sqlState(tx, reported(w, { message: mine, thread: thr, side: "studio", by: w.usr }))).toBe(CHECK);
      for (const note of ["", " Numéro", "n".repeat(501)]) {
        expect(await sqlState(tx, reported(w, { message: mine, thread: thr, note })), note.slice(0, 8)).toBe(CHECK);
      }
      expect(await sqlState(tx, reported(w, { message: mine, thread: thr, by: id("usr") }))).toBe(FOREIGN);
      // A message Studio hid takes no new report (0034): nothing is left to hide.
      await tx`UPDATE app.thread_message SET hidden_at = ${LATER} WHERE id = ${mine}`;
      expect(await sqlState(tx, reported(w, { message: mine, thread: thr }))).toBe(REFUSED);
    });
  });

  it("is kept as received: no update, delete or truncate", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const thr = id("thr");
      const msg = id("msg");
      await opened(w, w.brn, "branch", thr)(tx);
      await sent(w, thr, { id: msg })(tx);
      await reported(w, { message: msg, thread: thr })(tx);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.thread_message_report SET reason = 'spam' WHERE message_id = ${msg}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.thread_message_report WHERE message_id = ${msg}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.thread_message_report`)).toBe(REFUSED);
    });
  });

  it("is decided once, whole, never before it came, agreeing with its message: hidden by the decision, or shown (0034)", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      const thr = id("thr");
      const [kept, hidden] = [id("msg"), id("msg")];
      await opened(w, w.brn, "branch", thr)(tx);
      for (const msg of [kept, hidden]) {
        await sent(w, thr, { id: msg })(tx);
        await reported(w, { message: msg, thread: thr })(tx);
      }
      const decide =
        (msg: string, at: string, outcome: string | null, reason: string | null = "Rien", by: string | null = w.usr) =>
        (sp: TransactionSql) =>
          sp`UPDATE app.thread_message_report
             SET decided_at = ${at}, outcome = ${outcome}, decision_reason = ${reason}, decided_by = ${by}
             WHERE message_id = ${msg}`;
      const hide = (msg: string, at: string) => (sp: TransactionSql) =>
        sp`UPDATE app.thread_message SET hidden_at = ${at} WHERE id = ${msg}`;
      // Whole, a known outcome, a trimmed reason, an operator who's there, never before the report.
      expect(await sqlState(tx, decide(kept, LATER, null))).toBe(CHECK);
      expect(await sqlState(tx, decide(kept, LATER, "kept", null))).toBe(CHECK);
      expect(await sqlState(tx, decide(kept, LATER, "removed"))).toBe(CHECK);
      expect(await sqlState(tx, decide(kept, LATER, "kept", " Rien"))).toBe(CHECK);
      expect(await sqlState(tx, decide(kept, LATER, "kept", "Rien", id("usr")))).toBe(FOREIGN);
      expect(await sqlState(tx, decide(kept, BEFORE, "kept"))).toBe(CHECK);
      // Hidden only with the message hidden at that instant; kept only while it's shown.
      expect(await sqlState(tx, decide(hidden, WEEK, "hidden"))).toBe(REFUSED);
      for (const [at, outcome] of [
        [WEEK, "kept"],
        [LATER, "hidden"],
      ] as const) {
        expect(
          await sqlState(tx, async (sp) => {
            await hide(hidden, WEEK)(sp);
            await decide(hidden, at, outcome)(sp);
          }),
          `${outcome} at ${at}`,
        ).toBe(REFUSED);
      }
      await hide(hidden, WEEK)(tx);
      await decide(hidden, WEEK, "hidden")(tx);
      await decide(kept, LATER, "kept")(tx);
      // Once decided: never again, never undone, the report itself unchanged.
      expect(await sqlState(tx, decide(kept, WEEK, "kept"))).toBe(REFUSED);
      expect(await sqlState(tx, decide(kept, LATER, null, null, null))).toBe(REFUSED);
      expect(
        await sqlState(tx, (sp) => sp`UPDATE app.thread_message_report SET note = 'Autre' WHERE message_id = ${kept}`),
      ).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.thread_message_report WHERE message_id = ${hidden}`)).toBe(
        REFUSED,
      );
      expect(
        await tx`SELECT message_id, outcome FROM app.thread_message_report WHERE thread_id = ${thr} ORDER BY outcome`,
      ).toEqual([
        { message_id: hidden, outcome: "hidden" },
        { message_id: kept, outcome: "kept" },
      ]);
    });
  });
});

describe("a thread's columns", () => {
  it("hold ids, sides, texts and times only: no budget, phone or name (FQ48; T13)", async () => {
    expect(await columns("thread")).toEqual(["branch_id", "created_at", "id", "intent_id", "opened_by"]);
    expect(await columns("thread_message")).toEqual([
      "author",
      "body",
      "delivery_id",
      "hidden_at",
      "id",
      "sent_at",
      "sent_by",
      "thread_id",
    ]);
    expect(await columns("thread_message_report")).toEqual([
      "body",
      "created_at",
      "decided_at",
      "decided_by",
      "decision_reason",
      "id",
      "message_id",
      "note",
      "outcome",
      "reason",
      "reported_by",
      "thread_id",
      "user_id",
    ]);
  });
});

describe("the read limit's third scope", () => {
  it("takes an account's messages beside its previews and counts", async () => {
    await rolledBack(sql, async (tx) => {
      const w = await world(tx);
      await tx`INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
               VALUES (${w.usr}, 'thread_messages', ${AT}, 1), (${w.usr}, 'intent_preview', ${AT}, 1),
                      (${w.usr}, 'catalog_counts', ${AT}, 1), (${w.usr}, 'thread_reports', ${AT}, 1)`;
      const [row] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM app.read_limit WHERE user_id = ${w.usr}`;
      expect(row?.n).toBe(4);
      expect(
        await sqlState(
          tx,
          (sp) => sp`INSERT INTO app.read_limit (user_id, scope, window_started_at, reads)
                     VALUES (${w.clerk}, 'thread_reads', ${AT}, 1)`,
        ),
      ).toBe(CHECK);
    });
  });
});

describe("a thread's events", () => {
  it("are opened, a message sent and a message reported, each about the thread", async () => {
    await rolledBack(sql, async (tx) => {
      const event =
        (type: string, aggregate = "thread") =>
        (sp: TransactionSql) =>
          sp`INSERT INTO app.outbox_event (event_id, event_type, aggregate_type, aggregate_id, aggregate_version,
                                         occurred_at, correlation_id, schema_version, payload)
           VALUES (${id("evt")}, ${type}, ${aggregate}, 'thr_x', 1, ${AT}, ${REQUEST}, 1,
                   ${sp.json({ thread_id: "thr_x" })})`;
      for (const type of ["thread.opened", "thread.message_sent", "thread.message_reported"]) {
        expect(await sqlState(tx, event(type)), type).toBe("none");
      }
      expect(await sqlState(tx, event("thread.closed"))).toBe(CHECK);
      expect(await sqlState(tx, event("thread.opened", "message"))).toBe(CHECK);
    });
  });
});
