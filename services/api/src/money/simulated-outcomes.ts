// How the simulated partner answers an instruction (ADR-009; docs/plans/stage-4-api.md section 3), by the
// names the `ops` script `money` and the tests choose from. An instruction nobody chose for succeeds.
import type { InstructionKind } from "./partner.ts";

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** What it tells us by itself, once the movement settles. */
type Messages =
  /** One message, or the same one twice (F03). */
  | "once"
  | "twice"
  /** The confirmation, then an older « in progress » that arrives after it (F04). */
  | "late_pending"
  /** A refusal that isn't true, then the confirmation (F04). */
  | "contradicted"
  /** One that says only that the movement changed. */
  | "bare"
  /** None: only a question brings the answer. */
  | "none";

export interface Outcome {
  /** `declined`: turned down as it's asked, with no movement made. */
  readonly as: "confirmed" | "failed" | "declined";
  /** What it turns a payout down for: its account can't be paid. */
  readonly becauseOf?: "account";
  readonly settlesAfterMs: number;
  readonly messages: Messages;
  /** Our first calls that never reach it. */
  readonly lostCalls?: number;
  /** It has the instruction, and answers nothing about it for this long. */
  readonly silentForMs?: number;
  /** It moves another sum than asked (F13). */
  readonly wrongAmount?: true;
  /** It debits the buyer twice for one instruction. */
  readonly twice?: true;
  /** It answers with a code nobody mapped, whatever it did. */
  readonly unmapped?: true;
}

const DONE: Outcome = { as: "confirmed", settlesAfterMs: 20 * SECOND, messages: "once" };
const NOT_DONE: Outcome = { ...DONE, as: "failed" };
const DECLINED: Outcome = { as: "declined", settlesAfterMs: 0, messages: "none" };
/** Longer than FQ25's ten minutes, so the payment is being checked by then. */
const SILENCE = 15 * MINUTE;

export const OUTCOMES = {
  success: DONE,
  refused: NOT_DONE,
  declined: DECLINED,
  account_closed: { ...DECLINED, becauseOf: "account" },
  silent_then_success: { ...DONE, settlesAfterMs: SILENCE, silentForMs: SILENCE },
  silent_then_refused: { ...NOT_DONE, settlesAfterMs: SILENCE, silentForMs: SILENCE },
  /** Still in progress an hour later, so its place has gone (F05). */
  late_success: { ...DONE, settlesAfterMs: HOUR },
  /** Past FQ126's 24 hours. */
  two_days: { ...DONE, settlesAfterMs: 48 * HOUR },
  never_received: { ...DONE, lostCalls: 1 },
  message_twice: { ...DONE, messages: "twice" },
  messages_out_of_order: { ...DONE, messages: "late_pending" },
  messages_disagree: { ...DONE, messages: "contradicted" },
  bare_message: { ...DONE, messages: "bare" },
  no_message: { ...DONE, messages: "none" },
  wrong_amount: { ...DONE, wrongAmount: true },
  debited_twice: { ...DONE, twice: true },
  unmapped_code: { ...DONE, unmapped: true },
} as const satisfies Record<string, Outcome>;

export type OutcomeName = keyof typeof OUTCOMES;
export const OUTCOME_NAMES = Object.keys(OUTCOMES) as readonly OutcomeName[];

export function outcomeOf(name: string): Outcome {
  if (!Object.hasOwn(OUTCOMES, name))
    throw new Error(`simulated partner: no outcome is called ${JSON.stringify(name)}`);
  return OUTCOMES[name as OutcomeName];
}

/** Only a buyer is debited twice, and only a payout goes to an account. */
export function canPlay(kind: InstructionKind, name: OutcomeName): boolean {
  return (kind === "collection" || name !== "debited_twice") && (kind === "payout" || name !== "account_closed");
}
