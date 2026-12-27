// A product of the catalog as Studio reads it (studio §6.3; cat §2, §3.2, §11; T64, T71; FQ53), on
// the server: its name, what it is, its reference and its state; each thing its latest version says,
// once, with its image; what its draft changes; a family's variants; then its versions and its use.
// The steps on it are beside it (./flow.tsx), and its fields to change on a page of their own
// (./modifier/page.tsx).
import Link from "next/link";

import type { CatalogEntryBody } from "../../../../../src/api.ts";
import { capitalised, packText } from "../../../../../src/catalog.ts";
import { comparable } from "../../../../../src/daily-pack.ts";
import {
  changesOf,
  conditionsText,
  entryHref,
  identityKept,
  imageWords,
  kindWords,
  latest,
  stateWords,
  titleOf,
  type EntryPlace,
  type EntryVersion,
} from "../../../../../src/entries.ts";
import { indexStatusOf, indexStatusWords, STATUS_BODY, statusHref } from "../../../../../src/indexing.ts";
import type { CurrentImage } from "../../../../../src/photos.ts";
import { t } from "../../../../../src/page-strings.ts";
import { Facts, Lines, type Fact } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { SquareImage } from "../../photos/photo-square.tsx";
import { ChangesList, type Changes } from "./changes.tsx";

export type When = (at: string) => string;

/** A family's variants, drafts included; "unavailable" when they couldn't be read; null for a
 * variant. */
export type Variants = { readonly items: readonly CatalogEntryBody[]; readonly more: boolean } | "unavailable" | null;

/** The image the latest version names, as the library has it now; null when it names none, or it
 * couldn't be read. */
export interface RecordImage {
  readonly shown: CurrentImage;
  /** It's no longer approved (cat §4.3): the version keeps it (T64), and no draft may. */
  readonly withdrawn: boolean;
}

export function changesIn(entry: CatalogEntryBody, imageWithdrawn: boolean): Changes | null {
  const { kind, published, draft } = entry;
  if (published === undefined || draft === undefined) return null;
  return {
    lines: changesOf(published, draft, imageWithdrawn),
    kept: identityKept(kind, published, draft)
      ? t(kind === "family" ? "catalog.entries.entry.unchangedFamily" : "catalog.entries.entry.unchangedVariant")
      : null,
  };
}

export function EntryHead({ entry }: { readonly entry: CatalogEntryBody }) {
  return (
    <PageHead title={titleOf(entry)}>
      <div className="head-line">
        <p>{kindWords(entry.kind, latest(entry))}</p>
        {stateWords(entry).map((word) => (
          <p key={word} className="badge">
            {word}
          </p>
        ))}
      </div>
    </PageHead>
  );
}

export function EntryRecord({
  entry,
  category,
  image,
  variants,
  changes,
  place,
}: {
  readonly entry: CatalogEntryBody;
  /** The category, by name. */
  readonly category: string;
  readonly image: RecordImage | null;
  readonly variants: Variants;
  readonly changes: Changes | null;
  readonly place: EntryPlace;
}) {
  const version = latest(entry);
  return (
    <>
      {version === undefined ? null : (
        <section aria-labelledby="details">
          <h2 id="details" className="visually-hidden">
            {t("catalog.entries.entry.details")}
          </h2>
          <Facts
            facts={[
              { label: t("catalog.entries.entry.fieldCategory"), value: category },
              ...(entry.kind === "family" ? familyFacts(version) : variantFacts(entry, version, place)),
              version.aliases.length === 0
                ? null
                : { label: t("catalog.entries.entry.fieldAliases"), value: version.aliases.join(", "), long: true },
              {
                label: t("catalog.entries.entry.fieldImage"),
                value: <ImageFact version={version} image={image} archived={entry.state === "archived"} />,
              },
            ]}
          />
        </section>
      )}
      {changes === null || entry.draft === undefined ? null : (
        <section className="stack" aria-labelledby="changes">
          <h2 id="changes">{t("catalog.entries.entry.changesTitle", { number: entry.draft.number })}</h2>
          <ChangesList changes={changes} />
        </section>
      )}
      {variants === null ? null : <VariantList variants={variants} place={place} />}
    </>
  );
}

const attributeFacts = (version: EntryVersion): readonly Fact[] =>
  version.attributes.map((attribute) => ({ label: attribute.label, value: attribute.display }));

/** Where another product is opened from: the same list, without the shop's proposal this one is
 * prepared for, which isn't theirs. */
const elsewhere = (place: EntryPlace): EntryPlace => ({ ...place, proposal: null });

function familyFacts(version: EntryVersion): readonly (Fact | null)[] {
  const labels = new Map(version.attributes.map((attribute) => [attribute.key, attribute.label]));
  const required = (version.required_attribute_keys ?? []).map((key) => labels.get(key) ?? key);
  return [
    ...attributeFacts(version),
    required.length === 0 ? null : { label: t("catalog.entries.entry.fieldRequired"), value: required.join(", ") },
  ];
}

const said = (label: string, value: string | undefined): Fact | null => (value === undefined ? null : { label, value });

/** What a variant is, as shops and buyers read it: Le Prix du Jour compares the shops' prices for
 * exactly this (cat §9.1; ./prix-du-jour/page.tsx). */
export function comparedFacts(version: EntryVersion): readonly (Fact | null)[] {
  return [
    said(t("catalog.entries.entry.fieldBrand"), version.brand),
    said(t("catalog.entries.entry.fieldModel"), version.model),
    said(t("catalog.entries.entry.fieldGrade"), version.grade),
    ...attributeFacts(version),
    said(
      t("catalog.entries.entry.fieldPack"),
      version.pack === undefined ? undefined : capitalised(packText(version.pack)),
    ),
  ];
}

function variantFacts(entry: CatalogEntryBody, version: EntryVersion, place: EntryPlace): readonly (Fact | null)[] {
  return [
    entry.family === undefined
      ? null
      : {
          label: t("catalog.entries.entry.fieldFamily"),
          value: (
            <Link href={entryHref(entry.family.id, elsewhere(place))} prefetch={false}>
              {entry.family.title}
            </Link>
          ),
        },
    ...comparedFacts(version),
    said(t("catalog.entries.entry.fieldConditions"), conditionsText(version.conditions) ?? undefined),
    version.gtin === undefined
      ? null
      : {
          label: t("catalog.entries.entry.fieldGtin"),
          value: <span className="reference">{version.gtin}</span>,
        },
  ];
}

function ImageFact({
  version,
  image,
  archived,
}: {
  readonly version: EntryVersion;
  readonly image: RecordImage | null;
  readonly archived: boolean;
}) {
  const square = image?.shown.square ?? null;
  return (
    <>
      {square === null ? null : <SquareImage square={square} alt={square.alt} size={96} />}
      {image?.withdrawn === true ? (
        <span className="held-line">
          {t(archived ? "catalog.entries.entry.imageWithdrawnArchived" : "catalog.entries.entry.imageWithdrawn")}
        </span>
      ) : (
        <span className="block">{imageWords(version)}</span>
      )}
      {version.image === undefined ? null : (
        <Link href={`/catalogue/photos/${encodeURIComponent(version.image.id)}`} prefetch={false}>
          {t("catalog.entries.entry.imageOpen")}
        </Link>
      )}
    </>
  );
}

function VariantList({ variants, place }: { readonly variants: Exclude<Variants, null>; readonly place: EntryPlace }) {
  return (
    <section className="stack" aria-labelledby="variants">
      <h2 id="variants">{t("catalog.entries.entry.variantsTitle")}</h2>
      {variants === "unavailable" ? (
        <p>{t("catalog.entries.entry.variantsUnavailable")}</p>
      ) : variants.items.length === 0 ? (
        <p>{t("catalog.entries.entry.variantsNone")}</p>
      ) : (
        <>
          <ul className="choice-list">
            {variants.items.map((variant) => (
              <li key={variant.id}>
                <Link className="link-button" href={entryHref(variant.id, elsewhere(place))} prefetch={false}>
                  {titleOf(variant)}
                </Link>
                <span className="secondary">{stateWords(variant).join("\u00A0· ")}</span>
              </li>
            ))}
          </ul>
          {variants.more ? <p>{t("catalog.entries.entry.variantsMore")}</p> : null}
        </>
      )}
    </section>
  );
}

/** Whether Le Prix du Jour follows it (cat §9.3): a published variant's alone, once the API says. */
function dailyFact(entry: CatalogEntryBody, when: When): Fact | null {
  const { daily_pack: pack } = entry;
  if (pack === undefined || !comparable(entry)) return null;
  const since = pack.followed_since;
  return {
    label: t("catalog.entries.daily.fact"),
    value: !pack.followed
      ? t("catalog.entries.daily.notFollowed")
      : since === undefined
        ? t("catalog.entries.daily.followedShort")
        : t("catalog.entries.daily.followed", { time: when(since) }),
  };
}

/** Its versions, who published the last one and when; the branches that sell it; whether Le Prix du
 * Jour follows it; whether search finds it by its meaning (Stage 2A; ADR-048; cat §3.2), and what
 * still works while it doesn't, with the way to the jobs for whoever may read them; what it was merged
 * into, and when it was archived. */
export function EntryHistory({
  entry,
  when,
  place,
  canIndex,
}: {
  readonly entry: CatalogEntryBody;
  readonly when: When;
  readonly place: EntryPlace;
  readonly canIndex: boolean;
}) {
  const { published, draft } = entry;
  const status = indexStatusOf(entry.index_status);
  const who = published?.published_by?.display_name;
  const at = published === undefined ? "" : when(published.published_at ?? published.saved_at);
  return (
    <section className="record-history stack" aria-labelledby="versions">
      <h2 id="versions">{t("catalog.entries.entry.versionsTitle")}</h2>
      <Facts
        facts={[
          published === undefined
            ? null
            : {
                label: t("catalog.entries.entry.versionPublished"),
                value:
                  who === undefined
                    ? t("catalog.entries.entry.versionAt", { number: published.number, time: at })
                    : t("catalog.entries.entry.versionBy", { number: published.number, time: at, name: who }),
              },
          draft === undefined
            ? null
            : {
                label: t("catalog.entries.entry.versionDraft"),
                value: t("catalog.entries.entry.versionAt", { number: draft.number, time: when(draft.saved_at) }),
              },
          published === undefined
            ? null
            : {
                label: t(
                  entry.kind === "family"
                    ? "catalog.entries.entry.registrationsFamily"
                    : "catalog.entries.entry.registrations",
                ),
                value: String(entry.registrations),
                figure: true,
              },
          dailyFact(entry, when),
          status === null || published === undefined
            ? null
            : {
                label: t("indexing.entry.title"),
                value: (
                  <>
                    <span className="block">{indexStatusWords(status)}</span>
                    {status === "current" ? null : (
                      <Lines
                        lines={[
                          t(STATUS_BODY[status], { number: String(published.number) }),
                          t("indexing.entry.keyword"),
                        ]}
                      />
                    )}
                    {status === "current" || !canIndex ? null : (
                      <Link href={statusHref(status)} prefetch={false}>
                        {t("indexing.entry.open")}
                      </Link>
                    )}
                  </>
                ),
              },
          entry.equivalence_key === undefined
            ? null
            : {
                label: t("catalog.entries.entry.equivalence"),
                value: <span className="reference">{entry.equivalence_key}</span>,
              },
          entry.merged_into === undefined
            ? null
            : {
                label: t("catalog.entries.entry.mergedInto"),
                value: (
                  <Link href={entryHref(entry.merged_into.id, elsewhere(place))} prefetch={false}>
                    {entry.merged_into.label}
                  </Link>
                ),
              },
          entry.archived_at === undefined
            ? null
            : { label: t("catalog.entries.entry.archivedAt"), value: when(entry.archived_at) },
          { label: t("catalog.entries.entry.id"), value: <span className="reference">{entry.id}</span> },
        ]}
      />
    </section>
  );
}
