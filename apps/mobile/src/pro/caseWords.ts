// A shop's cases in words (vous), as handoff 7's F11 and F12 draw M19 (Stage 4, slices 6a and 6b;
// docs/plans/stage-4-app-shop-disputes.md, docs/plans/stage-4-app-shop-cases.md). The screens only draw what these give.
// - A case shows only to someone who may still read it there (`mayReadCase`; T20): a copy kept from before a role changed
//   never shows more than the role allows.
// - What the customer reported is said in one of our own sentences, and nothing says that they wrote or sent more (T9).
// - Each sum is the server's: what the case blocks, what won't be paid, or what's to give back (T38). Money is said to be
//   back only with the partner's own time (T34).
// - The time to answer is judged by the server's clock now, not the last answer's (T1).
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { ShopCase, ShopCaseKind, ShopCaseStep, ShopCaseSummary } from "../api/shopCases.ts";
import { tp } from "../copy/index.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";
import type { Said } from "./counterWords.ts";
import { hasCapability } from "./words.ts";

type Key = Parameters<typeof tp>[0];

const plain = (words: string): Said => ({ text: words, spoken: words });
const dated = (key: Key, iso: string, now: string): Said => ({
  text: tp(key, { date: formatDateTime(iso, { now }) }),
  spoken: tp(key, { date: formatFullDateTime(iso) }),
});
const referred = (key: Key, reference: string): Said => ({
  text: tp(key, { reference: shownReference(reference) }),
  spoken: tp(key, { reference: spokenReference(reference) }),
});
const summed = (key: Key, francs: number): Said => ({
  text: tp(key, { amount: formatAmount(francs) }),
  spoken: tp(key, { amount: spokenAmount(francs) }),
});

/** Who may read a case: a payout's, whoever follows the branch's money; any other, whoever manages the branch. */
export const mayReadCase = (kind: ShopCaseKind, capabilities: readonly string[]) =>
  kind === null || hasCapability(capabilities, kind === "payout" ? "view_settlements" : "manage_branches");

/** Whether there's any the person may read at the branch. */
export const mayReadCases = (capabilities: readonly string[]) =>
  hasCapability(capabilities, "manage_branches") || hasCapability(capabilities, "view_settlements");

/** Who opens a case about a sale or the restriction, and contests a decision: whoever manages the branch. */
export const mayOpenCase = (capabilities: readonly string[]) => hasCapability(capabilities, "manage_branches");

/** What it's about: the product and its sale, the payout, or the restriction. */
function aboutOf({ sale, payout, kind }: ShopCaseSummary): { title: Said; line: Said | null } | null {
  if (sale)
    return {
      title: plain(sale.quantity > 1 ? tp("cases.pieces", { title: sale.title, count: sale.quantity }) : sale.title),
      line: referred("money.sale", sale.reference),
    };
  if (payout)
    return { title: summed("cases.payout", payout.amount), line: referred("cases.payoutReference", payout.reference) };
  return kind === "restriction" ? { title: plain(tp("cases.restriction")), line: null } : null;
}

/** Whether Mon Bro's question waits, and past which time it's late. */
const waiting = ({ question }: ShopCaseSummary, now: string) =>
  question?.waits ? { ...question, late: Date.parse(now) >= Date.parse(question.answerBy) } : null;

const owes = ({ debt }: ShopCaseSummary) => (debt !== null && debt.returnedAt === null ? debt : null);

export type CaseRow = {
  id: string;
  title: string;
  line: string | null;
  status: string;
  /** Mon Bro waits for the shop's answer. */
  waits: boolean;
  spoken: string;
};

function rowOf(one: ShopCaseSummary, now: string): CaseRow {
  const about = aboutOf(one) ?? { title: plain(tp(`cases.titles.${one.kind ?? "other"}`)), line: null };
  const question = waiting(one, now);
  const debt = owes(one);
  const status = question
    ? question.late
      ? plain(tp("cases.lateRow"))
      : dated("cases.answerBy", question.answerBy, now)
    : debt
      ? summed("cases.toReturn", debt.left)
      : plain(tp(`cases.statuses.${one.state}`));
  return {
    id: one.id,
    title: about.title.text,
    line: about.line?.text ?? null,
    status: status.text,
    waits: question !== null,
    spoken: [about.title, about.line, status].flatMap((said) => (said ? [said.spoken] : [])).join(". "),
  };
}

export type CaseListView = { simulated: boolean; rows: CaseRow[] };

/** « Assistance », in the server's order: those whose question waits first. */
export function caseListOf(
  cases: readonly ShopCaseSummary[],
  capabilities: readonly string[],
  now: string,
): CaseListView {
  const shown = cases.filter((one) => mayReadCase(one.kind, capabilities));
  return { simulated: shown.some((one) => one.simulated), rows: shown.map((one) => rowOf(one, now)) };
}

export type WrittenView = { id: string; who: Said; text: string | null; photos: string | null };

export type ShopCaseView = {
  simulated: boolean;
  title: string;
  reference: Said;
  about: { title: Said; line: Said | null } | null;
  /** The money the case is about, each on its line. */
  money: Said[];
  /** The debt's own line and the reference to give with that money. */
  toReturn: { why: string; reference: Said } | null;
  /** Once decided: when, and what Mon Bro wrote. */
  decision: { on: Said; message: string } | null;
  /** What was reported, until it's decided; null for a problem this version doesn't know: the title says it. */
  reason: string | null;
  /** What was written, the oldest first; once decided, only what came after. */
  written: WrittenView[];
  /** Where it stands, while nothing waits for the shop; and its own appeal, whatever else waits. */
  status: string | null;
  /** While the shop's appeal waits: what the decision does meanwhile (FQ128). */
  meanwhile: string | null;
  question: { text: string; by: Said; late: boolean } | null;
  mayAdd: boolean;
};

const photosOf = (count: number) =>
  count === 0 ? null : tp(count === 1 ? "cases.photosOne" : "cases.photos", { count: String(count) });

/** Whose words each step is: what the shop writes is its answer when a question was open, else a message of its own. */
function whoWrote(steps: readonly ShopCaseStep[]): Key[] {
  let open = false;
  return steps.map(({ kind }): Key => {
    if (kind === "question") open = true;
    if (kind !== "answer") return kind === "reopened" ? "cases.wrote.message" : `cases.wrote.${kind}`;
    const answers = open;
    open = false;
    return answers ? "cases.wrote.answer" : "cases.wrote.opened";
  });
}

/** What's written on the page. The question that waits has its own place, over the field; what says only where the case
 * stands has no line. */
function writtenOf(one: ShopCase, now: string): WrittenView[] {
  const kinds = one.history.map((step) => step.kind);
  const who = whoWrote(one.history);
  const from = one.decision ? kinds.lastIndexOf("decided") + 1 : 0;
  const asked = one.question?.waits ? kinds.lastIndexOf("question") : -1;
  return one.history.flatMap((step, index) =>
    index < from || step.kind === "reopened" || index === asked || (!step.text && step.photos === 0)
      ? []
      : [
          {
            id: `${step.kind}-${step.at}-${String(index)}`,
            who: dated(who[index] ?? "cases.wrote.message", step.at, now),
            text: step.text,
            photos: photosOf(step.photos),
          },
        ],
  );
}

function moneyOf(one: ShopCase, now: string): Said[] {
  if (one.held !== null) return [summed("cases.held", one.held)];
  if (one.decision?.notPaid) return [summed("cases.notPaid", one.decision.notPaid)];
  if (one.debt?.returnedAt) {
    const { amount, returnedAt } = one.debt;
    return [
      {
        text: tp("cases.returned", { amount: formatAmount(amount), date: formatDateTime(returnedAt, { now }) }),
        spoken: tp("cases.returned", { amount: spokenAmount(amount), date: formatFullDateTime(returnedAt) }),
      },
    ];
  }
  const debt = owes(one);
  if (debt)
    return [
      debt.left === debt.amount
        ? summed("cases.toReturn", debt.left)
        : {
            text: tp("cases.toReturnPart", { left: formatAmount(debt.left), amount: formatAmount(debt.amount) }),
            spoken: tp("cases.toReturnPart", { left: spokenAmount(debt.left), amount: spokenAmount(debt.amount) }),
          },
    ];
  return one.decision?.outcome === "supplied_as_agreed" ? [plain(tp("cases.freed"))] : [];
}

/** `now`: the server's time now (T1). */
export function shopCaseViewOf(one: ShopCase, now: string): ShopCaseView {
  const { decision } = one;
  const debt = owes(one);
  // Mon Bro may ask on a decided case too, about money to give back: the server alone says whether it waits (FQ128).
  const question = waiting(one, now);
  // « closed »: nothing was decided about the money.
  const ended = !decision?.outcome || decision.outcome === "closed";
  const again = one.history.some((step) => step.kind === "reopened");
  return {
    simulated: one.simulated,
    title: decision ? tp(`cases.outcomes.${decision.outcome ?? "other"}`) : tp(`cases.titles.${one.kind ?? "other"}`),
    reference: referred("cases.case", one.reference),
    about: aboutOf(one),
    money: moneyOf(one, now),
    toReturn: debt ? { why: tp("money.toReturnWhy"), reference: referred("money.toReturnWith", debt.reference) } : null,
    decision: decision
      ? { on: dated(ended ? "cases.endedOn" : "cases.decidedOn", decision.decidedAt, now), message: decision.message }
      : null,
    reason: !decision && one.kind === "dispute" && one.problem ? tp(`cases.problems.${one.problem}`) : null,
    written: writtenOf(one, now),
    status:
      one.state === "appealed"
        ? tp("cases.statuses.appealed")
        : decision || question
          ? null
          : tp(again ? "cases.statuses.again" : `cases.statuses.${one.state === "open" ? "open" : "in_review"}`),
    meanwhile: one.state === "appealed" ? tp("cases.contest.meanwhile") : null,
    question: question
      ? {
          text: question.text,
          by: question.late ? plain(tp("cases.late")) : dated("cases.answerBy", question.answerBy, now),
          late: question.late,
        }
      : null,
    mayAdd: one.canAdd,
  };
}

/** What a new case is about, over its field. */
export type NewCaseView = { simulated: boolean; title: Said; line: Said | null };

/** A sale of « Bloqué », or the restriction. */
export const newCaseOf = (sale: { title: string; reference: string; simulated: boolean } | null): NewCaseView =>
  sale
    ? { simulated: sale.simulated, title: plain(sale.title), line: referred("money.sale", sale.reference) }
    : { simulated: false, title: plain(tp("cases.restriction")), line: null };
