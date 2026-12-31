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

/** « Peut encore baisser à 12 500 F », while the price can still fall for whoever joins. */
function Lower({ xof, fees }: { readonly xof: number; readonly fees: boolean }) {
  const apart = fees ? t("plan.feesApart") : "";
  return (
    <p>
      <span aria-hidden="true">
        {t("plan.lower")} <strong className="lower">{formatAmountShort(xof)}</strong>
        {apart}
      </span>
      <span className="visually-hidden">{`${t("plan.lower")} ${spokenAmount(xof)}${apart}`}</span>
    </p>
  );
}

/** « Maximum : 14 000 F », once the price has come down: it can climb back if a buyer leaves (T28). */
function Most({ xof, fees }: { readonly xof: number; readonly fees: boolean }) {
  const words = (amount: string) => `${t("plan.most", { amount })}${fees ? t("plan.feesApart") : ""}`;
  return (
    <p>
      <Said shown={words(formatAmountShort(xof))} spoken={words(spokenAmount(xof))} />
    </p>
  );
}

/** Which price it is. « dès 3 pièces réservées » until there are as many, since with fewer the plan brings nothing, and on a
 * card while it's the most anyone pays. Then « prix provisoire », which never stands alone: the line under it says
 * how low it can go or the maximum, and a price at its highest that can't fall any more is « maximum » (T28). */
function About({ price, card }: { readonly price: PriceSaid; readonly card: boolean }) {
  const { from: count, provisional, mostXof, lowestXof, fees } = price;
  const isMost = mostXof === null;
  const isLast = isMost && lowestXof === null;
  if (provisional && !(card ? isMost : isLast)) return <p>{t("plan.price.now")}</p>;
  const apart = !card && fees && isLast ? t("plan.feesApart") : "";
  if (count === null || (provisional && !card)) return <p>{`${t("plan.maximum")}${apart}`}</p>;
  const from = `${t("plan.from", { count })}${apart}`;
  return <p>{isMost ? <Said shown={from} spoken={t("plan.fromSpoken", { from })} /> : from}</p>;
}

/** A plan's price before its decision, each number with one meaning: the price, how low it can still go, and the most
 * anyone pays once the price is below it (T28). The fees are said apart, after the last of them; a card says them only
 * after « Maximum ». */
export function PlanPrice({ price, card = false }: { readonly price: PriceSaid; readonly card?: boolean }) {
  const { xof, mostXof, lowestXof, startingXof, fees } = price;
  return (
    <>
      {startingXof === null ? null : <StartingPrice xof={startingXof} />}
      <div className="price-row">
        <p className={card ? "amount" : "price-now"}>
          <Price xof={xof} />
        </p>
        <About price={price} card={card} />
      </div>
      {lowestXof === null ? null : <Lower xof={lowestXof} fees={!card && fees && mostXof === null} />}
      {mostXof === null ? null : <Most xof={mostXof} fees={fees} />}
    </>
  );
}
