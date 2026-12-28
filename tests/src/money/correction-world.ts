// What two people do about a difference with the partner, for the corrections' tests (docs/plans/stage-4-corrections.md
// section 3), over a payment's world (./payment-world.ts): the partner's written answer attached, a correction proposed,
// and another person's decision.
import { randomUUID } from "node:crypto";
import { PLANTED_PDF, type Movement, type StatementLine } from "@monbro/api/testing";
import { expect } from "vitest";
import { send } from "../support/money-cases.ts";
import { randomId } from "../random.ts";
import { answered, readAs, someone, type Json } from "./asks.ts";
import { MINUTE, paid, type PaymentWorld } from "./payment-world.ts";
import { amend, differencesOf, nextDay, onlyDifference, today, withMore } from "./statement-world.ts";

const DIFFERENCES = "/v1/studio/differences";
export const WHY = "Le partenaire l’a écrit le 6 janvier.";
export const NOTE = "J’ai relu les deux côtés.";

/** A difference as finance reads it. */
export const readDifference = (world: PaymentWorld, who: string, id: string): Promise<Json> =>
  answered(world, who, "getStudioDifference", `${DIFFERENCES}/${id}`);

/** The corrections it offers now, by kind, with what each would do. */
export const offered = (its: Json): Record<string, Json> =>
  Object.fromEntries(
    (its["options"] as { kind: string; effect: Json; needs_proof: boolean }[]).map(({ kind, effect, needs_proof }) => [
      kind,
      { ...effect, needs_proof },
    ]),
  );

/** The partner's written answer: a PDF of `who`'s, attached to the difference. */
export async function attachAnswer(world: PaymentWorld, who: string, id: string): Promise<Json> {
  const body = { content_type: "application/pdf", byte_size: PLANTED_PDF.length };
  const ticket = readAs("createStudioProofUpload", await send(world, who, "/v1/studio/proof-uploads", body));
  if (!world.storage.arrive(ticket["upload_url"] as string, PLANTED_PDF, "application/pdf"))
    throw new Error("correction-world: the file didn't arrive");
  await world.work();
  const { version } = await readDifference(world, who, id);
  const proof = { proof_upload_ids: [ticket["upload_id"] as string], note: "Réponse écrite du partenaire." };
  const written = { version: Number(version), key: randomUUID() };
  return readAs("addStudioDifferenceProofs", await send(world, who, `${DIFFERENCES}/${id}/proofs`, proof, written));
}

/** « Proposer un ajustement », of a difference read at `version`. */
export const proposing = (
  world: PaymentWorld,
  who: string,
  id: string,
  kind: string,
  version: unknown,
  key: string = randomUUID(),
) => send(world, who, `${DIFFERENCES}/${id}/corrections`, { kind, reason: WHY }, { version: Number(version), key });
/** The same, as the difference reads now: the correction it then has, waiting. */
export async function proposed(world: PaymentWorld, who: string, id: string, kind: string): Promise<Json> {
  const { version } = await readDifference(world, who, id);
  const after = readAs("proposeStudioDifferenceCorrection", await proposing(world, who, id, kind, version));
  const [last] = after["corrections"] as Json[];
  if (after["state"] !== "correction_proposed" || last?.["state"] !== "proposed")
    throw new Error("correction-world: nothing waits");
  return last;
}
/** « Approuver » or « Refuser », of a correction read at `version`. */
export const deciding = (
  world: PaymentWorld,
  who: string,
  id: unknown,
  decision: "approve" | "refuse",
  version: unknown = 1,
  key: string = randomUUID(),
) =>
  send(...([world, who, `/v1/studio/corrections/${String(id)}/decision`, { decision, note: NOTE }] as const), {
    version: Number(version),
    key,
  });
export const decided = async (world: PaymentWorld, who: string, id: unknown, decision: "approve" | "refuse") =>
  readAs("decideStudioCorrection", await deciding(world, who, id, decision));

/** One person proposes `kind`, with the partner's answer when it still needs one, and another approves it. */
export async function correct(
  world: PaymentWorld,
  { author, approver }: { readonly author: string; readonly approver: string },
  id: string,
  kind: string,
): Promise<Json> {
  if (offered(await readDifference(world, author, id))[kind]?.["needs_proof"] === true)
    await attachAnswer(world, author, id);
  return decided(world, approver, (await proposed(world, author, id, kind))["id"], "approve");
}

/** Two of finance's. */
export const two = async (world: PaymentWorld) => ({
  author: await someone(world, "finance"),
  approver: await someone(world, "admin"),
});
export const NOTHING = { refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 0, lost_xof: 0, left_xof: 0 };
export const states = async (world: PaymentWorld, debit: string | null) =>
  (await world.refunds(debit ?? "")).map(({ state, trouble, amount }) => [state, trouble, amount]);
/** What each entry about a debit moved, or about none: a fee, and what's lost outside any of them. */
export const journal = async (world: PaymentWorld, debit: string | null) =>
  (
    await world.sql<{ line: string }[]>`
      SELECT concat_ws(' ', kind, amount_xof) AS line FROM app.journal_entry
      WHERE debit_id IS NOT DISTINCT FROM ${debit} ORDER BY seq`
  ).map(({ line }) => line);
export const never = (): never => {
  throw new Error("nothing there");
};
export const lineOf = (lines: readonly StatementLine[], kind: StatementLine["kind"]): StatementLine => {
  const line = lines.find((each) => each.kind === kind);
  if (line === undefined) throw new Error(`no ${kind} on the statement`);
  return line;
};
/** The line a statement has for a movement that left. */
export const lineFor = ({
  kind,
  providerReference,
  reference,
  merchant,
  amount,
  effectiveAt,
}: Movement): StatementLine => ({
  ...{ kind, direction: "out", currency: "XOF", providerReference, reference, merchant },
  ...{ amount, effectiveAt: effectiveAt ?? never() },
});
/** Today's statement has these too, once it's compared. */
export async function stated(world: PaymentWorld, ...movements: Movement[]): Promise<void> {
  amend(world, today(world), (lines) => [...lines, ...movements.map(lineFor)]);
  await nextDay(world);
}
/** Each day's statement has what left on it too, among all that a test's own partner holds, as `holds` says it by then. */
export function statesDaily(world: PaymentWorld, holds: () => readonly Movement[]): void {
  const on = ({ effectiveAt }: StatementLine) => new Date(Number(effectiveAt / 1000n)).toISOString().slice(0, 10);
  world.script.statement = (its, day) => {
    if (its === null) return null;
    const left = holds().flatMap((movement) => (movement.status === "confirmed" ? [lineFor(movement)] : []));
    const before = left.filter((line) => on(line) < day).reduce((sum, { amount }) => sum - amount, 0);
    return withMore(
      its,
      before,
      left.filter((line) => on(line) === day),
    );
  };
}
/** A refund of 15 000 that the partner says it made for `amount`, in its message and its record. */
export async function refundOf(world: PaymentWorld, amount: number) {
  const sale = await paid(world);
  world.holdRefunds();
  await sale.end("buyer_cancelled");
  await world.pass(MINUTE);
  const [refund] = await world.refunds(sale.payment.debit ?? "");
  if (refund === undefined) throw new Error("no refund");
  const said = world.refundMovement(refund, await world.merchantOf(sale.order), { amount });
  world.recordRefund(said);
  await world.tell(said);
  await world.pass(10 * MINUTE);
  expect(await states(world, sale.payment.debit)).toEqual([["exception", "mismatch", 15_000]]);
  return { ...sale, refund, said, id: (await onlyDifference(world)).id };
}

/** The one difference that isn't settled. */
export const open = async (world: PaymentWorld) => {
  const [its, ...others] = (await differencesOf(world)).filter(({ settled }) => !settled);
  if (its === undefined || others.length > 0) throw new Error(`${String(others.length + 1)} differences open, or none`);
  return its;
};
export const kinds = (read: Json) => Object.keys(offered(read)).sort();
export const holding = (read: Json, kind: string) =>
  (offered(read)[kind]?.["frees"] as { still_held_by: string[] }[]).map((sale) => sale.still_held_by);

/** A refund of 3 000 of a paid order whose final price is known, as the partner's record then says the test's. */
export async function refunded(world: PaymentWorld) {
  const sale = await paid(world);
  world.holdRefunds();
  await sale.price(12_000);
  await world.pass(MINUTE);
  const [refund] = await world.refunds(sale.payment.debit ?? "");
  if (refund === undefined) throw new Error("no refund");
  const merchant = await world.merchantOf(sale.order);
  const say = (over: Partial<Movement> = {}) => world.refundMovement(refund, merchant, over);
  const first = say();
  world.recordRefund(first);
  await world.tell(first);
  await world.pass(10 * MINUTE);
  expect(await states(world, sale.payment.debit)).toEqual([["confirmed", null, 3_000]]);
  return { ...sale, refund, say, first };
}

/** `xof` comes into the account now, or leaves it, for nothing of ours, on a line of today's statement: its reference there. */
const moves =
  (direction: StatementLine["direction"]) =>
  (
    world: PaymentWorld,
    xof: number,
    reference = `SIM-${randomId("OWN")}`,
    kind: StatementLine["kind"] = "withdrawal",
  ): string => {
    const effectiveAt = world.now().epochMicroseconds;
    const line: StatementLine = {
      ...{ kind, direction, currency: "XOF", merchant: null, reference: null },
      ...{ amount: xof, providerReference: reference, effectiveAt },
    };
    amend(world, today(world), (lines) => [...lines, line]);
    return reference;
  };
export const comes = moves("in");
export const leaves = moves("out");
/** Mon Bro puts `xof` there: today's statement says so, and two people name it. */
export async function putIn(
  world: PaymentWorld,
  who: { readonly author: string; readonly approver: string },
  xof: number,
) {
  comes(world, xof);
  await nextDay(world);
  const came = (await differencesOf(world)).find(
    ({ settled, movement, theirs }) => !settled && movement === "other" && theirs === xof,
  );
  if (came === undefined) throw new Error("nothing came");
  return correct(world, who, came.id, "own_money");
}
