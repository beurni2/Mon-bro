// What a correction of Mon Bro's accounts would do, in Studio's words (S12, S07; FQ127; T38): a line for each thing, each
// sum one the API gave (./corrections.ts). They're written on Studio's server alone, so its sentences stay out of what
// the browser downloads (./page-strings.ts). src/corrections.test.ts tests them.
import { formatAmount } from "@monbro/domain/format";

import type { CorrectionKind, Effect, Option } from "./corrections.ts";
import { t, type StringKey } from "./page-strings.ts";

const withAmount = (key: StringKey, xof: number): readonly string[] =>
  xof === 0 ? [] : [t(key, { amount: formatAmount(xof) })];

/** What a correction would do, a line for each thing; what it frees is `freedLines`'s. */
export function effectLines(kind: CorrectionKind, effect: Effect): readonly string[] {
  const { amountXof, refundXof, shopLosesXof, shopOwesXof, lostXof, leftXof, confirmsXof, order } = effect;
  const what: readonly string[] =
    kind === "keep_ours"
      ? confirmsXof === null
        ? [t("corrections.effect.keep_ours")]
        : []
      : kind === "partner_fee" || kind === "own_money"
        ? [t(`corrections.effect.${kind}`, { amount: formatAmount(amountXof) })]
        : kind === "match_payment"
          ? [
              order === null
                ? t("corrections.effect.matchNoOrder", { amount: formatAmount(amountXof) })
                : t("corrections.effect.match_payment", { amount: formatAmount(amountXof), order }),
            ]
          : [];
  return [
    ...withAmount("corrections.effect.confirms", confirmsXof ?? 0),
    ...what,
    ...withAmount("corrections.effect.refund", refundXof),
    ...withAmount("corrections.effect.shopLoses", shopLosesXof),
    ...withAmount("corrections.effect.shopOwes", shopOwesXof),
    ...withAmount("corrections.effect.lost", lostXof),
    ...withAmount("corrections.effect.left", leftXof),
  ];
}

/** What becomes of each sale it would stop holding. */
export const freedLines = ({ frees }: Effect): readonly string[] =>
  frees.map(({ reference, place, shareXof, stillHeldBy }) => {
    const about = { order: reference, shop: `${place.shop} · ${place.zone}`, amount: formatAmount(shareXof) };
    if (stillHeldBy.length === 0) return t("corrections.effect.frees", about);
    if (!stillHeldBy.includes("loss_to_cover")) return t("corrections.effect.stillHeld", about);
    return t(`corrections.effect.${stillHeldBy.length === 1 ? "stillHeldByLoss" : "stillHeldByLossToo"}`, about);
  });

/** What every correction offered would free alike, said once; null when they differ, or free nothing. */
export function freedAlike(options: readonly Option[]): readonly string[] | null {
  const [first, ...others] = options.map(({ effect }) => freedLines(effect));
  if (first === undefined || first.length === 0) return null;
  const said = JSON.stringify(first);
  return others.every((lines) => JSON.stringify(lines) === said) ? first : null;
}
