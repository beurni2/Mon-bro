// The products' photos on Studio's server and in its pages (cat §4.1, §4.2; ADR-046, ADR-082; T9, T15, T71): the
// fields a photo shows, picked from the contract's answers (listStudioCatalogImages, getStudioCatalogImage), each
// checked, so a field the contract adds later never reaches a page unread (T9); the approved ones a product may take;
// and what the operator says of a photo before Mon Bro shows it, as its approval records it. The file an upload sends
// is ./upload.ts's.
// src/photos.test.ts tests it.
import { clip } from "./command.ts";
import { PUBLIC_PATH, underStorage } from "./storage.ts";
import { foldPhrase } from "./phrase.ts";

/** An image's state (the contract's CatalogImageState), read by the API, never stored twice. */
export type PhotoState = "uploading" | "checking" | "to_review" | "refused" | "approved" | "rejected" | "revoked";
export type PhotoKind = "exact" | "representative";
/** Why Mon Bro may show the image (the contract's RightsBasis; cat §4.1). */
export type Rights = "owned" | "licensed" | "permission";
/** Why the worker refused a file. */
export type Refusal = "type" | "size" | "dimensions" | "unreadable";
export type ContentType = "image/jpeg" | "image/png" | "image/webp";

export const PHOTO_STATES: readonly PhotoState[] = [
  "uploading",
  "checking",
  "to_review",
  "refused",
  "approved",
  "rejected",
  "revoked",
];
export const KINDS: readonly PhotoKind[] = ["exact", "representative"];
export const RIGHTS: readonly Rights[] = ["owned", "licensed", "permission"];
const REFUSALS: readonly Refusal[] = ["type", "size", "dimensions", "unreadable"];
export const CONTENT_TYPES: readonly ContentType[] = ["image/jpeg", "image/png", "image/webp"];
/** The contract's limits on what an approval records. */
export const SOURCE_MAX = 200;
export const ALT_MAX = 160;
/** The most photos a product shows (ADR-084). */
export const PHOTOS_MAX = 5;
/** The least a photo's short side may be, in pixels: the worker refuses a smaller one (`dimensions`). */
export const MIN_SIDE = 320;
/** The public derivatives' sides (cat §4.2). */
export const SIDES = [160, 320, 640, 1200] as const;
export type Side = (typeof SIDES)[number];

const ID = /^[A-Za-z0-9_-]{1,64}$/u;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/u;
const CHECKSUM = /^[0-9a-f]{64}$/u;
const CURSOR_MAX = 512;
const LONG_TEXT = 5000;
const NAME_SHOWN = 100;
const LETTERS = new Intl.Segmenter("fr", { granularity: "grapheme" });

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isId = (value: unknown): value is string => typeof value === "string" && ID.test(value);
const isInstant = (value: unknown): value is string =>
  typeof value === "string" && INSTANT.test(value) && !Number.isNaN(Date.parse(value));
const isText = (value: unknown, max = LONG_TEXT): value is string =>
  typeof value === "string" && value.trim() !== "" && value.length <= max;
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1;
const oneOf = <T extends string | number>(choices: readonly T[], value: unknown): T | null =>
  choices.find((choice) => choice === value) ?? null;
/** An optional field: absent is null; present, it must pass `pick`, else the answer is refused. */
function optional<T>(value: unknown, pick: (value: unknown) => T | null): T | null | undefined {
  if (value === undefined) return null;
  const picked = pick(value);
  return picked === null ? undefined : picked;
}

function cut(text: string, shown: number): string {
  const letters = Array.from(LETTERS.segment(text), (part) => part.segment);
  return letters.length <= shown ? text : `${letters.slice(0, shown - 1).join("")}…`;
}
const shortened = (name: string): string => cut(name.trim(), NAME_SHOWN);

/** An entry, as an image names it (StudioCatalogEntryRef). */
export interface PhotoEntry {
  readonly id: string;
  readonly kind: "family" | "variant";
  readonly title: string;
}

/** An entry as the contract names one, its title shortened for a page; null for anything else. */
export function pickEntry(value: unknown): PhotoEntry | null {
  if (!isRecord(value) || !isId(value["id"]) || !isText(value["title"])) return null;
  const kind = oneOf(["family", "variant"] as const, value["kind"]);
  return kind === null ? null : { id: value["id"], kind, title: shortened(value["title"]) };
}

/** An operator, by the name the API gives, or null. call() has already taken it down to its name
 * (src/operators.ts): its account id never reaches Studio's pages. */
function pickOperator(value: unknown): { readonly name: string | null } | null {
  if (!isRecord(value)) return null;
  const name = value["display_name"];
  if (name === undefined) return { name: null };
  if (typeof name !== "string") return null;
  return { name: name.trim() === "" ? null : shortened(name) };
}

/** One public derivative. */
export interface PhotoSize {
  readonly side: Side;
  readonly url: string;
}

/** An image of the library, as Studio's pages show it. */
export interface Photo {
  readonly id: string;
  readonly state: PhotoState;
  readonly width: number | null;
  readonly height: number | null;
  readonly refusal: Refusal | null;
  readonly kind: PhotoKind | null;
  readonly exactFor: PhotoEntry | null;
  readonly rights: Rights | null;
  readonly source: string | null;
  readonly alt: string | null;
  /** The public derivatives under the storage origin, smallest first; none if any isn't. */
  readonly sizes: readonly PhotoSize[];
  /** Approved, with derivatives the API listed and Studio didn't keep (off the storage origin, or no
   * origin set): they exist, but aren't shown, so the square says "Visuel non disponible" rather than
   * that they're being made. */
  readonly withheld: boolean;
  readonly usedBy: readonly PhotoEntry[];
  readonly reason: string | null;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly version: number;
}

function pickSizes(value: unknown, storage: string | null): readonly PhotoSize[] | null {
  if (!Array.isArray(value)) return null;
  const sizes: PhotoSize[] = [];
  for (const item of value as readonly unknown[]) {
    if (!isRecord(item)) return null;
    const side = oneOf(SIDES, item["width"]);
    if (side === null || typeof item["url"] !== "string") return null;
    const url = underStorage(item["url"], storage, PUBLIC_PATH);
    // A derivative elsewhere than the storage origin: none of them is shown.
    if (url === null) return [];
    sizes.push({ side, url });
  }
  return sizes.sort((a, b) => a.side - b.side);
}

/** An image as the contract answers it (StudioCatalogImage), each field checked; null for anything
 * it doesn't know, or a state whose fields disagree with it. */
export function pickPhoto(value: unknown, storage: string | null): Photo | null {
  if (!isRecord(value) || !isId(value["id"]) || !isInstant(value["uploaded_at"])) return null;
  const state = oneOf(PHOTO_STATES, value["state"]);
  const contentType = oneOf(CONTENT_TYPES, value["content_type"]);
  const uploadedBy = pickOperator(value["uploaded_by"]);
  if (state === null || contentType === null || uploadedBy === null || !isCount(value["version"])) return null;
  const width = optional(value["width"], (v) => (isCount(v) ? v : null));
  const height = optional(value["height"], (v) => (isCount(v) ? v : null));
  const checksum = optional(value["checksum"], (v) => (typeof v === "string" && CHECKSUM.test(v) ? v : null));
  const refusal = optional(value["refusal"], (v) => oneOf(REFUSALS, v));
  const kind = optional(value["kind"], (v) => oneOf(KINDS, v));
  const exactFor = optional(value["exact_for"], pickEntry);
  const rights = optional(value["rights_basis"], (v) => oneOf(RIGHTS, v));
  const source = optional(value["source"], (v) => (isText(v) ? v : null));
  const alt = optional(value["alt_text"], (v) => (isText(v) ? v : null));
  const sizes = value["sizes"] === undefined ? [] : pickSizes(value["sizes"], storage);
  const reason = optional(value["reason"], (v) => (isText(v) ? v : null));
  const decidedBy = optional(value["decided_by"], pickOperator);
  const decidedAt = optional(value["decided_at"], (v) => (isInstant(v) ? v : null));
  if (
    width === undefined ||
    height === undefined ||
    checksum === undefined ||
    refusal === undefined ||
    kind === undefined ||
    exactFor === undefined ||
    rights === undefined ||
    source === undefined ||
    alt === undefined ||
    sizes === null ||
    reason === undefined ||
    decidedBy === undefined ||
    decidedAt === undefined
  ) {
    return null;
  }
  if (!Array.isArray(value["used_by"])) return null;
  const usedBy: PhotoEntry[] = [];
  for (const item of value["used_by"] as readonly unknown[]) {
    const entry = pickEntry(item);
    if (entry === null) return null;
    usedBy.push(entry);
  }
  // The state and its fields agree: a refusal only when refused; what an approval records once
  // approved (and kept once revoked); a decision's time with its operator.
  if ((state === "refused") !== (refusal !== null)) return null;
  if (state === "approved" && (kind === null || rights === null || source === null || alt === null)) return null;
  if (kind === "exact" && exactFor === null) return null;
  if ((state === "rejected" || state === "revoked") && reason === null) return null;
  if ((decidedAt === null) !== (decidedBy === null)) return null;
  const decided = state === "approved" || state === "rejected" || state === "revoked";
  if (decided !== (decidedAt !== null)) return null;
  return {
    id: value["id"],
    state,
    width,
    height,
    refusal,
    kind,
    exactFor,
    rights,
    source,
    alt,
    sizes: state === "approved" ? sizes : [],
    withheld: state === "approved" && sizes.length === 0 && Array.isArray(value["sizes"]) && value["sizes"].length > 0,
    usedBy,
    reason,
    decidedBy: decidedBy?.name ?? null,
    decidedAt,
    version: value["version"],
  };
}

/** A page of approved photos. */
export interface PhotoPage {
  readonly items: readonly Photo[];
  readonly next: string | null;
}

/** A page of photos, or null if any can't be read: every one is offered, or none. */
export function pickPhotoPage(value: unknown, storage: string | null): PhotoPage | null {
  if (!isRecord(value) || !Array.isArray(value["items"])) return null;
  const items: Photo[] = [];
  for (const item of value["items"] as readonly unknown[]) {
    const photo = pickPhoto(item, storage);
    if (photo === null) return null;
    items.push(photo);
  }
  const next = optional(value["next_cursor"], (v) => (isText(v, CURSOR_MAX) ? v : null));
  return next === undefined ? null : { items, next };
}

/** An image's id as the address or a form carries it, or null for anything Studio wouldn't send. */
export function photoIdOf(value: unknown): string | null {
  return isId(value) ? value : null;
}

/** A derivative as a page draws it, with the photo's description. */
export interface Square {
  readonly url: string;
  readonly side: number;
  readonly alt: string;
}

/** What a product shows of its photo: its square, or none, as it's being made or can't be shown. */
export interface ShownPhoto {
  readonly square: Square | null;
  readonly preparing: boolean;
}

/** An approved photo as its product's page shows it (cat §4.2): the derivative its card draws, or the largest there is. */
export function shownPhoto({ state, sizes, alt, withheld }: Photo): ShownPhoto {
  const size = sizes.find(({ side }) => side >= 320) ?? sizes.at(-1);
  return {
    square: size === undefined || alt === null ? null : { url: size.url, side: size.side, alt },
    preparing: state === "approved" && sizes.length === 0 && !withheld,
  };
}

/** The approved photos a product may choose from: the newest 100. */
export const APPROVED_QUERY = "?state=approved&limit=100";

/** An approved photo as a choice shows it (T71): its description, what it shows, and its smallest derivative, or none
 * when it can't be shown (the labelled box). */
export interface PhotoChoice {
  readonly id: string;
  readonly kind: PhotoKind;
  readonly alt: string;
  readonly thumb: string | null;
}

/** The approved photos a product may show (cat §4.1): any representative one, and an exact one only on its own variant.
 * The API still decides, answering INVALID_REQUEST naming `image`. */
export function choicesFor(entryId: string, photos: readonly Photo[]): readonly PhotoChoice[] {
  return photos.flatMap(({ id, state, kind, exactFor, alt, sizes }) =>
    state !== "approved" || kind === null || alt === null || (kind === "exact" && exactFor?.id !== entryId)
      ? []
      : [{ id, kind, alt, thumb: sizes[0]?.url ?? null }],
  );
}

/** More photos than this sit in a list of their own, with a search over it. */
export const LONG_LIST = 4;

/** The photos whose description holds `words`, whatever their accents, case or punctuation; and the one chosen,
 * wherever the search leaves it, so what will be sent is never hidden. */
export function matchingChoices(
  choices: readonly PhotoChoice[],
  words: string,
  chosen: string | null,
): readonly PhotoChoice[] {
  const wanted = foldPhrase(words);
  return wanted === "" ? choices : choices.filter(({ id, alt }) => id === chosen || foldPhrase(alt).includes(wanted));
}

// What the operator says of a photo (T71), and the approval it makes (the contract's CatalogImageDecision).

/** What the page's fields hold: what it shows once compared with the product, why Mon Bro may show it, who made it or
 * its licence, and its description. */
export interface PhotoWords {
  readonly kind: PhotoKind | null;
  readonly rights: Rights | null;
  readonly source: string;
  readonly alt: string;
}
export type WordField = keyof PhotoWords;

/** The words as the browser sent them, checked for shape: a text kept to a little more than the contract takes, so one
 * too long is refused rather than cut. */
export function photoWordsOf(value: unknown): PhotoWords {
  const from = isRecord(value) ? value : {};
  const text = (field: unknown, max: number) => (typeof field === "string" ? clip(field, max + 100) : "");
  return {
    kind: oneOf(KINDS, from["kind"]),
    rights: oneOf(RIGHTS, from["rights"]),
    source: text(from["source"], SOURCE_MAX),
    alt: text(from["alt"], ALT_MAX),
  };
}

/** A photo a product is to show: its id, and what the operator says of one they send; null for one approved already. */
export interface PlacedPhoto {
  readonly id: string;
  readonly words: PhotoWords | null;
}

/** Whether two lists hold the same photos in the same order. */
export const sameOrder = (one: readonly string[], other: readonly string[]): boolean =>
  one.length === other.length && one.every((id, at) => id === other[at]);

/** A product's photos' ids as the browser sent them, each once and five at most, or null for anything the page wouldn't
 * send. */
export function photoIdsOf(value: unknown): readonly string[] | null {
  if (!Array.isArray(value) || value.length > PHOTOS_MAX) return null;
  const ids: readonly unknown[] = value;
  return ids.every(isId) && new Set(ids).size === ids.length ? ids : null;
}

/** The photos a product is to show, as the browser sent them, checked the same way. */
export function placedOf(value: unknown): readonly PlacedPhoto[] | null {
  if (!Array.isArray(value)) return null;
  const sent = value.map((one: unknown) => (isRecord(one) ? one : {}));
  const ids = photoIdsOf(sent.map((one) => one["id"]));
  if (ids === null) return null;
  return ids.map((id, at) => {
    const words = sent[at]?.["words"];
    return { id, words: words === null ? null : photoWordsOf(words) };
  });
}

export interface ApprovalBody {
  readonly outcome: "approve";
  readonly shows: { readonly kind: "exact"; readonly variant_id: string } | { readonly kind: "representative" };
  readonly rights_basis: Rights;
  readonly source: string;
  readonly alt_text: string;
  readonly identity_checked: true;
}

/** One line of text, its spaces and line breaks as single spaces. */
const oneLine = (text: string): string => text.replace(/\s+/gu, " ").trim();

/** Each photo's description, in the list's order: the one given, or else the words of the first place from its own whose
 * words no other photo has, as the service keeps them, on one line. */
export function altsOf(given: readonly (string | null)[], nth: (at: number) => string): readonly string[] {
  const taken = new Set(given.flatMap((words) => (words === null ? [] : [oneLine(words)])));
  const free = (at: number): string => {
    const words = nth(at);
    return words !== "" && taken.has(oneLine(words)) ? free(at + 1) : words;
  };
  return given.map((words, at) => {
    if (words !== null) return words;
    const made = free(at);
    taken.add(oneLine(made));
    return made;
  });
}

/** Whose photo it is when Mon Bro made it. */
const OURS = "Mon Bro";

/** The approval the words make for a photo of `entryId`, or the fields that lack something: a photo Mon Bro made is its
 * own source, any other says whose it is. Saying what it shows is saying it was compared with the product. */
export function approvalBody(
  words: PhotoWords | null,
  entryId: string,
): { readonly body: ApprovalBody } | { readonly missing: readonly WordField[] } {
  const { kind, rights, source, alt } = words ?? photoWordsOf(null);
  const from = rights === "owned" ? OURS : oneLine(source);
  const text = oneLine(alt);
  const missing: WordField[] = [];
  if (kind === null) missing.push("kind");
  if (rights === null) missing.push("rights");
  else if (from === "" || from.length > SOURCE_MAX) missing.push("source");
  if (text === "" || text.length > ALT_MAX) missing.push("alt");
  if (missing.length > 0 || kind === null || rights === null) return { missing };
  return {
    body: {
      outcome: "approve",
      shows: kind === "exact" ? { kind, variant_id: entryId } : { kind },
      rights_basis: rights,
      source: from,
      alt_text: text,
      identity_checked: true,
    },
  };
}
