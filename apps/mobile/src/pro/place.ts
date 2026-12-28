// Which of a business's shops it is, beside the business's name, on every page of Espace Pro and above what changes stock
// or hands goods over (T20). Its zone says it, « Maison Awa · Gounghin », unless another of the business's shops is in that
// zone too: then its own name does, without the business's in front of it, « Maison Awa · Marché ».
import type { ProBody } from "../api/shapes.ts";

export type Shop = ProBody["branches"][number]["branch"];

const plain = (text: string) => text.trim().toLocaleLowerCase("fr");

/** Whether `name` is already one of the business's other shops' in the same zone: nothing would tell the two apart. */
export const isTaken = (
  name: string,
  shop: { id?: string; merchantId: string; zoneId: string },
  shops: readonly Shop[],
) =>
  shops.some(
    (one) =>
      one.id !== shop.id &&
      one.merchant_id === shop.merchantId &&
      one.zone.id === shop.zoneId &&
      plain(one.name) === plain(name),
  );

/** The shops this person knows of: those where they work and those they're invited to. */
const shopsOf = (pro: ProBody | null | undefined): Shop[] =>
  pro ? [...pro.branches, ...pro.invitations].map((one) => one.branch) : [];

/** Those whose names are taken: one that Mon Bro refused may be added again as it was (FQ146). */
export const standingShops = (pro: ProBody | null | undefined): Shop[] =>
  shopsOf(pro && { ...pro, branches: pro.branches.filter((one) => one.check_state !== "rejected") });

/** What says which shop `shop` is among `pro`'s. */
export function shopPlace(shop: Shop, pro: ProBody | null | undefined): string {
  const shared = shopsOf(pro).some(
    (one) => one.id !== shop.id && one.merchant_id === shop.merchant_id && one.zone.id === shop.zone.id,
  );
  if (!shared) return shop.zone.name;
  const merchants = pro ? [...pro.merchants, ...pro.invitations.map((one) => one.merchant)] : [];
  const business = plain(merchants.find((one) => one.id === shop.merchant_id)?.business_name ?? "");
  const name = shop.name.trim();
  const rest = name.slice(business.length);
  // The business's name as whole words: « Awa » isn't the start of « Awadi ».
  const own =
    business !== "" && plain(name).startsWith(business) && !/^[\p{L}\p{N}]/u.test(rest)
      ? rest.replace(/^[\s·–—,:-]+/u, "")
      : name;
  return own === "" ? shop.zone.name : own;
}
