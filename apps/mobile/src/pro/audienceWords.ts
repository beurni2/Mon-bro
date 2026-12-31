// « Mon audience » in words (ADR-100; docs/plans/stage-6-app-mes-boutiques.md): the counts the server gives a shop, each with
// what it counts, this month's by the branch's calendar.
import type { ShopAudience } from "../api/shops.ts";
import { tp } from "../copy/index.ts";

/** « 1 240 », its groups of three parted by a narrow no-break space, as amounts have them (T48). */
export const countWords = (count: number) => String(count).replace(/\B(?=(?:\d{3})+$)/gu, "\u202F");

/** None and one take the singular, as French writes them. */
const few = (count: number) => (count <= 1 ? ("one" as const) : ("many" as const));

export type AudienceView = {
  followers: number;
  followersWords: string;
  newFollowers: number;
  visits: number;
  visitsWords: string;
  products: number;
  productsWords: string;
};

export const audienceViewOf = (read: ShopAudience): AudienceView => ({
  followers: read.followers,
  followersWords: tp(`audience.followers.${few(read.followers)}`),
  newFollowers: read.newFollowers,
  visits: read.visits,
  visitsWords: tp(`audience.visits.${few(read.visits)}`),
  products: read.productViews,
  productsWords: tp(`audience.products.${few(read.productViews)}`),
});
