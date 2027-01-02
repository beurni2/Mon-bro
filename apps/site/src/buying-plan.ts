// W04's model (spec §9, §12, §21; ux §21; T7, T9, T12, T16, T29, T64, T73): what a Plan d'achat's public page shows,
// picked one by one from `getBuyingPlan`'s and `listBuyingPlanProposals`' answers and checked. What they say of anyone who
// joined is never read, whatever the contract adds later. An answer that breaks the contract, or contradicts itself,
// shows « Service indisponible » rather than half of it.
import type {
  BuyingPlan as PlanContract,
  BuyingPlanBooleanDetail,
  BuyingPlanNumberDetail,
  BuyingPlanProposalPage,
  CampaignSummary,
} from "@monbro/contracts";
import { formatDateTime, formatDay } from "@monbro/domain/format";
import type { Static } from "typebox";

import { field, isCount, isInstant, isSize, microseconds, oneOf, record, refName, words } from "./answer.ts";
import { pickedShopPlan, shopOf, type Plan, type ShopPlan } from "./plan.ts";
import { LARGE, packWords, photosOf, productPhotoOf, states, type ProductPhoto } from "./product.ts";
import { t } from "./strings.ts";

type PlanBody = Static<typeof PlanContract>;
type ProductBody = PlanBody["product"];
type NumberBody = Static<typeof BuyingPlanNumberDetail>;
type BooleanBody = Static<typeof BuyingPlanBooleanDetail>;
type OffersBody = Static<typeof BuyingPlanProposalPage>;
type OfferBody = Static<typeof CampaignSummary>;

/** What its creator takes: a new one, a used one, or either. */
const WANTED = ["new", "used", "either"] as const;

export interface BuyingPlan {
  readonly serverTime: string;
  readonly title: string;
  /** "sac de 25 kg", where the title doesn't state it (T4). */
  readonly pack: string | null;
  /** Where the title leaves it out. */
  readonly brand: string | null;
  /** What the product must be, in words, but for what the title already says: « Wi-Fi », « au moins 43 pouces ». */
  readonly details: readonly string[];
  /** One to five, the main one first (ADR-084); none where the catalog's can't be shown. */
  readonly photos: readonly ProductPhoto[];
  readonly condition: (typeof WANTED)[number];
  /** « Prix souhaité »: nobody sells at it, and no offer's price ever stands for it (T28, T29). */
  readonly desiredXof: number;
  /** Null once the server no longer gives it: « un acheteur ». */
  readonly creator: string | null;
  /** People, never pieces (T29). */
  readonly interested: number;
  /** The offers that answer it, open or about to open. */
  readonly offers: number;
  readonly open: boolean;
  /** Whether someone can join now: the page invites only then. */
  readonly joinable: boolean;
  readonly endsAt: string;
  /** Where one can collect, in the order its creator chose. */
  readonly zones: readonly string[];
}

/** One line of text as it reads aloud, for comparing two: « 43″ » is « 43 pouces », as in the app. */
const plain = (text: string) => text.replaceAll("″", " pouces ").replace(/\s+/gu, " ").trim().toLowerCase();

/** Whether the title already says these words, whole: « 43 pouces » is in « Smart TV 43 pouces », « 3 pouces » isn't. */
function says(title: string, said: string): boolean {
  const [all, part] = [plain(title), plain(said)];
  const edge = (at: number) => !/[\p{L}\p{N}]/u.test(all.charAt(at));
  for (let at = all.indexOf(part); at !== -1; at = all.indexOf(part, at + 1)) {
    if (edge(at - 1) && edge(at + part.length)) return true;
  }
  return false;
}

/** One thing the product must be, in words; null when it breaks the contract. */
function detailWords(value: unknown): string | null {
  const detail = record(value);
  if (detail === null) return null;
  const label = words(field(detail, "label" satisfies keyof NumberBody));
  const display = words(field(detail, "display" satisfies keyof NumberBody));
  if (label === null || display === null) return null;
  const type = field(detail, "type" satisfies keyof NumberBody);
  if (type === "choice") return display;
  if (type === "boolean") {
    const yes = field(detail, "value" satisfies keyof BooleanBody);
    if (typeof yes !== "boolean") return null;
    return yes ? label : t("wanted.detail", { label, value: display });
  }
  const comparison = field(detail, "comparison" satisfies keyof NumberBody);
  if (type !== "number" || !oneOf(["equal", "at_least", "at_most"] as const, comparison)) return null;
  const number =
    comparison === "equal"
      ? display
      : t(comparison === "at_least" ? "wanted.atLeast" : "wanted.atMost", { value: display });
  // « 2 » alone says nothing: « Ports HDMI 2 ».
  return /\p{L}/u.test(display) ? number : t("wanted.detailNumber", { label, value: number });
}

/** Every item, or null where one couldn't be read. */
function all<T>(value: unknown, pick: (item: unknown) => T | null): readonly T[] | null {
  if (!Array.isArray(value)) return null;
  const picked = value.map(pick).filter((one): one is T => one !== null);
  return picked.length === value.length ? picked : null;
}

/** The page's model from `getBuyingPlan`'s answer, or null when the answer breaks the contract where the page needs
 * it. */
export function pickedBuyingPlan(answer: unknown, storage: string | null): BuyingPlan | null {
  const plan = record(answer);
  if (plan === null) return null;
  const read = (key: Extract<keyof PlanBody, string>) => field(plan, key);
  const [state, joinable, condition] = [read("state"), read("takes_members"), read("condition")];
  const [desiredXof, interested, offers] = [read("desired_xof"), read("interested"), read("proposals")];
  const [serverTime, endsAt, endedAt] = [read("server_time"), read("ends_at"), read("ended_at")];
  // The public never reads a removed one (T7): its page is the missing one.
  if (!oneOf(["open", "closed"] as const, state) || typeof joinable !== "boolean") return null;
  if (!oneOf(WANTED, condition) || !isSize(desiredXof) || !isCount(interested) || !isCount(offers)) return null;
  if (!isInstant(serverTime) || !isInstant(endsAt)) return null;
  const open = state === "open";
  const now = microseconds(serverTime);
  if (open ? endedAt !== undefined || microseconds(endsAt) <= now : !isInstant(endedAt) || microseconds(endedAt) > now)
    return null;
  const product = record(read("product"));
  const zones = all(read("zones"), refName);
  const details = all(read("details"), detailWords);
  if (product === null || zones === null || details === null) return null;
  if (joinable && (!open || zones.length === 0)) return null;
  const readProduct = (key: Extract<keyof ProductBody, string>) => field(product, key);
  const title = words(readProduct("title"));
  const brand = words(readProduct("brand"));
  const pack = readProduct("pack") === undefined ? "" : packWords(readProduct("pack"));
  if (title === null || pack === null) return null;
  return {
    serverTime,
    title,
    pack: states(title, pack) ? null : pack,
    brand: brand !== null && says(title, brand) ? null : brand,
    details: details.filter((one) => !says(title, one)),
    photos: photosOf(read("images"), productPhotoOf(readProduct("image"), storage, LARGE), storage),
    condition,
    desiredXof,
    creator: words(read("creator_name")),
    interested,
    offers,
    open,
    joinable,
    endsAt,
    zones,
  };
}

const COUNT = new Intl.NumberFormat("fr-FR");

/** « 46 acheteurs intéressés »: people, never pieces (T29). */
export const peopleWords = (count: number): string =>
  count === 1 ? t("wanted.peopleOne") : t("wanted.people", { count: COUNT.format(count) });

/** « 3 propositions de boutiques » */
export const offersWords = (count: number): string =>
  count === 1 ? t("wanted.offers.titleOne") : t("wanted.offers.title", { count: COUNT.format(count) });

/** « Jusqu’au 25 janvier », and its hour once that day has come: until then, a day says enough to whoever isn't asked
 * to pay (docs/plans/stage-7-web.md). */
export function untilWords({ endsAt, serverTime: now }: Pick<BuyingPlan, "endsAt" | "serverTime">): string {
  const day = formatDay(endsAt, { now });
  return t("wanted.until", { day: day === formatDay(now, { now }) ? formatDateTime(endsAt, { now }) : day });
}

/** How many of a plan's zones a page names before it counts the others: all of four, three of more (ADR-113). */
export const zonesNamed = (zones: readonly string[]): number => (zones.length > 4 ? 3 : zones.length);

/** « Gounghin, Pissy et Patte d’Oie »; past four, « Gounghin, Pissy, Patte d’Oie et 12 autres zones ». */
export function zoneWords(zones: readonly string[]): string {
  const named = zonesNamed(zones);
  if (named < zones.length)
    return t("wanted.zonesMore", { zones: zones.slice(0, named).join(", "), count: zones.length - named });
  const last = zones.at(-1) ?? "";
  return zones.length < 2 ? last : t("wanted.zones", { zones: zones.slice(0, -1).join(", "), last });
}

/** A Plan d'offre that answers the plan, with its shop: they differ here. */
export interface Offer {
  readonly shop: Plan["shop"];
  readonly plan: ShopPlan;
}

export interface Offers {
  readonly total: number;
  /** In the order the shops answered, the server's (T73). */
  readonly items: readonly Offer[];
  /** Whether there are more than these. */
  readonly more: boolean;
}

/** The offers from `listBuyingPlanProposals`' answer, or null when one of them can't be read: a list with one missing
 * would say that there's none. */
export function pickedOffers(answer: unknown, storage: string | null): Offers | null {
  const page = record(answer);
  if (page === null) return null;
  const read = (key: Extract<keyof OffersBody, string>) => field(page, key);
  const [total, serverTime] = [read("total"), read("server_time")];
  if (!isCount(total) || !isInstant(serverTime)) return null;
  const now = microseconds(serverTime);
  const items = all(read("items"), (value): Offer | null => {
    const offer = record(value);
    const shop = offer === null ? null : shopOf(field(offer, "shop" satisfies keyof OfferBody));
    const plan = pickedShopPlan(value, storage);
    return plan === null || shop === null || microseconds(plan.closesAt) <= now ? null : { shop, plan };
  });
  const more = words(read("next_cursor")) !== null;
  if (items === null || (more ? items.length === 0 || items.length >= total : items.length !== total)) return null;
  return { total, items, more };
}

/** Whether someone can take part in it now. */
const takesBuyers = ({ plan }: Offer): boolean => plan.opensAt === null && plan.closedToNew === null;

/** What's said over the offers of a plan that has closed: how many still take buyers; null where none does, as far as
 * the page knows. */
export function stillOpen({ items, more }: Offers): string | null {
  const taking = items.filter(takesBuyers).length;
  // One among those it has read isn't the only one.
  if (taking === 0 || (taking === 1 && more)) return null;
  if (taking === 1) return t("wanted.offers.stillOne");
  return t(taking === items.length && !more ? "wanted.offers.stillAll" : "wanted.offers.stillSome");
}

/** Whether the page offers « Partager »: while someone can join the plan, or buy from one of its offers. */
export const sharing = (plan: BuyingPlan, offers: Offers | null): boolean =>
  plan.joinable || (offers?.items.some(takesBuyers) ?? false);
