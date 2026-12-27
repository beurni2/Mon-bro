// Boutiques (studio §7.1, §7.3; spec §18, §21, §32; T6, T7, T13), the parts that are rules rather than
// layout: the list's search and choices, their address and the API's; a shop's address, and that of
// one of its boutiques' products, which carry where the list was; where a shop's boutiques are, each
// under its own name; and the public page's address. The pages are app/(studio)/boutiques/;
// src/shops.test.ts tests these.
import type { BranchProductPageBody, LocalityListBody, ShopBody, ShopPageBody } from "./api.ts";
import { idOf } from "./catalog.ts";
import { wordsOf } from "./entries.ts";
import { t } from "./page-strings.ts";
import { cursorOf, joined } from "./submissions.ts";
import { foldPhrase } from "./term-form.ts";
import { statusOf, type VerificationStatus } from "./verification.ts";

export type Shop = ShopBody;
export type ShopSummary = ShopPageBody["items"][number];
export type ShopBranch = ShopBody["branches"][number];
export type TeamMember = ShopBranch["team"][number];
export type Registration = BranchProductPageBody["items"][number];
export type RegistrationState = Registration["state"];

/** The most characters the contract takes in a search. */
export const QUERY_MAX = 80;

/** Where a boutique is looked for: one zone, or a whole locality. */
export type Where = { readonly kind: "locality" | "zone"; readonly id: string };

/** The list's search, its choices and its page. */
export interface ShopPlace {
  /** Words of the shop's or a boutique's name, or a whole id. */
  readonly q: string | null;
  readonly status: VerificationStatus | null;
  readonly where: Where | null;
  readonly cursor: string | null;
}

export const EVERY_SHOP: ShopPlace = { q: null, status: null, where: null, cursor: null };

/** A locality's value in the address, apart from a zone's, which is its id. */
const LOCALITY = "localite.";

/** A place as the filter's choice and the address name it. */
export const whereValue = (where: Where | null): string =>
  where === null ? "" : where.kind === "locality" ? `${LOCALITY}${where.id}` : where.id;

function whereOf(value: unknown): Where | null {
  if (typeof value !== "string") return null;
  const kind = value.startsWith(LOCALITY) ? "locality" : "zone";
  const id = idOf(kind === "locality" ? value.slice(LOCALITY.length) : value);
  return id === null ? null : { kind, id };
}

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** The list's search, choices and page from an address (`?q=&statut=&zone=&curseur=`): its own, or a
 * shop's, which carries them for the way back (src/areas.ts `keeps`). Anything else is left out. */
export function placeInShops(params: Params): ShopPlace {
  return {
    q: wordsOf(params["q"])?.slice(0, QUERY_MAX).trim() ?? null,
    status: statusOf(params["statut"]),
    where: whereOf(params["zone"]),
    cursor: cursorOf(params["curseur"]),
  };
}

/** True when something is searched for or chosen. */
export const isFiltered = ({ q, status, where }: ShopPlace): boolean => q !== null || status !== null || where !== null;

const said = ({ q, status, where, cursor }: ShopPlace) =>
  [
    ["q", q],
    ["statut", status],
    ["zone", where === null ? null : whereValue(where)],
    ["curseur", cursor],
  ] as const;

/** The list's address for its search, its choices and a page. */
export const shopsHref = (at: ShopPlace): string => joined("/boutiques", said(at));

/** The API's path for a page of the list: listStudioShops. */
export const shopsPath = ({ q, status, where, cursor }: ShopPlace): string =>
  joined("/v1/studio/shops", [
    ["q", q],
    ["status", status],
    ["locality_id", where?.kind === "locality" ? where.id : null],
    ["zone_id", where?.kind === "zone" ? where.id : null],
    ["cursor", cursor],
  ]);

const shopPath = (id: string) => `/boutiques/${encodeURIComponent(id)}`;

/** A shop's address, with where the list was. */
export const shopHref = (id: string, at: ShopPlace): string => joined(shopPath(id), said(at));

/** The zones and localities the list is filtered by: every place under its locality, as the API lists
 * them. */
export function placeChoices(places: LocalityListBody): readonly { readonly value: string; readonly label: string }[] {
  return places.items.flatMap((locality) => [
    {
      value: whereValue({ kind: "locality", id: locality.id }),
      label: t("shops.list.locality", { name: locality.name }),
    },
    ...locality.zones.map((zone) => ({ value: zone.id, label: `\u2003${zone.name}` })),
  ]);
}

/** A boutique with its zone, as buyers read it: "Maison Awa · Gounghin". */
export const branchName = (branch: { readonly name: string; readonly zone: { readonly name: string } }): string =>
  t("verification.dossier.branch", { name: branch.name, zone: branch.zone.name });

/** The most boutiques a line of the list names. */
const NAMED = 3;

/** Whether a name is what was searched for: every word starts one of the name's, a number only as the
 * whole number, as the API reads them (`app.starts_a_word`). */
function isNamed(name: string, q: string): boolean {
  const words = foldPhrase(name).split(" ");
  const starts = (word: string, start: string) =>
    word.startsWith(start) && !(/^\d+$/u.test(start) && /^\d/u.test(word.slice(start.length)));
  return foldPhrase(q)
    .split(" ")
    .every((start) => words.some((word) => starts(word, start)));
}

type BranchFound = ShopSummary["branches"][number];

const isSought = (branch: BranchFound, q: string) => branch.id === q || isNamed(branch.name, q);

/** What a search for a switch's scope proposes of a shop it found: the one boutique that was named, when
 * the shop itself wasn't, else the whole shop (S14). */
export function placeFound(shop: Pick<ShopSummary, "id" | "business_name" | "branches">, q: string): string {
  const [branch, ...others] = isNamed(shop.business_name, q) ? [] : shop.branches.filter((one) => isSought(one, q));
  return branch === undefined || others.length > 0 ? `merchant:${shop.id}` : `branch:${branch.id}`;
}

/** Where a shop's boutiques are, a line each: the zone alone when the one there is has the shop's
 * name, else the boutique with its zone, so no zone is taken for another's (studio §7.1). When there
 * are too many to name, those the list was searched for, by name or by zone, come first. */
export function branchLines({ business_name: business, branches }: ShopSummary, at: ShopPlace): readonly string[] {
  const [first, ...others] = branches;
  if (first === undefined) return [t("shops.list.noBranch")];
  if (others.length === 0 && first.name === business) return [first.zone.name];
  if (branches.length <= NAMED + 1) return branches.map(branchName);
  const found = (branch: BranchFound) =>
    Number(branch.zone.id === at.where?.id) + Number(at.q !== null && isSought(branch, at.q));
  const named = [...branches]
    .sort((a, b) => found(b) - found(a))
    .slice(0, NAMED)
    .map(branchName);
  return [...named, t("shops.list.more", { count: branches.length - NAMED })];
}

const LIST = new Intl.ListFormat("fr-FR", { style: "long", type: "conjunction" });

/** How many products a boutique registers: "14 actifs, 2 en pause"; null when it registers none. */
export function productsLine({ active, paused }: ShopBranch["products"]): string | null {
  const parts = [
    ...(active === 0 ? [] : [t(active === 1 ? "shops.page.activeOne" : "shops.page.activeMany", { count: active })]),
    ...(paused === 0 ? [] : [t("shops.page.paused", { count: paused })]),
  ];
  return parts.length === 0 ? null : parts.join(", ");
}

/** What a member of the team may do at the boutique, as the API resolves it from the role: "Répondre
 * aux recherches et confirmer les Prix du Jour". */
export function accessLine({ capabilities }: TeamMember): string {
  return LIST.format(
    capabilities.map((capability, index) => {
      const words = t(`shops.page.capability.${capability}`);
      return index === 0 ? words : words.charAt(0).toLowerCase() + words.slice(1);
    }),
  );
}

/** The states of a registered product, in the order the filter offers them. */
export const REGISTRATIONS: readonly RegistrationState[] = ["active", "paused", "removed"];

/** The products' choice and page. Their address carries the list of shops' own too, so they have names
 * of their own there (`?etat=&page=`). */
export interface ProductPlace {
  readonly state: RegistrationState | null;
  readonly cursor: string | null;
}

export const EVERY_PRODUCT: ProductPlace = { state: null, cursor: null };

export function placeInProducts(params: Params): ProductPlace {
  return {
    state: REGISTRATIONS.find((state) => state === params["etat"]) ?? null,
    cursor: cursorOf(params["page"]),
  };
}

/** The address of a boutique's products, with their choice and page and where the list of shops was. */
export const productsHref = (shop: string, branch: string, products: ProductPlace, at: ShopPlace): string =>
  joined(`${shopPath(shop)}/produits/${encodeURIComponent(branch)}`, [
    ...said(at),
    ["etat", products.state],
    ["page", products.cursor],
  ]);

/** The API's path for a page of a boutique's products: listStudioBranchProducts. */
export const productsPath = (branch: string, { state, cursor }: ProductPlace): string =>
  joined(`/v1/studio/branches/${encodeURIComponent(branch)}/products`, [
    ["state", state],
    ["cursor", cursor],
  ]);

/** A boutique's public page on the site, once guests can open it; null when they can't, or when Studio
 * doesn't know the site's address. */
export function publicPage(site: string | null, branch: ShopBranch): string | null {
  const { published, public_id: id } = branch;
  return site === null || !published || id === undefined ? null : `${site}/boutique/${encodeURIComponent(id)}`;
}
