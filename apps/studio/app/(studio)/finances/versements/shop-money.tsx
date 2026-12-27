// What the partner holds for a shop now (S11; spec §12; T38): the API's own sums, the last four of which add up to the
// first; one at nothing isn't listed.
import { formatAmount } from "@monbro/domain/format";
import type { ReactNode } from "react";

import type { BranchMoney } from "../../../../src/payouts.ts";
import { t } from "../../../../src/page-strings.ts";
import { Facts } from "../../facts.tsx";

export function ShopMoney({
  title,
  money,
  note,
  children,
}: {
  readonly title: string;
  readonly money: BranchMoney;
  /** What the sums leave out. */
  readonly note?: string;
  /** The way to the sales behind them. */
  readonly children?: ReactNode;
}) {
  const sum = (label: string, xof: number) => (xof === 0 ? null : { label, value: formatAmount(xof), figure: true });
  return (
    <section className="stack" aria-labelledby="money-title">
      <h2 id="money-title">{title}</h2>
      <Facts
        facts={[
          { label: t("payouts.page.atPartner"), value: formatAmount(money.atPartnerXof), figure: true },
          sum(t("payouts.page.ready"), money.readyXof),
          sum(t("payouts.page.onItsWay"), money.onItsWayXof),
          sum(t("payouts.page.waiting"), money.waitingXof),
          sum(t("payouts.page.blocked"), money.blockedXof),
        ]}
      />
      {note === undefined ? null : <p className="secondary">{note}</p>}
      {children === undefined ? null : <div className="actions-row">{children}</div>}
    </section>
  );
}
