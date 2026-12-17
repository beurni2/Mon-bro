// The worker's `reservation.lapse` job (spec §14; A05; T1, T24; docs/plans/stage-2-reservations.md
// section 3): due at a reservation's deadline, it releases the reservation's units once, if nothing has
// yet. The reservation reads expired from its deadline whatever this job has done (T1), and the next
// command that locks its line releases it as well (./reservation-holds.ts): whichever comes first does it,
// the other finds it ended.
//
// One short transaction, in T24's order: the variant `FOR SHARE`, the line `FOR UPDATE`, then the clock
// (T1) and the line's lapsed reservations, each locked after the line and released once
// (`releaseLapsed`), this one among them. It never touches the request: its lock comes before the line's
// (ADR-042), and a request whose hold has passed reads as unreserved anyway (./request-state.ts). A
// reservation a case holds (slice 8) is left as it is: its case releases it or sets a new deadline.

import type { ClaimedJob, WorkerDeps } from "./jobs.ts";
import { finishJob, waitJob } from "./jobs.ts";
import { releaseLapsed } from "./reservation-holds.ts";
import { lockLine, lockVariants, type Condition } from "./stock-ledger.ts";
import { fromMicros } from "./time/instants.ts";

/** What the job ended with, for its log line. */
export type LapseOutcome = "released" | "ended" | "held" | "early" | "gone" | "superseded";

/** The wait before a job that came early looks again: its deadline then, at most an hour away. */
const MAX_WAIT_MS = 3_600_000;

export async function lapseReservation(deps: WorkerDeps, job: ClaimedJob): Promise<LapseOutcome> {
  return deps.sql.begin(async (tx): Promise<LapseOutcome> => {
    const [seen] = await tx<{ branch_id: string; variant_id: string; condition: Condition }[]>`
      SELECT branch_id, variant_id, condition FROM app.reservation WHERE id = ${job.subjectId}
    `;
    if (seen === undefined) {
      const now = await deps.clock.sample(tx);
      return (await finishJob(tx, job, now)) ? "gone" : "superseded";
    }
    await lockVariants(tx, [seen.variant_id], "share");
    const line = await lockLine(tx, {
      branchId: seen.branch_id,
      variantId: seen.variant_id,
      condition: seen.condition,
    });
    const now = await deps.clock.sample(tx);
    const [before] = await tx<{ state: string; on_hold: boolean; deadline_us: string }[]>`
      SELECT state, on_hold, (EXTRACT(EPOCH FROM deadline) * 1000000)::int8::text AS deadline_us
      FROM app.reservation WHERE id = ${job.subjectId}
    `;
    if (before?.state !== "reserved") return (await finishJob(tx, job, now)) ? "ended" : "superseded";
    if (before.on_hold) return (await finishJob(tx, job, now)) ? "held" : "superseded";
    const deadline = fromMicros(before.deadline_us) ?? 0n;
    if (now.epochMicroseconds < deadline) {
      // Due before its deadline (a clock set back on dev): look again then.
      const wait = Math.min(MAX_WAIT_MS, Math.ceil(Number(deadline - now.epochMicroseconds) / 1000));
      return (await waitJob(tx, job, now, wait)) ? "early" : "superseded";
    }
    await releaseLapsed(tx, line, now);
    // A pickup problem's hold committed while this waited on the reservation's lock leaves it held: the
    // release re-reads the row once it has the lock, and only the hold takes the reservation without the line.
    const [after] = await tx<{ on_hold: boolean }[]>`
      SELECT on_hold FROM app.reservation WHERE id = ${job.subjectId}
    `;
    const outcome = after?.on_hold === true ? "held" : "released";
    return (await finishJob(tx, job, now)) ? outcome : "superseded";
  });
}
