// B31's words (slice 9; docs/plans/stage-2-app-storefront.md), in the buyer's words (tu), as handoff
// 3's part 1 draws them (F56 Fiche, F57 Autre succursale, F58 Fermée aujourd'hui, F59 Inactive ou
// restreinte) and the founder's drawing of 31 December 2026 lightens them (ADR-100). What the page says comes from the public projection alone (T9), and what is open today
// from its hours and the server's clock (T1, T4). The screen only draws what these give.
import type { Period } from "../api/pro.ts";
import { ASPECTS } from "../api/receipt.ts";
import type { FrontPhoto, PublicReview, Shop, ShopReviews, Standing } from "../api/storefront.ts";
import { tb, tp } from "../copy/index.ts";
import { shopProductsOf, type HomePackView } from "../daily/dayWords.ts";
import { planLineOf, type PlanLineView } from "../plans/planWords.ts";
import { hoursLines } from "../pro/hours.ts";
import { shopLine } from "../shops/shopsWords.ts";
import { timeWord, WEEK } from "../pro/words.ts";
import { aspectLabel, monthWord } from "./receiptWords.ts";

export type ShopView = {
  name: string;
  /** « Alimentation · Gounghin ». */
  line: string;
  standing: Standing;
  /** Its photos, public; empty: « Pas de photo ». None of a shop that welcomes no buyer for now, as on W03 (F59). */
  photos: readonly FrontPhoto[];
  /** Null when the shop gave none: its zone stands under its name already. */
  address: string | null;
  landmark: string | null;
  /** « Lundi–samedi · 8 h–18 h », « Dimanche · fermé »; empty when the shop gave no hours. */
  hours: readonly string[];
  /** « Ouverte jusqu'à 19 h », « Fermée · ouvre demain à 8 h »; null when the shop gave no hours. */
  open: string | null;
  /** What it sells, those with a price of the day that still counts first (T2); empty: nothing said of them. */
  products: readonly HomePackView[];
  /** How many in all, when it sells more than the page reads. */
  productCount: number;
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
/** How a period that closes at midnight ends (src/pro/words.ts). */
const LAST = "23:59";

/** The day of the week of an instant, in branch time: every branch keeps UTC+0 (T4; the domain's
 * `BRANCH_TIME_ZONE`). `WEEK` starts on Monday, `getUTCDay` on Sunday. */
const dayAt = (at: number) => WEEK[(new Date(at).getUTCDay() + 6) % 7];

/** Whether it's open now, and until when, or when it opens next (F58): the shop's week against the server's clock (T1,
 * T4). Null when it gave no hours at all. */
export function openLineOf(hours: readonly Period[], now: number): string | null {
  const clock = new Date(now).toISOString().slice(11, 16);
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const day = dayAt(now + ahead * DAY_MS);
    const periods = hours.filter((one) => one.day === day).sort((a, b) => a.opens.localeCompare(b.opens));
    // Midnight is written 23:59, and that last minute is before it.
    const open = periods.find(
      (one) => ahead === 0 && one.opens <= clock && (clock < one.closes || one.closes === LAST),
    );
    if (open) return tb("shop.openUntil", { time: open.closes === LAST ? tb("shop.midnight") : timeWord(open.closes) });
    const next = periods.find((one) => ahead > 0 || one.opens > clock);
    if (!next || !day) continue;
    const time = timeWord(next.opens);
    if (ahead === 0) return tb("shop.opensToday", { time });
    return ahead === 1 ? tb("shop.opensTomorrow", { time }) : tb("shop.opensOn", { day: tp(`days.${day}`), time });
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
    line: shopLine({ ...shop, zone: front.zone.name, closed: false }),
    standing: front.standing,
    photos: front.standing === "closed" ? [] : shop.photos,
    address: front.address === "" || front.address === place ? null : front.address,
    landmark: front.landmark ? tb("reserve.landmark", { landmark: front.landmark }) : null,
    hours: hoursLines(front.hours),
    // A shop that welcomes no buyer for now says that alone (F59).
    open: front.standing === "closed" ? null : openLineOf(front.hours, now),
    products: shopProductsOf(shop.products, now),
    productCount: shop.productCount,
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
