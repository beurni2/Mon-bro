import { formatAmount, spokenAmount } from "@monbro/domain/format";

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
