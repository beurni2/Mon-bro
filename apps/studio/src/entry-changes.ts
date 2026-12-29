// What a new version of a catalog entry changes from the published one, in Studio's words (cat §2.3, §8.2; T64, CAT-07),
// for the product's page (app/(studio)/catalogue/produits/[id]/record.tsx) and for a photo put on it. It's written on
// Studio's server alone, so its sentences stay out of what the browser downloads (./page-strings.ts).
// src/entries.test.ts tests these.
import { capitalised, packText } from "./catalog.ts";
import {
  attributeText,
  imagesOf,
  kindWords,
  withdrawnIn,
  type Condition,
  type EntryKind,
  type EntryVersion,
} from "./entries.ts";
import { t } from "./page-strings.ts";

const listed = (values: readonly string[]) => values.join(" · ");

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
