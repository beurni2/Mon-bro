// Catalog v2 as Espace Pro reads it, and Mes produits (M07; cat §2, §5, §12.1; T20, T54, T64, T65, T71; ADR-089;
// docs/plans/stage-6-app-listing.md):
// - the published catalog's variants, looked through by the shop's words (a family is never registered, FQ53), and one
//   variant with the conditions a branch may register it in;
// - the active branch's products, every page of them, each with its price and how many are left (ADR-090), and one of
//   them for its own page;
// - what lists a product or changes it, its price and its count with it, in one save, and what pauses it or takes it
//   away: each under one key held for every retry of the same send (T54), each naming its branch in its path (T20); the
//   server checks the caller's grant there again.
// Every answer is kept field by field as the app reads it (a whitelist, as src/api/catalog.ts `ownLine`): a field the
// server adds later stays out of the cache, and so off the phone. A catalog image's address is a public derivative
// (ADR-046), never a signed one, so it may be kept.
import { commandHeaders } from "./commands.ts";
import { priceSaid, type HiddenReason, type PriceSaid } from "./priceSaid.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import { CARD_POINTS, shapeOf, SHARP, sizeFor, WIDE_POINTS } from "./requests.ts";
import type { Send } from "./session.ts";
import {
  isBranchListedProductPage,
  isBranchProductBatch,
  isBranchProductSaved,
  isBranchProductSheet,
  isCatalogEntry,
  isCatalogEntryPage,
  type BranchListedProductPageBody,
  type BranchProductBatchBody,
  type BranchProductBody,
  type BranchProductSaveBody,
  type BranchProductSavedBody,
  type BranchProductSheetBody,
  type CatalogEntryBody,
  type CatalogEntryPageBody,
  type OwnDetailsBody,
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
export type OwnImage = {
  kind: "exact" | "representative";
  alt: string;
  url: string;
  /** How wide the picture is for its height; none while the server doesn't say. */
  shape?: number | undefined;
};

/** A variant as the app's cards show it. */
export type OwnCard = {
  id: string;
  title: string;
  attributes: OwnAttribute[];
  image?: OwnImage | undefined;
  /** In the search: the kind of product it is (« Savon »), which a shop's words may name in place of a brand. */
  family?: string;
};

/** One of a variant's photos on its own page, with the copy across the page (none in a copy an older app kept on the
 * phone) and the one that opens large. */
export type OwnPhoto = OwnImage & { card?: string | undefined; large: string };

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
  /** The shop's public price of it, for whoever may give one; the server's reason when buyers don't see it. */
  price?: PriceSaid;
  /** How many the branch has, once counted. */
  stock?: OwnStock;
};

/** The units counted. `reserved`: those promised to buyers, by a reservation or a Plan d'offre; `missing`: how many of
 * them the branch no longer has, only above zero. */
export type OwnStock = { version: number; onHand: number; reserved: number; missing?: number };

/** The side a card's photo is drawn at, in pixels on a dense screen: the smallest derivative at
 * least this wide, else the largest. */
const PHOTO_PIXELS = 320;

type Summary = {
  id: string;
  title: string;
  attributes: readonly { type: string; label: string; display: string; on_card: boolean; value?: unknown }[];
  image?:
    | {
        kind: "exact" | "representative";
        alt_text: string;
        width?: number | undefined;
        height?: number | undefined;
        sizes: readonly { width: number; url: string }[];
      }
    | undefined;
};

export function ownImage(image: NonNullable<Summary["image"]>): OwnImage {
  const sizes = [...image.sizes].sort((a, b) => a.width - b.width);
  const size = sizes.find((one) => one.width >= PHOTO_PIXELS) ?? sizes.at(-1);
  return { kind: image.kind, alt: image.alt_text, url: size?.url ?? "", ...shapeOf(image) };
}

/** Those two copies are the buyer's (T52). */
const ownPhoto = (image: NonNullable<Summary["image"]>): OwnPhoto => ({
  ...ownImage(image),
  card: sizeFor(image.sizes, CARD_POINTS, SHARP),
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

type StockBody = NonNullable<BranchListedProductPageBody["items"][number]["stock"]>;
const ownStock = ({ version, counts }: StockBody): OwnStock => ({
  version,
  onHand: counts.on_hand,
  reserved: counts.reserved + counts.pooled,
  ...(counts.uncovered ? { missing: counts.uncovered } : {}),
});
type PriceAndStock = Pick<BranchListedProductPageBody["items"][number], "price" | "stock">;
const priceAndStock = ({ price, stock }: PriceAndStock) => ({
  ...(price === undefined ? {} : { price: priceSaid(price) }),
  ...(stock === undefined ? {} : { stock: ownStock(stock) }),
});
const listedProduct = (product: BranchListedProductPageBody["items"][number]): OwnProduct => ({
  ...ownProduct(product),
  ...priceAndStock(product),
});

/** Results read at a time: a phone shows a few. */
const ENTRIES_PER_PAGE = 10;

/** `GET /v1/catalog/entries`, variants only (FQ53): those the words match, all of them by name with none, from a cursor. */
export const entriesQuery =
  (send: Send, words: string, cursor: string | null) =>
  async (): Promise<Fetched<{ items: OwnCard[]; next: string | null }>> => {
    const answer: Fetched<CatalogEntryPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/catalog/entries",
        query: {
          kind: "variant",
          limit: ENTRIES_PER_PAGE,
          ...(words === "" ? {} : { q: words }),
          ...(cursor === null ? {} : { cursor }),
        },
      },
      isCatalogEntryPage,
    );
    return {
      data: {
        items: answer.data.items.flatMap((entry) =>
          entry.kind === "variant" ? [{ ...ownCard(entry), family: entry.family.title }] : [],
        ),
        next: answer.data.next_cursor ?? null,
      },
      at: answer.at,
    };
  };

type VariantBody = Extract<CatalogEntryBody, { kind: "variant" }>;
const ownVariant = (entry: VariantBody): OwnVariant => ({
  ...ownCard(entry),
  photos: (entry.images ?? (entry.image ? [entry.image] : [])).map(ownPhoto),
  conditions: [...entry.conditions],
  archived: entry.status === "archived",
});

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
  return { data: ownVariant(entry), at: answer.at };
};

/** The most a branch's list is read in one go: a pilot shop registers far fewer. */
const MOST_PAGES = 10;

export type OwnProducts = {
  items: OwnProduct[];
  /** None of the branch's prices reaches buyers now. */
  hidden?: HiddenReason;
  /** The server's time of the answer (T1): a price's end is counted from it. */
  serverTime?: string;
};

/** `GET /v1/branches/{id}/products`: every page of the branch's registrations, in the server's order (by the variant's
 * title, then condition, then id). The list's time and whether its prices reach buyers are its first page's. */
export const productsQuery = (send: Send, branchId: string) => async (): Promise<Fetched<OwnProducts>> => {
  const items: OwnProduct[] = [];
  let first: Fetched<BranchListedProductPageBody> | null = null;
  let cursor: string | undefined;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const answer: Fetched<BranchListedProductPageBody> = await fetched(
      send,
      {
        method: "GET",
        path: "/v1/branches/{branch_id}/products",
        params: { branch_id: branchId },
        query: { limit: 100, ...(cursor ? { cursor } : {}) },
      },
      isBranchListedProductPage,
    );
    // Another branch's registration in this branch's list is taken as no answer (T20).
    if (answer.data.items.some((one) => one.branch.id !== branchId)) throw new FailureError({ kind: "unavailable" });
    first ??= answer;
    items.push(...answer.data.items.map(listedProduct));
    cursor = answer.data.next_cursor;
    if (!cursor) break;
  }
  const { prices_hidden_reason: hidden, server_time: serverTime } = first?.data ?? {};
  return {
    data: {
      items,
      ...(hidden === undefined ? {} : { hidden }),
      ...(serverTime === undefined ? {} : { serverTime }),
    },
    at: first?.at ?? null,
  };
};

/** The shop's own details on its product (ADR-092): `voice` by its recording, which a save sends back to keep it. Once
 * Mon Bro took them off (`takenOffAt`), nothing of them is shown or kept. */
export type OwnDetails = {
  id: string;
  note?: string;
  voice?: { recordingId: string; seconds: number };
  takenOffAt?: string;
};

const ownDetails = (said: OwnDetailsBody): OwnDetails => ({
  id: said.id,
  ...(said.note === undefined ? {} : { note: said.note }),
  ...(said.voice === undefined ? {} : { voice: { recordingId: said.voice.recording_id, seconds: said.voice.seconds } }),
  ...(said.taken_off_at === undefined ? {} : { takenOffAt: said.taken_off_at }),
});

/** A product in one condition at the branch, as its own page shows it, with every version a save sends back. */
export type OwnSheetLine = {
  condition: Condition;
  /** None: the branch doesn't sell it so. */
  registration?: { id: string; version: number; state: "active" | "paused"; availability: Availability };
  /** There exactly when the person may give one. */
  price?: PriceSaid;
  stock?: OwnStock;
  /** Why it can't have a price at all, said to whoever gives prices. */
  noPrice?: "used" | "not_exact" | "stopped";
  /** What the shop tells the buyers about it (ADR-092). */
  details?: OwnDetails;
};
export type OwnSheet = {
  variant: OwnVariant;
  lines: OwnSheetLine[];
  hidden?: HiddenReason;
  serverTime: string;
};

/** `GET /v1/branches/{id}/products/{variant_id}`: one product for its page, or null for one the catalog doesn't have
 * (whether the branch is still this account's is asked with its list, src/api/cache.ts). */
export const branchProductQuery =
  (send: Send, branchId: string, variantId: string) => async (): Promise<Fetched<OwnSheet | null>> => {
    let answer: Fetched<BranchProductSheetBody>;
    try {
      answer = await fetched(
        send,
        {
          method: "GET",
          path: "/v1/branches/{branch_id}/products/{variant_id}",
          params: { branch_id: branchId, variant_id: variantId },
        },
        isBranchProductSheet,
      );
    } catch (error) {
      if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
      throw error;
    }
    const { branch, variant, lines, prices_hidden_reason: hidden, server_time } = answer.data;
    // Another branch's product, or another product, is taken as no answer (T20).
    if (branch.id !== branchId || variant.id !== variantId) throw new FailureError({ kind: "unavailable" });
    return {
      data: {
        variant: ownVariant(variant),
        lines: lines.map((line) => ({
          condition: line.condition,
          ...(line.registration === undefined
            ? {}
            : {
                registration: {
                  id: line.registration.id,
                  version: line.registration.version,
                  state: line.registration.state,
                  availability: line.registration.availability,
                },
              }),
          ...priceAndStock(line),
          ...(line.no_price_reason === undefined ? {} : { noPrice: line.no_price_reason }),
          ...(line.details === undefined ? {} : { details: ownDetails(line.details) }),
        })),
        ...(hidden === undefined ? {} : { hidden }),
        serverTime: server_time,
      },
      at: answer.at,
    };
  };

export type ProductSave = BranchProductSaveBody;

/** `POST /v1/branches/{id}/product-saves`, idempotent: the branch sells this product in this condition, with its price
 * and how many it has when they're said (ADR-090). The answer must be about that product, there (T20). */
export async function saveProduct(
  send: Send,
  branchId: string,
  key: string,
  body: ProductSave,
): Promise<Fetched<OwnProduct>> {
  const answer: Fetched<BranchProductSavedBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/product-saves",
      params: { branch_id: branchId },
      body,
      headers: commandHeaders(key),
    },
    isBranchProductSaved,
  );
  const { product } = answer.data;
  if (product.branch.id !== branchId || product.variant.id !== body.variant_id || product.condition !== body.condition)
    throw new FailureError({ kind: "unavailable" });
  return { data: listedProduct(product), at: answer.at };
}

/** What pauses a registration, resumes it or takes it away, at the version read. */
export type Change = {
  action: "pause" | "resume" | "remove";
  registration_id: string;
  expected_version: number;
};

/** `POST /v1/branches/{id}/product-changes`, idempotent: the product as it is after the change, or null when it had
 * changed meanwhile, and nothing was done. An answer naming another branch or another registration is taken as no answer
 * (T20), so nothing reads as done. */
export async function changeProduct(
  send: Send,
  branchId: string,
  key: string,
  change: Change,
): Promise<Fetched<OwnProduct | null>> {
  const answer: Fetched<BranchProductBatchBody> = await fetched(
    send,
    {
      method: "POST",
      path: "/v1/branches/{branch_id}/product-changes",
      params: { branch_id: branchId },
      body: { changes: [change], confirmed: true },
      headers: commandHeaders(key),
    },
    isBranchProductBatch,
  );
  const result = answer.data.results[0];
  if (answer.data.branch.id !== branchId || result === undefined) throw new FailureError({ kind: "unavailable" });
  if (result.outcome === "rejected") return { data: null, at: answer.at };
  if (result.registration.branch.id !== branchId || result.registration.id !== change.registration_id)
    throw new FailureError({ kind: "unavailable" });
  return { data: ownProduct(result.registration), at: answer.at };
}
