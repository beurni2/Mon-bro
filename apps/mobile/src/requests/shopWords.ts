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
const MINUTE_MS = 60_000;
const DAY = 24 * 60;
const WEEK_LONG = 7 * DAY;
/** How a period that closes at midnight ends (src/pro/words.ts). */
const LAST = "23:59";

const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clockAt = (minute: number) => new Date((minute % DAY) * MINUTE_MS).toISOString().slice(11, 16);

/** The week as the times the shop stays open without closing, in minutes from Monday 0 h: its periods end on the day they
 * start, so a night of 18 h to 2 h is two of them that touch, and Sunday's goes on into Monday's. */
function openTimes(hours: readonly Period[]): { opens: number; closes: number }[] {
  const joined: { opens: number; closes: number }[] = [];
  const periods = hours.map((one) => {
    const start = WEEK.indexOf(one.day) * DAY;
    // Midnight is written 23:59, and that last minute is before it.
    return { opens: start + minuteOf(one.opens), closes: start + (one.closes === LAST ? DAY : minuteOf(one.closes)) };
  });
  for (const one of periods.sort((a, b) => a.opens - b.opens)) {
    const last = joined.at(-1);
    if (last && one.opens <= last.closes) last.closes = Math.max(last.closes, one.closes);
    else joined.push(one);
  }
  const first = joined[0];
  const last = joined.at(-1);
  if (first?.opens === 0 && last?.closes === WEEK_LONG) {
    if (first === last) last.closes = Infinity;
    else {
      last.closes += first.closes;
      joined.shift();
    }
  }
  return joined;
}

/** Whether it's open now, and until when, or when it opens next (F58): the shop's week against the server's clock (T1,
 * T4), as its public page says it (apps/site/src/storefront.ts). Null when it gave no hours at all. */
export function openLineOf(hours: readonly Period[], now: number): string | null {
  const today = (new Date(now).getUTCDay() + 6) % 7;
  // Every branch keeps UTC+0 (T4; the domain's `BRANCH_TIME_ZONE`). `WEEK` starts on Monday, `getUTCDay` on Sunday.
  const minute = today * DAY + Math.floor((now % DAY_MS) / MINUTE_MS);
  const week = openTimes(hours);
  // This week's, then the next one's, which is also where Sunday's night goes on.
  for (const at of [minute, minute + WEEK_LONG]) {
    const open = week.find(({ opens, closes }) => opens <= at && at < closes);
    if (!open) continue;
    if (open.closes - at > DAY) return tb("shop.openAllDay");
    const time = open.closes % DAY === 0 ? tb("shop.midnight") : timeWord(clockAt(open.closes));
    return tb("shop.openUntil", { time });
  }
  const next = week.find(({ opens }) => opens > minute)?.opens ?? (week[0] ? week[0].opens + WEEK_LONG : null);
  if (next === null) return null;
  const ahead = Math.floor(next / DAY) - today;
  const time = timeWord(clockAt(next));
  if (ahead === 0) return tb("shop.opensToday", { time });
  if (ahead === 1) return tb("shop.opensTomorrow", { time });
  const day = tp(`days.${WEEK[(today + ahead) % 7] ?? "monday"}`);
  return tb(ahead === 7 ? "shop.opensNext" : "shop.opensOn", { day, time });
}

/** The page as of now by the server's clock (`now`, milliseconds). */
export function shopViewOf(shop: Shop, now: number): ShopView {
  const { front } = shop;
  const place = tb("shop.place", { zone: front.zone.name, city: front.locality.name });
  // A shop that welcomes no buyer for now shows nothing to buy (F59).
  const closed = front.standing === "closed";
  const plans = closed ? [] : shop.plans.flatMap((one) => planLineOf(one, now, shop.serverTime, false) ?? []);
  return {
    name: front.name,
    line: shopLine({ ...shop, zone: front.zone.name, closed: false }),
    standing: front.standing,
    photos: closed ? [] : shop.photos,
    address: front.address === "" || front.address === place ? null : front.address,
    landmark: front.landmark ? tb("reserve.landmark", { landmark: front.landmark }) : null,
    hours: hoursLines(front.hours),
    open: closed ? null : openLineOf(front.hours, now),
    products: closed ? [] : shopProductsOf(shop.products, now),
    productCount: closed ? 0 : shop.productCount,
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
