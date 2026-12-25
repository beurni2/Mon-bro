// What a payment asked and what the partner took, in a list's cell. A sum stands alone when both are known and
// the same; otherwise each is named, so that what was only asked never reads as taken (T34, T38: neither is
// worked out here).
import { formatAmount } from "@monbro/domain/format";

import { t } from "../../../../src/strings.ts";

export function Sums({
  askedXof,
  receivedXof,
  withFees = false,
}: {
  readonly askedXof: number | null;
  readonly receivedXof: number | null;
  /** What was taken holds the fees and what was asked doesn't, as a search answers: said, so that a difference
   * which is only the fees reads as one. */
  readonly withFees?: boolean;
}) {
  if (askedXof !== null && askedXof === receivedXof) return formatAmount(askedXof);
  return (
    <>
      {askedXof === null ? null : <span>{t("payments.toCheck.asked", { amount: formatAmount(askedXof) })}</span>}
      {receivedXof === null ? null : (
        <span className={askedXof === null ? undefined : "block"}>
          {t(withFees ? "payments.toCheck.receivedWithFees" : "payments.toCheck.received", {
            amount: formatAmount(receivedXof),
          })}
        </span>
      )}
    </>
  );
}
