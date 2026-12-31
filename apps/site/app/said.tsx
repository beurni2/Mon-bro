import type { ReactNode } from "react";

import { formatAmount, formatAmountShort, spokenAmount } from "@monbro/domain/format";

/** What the eye reads, and the same in full for a screen reader (T4, ux §22). */
export function Said({ shown, spoken }: { readonly shown: ReactNode; readonly spoken: string }) {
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
