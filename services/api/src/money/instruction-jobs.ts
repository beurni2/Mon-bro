// Sending an instruction of ours to the partner, a refund or a payout, and asking about it (spec §15, §25; T24, T41, T56;
// F16; docs/plans/stage-4-refunds.md section 4). `askInstruction` is the one place that does, for the worker's own job
// and for Studio's « Vérifier »: it writes down what it does, calls the partner with no transaction open, then has its
// answer applied (./instruction-word.ts).
//
// Only the worker sends. A call without an answer is asked about, never sent as another; and when the partner says it
// never had the instruction, the very same one goes again, once, under the same reference, if nothing holds it by then.

import type { Deps } from "../deps.ts";
import type postgres from "postgres";
import { newId } from "../ids.ts";
import { jobAt, type ClaimedJob, type WorkerDeps } from "../jobs.ts";
import type { Clock } from "../time/clock.ts";
import { later, pgInstant } from "../time/instants.ts";
import { applyInstructionWord, type InstructionCase, type InstructionKind } from "./instruction-word.ts";
import { addInstructionStep, type HeldInstruction } from "./instructions.ts";
import {
  ASKED_RECENTLY_MS,
  askAgain,
  hearPartner,
  PATIENCE_MS,
  unheard,
  type PartnerReply,
  type Turn,
} from "./partner-talk.ts";
import type { Heard, PartnerAdapter } from "./partner.ts";
import type { Columns } from "./payments.ts";

type Tx = postgres.TransactionSql;

/** Who asks: the worker, which alone sends the instruction, or an operator, with their reason. */
export type Asker = "worker" | { readonly operatorId: string; readonly reason: string };

/** Whether there's something to hear of one: how it ends, or what its record says of something heard since. */
export const waitsForPartner = ({ state, trouble, askSince }: HeldInstruction): boolean =>
  state === "submitted" || trouble === "unknown_status" || askSince !== null;

/** How a refund, or a payout, is sent and asked about. */
export interface AskedKind<Case extends InstructionCase> extends InstructionKind<Case> {
  /** Locks what decides about it, and reads the clock after. Only one of this partner's (T34). */
  lock(tx: Tx, clock: Clock, partner: PartnerAdapter, id: string): Promise<Case>;
  /** Whether the worker has to send it, or to ask. */
  waits(its: Case["its"]): boolean;
  /** Whether a person may ask about it. */
  canAsk(its: Case["its"]): boolean;
  /** What has to be done before it leaves; or whether it's `held` until something ends, or only asked about. */
  leaves(tx: Tx, held: Case): Promise<"leaves" | "held" | "asks">;
  /** What its row says once it leaves, at `at`. */
  sending(its: Case["its"], at: string): Columns;
  /** The two calls: neither has a transaction open. */
  send(partner: PartnerAdapter, held: Case): Promise<Heard>;
  lookup(partner: PartnerAdapter, reference: string): Promise<Heard>;
}

/** Sends one, or asks the partner what became of it, and applies what it answers. Only the worker's turn may be `held`. */
export async function askInstruction<Case extends InstructionCase>(
  deps: Pick<Deps, "sql" | "clock">,
  kind: AskedKind<Case>,
  partner: PartnerAdapter,
  id: string,
  asker: Asker,
  patienceMs = PATIENCE_MS,
): Promise<PartnerReply | "held"> {
  const question = await deps.sql.begin(async (tx) => {
    const held = await kind.lock(tx, deps.clock, partner, id);
    const { its, now } = held;
    if (asker === "worker" ? !kind.waits(its) : !kind.canAsk(its)) return "nothing_to_ask";
    const turn = asker === "worker" && its.toSend ? await kind.leaves(tx, held) : "asks";
    if (turn === "held") return "held";
    const send = turn === "leaves";
    if (!send && its.askedAt !== null && now.epochMicroseconds < later(its.askedAt, ASKED_RECENTLY_MS))
      return "asked_recently";
    const at = pgInstant(now.epochMicroseconds);
    if (asker !== "worker")
      await addInstructionStep(
        tx,
        kind.table,
        id,
        { kind: "asked", byOperator: asker.operatorId, note: asker.reason },
        now,
      );
    // What its record had nothing of until now may be there from now on (T41).
    const leaving = send ? { ...kind.sending(its, at), nothing_since: null } : {};
    await kind.change(tx, its, now, { asked_at: at, ...leaving });
    return { held, send, version: its.version + 1 };
  });
  if (typeof question === "string") return question;

  const { held: asked, send, version } = question;
  const { reference } = asked.its;
  const askedAt = asked.now.epochMicroseconds;
  const heard = await hearPartner(
    deps,
    partner,
    { kind: kind.table, reference },
    () => (send ? kind.send(partner, asked) : kind.lookup(partner, reference)),
    asker === "worker" ? null : patienceMs,
  );
  return deps.sql.begin(async (tx) => {
    const held = await kind.lock(tx, deps.clock, partner, id);
    if (heard === null) {
      const [last] = await tx<{ kind: string }[]>`
        SELECT kind FROM app.${tx(`${kind.table}_event`)} WHERE ${tx(`${kind.table}_id`)} = ${id}
        ORDER BY seq DESC LIMIT 1
      `;
      if (last?.kind !== "no_answer") await addInstructionStep(tx, kind.table, id, { kind: "no_answer" }, held.now);
      // The worker's own turn may be hours away, and it waits longer than a person does.
      if (asker !== "worker")
        await jobAt(tx, `${kind.table}.follow`, id, newId("job"), later(askedAt, ASKED_RECENTLY_MS), held.now);
      return "unreachable";
    }
    await applyInstructionWord(tx, kind, held, {
      from: "record",
      ...heard,
      askedAt,
      latest: held.its.version === version && !(await unheard(tx, partner, reference)),
      byPerson: asker !== "worker",
    });
    return "answered";
  });
}

/** The worker's `refund.follow` and `payout.follow`: sends one, then asks until its outcome is known (T41). */
export async function followInstruction<Case extends InstructionCase>(
  deps: WorkerDeps,
  kind: AskedKind<Case>,
  job: ClaimedJob,
): Promise<string> {
  const [its] = await deps.sql.begin(
    (tx) => tx<{ provider: string; environment: string }[]>`
      SELECT provider, environment FROM app.${tx(kind.table)} WHERE id = ${job.subjectId}
    `,
  );
  const { partner } = deps;
  const ours = its?.provider === partner?.provider && its?.environment === partner?.environment;
  const turn: Turn =
    partner !== undefined && ours ? await askInstruction(deps, kind, partner, job.subjectId, "worker") : "no_partner";
  return askAgain(deps, job, kind.table, turn);
}
