// How often the partner refused a payout's money before (S11; docs/plans/stage-4-payout-ceilings.md): a line under its shop,
// in the list of those to send and at the last look, from the second time.
import { refusedOften, type PayoutRow } from "../../../../src/payouts.ts";
import { t } from "../../../../src/page-strings.ts";

export function RefusedBefore({ refusedBefore }: Pick<PayoutRow, "refusedBefore">) {
  return refusedOften({ refusedBefore }) ? (
    <span className="held-line">{t("payouts.refusedBefore", { n: String(refusedBefore) })}</span>
  ) : null;
}
