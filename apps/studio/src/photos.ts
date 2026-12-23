// S02 / Photothèque on Studio's server and in its pages (cat §4.1, §4.2; ADR-046; T9, T14, T15, T71):
// the fields the library and an image show, picked from the contract's answers
// (listStudioCatalogImages, getStudioCatalogImage, decideCatalogImage), each checked, so a field the
// contract adds later never reaches a page unread (T9); the upload's ticket and an original's read
// URL, kept only when they point under the project's storage origin (src/config.ts storageOrigin),
// the one the CSP names; the file checks the upload hints before anything is sent (the worker
// decides, cat §4.2); the filters an address carries; the words; and the decision's body.
// src/photos.test.ts tests it.
import { cleanReason, clip } from "./command.ts";
import { t, type StringKey } from "./strings.ts";
import { foldPhrase } from "./term-form.ts";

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
/** The contract's limit on a file: 10 MB. */
export const MAX_BYTES = 10_000_000;
/** The contract's limits on what an approval records. */
export const SOURCE_MAX = 200;
export const ALT_MAX = 160;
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

/**
 * A URL kept only when it's under the storage origin and the path the contract gives it: the public
 * derivatives under `/storage/v1/object/public/`, an original's read under `/storage/v1/object/sign/`,
 * an upload under `/storage/v1/object/upload/sign/`. Anything else, or no storage origin, is none:
 * the CSP would refuse it, and Studio sends nothing elsewhere (T14, T15).
 */
export function underStorage(value: unknown, storage: string | null, path: string): string | null {
  if (storage === null || typeof value !== "string") return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.origin !== storage || url.username !== "" || url.password !== "") return null;
  return url.pathname.startsWith(path) ? url.href : null;
}

export const PUBLIC_PATH = "/storage/v1/object/public/";
export const READ_PATH = "/storage/v1/object/sign/";
export const UPLOAD_PATH = "/storage/v1/object/upload/sign/";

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
  readonly contentType: ContentType;
  readonly width: number | null;
  readonly height: number | null;
  readonly checksum: string | null;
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
  readonly uploadedBy: string | null;
  readonly uploadedAt: string;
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
    contentType,
    width,
    height,
    checksum,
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
    uploadedBy: uploadedBy.name,
    uploadedAt: value["uploaded_at"],
    decidedBy: decidedBy?.name ?? null,
    decidedAt,
    version: value["version"],
  };
}

export interface PhotoPage {
  readonly items: readonly Photo[];
  readonly next: string | null;
}

/** A page of the library, or null if any image can't be read: the library shows every image or none. */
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

/** Where the browser puts the file (UploadTicket): the URL, its headers exactly, and until when. */
export interface Ticket {
  readonly imageId: string;
  readonly url: string;
  readonly headers: readonly { readonly name: string; readonly value: string }[];
  readonly expiresAt: string;
  readonly serverTime: string;
}

const HEADER_NAME = /^[A-Za-z0-9-]{1,64}$/u;

/** The upload's answer (CatalogImageUpload), kept only with a URL under the storage origin's upload
 * path and plain headers; null otherwise, and nothing is sent (T15). */
export function pickTicket(value: unknown, storage: string | null): Ticket | null {
  if (!isRecord(value) || !isId(value["image_id"]) || !isRecord(value["upload"])) return null;
  const upload = value["upload"];
  const url = underStorage(upload["upload_url"], storage, UPLOAD_PATH);
  if (url === null || !isInstant(upload["expires_at"]) || !isInstant(upload["server_time"])) return null;
  if (!Array.isArray(upload["headers"])) return null;
  const headers: { name: string; value: string }[] = [];
  for (const header of upload["headers"] as readonly unknown[]) {
    if (!isRecord(header) || typeof header["name"] !== "string" || typeof header["value"] !== "string") return null;
    if (!HEADER_NAME.test(header["name"]) || /[\r\n]/u.test(header["value"])) return null;
    headers.push({ name: header["name"], value: header["value"] });
  }
  return {
    imageId: value["image_id"],
    url,
    headers,
    expiresAt: upload["expires_at"],
    serverTime: upload["server_time"],
  };
}

/** An original's short-lived read (ImageReadUrl), under the storage origin's signed path only. */
export interface ReadUrl {
  readonly url: string;
  readonly expiresAt: string;
  /** The API's clock when it answered, which the expiry is written against (T1). */
  readonly serverTime: string;
}

export function pickReadUrl(value: unknown, storage: string | null): ReadUrl | null {
  if (!isRecord(value) || !isInstant(value["expires_at"]) || !isInstant(value["server_time"])) return null;
  const url = underStorage(value["url"], storage, READ_PATH);
  return url === null ? null : { url, expiresAt: value["expires_at"], serverTime: value["server_time"] };
}

/** An image's id as the address or a form carries it, or null for anything Studio wouldn't send. */
export function photoIdOf(value: unknown): string | null {
  return isId(value) ? value : null;
}

// The library's filter (ux §19: filters in the address): every state, or one.

export interface PhotoFilter {
  readonly state: PhotoState | null;
}

/** The filter an address carries: `?etat=<state>`, anything else every state. */
export function photoFilterOf(params: { readonly etat?: string | readonly string[] | undefined }): PhotoFilter {
  const value = typeof params.etat === "string" ? params.etat : undefined;
  return { state: oneOf(PHOTO_STATES, value) };
}

/** Where a photo was opened from: the library with its filter and, past the first page, the API's
 * cursor, which its address carries so the way back finds the list as it was. */
export interface PhotoPlace {
  readonly filter: PhotoFilter;
  readonly cursor: string | null;
}

export function photoPlaceOf(params: Readonly<Record<string, string | string[] | undefined>>): PhotoPlace {
  const cursor = params["curseur"];
  return {
    filter: photoFilterOf({ etat: params["etat"] }),
    cursor: typeof cursor === "string" && cursor.length >= 1 && cursor.length <= CURSOR_MAX ? cursor : null,
  };
}

/** What an address says of the place. */
export function placeQuery({ filter, cursor }: PhotoPlace): readonly (readonly [string, string])[] {
  return [
    ...(filter.state === null ? [] : [["etat", filter.state] as const]),
    ...(cursor === null ? [] : [["curseur", cursor] as const]),
  ];
}

const addressOf = (path: string, query: readonly (readonly [string, string])[]): string =>
  query.length === 0 ? path : `${path}?${new URLSearchParams(query.map(([name, value]) => [name, value])).toString()}`;

/** A photo's page, from where it was opened: its own, with the product search's words, or its
 * withdrawal. */
export function photoHref(
  id: string,
  place: PhotoPlace,
  { below, words = null }: { readonly below?: "retirer"; readonly words?: string | null } = {},
): string {
  const path = `/catalogue/photos/${encodeURIComponent(id)}${below === undefined ? "" : `/${below}`}`;
  return addressOf(path, [...placeQuery(place), ...(words === null ? [] : [["variante", words] as const])]);
}

/** The library's address with a filter and, past the first page, a cursor. */
export function libraryHref(filter: PhotoFilter, cursor: string | null = null): string {
  return addressOf("/catalogue/photos", placeQuery({ filter, cursor }));
}

/** The contract's query for a filter and a cursor. */
export function libraryQuery(filter: PhotoFilter, cursor: string | null): string {
  const query = new URLSearchParams();
  if (filter.state !== null) query.set("state", filter.state);
  if (cursor !== null) query.set("cursor", cursor);
  const text = query.toString();
  return text === "" ? "" : `?${text}`;
}

// The variant an exact image shows, found by its words (listStudioCatalog, `kind=variant`).

/** A variant an image may be approved as exact for: not archived, not merged into another (cat
 * §4.1, §4.2). The API decides anyway: another answers INVALID_REQUEST naming `shows`. */
export interface FoundVariant {
  readonly id: string;
  readonly title: string;
  /** Never published yet. */
  readonly draft: boolean;
}

/** The variants found, or null when the answer can't be read. */
export function foundVariants(value: unknown): readonly FoundVariant[] | null {
  if (!isRecord(value) || !Array.isArray(value["items"])) return null;
  const found: FoundVariant[] = [];
  for (const item of value["items"] as readonly unknown[]) {
    if (!isRecord(item) || !isId(item["id"])) return null;
    if (item["kind"] !== "variant" || item["state"] === "archived" || item["merged_into"] !== undefined) continue;
    const version = isRecord(item["published"]) ? item["published"] : isRecord(item["draft"]) ? item["draft"] : null;
    if (version === null || !isText(version["title"])) return null;
    found.push({ id: item["id"], title: shortened(version["title"]), draft: !isRecord(item["published"]) });
  }
  return found;
}

/** More variants match than the first page holds (the answer's `next_cursor`): the search's words
 * should be narrowed, since an archived or merged one left out may have hidden one that's offered. */
export function moreVariants(value: unknown): boolean {
  return isRecord(value) && typeof value["next_cursor"] === "string" && value["next_cursor"] !== "";
}

/** The variant search's query for the contract: variants only, the words given, one page of 20. */
export function variantSearchQuery(words: string): string {
  return `?${new URLSearchParams({ kind: "variant", q: words, limit: "20" }).toString()}`;
}

/** The search's words as the address carries them (`?variante=`), or null for none or too many. */
export function variantWordsOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const words = value.replace(/\s+/gu, " ").trim();
  return words === "" || words.length > 100 ? null : words;
}

// The words, Studio's own for what the frames don't name (FQ34's default, added to).

export const stateWords = (state: PhotoState): string => t(`photos.states.${state}` as StringKey);
export const refusalWords = (refusal: Refusal): string => t(`photos.refusals.${refusal}` as StringKey);
export const rightsWords = (rights: Rights): string => t(`photos.rights.${rights}` as StringKey);
export const kindWords = (kind: PhotoKind): string => t(`photos.kinds.${kind}` as StringKey);

/** The square a photo's page shows: the 320 px derivative, or the smallest above it, or none. */
export function cardSquare(photo: Photo): PhotoSize | null {
  return photo.sizes.find((size) => size.side >= 320) ?? photo.sizes.at(-1) ?? null;
}

/** The product a photo is named by: the variant it's exact for, else the first that shows it. */
export function cardEntry(photo: Photo): PhotoEntry | null {
  return photo.exactFor ?? photo.usedBy[0] ?? null;
}

// An approved image chosen to show: the editor's image field (cat §4.1, §8.2) and a revocation's
// replacement (cat §4.3).

/** The approved images a choice is made from: the newest 100 the library holds in that state. */
export const APPROVED_QUERY = "?state=approved&limit=100";

/** An approved image as a choice shows it (T71): its id, its kind, the entry it's exact for or the
 * first that shows it, and its smallest derivative with its alt text, else none (the labelled box). */
export interface PhotoChoice {
  readonly id: string;
  readonly kind: PhotoKind;
  readonly entry: string | null;
  readonly thumb: { readonly url: string; readonly alt: string } | null;
}

/** The choice an image makes, or null for one that isn't approved. */
export function choiceOf(photo: Photo): PhotoChoice | null {
  if (photo.state !== "approved" || photo.kind === null) return null;
  const smallest = photo.sizes[0];
  return {
    id: photo.id,
    kind: photo.kind,
    entry: cardEntry(photo)?.title ?? null,
    thumb: smallest === undefined || photo.alt === null ? null : { url: smallest.url, alt: photo.alt },
  };
}

/** The image a version shows, as the editor's field shows it (part 7's F59): the entry it's exact for
 * or the first that shows it, and, while it's approved, the derivative its square of up to 460 points
 * draws, with its alt text; else none (the labelled box). */
export interface CurrentImage {
  readonly entry: string | null;
  readonly square: { readonly url: string; readonly side: number; readonly alt: string } | null;
}

export function currentImageOf(photo: Photo): CurrentImage {
  const size = photo.sizes.find(({ side }) => side >= 640) ?? photo.sizes.at(-1);
  const shown = photo.state === "approved" && size !== undefined && photo.alt !== null;
  return {
    entry: cardEntry(photo)?.title ?? null,
    square: shown ? { url: size.url, side: size.side, alt: photo.alt } : null,
  };
}

/** The approved images an entry may show (cat §4.1): any representative one, and an exact one only on
 * its own variant. The API still decides, answering INVALID_REQUEST naming `image`. */
export function choicesFor(entryId: string, photos: readonly Photo[]): readonly PhotoChoice[] {
  return photos.flatMap((photo) => {
    const choice = choiceOf(photo);
    if (choice === null || (photo.kind === "exact" && photo.exactFor?.id !== entryId)) return [];
    return [choice];
  });
}

/** The approved images that may replace `image` on every entry that shows it (cat §4.3): any
 * representative one, and an exact one only when they're its own variant alone; never the image
 * itself, and none when no entry shows it, since there's nothing to replace. The API still decides,
 * answering INVALID_REQUEST naming `replacement_image_id`. */
export function replacementsFor(image: Photo, photos: readonly Photo[]): readonly PhotoChoice[] {
  if (image.usedBy.length === 0) return [];
  return photos.flatMap((photo) => {
    const choice = photo.id === image.id ? null : choiceOf(photo);
    if (choice === null) return [];
    if (photo.kind === "exact" && !image.usedBy.every((entry) => entry.id === photo.exactFor?.id)) return [];
    return [choice];
  });
}

/** More replacements than this sit in a list of their own, with a search over it (part 7's R06). */
export const LONG_LIST = 4;

/** The choices whose id or entry holds `words`, whatever their accents, case or punctuation; and the
 * one chosen, wherever the search leaves it, so what will be sent is never hidden. */
export function matchingChoices(
  choices: readonly PhotoChoice[],
  words: string,
  chosen: string | null,
): readonly PhotoChoice[] {
  const wanted = foldPhrase(words);
  if (wanted === "") return choices;
  return choices.filter(
    (choice) => choice.id === chosen || foldPhrase(`${choice.id} ${choice.entry ?? ""}`).includes(wanted),
  );
}

// The upload's file check, a hint before anything is sent: the worker decides (cat §4.2).

export type FileProblem = "none" | "type" | "size" | "empty";

/** What's wrong with a file before it's sent, by its declared type and size. */
export function fileProblem(file: { readonly type: string; readonly size: number } | null): FileProblem | null {
  if (file === null) return "none";
  if (oneOf(CONTENT_TYPES, file.type) === null) return "type";
  if (file.size < 1) return "empty";
  if (file.size > MAX_BYTES) return "size";
  return null;
}

// The decision's body (CatalogImageDecision).

/** What the decision's form held. */
export interface DecisionTyped {
  readonly outcome: "approve" | "reject" | null;
  readonly identity: boolean;
  readonly kind: PhotoKind | null;
  readonly variant: string | null;
  readonly rights: Rights | null;
  readonly source: string;
  readonly alt: string;
  readonly reason: string;
}

export type DecisionField = "identity" | "kind" | "variant" | "rights" | "source" | "alt" | "reason";

export type DecisionBody =
  | {
      readonly outcome: "approve";
      readonly shows: { readonly kind: "exact"; readonly variant_id: string } | { readonly kind: "representative" };
      readonly rights_basis: Rights;
      readonly source: string;
      readonly alt_text: string;
      readonly identity_checked: true;
      readonly reason?: string;
    }
  | { readonly outcome: "reject"; readonly reason: string };

/** One line of text, its spaces and line breaks as single spaces. */
const oneLine = (text: string): string => text.replace(/\s+/gu, " ").trim();

/** The body the form's words make, or the fields it lacks. An approval needs the identity checked,
 * what it shows (and the variant, exact), the rights, the source and the alt text; the reason is
 * optional. A refusal needs the reason. A text too long is refused, never cut. */
export function decisionBody(typed: DecisionTyped): { body: DecisionBody } | { missing: DecisionField[] } {
  if (typed.outcome === "reject") {
    const reason = cleanReason(typed.reason);
    return reason === null ? { missing: ["reason"] } : { body: { outcome: "reject", reason } };
  }
  const missing: DecisionField[] = [];
  if (!typed.identity) missing.push("identity");
  if (typed.kind === null) missing.push("kind");
  if (typed.kind === "exact" && (typed.variant === null || !isId(typed.variant))) missing.push("variant");
  if (typed.rights === null) missing.push("rights");
  const source = oneLine(typed.source);
  if (source === "" || source.length > SOURCE_MAX) missing.push("source");
  const alt = oneLine(typed.alt);
  if (alt === "" || alt.length > ALT_MAX) missing.push("alt");
  const reason = typed.reason.trim() === "" ? null : cleanReason(typed.reason);
  if (typed.reason.trim() !== "" && reason === null) missing.push("reason");
  if (missing.length > 0 || typed.kind === null || typed.rights === null) return { missing };
  const shows =
    typed.kind === "exact"
      ? { kind: "exact" as const, variant_id: typed.variant ?? "" }
      : { kind: "representative" as const };
  return {
    body: {
      outcome: "approve",
      shows,
      rights_basis: typed.rights,
      source,
      alt_text: alt,
      identity_checked: true,
      ...(reason === null ? {} : { reason }),
    },
  };
}

/** What the form sent, each field kept to a little more than the contract takes, so a text too long
 * is refused as such rather than cut. */
export function decisionTypedOf(fields: Readonly<Record<string, unknown>>): DecisionTyped {
  const text = (value: unknown, max: number) => (typeof value === "string" ? clip(value, max + 100) : "");
  const outcome = oneOf(["approve", "reject"] as const, fields["outcome"]);
  const variant = typeof fields["variant"] === "string" && isId(fields["variant"]) ? fields["variant"] : null;
  return {
    outcome,
    identity: fields["identity"] === "on" || fields["identity"] === true,
    kind: oneOf(KINDS, fields["kind"]),
    variant,
    rights: oneOf(RIGHTS, fields["rights"]),
    source: text(fields["source"], SOURCE_MAX),
    alt: text(fields["alt"], ALT_MAX),
    reason: text(fields["reason"], 500),
  };
}
