// B24's words (slice 8c; docs/plans/stage-2-app-receipt.md), in the buyer's words (tu), as handoff 3's
// part 1 draws them: F49 Payé en boutique (the receipt, then the review's form) and F50 Avis déjà donné
// (the receipt, then the review given). The receipt separates what was paid at the counter from what
// was paid through the partner, names the fees in it and says what remains (spec §14; ux §15), and
// gives the warranty: both terms of the offer's version reserved (T72); the five ratings stay apart
// (spec §20). The screens only draw what these give.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import { ASPECTS, type Aspect, type MyPurchase, type OwnReceipt, type OwnReview } from "../api/receipt.ts";
import type { BuyerAttribute } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { place, productLine, warrantyWord, type Said } from "./matchWords.ts";
import type { PickupProduct } from "./pickupWords.ts";
import { countText } from "./terms.ts";

/** A label and its value, as B24's rows draw them, and as a screen reader hears them. */
export type ReceiptRow = { label: string; value: string; testID: string };

/** F49's forest card: « Payé au comptoir » and its amount, then what was paid online, the fees in it
 * and what remains. */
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
  heading: string;
  product: PickupProduct;
  paid: PaidView;
  rows: readonly ReceiptRow[];
  /** The form (F49), the review given (F50), or neither: the purchase can't be reviewed (FQ87). */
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

/** F49's « Frais » at 0 F CFA when the offer had none; otherwise each fee by its own label, as the
 * offer named it, already in « Payé au comptoir ». */
const feeRows = (receipt: OwnReceipt) =>
  receipt.fees.length === 0
    ? [amountRow(tb("receipt.fees"), 0, "receipt-fees")]
    : receipt.fees.map((fee, index) => amountRow(feeLabel(fee.label), fee.amount, `receipt-fee-${String(index)}`));

function paidOf(receipt: OwnReceipt): PaidView {
  // Said only when the whole purchase was paid at the counter: with an amount paid online, this one
  // may not hold the fees.
  const included = receipt.fees.length > 0 && receipt.paidOnline === 0 ? tb("receipt.included") : null;
  const rows = [
    amountRow(tb("receipt.paidOnline"), receipt.paidOnline, "receipt-paid-online"),
    ...feeRows(receipt),
    amountRow(tb("receipt.outstanding"), receipt.outstanding, "receipt-outstanding"),
  ];
  return {
    label: tb("receipt.paidAtCounter"),
    amount: formatAmount(receipt.paidAtCounter),
    included,
    rows: rows.map(({ label, value, testID }) => ({ label, value, testID })),
    spoken: [
      tb("receipt.spokenRow", { label: tb("receipt.paidAtCounter"), amount: spokenAmount(receipt.paidAtCounter) }),
      // Its full stop comes with the join, as every row's.
      ...(included ? [included.replace(/\.$/u, "")] : []),
      ...rows.map((one) => one.spoken),
    ].join(". "),
  };
}

/** One attribute as the receipt says it: a yes-or-no one by its label (« Wi-Fi »), or « Wi-Fi : Non »;
 * the others by their value (« 43 pouces »). */
const attributeWord = (attribute: BuyerAttribute) =>
  attribute.yes === undefined
    ? attribute.display
    : attribute.yes
      ? attribute.label
      : tb("receipt.attributeOf", { label: attribute.label, value: attribute.display });

/** F49's « Variante »: every attribute the model states, then its condition (« 43 pouces · Smart TV ·
 * Wi-Fi · neuf »). */
const variantLine = (receipt: OwnReceipt) =>
  [
    ...receipt.product.variant.attributes.map(attributeWord),
    tb(`receipt.conditions.${receipt.product.condition}`),
  ].join(" · ");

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
 * year.
 */
export function receiptViewOf(purchase: MyPurchase, now: number): ReceiptView | null {
  const receipt = purchase.receipt;
  if (!receipt) return null;
  const title = receipt.product.variant.title;
  const where = place(receipt);
  return {
    // Stage 2 collects everything at the counter; a purchase paid through the partner (Stage 6's B24 /
    // Prépayé) has no frame yet.
    heading: receipt.paidOnline === 0 ? tb("receipt.counterTitle") : tb("receipt.otherTitle"),
    product: {
      title,
      photo: receipt.product.variant,
      lines: [where, productLine({ condition: receipt.product.condition, quantity: receipt.quantity })],
    },
    paid: paidOf(receipt),
    rows: [
      { label: tb("receipt.product"), value: title, testID: "receipt-product" },
      { label: tb("receipt.variant"), value: variantLine(receipt), testID: "receipt-variant" },
      { label: tb("receipt.quantity"), value: countText(receipt.quantity), testID: "receipt-quantity" },
      { label: tb("receipt.warranty"), value: warrantyWord(receipt.warrantyMonths), testID: "receipt-warranty" },
      { label: tb("receipt.branch"), value: where, testID: "receipt-branch" },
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

/** Under an aspect: « Choisir de 1 à 5 » until a score is chosen, then « Ta note : 4 sur 5 ». */
export const chosenLine = (score: number | undefined) =>
  score === undefined ? tb("receipt.review.choose") : tb("receipt.review.chosen", { score: String(score) });

/** One score's box, as a screen reader hears it (« 4 sur 5 »). */
export const scoreSpoken = (score: number) => tb("receipt.review.score", { score: String(score) });
