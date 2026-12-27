// What a refund and a payout have in common (spec §15; T24, T34, T41; docs/plans/stage-4-refunds.md section 4;
// docs/plans/stage-4-settlements.md section 5): money that leaves by one instruction to the partner, under one reference
// of ours, and whose row says how it stands. Each has its own table (./refunds.ts, ./payouts.ts), with the same names
// for the same things; ./instruction-word.ts says what the partner's word does to either, and ./instruction-jobs.ts
// sends it and asks about it.

import type postgres from "postgres";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros, pgInstant } from "../time/instants.ts";
import { stepOf, type Columns, type Step } from "./payments.ts";

type Tx = postgres.TransactionSql;

/** Which table it's in, and whose job follows it. */
export type InstructionTable = "refund" | "payout";
/** What stays to be looked into, whatever moved: the contract says the others in their own words. */
export type InstructionTrouble = "refused" | "unknown_status" | "mismatch";

/** One as its lock found it. */
export interface HeldInstruction {
  readonly id: string;
  readonly reference: string;
  /** `submitted` once it's sent, `exception` while a person has to look, `confirmed` on the partner's word (T34). */
  readonly state: string;
  readonly trouble: InstructionTrouble | null;
  /** Whether the worker sends its instruction next, for the first time or again. */
  readonly toSend: boolean;
  readonly sentAt: bigint | null;
  readonly askedAt: bigint | null;
  /** When the partner was last heard about it. */
  readonly heardAt: bigint | null;
  /** The same, while its last word is that its record has nothing of it. */
  readonly notHadAt: bigint | null;
  /** Since when each answer of its record holds nothing that moved the money, or that may (F13). */
  readonly nothingSince: bigint | null;
  /** Since when its record has to be asked: something was heard that only it can settle. */
  readonly askSince: bigint | null;
  /** The partner's own reference: the movement's that paid it once there is one, else the last it named. */
  readonly providerReference: string | null;
  readonly version: number;
}

/** Those of its columns, in either table. */
export interface InstructionRow<State extends string, Trouble extends InstructionTrouble> {
  id: string;
  reference: string;
  state: State;
  trouble: Trouble | null;
  to_send: boolean;
  sent_at: string | null;
  asked_at: string | null;
  heard_at: string | null;
  not_had_at: string | null;
  nothing_since: string | null;
  ask_since: string | null;
  provider_reference: string | null;
  version: number;
}
export const INSTRUCTION_COLUMNS = `id, reference, state, trouble, to_send, provider_reference, version, ${Object.entries(
  {
    sent_at: "sent_at",
    asked_at: "asked_at",
    heard_at: "partner_heard_at",
    not_had_at: "CASE partner_status WHEN 'not_received' THEN partner_heard_at END",
    nothing_since: "nothing_since",
    ask_since: "ask_since",
  },
)
  .map(([name, instant]) => `(extract(epoch FROM ${instant}) * 1000000)::int8::text AS ${name}`)
  .join(", ")}`;
export const heldOfRow = <State extends string, Trouble extends InstructionTrouble>(
  row: InstructionRow<State, Trouble>,
) => ({
  id: row.id,
  reference: row.reference,
  state: row.state,
  trouble: row.trouble,
  toSend: row.to_send,
  sentAt: fromMicros(row.sent_at),
  askedAt: fromMicros(row.asked_at),
  heardAt: fromMicros(row.heard_at),
  notHadAt: fromMicros(row.not_had_at),
  nothingSince: fromMicros(row.nothing_since),
  askSince: fromMicros(row.ask_since),
  providerReference: row.provider_reference,
  version: row.version,
});
/** Whether there's something to hear of one: how it ends, or what its record says of something heard since. */
export const waitsForPartner = ({ state, trouble, askSince }: HeldInstruction): boolean =>
  state === "submitted" || trouble === "unknown_status" || askSince !== null;

/** Writes what changes on one as its lock found it. What puts it in doubt, or ends the doubt, says when. */
export async function writeInstruction(
  tx: Tx,
  table: InstructionTable,
  its: HeldInstruction,
  now: ServerNow,
  columns: Columns,
): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  const { trouble } = columns;
  const doubted =
    trouble === undefined || trouble === its.trouble ? {} : { trouble_since: trouble === null ? null : at };
  const moved = await tx`
    UPDATE app.${tx(table)} SET ${tx({ ...columns, ...doubted, version: its.version + 1, updated_at: at })}
    WHERE id = ${its.id} AND version = ${its.version}
  `;
  if (moved.count !== 1) throw new Error(`instructions: the ${table} moved since it was read`);
}

/** One step of the history of either (the contract's MoneyEvent). */
export type InstructionStep = Omit<Step, "kind"> & {
  readonly kind: Exclude<Step["kind"], "reversed"> | "cancelled" | "followed" | "relaunched";
  /** The operator's reason or note. */
  readonly note?: string;
};
export async function addInstructionStep(
  tx: Tx,
  table: InstructionTable,
  id: string,
  step: InstructionStep,
  now: ServerNow,
): Promise<void> {
  await tx`
    INSERT INTO app.${tx(`${table}_event`)}
      ${tx({ [`${table}_id`]: id, ...stepOf(step, now), note: step.note ?? null })}
  `;
}
