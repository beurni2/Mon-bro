// S12's statements and differences for Studio's smoke tests, where the contract's examples don't give them
// (e2e/fixtures.ts says how the test front serves them, and e2e/geography.spec.ts checks each against the contract). The
// story is the contract's own (packages/contracts src/fixtures/studio-settlements.ts), read here from its examples, on
// the simulated partner (T44), so a sum or a time changed there changes here.
import { messageOf, type ErrorCodeName } from "@monbro/contracts";

import { contractExample } from "../src/contract-examples.ts";
import type { WebFixture } from "./fixtures.ts";

const statements = {
  operation: "listStudioStatements",
  method: "GET",
  path: "/v1/studio/statements",
  status: 200,
} as const;
const statement = {
  operation: "getStudioStatement",
  method: "GET",
  path: "/v1/studio/statements/{statement_id}",
} as const;
const list = {
  operation: "listStudioDifferences",
  method: "GET",
  path: "/v1/studio/differences",
  status: 200,
} as const;
const one = { method: "GET", path: "/v1/studio/differences/{difference_id}" } as const;
const read = { operation: "getStudioDifference", ...one, status: 200 } as const;
const reconcile = {
  operation: "reconcileStudioDifference",
  method: "POST",
  path: "/v1/studio/differences/{difference_id}/reconcile",
} as const;
const followUp = {
  operation: "followStudioDifference",
  method: "POST",
  path: "/v1/studio/differences/{difference_id}/follow-ups",
} as const;

const error = (code: ErrorCodeName, request_id: string, param?: string) => ({
  code,
  message: messageOf(code),
  request_id,
  ...(param === undefined ? {} : { param }),
});

const without = (value: Readonly<Record<string, unknown>>, ...fields: readonly string[]) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => !fields.includes(name)));

const difference = (name: string) => contractExample("getStudioDifference", name);
const [fan, rice] = [difference("amount"), difference("wrong_amount")];
const open = contractExample("listStudioDifferences", "open");
const [, , , payoutRow] = contractExample("listStudioDifferences", "all")["items"] as [object, object, object, object];
const [, , fanRow] = open["items"] as [object, object, object];
/** Money that left with no line, as the list has it. */
const noLineRow = without(
  difference("off_statement"),
  ...["currency", "proofs", "corrections", "options", "history", "can_check", "version", "server_time"],
);
/** The rice's, followed by Ben until the next day at 9:00. */
const followed = {
  ...rice,
  version: Number(rice["version"]) + 1,
  assignee: { user_id: "usr_ben", display_name: "Ben" },
  next_check_at: "2026-12-06T09:00:00Z",
  history: [
    ...(rice["history"] as object[]),
    {
      kind: "followed",
      at: rice["server_time"],
      by: { user_id: "usr_ben", display_name: "Ben" },
      note: "Vu avec Awa.",
    },
  ],
};
/** Asked about and answered, at `at`: the steps that says, after the first ones. */
const askedAt = (value: Record<string, unknown>, at: string, amountXof: number) => ({
  version: Number(value["version"]) + 2,
  updated_at: at,
  server_time: at,
  history: [
    ...(value["history"] as object[]),
    { kind: "asked", at, by: { user_id: "usr_ben", display_name: "Ben" }, note: "À vérifier." },
    { kind: "answered", at, amount_xof: amountXof, times: 1 },
  ],
});
/** The rice's, whose partner says the same: its money isn't to give back until its record has caught up. */
const justAsked = { ...without(rice, "give_back_xof"), ...askedAt(rice, "2026-12-08T10:01:00Z", 2500) };
/** A payout that a message of the partner gave another sum, before any statement; then, asked, it has the sum asked. */
const otherSum = (() => {
  const payout = without(difference("missing_payout"), "statement_id");
  const own = difference("missing_payout")["ours"] as Record<string, unknown>;
  return {
    ...payout,
    kind: "amount",
    ours: { ...without(own, "reference"), recorded: false },
    partner: { ...without(own, "recorded"), amount_xof: 44_500 },
    gap_xof: 500,
    options: [],
  };
})();
/** The same once its day's statement has come, with the partner's written answer: our side may stand, and what waited for a
 * word is then confirmed, at our sum. */
const otherSumStated = (() => {
  const { version, statement_id, options, blocks, history } = difference("missing_payout");
  const [proof] = difference("proposed")["proofs"] as readonly [Record<string, unknown>];
  const [at, by] = ["2026-11-25T07:30:00Z", proof["by"]];
  const [first] = options as readonly [Record<string, unknown>];
  const effect = { ...(first["effect"] as object), confirms_xof: 45_000 };
  return {
    ...otherSum,
    version: Number(version) + 1,
    updated_at: at,
    statement_id,
    blocks,
    options: [{ ...first, effect, needs_proof: false }],
    proofs: [{ ...proof, added_at: at, url_expires_at: "2026-11-25T09:00:00Z" }],
    history: [
      ...(history as object[]),
      { kind: "proof_added", at, proofs: 1, by, note: "Réponse écrite du partenaire." },
    ],
  };
})();
/** Sent twice by its messages, once by its statement: only our side may stand yet. */
const statedOnce = (() => {
  const twice = difference("twice");
  const options = twice["options"] as readonly Record<string, unknown>[];
  return { ...twice, options: options.filter(({ kind }) => kind === "keep_ours") };
})();
/** The partner has it all, but its statements have it in parts: two people say that it's whole. */
const inParts = { ...otherSumStated, partner: { ...otherSumStated.partner, amount_xof: 45_000 }, gap_xof: 0 };
const found = (() => {
  const at = "2026-11-25T08:01:00Z";
  const asked = askedAt(difference("missing_payout"), at, 45_000);
  return {
    ...otherSum,
    ...asked,
    version: asked.version + 1,
    state: "settled",
    settled_by: "partner",
    settled_at: at,
    can_check: false,
    history: [...asked.history, { kind: "settled", at }],
  };
})();
/** Nobody here asked for it, so the partner can't be asked about it. */
const neverAsked = { ...without(difference("not_asked"), "payment"), can_check: false };
/** What a shop gave back, which its statement leaves out: the partner can't be asked about it, a later one may have it. */
const shopReturnMissing = (() => {
  const { ours, ...missing } = difference("missing_payout");
  return {
    ...without(missing, "payout"),
    movement: "shop_return",
    ours: { ...(ours as object), reference: "SIM-RBT-000012", direction: "in" },
    gap_xof: -45_000,
    payment: { id: "pay_repris", reference: "W4KT-8HNB" },
    can_check: false,
  };
})();
/** The first correction taken back and another proposed, both by somebody else. */
const otherCorrection = (() => {
  const waiting = difference("to_decide");
  const [first] = waiting["corrections"] as readonly [Record<string, unknown>];
  const effect = first["effect"] as Record<string, unknown>;
  const loss = { ...first, id: "cor_perte", reference: "Q6WM-3HKT", kind: "loss" };
  return {
    ...waiting,
    version: Number(waiting["version"]) + 2,
    corrections: [{ ...loss, effect: { ...effect, lost_xof: effect["amount_xof"] } }],
  };
})();
/** Taken back by whoever had proposed it. */
const takenBack = (() => {
  const refused = difference("refused");
  const [first] = refused["corrections"] as readonly [Record<string, unknown>];
  const by = first["by"];
  return {
    ...refused,
    corrections: [{ ...first, decided_by: by, decision_note: "Proposée par erreur." }],
    history: (refused["history"] as readonly Record<string, unknown>[]).map((step) =>
      step["kind"] === "refused" ? { ...step, by, note: "Proposée par erreur." } : step,
    ),
  };
})();
/** One that waits, while the partner has to answer about another refund first: nobody approves it, its author no more than others. */
const waitsFirst = {
  ...difference("proposed"),
  options_wait_for: difference("waits")["options_wait_for"],
};
/** A payment of more, counted for its order by a proposal, whose partner was asked again since: until its record has caught
 * up, nothing may be done about it, and the proposal hasn't ended. */
const paused = (() => {
  const more = difference("too_much");
  const [first] = difference("proposed")["corrections"] as readonly [Record<string, unknown>];
  const [option] = more["options"] as readonly [Record<string, unknown>];
  const [at, by, reason] = ["2026-12-09T15:10:00Z", first["by"], "L’acheteur a payé 500 F de trop."];
  const steps = [...(more["history"] as object[]), { kind: "proposed", at, by, note: reason }];
  return {
    ...without(more, "give_back_xof"),
    ...askedAt({ ...more, version: 2, history: steps }, "2026-12-09T15:20:00Z", 3500),
    options: [],
    corrections: [
      {
        ...first,
        id: "cor_trop",
        reference: "T7NB-4WQL",
        difference_id: more["id"],
        kind: "match_payment",
        effect: option["effect"],
        state: "outdated",
        reason,
        proposed_at: at,
      },
    ],
  };
})();
const withProof = contractExample("addStudioDifferenceProofs", "attached");

const health = {
  operation: "getStudioMoneyHealth",
  method: "GET",
  path: "/v1/studio/money-health",
  status: 200,
} as const;

export const SETTLEMENT_FIXTURES: Readonly<Record<string, WebFixture>> = {
  // Everything that can wait at the partner, more than one of each.
  "web-money-waits": {
    ...health,
    body: {
      ...contractExample("getStudioMoneyHealth", "some"),
      waiting_messages: 4,
      oldest_waiting_message_at: "2026-12-08T09:40:00Z",
      unread_messages: 2,
      unanswered_payouts: 2,
      payouts_to_check: 1,
      oldest_unsettled_payout: { id: "pyo_a_1208", reference: "P4QT-8MNA", since: "2026-12-07T09:00:00Z" },
    },
  },
  // Payments wait, and the answer doesn't say which is the oldest: Studio can't read it.
  "web-money-waits-unread": {
    ...health,
    body: without(contractExample("getStudioMoneyHealth", "some"), "oldest_unresolved_payment"),
  },
  // One of each.
  "web-money-waits-one": {
    ...health,
    body: {
      ...contractExample("getStudioMoneyHealth", "some"),
      unresolved_payments: 1,
      waiting_messages: 1,
      oldest_waiting_message_at: "2026-12-08T09:40:00Z",
      open_refunds: 1,
      payouts_to_check: 1,
      oldest_unsettled_payout: { id: "pyo_a_1208", reference: "P4QT-8MNA", since: "2026-12-07T09:00:00Z" },
      held_sales: 1,
    },
  },
  "web-statements-many-missing": {
    ...statements,
    body: {
      ...contractExample("listStudioStatements", "some"),
      missing_days: [
        "2026-12-05",
        "2026-12-03",
        "2026-12-02",
        "2026-12-01",
        "2026-11-30",
        "2026-11-29",
        "2026-11-28",
        "2026-11-27",
        "2026-11-26",
      ],
    },
  },
  "web-statements-some-unread": {
    ...statements,
    body: {
      ...contractExample("listStudioStatements", "some"),
      missing_days: ["2026-12-05", "2026-12-03"],
      unread_days: [{ day: "2026-12-05", why: "sums", heard_at: "2026-12-08T09:40:00Z" }],
    },
  },
  "web-statements-eight-missing": {
    ...statements,
    body: {
      ...contractExample("listStudioStatements", "some"),
      missing_days: ["05", "04", "03", "02", "01"]
        .map((day) => `2026-12-${day}`)
        .concat(["2026-11-30", "2026-11-29", "2026-11-28"]),
    },
  },
  "web-statements-bad-cursor": {
    ...statements,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_statements_cursor", "cursor"),
  },
  "web-statements-page-emptied": {
    ...statements,
    body: contractExample("listStudioStatements", "some"),
    inTurn: [contractExample("listStudioStatements", "none"), contractExample("listStudioStatements", "some")],
  },
  // Every line of the day agrees, and what an earlier day left is still there.
  "web-statement-left-by-before": {
    ...statement,
    status: 200,
    body: {
      ...contractExample("getStudioStatement", "agrees"),
      ours: { opening_xof: 578_000, in_xof: 34_000, out_xof: 40_000, corrections_xof: 0, closing_xof: 572_000 },
      gap_xof: -500,
      to_cover_xof: 0,
    },
  },
  // Every line agrees, and one of them is of another day on our side: the two come closer, and nothing's to settle here.
  "web-statement-other-day": {
    ...statement,
    status: 200,
    body: {
      ...contractExample("getStudioStatement", "agrees"),
      ours: { opening_xof: 578_000, in_xof: 33_800, out_xof: 40_000, corrections_xof: 0, closing_xof: 571_800 },
      gap_xof: -300,
      to_cover_xof: 0,
    },
  },
  // The first one apart: we learned of a movement of that day once our side of it was closed, and
  // count it on the next.
  "web-statement-learned-late": {
    ...statement,
    status: 200,
    body: {
      ...contractExample("getStudioStatement", "agrees"),
      ours: { opening_xof: 577_500, in_xof: 24_000, out_xof: 40_000, corrections_xof: 0, closing_xof: 561_500 },
      opening_gap_xof: 0,
      gap_xof: 10_000,
      to_cover_xof: 0,
    },
  },
  // The same day, still being compared: what's left at its end says nothing yet.
  "web-statement-checking-gap": {
    ...statement,
    status: 200,
    body: {
      ...contractExample("getStudioStatement", "checking"),
      ours: { opening_xof: 578_000, in_xof: 34_000, out_xof: 40_000, corrections_xof: 0, closing_xof: 572_000 },
      gap_xof: -500,
    },
  },
  // The day no line explains the start of, after days that had left a difference already.
  "web-statement-start-of-both": {
    ...statement,
    status: 200,
    body: {
      ...contractExample("getStudioStatement", "off_statement"),
      ours: { opening_xof: 572_000, in_xof: 21_000, out_xof: 0, corrections_xof: 0, closing_xof: 593_000 },
      opening_gap_xof: -1_700,
      gap_xof: -1_700,
    },
  },
  "web-statement-missing": { ...statement, status: 404, body: error("NOT_FOUND", "req_web_statement_missing") },
  "web-differences-first-page": { ...list, body: { ...open, next_cursor: "page-2" } },
  "web-differences-settled": { ...list, body: { ...open, items: [payoutRow] } },
  "web-differences-of-day": { ...list, body: { ...open, items: [fanRow] } },
  "web-differences-of-day-no-line": { ...list, body: { ...open, items: [noLineRow] } },
  "web-differences-of-day-settled": { ...list, body: { ...open, items: [{ ...fanRow, state: "settled" }] } },
  "web-differences-page-emptied": {
    ...list,
    body: open,
    inTurn: [contractExample("listStudioDifferences", "none"), open],
  },
  "web-differences-bad-cursor": {
    ...list,
    status: 422,
    body: error("INVALID_REQUEST", "req_web_differences_cursor", "cursor"),
  },
  // One difference, and the same read again once something was done.
  "web-difference-then-settled": { ...read, body: found, inTurn: [otherSum, found] },
  // Asked about, it isn't to give back for some minutes: its record has to catch up.
  "web-difference-just-asked": { ...read, body: justAsked },
  "web-difference-then-asked": { ...read, body: justAsked, inTurn: [rice, justAsked] },
  "web-difference-then-followed": { ...read, body: followed, inTurn: [rice, followed] },
  "web-difference-followed-now": { ...read, body: followed },
  "web-difference-correction-taken-back": { ...read, body: takenBack },
  "web-difference-other-correction": { ...read, body: otherCorrection },
  "web-difference-correction-paused": { ...read, body: paused },
  // Whoever has a part in it, while nothing may be done about it, then once it's settled (FQ150).
  "web-difference-yours-paused": { ...read, body: { ...paused, your_part: "buyer" } },
  "web-difference-yours-settled": { ...read, body: { ...difference("settled"), your_part: "buyer" } },
  "web-difference-correction-waits": { ...read, body: waitsFirst },
  "web-difference-before-statement": { ...read, body: otherSum },
  "web-difference-stated-once": { ...read, body: statedOnce },
  "web-difference-in-parts": { ...read, body: inParts },
  "web-difference-other-sum": { ...read, body: otherSumStated },
  "web-difference-never-asked": { ...read, body: neverAsked },
  "web-difference-shop-return-missing": { ...read, body: shopReturnMissing },
  "web-difference-proved": { ...read, body: withProof },
  "web-difference-missing": { ...read, status: 404, body: error("NOT_FOUND", "req_web_difference_missing") },
  "web-difference-check-explained": {
    ...reconcile,
    status: 200,
    body: { reply: "answered", difference: found },
  },
  "web-difference-check-still-missing": {
    ...reconcile,
    status: 200,
    body: { reply: "answered", difference: difference("missing_payout") },
  },
  "web-difference-check-other-sum": {
    ...reconcile,
    status: 200,
    body: { reply: "answered", difference: justAsked },
  },
  "web-difference-check-asked-recently": {
    ...reconcile,
    status: 200,
    body: { reply: "asked_recently", difference: fan },
  },
  "web-difference-check-nothing-to-ask": {
    ...reconcile,
    status: 200,
    body: { reply: "nothing_to_ask", difference: found },
  },
  "web-difference-check-gone": { ...reconcile, status: 404, body: error("NOT_FOUND", "req_web_difference_gone") },
  "web-difference-check-forbidden": {
    ...reconcile,
    status: 403,
    body: error("FORBIDDEN", "req_web_difference_forbidden"),
  },
  "web-difference-followed": { ...followUp, status: 200, body: followed },
  "web-difference-follow-changed": {
    ...followUp,
    status: 409,
    body: error("VERSION_CONFLICT", "req_web_difference_follow"),
  },
  "web-difference-follow-settled": {
    ...followUp,
    status: 409,
    body: error("STATE_CONFLICT", "req_web_difference_follow_settled"),
  },
};
