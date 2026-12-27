// « Mon reçu » and « Mon avis »'s words (B24; docs/plans/simple-reservation.md), in the buyer's words (tu).
// The receipt separates what was paid at the counter from what was paid through the partner, names the
// fees in it and says what remains (spec §14; ux §15); what is zero and says nothing more isn't listed.
// A Plan d'offre's has its final price first, then its two payments (Stage 6, slice 10). What was paid above that
// price isn't in it: it comes back, and is said apart, by its refund's own words (T41, T45).
// It names the exact product (T64), its warranty when the offer reserved stated one (T72), the shop, when
// it was handed over and the shop's own receipt number. The review is on its own page: its form, or the
// review given with its five ratings apart (spec §20). The screens only draw what these give.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { TheirPayment } from "../api/payments.ts";
import { ASPECTS, type Aspect, type MyPurchase, type OwnReceipt, type OwnReview } from "../api/receipt.ts";
import { tb } from "../copy/index.ts";
import { refundLineOf, refundWhy } from "../payments/paymentWords.ts";
import { place, warrantyWord, type Said } from "./matchWords.ts";
import { productOf, type ProductView } from "./reservationWords.ts";
import { modelLine } from "./termWords.ts";

/** A label and its value, as B24's rows draw them, and as a screen reader hears them. */
export type ReceiptRow = { label: string; value: string; testID: string };

/** F49's forest card: « Payé au comptoir » and its amount, or a plan's « Prix final » and what was paid of it online then
 * at the counter; the fees in it, where there were any, and what remains. */
export type PaidView = {
  label: string;
  amount: string;
  /** « Frais déjà inclus dans ce montant. » under the amount when the offer had fees (handoff 4's part
   * 5 F11), so a fee's line never reads as more to pay; null without fees. */
  included: string | null;
  rows: readonly { label: string; value: string; testID: string }[];
  /** The card heard as one. */
  spoken: string;
};

/** The review once given (F50): when, the five ratings, the text, and what happened to it since. */
export type GivenView = {
  /** « Ton avis · 3 décembre à 12:10 »: the author's own, outside what is public (part 5's F15, F16). */
  meta: Said;
  /** The public badge's month, « Décembre 2026 » (FQ44): the purchase's month, never its day. */
  month: string;
  rows: readonly ReceiptRow[];
  text: string | null;
  /** Studio hid it (FQ91): its author reads it, marked. */
  hidden: string | null;
  /** The branch's one response (spec §20). */
  response: { title: Said; text: string } | null;
};

export type ReceiptView = {
  /** « Wend Électronique · Pissy »: whose purchase it is, and whose page a review is read on. */
  shop: string;
  product: ProductView;
  paid: PaidView;
  /** What comes back, or came back, of what was paid online: « Remboursement à venir · 2 500 F CFA ». */
  refunds: readonly (Said & { why: string | null })[];
  rows: readonly ReceiptRow[];
  /** On its own page: the form (F49), the review given (F50), or neither: the purchase can't be reviewed
   * (FQ87). */
  review: { kind: "form" } | { kind: "given"; given: GivenView } | { kind: "none"; line: string };
};

const at = (iso: string, now: number) => formatDateTime(iso, { now: new Date(now).toISOString() });

const amountRow = (label: string, francs: number, testID: string) => ({
  label,
  value: formatAmount(francs),
  spoken: tb("receipt.spokenRow", { label, amount: spokenAmount(francs) }),
  testID,
});

/** A fee's line: « Frais · Installation », or the shop's own label alone when it already says so
 * (« Frais de livraison », never « Frais · Frais de livraison »). */
const feeLabel = (label: string) => (/^frais\b/iu.test(label.trim()) ? label : tb("receipt.feeOf", { label }));

/** Each fee by its own label, as the offer named it, already in « Payé au comptoir ». */
const feeRows = (receipt: OwnReceipt) =>
  receipt.fees.map((fee, index) => amountRow(feeLabel(fee.label), fee.amount, `receipt-fee-${String(index)}`));

/** `partnerFees`: what the buyer paid the partner beside a plan's price, never in it (T38). */
function paidOf(receipt: OwnReceipt, partnerFees: number): PaidView {
  const { paidOnline, paidAtCounter, total } = receipt;
  const online = paidOnline > 0;
  const head = online
    ? { label: tb("plan.price.final"), amount: total }
    : { label: tb("receipt.paidAtCounter"), amount: paidAtCounter };
  const included = !online && receipt.fees.length > 0 ? tb("receipt.included") : null;
  const rows = [
    ...(online ? [amountRow(tb("receipt.paidOnline"), paidOnline, "receipt-paid-online")] : []),
    ...(online && paidAtCounter > 0
      ? [amountRow(tb("receipt.paidAtCounter"), paidAtCounter, "receipt-paid-at-counter")]
      : []),
    ...(online ? [] : feeRows(receipt)),
    ...(online && partnerFees > 0 ? [amountRow(tb("payments.fees"), partnerFees, "receipt-partner-fees")] : []),
    amountRow(tb("receipt.outstanding"), receipt.outstanding, "receipt-outstanding"),
  ];
  return {
    label: head.label,
    amount: formatAmount(head.amount),
    included,
    rows: rows.map(({ label, value, testID }) => ({ label, value, testID })),
    spoken: [
      tb("receipt.spokenRow", { label: head.label, amount: spokenAmount(head.amount) }),
      // Its full stop comes with the join, as every row's.
      ...(included ? [included.replace(/\.$/u, "")] : []),
      ...rows.map((one) => one.spoken),
    ].join(". "),
  };
}

const MONTHS = ["m01", "m02", "m03", "m04", "m05", "m06", "m07", "m08", "m09", "m10", "m11", "m12"] as const;

/** « Décembre 2026 » from the contract's « 2026-12 » (FQ44's month, as the public pages write it). */
export function monthWord(month: string): string {
  const [year = "", number = ""] = month.split("-");
  const name = MONTHS[Number(number) - 1];
  return name ? tb("receipt.review.month", { month: tb(`receipt.review.months.${name}`), year }) : month;
}

/** The review's five ratings as F50 lists them (« 5 / 5 »), heard « 5 sur 5 ». */
export const aspectLabel = (aspect: Aspect) => tb(`receipt.review.aspects.${aspect}`);

function givenOf(review: OwnReview, now: number): GivenView {
  return {
    meta: {
      text: tb("receipt.review.meta", { date: at(review.createdAt, now) }),
      spoken: tb("receipt.review.meta", { date: formatFullDateTime(review.createdAt) }),
    },
    month: monthWord(review.month),
    rows: ASPECTS.map((aspect) => ({
      label: aspectLabel(aspect),
      value: tb("receipt.review.value", { score: String(review.ratings[aspect]) }),
      testID: `receipt-review-${aspect}`,
    })),
    text: review.text,
    hidden: review.hidden ? tb("receipt.review.hidden") : null,
    response: review.response
      ? {
          title: {
            text: tb("receipt.review.response", { date: at(review.response.respondedAt, now) }),
            spoken: tb("receipt.review.response", { date: formatFullDateTime(review.response.respondedAt) }),
          },
          text: review.response.text,
        }
      : null,
  };
}

/**
 * B24's view of a purchase handed over, or null for one without a receipt (not handed over: B24 has
 * nothing to show). The product, the quantity and the branch are the receipt's, as they were at the
 * handover (spec §14), whatever the branch is called since. `now` is the server's time, for the dates'
 * year; `payment`: a plan's, its refunds as an answer of now has them.
 */
export function receiptViewOf(
  purchase: MyPurchase,
  now: number,
  payment: Pick<TheirPayment, "fees" | "refunds"> = { fees: 0, refunds: [] },
): ReceiptView | null {
  const receipt = purchase.receipt;
  if (!receipt) return null;
  const { variant, condition } = receipt.product;
  const product = productOf({ branch: receipt.branch, variant, condition, quantity: receipt.quantity });
  const stated = modelLine(variant);
  const shop = place(receipt);
  return {
    shop,
    product: { ...product, lines: [...(stated === "" ? [] : [stated]), ...product.lines] },
    paid: paidOf(receipt, payment.fees),
    refunds: payment.refunds.map((one) => ({ ...refundLineOf(one), why: refundWhy(one) })),
    rows: [
      // Not said by the shop, it isn't « Sans garantie »: the row isn't there.
      ...(receipt.warrantyMonths === null
        ? []
        : [
            {
              label: tb("receipt.warranty"),
              value: warrantyWord(receipt.warrantyMonths),
              testID: "receipt-warranty",
            },
          ]),
      { label: tb("receipt.branch"), value: shop, testID: "receipt-branch" },
      { label: tb("receipt.handedOver"), value: at(receipt.handedOverAt, now), testID: "receipt-handed-over" },
      receipt.counterReference
        ? { label: tb("receipt.number"), value: receipt.counterReference, testID: "receipt-number" }
        : { label: tb("receipt.reference"), value: purchase.reference, testID: "receipt-number" },
    ],
    review: purchase.review
      ? { kind: "given", given: givenOf(purchase.review, now) }
      : purchase.reviewable
        ? { kind: "form" }
        : { kind: "none", line: tb("receipt.review.none") },
  };
}

/** One score in words (« 4 sur 5 »): its box as a screen reader hears it, and beside its aspect once
 * chosen. */
export const scoreSpoken = (score: number) => tb("receipt.review.score", { score: String(score) });
