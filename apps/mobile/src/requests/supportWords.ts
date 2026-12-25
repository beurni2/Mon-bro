// B30's words (docs/plans/stage-2-app-support.md; ux §25; spec §14, §17; T1, T4, T13, T48): what a case
// is about, its state, what that means for the pickup now, its history, what was decided and the
// appeal, from the case as the server answers it (src/api/support.ts). What holds a pickup is said only
// while the case holds it; money only as answered (T35); every date in branch time, heard in full. Pure:
// `now` is the server's time, for the dates' year. src/screens/Support.tsx draws them.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { PaymentProblem, TheirPayment } from "../api/payments.ts";
import type { MyPurchase } from "../api/receipt.ts";
import type { TheirReservation } from "../api/reservations.ts";
import type { CaseResolution, CaseSummary, OwnCase } from "../api/support.ts";
import { tb } from "../copy/index.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";
import type { TimelineStep } from "../ui/Timeline.tsx";
import { place, type Said } from "./matchWords.ts";
import { deadlineOf } from "./reservationWords.ts";
import { countText } from "./terms.ts";

const said = (
  key: "support.openedOn" | "support.decidedOn" | "support.appealSent" | "support.answeredOn",
  iso: string,
  now: number,
): Said => ({
  text: tb(key, { date: formatDateTime(iso, { now: new Date(now).toISOString() }) }),
  spoken: tb(key, { date: formatFullDateTime(iso) }),
});

const referenceOf = (type: "reservation" | "purchase" | "payment" | "intent", reference: string): Said => ({
  text: tb(`support.refs.${type}`, { reference: shownReference(reference) }),
  spoken: tb(`support.refs.${type}`, { reference: spokenReference(reference) }),
});

/** A line of an amount, as the cards show it and as a screen reader hears it. */
export type MoneyRow = { label: string; value: string; spoken: string };
const moneyRow = (label: string, amount: number): MoneyRow => ({
  label,
  value: formatAmount(amount),
  spoken: tb("receipt.spokenRow", { label, amount: spokenAmount(amount) }),
});

/** F51's card: what the case is about, before it's sent. */
export type AboutView = {
  reference: Said;
  line: string;
  money: readonly MoneyRow[];
  note: string | null;
  /** The simulated partner's money (T44). */
  simulated: boolean;
};

export const reservationAbout = (reservation: TheirReservation): AboutView => ({
  reference: referenceOf("reservation", reservation.reference),
  line: `${reservation.product.variant.title} · ${place(reservation)}`,
  money: [moneyRow(tb("reserve.payTitle"), reservation.amountDue)],
  note: tb("support.noOnline"),
  simulated: false,
});

/** The purchase handed over: null for one that isn't (no receipt, nothing to report yet). */
export const purchaseAbout = (purchase: MyPurchase): AboutView | null =>
  purchase.receipt
    ? {
        reference: referenceOf("purchase", purchase.reference),
        line: `${purchase.receipt.product.variant.title} · ${place(purchase.receipt)}`,
        money: [
          moneyRow(tb("receipt.paidAtCounter"), purchase.receipt.paidAtCounter),
          ...(purchase.receipt.paidOnline === 0
            ? []
            : [moneyRow(tb("receipt.paidOnline"), purchase.receipt.paidOnline)]),
        ],
        note: purchase.receipt.paidOnline === 0 ? tb("support.noOnline") : null,
        simulated: false,
      }
    : null;

/** B28's payment, by our reference alone. */
export const paymentAbout = (one: TheirPayment): AboutView => ({
  reference: referenceOf("payment", one.reference),
  line: `${one.entry.title} · ${place({ branch: { name: one.shop, zone: one.zone } })}`,
  money: [moneyRow(tb(`payments.kinds.${one.kind}`), one.amount)],
  note: null,
  simulated: one.simulated,
});

/** What the buyer may say is wrong with it, in the server's order. */
export const problemChoices = (problems: readonly PaymentProblem[]) =>
  problems.map((value) => ({ value, label: tb(`support.problems.${value}`) }));

/** B08's request, by its reference and product alone: never its budget or its words (T8). */
export const intentAbout = (one: { reference: string; title: string }): AboutView => ({
  reference: referenceOf("intent", one.reference),
  line: one.title,
  money: [],
  note: null,
  simulated: false,
});

/** One case in Moi's list: where it stands, what it's about, when it was opened. */
export type CaseCardView = {
  id: string;
  title: Said;
  badge: string;
  /** What it's about, the branch and, about a payment, the problem; none for a case about nothing in particular. */
  about: readonly Said[];
  opened: Said;
  /** The pickup it holds waits (spec §14). */
  held: string | null;
  /** The card's words, heard as one. */
  spoken: string;
};

const caseCardOf = (one: CaseSummary, now: number): CaseCardView => {
  const card = {
    id: one.id,
    title: {
      text: tb("support.refs.case", { reference: shownReference(one.reference) }),
      spoken: tb("support.refs.case", { reference: spokenReference(one.reference) }),
    },
    badge: tb(`support.badges.${one.state}`),
    about: aboutLinesOf(one),
    opened: said("support.openedOn", one.openedAt, now),
    held: one.onHold ? tb("pickup.badges.held") : null,
  };
  const heard = [card.title, ...card.about, card.opened].map((line) => line.spoken);
  return { ...card, spoken: [card.badge, ...(card.held === null ? [] : [card.held]), ...heard].join(". ") };
};

/** Moi's cases, those still open apart from those decided, each in the server's order (the last changed
 * first). */
export const caseListOf = (cases: readonly CaseSummary[], now: number) => ({
  simulated: cases.some((one) => one.payment?.simulated),
  open: cases.filter((one) => one.state !== "resolved").map((one) => caseCardOf(one, now)),
  decided: cases.filter((one) => one.state === "resolved").map((one) => caseCardOf(one, now)),
});

/** F47's line, on « Ma réservation » while the case holds the pickup: « Dossier D-3218 · ouvert le 3 décembre à
 * 11:10 ». */
export const caseLineOf = (one: Pick<CaseSummary, "reference" | "openedAt">, now: number): Said => ({
  text: tb("support.caseLine", {
    reference: shownReference(one.reference),
    date: formatDateTime(one.openedAt, { now: new Date(now).toISOString() }),
  }),
  spoken: tb("support.caseLine", {
    reference: spokenReference(one.reference),
    date: formatFullDateTime(one.openedAt),
  }),
});

/** F52's « Ouvert le 3 décembre à 11:10 ». */
export const openedOnOf = (one: Pick<OwnCase, "openedAt">, now: number): Said =>
  said("support.openedOn", one.openedAt, now);

/** The card that says where the case stands. */
export type CaseStatus = {
  icon: "clock" | "check" | "info";
  edge: "confirmed" | undefined;
  title: string;
  body: string | null;
  line: Said | null;
};

export type CaseView = {
  title: Said;
  badge: string;
  /** Its payment is the simulated partner's (T44). */
  simulated: boolean;
  /** « Réservation R-3218 · Hisense… », then the branch and, about a payment, the problem. */
  about: readonly Said[];
  status: CaseStatus | null;
  /** F54: the money as answered, and what the decision means for the pickup. */
  consequences: { rows: readonly MoneyRow[]; lines: readonly Said[] } | null;
  /** F55: the decision contested, the appeal, and Mon Bro's answer once given. */
  appeal: {
    contested: { title: string; body: string; line: Said };
    statement: string;
    sent: Said;
    answer: { text: string; line: Said | null } | null;
  } | null;
  steps: readonly TimelineStep[];
  /** What the buyer may still do. */
  mayAdd: boolean;
  mayContest: boolean;
};

const photosLine = (photos: number) =>
  photos === 1 ? tb("support.onePhoto") : tb("support.photos", { count: countText(photos) });

function stepsOf(one: OwnCase, now: number): TimelineStep[] {
  const last = one.history.length - 1;
  return one.history.map((step, index) => ({
    when: {
      text: formatDateTime(step.at, { now: new Date(now).toISOString() }),
      spoken: formatFullDateTime(step.at),
    },
    title: tb(`support.steps.${step.kind}`),
    lines: [
      // A decision, an appeal and its answer have their own cards: the history only dates them.
      ...(step.text !== null && ["opened", "buyer_message", "support_message"].includes(step.kind) ? [step.text] : []),
      ...(step.photos > 0 ? [photosLine(step.photos)] : []),
      ...(step.kind === "appealed" ? [tb("support.appealKept")] : []),
    ],
    // The latest step is under way until the case is resolved (F53, F55; all done in F54).
    done: index < last || one.state === "resolved",
  }));
}

/** A decision for the buyer never says the money is back, or on its way (T34, T41): its payment does. */
const decisionOf = ({ payment }: OwnCase, { outcome }: CaseResolution) =>
  payment?.givenBack ? tb("payments.reasons.dispute") : tb(`support.outcomes.${outcome}`);

function statusOf(one: OwnCase, now: number): CaseStatus | null {
  const hold = one.onHold ? tb("support.holdBody") : null;
  if (one.state === "open")
    return {
      icon: "check",
      edge: "confirmed",
      title: tb("support.savedTitle"),
      body: hold,
      line: said("support.openedOn", one.openedAt, now),
    };
  if (one.state === "in_review")
    return { icon: "clock", edge: undefined, title: tb("support.reviewTitle"), body: hold, line: null };
  if (one.state === "appealed")
    return {
      icon: "clock",
      edge: undefined,
      title: tb("support.appealReceived"),
      body:
        one.resolution?.outcome === "reservation_cancelled"
          ? tb("support.appealBodyCancelled")
          : tb("support.appealBody"),
      line: null,
    };
  // Its appeal answered: the decision and the answer have their own cards (`appeal`).
  return one.resolution && !one.appeal
    ? {
        icon: "check",
        edge: "confirmed",
        title: decisionOf(one, one.resolution),
        body: one.resolution.message,
        line: said("support.decidedOn", one.resolution.decidedAt, now),
      }
    : null;
}

/** What a decision changed. A lifted hold moved no money: its new deadline alone, for as long as the
 * reservation can still be collected (`toCollect`), an appeal under examination or not, since the hold
 * stays lifted then (FQ72, FQ73). A case only closed shows amounts only where there are some. The rest
 * waits for the appeal's answer: F55 draws the decision alone. */
function consequencesOf(one: OwnCase, now: number, toCollect: boolean): CaseView["consequences"] {
  const { resolution } = one;
  if (!resolution) return null;
  const { outcome, money, newDeadline } = resolution;
  if (outcome === "hold_lifted")
    return newDeadline !== null && toCollect ? { rows: [], lines: [deadlineOf(newDeadline, now)] } : null;
  if (one.state !== "resolved") return null;
  const cancelled = outcome === "reservation_cancelled";
  // About a payment, only what goes back: whatever else it's owed, its own page says (T34).
  const some = one.payment?.givenBack ?? (money && money.paidOnline + money.paidAtCounter + money.refundDue > 0);
  const rows =
    money && (cancelled || some)
      ? [
          moneyRow(tb("receipt.paidOnline"), money.paidOnline),
          moneyRow(tb("receipt.paidAtCounter"), money.paidAtCounter),
          // What was decided then, true once it's back too.
          moneyRow(tb(one.payment ? "support.refundDecided" : "support.refundDue"), money.refundDue),
        ]
      : [];
  const lines = [
    ...(cancelled ? [tb("support.codeOver")] : []),
    ...(one.payment?.waits ? [tb("payments.refund.waits")] : []),
  ].map((text) => ({ text, spoken: text }));
  return rows.length > 0 || lines.length > 0 ? { rows, lines } : null;
}

/** « Réservation R-3218 · Hisense… », then the branch and, about a payment, the problem: it may have two cases (FQ130). */
function aboutLinesOf({ subject, payment }: Pick<OwnCase, "subject" | "payment">): Said[] {
  const about = payment ? { type: "payment" as const, ...payment } : subject;
  if (!about) return [];
  const reference = about.reference === null ? null : referenceOf(about.type, about.reference);
  const lines: Said[] = [
    reference
      ? { text: `${reference.text} · ${about.title}`, spoken: `${reference.spoken} · ${about.title}` }
      : { text: about.title, spoken: about.title },
  ];
  if (about.branch) {
    const where = place({ branch: about.branch });
    lines.push({ text: where, spoken: where });
  }
  if (payment?.problem) {
    const problem = tb(`support.problems.${payment.problem}`);
    lines.push({ text: problem, spoken: problem });
  }
  return lines;
}

/** `toCollect`: whether the reservation of a lifted hold can still be collected, as last read. */
export function caseViewOf(one: OwnCase, now: number, toCollect = true): CaseView {
  const { resolution, appeal } = one;
  return {
    simulated: one.payment?.simulated ?? false,
    title: {
      text: tb("support.title", { reference: shownReference(one.reference) }),
      spoken: tb("support.title", { reference: spokenReference(one.reference) }),
    },
    badge: tb(`support.badges.${one.state}`),
    about: aboutLinesOf(one),
    status: statusOf(one, now),
    consequences: consequencesOf(one, now, toCollect),
    appeal:
      appeal && resolution
        ? {
            contested: {
              title: decisionOf(one, resolution),
              body: resolution.message,
              line: said("support.decidedOn", resolution.decidedAt, now),
            },
            statement: appeal.statement,
            sent: said("support.appealSent", appeal.sentAt, now),
            answer:
              appeal.answer === null
                ? null
                : {
                    text: appeal.answer,
                    line: appeal.answeredAt === null ? null : said("support.answeredOn", appeal.answeredAt, now),
                  },
          }
        : null,
    steps: stepsOf(one, now),
    mayAdd: one.state !== "resolved",
    mayContest: one.state === "resolved" && appeal === null,
  };
}
