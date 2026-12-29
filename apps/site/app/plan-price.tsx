import { formatAmountShort, spokenAmount } from "@monbro/domain/format";
import type { PriceSaid } from "../src/plan.ts";
import { t } from "../src/strings.ts";
import { Price, Said } from "./said.tsx";

/** « Prix de départ : 15 000 F », its amount alone struck out: the shop's price without the plan, which nobody pays
 * (« Les conditions du plan » say so). First, so that nothing said of the plan's own price seems said of it. */
function StartingPrice({ xof }: { readonly xof: number }) {
  return (
    <p className="sub starting">
      <span aria-hidden="true">
        {t("plan.starting")} <s>{formatAmountShort(xof)}</s>
      </span>
      <span className="visually-hidden">{t("plan.startingSpoken", { amount: spokenAmount(xof) })}</span>
    </p>
  );
}

/** « Tu ne paieras jamais plus cher. », or « … plus de 14 000 F. » once the price is lower (T28). */
function NeverMore({ mostXof, fees }: Pick<PriceSaid, "mostXof" | "fees">) {
  if (mostXof === null) return <p className="sub">{t(fees ? "plan.neverMoreFees" : "plan.neverMore")}</p>;
  const words = (amount: string) => t(fees ? "plan.neverMoreThanFees" : "plan.neverMoreThan", { amount });
  return (
    <p className="sub">
      <Said shown={words(formatAmountShort(mostXof))} spoken={words(spokenAmount(mostXof))} />
    </p>
  );
}

/** « prix provisoire » once enough have paid; before, « dès 3 acheteurs », since with fewer the plan brings nothing. */
function About({ price, asMost }: { readonly price: PriceSaid; readonly asMost: boolean }) {
  if (price.provisional && !asMost) return <p>{t("plan.price.now")}</p>;
  if (price.minimum === 1) return <p>{t("plan.fromOne")}</p>;
  const from = t("plan.from", { count: price.minimum });
  return <p>{asMost ? <Said shown={from} spoken={t("plan.fromSpoken", { from })} /> : from}</p>;
}

/** A plan's price before its decision, each number with one meaning (T28). The plan's own page lists its prices
 * below. A card doesn't: it says « Peut baisser à … » while its price is still the most anyone pays, then that most. */
export function PlanPrice({ price, card = false }: { readonly price: PriceSaid; readonly card?: boolean }) {
  const { xof, mostXof, lowestXof, startingXof } = price;
  const asMost = card && mostXof === null;
  return (
    <>
      {startingXof === null ? null : <StartingPrice xof={startingXof} />}
      <div className="price-row">
        <p className={card ? "amount" : "price-now"}>
          <Price xof={xof} />
        </p>
        <About price={price} asMost={asMost} />
      </div>
      {asMost ? null : <NeverMore {...price} />}
      {!asMost || lowestXof === null ? null : (
        <p>
          {t("plan.lower")}{" "}
          <strong>
            <Price xof={lowestXof} />
          </strong>
        </p>
      )}
    </>
  );
}
