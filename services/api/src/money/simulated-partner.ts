// The simulated payment partner itself (ADR-009, ADR-076; T44; docs/plans/stage-4-partner.md): a stand-in for a
// company outside Mon Bro, on `dev` and in the tests alone. It keeps its own books (db/dev/simulated_partner.sql,
// simulated_pages.sql), which nothing else of ours reads, and speaks as a partner would: a text for each answer, a signed
// message for each event, a statement for each day. ./simulated-adapter.ts reads those texts as it would a real partner's.
//
// A payment for a place in a Plan d'offre is asked for on a page of its own (./simulated-page.ts), which ends with the
// place's time: until someone answers there it's in progress, and with no answer nothing is taken (FQ21).
//
// It holds no phone, name or account number, not even of an account it checks, and no money: whoever shows what it says shows
// « Simulation — aucun argent réel », from the record's `simulated` (T44).
import { createHmac, randomBytes, randomInt } from "node:crypto";
import type { Sql, TransactionSql } from "postgres";

import { sameHash } from "../auth/tokens.ts";
import { newId } from "../ids.ts";
import type { Clock, Environment } from "../time/clock.ts";
import { contractInstant, dayOf, later, pgInstant } from "../time/instants.ts";
import {
  PartnerReferenceReused,
  PartnerUnreachable,
  type AccountQuestion,
  type CollectionInstruction,
  type Delivery,
  type InstructionKind,
  type PayoutInstruction,
  type RefundInstruction,
} from "./partner.ts";
import { canPlay, outcomeOf, type Outcome, type OutcomeName } from "./simulated-outcomes.ts";

/** The tables of db/dev/simulated_partner.sql. */
const TABLES = ["simulated_play", "simulated_movement", "simulated_message", "simulated_misstatement"];
/** The table of db/dev/simulated_pages.sql, made after them. */
const PAGES = "simulated_page";

/**
 * Whether the simulated partner's books are in this database, once, at start. Only `dev` may have them: any other
 * environment refuses to run beside them, as it does beside the dev clock (T5, T44). `dev` has none until the
 * script `money` first makes them.
 */
export async function simulatedPartnerPresent(environment: Environment, sql: Sql): Promise<boolean> {
  // From the catalog, so neither the search path nor a privilege can hide a table.
  const rows = await sql<{ name: string }[]>`
    SELECT c.relname AS name FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'app' AND c.relname = ANY(${[...TABLES, PAGES]})`;
  if (rows.length > 0 && environment !== "dev") {
    throw new Error(
      `money: ${environment} refuses the simulated partner, and this database has its books (T44, ADR-009)`,
    );
  }
  return TABLES.every((table) => rows.some(({ name }) => name === table));
}
/** Whether it has its pages too: the script `money` makes them, in books made before it had any. */
export async function simulatedPagesPresent(tx: Sql | TransactionSql): Promise<boolean> {
  const [found] = await tx<{ there: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = 'app' AND c.relname = ${PAGES}) AS there`;
  return found?.there ?? false;
}

/** The account's one network, and its one currency. */
const NETWORK = "Réseau A";
/** What it takes payments from. */
export const SIMULATED_NETWORK = { id: "reseau_a", name: NETWORK } as const;
/** What it pays out to, and the most it pays there at once: it turns down more. */
export const PAYOUT_NETWORK = { ...SIMULATED_NETWORK, mostXof: 4_000_000 } as const;
const CURRENCY = "XOF";

/** Its own codes. The adapter maps them, and one of them is mapped by nobody. */
export const CODES = {
  pending: "IN_PROGRESS",
  confirmed: "DONE",
  failed: "REFUSED",
  reversed: "TAKEN_BACK",
  unmapped: "X-417",
  /** An instruction turned down, with no movement made of it. */
  declined: "NOT_ACCEPTED",
  /** A payout turned down because its account can't be paid. */
  accountDeclined: "ACCOUNT_CLOSED",
  /** A payout turned down because it's above what's paid at once there. */
  aboveCeiling: "ABOVE_THE_CEILING",
} as const;

/** What every record made from its word carries (T44). */
export const SIMULATED = { provider: "simulated", environment: "simulation", simulated: true } as const;

/** The header that carries a message's signature: `t=<seconds>,v1=<hex>`, over the seconds, a dot and the body. */
export const SIGNATURE_HEADER = "simulated-partner-signature";

const PREFIXES = { collection: "PAY", refund: "REF", payout: "VER", repayment: "RBT", withdrawal: "RET", fee: "FRA" };
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const newReference = (kind: keyof typeof PREFIXES) =>
  `SIM-${PREFIXES[kind]}-${Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join("")}`;
const newEventId = () => `sim_evt_${randomBytes(16).toString("base64url")}`;

/** Where its pages are, under the API's own address, each by its token (./simulated-page.ts). */
export const PAGE_PATH = "/simulation/paiement";

interface MovementRow {
  provider_reference: string;
  kind: keyof typeof PREFIXES;
  reference: string | null;
  collection: string | null;
  merchant: string | null;
  asked_xof: string | null;
  amount_xof: string;
  silent_us: string | null;
  settles_us: string;
  settles_as: "confirmed" | "failed";
  code_unmapped: boolean;
  taken_back_us: string | null;
}
const COLUMNS = `provider_reference, kind, reference, collection, merchant, asked_xof::text, amount_xof::text,
  (extract(epoch FROM silent_until) * 1000000)::int8::text AS silent_us,
  (extract(epoch FROM settles_at) * 1000000)::int8::text AS settles_us, settles_as, code_unmapped,
  (extract(epoch FROM taken_back_at) * 1000000)::int8::text AS taken_back_us`;

const microsOf = (text: string | null) => (text === null ? null : BigInt(text));

interface PageRow {
  token: string;
  provider_reference: string;
  reference: string;
  merchant: string;
  network: string;
  amount_xof: string;
  outcome: string;
  silent_us: string | null;
  ends_us: string;
  answer: "paid" | "refused" | null;
}
const PAGE_COLUMNS = `token, provider_reference, reference, merchant, network, amount_xof::text, outcome, answer,
  (extract(epoch FROM silent_until) * 1000000)::int8::text AS silent_us,
  (extract(epoch FROM ends_at) * 1000000)::int8::text AS ends_us`;

/** A page as whoever has its address sees it: nobody has answered yet, someone did, or it ended with no answer. */
export interface PageSeen {
  readonly state: "open" | "paid" | "refused" | "over";
  /** Our reference for the payment. */
  readonly reference: string;
  readonly amount: number;
  readonly network: string;
  readonly endsAt: bigint;
}
const seen = (page: PageRow, now: bigint): PageSeen => ({
  state: page.answer ?? (now < BigInt(page.ends_us) ? "open" : "over"),
  reference: page.reference,
  amount: Number(page.amount_xof),
  network: NETWORK,
  endsAt: BigInt(page.ends_us),
});
/** What a page nobody has answered says of its debit: in progress, then refused at its end, since nothing was taken. */
const debitOf = (page: PageRow): MovementRow => ({
  provider_reference: page.provider_reference,
  kind: "collection",
  reference: page.reference,
  collection: null,
  merchant: page.merchant,
  asked_xof: page.amount_xof,
  amount_xof: page.amount_xof,
  silent_us: page.silent_us,
  settles_us: page.ends_us,
  settles_as: "failed",
  code_unmapped: false,
  taken_back_us: null,
});

/** Where a movement stands at `now`: its code, when it was done or refused, and when it was taken back. */
interface Standing {
  readonly code: string;
  readonly effective: bigint | null;
  readonly takenBack: bigint | null;
}
function standing(row: MovementRow, now: bigint): Standing {
  const settles = BigInt(row.settles_us);
  const [reversal, settled] = [microsOf(row.taken_back_us), settles <= now];
  const takenBack = reversal !== null && reversal <= now ? reversal : null;
  const as = takenBack !== null ? "reversed" : settled ? row.settles_as : "pending";
  return { code: row.code_unmapped ? CODES.unmapped : CODES[as], effective: settled ? settles : null, takenBack };
}

const textOf = (instant: bigint | null) => (instant === null ? null : contractInstant(instant));

/** What it says of one movement, as a line of its texts. */
const told = (row: MovementRow, { code, effective, takenBack }: Standing) => ({
  kind: row.kind,
  transaction: row.provider_reference,
  client_reference: row.reference,
  code,
  amount: Number(row.amount_xof),
  currency: CURRENCY,
  merchant: row.merchant,
  network: row.kind === "withdrawal" || row.kind === "fee" ? null : NETWORK,
  effective_at: textOf(effective),
  taken_back_at: textOf(takenBack),
});

/** Another sum than asked, and never a larger one: one franc alone stays as it is. */
const wrong = (asked: number) => (asked > 500 ? asked - 500 : Math.ceil(asked / 2));

/** An outcome with a movement in its books. */
type Made = Outcome & { readonly as: "confirmed" | "failed" };
const isMade = (outcome: Outcome): outcome is Made => outcome.as !== "declined";

export interface SimulatedPartnerDeps {
  readonly sql: Sql;
  readonly clock: Clock;
  /** What it signs its messages with, and the adapter checks them by. */
  readonly signingKey: Buffer;
  /**
   * The API's own address, HTTPS, where its pages are (./dev-partner.ts). Without one it has no page to give, and a
   * payment for a place goes as any other.
   */
  readonly pages?: string | undefined;
}

/** What the partner does when it's spoken to. Each answer is its own text; no answer is `PartnerUnreachable`. */
export function simulatedPartner({ sql, clock, signingKey, pages }: SimulatedPartnerDeps) {
  /** The movements it holds under our reference at `now`; it says nothing while silent about one of them. */
  function answer({ rows, page }: Held, now: bigint, what: string): string {
    if (rows.some((row) => row.silent_us !== null && now < BigInt(row.silent_us))) throw new PartnerUnreachable(what);
    const open = page !== undefined && pages !== undefined && seen(page, now).state === "open";
    return JSON.stringify({
      simulation: true,
      transactions: rows.map((row) => told(row, standing(row, now))),
      ...(open ? { page: `${pages}${PAGE_PATH}/${page.token}` } : {}),
    });
  }

  /** What it holds under one of our references. */
  interface Held {
    readonly rows: readonly MovementRow[];
    readonly page: PageRow | undefined;
  }
  /**
   * A page is held still first: an answer being given there is waited for, so the clock read after this says the same of
   * it as the answer did (T1).
   */
  async function held(tx: TransactionSql, kind: InstructionKind, reference: string): Promise<Held> {
    const [page] =
      kind === "collection" && (await simulatedPagesPresent(tx))
        ? await tx<PageRow[]>`
            SELECT ${tx.unsafe(PAGE_COLUMNS)} FROM app.simulated_page WHERE reference = ${reference} FOR SHARE`
        : [];
    const rows = await tx<MovementRow[]>`
      SELECT ${tx.unsafe(COLUMNS)} FROM app.simulated_movement
       WHERE kind = ${kind} AND reference = ${reference} ORDER BY copy`;
    return { rows: page?.answer === null ? [debitOf(page)] : rows, page };
  }

  /** How it was told to answer this instruction, counting the call; a success when nobody said. */
  async function played(
    tx: TransactionSql,
    kind: InstructionKind,
    reference: string,
    subjects: readonly string[],
  ): Promise<{ readonly name: string; readonly outcome: Outcome; readonly calls: number }> {
    const [row] = await tx<{ outcome: string; calls: number }[]>`
      UPDATE app.simulated_play SET used_by = ${reference}, calls = calls + 1
       WHERE id = (SELECT id FROM app.simulated_play
                    WHERE kind = ${kind}
                      AND (used_by = ${reference} OR (used_by IS NULL AND subject = ANY(${[...subjects]})))
                    ORDER BY used_by NULLS LAST, made_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
      RETURNING outcome, calls`;
    const name = row?.outcome ?? "success";
    return { name, outcome: outcomeOf(name), calls: row?.calls ?? 1 };
  }

  /** Locks a debit, so what's left of it is counted by one at a time and the clock is read after the wait (T1). */
  const lockDebit = async (tx: TransactionSql, collection: string) =>
    (
      await tx<MovementRow[]>`
        SELECT ${tx.unsafe(COLUMNS)} FROM app.simulated_movement
         WHERE provider_reference = ${collection} AND kind = 'collection' FOR UPDATE`
    )[0];

  /** What it can still give back of a debit: nothing of one that isn't done, or that was taken back. */
  async function left(tx: TransactionSql, debit: MovementRow, now: bigint): Promise<number> {
    const { effective, takenBack } = standing(debit, now);
    if (debit.settles_as !== "confirmed" || effective === null || takenBack !== null) return 0;
    // One still in progress holds its sum, even if it's to be refused: nobody knows it yet.
    const [given] = await tx<{ sum: string }[]>`
      SELECT coalesce(sum(amount_xof), 0)::text AS sum FROM app.simulated_movement
       WHERE collection = ${debit.provider_reference}
         AND (settles_as = 'confirmed' OR settles_at > ${pgInstant(now)})`;
    return Number(debit.amount_xof) - Number(given?.sum ?? 0);
  }

  /** The messages it will send of a movement once it settles. */
  async function announce(tx: TransactionSql, reference: string, outcome: Made, settles: bigint): Promise<void> {
    const code = outcome.unmapped ? CODES.unmapped : CODES[outcome.as];
    const again = newEventId();
    const plan: Record<Outcome["messages"], readonly [string, string, number][]> = {
      once: [[newEventId(), code, 0]],
      twice: [
        [again, code, 0],
        [again, code, 30_000],
      ],
      late_pending: [
        [newEventId(), code, 0],
        [newEventId(), CODES.pending, 60_000],
      ],
      contradicted: [
        [newEventId(), CODES.failed, 0],
        [newEventId(), code, 60_000],
      ],
      bare: [[newEventId(), code, 0]],
      none: [],
    };
    for (const [event, said, afterMs] of plan[outcome.messages]) {
      const effective = said === CODES.pending ? null : settles;
      const due = pgInstant(later(settles, afterMs));
      await tx`
        INSERT INTO app.simulated_message (id, event_id, provider_reference, code, effective_at, bare, next_at)
        VALUES (${newId("simm")}, ${event}, ${reference}, ${said}, ${effective === null ? null : pgInstant(effective)},
                ${outcome.messages === "bare"}, ${due})`;
    }
  }

  /** Writes what comes of an instruction in its books, `first` its first movement's reference, with its messages. */
  async function move(
    tx: TransactionSql,
    { kind, reference, merchant, collection, amount, silent, first }: Asked,
    outcome: Made,
    now: bigint,
  ): Promise<void> {
    const settles = later(now, outcome.settlesAfterMs);
    for (const copy of outcome.twice ? [1, 2] : [1]) {
      const mine = copy === 1 && first !== undefined ? first : newReference(kind);
      await tx`
        INSERT INTO app.simulated_movement
          (provider_reference, kind, reference, copy, collection, merchant, asked_xof, amount_xof, received_at,
           silent_until, settles_at, settles_as, code_unmapped)
        VALUES (${mine}, ${kind}, ${reference}, ${copy}, ${collection}, ${merchant}, ${amount},
                ${outcome.wrongAmount ? wrong(amount) : amount}, ${pgInstant(now)},
                ${silent === null ? null : pgInstant(silent)},
                ${pgInstant(settles)}, ${outcome.as}, ${outcome.unmapped ?? false})`;
      await announce(tx, mine, outcome, settles);
    }
  }
  interface Asked {
    readonly kind: InstructionKind;
    readonly reference: string;
    readonly merchant: string | null;
    readonly collection: string | null;
    readonly amount: number;
    /** It answers no question about it before this. */
    readonly silent: bigint | null;
    readonly first?: string;
  }

  /**
   * Takes an instruction under its key: the same one again finds what the first made, and another under the same key
   * is refused (T41). Its answer may be lost on the way, whatever it did. One for a place makes a page, and moves
   * nothing by itself.
   */
  async function instruct(
    kind: InstructionKind,
    { reference, amount, merchant }: Pick<RefundInstruction, "reference" | "amount" | "merchant">,
    collection: string | null,
    place?: CollectionInstruction["place"],
  ): Promise<string> {
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("simulated partner: a whole number of francs");
    if (place !== undefined && place.network !== SIMULATED_NETWORK.id)
      throw new Error("simulated partner: it takes no payment from that network");
    const what = `${kind} ${reference}`;
    const heard = await sql.begin(async (tx) => {
      // One key at a time, whether it has a row yet or not.
      await tx`SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(${`simulated ${what}`}, 0))`;
      const subjects = [reference, ...(kind === "payout" && merchant !== null ? [merchant] : [])];
      if (collection !== null) {
        const [of] = await tx<{ reference: string | null }[]>`
          SELECT reference FROM app.simulated_movement WHERE provider_reference = ${collection}`;
        if (of === undefined) throw new Error(`simulated partner: no collection is ${collection}`);
        if (of.reference !== null) subjects.push(of.reference);
      }
      const { rows, page } = await held(tx, kind, reference);
      const [first] = rows;
      if (first !== undefined) {
        const same =
          Number(first.asked_xof) === amount &&
          first.merchant === merchant &&
          first.collection === collection &&
          (page === undefined || (place?.network === page.network && place.until === BigInt(page.ends_us)));
        if (!same) throw new PartnerReferenceReused(what);
      } else {
        const { name, outcome, calls } = await played(tx, kind, reference, subjects);
        if (calls <= (outcome.lostCalls ?? 0)) return "lost";
        if (kind === "payout" && amount > PAYOUT_NETWORK.mostXof) return { declined: CODES.aboveCeiling };
        if (!isMade(outcome))
          return { declined: outcome.becauseOf === "account" ? CODES.accountDeclined : CODES.declined };
        const debit = collection === null ? undefined : await lockDebit(tx, collection);
        const now = (await clock.sample(tx)).epochMicroseconds;
        // More than a debit has left goes nowhere, at once.
        const beyond = debit !== undefined && amount > (await left(tx, debit, now));
        const made: Made = beyond ? { as: "failed", settlesAfterMs: 0, messages: "once" } : outcome;
        const silent = made.silentForMs === undefined ? null : later(now, made.silentForMs);
        if (place === undefined || pages === undefined)
          await move(tx, { kind, reference, merchant, collection, amount, silent }, made, now);
        // The time it was to be paid in is over: nothing is asked of anyone.
        else if (place.until <= now) return { declined: CODES.declined };
        else
          await tx`
            INSERT INTO app.simulated_page
              (token, provider_reference, reference, merchant, network, amount_xof, outcome, made_at, silent_until, ends_at)
            VALUES (${randomBytes(32).toString("base64url")}, ${newReference("collection")}, ${reference}, ${merchant},
                    ${place.network}, ${amount}, ${name}, ${pgInstant(now)},
                    ${silent === null ? null : pgInstant(silent)}, ${pgInstant(place.until)})`;
      }
      return { held: await held(tx, kind, reference), now: (await clock.sample(tx)).epochMicroseconds };
    });
    if (heard === "lost") throw new PartnerUnreachable(what);
    if ("declined" in heard) return JSON.stringify({ simulation: true, transactions: [], declined: heard.declined });
    return answer(heard.held, heard.now, what);
  }

  async function lookup(kind: InstructionKind, reference: string): Promise<string> {
    const found = await sql.begin(async (tx) => ({
      held: await held(tx, kind, reference),
      now: (await clock.sample(tx)).epochMicroseconds,
    }));
    return answer(found.held, found.now, `${kind} ${reference}`);
  }

  /** The page its address's token names, as it stands; null when there's none. */
  async function open(token: string): Promise<PageSeen | null> {
    return sql.begin(async (tx) => {
      const [page] = (await simulatedPagesPresent(tx))
        ? await tx<
            PageRow[]
          >`SELECT ${tx.unsafe(PAGE_COLUMNS)} FROM app.simulated_page WHERE token = ${token} FOR SHARE`
        : [];
      return page === undefined ? null : seen(page, (await clock.sample(tx)).epochMicroseconds);
    });
  }

  /**
   * « Payer » or « Refuser » on that page: the first answer counts, while it's open, and any other finds what was
   * answered. The money moves as it was told to beforehand (./simulated-outcomes.ts), and its message says so.
   */
  async function decide(token: string, answered: "paid" | "refused"): Promise<PageSeen | null> {
    return sql.begin(async (tx) => {
      const [page] = (await simulatedPagesPresent(tx))
        ? await tx<
            PageRow[]
          >`SELECT ${tx.unsafe(PAGE_COLUMNS)} FROM app.simulated_page WHERE token = ${token} FOR UPDATE`
        : [];
      if (page === undefined) return null;
      const now = (await clock.sample(tx)).epochMicroseconds;
      const before = seen(page, now);
      if (before.state !== "open") return before;
      const outcome = outcomeOf(page.outcome);
      if (!isMade(outcome)) throw new Error("simulated partner: an instruction turned down has no page");
      const { reference, merchant, provider_reference: first } = page;
      const silent = microsOf(page.silent_us);
      await move(
        tx,
        { kind: "collection", reference, merchant, collection: null, amount: before.amount, silent, first },
        answered === "paid" ? outcome : { as: "failed", settlesAfterMs: 0, messages: "once" },
        now,
      );
      await tx`UPDATE app.simulated_page SET answer = ${answered}, answered_at = ${pgInstant(now)} WHERE token = ${token}`;
      return { ...before, state: answered };
    });
  }

  /**
   * The account's day, from its books and with its mistakes: what a statement gets wrong stays wrong in the balances
   * of the days after it. Null until the day is over.
   */
  async function statement(day: string): Promise<string | null> {
    const midnight = /^\d{4}-\d{2}-\d{2}$/u.test(day) ? Date.parse(`${day}T00:00:00Z`) : Number.NaN;
    const from = Number.isNaN(midnight) ? null : BigInt(midnight) * 1000n;
    if (from === null || dayOf(from) !== day) throw new Error(`simulated partner: no day is ${day}`);
    const to = later(from, 86_400_000);
    return sql.begin(async (tx) => {
      const now = (await clock.sample(tx)).epochMicroseconds;
      if (now < to) return null;
      const rows = await tx<
        {
          line: string;
          way: "in" | "out";
          at_us: string;
          amount: string;
          ref: string;
          reference: string | null;
          merchant: string | null;
        }[]
      >`
        WITH line AS (
          SELECT provider_reference, kind AS line, settles_at AS at, amount_xof, reference, merchant
            FROM app.simulated_movement WHERE settles_as = 'confirmed'
          UNION ALL
          SELECT provider_reference, 'reversal', taken_back_at, amount_xof, reference, merchant
            FROM app.simulated_movement WHERE taken_back_at IS NOT NULL
        )
        SELECT l.line, CASE WHEN l.line IN ('collection', 'repayment') THEN 'in' ELSE 'out' END AS way,
               (extract(epoch FROM l.at) * 1000000)::int8::text AS at_us,
               coalesce(m.amount_xof, l.amount_xof)::text AS amount, l.provider_reference AS ref, l.reference, l.merchant
          FROM line l LEFT JOIN app.simulated_misstatement m USING (provider_reference, line)
         WHERE l.at < ${pgInstant(to)} AND (m.provider_reference IS NULL OR m.amount_xof IS NOT NULL)
         ORDER BY l.at, l.provider_reference COLLATE "C", l.line COLLATE "C"`;
      const sum = (some: typeof rows | (typeof rows)[number][]) =>
        some.reduce((total, row) => total + (row.way === "in" ? Number(row.amount) : -Number(row.amount)), 0);
      const today = rows.filter((row) => BigInt(row.at_us) >= from);
      const opening = sum(rows.filter((row) => BigInt(row.at_us) < from));
      return JSON.stringify({
        simulation: true,
        day,
        currency: CURRENCY,
        opening,
        closing: opening + sum(today),
        lines: today.map((row) => ({
          kind: row.line,
          transaction: row.ref,
          client_reference: row.reference,
          merchant: row.merchant,
          direction: row.way,
          amount: Number(row.amount),
          effective_at: contractInstant(BigInt(row.at_us)),
        })),
      });
    });
  }

  /**
   * Whether an account is in the name given. It keeps nothing of the question, so the number's last two digits decide,
   * and the same question always has the same answer (docs/plans/stage-4-payout-account.md section 4).
   */
  function account({ reference, network, phone }: AccountQuestion): string {
    if (network !== PAYOUT_NETWORK.id) throw new Error("simulated partner: it doesn't pay out to that network");
    const said: Readonly<Record<string, string>> = {
      "96": CODES.unmapped,
      "97": "",
      "98": CODES.pending,
      "99": CODES.failed,
    };
    const code = said[phone.slice(-2)] ?? CODES.confirmed;
    if (code === "") throw new PartnerUnreachable(`account ${reference}`);
    const digest = createHmac("sha256", signingKey).update(`account ${reference}`).digest("hex");
    return JSON.stringify({ simulation: true, check: `SIM-CPT-${digest.slice(0, 12).toUpperCase()}`, code });
  }

  /** `t=<seconds>,v1=<hex>` over those seconds and the body. */
  function signature(body: string, now: bigint): string {
    const seconds = String(now / 1_000_000n);
    return `t=${seconds},v1=${createHmac("sha256", signingKey).update(`${seconds}.${body}`).digest("hex")}`;
  }

  /**
   * Sends the messages due now, one after the other, through `post`, which gives them to our route and tells whether
   * it answered that they're stored. One it doesn't take is sent again later: after 5 seconds, then twice as long each
   * time, ten minutes at most. No transaction is open while one is sent (T24). Answers how many were taken.
   */
  async function sendDue(post: (delivery: Delivery) => Promise<boolean>, most = 20): Promise<number> {
    let taken = 0;
    for (let each = 0; each < most; each += 1) {
      const due = await sql.begin(async (tx) => {
        const now = (await clock.sample(tx)).epochMicroseconds;
        // Its next try is set before it's sent: another sender leaves it alone until then.
        const [row] = await tx<
          (MovementRow & { id: string; event_id: string; said: string; at_us: string | null; bare: boolean })[]
        >`
          WITH next AS (
            SELECT id FROM app.simulated_message WHERE delivered_at IS NULL AND next_at <= ${pgInstant(now)}
             ORDER BY next_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
          ), marked AS (
            UPDATE app.simulated_message m
               SET tries = tries + 1,
                   next_at = ${pgInstant(now)}::timestamptz + least(interval '10 minutes', interval '5 seconds' * 2 ^ least(tries, 20))
              FROM next WHERE m.id = next.id
            RETURNING m.id, m.event_id, m.provider_reference AS of, m.code AS said, m.bare,
                      (extract(epoch FROM m.effective_at) * 1000000)::int8::text AS at_us
          )
          SELECT marked.id, event_id, said, at_us, bare, ${tx.unsafe(COLUMNS)}
            FROM marked JOIN app.simulated_movement ON provider_reference = marked.of`;
        return row === undefined ? undefined : { row, now };
      });
      if (due === undefined) break;
      const { row, now } = due;
      // As it stood then: only the message of the taking back says it was.
      const then = {
        code: row.said,
        effective: microsOf(row.at_us),
        takenBack: row.said === CODES.reversed ? microsOf(row.taken_back_us) : null,
      };
      const whole = told(row, then);
      const { kind, transaction, client_reference } = whole;
      const body = JSON.stringify({
        simulation: true,
        id: row.event_id,
        transaction: row.bare ? { kind, transaction, client_reference } : whole,
      });
      const headers = { "content-type": "application/json", [SIGNATURE_HEADER]: signature(body, now) };
      if (!(await post({ headers, body: Buffer.from(body, "utf8") }).catch(() => false))) continue;
      taken += 1;
      await sql.begin(async (tx) => {
        const at = (await clock.sample(tx)).epochMicroseconds;
        await tx`UPDATE app.simulated_message SET delivered_at = ${pgInstant(at)} WHERE id = ${row.id} AND delivered_at IS NULL`;
      });
    }
    return taken;
  }

  return {
    instruct: {
      collection: (asked: CollectionInstruction) => instruct("collection", asked, null, asked.place),
      refund: (asked: RefundInstruction) => instruct("refund", asked, asked.collection),
      payout: (asked: PayoutInstruction) => instruct("payout", asked, null),
    },
    lookup,
    account,
    statement,
    sendDue,
    open,
    decide,
  };
}
export type SimulatedPartner = ReturnType<typeof simulatedPartner>;
/** Its pages, for the API to serve on `dev` (./simulated-page.ts). */
export type SimulatedPages = Pick<SimulatedPartner, "open" | "decide">;

/** Whether `header` signs `body` under `key`, and the time it was signed at, in epoch microseconds; null when it doesn't. */
export function signedAt(signingKey: Buffer, header: string, body: Uint8Array): bigint | null {
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/u.exec(header);
  const [, seconds = "", given = ""] = match ?? [];
  if (match === null) return null;
  const expected = createHmac("sha256", signingKey).update(`${seconds}.`).update(body).digest();
  return sameHash(expected, Buffer.from(given, "hex")) ? BigInt(seconds) * 1_000_000n : null;
}

// ---- What happens at the partner without us: the script `money` and the tests decide it, never the API or the worker.

export function simulatedPlays({ sql, clock }: Pick<SimulatedPartnerDeps, "sql" | "clock">) {
  type Alone = "repayment" | "withdrawal" | "fee" | "collection";
  /** A movement we didn't ask for, done at once, with its message when it's one the partner tells of. */
  async function alone(
    kind: Alone,
    reference: string | null,
    merchant: string | null,
    amount: number,
  ): Promise<string> {
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("simulated partner: a whole number of francs");
    return sql.begin(async (tx) => {
      const now = pgInstant((await clock.sample(tx)).epochMicroseconds);
      const mine = newReference(kind);
      await tx`
        INSERT INTO app.simulated_movement
          (provider_reference, kind, reference, merchant, asked_xof, amount_xof, received_at, settles_at, settles_as)
        VALUES (${mine}, ${kind}, ${reference}, ${merchant}, ${reference === null ? null : amount}, ${amount}, ${now}, ${now},
                'confirmed')`;
      if (kind === "collection" || kind === "repayment")
        await tx`
          INSERT INTO app.simulated_message (id, event_id, provider_reference, code, effective_at, next_at)
          VALUES (${newId("simm")}, ${newEventId()}, ${mine}, ${CODES.confirmed}, ${now}, ${now})`;
      return mine;
    });
  }

  return {
    /**
     * Decides how it will answer an instruction: `subject` is our reference for it, or its collection's for a refund
     * not made yet, or its shop's for a payout.
     */
    async play(kind: InstructionKind, subject: string, outcome: OutcomeName): Promise<void> {
      outcomeOf(outcome);
      if (!canPlay(kind, outcome)) throw new Error(`simulated partner: a ${kind} can't be ${outcome}`);
      await sql.begin(async (tx) => {
        const now = pgInstant((await clock.sample(tx)).epochMicroseconds);
        await tx`INSERT INTO app.simulated_play (id, kind, subject, outcome, made_at)
                 VALUES (${newId("simp")}, ${kind}, ${subject}, ${outcome}, ${now})`;
      });
    },

    /** A payment it takes back now from us, whole, whatever we gave back of it meanwhile (F10). */
    async takeBack(providerReference: string): Promise<void> {
      await sql.begin(async (tx) => {
        // Locked, then the clock: a refund that waited for this one, or this one for a refund, reads the later time.
        await tx`SELECT 1 FROM app.simulated_movement WHERE provider_reference = ${providerReference} FOR UPDATE`;
        const now = pgInstant((await clock.sample(tx)).epochMicroseconds);
        const done = await tx`
          UPDATE app.simulated_movement SET taken_back_at = ${now}
           WHERE provider_reference = ${providerReference} AND kind = 'collection' AND settles_as = 'confirmed'
             AND settles_at <= ${now} AND taken_back_at IS NULL`;
        if (done.count !== 1) throw new Error("simulated partner: only a payment it confirmed can be taken back, once");
        await tx`
          INSERT INTO app.simulated_message (id, event_id, provider_reference, code, effective_at, next_at)
          SELECT ${newId("simm")}, ${newEventId()}, provider_reference, ${CODES.reversed}, settles_at, ${now}
            FROM app.simulated_movement WHERE provider_reference = ${providerReference}`;
      });
    },

    /** A debit Mon Bro never asked for (F13). Answers the partner's reference, as the three below. */
    debitUnasked: (merchant: string | null, amount: number) => alone("collection", null, merchant, amount),
    /** A shop's debt that comes back, under the debt's own reference (FQ128). */
    repay: (reference: string, merchant: string, amount: number) => alone("repayment", reference, merchant, amount),
    /** Money that leaves the account with nothing to explain it. */
    withdraw: (amount: number) => alone("withdrawal", null, null, amount),
    /** What the partner takes for itself. */
    charge: (amount: number) => alone("fee", null, null, amount),

    /** Its statement leaves a line out, or gives it another amount (F13). */
    async misstate(providerReference: string, line: string, amount: number | null): Promise<void> {
      const done = await sql`
        INSERT INTO app.simulated_misstatement (provider_reference, line, amount_xof)
        SELECT provider_reference, ${line}, ${amount} FROM app.simulated_movement
         WHERE provider_reference = ${providerReference} AND settles_as = 'confirmed'
           AND (kind = ${line} OR (${line} = 'reversal' AND taken_back_at IS NOT NULL))`;
      if (done.count !== 1) throw new Error(`simulated partner: its statement has no such ${line}`);
    },
  };
}
export type SimulatedPlays = ReturnType<typeof simulatedPlays>;
