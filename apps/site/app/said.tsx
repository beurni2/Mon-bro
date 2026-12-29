import { formatAmount, formatAmountShort, spokenAmount } from "@monbro/domain/format";
import { PRICE_WORDS, type PriceSaid } from "../src/plan.ts";
import { t } from "../src/strings.ts";

/** What the eye reads, and the same in full for a screen reader (T4, ux §22). */
export function Said({ shown, spoken }: { readonly shown: string; readonly spoken: string }) {
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="visually-hidden">{spoken}</span>
    </>
  );
}

export const Money = ({ xof }: { readonly xof: number }) => (
  <Said shown={formatAmount(xof)} spoken={spokenAmount(xof)} />
);

/** A plan's price, « 14 000 F »: what is paid or comes back keeps « F CFA » (T48). */
export const Price = ({ xof }: { readonly xof: number }) => (
  <Said shown={formatAmountShort(xof)} spoken={spokenAmount(xof)} />
);

/** The words over a plan's price, whole for a screen reader. */
export const PriceLabel = ({ kind }: { readonly kind: PriceSaid["kind"] }) =>
  kind === "most" ? <Said shown={t("plan.most")} spoken={t("plan.mostSpoken")} /> : t(PRICE_WORDS[kind]);

/** « Prix de départ : 15 000 F », its amount struck out: heard, the words alone say that it isn't the price. */
export function StartingPrice({ xof }: { readonly xof: number | null }) {
  if (xof === null) return null;
  return (
    <p className="sub starting">
      <span aria-hidden="true">
        {t("plan.starting")} <s>{formatAmountShort(xof)}</s>
      </span>
      <span className="visually-hidden">{t("plan.startingSpoken", { amount: spokenAmount(xof) })}</span>
    </p>
  );
}
