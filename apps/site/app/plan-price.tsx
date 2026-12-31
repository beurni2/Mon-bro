import { formatAmountShort, spokenAmount } from "@monbro/domain/format";
import type { PriceSaid } from "../src/plan.ts";
import { t } from "../src/strings.ts";
import { Price, Said } from "./said.tsx";

/** « Prix de départ : 7 500 F », its amount alone struck out: the plan's first price, once the price is below it. First,
 * so that nothing said of the price in large seems said of it. */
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

/** « Peut encore baisser à 6 000 F », while the price can still fall for whoever joins. */
function Lower({ xof }: { readonly xof: number }) {
  return (
    <p>
      <Said
        shown={
          <>
            {t("plan.lower")} <strong className="lower">{formatAmountShort(xof)}</strong>
          </>
        }
        spoken={`${t("plan.lower")} ${spokenAmount(xof)}`}
      />
    </p>
  );
}

/** Which price it is (T28): the one a plan with a minimum still waits for, one for all, the plan's first, or the
 * one of the moment. */
function which({ from, single, startingXof }: PriceSaid): string {
  if (from !== null) return t("plan.from", { count: from });
  if (single) return t("plan.single");
  return t(startingXof === null ? "plan.first" : "plan.price.now");
}

/** A plan's price before its decision, the founder's three at most (ADR-106): the first, struck out once the price is
 * below it; the price; and how low it can still go. */
export function PlanPrice({ price, card = false }: { readonly price: PriceSaid; readonly card?: boolean }) {
  const { xof, startingXof, lowestXof } = price;
  return (
    <>
      {startingXof === null ? null : <StartingPrice xof={startingXof} />}
      <div className="price-row">
        <p className={card ? "amount" : "price-now"}>
          <Price xof={xof} />
        </p>
        <p>{which(price)}</p>
      </div>
      {lowestXof === null ? null : <Lower xof={lowestXof} />}
    </>
  );
}
