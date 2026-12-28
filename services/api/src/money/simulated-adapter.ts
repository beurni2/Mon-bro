// The simulated partner's adapter (./partner.ts): it reads that company's texts (./simulated-partner.ts) as the
// contracted partner's adapter will read its own, trusting no field before it's checked, and gives them in our words.
import { createHash } from "node:crypto";

import { requestedInstant } from "../time/instants.ts";
import {
  isPageAddress,
  PartnerUnreadable,
  statementOf,
  type AccountAnswer,
  type Heard,
  type InstructionKind,
  type Movement,
  type MovementKind,
  type MovementStatus,
  type PartnerAdapter,
  type PartnerEvent,
  type StatementLine,
  type UnreadableWhy,
} from "./partner.ts";
import {
  CODES,
  PAYOUT_NETWORK,
  SIGNATURE_HEADER,
  signedAt,
  SIMULATED,
  SIMULATED_NETWORK,
  type SimulatedPartner,
} from "./simulated-partner.ts";

/** Its codes in our words. One that isn't here is `unknown`: never guessed (spec §15). */
const WORDS: Readonly<Record<string, MovementStatus>> = {
  [CODES.pending]: "pending",
  [CODES.confirmed]: "confirmed",
  [CODES.failed]: "failed",
  [CODES.reversed]: "reversed",
};
/** The same of an account it was asked to check. */
const ACCOUNT_WORDS: Readonly<Record<string, AccountAnswer["status"]>> = {
  [CODES.pending]: "pending",
  [CODES.confirmed]: "verified",
  [CODES.failed]: "refused",
};
const ASKED: readonly InstructionKind[] = ["collection", "refund", "payout"];
const KINDS: readonly MovementKind[] = [...ASKED, "repayment", "withdrawal", "fee"];

/** How far a message's time may be from ours, either way, before it's refused. */
export const SIGNATURE_LIFE_US = 300_000_000n;

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
/** The most one debit may be here (db/migrations/0058_journal.sql): far past any, and exact in a number. */
const MOST_XOF = 1_000_000_000_000;

/** A reference, a code or a name: short, on one line, with nothing a database refuses in a text. */
const isText = (value: unknown): value is string =>
  typeof value === "string" && value.isWellFormed() && /^\P{Cc}{1,128}$/u.test(value);
/** The partner's reference for a movement: one word. */
const isReference = (value: unknown): value is string => isText(value) && /^\S+$/u.test(value);
const isTextOrNone = (value: unknown): value is string | null => value === null || isText(value);
const isAmount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= MOST_XOF;
const isBalance = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value);

function parsed(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** An instant of its texts, null when it gives none, undefined when what it gives isn't one. */
const instantOf = (value: unknown): bigint | null | undefined =>
  value === null ? null : typeof value === "string" ? (requestedInstant(value) ?? undefined) : undefined;

/** One movement of its texts, or null when a field isn't what it should be: nothing is made up for it. */
function movementOf(value: unknown): Movement | null {
  if (!isObject(value)) return null;
  const { kind, transaction, client_reference: reference, code, amount, currency, merchant, network } = value;
  const known = KINDS.find((each) => each === kind);
  const [effectiveAt, reversedAt] = [instantOf(value["effective_at"]), instantOf(value["taken_back_at"])];
  if (known === undefined || !isReference(transaction) || !isTextOrNone(reference) || !isText(code)) return null;
  if (!isAmount(amount) || !isText(currency) || !isTextOrNone(merchant) || !isTextOrNone(network)) return null;
  if (effectiveAt === undefined || reversedAt === undefined) return null;
  const status = Object.hasOwn(WORDS, code) ? (WORDS[code] ?? "unknown") : "unknown";
  // Money that moved did so at some moment, and one taken back has a second one.
  if ((status === "confirmed" || status === "reversed") && effectiveAt === null) return null;
  if ((status === "reversed" && reversedAt === null) || (status === "confirmed" && reversedAt !== null)) return null;
  return {
    kind: known,
    providerReference: transaction,
    reference,
    status,
    code,
    amount,
    currency,
    merchant,
    network,
    effectiveAt,
    reversedAt,
  };
}

function lineOf(value: unknown): StatementLine | null {
  if (!isObject(value)) return null;
  const { kind, transaction, client_reference: reference, merchant, direction, amount } = value;
  const known = [...KINDS, "reversal" as const].find((each) => each === kind);
  const effectiveAt = instantOf(value["effective_at"]) ?? null;
  if (known === undefined || !isReference(transaction) || !isTextOrNone(reference) || !isTextOrNone(merchant))
    return null;
  if ((direction !== "in" && direction !== "out") || !isAmount(amount) || effectiveAt === null) return null;
  return {
    kind: known,
    providerReference: transaction,
    reference,
    merchant,
    direction,
    amount,
    currency: "XOF",
    effectiveAt,
  };
}

/** Every item read, or null when one isn't what it should be: a list with a hole in it isn't an answer. */
function all<T>(values: unknown, read: (value: unknown) => T | null): readonly T[] | null {
  if (!Array.isArray(values)) return null;
  const items = values.map(read);
  return items.every((item) => item !== null) ? items : null;
}

function heard(raw: string, what: string): Heard {
  const answer = parsed(raw);
  const movements = isObject(answer) ? all(answer["transactions"], movementOf) : null;
  const declined = isObject(answer) ? (answer["declined"] ?? null) : null;
  const page = isObject(answer) ? answer["page"] : undefined;
  if (movements === null || !isTextOrNone(declined)) throw new PartnerUnreadable(what, raw);
  if (declined !== null && movements.length > 0) throw new PartnerUnreadable(what, raw);
  if (page === undefined) return { movements, declined, raw };
  if (!isPageAddress(page)) throw new PartnerUnreadable(what, raw);
  return { movements, declined, page, raw };
}

/** What it says of an account. Its text may hold the number, so one that can't be read is said without it (T13). */
function accountAnswer(raw: string): AccountAnswer {
  const answer = parsed(raw);
  const { check, code } = isObject(answer) ? answer : {};
  if (!isReference(check) || !isText(code)) throw new PartnerUnreadable("an account's check", "");
  const status = Object.hasOwn(ACCOUNT_WORDS, code) ? (ACCOUNT_WORDS[code] ?? "unknown") : "unknown";
  return { status, providerReference: check, code };
}

/** The instruction a message is about, whatever else of it can be read. */
function aboutOf(value: unknown): PartnerEvent["about"] {
  if (!isObject(value)) return null;
  const kind = ASKED.find((each) => each === value["kind"]);
  const reference = value["client_reference"];
  return kind === undefined || !isText(reference) ? null : { kind, reference };
}

const digestOf = (body: Uint8Array) => createHash("sha256").update(body).digest("hex");
const headerOf = (value: string | readonly string[] | undefined) => (typeof value === "string" ? value : "");

/** `signingKey` is the partner's, which its messages are checked by. */
export function simulatedAdapter(
  partner: Pick<SimulatedPartner, "instruct" | "lookup" | "account" | "statement">,
  signingKey: Buffer,
): PartnerAdapter {
  return {
    ...SIMULATED,

    collectionNetworks: [SIMULATED_NETWORK],
    startCollection: async (asked) => heard(await partner.instruct.collection(asked), "a collection"),
    lookupCollection: async (reference) =>
      heard(await partner.lookup("collection", reference), "a collection's lookup"),
    requestRefund: async (asked) => heard(await partner.instruct.refund(asked), "a refund"),
    lookupRefund: async (reference) => heard(await partner.lookup("refund", reference), "a refund's lookup"),
    submitPayout: async (asked) => heard(await partner.instruct.payout(asked), "a payout"),
    lookupPayout: async (reference) => heard(await partner.lookup("payout", reference), "a payout's lookup"),
    refusesAccount: (code) => code === CODES.accountDeclined,

    payoutNetworks: [PAYOUT_NETWORK],
    checkAccount: (question) => Promise.resolve().then(() => accountAnswer(partner.account(question))),

    async statement(day) {
      const raw = await partner.statement(day);
      if (raw === null) return null;
      const answer = parsed(raw);
      const no = (why?: UnreadableWhy) => new PartnerUnreadable("a statement", raw, why);
      if (!isObject(answer)) throw no();
      const { opening, closing } = answer;
      const lines = all(answer["lines"], lineOf);
      if (lines === null || answer["currency"] !== "XOF") throw no("lines");
      if (answer["day"] !== day) throw no("another_day");
      if (!isBalance(opening) || !isBalance(closing)) throw no("sums");
      return statementOf({ day, opening, closing, lines, raw });
    },

    readEvent({ headers, body }, now) {
      const at = signedAt(signingKey, headerOf(headers[SIGNATURE_HEADER]), body);
      if (at === null) return "signature";
      if (at > now + SIGNATURE_LIFE_US || at < now - SIGNATURE_LIFE_US) return "time";
      const raw = Buffer.from(body).toString("utf8");
      const message = parsed(raw);
      const { id, transaction } = isObject(message) ? message : {};
      return {
        // Signed, and without an id that can be read: its own bytes name it, so it's kept once.
        id: isText(id) ? id : `unreadable:${digestOf(body)}`,
        movement: movementOf(transaction),
        about: aboutOf(transaction),
        raw,
      };
    },
  };
}
