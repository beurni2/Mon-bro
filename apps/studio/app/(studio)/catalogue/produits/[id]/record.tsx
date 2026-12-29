// A product of the catalog as Studio reads it (studio §6.3; cat §2, §3.2, §11; T64, T71; FQ53), on
// the server: its name, what it is, its reference and its state; each thing its latest version says,
// once, after its photo and what's done with it; what its draft changes; a family's variants; then its versions and its use.
// The steps on it are beside it (./flow.tsx), and its fields to change on a page of their own
// (./modifier/page.tsx).
import Link from "next/link";

import type { CatalogEntryBody } from "../../../../../src/api.ts";
import { capitalised, packText } from "../../../../../src/catalog.ts";
import { comparable, type DailyPack } from "../../../../../src/daily-pack.ts";
import {
  conditionsText,
  entryHref,
  imagesOf,
  kindWords,
  latest,
  removalHref,
  stateWords,
  titleOf,
  withdrawnIn,
  type EntryPlace,
  type EntryVersion,
} from "../../../../../src/entries.ts";
import { changesOf, identityKept } from "../../../../../src/entry-changes.ts";
import { indexStatusOf, indexStatusWords, STATUS_BODY, statusHref } from "../../../../../src/indexing.ts";
import { shownPhoto, type Photo, type PhotoKind } from "../../../../../src/photos.ts";
import { t } from "../../../../../src/page-strings.ts";
import { Facts, Lines, type Fact } from "../../../facts.tsx";
import { PageHead } from "../../../head.tsx";
import { Icon } from "../../../../icons.tsx";
import { ChoiceImage } from "../../photo-choice.tsx";
import { ProductPhoto } from "../../photo-square.tsx";
import { ChangesList, type Changes } from "./changes.tsx";

export type When = (at: string) => string;

/** A family's variants, drafts included; "unavailable" when they couldn't be read; null for a
 * variant. */
export type Variants = { readonly items: readonly CatalogEntryBody[]; readonly more: boolean } | "unavailable" | null;

export function changesIn(entry: CatalogEntryBody): Changes | null {
  const { kind, published, draft } = entry;
  if (published === undefined || draft === undefined) return null;
  return {
    lines: changesOf(published, draft),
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
  photos,
  variants,
  changes,
  place,
  canChange,
  when,
}: {
  readonly entry: CatalogEntryBody;
  /** The category, by name. */
  readonly category: string;
  /** The photos it shows, its draft's too, by their id; one that couldn't be read isn't there. */
  readonly photos: Photos;
  readonly variants: Variants;
  readonly changes: Changes | null;
  readonly place: EntryPlace;
  /** The viewer may change its photos. */
  readonly canChange: boolean;
  readonly when: When;
}) {
  const version = latest(entry);
  return (
    <>
      {version === undefined ? null : (
        <EntryPhotos entry={entry} version={version} photos={photos} place={place} canChange={canChange} when={when} />
      )}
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

type Photos = ReadonlyMap<string, Photo>;

/** What its photos show, said once: this very product, one like it, or some of each (T71). */
const showsOf = (images: readonly { readonly kind: PhotoKind }[]) =>
  images.every(({ kind }) => kind === "exact")
    ? "catalog.entries.entry.photoExact"
    : images.every(({ kind }) => kind === "representative")
      ? "catalog.entries.entry.photoRepresentative"
      : "catalog.entries.entry.photoMixed";

/** Its photos in their order, the main one at a card's size and the others small, what they show, and where they're
 * changed (ADR-082, ADR-084; cat §4.1, §4.3; T71): those Mon Bro shows, its published version's. One withdrawn is no
 * photo any more, and the version no longer shows it. A draft that changes them says so under them: nobody sees its own
 * before it's published. */
function EntryPhotos({
  entry,
  version,
  photos,
  place,
  canChange,
  when,
}: {
  readonly entry: CatalogEntryBody;
  /** Its latest version. */
  readonly version: EntryVersion;
  readonly photos: Photos;
  readonly place: EntryPlace;
  readonly canChange: boolean;
  readonly when: When;
}) {
  const now = entry.published ?? version;
  const [main, ...others] = imagesOf(now);
  const archived = entry.state === "archived";
  const says =
    main !== undefined
      ? showsOf(imagesOf(now))
      : withdrawnIn(now)
        ? "catalog.entries.entry.photoWithdrawn"
        : now.placeholder === true
          ? "catalog.entries.photo.placeholder"
          : archived
            ? "catalog.entries.entry.photoNoneArchived"
            : "catalog.entries.entry.photoNone";
  // The draft's own, once they're others, or in another order.
  const drafted = version === now ? [] : imagesOf(version);
  const [before, after] = [now, version].map((one) => (one.image === undefined ? "" : idsIn(one)));
  const next = version !== now && before !== after;
  const can = canChange && !archived;
  const read = main === undefined ? undefined : photos.get(main.id);
  return (
    <section className="photo-pick" aria-labelledby="photo">
      <ProductPhoto
        photo={main === undefined ? null : read === undefined ? { square: null, preparing: false } : shownPhoto(read)}
      />
      <div className="stack">
        <h2 id="photo">{t("catalog.entries.entry.photos")}</h2>
        <PhotoThumbs images={others} photos={photos} />
        <p>{t(says)}</p>
        {!can ? null : (
          <div className="actions-row">
            <Link className="secondary-button" href={entryHref(entry.id, place, "photo")} prefetch={false}>
              {t(
                imagesOf(version).length === 0 ? "catalog.entries.entry.photoAdd" : "catalog.entries.entry.photoChange",
              )}
            </Link>
          </div>
        )}
        {!next ? null : (
          <div className="stack">
            <p>
              {t(withdrawnIn(version) ? "catalog.entries.entry.photoNextWithdrawn" : "catalog.entries.entry.photoNext")}
            </p>
            <PhotoThumbs images={drafted} photos={photos} />
          </div>
        )}
        <PhotoRecords
          photos={[...new Set([...imagesOf(now), ...drafted].map(({ id }) => id))].flatMap(
            (id) => photos.get(id) ?? [],
          )}
          when={when}
          removal={can ? (id) => removalHref(entry.id, place, id) : null}
        />
      </div>
    </section>
  );
}

/** What tells a version's photos from another's: those it shows, or the main one it named once they're withdrawn. */
const idsIn = (version: EntryVersion): string =>
  (withdrawnIn(version) ? [version.image?.id] : imagesOf(version).map(({ id }) => id)).join(" ");

/** Photos side by side, small. */
function PhotoThumbs({
  images,
  photos,
}: {
  readonly images: readonly { readonly id: string }[];
  readonly photos: Photos;
}) {
  if (images.length === 0) return null;
  const read = images.map(({ id }) => photos.get(id));
  const empty = read.some((photo) => photo !== undefined && shownPhoto(photo).preparing)
    ? "photos.square.preparing"
    : read.some((photo) => photo?.sizes[0] === undefined)
      ? "photos.square.missing"
      : null;
  return (
    <div>
      <ul className="photo-thumbs">
        {images.map(({ id }) => {
          const photo = photos.get(id);
          return (
            <li key={id}>
              <ChoiceImage url={photo?.sizes[0]?.url ?? null} alt={photo?.alt ?? t("photos.square.missing")} />
            </li>
          );
        })}
      </ul>
      {/* What an empty square means. */}
      {empty === null ? null : <p className="secondary">{t(empty)}</p>}
    </div>
  );
}

/** What Mon Bro recorded of each photo when it approved it (T71), folded: its description, why it may be shown, who
 * approved it, and where it's withdrawn from Mon Bro, which is for its rights or a mistake. */
function PhotoRecords({
  photos,
  when,
  removal,
}: {
  readonly photos: readonly Photo[];
  readonly when: When;
  readonly removal: ((id: string) => string) | null;
}) {
  const recorded = photos.flatMap(({ id, sizes, alt, rights, source, kind, decidedBy, decidedAt }) =>
    alt === null || rights === null || source === null || kind === null || decidedAt === null
      ? []
      : [{ id, thumb: sizes[0]?.url ?? null, alt, rights, source, kind, decidedBy, decidedAt }],
  );
  if (recorded.length === 0) return null;
  return (
    <details className="action">
      <summary>
        {t("catalog.entries.entry.photoRecord")}
        <Icon name="chevron" />
      </summary>
      <div className="stack">
        {recorded.map(({ id, thumb, alt, rights, source, kind, decidedBy, decidedAt }, at) => (
          <div key={id} className="stack">
            {recorded.length === 1 ? null : <ChoiceImage url={thumb} />}
            <Facts
              facts={[
                { label: t("photos.fields.alt"), value: alt, long: true },
                { label: t("catalog.entries.entry.photoShows"), value: t(`photos.fields.shows.${kind}`) },
                {
                  label: t("catalog.entries.entry.photoRights"),
                  value:
                    rights === "owned" ? (
                      t("photos.fields.right.owned")
                    ) : (
                      <Lines lines={[t(`photos.fields.right.${rights}`), source]} />
                    ),
                },
                {
                  label: t("catalog.entries.entry.photoApproved"),
                  value: t("catalog.entries.entry.photoApprovedBy", {
                    who: decidedBy ?? t("catalog.entries.publishedView.unnamed"),
                    when: when(decidedAt),
                  }),
                },
              ]}
            />
            {removal === null ? null : (
              <Link className="link-button" href={removal(id)} prefetch={false}>
                <span>
                  {t("photos.fields.withdraw")}
                  {recorded.length === 1 ? null : (
                    <span className="visually-hidden"> · {t("photos.list.number", { number: at + 1 })}</span>
                  )}
                </span>
              </Link>
            )}
          </div>
        ))}
      </div>
    </details>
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

/** Whether Le Prix du Jour follows it, who began it, and what a shop's price can still do (cat §9.3; ADR-090): a shop's
 * first price follows a product that lacks nothing, and never one that Studio stopped. */
function dailyWords(pack: DailyPack, when: When): string {
  const { followed, followed_since: since, followed_by: by, stopped_at: stopped, gaps } = pack;
  if (!followed) {
    if (stopped !== undefined) return t("catalog.entries.daily.stoppedAt", { time: when(stopped) });
    return t(gaps.length === 0 ? "catalog.entries.daily.notFollowedYet" : "catalog.entries.daily.notFollowed");
  }
  if (since === undefined) return t("catalog.entries.daily.followedShort");
  const words =
    by === "shop"
      ? "catalog.entries.daily.followedByShop"
      : by === "studio"
        ? "catalog.entries.daily.followedByStudio"
        : "catalog.entries.daily.followed";
  return t(words, { time: when(since) });
}

/** A published variant's alone, once the API says whether it's followed. */
function dailyFact(entry: CatalogEntryBody, when: When): Fact | null {
  const { daily_pack: pack } = entry;
  if (pack === undefined || !comparable(entry)) return null;
  return { label: t("catalog.entries.daily.fact"), value: dailyWords(pack, when) };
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
