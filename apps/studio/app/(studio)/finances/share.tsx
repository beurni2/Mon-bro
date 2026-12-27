// The shop's share of a sale (T42, T43; FQ125): its sum, where it stands, and every reason that holds it or
// when it can leave. A payment's page and a case's say it the same way.
import { formatAmount } from "@monbro/domain/format";

import type { Sale } from "../../../src/payments.ts";
import { t } from "../../../src/page-strings.ts";
import { Lines, type Fact } from "../facts.tsx";

type When = (at: string) => string;

/** Why the shop's share is where it is. */
function shareWhy({ share, collectedAt }: Sale, when: When, otherCase: boolean): readonly string[] {
  if (share.state === "waiting") {
    if (share.payableFrom !== null) return [t("payments.shareFrom", { when: when(share.payableFrom) })];
    return collectedAt === null ? [t("payments.sharePickup")] : [];
  }
  return share.reasons.map((reason) =>
    t(otherCase && reason === "dispute" ? "cases.money.otherCase" : `payments.hold.${reason}`),
  );
}

/** `takenBack`: the partner took back what was paid, or some of it: nothing left then doesn't mean that all of it goes
 * back to the buyer. `otherCase`: read from a case that isn't the one holding it (FQ130). `more`: what that case says of
 * it besides. */
export function shareFact(
  sale: Sale,
  when: When,
  takenBack: boolean,
  otherCase = false,
  more: readonly string[] = [],
): Fact {
  const { share } = sale;
  return {
    label: t("payments.page.share"),
    value: (
      <>
        <span className="strong block">
          {share.state === "undecided" || share.state === "none"
            ? t(share.state === "none" && takenBack ? "payments.shareTakenBack" : `payments.share.${share.state}`)
            : `${formatAmount(share.amountXof)} · ${t(`payments.share.${share.state}`)}`}
        </span>
        <Lines lines={[...shareWhy(sale, when, otherCase), ...more]} />
      </>
    ),
  };
}
