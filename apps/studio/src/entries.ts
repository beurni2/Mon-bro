// S02's catalog entries as Studio shows them (cat §2, §3, §11; T64; FQ53): the list's filters and
// their addresses, a version's fields in words, the checks before publishing, and the body that
// publishes a draft. The pages are app/(studio)/catalogue/produits/; src/entries.test.ts tests these.
import type { CatalogEntryBody, PublishPreviewBody } from "./api.ts";
import { capitalised, idOf, packText } from "./catalog.ts";
import { cleanReason, REASON_MAX } from "./command.ts";
import { t } from "./strings.ts";

export type EntryKind = CatalogEntryBody["kind"];
export type EntryState = CatalogEntryBody["state"];
export type EntryVersion = NonNullable<CatalogEntryBody["draft"]>;
export type CheckName = PublishPreviewBody["checks"][number]["check"];
/** A check whose failure stops a publication: any, the duplicates only when naming the probable
 * ones doesn't resolve them (duplicatesStop). */
export type BlockingCheck = CheckName;
/** An entry the duplicates check lists (CatalogPublishDuplicate). */
export type Duplicate = PublishPreviewBody["duplicates"][number];
export type Card = PublishPreviewBody["card"];

/** A public card's image as the publication's preview draws it: its smallest derivative of at least
 * 320 pixels, or its largest when all are smaller, with its alt text and what it shows (T71); null for a card without one. */
export function cardImage(image: Card["image"]): {
  readonly url: string;
  readonly side: number;
  readonly alt: string;
  readonly kind: "exact" | "representative";
} | null {
  if (image === undefined) return null;
  const size = image.sizes.find(({ width }) => width >= 320) ?? image.sizes.at(-1);
  return size === undefined ? null : { url: size.url, side: size.width, alt: image.alt_text, kind: image.kind };
}
export type Attribute = EntryVersion["attributes"][number];
export type Condition = NonNullable<EntryVersion["conditions"]>[number];

/** The lifecycle's order (cat §2.3): drafts first, the archive last. Studio no longer says a draft is
 * "in review" (ADR-073): the mark held nothing back, and one operator writes and publishes. */
export const STATES = ["draft", "published", "archived"] as const satisfies readonly EntryState[];
type ShownState = (typeof STATES)[number];
/** The checks in the order the preview lists them, so a missing one shows as such. */
export const CHECKS: readonly CheckName[] = [
  "schema",
  "required_attributes",
  "image",
  "duplicates",
  "conditions",
  "family",
];

const ID = /^[A-Za-z0-9_-]{1,64}$/u;

/** A state a link names (`?statut=draft`), or null. */
export function entryStateOf(value: unknown): ShownState | null {
  return STATES.find((s) => s === value) ?? null;
}

/** An id as the contract writes them, or null. */
export function entryIdOf(value: unknown): string | null {
  return typeof value === "string" && ID.test(value) ? value : null;
}

/** The words searched for, as the contract takes them (1 to 100 characters), or null. */
export function wordsOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const words = value.trim().replace(/\s+/gu, " ");
  return words.length === 0 ? null : words.slice(0, 100);
}

/** The contract's cursor: 1 to 512 characters. */
export function cursorOf(value: unknown): string | null {
  return typeof value === "string" && value.length >= 1 && value.length <= 512 ? value : null;
}

/** The list's filters, as a link carries them. */
export interface Filters {
  readonly q: string | null;
  readonly state: ShownState | null;
  readonly category: string | null;
  /** Followed in Le Prix du Jour, or not (cat §9.3). */
  readonly followed: boolean | null;
}

export const NO_FILTERS: Filters = { q: null, state: null, category: null, followed: null };

/** The follow's filter in the address, `?prix=suivis` or `?prix=non-suivis`. */
export const FOLLOWED = { yes: "suivis", no: "non-suivis" } as const;

/** The filters a link names, each checked; anything else is left out. */
export function filtersOf(params: Readonly<Record<string, string | string[] | undefined>>): Filters {
  return {
    q: wordsOf(params["q"]),
    state: entryStateOf(params["statut"]),
    category: entryIdOf(params["categorie"]),
    followed: params["prix"] === FOLLOWED.yes ? true : params["prix"] === FOLLOWED.no ? false : null,
  };
}

export function filtered(filters: Filters): boolean {
  return Object.values(filters).some((value) => value !== null);
}

/** The list's address for filters and a page: Studio's words in the address, the contract's values. */
export function catalogHref(filters: Filters, cursor: string | null = null): string {
  const query = new URLSearchParams();
  if (filters.q !== null) query.set("q", filters.q);
  if (filters.state !== null) query.set("statut", filters.state);
  if (filters.category !== null) query.set("categorie", filters.category);
  if (filters.followed !== null) query.set("prix", filters.followed ? FOLLOWED.yes : FOLLOWED.no);
  if (cursor !== null) query.set("curseur", cursor);
  const text = query.toString();
  return text === "" ? "/catalogue/produits" : `/catalogue/produits?${text}`;
}

/** Where a product's page was opened from, which its address carries: the list as it was left, its
 * filters and its page, so the way back finds it (studio §3.3); and the shop's proposal the product
 * is prepared for, when there is one (cat §6.1). */
export interface EntryPlace {
  readonly filters: Filters;
  readonly cursor: string | null;
  readonly proposal: string | null;
}

export const FROM_LIST: EntryPlace = { filters: NO_FILTERS, cursor: null, proposal: null };

/** The place an address names, each part checked; anything else is left out. */
export function entryPlaceOf(params: Readonly<Record<string, string | string[] | undefined>>): EntryPlace {
  return {
    filters: filtersOf(params),
    cursor: cursorOf(params["curseur"]),
    proposal: idOf(params["proposition"]),
  };
}

/** A product's page, or a step on it ("modifier", "photo", "archiver", "prix-du-jour"), from the same place; `said` is
 * what the page says once as it opens: it was added, kept or to be published; its draft saved; its photo put on it. */
export function entryHref(
  id: string,
  place: EntryPlace = FROM_LIST,
  step: "modifier" | "photo" | "photo/retirer" | "archiver" | "prix-du-jour" | null = null,
  said: "cree" | "publie" | "enregistre" | "photo" | null = null,
): string {
  const list = catalogHref(place.filters, place.cursor);
  const query = new URLSearchParams(list.split("?")[1] ?? "");
  if (place.proposal !== null) query.set("proposition", place.proposal);
  if (said !== null) query.set(said, "1");
  const text = query.toString();
  const path = `/catalogue/produits/${encodeURIComponent(id)}${step === null ? "" : `/${step}`}`;
  return text === "" ? path : `${path}?${text}`;
}

/** Where a photo is withdrawn from: a product's page, which it returns to. */
export function removalHref(id: string, place: EntryPlace, photo: string): string {
  const href = entryHref(id, place, "photo/retirer");
  return `${href}${href.includes("?") ? "&" : "?"}photo=${encodeURIComponent(photo)}`;
}

/** The API's query for the same filters and page (the contract's listStudioCatalog). */
export function catalogQuery(filters: Filters, cursor: string | null = null): string {
  const query = new URLSearchParams();
  if (filters.q !== null) query.set("q", filters.q);
  if (filters.state !== null) query.set("state", filters.state);
  if (filters.category !== null) query.set("category_id", filters.category);
  if (filters.followed !== null) query.set("followed", String(filters.followed));
  if (cursor !== null) query.set("cursor", cursor);
  const text = query.toString();
  return text === "" ? "" : `?${text}`;
}

/** The version an operator works on: the draft when there is one, else the published one. */
export function latest(entry: CatalogEntryBody): EntryVersion | undefined {
  return entry.draft ?? entry.published;
}

/** The entry's title: its latest version's. */
export function titleOf(entry: CatalogEntryBody): string {
  return latest(entry)?.title ?? entry.id;
}

/** What tells one variant from the next in a choice, under its title: its pack, then its attributes. */
export function detailLine(version: EntryVersion): string {
  const pack = version.pack === undefined ? [] : [capitalised(packText(version.pack))];
  return [...pack, ...version.attributes.map(attributeText)].join(" · ");
}

/** "Écran : 43 pouces": an attribute as a row reads it. */
export function attributeText(attribute: Attribute): string {
  return t("catalog.entries.attribute", { label: attribute.label, value: attribute.display });
}

/** "Neuf", "Occasion", "Neuf ou occasion". */
export function conditionsText(conditions: readonly Condition[] | undefined): string | null {
  if (conditions === undefined || conditions.length === 0) return null;
  if (conditions.includes("new") && conditions.includes("used")) return t("catalog.entries.condition.both");
  return t(`catalog.entries.condition.${conditions[0] === "used" ? "used" : "new"}`);
}

/** What sets an entry apart, under its title: a variant's brand and model or "Générique", its pack;
 * a family's stated values ("Écran : 43 pouces"). */
export function versionLine(
  kind: EntryKind,
  version: Pick<EntryVersion, "brand" | "model" | "generic" | "pack" | "attributes"> | undefined,
): string {
  if (version === undefined) return "";
  if (kind === "family") return version.attributes.map(attributeText).join(" · ");
  const maker =
    version.generic === true
      ? [t("catalog.entries.generic")]
      : [version.brand, version.model].filter((part): part is string => part !== undefined);
  const pack = version.pack === undefined ? [] : [capitalised(packText(version.pack))];
  return [...maker, ...pack].join(" · ");
}

/** The kind an entry shows: "Produit général", "Produit exact" or "Produit exact, sans marque" (FQ53,
 * ADR-073). */
export function kindWords(kind: EntryKind, version: EntryVersion | undefined): string {
  if (kind === "family") return t("catalog.entries.kindWord.family");
  return t(version?.generic === true ? "catalog.entries.kindWord.generic" : "catalog.entries.kindWord.exact");
}

/** The states an entry shows: its lifecycle's, and a published entry's draft of its next version
 * ("Publié", "Nouvelle version pas encore visible"), so a pending draft is never hidden behind
 * "Publié" (cat §2.3). A draft someone marked ready before ADR-073 is a draft like any other. An
 * archived one has none to come. */
export function stateWords(entry: CatalogEntryBody): readonly string[] {
  const words = [t(`catalog.entries.stateWord.${entry.state === "review" ? "draft" : entry.state}`)];
  if (entry.draft !== undefined && entry.state === "published") {
    words.push(t("catalog.entries.nextDraft"));
  }
  return words;
}

/** What tells a product from the next one in a list, under its title (studio §6.3): an exact
 * variant's brand and model; a family's or a generic variant's stated values. */
export function listLine(entry: CatalogEntryBody): string {
  const version = latest(entry);
  if (version === undefined) return "";
  if (entry.kind === "family" || version.generic === true) return attributesLine(version.attributes);
  return [version.brand, version.model].filter((part): part is string => part !== undefined).join(" · ");
}

/** "Écran : 43 pouces · Wi-Fi : Oui": the attributes a version states, as a card's line reads them. */
export function attributesLine(attributes: readonly Attribute[]): string {
  return attributes.map(attributeText).join(" · ");
}

const listed = (values: readonly string[]) => values.join(" · ");

/** The photos a version shows, one to five, the first its main one (ADR-084): none before it's given one, or once they're
 * all withdrawn. The version still names the main photo it had (`image`). */
export const imagesOf = (version: EntryVersion): NonNullable<EntryVersion["images"]> => version.images ?? [];

/** Whether it showed a photo, all withdrawn since (cat §4.3). */
export const withdrawnIn = (version: EntryVersion): boolean =>
  version.image !== undefined && imagesOf(version).length === 0;

/** What a new version says of its photos when they aren't the published one's, or null. */
function photoChange(before: EntryVersion, after: EntryVersion): string | null {
  // Withdrawn, a version is told by the main photo it named.
  const named = (version: EntryVersion) => (withdrawnIn(version) ? [version.image] : imagesOf(version));
  const photos = (version: EntryVersion) =>
    JSON.stringify([named(version).map((one) => [one?.id, one?.kind]), version.placeholder === true]);
  if (photos(after) === photos(before)) return null;
  if (withdrawnIn(after)) return t("catalog.entries.change.photoWithdrawn");
  if (imagesOf(after).length === 0) return t("catalog.entries.change.photoNone");
  return t("catalog.entries.change.photo");
}

/** What a new version changes from the published one, line by line, as Studio states it before and
 * after publishing (F21's "Changement publié"). After a first publication the contract lets only the
 * title's spelling, aliases, the image, a verified barcode, a newly stated attribute and a newly
 * allowed condition change, and answers MATERIAL_CHANGE for the rest (T64; CAT-07). Studio still
 * compares every field of the content, so nothing it says is unchanged is assumed. Photos withdrawn
 * since the new version named them are said so (cat §4.3). */
export function changesOf(before: EntryVersion, after: EntryVersion): readonly string[] {
  const lines: string[] = [];
  if (after.title !== before.title) lines.push(t("catalog.entries.change.title", { value: after.title }));
  const field = (label: string, was: string | undefined, now: string | undefined) => {
    if (now === was) return;
    lines.push(
      now === undefined
        ? t("catalog.entries.change.fieldRemoved", { label })
        : t("catalog.entries.change.field", { label, value: now }),
    );
  };
  field(t("catalog.entries.change.typeLabel"), kindWords("variant", before), kindWords("variant", after));
  field(t("catalog.entries.entry.fieldBrand"), before.brand, after.brand);
  field(t("catalog.entries.entry.fieldModel"), before.model, after.model);
  field(t("catalog.entries.entry.fieldGrade"), before.grade, after.grade);
  const packOf = (version: EntryVersion) =>
    version.pack === undefined ? undefined : capitalised(packText(version.pack));
  field(t("catalog.entries.entry.fieldPack"), packOf(before), packOf(after));
  const added = after.aliases.filter((a) => !before.aliases.includes(a));
  if (added.length > 0) lines.push(t("catalog.entries.change.aliasesAdded", { values: listed(added) }));
  const removed = before.aliases.filter((a) => !after.aliases.includes(a));
  if (removed.length > 0) lines.push(t("catalog.entries.change.aliasesRemoved", { values: listed(removed) }));
  const photo = photoChange(before, after);
  if (photo !== null) lines.push(photo);
  if (after.gtin !== before.gtin) {
    lines.push(
      after.gtin === undefined
        ? t("catalog.entries.change.fieldRemoved", { label: t("catalog.entries.entry.fieldGtin") })
        : t("catalog.entries.change.gtin", { value: after.gtin }),
    );
  }
  const was = new Map(before.attributes.map((a) => [a.key, a]));
  const now = new Map(after.attributes.map((a) => [a.key, a]));
  const newly = after.attributes.filter((a) => !was.has(a.key));
  if (newly.length > 0)
    lines.push(t("catalog.entries.change.attributesAdded", { values: listed(newly.map(attributeText)) }));
  const changed = after.attributes.filter((a) => {
    const old = was.get(a.key);
    return old !== undefined && (old.display !== a.display || old.label !== a.label);
  });
  if (changed.length > 0)
    lines.push(t("catalog.entries.change.attributesChanged", { values: listed(changed.map(attributeText)) }));
  const dropped = before.attributes.filter((a) => !now.has(a.key));
  if (dropped.length > 0)
    lines.push(t("catalog.entries.change.attributesRemoved", { values: listed(dropped.map((a) => a.label)) }));
  const labelOf = (key: string) => now.get(key)?.label ?? was.get(key)?.label ?? key;
  const requiredBefore = before.required_attribute_keys ?? [];
  const requiredAfter = after.required_attribute_keys ?? [];
  const required = requiredAfter.filter((k) => !requiredBefore.includes(k));
  if (required.length > 0)
    lines.push(t("catalog.entries.change.requiredAdded", { values: listed(required.map(labelOf)) }));
  const released = requiredBefore.filter((k) => !requiredAfter.includes(k));
  if (released.length > 0)
    lines.push(t("catalog.entries.change.requiredRemoved", { values: listed(released.map(labelOf)) }));
  const conditionWords = (conditions: readonly Condition[]) =>
    listed(conditions.map((c) => t(`catalog.entries.condition.${c}`)));
  const conditionsBefore = before.conditions ?? [];
  const conditionsAfter = after.conditions ?? [];
  const allowed = conditionsAfter.filter((c) => !conditionsBefore.includes(c));
  if (allowed.length > 0) lines.push(t("catalog.entries.change.conditionsAdded", { values: conditionWords(allowed) }));
  const withdrawn = conditionsBefore.filter((c) => !conditionsAfter.includes(c));
  if (withdrawn.length > 0)
    lines.push(t("catalog.entries.change.conditionsRemoved", { values: conditionWords(withdrawn) }));
  return lines;
}

/** Whether its photos are all that a draft changes from the published version: such a draft is published as they're put
 * on the product (ADR-082). */
export function photoAlone(published: EntryVersion, draft: EntryVersion): boolean {
  const photo = photoChange(published, draft);
  return changesOf(published, draft).every((line) => line === photo);
}

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value) => b.includes(value));
const attributeKeys = (version: EntryVersion) => version.attributes.map((a) => `${a.key}=${a.display}`);

/** Whether a new version keeps what identifies the entry, the line F18 and F21 state under the
 * changes: a variant's brand, model, generic flag and stated values; a family's values and the
 * attributes it requires. Only then does Studio say they're unchanged. */
export function identityKept(kind: EntryKind, before: EntryVersion, after: EntryVersion): boolean {
  if (kind === "family") {
    return (
      sameSet(attributeKeys(before), attributeKeys(after)) &&
      sameSet(before.required_attribute_keys ?? [], after.required_attribute_keys ?? [])
    );
  }
  return (
    before.brand === after.brand &&
    before.model === after.model &&
    (before.generic === true) === (after.generic === true) &&
    attributeKeys(before).every((key) => attributeKeys(after).includes(key))
  );
}

/** One check's name, in the words the preview lists. */
export function checkWords(check: CheckName): string {
  return t(`catalog.entries.check.${check}`);
}

/** The most duplicates one publication names (CatalogPublication.not_duplicate_ids' maxItems). */
export const NAMED_MAX = 20;

/** Whether the operator may name a duplicate as a different product: a probable one by exact
 * attributes that the catalog doesn't also hold. The API always says (`nameable`); one sent without
 * it reads as the contract read every duplicate before it, a probable one. */
export const isNameable = (duplicate: Duplicate): boolean => duplicate.nameable !== false;

/** The probable duplicates, which publishing names as different products (F20). */
export function probableDuplicates(preview: PublishPreviewBody): readonly Duplicate[] {
  return preview.duplicates.filter(isNameable);
}

/** Why naming can't resolve the duplicates (duplicatesStop). */
export type DuplicatesStop = "held" | "tooMany" | "unlisted";

/**
 * Why the duplicates check stops the publication whatever the operator names, or null when naming
 * each probable duplicate as a different product resolves it:
 * - "held": an entry whose name, label or identity the catalog already holds, archived or merged ones
 *   too (FQ78), listed with `nameable` false;
 * - "tooMany": more probable duplicates than one publication names (NAMED_MAX);
 * - "unlisted": a cause the preview lists no entry for (a title with nothing to fold, an identity too
 *   long to keep, a name held outside the catalog): the check failed with no entry listed, or the
 *   API refused it at publication with each probable duplicate named (`refusedNamed`).
 */
export function duplicatesStop(preview: PublishPreviewBody, refusedNamed = false): DuplicatesStop | null {
  if (!preview.checks.some((c) => c.check === "duplicates" && !c.passed)) return null;
  if (preview.duplicates.some((d) => !isNameable(d))) return "held";
  if (probableDuplicates(preview).length > NAMED_MAX) return "tooMany";
  return refusedNamed || preview.duplicates.length === 0 ? "unlisted" : null;
}

/** What stops a publication, in the preview's order: every failed check but the duplicates, which
 * the operator resolves by naming each probable duplicate as a different product
 * (CatalogPublication.not_duplicate_ids), unless naming can't resolve them (duplicatesStop). */
export function blockingChecks(preview: PublishPreviewBody, refusedNamed = false): readonly BlockingCheck[] {
  const duplicates = duplicatesStop(preview, refusedNamed) !== null;
  return preview.checks
    .map((c) => (c.passed ? null : c.check))
    .filter((check): check is BlockingCheck => check !== null && (check !== "duplicates" || duplicates));
}

/** What a publication still needs: a check that failed (the duplicates among them when naming can't
 * resolve them), a probable duplicate not yet named different, a note too long. */
export type PublishMissing =
  | { readonly kind: "checks"; readonly checks: readonly BlockingCheck[] }
  | { readonly kind: "duplicates"; readonly ids: readonly string[] }
  | { readonly kind: "note" };

export interface PublishBody {
  readonly draft_number: number;
  readonly not_duplicate_ids?: readonly string[];
  readonly reason?: string;
}

/** The body that publishes the previewed draft, or what it still lacks. Only probable duplicates are
 * named: an entry the catalog holds is never resolved by naming it (FQ78), and naming one that isn't
 * also probable answers INVALID_REQUEST. The note is the contract's optional reason: kept in the
 * audit trail when typed (spec §19). */
export function publishBody(
  preview: PublishPreviewBody,
  notDuplicate: readonly string[],
  note: string,
): { readonly body: PublishBody } | { readonly missing: PublishMissing } {
  const blocking = blockingChecks(preview);
  if (blocking.length > 0) return { missing: { kind: "checks", checks: blocking } };
  const named = new Set(notDuplicate);
  const ids = probableDuplicates(preview).map((d) => d.id);
  const unnamed = ids.filter((id) => !named.has(id));
  if (unnamed.length > 0) return { missing: { kind: "duplicates", ids: unnamed } };
  const typed = note.trim();
  if (typed.length > REASON_MAX) return { missing: { kind: "note" } };
  const reason = cleanReason(typed);
  return {
    body: {
      draft_number: preview.draft_number,
      ...(ids.length === 0 ? {} : { not_duplicate_ids: ids }),
      ...(reason === null ? {} : { reason }),
    },
  };
}
