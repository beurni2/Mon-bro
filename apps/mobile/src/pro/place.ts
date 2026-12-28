// Which of a business's shops it is, beside the business's name, on every page of Espace Pro and above what changes stock
// or hands goods over (T20). Its zone says it, « Maison Awa · Gounghin », unless another of the business's shops is in that
// zone too: then its own name does, without the business's in front of it, « Maison Awa · Marché ».
import type { ProBody } from "../api/shapes.ts";

export type Shop = ProBody["branches"][number]["branch"];
type Zone = Pick<Shop["zone"], "id" | "name">;

const clean = (text: string) => text.normalize("NFC").trim().replace(/\s+/gu, " ");
/** As two names are compared: capitals, spaces and how an accent is written don't tell them apart. */
const plain = (text: string) => clean(text).toLocaleLowerCase("fr");

/** What stands between a business's name and what its shop adds to it. */
const BETWEEN = /^\s*[·–—,:/|-]+\s*|^\s+(?=[\p{L}\p{N}(])/u;

/** What a shop's name adds to its business's, « Marché » for « Maison Awa · Marché », or its whole name; its zone when it
 * adds nothing. */
function labelOf(name: string, business: string, zone: Zone): string {
  const whole = clean(name);
  const start = clean(business);
  if (start === "" || !plain(whole).startsWith(plain(start))) return whole === "" ? zone.name : whole;
  const rest = whole.slice(start.length);
  if (rest === "") return zone.name;
  // Whole words only: « Awa » isn't the start of « Awadi », and « Maison Awa & Fils » is a name of its own.
  const added = rest.replace(BETWEEN, "");
  return added === rest ? whole : added === "" ? zone.name : added;
}

/** Whether a page would name `name` as it already names another of the business's shops in the same zone. */
export const isTaken = (
  name: string,
  shop: { id?: string; merchantId: string; zone: Zone; business: string },
  shops: readonly Shop[],
) =>
  shops.some(
    (one) =>
      one.id !== shop.id &&
      one.merchant_id === shop.merchantId &&
      one.zone.id === shop.zone.id &&
      plain(labelOf(one.name, shop.business, shop.zone)) === plain(labelOf(name, shop.business, shop.zone)),
  );

/** The shops this person knows of: those where they work and those they're invited to. */
const shopsOf = (pro: ProBody | null | undefined): Shop[] =>
  pro ? [...pro.branches, ...pro.invitations].map((one) => one.branch) : [];

/** Those whose names are taken: one that Mon Bro refused may be added again as it was (FQ146). */
export const standingShops = (pro: ProBody | null | undefined): Shop[] =>
  shopsOf(pro && { ...pro, branches: pro.branches.filter((one) => one.check_state !== "rejected") });

/** What says which shop `shop` is among `pro`'s. */
export function shopPlace(shop: Shop, pro: ProBody | null | undefined): string {
  const others = shopsOf(pro).filter(
    (one) => one.id !== shop.id && one.merchant_id === shop.merchant_id && one.zone.id === shop.zone.id,
  );
  if (others.length === 0) return shop.zone.name;
  const merchants = pro ? [...pro.merchants, ...pro.invitations.map((one) => one.merchant)] : [];
  const business = merchants.find((one) => one.id === shop.merchant_id)?.business_name ?? "";
  const label = labelOf(shop.name, business, shop.zone);
  // Named before a second name like it was refused: their whole names tell them apart, when they differ.
  const alike = others.some(
    (one) => plain(labelOf(one.name, business, one.zone)) === plain(label) && plain(one.name) !== plain(shop.name),
  );
  return alike ? clean(shop.name) : label;
}

/** The same in a sentence after « à » or « pour »: « Gounghin », or « Gounghin (Marché) » beside another shop there. */
export function shopIn(shop: Shop, pro: ProBody | null | undefined): string {
  const label = shopPlace(shop, pro);
  return label === shop.zone.name ? label : `${shop.zone.name} (${label.replace(/^\((.*)\)$/u, "$1")})`;
}
