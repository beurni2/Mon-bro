// B31's words (slice 9; docs/plans/stage-2-app-storefront.md), in the buyer's words (tu), as handoff
// 3's part 1 draws them: F56 Fiche, F57 Autre succursale, F58 Fermée aujourd'hui, F59 Inactive ou
// restreinte. What the page says comes from the public projection alone (T9), and what is open today
// from its hours and the server's clock (T1, T4). The screen only draws what these give.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import type { Period } from "../api/pro.ts";
import { ASPECTS } from "../api/receipt.ts";
import type { FrontPhoto, PublicReview, Shop, ShopReviews, Standing } from "../api/storefront.ts";
import { tb } from "../copy/index.ts";
import { frontPricesOf, type HomePackView } from "../daily/dayWords.ts";
import { planLineOf, type PlanLineView } from "../plans/planWords.ts";
import { hoursLines } from "../pro/hours.ts";
import { WEEK } from "../pro/words.ts";
import type { Said } from "./matchWords.ts";
import { aspectLabel, monthWord } from "./receiptWords.ts";

export type ShopView = {
  name: string;
  /** « Gounghin · Ouagadougou ». */
  place: string;
  standing: Standing;
  /** Its photos, public; empty: « Pas de photo ». None of a shop that welcomes no buyer for now, as on W03 (F59). */
  photos: readonly FrontPhoto[];
  /** Null when the shop gave none: its zone stands under its name already. */
  address: string | null;
  landmark: string | null;
  /** « Lundi–samedi · 8 h–18 h », « Dimanche · fermé »; empty when the shop gave no hours. */
  hours: readonly string[];
  /** F58: closed today, when it opens next, and which day today is. */
  closed: { next: Said; today: string } | null;
  /** Its prices of the day that still count (T2), the latest confirmed first; empty: nothing said of them. */
  prices: readonly HomePackView[];
  /** Its Plans d'offre that run, the soonest to close first; empty: nothing said of them. */
  plans: readonly PlanLineView[];
  /** One of them at least is the simulated partner's (T44). */
  simulated: boolean;
  /** The merchant's other published branches; empty: no « Changer de succursale ». */
  others: readonly { publicId: string; name: string; zone: string; closed: boolean }[];
};

/** One review's card (F56): the month, the five ratings, the text and the branch's one response. */
export type ShopReviewView = {
  id: string;
  month: string;
  rows: readonly { label: string; value: string }[];
  text: string | null;
  response: string | null;
};

const DAY_MS = 86_400_000;

/** The day of the week of an instant, in branch time: every branch keeps UTC+0 (T4; the domain's
 * `BRANCH_TIME_ZONE`). `WEEK` starts on Monday, `getUTCDay` on Sunday. */
const dayAt = (at: number) => WEEK[(new Date(at).getUTCDay() + 6) % 7];

/** « Dimanche 6 décembre »: the full date without its year and its hour. */
function dayLine(at: number): string {
  const [day = ""] = formatFullDateTime(new Date(at).toISOString()).split(" à ");
  return (day.charAt(0).toUpperCase() + day.slice(1)).replace(/\s\d{4}$/u, "");
}

/** F58's card when the shop's week has no period today: the next day with one, at its first hour.
 * Null when it opens at some time today, or gave no hours at all. */
export function closedTodayOf(hours: readonly Period[], now: number): ShopView["closed"] {
  if (hours.length === 0 || hours.some((one) => one.day === dayAt(now))) return null;
  for (let ahead = 1; ahead < 7; ahead += 1) {
    const at = now + ahead * DAY_MS;
    const [first] = hours
      .filter((one) => one.day === dayAt(at))
      .map((one) => one.opens)
      .sort();
    if (first === undefined) continue;
    const opens = `${new Date(at).toISOString().slice(0, 10)}T${first}:00Z`;
    return {
      next: {
        text: tb("shop.nextOpening", { date: formatDateTime(opens, { now: new Date(now).toISOString() }) }),
        spoken: tb("shop.nextOpening", { date: formatFullDateTime(opens) }),
      },
      today: dayLine(now),
    };
  }
  return null;
}

/** The page as of now by the server's clock (`now`, milliseconds). */
export function shopViewOf(shop: Shop, now: number): ShopView {
  const { front } = shop;
  const place = tb("shop.place", { zone: front.zone.name, city: front.locality.name });
  const plans = shop.plans.flatMap((one) => planLineOf(one, now, shop.serverTime, false) ?? []);
  return {
    name: front.name,
    place,
    standing: front.standing,
    photos: front.standing === "closed" ? [] : shop.photos,
    address: front.address === "" || front.address === place ? null : front.address,
    landmark: front.landmark ? tb("reserve.landmark", { landmark: front.landmark }) : null,
    hours: hoursLines(front.hours),
    // A shop that welcomes no buyer for now says that alone (F59).
    closed: front.standing === "closed" ? null : closedTodayOf(front.hours, now),
    prices: frontPricesOf(shop.prices, now),
    plans,
    simulated: shop.plans.some((one) => one.simulated && plans.some(({ id }) => id === one.id)),
    others: shop.others.map(({ publicId, name, zone, standing }) => ({
      publicId,
      name,
      zone,
      closed: standing === "closed",
    })),
  };
}

/** The categories' names in the catalog's words, one the phone can't name left out. */
export const categoryLine = (ids: readonly string[], names: ReadonlyMap<string, string>): string =>
  ids.flatMap((id) => names.get(id) ?? []).join(" · ");

export const reviewViewOf = (review: PublicReview): ShopReviewView => ({
  id: review.id,
  month: monthWord(review.month),
  rows: ASPECTS.map((aspect) => ({
    label: aspectLabel(aspect),
    value: tb("receipt.review.value", { score: String(review.ratings[aspect]) }),
  })),
  text: review.text,
  response: review.response,
});

/** « Les 20 avis les plus récents sont affichés. » when the branch has more than the page shows. */
export function newestLine(reviews: ShopReviews): string | null {
  if (!reviews.more) return null;
  const shown = reviews.items.length;
  return shown === 1 ? tb("shop.newestReview") : tb("shop.newestReviews", { shown: String(shown) });
}
