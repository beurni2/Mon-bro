// A correction of our accounts, as it's kept and as Studio reads it (the contract's StudioCorrection; spec §16, §17, §19;
// S07, S12; T1, T24, T43; FQ127; ADR-077; docs/plans/stage-4-corrections.md): one person proposes it, another decides. It's
// about a difference with the partner (./corrections.ts), or a payment the partner took back (../case-corrections.ts),
// which say what each would do, and do it.
//
// What a correction would do is worked out at each read. One proposed before something changed it no longer holds: it reads
// `outdated`, and whoever comes next writes so.

import { isDeepStrictEqual } from "node:util";
import type postgres from "postgres";
import type { Actor } from "../authz/actor.ts";
import { decide, type MoneyFacts } from "../authz/decide.ts";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import { operatorOf } from "../operators.ts";
import type { branchOf } from "../reservations.ts";
import type { ServerNow } from "../time/clock.ts";
import { pgInstant } from "../time/instants.ts";
import { instantOf, us } from "./reads.ts";
import type { HoldReason } from "./shares.ts";

type Tx = postgres.TransactionSql;

/** The contract's CorrectionKind: `shop_bears` is a case's alone, and beside it a case has only `loss`. */
export type CorrectionKind = "keep_ours" | "match_payment" | "partner_fee" | "loss" | "shop_bears";
/** What one is about: a difference, or the case of a payment taken back. */
export type CorrectionAbout = { readonly difference: string } | { readonly case: string };

export interface Named {
  readonly id: string;
  readonly reference: string;
}
/** What one would do (the contract's CorrectionEffect). A type alias: it's kept as JSON. */
export type Effect = Readonly<
  Record<"amount_xof" | "refund_xof" | "shop_loses_xof" | "shop_owes_xof" | "lost_xof" | "left_xof", number>
> & {
  readonly order?: Named;
  /** Of a refund or a payout still waiting: the sum it's then confirmed for, ours. */
  readonly confirms_xof?: number;
  readonly frees: readonly {
    readonly sale_id: string;
    readonly reference: string;
    readonly branch: ReturnType<typeof branchOf>;
    readonly share_xof: number;
    readonly still_held_by: readonly HoldReason[];
  }[];
};
export interface Offer {
  readonly kind: CorrectionKind;
  readonly effect: Effect;
  readonly needs_proof: boolean;
}
/** The one that waits for another person, as it was proposed. */
export interface Proposal {
  readonly id: string;
  readonly kind: CorrectionKind;
  readonly effect: Effect;
}

/** What two people may do about it now. */
export interface Correcting {
  /** Each correction there is for it, whatever else is still waited for. */
  readonly offers: readonly Offer[];
  /**
   * What the partner's word has to settle first (ADR-077): another refund or payout of the same sale, or a case's own
   * payment. Nobody proposes or approves anything meanwhile.
   */
  readonly waitsFor: (Named & { readonly kind: "payment" | "refund" | "payout" }) | null;
  /** The one proposed that would still do what was shown then, and what holds the sales it frees by now. */
  readonly proposed: { readonly id: string; readonly effect: Effect } | null;
}
/** Nothing: it's settled, or there's nothing to correct. */
export const NOTHING_TO_CORRECT: Correcting = { offers: [], waitsFor: null, proposed: null };

/** `proposal`, if one of `offers` still does what it was shown to. */
export function standing(proposal: Proposal | null, offers: readonly Offer[]): Correcting["proposed"] {
  const same = offers.find(({ kind }) => kind === proposal?.kind);
  return proposal !== null && same !== undefined && doesWhatWasShown(same.effect, proposal.effect)
    ? { id: proposal.id, effect: same.effect }
    : null;
}

/**
 * Whether what one would do now is what was shown when it was proposed: the same sums, order and sales. A sale that something
 * else holds since, such as its payment being asked about again, is freed no more than was said; one that something no longer
 * holds would be, so that's another effect.
 */
function doesWhatWasShown(now: Effect, then: Effect): boolean {
  const asThen = now.frees.map((sale, at) => {
    const held = then.frees[at]?.still_held_by ?? [];
    return held.every((reason) => sale.still_held_by.includes(reason)) ? { ...sale, still_held_by: held } : sale;
  });
  return isDeepStrictEqual({ ...now, frees: asThen }, then);
}

/** Whoever reads corrections, and whose money it is (./whose.ts): one they have a part in isn't theirs to decide (FQ150). */
export interface CorrectionReader {
  readonly actor: Actor;
  readonly money: MoneyFacts;
}
/** Whether someone who reads corrections may approve one of `authorId`'s: another person may (FQ127). */
export const mayApprove = (actor: Actor, authorId: string, now: ServerNow): boolean =>
  decide(actor, { action: "correction.approve", authorId }, now).allowed;

// ---- As Studio reads them.

const aboutIt = (tx: Tx, about: CorrectionAbout) =>
  "case" in about ? tx`c.case_id = ${about.case}` : tx`c.difference_id = ${about.difference}`;

/** The one that waits about it, as a value to select. */
export const proposalOf = (tx: Tx, about: CorrectionAbout) => tx`(
  SELECT json_build_object('id', c.id, 'kind', c.kind, 'effect', c.effect) FROM app.correction c
  WHERE ${aboutIt(tx, about)} AND c.state = 'proposed')`;

interface Row {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly difference_id: string | null;
  readonly case_id: string | null;
  readonly kind: CorrectionKind;
  readonly effect: Effect;
  readonly state: "proposed" | "approved" | "refused" | "outdated";
  readonly reason: string;
  readonly shop_message: string | null;
  readonly by_operator: string;
  readonly by_name: string | null;
  readonly proposed_us: string;
  readonly decided_by: string | null;
  readonly decided_name: string | null;
  readonly decided_us: string | null;
  readonly decision_note: string | null;
  readonly version: number;
}
/**
 * Every one proposed about it, the last first (the contract's StudioCorrection), as `reader` reads them: the one that waits
 * with what holds its sales now.
 */
export async function correctionsOf(
  tx: Tx,
  about: CorrectionAbout,
  { proposed, waitsFor }: Correcting,
  reader: CorrectionReader,
  now: ServerNow,
): Promise<readonly Record<string, unknown>[]> {
  const theirs = !decide(reader.actor, { action: "money.decide", money: reader.money }, now).allowed;
  const rows = await tx<Row[]>`
    SELECT c.id, c.reference, coalesce(f.simulated, p.simulated) AS simulated, c.difference_id, c.case_id, c.kind,
           c.effect, c.state, c.reason, c.shop_message, c.by_operator, u.display_name AS by_name,
           ${us(tx, tx`c.proposed_at`)} AS proposed_us, c.decided_by, d.display_name AS decided_name,
           ${us(tx, tx`c.decided_at`)} AS decided_us, c.decision_note, c.version
    FROM app.correction c JOIN app.app_user u ON u.id = c.by_operator
    LEFT JOIN app.app_user d ON d.id = c.decided_by
    LEFT JOIN app.difference f ON f.id = c.difference_id
    LEFT JOIN app.support_case s ON s.id = c.case_id LEFT JOIN app.payment p ON p.id = s.payment_id
    WHERE ${aboutIt(tx, about)} ORDER BY c.proposed_at DESC, c.id COLLATE "C" DESC
  `;
  return rows.map((row) => {
    const waits = row.id === proposed?.id;
    return {
      id: row.id,
      reference: row.reference,
      simulated: row.simulated,
      ...(row.difference_id === null ? {} : { difference_id: row.difference_id }),
      ...(row.case_id === null ? {} : { case_id: row.case_id }),
      kind: row.kind,
      effect: waits ? proposed.effect : row.effect,
      state: row.state === "proposed" && !waits ? "outdated" : row.state,
      reason: row.reason,
      ...(row.shop_message === null ? {} : { shop_message: row.shop_message }),
      by: operatorOf(row.by_operator, row.by_name),
      proposed_at: instantOf(row.proposed_us),
      ...(row.decided_by === null || row.decided_us === null || row.decision_note === null
        ? {}
        : {
            decided_by: operatorOf(row.decided_by, row.decided_name),
            decided_at: instantOf(row.decided_us),
            decision_note: row.decision_note,
          }),
      can_approve: waits && waitsFor === null && !theirs && mayApprove(reader.actor, row.by_operator, now),
      version: row.version,
    };
  });
}

/** What may be proposed about it now, and what comes first (the contract's options and `options_wait_for`). */
export const optionsOf = ({ offers, waitsFor, proposed }: Correcting) => ({
  options: proposed === null && waitsFor === null ? offers : [],
  waits: waitsFor === null ? {} : { options_wait_for: waitsFor },
});

// ---- What's written.

/** Who says so, and why. */
export interface Said {
  readonly operatorId: string;
  readonly reason: string;
}

/** The one of this kind that may be proposed now: none when it isn't an option, or its proof is missing. */
export function mayPropose(may: Correcting, kind: CorrectionKind): Offer | null {
  const offer = optionsOf(may).options.find((each) => each.kind === kind);
  return offer === undefined || offer.needs_proof ? null : offer;
}

/**
 * Keeps the one that `by` proposes: its id. What it's about is locked, the clock read after (T1), and none waits about it
 * any more. It moves nothing.
 */
export async function keepProposed(
  tx: Tx,
  about: CorrectionAbout,
  offer: Offer,
  by: Said & { readonly shopMessage?: string },
  now: ServerNow,
): Promise<string> {
  const id = newId("cor");
  const at = pgInstant(now.epochMicroseconds);
  let made = 0;
  for (let draw = 0; draw < REFERENCE_DRAWS && made === 0; draw += 1)
    ({ count: made } = await tx`
      INSERT INTO app.correction ${tx({
        id,
        reference: drawReference(),
        difference_id: "difference" in about ? about.difference : null,
        case_id: "case" in about ? about.case : null,
        kind: offer.kind,
        amount_xof: offer.effect.amount_xof,
        effect: tx.json(offer.effect),
        state: "proposed",
        reason: by.reason,
        shop_message: by.shopMessage ?? null,
        by_operator: by.operatorId,
        proposed_at: at,
        updated_at: at,
        version: 1,
      })} ON CONFLICT (reference) DO NOTHING
    `);
  if (made === 0) throw new Error("corrections: no free reference after every draw");
  return id;
}

/** The one that waits about it no longer holds, since something else came first: whether there was one (FQ127). */
export async function outdate(tx: Tx, about: CorrectionAbout, now: ServerNow): Promise<boolean> {
  const gone = await tx`
    UPDATE app.correction c SET state = 'outdated', version = version + 1,
           updated_at = greatest(updated_at, ${pgInstant(now.epochMicroseconds)}::timestamptz)
    WHERE ${aboutIt(tx, about)} AND state = 'proposed'
  `;
  return gone.count > 0;
}

/** One, locked after what it's about (ADR-077). */
export interface HeldCorrection {
  readonly id: string;
  readonly reference: string;
  readonly state: Row["state"];
  readonly kind: CorrectionKind;
  readonly amount_xof: number;
  readonly effect: Effect;
  readonly shop_message: string | null;
  readonly by_operator: string;
  readonly version: number;
}
export async function lockCorrection(tx: Tx, id: string): Promise<HeldCorrection | undefined> {
  const [row] = await tx<HeldCorrection[]>`
    SELECT id, reference, state, kind, amount_xof::float8 AS amount_xof, effect, shop_message, by_operator, version
    FROM app.correction WHERE id = ${id} FOR UPDATE
  `;
  return row;
}
/** What one is about; none for one that doesn't exist. */
export async function correctionAbout(tx: Tx, id: string): Promise<CorrectionAbout | undefined> {
  const [row] = await tx<{ difference_id: string | null; case_id: string | null }[]>`
    SELECT difference_id, case_id FROM app.correction WHERE id = ${id}
  `;
  if (row?.case_id != null) return { case: row.case_id };
  return row?.difference_id == null ? undefined : { difference: row.difference_id };
}

/** It's decided: approved by another person, or refused. `stated`: whether what it's about was on the partner's statements then (./corrections.ts). */
export async function decided(
  tx: Tx,
  its: HeldCorrection,
  state: "approved" | "refused",
  by: Said,
  now: ServerNow,
  stated: boolean | null = null,
): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  const moved = await tx`
    UPDATE app.correction SET state = ${state}, decided_by = ${by.operatorId}, decided_at = ${at},
           decision_note = ${by.reason}, stated = ${stated}, updated_at = ${at}, version = version + 1
    WHERE id = ${its.id} AND version = ${its.version}
  `;
  if (moved.count !== 1) throw new Error("corrections: the correction moved since it was read");
}
