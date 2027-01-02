// Plans d'offre, a line each (S06; studio §8.5): the exact product, the shop and its zone, where the plan stands, how many
// pieces are reserved out of its own, and when it ends. The list of the shops' plans (./marche/plans-offre/page.tsx), and
// those that answer a Plan d'achat (./buying-plan.tsx).
import { formatAmount } from "@monbro/domain/format";
import Link from "next/link";

import { planWords, type PlanLine } from "../../../src/plans.ts";
import { t } from "../../../src/page-strings.ts";

export type When = (at: string) => string;

export function PlansTable({
  plans,
  caption,
  when,
  hrefOf,
}: {
  readonly plans: readonly PlanLine[];
  readonly caption: string;
  readonly when: When;
  /** A plan's page. */
  readonly hrefOf: (id: string) => string;
}) {
  return (
    <table className="datatable worklist" aria-label={caption}>
      <thead>
        <tr>
          <th scope="col">{t("plans.list.colProduct")}</th>
          <th scope="col">{t("plans.list.colShop")}</th>
          <th scope="col">{t("plans.list.colState")}</th>
          <th scope="col">{t("plans.list.colConfirmed")}</th>
          <th scope="col">{t("plans.list.colEnd")}</th>
          <th scope="col">
            <span className="visually-hidden">{t("plans.list.colAction")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {plans.map((plan) => (
          <tr key={plan.id}>
            <th scope="row">
              {plan.title}
              {plan.pack === null ? null : <span className="cell-line secondary">{plan.pack}</span>}
            </th>
            <td data-label={t("plans.list.colShop")}>
              {plan.shop}
              <span className="cell-line secondary">{plan.zone}</span>
            </td>
            <td data-label={t("plans.list.colState")}>
              {planWords(plan)}
              <More plan={plan} when={when} />
            </td>
            <td className="figure" data-label={t("plans.list.colConfirmed")}>
              {t("plans.list.confirmed", { confirmed: String(plan.confirmed), places: String(plan.places) })}
            </td>
            <td className="when" data-label={t("plans.list.colEnd")}>
              {/* A cancelled plan ended there. */}
              {when(plan.cancelledAt ?? plan.closesAt)}
            </td>
            <td className="open">
              <Link className="link-button" href={hrefOf(plan.id)} prefetch={false}>
                <span>
                  {t("plans.list.open")}
                  <span className="visually-hidden">
                    {" "}
                    {t("plans.list.openFor", { product: plan.title, shop: plan.shop, zone: plan.zone })}
                  </span>
                </span>
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** When it opens, or its final price: what its state leaves to say. */
function More({ plan, when }: { readonly plan: PlanLine; readonly when: When }) {
  const words =
    plan.state === "scheduled"
      ? t("plans.list.opens", { when: when(plan.opensAt) })
      : plan.finalXof === null
        ? null
        : t("plans.price.final.value", { price: formatAmount(plan.finalXof) });
  return words === null ? null : <span className="cell-line secondary">{words}</span>;
}
