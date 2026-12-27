// Why a shop has several payouts to send (S11; docs/plans/stage-4-payout-ceilings.md): the partner pays so much at once and
// no more. Said once, under the list of those to send and at the last look, when a shop there has several.
import { t } from "../../../../src/page-strings.ts";

export function InSeveral({ shops, payouts }: { readonly shops: number; readonly payouts: number }) {
  return shops < payouts ? <p className="secondary">{t("payouts.several")}</p> : null;
}
