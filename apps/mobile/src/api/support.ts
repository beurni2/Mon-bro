// The buyer's support cases (B30; spec §14, §17; docs/plans/stage-2-app-support.md): opened about a
// reservation, a purchase or a payment, read, added to, and contested once. Each answer is copied field by field
// (T9). A case's evidence is kept as a count alone: the signed addresses of its photos are never kept,
// shown or cached (T14). Memory only (src/api/keys.ts `supportCase`). Every write is one command
// (T54): its key is the screen's (src/api/commands.ts), the same for every try.
import { commandHeaders } from "./commands.ts";
import type { PaymentProblem } from "./payments.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isSupportCase,
  isSupportCasePage,
  PAYMENT_PROBLEMS,
  type SupportCaseBody,
  type SupportCaseSummaryBody,
} from "./shapes.ts";

/** What a case is about: the reservation to collect (B22, B23), the purchase handed over (B24), a payment
 * (B28), a request of the buyer's (B08), or nothing of theirs in particular (Moi), with no id. */
export type CaseAbout =
  { type: "reservation" | "purchase" | "payment" | "intent"; id: string } | { type: "none"; id: "" };

/** The contract's kinds for each (T54: the server refuses a kind and a subject that don't go together). */
const KIND = {
  reservation: "pickup_problem",
  purchase: "purchase_problem",
  payment: "payment_problem",
  intent: "other",
  none: "other",
} as const satisfies Record<CaseAbout["type"], SupportCaseBody["kind"]>;

/** The buyer's list: the contract's most in one page, the last changed first. A hundred is far past what
 * one buyer opens, so nothing pages further. */
const MY_CASES_AT_MOST = 100;

export type CaseSubject = {
  type: "reservation" | "purchase" | "intent";
  id: string;
  /** The reference the buyer holds, as the counter shows it. */
  reference: string | null;
  title: string;
  branch: { name: string; zone: string } | null;
};

/** The payment it's about. Its amounts are the payment's own (B28). */
export type CasePayment = {
  id: string;
  reference: string;
  /** What the buyer reported; null for one this version doesn't know. */
  problem: PaymentProblem | null;
  title: string;
  branch: { name: string; zone: string };
  /** The simulated partner's money: said wherever it shows (T44). */
  simulated: boolean;
  /** Decided for the buyer: what's left of the money goes back. */
  givenBack: boolean;
  /** It leaves only once the shop's money is back: never said to be on its way (T34; FQ128). */
  waits: boolean;
};

export type CaseStep = {
  kind: SupportCaseBody["history"][number]["kind"];
  at: string;
  /** The buyer's own words, or the words written to them. */
  text: string | null;
  photos: number;
};

export type CaseResolution = {
  outcome: "hold_lifted" | "reservation_cancelled" | "closed";
  message: string;
  decidedAt: string;
  newDeadline: string | null;
  money: { paidOnline: number; paidAtCounter: number; refundDue: number } | null;
};

export type OwnCase = {
  id: string;
  reference: string;
  kind: SupportCaseBody["kind"];
  state: SupportCaseBody["state"];
  subject: CaseSubject | null;
  payment: CasePayment | null;
  statement: string;
  /** How many photos it holds: none, after a photo that didn't join it, is said (B30). */
  photos: number;
  onHold: boolean;
  history: readonly CaseStep[];
  resolution: CaseResolution | null;
  appeal: { statement: string; sentAt: string; answer: string | null; answeredAt: string | null } | null;
  openedAt: string;
  serverTime: string;
};

export type CaseSummary = Pick<
  OwnCase,
  "id" | "reference" | "kind" | "state" | "subject" | "payment" | "onHold" | "openedAt"
>;

const subjectOf = (body: SupportCaseBody["subject"]): CaseSubject | null =>
  body
    ? {
        type: body.type,
        id: body.id,
        reference: body.reference ?? null,
        title: body.title,
        branch: body.branch ? { name: body.branch.name, zone: body.branch.zone.name } : null,
      }
    : null;

const paymentOf = (body: SupportCaseBody["payment"]): CasePayment | null =>
  body
    ? {
        id: body.payment_id,
        reference: body.reference,
        problem: PAYMENT_PROBLEMS.includes(body.problem) ? body.problem : null,
        title: body.product_title,
        branch: { name: body.branch.name, zone: body.branch.zone.name },
        simulated: body.simulated,
        givenBack: body.decision === "given_back",
        waits: body.decision === "given_back" && body.awaiting_recovery,
      }
    : null;

export const ownCase = (body: SupportCaseBody): OwnCase => ({
  id: body.id,
  reference: body.reference,
  kind: body.kind,
  state: body.state,
  subject: subjectOf(body.subject),
  payment: paymentOf(body.payment),
  statement: body.statement,
  photos: body.evidence.length,
  onHold: body.on_hold,
  history: body.history.map((step) => ({
    kind: step.kind,
    at: step.at,
    text: step.text ?? null,
    photos: step.photos ?? 0,
  })),
  resolution: body.resolution
    ? {
        outcome: body.resolution.outcome,
        message: body.resolution.message,
        decidedAt: body.resolution.decided_at,
        newDeadline: body.resolution.new_deadline ?? null,
        money: body.resolution.money
          ? {
              paidOnline: body.resolution.money.paid_online_xof,
              paidAtCounter: body.resolution.money.paid_at_counter_xof,
              refundDue: body.resolution.money.refund_due_xof,
            }
          : null,
      }
    : null,
  appeal: body.appeal
    ? {
        statement: body.appeal.statement,
        sentAt: body.appeal.sent_at,
        answer: body.appeal.answer ?? null,
        answeredAt: body.appeal.answered_at ?? null,
      }
    : null,
  openedAt: body.opened_at,
  serverTime: body.server_time,
});

const summaryOf = (body: SupportCaseSummaryBody): CaseSummary => ({
  id: body.id,
  reference: body.reference,
  kind: body.kind,
  state: body.state,
  subject: subjectOf(body.subject),
  payment: paymentOf(body.payment),
  onHold: body.on_hold,
  openedAt: body.opened_at,
});

function own(answer: Fetched<SupportCaseBody>, caseId: string): Fetched<OwnCase> {
  if (answer.data.id !== caseId) throw new FailureError({ kind: "unavailable" });
  return { data: ownCase(answer.data), at: answer.at };
}

/** `GET /v1/support-cases/{id}`: the buyer's case; another's, none, or one Studio opened for the account
 * is NOT_FOUND (T7), answered as null: not there. */
export const caseQuery = (send: Send, caseId: string) => async (): Promise<Fetched<OwnCase | null>> => {
  try {
    return own(
      await fetched(
        send,
        { method: "GET", path: "/v1/support-cases/{case_id}", params: { case_id: caseId } },
        isSupportCase,
      ),
      caseId,
    );
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
    throw error;
  }
};

/** `GET /v1/me/support-cases`: the buyer's cases, those not resolved first (the contract's order), for
 * Moi's list and to find the case that holds a reservation or stands about a purchase. */
export const myCasesQuery = (send: Send) => async (): Promise<Fetched<readonly CaseSummary[]>> => {
  const answer = await fetched(
    send,
    { method: "GET", path: "/v1/me/support-cases", query: { limit: MY_CASES_AT_MOST } },
    isSupportCasePage,
  );
  return { data: answer.data.items.map(summaryOf), at: answer.at };
};

/** The case still open about a reservation, a purchase or a request: the one that holds it first (FQ90 lets a
 * pickup problem stand beside another case). */
export const standingCase = (cases: readonly CaseSummary[], aboutId: string): CaseSummary | null => {
  const about = cases.filter((one) => one.subject?.id === aboutId && one.state !== "resolved");
  return about.find((one) => one.onHold) ?? about[0] ?? null;
};

/** The case behind a reservation, or behind the payment of one a plan made: the one that holds it, else the one whose
 * decision gave the money back, else the one standing, else the latest. */
export const caseAbout = (cases: readonly CaseSummary[], aboutId: string): CaseSummary | null => {
  const about = cases.filter((one) => (one.subject ?? one.payment)?.id === aboutId);
  const standing = about.filter((one) => one.state !== "resolved");
  return (
    standing.find((one) => one.onHold) ??
    about.find((one) => one.payment?.givenBack) ??
    standing[0] ??
    about.reduce<CaseSummary | null>((last, one) => (last && last.openedAt >= one.openedAt ? last : one), null)
  );
};

/** What the buyer says of it: their words, the photo when it's ready and, about a payment alone, which problem
 * it is. */
export type CaseReport = { problem: PaymentProblem | null; statement: string; photoId: string | null };

/** `POST /v1/support-cases`: a problem at the counter for a reservation, after the handover for a
 * purchase, about a payment, or anything else about a request or about nothing in particular. */
export async function openCase(
  send: Send,
  key: string,
  about: CaseAbout,
  { problem, statement, photoId }: CaseReport,
): Promise<Fetched<OwnCase>> {
  const answer: Fetched<SupportCaseBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/support-cases",
      headers: commandHeaders(key),
      body: {
        kind: KIND[about.type],
        ...(about.type === "none"
          ? {}
          : about.type === "payment"
            ? { payment: { payment_id: about.id, problem: problem ?? "other" } }
            : { subject: { type: about.type, id: about.id } }),
        statement,
        ...(photoId === null ? {} : { photo_upload_ids: [photoId] }),
      },
    },
    isSupportCase,
  );
  const { subject, payment } = answer.data;
  if (((about.type === "payment" ? payment?.payment_id : subject?.id) ?? "") !== about.id)
    throw new FailureError({ kind: "unavailable" });
  return { data: ownCase(answer.data), at: answer.at };
}

/** `POST /v1/support-cases/{id}/messages`: a precision, a photo, or both. */
export async function addToCase(
  send: Send,
  key: string,
  caseId: string,
  added: { text: string; photoId: string | null },
): Promise<Fetched<OwnCase>> {
  return own(
    await fetched(
      send,
      {
        method: "POST",
        path: "/v1/support-cases/{case_id}/messages",
        params: { case_id: caseId },
        headers: commandHeaders(key),
        body: {
          ...(added.text === "" ? {} : { text: added.text }),
          ...(added.photoId === null ? {} : { photo_upload_ids: [added.photoId] }),
        },
      },
      isSupportCase,
    ),
    caseId,
  );
}

/** `POST /v1/support-cases/{id}/appeal`: once, on a resolved case (FQ72). */
export async function appealCase(
  send: Send,
  key: string,
  caseId: string,
  statement: string,
): Promise<Fetched<OwnCase>> {
  return own(
    await fetched(
      send,
      {
        method: "POST",
        path: "/v1/support-cases/{case_id}/appeal",
        params: { case_id: caseId },
        headers: commandHeaders(key),
        body: { statement },
      },
      isSupportCase,
    ),
    caseId,
  );
}
