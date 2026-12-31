// The shop's money in its words (vous), as handoff 7's F08 and F09 draw M18 (Stage 4, slice 4;
// docs/plans/stage-4-app-shop-money.md). The screens only draw what these give.
// - Two totals: what the partner still holds, « Fonds confirmés auprès du prestataire », and what it says it paid,
//   « Montant réglé » (T34). Under each, what it's made of; a part at 0 isn't drawn. Every sum is the server's: none is
//   added, taken away or checked against another (T38).
// - Apart, what isn't the shop's yet, or isn't at all (T43); and first of all, what the shop has to give back, the one
//   thing here that waits for it (FQ128).
// - A sale says why it's blocked, or the page says once what blocks them all (T42): then nothing on it says when the
//   others are paid. A reason a later version adds reads as something Mon Bro is checking.
// - « Aujourd'hui » is the server's day now, not the day of the last answer (T1, T52).
import { formatAmount, formatConfirmedAt, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { BlockedMoney, BlockedSale, HoldReason, ShopMoney, WideHold } from "../api/shopMoney.ts";
import { tp } from "../copy/index.ts";
import { shownReference, spokenReference } from "../ui/reference.ts";
import type { Said } from "./counterWords.ts";

export type MoneyRow = { label: string; value: string; spoken: string; testID: string };

const row = (testID: string, label: string, francs: number): MoneyRow => ({
  label,
  value: formatAmount(francs),
  spoken: spokenAmount(francs),
  testID,
});
const rowsOf = (...rows: readonly (readonly [string, string, number])[]) =>
  rows.filter(([, , francs]) => francs > 0).map(([testID, label, francs]) => row(testID, label, francs));

const amountOf = (francs: number): Said => ({ text: formatAmount(francs), spoken: spokenAmount(francs) });

const withReference = (key: "money.sale" | "money.toReturnWith", reference: string): Said => ({
  text: tp(key, { reference: shownReference(reference) }),
  spoken: tp(key, { reference: spokenReference(reference) }),
});

/** What was sold, with how many above one: « Ventilateur sur pied 16 pouces · 2 pièces ». */
export const soldTitle = ({ title, quantity }: { title: string; quantity: number }) =>
  quantity > 1 ? tp("money.pieces", { title, count: quantity }) : title;

/** What blocks every sale, said once whatever says it twice. */
const wideOf = (holds: readonly WideHold[]) => [...new Set(holds.map((one) => tp(`money.wide.${one ?? "other"}`)))];

export type MoneyView = {
  simulated: boolean;
  /** No sum anywhere: one sentence in place of the totals, and nothing to hold. */
  none: boolean;
  wide: string[];
  atPartner: Said;
  parts: MoneyRow[];
  /** Under « En attente », while nothing holds every payout. */
  wait: string | null;
  /** « Bloqué », which opens its own page. */
  blocked: MoneyRow | null;
  paidOut: Said;
  /** « 7 décembre », and what was paid that day. */
  payouts: MoneyRow[];
  apart: MoneyRow[];
  /** What the shop owes the partner, and each debt with the reference to give; null when it owes nothing. */
  owes: { amount: Said; debts: { id: string; sale: Said; amount: Said | null; reference: Said }[] } | null;
};

/** `now`: the server's time now (T1). */
export function moneyViewOf({ sums, payouts }: Pick<ShopMoney, "sums" | "payouts">, now: string): MoneyView {
  const blocked = rowsOf(["money-blocked", tp("money.blocked"), sums.blocked]);
  const none = [sums.atPartner, sums.paidOut, sums.undecided, sums.toGiveBack, sums.toReturn].every((sum) => sum === 0);
  return {
    simulated: sums.simulated,
    none,
    wide: none ? [] : wideOf(sums.wide),
    atPartner: amountOf(sums.atPartner),
    parts: rowsOf(
      ["money-ready", tp("money.ready"), sums.ready],
      ["money-on-its-way", tp("money.onItsWay"), sums.onItsWay],
      ["money-waiting", tp("money.waiting"), sums.waiting],
    ),
    wait: sums.waiting > 0 && sums.wide.length === 0 ? tp("money.wait") : null,
    blocked: blocked[0] ?? null,
    paidOut: amountOf(sums.paidOut),
    payouts: payouts.map((one) =>
      row(
        `money-payout-${one.id}`,
        formatConfirmedAt(one.paidAt, { now, start: true }).split(" à ")[0] ?? "",
        one.amount,
      ),
    ),
    apart: rowsOf(
      ["money-undecided", tp("money.undecided"), sums.undecided],
      ["money-to-give-back", tp("money.toGiveBack"), sums.toGiveBack],
    ),
    owes:
      sums.toReturn > 0
        ? {
            amount: amountOf(sums.toReturn),
            debts: sums.debts.map((one) => ({
              id: one.reference,
              sale: withReference("money.sale", one.sale),
              // One alone is the sum above.
              amount: sums.debts.length > 1 ? amountOf(one.left) : null,
              reference: withReference("money.toReturnWith", one.reference),
            })),
          }
        : null,
  };
}

export type BlockedSaleView = {
  id: string;
  title: string;
  amount: Said;
  /** « Retiré le 5 décembre à 11 h », or not collected yet. */
  collected: Said;
  /** « Vente V5KD-8HWN ». */
  reference: Said;
  reasons: string[];
  /** « Voir le dossier », when there's one this person may open. */
  caseId: string | null;
};

const reasonOf = (reason: HoldReason) =>
  reason === "account_not_verified" || reason === "shop_restricted"
    ? tp(`money.wide.${reason}`)
    : tp(`money.reasons.${reason ?? "other"}`);

/** `said`: what the page says once for every sale. */
const saleOf = (one: BlockedSale, now: string, said: readonly string[]): BlockedSaleView => ({
  id: one.id,
  title: soldTitle(one),
  amount: amountOf(one.amount),
  collected:
    one.collectedAt === null
      ? { text: tp("money.notCollected"), spoken: tp("money.notCollected") }
      : {
          text: tp("money.collected", { when: formatConfirmedAt(one.collectedAt, { now, start: false }) }),
          spoken: tp("money.collected", { when: `le ${formatFullDateTime(one.collectedAt)}` }),
        },
  reference: withReference("money.sale", one.reference),
  reasons: [...new Set(one.reasons.map(reasonOf))].filter((words) => !said.includes(words)),
  caseId: one.caseId,
});

export type BlockedView = {
  simulated: boolean;
  amount: Said;
  /** What blocks every sale, or that the others are paid as usual. */
  said: string[];
  sales: BlockedSaleView[];
  /** Nothing is blocked any more. */
  none: boolean;
};

/** `now`: the server's time now (T1). */
export function blockedViewOf({ sums, sales }: Pick<BlockedMoney, "sums" | "sales">, now: string): BlockedView {
  const wide = wideOf(sums.wide);
  const none = sums.blocked === 0 && sales.length === 0;
  return {
    simulated: sums.simulated,
    amount: amountOf(sums.blocked),
    said: none ? [] : wide.length > 0 ? wide : [tp("money.others")],
    sales: sales.map((one) => saleOf(one, now, wide)),
    none,
  };
}
