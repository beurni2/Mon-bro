// Trouve-moi ça's reads for choosing what to ask for (B05; ai §7.1, §7.3; cat §2.2, §7;
// docs/plans/stage-2-app-requests.md, part 4a): the published catalog searched by the buyer's
// words, a family read with its models, and how many branches in the buyer's zones registered each
// entry. Every answer is checked against the contract's shape (src/api/shapes.ts) and kept in memory
// only: a search is the buyer's own words, and a count is of the moment (src/api/keys.ts).
// The results are catalog entries alone, never a quote, a plan, a shop or a price (T66, FQ52), and
// a count names no branch (T73).
// Part 4b adds the composer's reads (B06): the entry the draft names, read again with its typed
// values, and its category's schema.
import { PixelRatio } from "react-native";

import type { ComposeProduct, SchemaAttribute, Stated } from "../requests/terms.ts";
import { FailureError, fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isCatalogCounts,
  isCatalogEntry,
  isCatalogEntryPage,
  isCategorySchema,
  type CatalogCountsBody,
  type CatalogCountsRequestBody,
  type CatalogEntryBody,
  type CatalogEntryPageBody,
} from "./shapes.ts";

/** One attribute an entry states, as B05's cards say it. */
export type BuyerAttribute = {
  key: string;
  label: string;
  display: string;
  onCard: boolean;
  /** A yes-or-no attribute's value; none for the others. */
  yes?: boolean | undefined;
};

/** A catalog photo as the app draws it: its kind and alternative text, and one of its copies for each size it's drawn
 * at (T52: a phone never fetches many more pixels than it draws). */
export type BuyerImage = {
  kind: "exact" | "representative";
  alt: string;
  /** Before a line's words, over a price of the day, across a card, and opened large. */
  thumb: string;
  /** None in a copy an older app kept on the phone. */
  tile?: string | undefined;
  card: string;
  wide: string;
  /** How wide the picture is for its height; none while the server doesn't say. */
  shape?: number | undefined;
};

/** A family or a model as B05 shows it. */
export type BuyerEntry = {
  kind: "family" | "variant";
  id: string;
  title: string;
  /** A model's brand; none for a family or a generic entry. */
  brand?: string | undefined;
  attributes: BuyerAttribute[];
  image?: BuyerImage | undefined;
  /** All its photos, the first the same as `image`, on the pages about it alone; a list has `image` alone. */
  photos?: readonly BuyerImage[] | undefined;
  /** A family's attributes that every request for it states (cat §2.1); none for a model. */
  required: string[];
  /** Its published version, which a request names (T64). A model listed in its family's read has
   * none: the composer reads the entry it names before the request is sent (part 4b). */
  version?: number | undefined;
};

/** A family read alone, with its published models (B05 / Modèle à préciser). */
export type BuyerFamily = BuyerEntry & { kind: "family"; variants: BuyerEntry[] };

/** Results per search: the first page is what B05 shows, best match first. */
export const FOUND_AT_MOST = 20;

/** How wide a copy, the white round its picture with it, is drawn at most on most phones, in points (src/ui/
 * CatalogPhoto.tsx): in a head's column (`EntryPhoto` `small`) or before a line's words; over a price of the day
 * (`tile`); across a card (`card`); and opened large. */
const THUMB_POINTS = 140;
const TILE_POINTS = 190;
export const CARD_POINTS = 398;
export const WIDE_POINTS = 360;
/** A copy drawn up to a quarter larger than it is still looks sharp: phones of two pixels a point, the most common and
 * the slowest to load, keep the light ones (T53). */
export const SHARP = 1.25;

type Card = {
  id: string;
  title: string;
  version?: number | undefined;
  brand?: string | undefined;
  attributes: readonly {
    key: string;
    type: string;
    label: string;
    display: string;
    on_card: boolean;
    value?: unknown;
  }[];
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

/** The smallest derivative at least as wide as the photo is drawn on this screen, else the largest. `stretch`: how
 * much larger than it is a copy may be drawn. */
export function sizeFor(sizes: readonly { width: number; url: string }[], points: number, stretch = 1): string {
  const pixels = PixelRatio.getPixelSizeForLayoutSize(points) / stretch;
  const sorted = [...sizes].sort((a, b) => a.width - b.width);
  return (sorted.find((one) => one.width >= pixels) ?? sorted.at(-1))?.url ?? "";
}

/** How wide a photograph is for its height: the server's square holds it whole (the contract's `CatalogImage`). */
export const shapeOf = (image: { width?: number | undefined; height?: number | undefined }): { shape?: number } =>
  image.width && image.height ? { shape: image.width / image.height } : {};

function imageOf(image: NonNullable<Card["image"]>): BuyerImage {
  return {
    kind: image.kind,
    alt: image.alt_text,
    thumb: sizeFor(image.sizes, THUMB_POINTS, SHARP),
    tile: sizeFor(image.sizes, TILE_POINTS, SHARP),
    card: sizeFor(image.sizes, CARD_POINTS, SHARP),
    wide: sizeFor(image.sizes, WIDE_POINTS),
    ...shapeOf(image),
  };
}

function entryOf(kind: BuyerEntry["kind"], card: Card, required: readonly string[] = []): BuyerEntry {
  return {
    kind,
    id: card.id,
    title: card.title,
    ...(card.brand ? { brand: card.brand } : {}),
    attributes: card.attributes.map((one) => ({
      key: one.key,
      label: one.label,
      display: one.display,
      onCard: one.on_card,
      ...(one.type === "boolean" ? { yes: one.value === true } : {}),
    })),
    ...(card.image ? { image: imageOf(card.image) } : {}),
    required: [...required],
    ...(card.version !== undefined ? { version: card.version } : {}),
  };
}

/** A catalog photo another answer carries (a request's product, T71), as B05's boxes draw it. */
export const buyerImage = (image: NonNullable<Card["image"]>): BuyerImage => imageOf(image);

/** An entry with the photos the answer about it alone carries (1 to 5, in Studio's order). */
export const withPhotos = (entry: BuyerEntry, images: readonly NonNullable<Card["image"]>[] | undefined): BuyerEntry =>
  images && images.length > 0 ? { ...entry, photos: images.map(imageOf) } : entry;

/** The variant an offer names, at its catalog version (B09; T72), as B05 draws a model. */
export const buyerVariant = (summary: Card): BuyerEntry => entryOf("variant", summary);

/** A catalog entry as B05 draws it: a search's, or a resolved suggestion's (part 4d). */
export const buyerEntry = (entry: CatalogEntryBody): BuyerEntry =>
  entry.kind === "family" ? entryOf("family", entry, entry.required_attribute_keys) : entryOf("variant", entry);

/** `GET /v1/catalog/entries`: families and models together, best match first; an archived entry
 * takes no new request, so it isn't offered (cat §2.3). `capped` once the page holds as many entries
 * as asked: more may match, and B05 says so without claiming either way (handoff 4's part 3, its
 * decision 1). No next page is asked: the app reads one. */
export const buyerSearchQuery =
  (send: Send, words: string) => async (): Promise<Fetched<{ items: BuyerEntry[]; capped: boolean }>> => {
    const answer: Fetched<CatalogEntryPageBody> = await fetched(
      send,
      { method: "GET", path: "/v1/catalog/entries", query: { q: words, limit: FOUND_AT_MOST } },
      isCatalogEntryPage,
    );
    return {
      data: {
        items: answer.data.items.filter((entry) => entry.status === "published").map(buyerEntry),
        capped: answer.data.items.length >= FOUND_AT_MOST,
      },
      at: answer.at,
    };
  };

/** `GET /v1/catalog/entries/{id}`: a family with its models. A model, or an archived family, reads
 * as unavailable here: B05 / Modèle à préciser asks between a family's models and the family. */
export const familyQuery = (send: Send, familyId: string) => async (): Promise<Fetched<BuyerFamily | null>> => {
  const answer: Fetched<CatalogEntryBody> = await fetched(
    send,
    { method: "GET", path: "/v1/catalog/entries/{entry_id}", params: { entry_id: familyId } },
    isCatalogEntry,
  );
  const entry = answer.data;
  if (entry.kind !== "family" || entry.id !== familyId || entry.status !== "published")
    return { data: null, at: answer.at };
  return {
    data: {
      ...entryOf("family", entry, entry.required_attribute_keys),
      kind: "family",
      variants: (entry.variants ?? []).map((one) => entryOf("variant", one)),
    },
    at: answer.at,
  };
};

/** `POST /v1/catalog/counts`: for a signed-in buyer, each entry's branches in Mes zones that
 * registered it (ai §7.3), at most 20 at once; an entry the answer leaves out counts nothing. */
export const countsQuery =
  (send: Send, entryIds: readonly string[]) => async (): Promise<Fetched<Record<string, number>>> => {
    const body: CatalogCountsRequestBody = { entry_ids: entryIds.slice(0, FOUND_AT_MOST) };
    const answer: Fetched<CatalogCountsBody> = await fetched(
      send,
      { method: "POST", path: "/v1/catalog/counts", body },
      isCatalogCounts,
    );
    const counts: Record<string, number> = {};
    for (const one of answer.data.items)
      if (body.entry_ids.includes(one.entry_id)) counts[one.entry_id] = one.registrations;
    return { data: counts, at: answer.at };
  };

/** The count limit's window (the api lane's PR #144: 60 reads in 10 minutes per account). */
export const COUNTS_WINDOW_MS = 10 * 60 * 1000;

/** Under the count limit, the counts B05 keeps (docs/plans/stage-2-app-requests.md, "After the count
 * limit"): for each id, the newest count read in the same zones within the window before `now`, from
 * any search's read; none for an id never counted (T73: never a guessed count); with `until`, when
 * the oldest of them leaves the window; null when none is kept. `at` and `now` are the cache's own
 * times, on the phone's clock: the window is the app's rule for how long a count may stand, and
 * nothing the server decides depends on it (T1). A clock set back between a read and `now` can keep
 * a count longer, by that much. */
export function countsKept(
  reads: readonly { counts: Readonly<Record<string, number>> | undefined; at: number }[],
  ids: readonly string[],
  now: number,
): { counts: Record<string, number>; until: number } | null {
  const kept: Record<string, number> = {};
  const keptAt = new Map<string, number>();
  for (const read of reads) {
    if (read.counts === undefined || now - read.at >= COUNTS_WINDOW_MS) continue;
    for (const id of ids) {
      if (!Object.hasOwn(read.counts, id)) continue;
      const count = read.counts[id];
      const before = keptAt.get(id);
      if (count === undefined || (before !== undefined && before >= read.at)) continue;
      kept[id] = count;
      keptAt.set(id, read.at);
    }
  }
  if (keptAt.size === 0) return null;
  return { counts: kept, until: Math.min(...keptAt.values()) + COUNTS_WINDOW_MS };
}

/** An entry's stated values with their types, as the request will name them: a value whose type
 * isn't its attribute's is left out, as unstated (cat §8.1). */
function statedOf(entry: CatalogEntryBody): Stated[] {
  const stated: Stated[] = [];
  for (const one of entry.attributes) {
    const value: unknown = one.value;
    const fits =
      (one.type === "choice" && typeof value === "string") ||
      (one.type === "number" && typeof value === "number" && Number.isFinite(value)) ||
      (one.type === "boolean" && typeof value === "boolean");
    if (fits) stated.push({ type: one.type, key: one.key, label: one.label, display: one.display, value });
  }
  return stated;
}

/** `GET /v1/catalog/entries/{id}` for the composer (B06): the entry the draft names, in its current
 * version, with its photo (T64, T71); null once it's no longer published (archived, merged, or
 * gone: NOT_FOUND), since an archived entry takes no new request (cat §2.3). */
export const composeEntryQuery = (send: Send, entryId: string) => async (): Promise<Fetched<ComposeProduct | null>> => {
  let answer: Fetched<CatalogEntryBody>;
  try {
    answer = await fetched(
      send,
      { method: "GET", path: "/v1/catalog/entries/{entry_id}", params: { entry_id: entryId } },
      isCatalogEntry,
    );
  } catch (error) {
    if (error instanceof FailureError && error.failure.kind === "missing") return { data: null, at: null };
    throw error;
  }
  const entry = answer.data;
  if (entry.id !== entryId || entry.status !== "published") return { data: null, at: answer.at };
  return {
    data: {
      kind: entry.kind,
      id: entry.id,
      title: entry.title,
      version: entry.version,
      categoryId: entry.category_id,
      ...(entry.kind === "variant" && entry.brand ? { brand: entry.brand } : {}),
      ...(entry.image ? { image: imageOf(entry.image) } : {}),
      ...(entry.images && entry.images.length > 0 ? { photos: entry.images.map(imageOf) } : {}),
      stated: statedOf(entry),
      required: entry.kind === "family" ? [...entry.required_attribute_keys] : [],
      conditions: entry.kind === "variant" ? [...entry.conditions] : ["new", "used"],
    },
    at: answer.at,
  };
};

/** `GET /v1/categories/{id}/schema` (B06): the attributes a request may ask for, in the forms'
 * order. A category without a published schema (NOT_FOUND) has none to ask. */
export const categorySchemaQuery =
  (send: Send, categoryId: string) => async (): Promise<Fetched<SchemaAttribute[]>> => {
    try {
      const answer = await fetched(
        send,
        { method: "GET", path: "/v1/categories/{category_id}/schema", params: { category_id: categoryId } },
        isCategorySchema,
      );
      if (answer.data.category_id !== categoryId) throw new FailureError({ kind: "unavailable" });
      return {
        // The contract's union tells its members apart by `type`, which TypeBox's static type
        // doesn't narrow on: each member's own field says which it is (the guard checked them).
        data: answer.data.attributes.map((one): SchemaAttribute => {
          if (one.type === "choice" && "choices" in one)
            return {
              type: "choice",
              key: one.key,
              label: one.label,
              choices: one.choices.map((choice) => ({ value: choice.value, label: choice.label })),
            };
          if (one.type === "number")
            return {
              type: "number",
              key: one.key,
              label: one.label,
              comparison: one.comparison,
              ...("unit" in one && one.unit ? { unit: one.unit } : {}),
            };
          return { type: "boolean", key: one.key, label: one.label };
        }),
        at: answer.at,
      };
    } catch (error) {
      if (error instanceof FailureError && error.failure.kind === "missing") return { data: [], at: null };
      throw error;
    }
  };
