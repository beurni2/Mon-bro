// Catalog v2 as Espace Pro reads it, and Mes produits (M07; cat §2, §5, §12.1; T20, T54, T64, T65,
// T71; docs/plans/stage-2-app-mes-produits.md):
// - the shop types, a filter for choosing products and never a grant (T65);
// - the published catalog's variants, searched for registration (a family is never registered,
//   FQ53), with how many match and the brands among them, and one variant with the conditions a
//   branch may register it in;
// - the active branch's registrations, every page of them, and the two batch commands that register
//   products and change them, each under one key held for every retry of the same batch (T54), each
//   naming its branch in its path (T20); the server checks the caller's grant there again.
// Every answer is kept field by field as the app reads it (a whitelist, as src/api/catalog.ts
// `ownLine`): a field the server adds later stays out of the cache, and so off the phone. A
// catalog image's address is a public derivative (ADR-046), never a signed one, so it may be kept.
import { folded } from "../prefs/search.ts";
import { commandHeaders } from "./commands.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { sizeFor, WIDE_POINTS } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isBranchProductBatch,
  isBranchProductPage,
  isCatalogBrandPage,
  isCatalogEntry,
  isCatalogEntryPage,
  isShopTypeList,
  type BranchProductBatchBody,
  type BranchProductBody,
  type BranchProductPageBody,
  type BranchProductRegistrationBody,
  type CatalogBrandPageBody,
  type CatalogEntryBody,
  type CatalogEntryPageBody,
  type ShopTypeListBody,
} from "./shapes.ts";

export type Condition = "new" | "used";
export type Availability = "unknown" | "available" | "unavailable";
export type RegistrationState = "active" | "paused" | "removed";

/** One attribute an entry states, as the cards say it. */
export type OwnAttribute = {
  type: "choice" | "number" | "boolean";
  label: string;
  display: string;
  on_card: boolean;
  /** A yes-or-no attribute's value; none for the others. */
  yes?: boolean | undefined;
};

/** A catalog photo as a card shows it: one public derivative, its label and its alternative text. */
export type OwnImage = { kind: "exact" | "representative"; alt: string; url: string };

/** A variant as the app's cards show it. */
export type OwnCard = {
  id: string;
  title: string;
  attributes: OwnAttribute[];
  image?: OwnImage | undefined;
};

/** One of a variant's photos on its own page, with the copy that opens large. */
export type OwnPhoto = OwnImage & { large: string };

/** One variant read alone (F06): its card, all its photos (1 to 5, the main one first; none in a copy an older app
 * kept on the phone), and the conditions a branch may register it in. */
export type OwnVariant = OwnCard & { photos?: OwnPhoto[]; conditions: Condition[]; archived: boolean };

/** A registration, as Mes produits reads it. */
export type OwnProduct = {
  id: string;
  variant: OwnCard;
  /** Studio archived its variant: it grants nothing and can only be removed. */
  archived: boolean;
  condition: Condition;
  state: RegistrationState;
  availability: Availability;
  confirmed_at: string;
  version: number;
};

/** The side a card's photo is drawn at, in pixels on a dense screen: the smallest derivative at
 * least this wide, else the largest. */
const PHOTO_PIXELS = 320;

type Summary = {
  id: string;
  title: string;
  attributes: readonly { type: string; label: string; display: string; on_card: boolean; value?: unknown }[];
  image?:
    | { kind: "exact" | "representative"; alt_text: string; sizes: readonly { width: number; url: string }[] }
    | undefined;
};

export function ownImage(image: NonNullable<Summary["image"]>): OwnImage {
  const sizes = [...image.sizes].sort((a, b) => a.width - b.width);
  const size = sizes.find((one) => one.width >= PHOTO_PIXELS) ?? sizes.at(-1);
  return { kind: image.kind, alt: image.alt_text, url: size?.url ?? "" };
}

/** The large copy is the buyer's: as wide as a phone (T52). */
const ownPhoto = (image: NonNullable<Summary["image"]>): OwnPhoto => ({
  ...ownImage(image),
  large: sizeFor(image.sizes, WIDE_POINTS),
});

export function ownCard(summary: Summary): OwnCard {
  return {
    id: summary.id,
    title: summary.title,
    attributes: summary.attributes.map((one) => ({
      type: one.type as OwnAttribute["type"],
      label: one.label,
      display: one.display,
      on_card: one.on_card,
      ...(one.type === "boolean" ? { yes: one.value === true } : {}),
    })),
    ...(summary.image ? { image: ownImage(summary.image) } : {}),
  };
}

/** What a card says of a piece reserved or sold, beside its title: its attributes and its photo. */
export function soldCard(summary: Summary): Pick<OwnCard, "attributes"> & { image?: OwnImage } {
  const { attributes, image } = ownCard(summary);
  return { attributes, ...(image ? { image } : {}) };
}

const ownProduct = (product: BranchProductBody): OwnProduct => ({
  id: product.id,
  variant: ownCard(product.variant),
  archived: product.variant_status === "archived",
  condition: product.condition,
  state: product.state,
  availability: product.availability,
  confirmed_at: product.confirmed_at,
  version: product.version,
});

export type OwnShopType = { id: string; name: string; category_ids: string[] };

/** `GET /v1/shop-types`: public. */
export const shopTypesQuery = (send: Send) => async (): Promise<Fetched<{ items: OwnShopType[] }>> => {
  const answer: Fetched<ShopTypeListBody> = await fetched(
    send,
    { method: "GET", path: "/v1/shop-types" },
    isShopTypeList,
  );
  return {
    data: {
      items: answer.data.items.map((type) => ({ id: type.id, name: type.name, category_ids: [...type.category_ids] })),
    },
    at: answer.at,
  };
};

/** What a search of the catalog sends (F05): its words and filters, never a family. */
export type EntryFilters = {
  q?: string | undefined;
  category_id?: string | undefined;
  shop_type_id?: string | undefined;
  brand?: string | undefined;
};

/** Results per page (F05 draws four; a phone shows a few at a time). */
export const ENTRIES_PER_PAGE = 10;

/** `GET /v1/catalog/entries`, variants only (FQ53): one page from its cursor, and how many entries
 * match, counted at this read. */
export const entriesQuery =
  (send: Send, filters: EntryFilters, cursor: string | null) =>
  async (): Promise<Fetched<{ items: OwnCard[]; next: string | null; total: number }>> => {
    const query: Record<string, string | number> = { kind: "variant", limit: ENTRIES_PER_PAGE };
    for (const [name, value] of Object.entries(filters)) if (value) query[name] = value;
    if (cursor) query.cursor = cursor;
    const answer: Fetched<CatalogEntryPageBody> = await fetched(
      send,
      { method: "GET", path: "/v1/catalog/entries", query },
      isCatalogEntryPage,
    );
    return {
      data: {
        items: answer.data.items.flatMap((entry) => (entry.kind === "variant" ? [ownCard(entry)] : [])),
        next: answer.data.next_cursor ?? null,
        total: answer.data.total,
      },
      at: answer.at,
    };
  };

/** The pages of F05's search for `total` entries, at least the page reached, and one more while
 * there's a next page: the count is read with each page, so it may move by a few while someone
 * pages (the contract's `total`). */
export const pagesOf = (total: number, page: number, more: boolean): number =>
  Math.max(page + (more ? 1 : 0), Math.ceil(total / ENTRIES_PER_PAGE), 1);

/** The most pages of brands read for one search, a hundred brands a page: a catalog with more
 * lists its first 300 by name (`complete` false), and a brand chosen is then kept as it is. */
const MOST_BRAND_PAGES = 3;

/** The longest brand `searchCatalog`'s `brand` filter takes. */
const BRAND_LONGEST = 60;

/** Two spellings of one brand: the contract treats brands alike whatever their accents and case. */
export const sameBrand = (a: string, b: string): boolean => folded(a) === folded(b);

/** `GET /v1/catalog/brands`: the brands of the published variants the search's words and filters
 * match, by name (F05's "Marque"; its `brand` filter takes the name), each spelling once, leaving
 * out a name the filter couldn't take (empty, or past 60 characters). `complete`: every page was
 * read. Public, like the search. */
export const brandsQuery =
  (send: Send, filters: Omit<EntryFilters, "brand">) =>
  async (): Promise<Fetched<{ items: string[]; complete: boolean }>> => {
    const items: string[] = [];
    let cursor: string | undefined;
    let at: string | null = null;
    for (let page = 0; page < MOST_BRAND_PAGES; page += 1) {
      const query: Record<string, string | number> = { limit: 100 };
      for (const [name, value] of Object.entries(filters)) if (value) query[name] = value;
      if (cursor) query.cursor = cursor;
      const answer: Fetched<CatalogBrandPageBody> = await fetched(
        send,
        { method: "GET", path: "/v1/catalog/brands", query },
        isCatalogBrandPage,
      );
      at ??= answer.at;
      for (const { name } of answer.data.items)
        if (name.trim() !== "" && name.length <= BRAND_LONGEST && !items.some((one) => sameBrand(one, name)))
          items.push(name);
      cursor = answer.data.next_cursor;
      if (!cursor) break;
    }
    return { data: { items, complete: cursor === undefined }, at };
  };

/** `GET /v1/catalog/entries/{id}`: one variant (a family answers as unavailable here: it is never
 * registered). */
export const variantEntryQuery = (send: Send, entryId: string) => async (): Promise<Fetched<OwnVariant>> => {
  const answer: Fetched<CatalogEntryBody> = await fetched(
    send,
    { method: "GET", path: "/v1/catalog/entries/{entry_id}", params: { entry_id: entryId } },
    isCatalogEntry,
  );
  const entry = answer.data;
  if (entry.kind !== "variant" || entry.id !== entryId) throw new FailureError({ kind: "unavailable" });
  return {
    data: {
      ...ownCard(entry),
      photos: (entry.images ?? (entry.image ? [entry.image] : [])).map(ownPhoto),
      conditions: [...entry.conditions],
      archived: entry.status === "archived",
    },
    at: answer.at,
  };
};

/** The most a branch's list is read in one go: a pilot shop registers far fewer. */
const MOST_PAGES = 10;

/** `GET /v1/branches/{id}/products`: every page of the branch's registrations, in the server's
 * order (by the variant's title, then condition, then id). */
export const productsQuery = (send: Send, branchId: string) => async (): Promise<Fetched<{ items: OwnProduct[] }>> => {
  const items: OwnProduct[] = [];
  let cursor: string | undefined;
  let at: string | null = null;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<BranchProductPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/products",
        params: { branch_id: branchId },
        query: { limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isBranchProductPage,
    );
    // Another branch's registration in this branch's list is taken as no answer (T20).
    if (answer.data.items.some((one) => one.branch.id !== branchId)) throw new FailureError({ kind: "unavailable" });
    at ??= answer.at;
    items.push(...answer.data.items.map(ownProduct));
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  return { data: { items }, at };
};

/** One row of a batch's answer, in the order sent (cat §12.1). */
export type OwnResult =
  | { outcome: "registered" | "changed" | "unchanged"; product: OwnProduct }
  | {
      outcome: "rejected";
      reason: string;
      variant_id?: string | undefined;
      registration_id?: string | undefined;
    };

export type OwnBatch = { results: OwnResult[]; server_time: string };

/** A batch's answer, which must be the branch's own: an answer naming another branch, or a
 * registration of another, is taken as no answer (T20), so nothing reads as done. */
function ownBatch(batch: BranchProductBatchBody, branchId: string): OwnBatch {
  const elsewhere = batch.results.some(
    (result) => result.outcome !== "rejected" && result.registration.branch.id !== branchId,
  );
  if (batch.branch.id !== branchId || elsewhere) throw new FailureError({ kind: "unavailable" });
  return {
    results: batch.results.map((result): OwnResult => {
      if (result.outcome === "rejected")
        return {
          outcome: "rejected",
          reason: result.reason,
          ...(result.variant_id === undefined ? {} : { variant_id: result.variant_id }),
          ...(result.registration_id === undefined ? {} : { registration_id: result.registration_id }),
        };
      return { outcome: result.outcome, product: ownProduct(result.registration) };
    }),
    server_time: batch.server_time,
  };
}

/** One row a registration sends: the variant, its condition, and what the branch says of its stock
 * when it says something (F06); left out, it's unknown (cat §5.1). */
export type Selection = { variant_id: string; condition: Condition; availability?: Availability };

/** `POST /v1/branches/{id}/products`, idempotent: the products the branch sells, explicitly. */
export async function registerProducts(
  send: Send,
  branchId: string,
  key: string,
  selections: readonly Selection[],
): Promise<Fetched<OwnBatch>> {
  const body = { selections: [...selections], confirmed: true } satisfies BranchProductRegistrationBody;
  const answer: Fetched<BranchProductBatchBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/products",
      params: { branch_id: branchId },
      body,
      headers: commandHeaders(key),
    },
    isBranchProductBatch,
  );
  return { data: ownBatch(answer.data, branchId), at: answer.at };
}

export type Change =
  | { action: "pause" | "resume" | "confirm" | "remove"; registration_id: string; expected_version: number }
  | { action: "set_availability"; registration_id: string; expected_version: number; availability: Availability };

/** `POST /v1/branches/{id}/product-changes`, idempotent: pause, resume, re-confirm, availability or
 * removal, each with the version read. */
export async function changeProducts(
  send: Send,
  branchId: string,
  key: string,
  changes: readonly Change[],
): Promise<Fetched<OwnBatch>> {
  const answer: Fetched<BranchProductBatchBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/product-changes",
      params: { branch_id: branchId },
      body: { changes, confirmed: true },
      headers: commandHeaders(key),
    },
    isBranchProductBatch,
  );
  return { data: ownBatch(answer.data, branchId), at: answer.at };
}
