// S07's two sides of a case about a payment (spec §17, §19; FQ128; T6, T9, T14, T34, T38, T43): « L'argent de
// ce dossier » and the shop's own side, as getStudioSupportCase answers them (StudioCaseMoney, StudioCaseShop).
// src/cases.ts reads a case with them; src/case-money.test.ts tests them on the contract's own cases.
// - Every sum is the API's, never worked out here (T38). By our references alone: the partner's are on the
//   payment's own page (S09).
// - The shop's side stands apart from the buyer's, since neither reads the other's (T9).
import { pickCorrection, pickOption, pickWait, type Correcting } from "./corrections.ts";
import {
  PAYMENT_STATES,
  pickPlace,
  pickSale,
  REFUND_STATES,
  soldOf,
  type PaymentState,
  type Place,
  type RefundState,
  type Sale,
} from "./payments.ts";
import { PAYOUT_STATES, type PayoutState } from "./payouts.ts";
import {
  amount,
  each,
  flag,
  idOf,
  instant,
  may,
  must,
  oneOf,
  operatorOf,
  ours,
  pieces,
  record,
  text,
} from "./reading.ts";

/** What a buyer reports about a payment (the contract's PaymentProblem). */
export const PROBLEMS = [
  "not_confirmed",
  "refund_missing",
  "not_supplied",
  "asked_more",
  "defective",
  "different",
  "other",
] as const;
export type Problem = (typeof PROBLEMS)[number];

/** The problems about what the shop supplied: such a case is decided (FQ128), never simply closed. */
const ABOUT_THE_SHOP: ReadonlySet<Problem> = new Set(["not_supplied", "asked_more", "defective", "different"]);

/** What a case about a shop's money ends with: one of a decision's two ends (FQ128), or who bears a payment
 * the partner took back, by an approved correction (FQ127). */
export const ENDS = ["supplied_as_agreed", "given_back", "loss_to_shop", "loss_not_to_shop"] as const;
export type End = (typeof ENDS)[number];

/** What the shop has to give back, because it was already paid when the decision came. */
export interface Debt {
  /** The reference it gives with that money. */
  readonly reference: string;
  readonly owedXof: number;
  /** What hasn't come back yet, on the partner's word: the same until some of it does, 0 once it's whole (T34). */
  readonly leftXof: number;
  /** When the partner confirmed that the whole of it came back; null until then (T34). */
  readonly returnedAt: string | null;
  /** The case that follows it; null on that case itself. */
  readonly caseId: string | null;
}

/** One of the payment's refunds, as the case shows it. */
export interface CaseRefund {
  readonly state: RefundState;
  /** It leaves only once the shop's money is back at the partner (FQ128). */
  readonly awaitingRecovery: boolean;
}

/** « L'argent de ce dossier ». */
export interface MoneySide {
  readonly paymentId: string;
  readonly paymentReference: string;
  readonly paymentState: PaymentState;
  /** The simulated partner's (T44). */
  readonly simulated: boolean;
  readonly problem: Problem | null;
  /** What the partner took, fees included; null when it says nothing. */
  readonly receivedXof: number | null;
  /** What the partner took back from Mon Bro; null when it took nothing back. */
  readonly takenBackXof: number | null;
  /** What went back to the buyer, on the partner's word (T34). */
  readonly backXof: number;
  /** What's still to give back: its refunds not settled, sent or not. */
  readonly owedXof: number;
  /** Those refunds: neither confirmed nor closed. */
  readonly open: readonly CaseRefund[];
  /** Paid at the counter: between the buyer and the shop (FQ128). */
  readonly atCounterXof: number | null;
  readonly sale: Sale | null;
  /** While it's to decide, whether this case holds the sale's money: false for a sale reported again, until its shop is
   * asked about it (FQ145). Null once it's decided, on any other case, and when the API doesn't say. */
  readonly holdsShare: boolean | null;
  /** Decided for the buyer, but a payout with this sale is on its way: neither the buyer nor the shop reads
   * anything of it until the partner says what became of that payout (ADR-077). */
  readonly decisionWaits: boolean;
  readonly debt: Debt | null;
  /** Who may be made to bear a payment the partner took back, and the corrections proposed (FQ127); null on any other
   * case, and for support. */
  readonly correcting: Correcting | null;
}

const settled = ({ state }: CaseRefund) => state === "confirmed" || state === "cancelled";

function pickRefund(value: unknown): CaseRefund {
  const refund = record(value);
  return {
    state: must(refund["state"], oneOf(REFUND_STATES)),
    awaitingRecovery: must(refund["awaiting_recovery"], flag),
  };
}

function pickDebt(value: unknown): Debt {
  const debt = record(value);
  return {
    reference: must(debt["reference"], ours),
    owedXof: must(debt["owed_xof"], amount),
    leftXof: must(debt["left_xof"], amount),
    returnedAt: may(debt["returned_at"], instant),
    caseId: may(debt["case_id"], idOf),
  };
}

/** More refunds than one payment ever has: a longer list isn't one. */
const REFUNDS_MAX = 100;

/**
 * A sale as it's said while nobody knows whether its shop was paid (`unsure`): a payout the partner confirmed, then said
 * otherwise of, reads paid until its record is asked, and it isn't said beside that doubt (T34).
 */
export const saleSaid = (sale: Sale | null, unsure: boolean): Sale | null =>
  sale !== null && unsure && sale.share.state === "paid"
    ? { ...sale, share: { ...sale.share, state: "in_payout" } }
    : sale;

/** A case's money (StudioCaseMoney). Read with src/reading.ts, inside its `whole`. */
export function pickMoneySide(value: unknown): MoneySide {
  const money = record(value);
  return {
    paymentId: must(money["payment_id"], idOf),
    paymentReference: must(money["payment_reference"], ours),
    paymentState: must(money["payment_state"], oneOf(PAYMENT_STATES)),
    simulated: must(money["simulated"], flag),
    problem: may(money["problem"], oneOf(PROBLEMS)),
    receivedXof: may(money["received_xof"], amount),
    takenBackXof: may(money["taken_back_xof"], amount),
    backXof: must(money["confirmed_back_xof"], amount),
    owedXof: must(money["refund_owed_xof"], amount),
    open: each(money["refunds"], pickRefund, REFUNDS_MAX).filter((refund) => !settled(refund)),
    atCounterXof: may(money["at_counter_xof"], amount),
    sale: may(money["order"], pickSale),
    holdsShare: may(money["holds_share"], flag),
    decisionWaits: may(money["decision_waiting"], oneOf(["given_back"])) !== null,
    debt: may(money["debt"], pickDebt),
    correcting:
      money["correction_options"] === undefined && money["corrections"] === undefined
        ? null
        : {
            options: each(money["correction_options"] ?? [], pickOption),
            waitsFor: may(money["options_wait_for"], pickWait),
            corrections: each(money["corrections"] ?? [], pickCorrection),
          },
  };
}

/** A private file of a case: a link signed for this operator, until it expires (T14). */
export interface PrivateFile {
  readonly id: string;
  readonly url: string;
  readonly expiresAt: string;
}

const signedUrl = (value: unknown): string | null => {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
};

export function pickFile(value: unknown): PrivateFile {
  const file = record(value);
  return {
    id: must(file["id"], idOf),
    url: must(file["url"], signedUrl),
    expiresAt: must(file["url_expires_at"], instant),
  };
}

/** Mon Bro's last question to the shop, which has two days to answer (FQ128). */
export interface Question {
  readonly text: string;
  readonly askedAt: string;
  readonly answerBy: string;
  /** It waits for an answer: none came, and nothing was decided since. */
  readonly waits: boolean;
  /** It waits, and that time has passed, by the API's clock (T1). */
  readonly late: boolean;
  readonly answeredAt: string | null;
}

/** The shop's own appeal, which moves no money (FQ128). */
export interface ShopAppeal {
  readonly statement: string;
  readonly sentAt: string;
  readonly answer: string | null;
  readonly answeredAt: string | null;
}

/** The payout a shop's case is about. */
export interface CasePayout {
  readonly id: string;
  readonly reference: string;
  readonly state: PayoutState;
  readonly amountXof: number;
}

/** The sale a shop's case is about, as it sold it: nothing of its customer's (T9). */
export interface CaseSale {
  readonly reference: string;
  readonly product: string;
  readonly finalXof: number | null;
  /** Its share of that price, at the partner. */
  readonly shareXof: number | null;
  /** The rest, paid at the counter. */
  readonly atCounterXof: number | null;
  readonly collectedAt: string | null;
}

/** « La boutique »: its side of the case, which the buyer never reads (T9). */
export interface ShopSide {
  readonly place: Place;
  /** The simulated partner's money (T44). */
  readonly simulated: boolean;
  /** Its own reference for the case, as it quotes it. */
  readonly reference: string;
  /** What a case the shop opened is about, when it's a sale or a payout. */
  readonly sale: CaseSale | null;
  readonly payout: CasePayout | null;
  readonly question: Question | null;
  readonly photos: readonly PrivateFile[];
  readonly appeal: ShopAppeal | null;
}

function pickQuestion(value: unknown): Question {
  const question = record(value);
  return {
    text: must(question["text"], text),
    askedAt: must(question["asked_at"], instant),
    answerBy: must(question["answer_by"], instant),
    waits: must(question["waits"], flag),
    late: must(question["late"], flag),
    answeredAt: may(question["answered_at"], instant),
  };
}

function pickAppeal(value: unknown): ShopAppeal {
  const appeal = record(value);
  return {
    statement: must(appeal["statement"], text),
    sentAt: must(appeal["sent_at"], instant),
    answer: may(appeal["answer"], text),
    answeredAt: may(appeal["answered_at"], instant),
  };
}

function pickPayout(value: unknown): CasePayout {
  const payout = record(value);
  return {
    id: must(payout["payout_id"], idOf),
    reference: must(payout["reference"], ours),
    state: must(payout["state"], oneOf(PAYOUT_STATES)),
    amountXof: must(payout["amount_xof"], amount),
  };
}

function pickCaseSale(value: unknown): CaseSale {
  const sale = record(value);
  return {
    reference: must(sale["reference"], ours),
    product: soldOf(must(sale["product_title"], text), may(sale["quantity"], pieces)),
    finalXof: may(sale["final_price_xof"], amount),
    shareXof: may(sale["share_xof"], amount),
    atCounterXof: may(sale["at_counter_xof"], amount),
    collectedAt: may(sale["collected_at"], instant),
  };
}

/** More files than a case ever holds: a longer list isn't one. */
export const FILES_MAX = 200;

/** The shop's side of a case (StudioCaseShop). Read inside `whole` too. */
export function pickShopSide(value: unknown): ShopSide {
  const shop = record(value);
  return {
    place: pickPlace(shop["branch"]),
    simulated: must(shop["simulated"], flag),
    reference: must(shop["reference"], ours),
    sale: may(shop["sale"], pickCaseSale),
    payout: may(shop["payout"], pickPayout),
    question: may(shop["question"], pickQuestion),
    photos: each(shop["evidence"], pickFile, FILES_MAX),
    appeal: may(shop["appeal"], pickAppeal),
  };
}

/** A proof an operator attached: a photo or a PDF, such as the partner's written answer. */
export interface Proof {
  readonly id: string;
  /** Its file, for finance and administration; null for support, which reads that it's there. */
  readonly file: PrivateFile | null;
  readonly pdf: boolean;
  readonly addedAt: string;
  /** Their name, "" when the account has none. */
  readonly by: string;
}

const PROOF_TYPES = ["image/jpeg", "image/png", "application/pdf"] as const;

/** A case's proof (StudioProof). Read inside `whole` too. */
export function pickProof(value: unknown): Proof {
  const proof = record(value);
  return {
    id: must(proof["id"], idOf),
    file: proof["url"] === undefined && proof["url_expires_at"] === undefined ? null : pickFile(proof),
    pdf: must(proof["content_type"], oneOf(PROOF_TYPES)) === "application/pdf",
    addedAt: must(proof["added_at"], instant),
    by: must(proof["by"], operatorOf),
  };
}

/** Whether what the buyer reported is about what the shop supplied: the case is decided (FQ128), whether it
 * holds money or not, and closing it is refused. */
export const reportsTheShop = (money: MoneySide | null): boolean =>
  money !== null && money.problem !== null && ABOUT_THE_SHOP.has(money.problem);
