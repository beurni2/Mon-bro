// Trouve-moi ça's reads for choosing what to ask for (B05; ai §7.1, §7.3; cat §2.2, §7;
// docs/plans/stage-2-app-requests.md, part 4a): the published catalog searched by the buyer's
// words, a family read with its models, and how many branches in the buyer's zones registered each
// entry. Every answer is checked against the contract's shape (src/api/shapes.ts) and kept in memory
// only: a search is the buyer's own words, and a count is of the moment (src/api/keys.ts).
// The results are catalog entries alone, never a quote, a plan, a shop or a price (T66, FQ52), and
// a count names no branch (T73).
import { PixelRatio } from "react-native";

import { fetched, type Fetched } from "./query.ts";
import type { Send } from "./session.ts";
import {
  isCatalogCounts,
  isCatalogEntry,
  isCatalogEntryPage,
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

/** A catalog photo as B05 draws it: its kind and alternative text, and two of its derivatives, one
 * for the small box beside a family's title and one across a model's card (T52: a phone never
 * fetches more pixels than it draws). */
export type BuyerImage = { kind: "exact" | "representative"; alt: string; thumb: string; wide: string };

/** A family or a model as B05 shows it. */
export type BuyerEntry = {
  kind: "family" | "variant";
  id: string;
  title: string;
  /** A model's brand; none for a family or a generic entry. */
  brand?: string | undefined;
  attributes: BuyerAttribute[];
  image?: BuyerImage | undefined;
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

/** The widest a photo is drawn, in points: the small box beside a family's title (`EntryPhoto`
 * `small`), and a model's card on the widest phone B05 is drawn for. */
const THUMB_POINTS = 92;
const WIDE_POINTS = 360;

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
    | { kind: "exact" | "representative"; alt_text: string; sizes: readonly { width: number; url: string }[] }
    | undefined;
};

/** The smallest derivative at least as wide as the photo is drawn on this screen, else the largest. */
function sizeFor(sizes: readonly { width: number; url: string }[], points: number): string {
  const pixels = PixelRatio.getPixelSizeForLayoutSize(points);
  const sorted = [...sizes].sort((a, b) => a.width - b.width);
  return (sorted.find((one) => one.width >= pixels) ?? sorted.at(-1))?.url ?? "";
}

function imageOf(image: NonNullable<Card["image"]>): BuyerImage {
  return {
    kind: image.kind,
    alt: image.alt_text,
    thumb: sizeFor(image.sizes, THUMB_POINTS),
    wide: sizeFor(image.sizes, WIDE_POINTS),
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

const buyerEntry = (entry: CatalogEntryBody): BuyerEntry =>
  entry.kind === "family" ? entryOf("family", entry, entry.required_attribute_keys) : entryOf("variant", entry);

/** `GET /v1/catalog/entries`: families and models together, best match first; an archived entry
 * takes no new request, so it isn't offered (cat §2.3). */
export const buyerSearchQuery = (send: Send, words: string) => async (): Promise<Fetched<{ items: BuyerEntry[] }>> => {
  const answer: Fetched<CatalogEntryPageBody> = await fetched(
    send,
    { method: "GET", path: "/v1/catalog/entries", query: { q: words, limit: FOUND_AT_MOST } },
    isCatalogEntryPage,
  );
  return {
    data: { items: answer.data.items.filter((entry) => entry.status === "published").map(buyerEntry) },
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
