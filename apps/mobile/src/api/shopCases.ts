// A shop's cases (Stage 4, slices 6a and 6b; M19; ux §15, §26; spec §17 to §19; T6, T7, T9, T14, T34, T42, T54; FQ71,
// FQ128; docs/plans/stage-4-app-shop-disputes.md, docs/plans/stage-4-app-shop-cases.md): why a sale's money is held, Mon
// Bro's question, the shop's answer, what was decided and what the shop contests; and a case the shop opens itself. For
// the branch's owner and manager, and for its finance role when it's about a payout.
// - Each answer is copied field by field (T9): what the customer wrote, showed or paid with isn't in the contract, and a
//   field or a step a later version adds stays out of the app.
// - Its photos are the shop's own: kept as a count alone, never their signed addresses (T14).
// - Memory only: neither key is one of PERSISTED's shapes (src/api/keys.ts), and both go with the right to read them
//   (src/api/cache.ts `NEEDS`).
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isBranchCase,
  isBranchCasePage,
  piecesOf,
  SHOP_PROBLEMS,
  type BranchCaseBody,
  type BranchCasePageBody,
  type BranchCaseSummaryBody,
} from "./shapes.ts";

const KINDS = ["dispute", "payment_taken_back", "not_collected", "sale", "payout", "restriction"] as const;
const OUTCOMES = ["supplied_as_agreed", "given_back", "loss_to_shop", "loss_not_to_shop", "closed"] as const;
/** The steps with words of the shop's or to it, and those that say where the case stands. */
const STEPS = [
  "opened",
  "question",
  "message",
  "answer",
  "decided",
  "reopened",
  "appealed",
  "appeal_answered",
] as const;

/** What it's about; null for one a later version adds, as each of the three below. */
export type ShopCaseKind = (typeof KINDS)[number] | null;
export type ShopCaseProblem = (typeof SHOP_PROBLEMS)[number] | null;
export type ShopCaseOutcome = (typeof OUTCOMES)[number] | null;

export type ShopCaseQuestion = {
  text: string;
  answerBy: string;
  /** No answer came, and nothing was decided since. */
  waits: boolean;
};

export type ShopCaseSummary = {
  id: string;
  reference: string;
  kind: ShopCaseKind;
  state: BranchCaseBody["state"];
  /** The simulated partner's money: said wherever it shows (T44). */
  simulated: boolean;
  problem: ShopCaseProblem;
  /** `quantity`: how many pieces, which every amount is for. */
  sale: { reference: string; title: string; quantity: number } | null;
  payout: { reference: string; amount: number } | null;
  /** What the case blocks now of the shop's money. */
  held: number | null;
  /** What the shop has to give back for this sale, what's left of it, and when the partner confirmed all of it came
   * back (T34). */
  debt: { reference: string; amount: number; left: number; returnedAt: string | null } | null;
  question: ShopCaseQuestion | null;
};

export type ShopCaseStep = { kind: (typeof STEPS)[number]; at: string; text: string | null; photos: number };

export type ShopCase = ShopCaseSummary & {
  history: readonly ShopCaseStep[];
  decision: { outcome: ShopCaseOutcome; message: string; decidedAt: string; notPaid: number | null } | null;
  /** The shop may still write, or add a photo. */
  canAdd: boolean;
  /** The decision may be contested, once. */
  canAppeal: boolean;
  serverTime: string;
};

export type ShopCases = { items: readonly ShopCaseSummary[]; serverTime: string };

const known = <T extends string>(all: readonly T[], said: string | undefined): T | null =>
  all.find((one) => one === said) ?? null;

const summaryOf = (body: BranchCaseSummaryBody): ShopCaseSummary => ({
  id: body.id,
  reference: body.reference,
  kind: known(KINDS, body.kind),
  state: body.state,
  simulated: body.simulated,
  problem: known(SHOP_PROBLEMS, body.problem),
  sale: body.sale
    ? { reference: body.sale.reference, title: body.sale.product_title, quantity: piecesOf(body.sale) }
    : null,
  payout: body.payout ? { reference: body.payout.reference, amount: body.payout.amount_xof } : null,
  held: body.held_xof ?? null,
  debt: body.debt
    ? {
        reference: body.debt.reference,
        amount: body.debt.owed_xof,
        left: body.debt.left_xof,
        returnedAt: body.debt.returned_at ?? null,
      }
    : null,
  question: body.question
    ? { text: body.question.text, answerBy: body.question.answer_by, waits: body.question.waits }
    : null,
});

export const shopCase = (body: BranchCaseBody): ShopCase => ({
  ...summaryOf(body),
  history: body.history.flatMap((step) => {
    const kind = known(STEPS, step.kind);
    return kind === null ? [] : [{ kind, at: step.at, text: step.text ?? null, photos: step.photos ?? 0 }];
  }),
  decision: body.decision
    ? {
        outcome: known(OUTCOMES, body.decision.outcome),
        message: body.decision.message,
        decidedAt: body.decision.decided_at,
        notPaid: body.decision.not_paid_xof ?? null,
      }
    : null,
  canAdd: body.can_add,
  canAppeal: body.can_appeal,
  serverTime: body.server_time,
});

/** Another branch's answer is no answer (T7). */
function ownCase(answer: Fetched<BranchCaseBody>, branchId: string, caseId: string): Fetched<ShopCase> {
  if (answer.data.id !== caseId || answer.data.branch.id !== branchId) throw new FailureError({ kind: "unavailable" });
  return { data: shopCase(answer.data), at: answer.at };
}

/** Far more pages than one branch has of cases. Past that the read fails, rather than leave some out unsaid. */
const MOST_PAGES = 20;

/** NOT_FOUND answered as null: not there (T7). A failure would take the branch's other copies with it
 * (src/api/cache.ts `forget`), and Boutique reads the list only to know whether « Assistance » is one of its ways. */
async function orNone<T>(read: Promise<Fetched<T>>): Promise<Fetched<T | null>> {
  try {
    return await read;
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
    throw error;
  }
}

/** `GET /v1/branches/{branch_id}/support-cases` (« Assistance »): those whose question waits first, as sent; null when
 * the server has no list for the branch. */
export const shopCasesQuery = (send: Send, branchId: string) => (): Promise<Fetched<ShopCases | null>> =>
  orNone(allCases(send, branchId));

async function allCases(send: Send, branchId: string): Promise<Fetched<ShopCases>> {
  const items = new Map<string, ShopCaseSummary>();
  let cursor: string | undefined;
  for (let read = 0; read < MOST_PAGES; read += 1) {
    const page: Fetched<BranchCasePageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/support-cases",
        params: { branch_id: branchId },
        query: { limit: 100, ...(cursor === undefined ? {} : { cursor }) },
      },
      isBranchCasePage,
    );
    if (page.data.items.some((one) => one.branch.id !== branchId)) throw new FailureError({ kind: "unavailable" });
    for (const one of page.data.items) if (!items.has(one.id)) items.set(one.id, summaryOf(one));
    cursor = page.data.next_cursor;
    if (cursor === undefined)
      return { data: { items: [...items.values()], serverTime: page.data.server_time }, at: page.at };
  }
  throw new Error("more pages than a branch's cases can have");
}

/** `GET /v1/branches/{branch_id}/support-cases/{case_id}`: null for one that isn't this branch's or the caller's to read. */
export const shopCaseQuery =
  (send: Send, branchId: string, caseId: string) => async (): Promise<Fetched<ShopCase | null>> => {
    const answer = await orNone(
      fetched(
        send,
        {
          method: "GET",
          path: "/v1/branches/{branch_id}/support-cases/{case_id}",
          params: { branch_id: branchId, case_id: caseId },
        },
        isBranchCase,
      ),
    );
    return answer.data === null
      ? { data: null, at: null }
      : ownCase({ data: answer.data, at: answer.at }, branchId, caseId);
  };

/** The contract's longest message, appeal and first message. */
export const LONGEST = 1000;

/** What the shop writes: words, a photo the server has, or both. */
export type Written = { text: string; photoId: string | null };

const photosOf = ({ photoId }: Written) => (photoId === null ? {} : { photo_upload_ids: [photoId] });

/** `POST /v1/branches/{branch_id}/support-cases/{case_id}/messages`: Mon Bro's question answered, or a precision. One key
 * for every try, so a lost answer sent again isn't sent twice (T54), here as below. */
export async function answerShopCase(
  send: Send,
  key: string,
  branchId: string,
  caseId: string,
  written: Written,
): Promise<Fetched<ShopCase>> {
  return ownCase(
    await fetched(
      send,
      {
        method: "POST",
        path: "/v1/branches/{branch_id}/support-cases/{case_id}/messages",
        params: { branch_id: branchId, case_id: caseId },
        headers: commandHeaders(key),
        body: { ...(written.text === "" ? {} : { text: written.text }), ...photosOf(written) },
      },
      isBranchCase,
    ),
    branchId,
    caseId,
  );
}

/** `POST /v1/branches/{branch_id}/support-cases/{case_id}/appeal`: « Contester cette décision », once, in words alone.
 * It moves no money (FQ128). */
export async function contestShopCase(
  send: Send,
  key: string,
  branchId: string,
  caseId: string,
  statement: string,
): Promise<Fetched<ShopCase>> {
  return ownCase(
    await fetched(
      send,
      {
        method: "POST",
        path: "/v1/branches/{branch_id}/support-cases/{case_id}/appeal",
        params: { branch_id: branchId, case_id: caseId },
        headers: commandHeaders(key),
        body: { statement },
      },
      isBranchCase,
    ),
    branchId,
    caseId,
  );
}

/** What a shop opens a case about: a sale of the branch's, or the restriction in force. */
export type CaseAbout = { type: "sale"; sale_id: string } | { type: "restriction" };

/** `POST /v1/branches/{branch_id}/support-cases` (M19 / Nouveau dossier). It holds no money and moves none. */
export async function openShopCase(
  send: Send,
  key: string,
  branchId: string,
  about: CaseAbout,
  written: Written,
): Promise<Fetched<ShopCase>> {
  const answer = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/support-cases",
      params: { branch_id: branchId },
      headers: commandHeaders(key),
      body: { about, statement: written.text, ...photosOf(written) },
    },
    isBranchCase,
  );
  return ownCase(answer, branchId, answer.data.id);
}
