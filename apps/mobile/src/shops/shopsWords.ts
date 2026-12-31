// The words of a shop's line and of its photo (ADR-100; docs/plans/stage-6-app-mes-boutiques.md), in « Les boutiques », « Mes
// boutiques » and on Accueil: its name, what it sells and its zone, « Alimentation · Gounghin ». A shop that welcomes no buyer
// for now says that alone (F59). Nothing of how many follow it: no buyer reads that (T73).
import type { ShopCard } from "../api/shops.ts";
import { tb } from "../copy/index.ts";
import { folded } from "../prefs/search.ts";

export type ShopRowView = {
  /** Its public page's id. */
  id: string;
  name: string;
  line: string;
  /** The first of its public photos, in its smallest copy; null: its first letter. */
  photo: string | null;
  /** Null until it's known. */
  followed: boolean | null;
  /** It takes no buyer for now. */
  closed: boolean;
};

/** What a line says a shop sells: two kinds at most, the one being looked at first. */
const MOST_KINDS = 2;

export function shopLine(
  shop: { categories: readonly { id: string; name: string }[]; zone: string; closed: boolean },
  looking: string | null = null,
): string {
  if (shop.closed) return tb("shop.standing.closed.title");
  const kinds = [...shop.categories]
    .sort((a, b) => Number(b.id === looking) - Number(a.id === looking))
    .slice(0, MOST_KINDS)
    .map(({ name }) => name)
    .join(", ");
  return [kinds, shop.zone].filter(Boolean).join(" · ");
}

/** What these shops sell, the kinds most of them have first: a few shops of a zone never show twenty chips for nothing. */
export function kindsOf(shops: readonly ShopCard[]): { id: string; name: string }[] {
  const kinds = new Map<string, { id: string; name: string; shops: number }>();
  for (const { categories } of shops)
    for (const { id, name } of categories) kinds.set(id, { id, name, shops: (kinds.get(id)?.shops ?? 0) + 1 });
  return [...kinds.values()]
    .sort((a, b) => b.shops - a.shops || (folded(a.name) < folded(b.name) ? -1 : 1))
    .map(({ id, name }) => ({ id, name }));
}

/** The shops of that kind whose name has every word typed, in any order, accents and case aside; in the server's order. */
export function findShops(shops: readonly ShopCard[], typed: string, kind: string | null): ShopCard[] {
  const words = folded(typed).split(" ").filter(Boolean);
  return shops.filter((shop) => {
    const name = folded(shop.name);
    return (
      (kind === null || shop.categories.some(({ id }) => id === kind)) && words.every((word) => name.includes(word))
    );
  });
}
