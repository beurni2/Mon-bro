"use client";
// One catalog entry and the steps on its draft (cat §2.3, §3.2, §11; T64, T71; FQ53), from handoff
// 3's part 3:
// - the entry (F17 S02 / Famille, F18 S02 / Variante): for an administrator, while it isn't archived,
//   its editor ("Éditer la famille", "Éditer la variante exacte"): the latest version's fields to
//   change (../entry-fields.tsx), "Enregistrer le brouillon" once one changed, and "Vérifier avant
//   publication" and "Abandonner le brouillon" for a draft saved; for anyone else, or once archived,
//   the same fields read. Beside them, its photograph's label, the versions kept, its use, and for a
//   family its variants with "Ajouter une variante"; with a draft, what it changes from the
//   published version; and its index status, "Recherche sémantique : …" (Stage 2A, handoff 4's F27),
//   leading to S02 / Indexation for an administrator;
// - "Vérifier avant de publier" (F19), while a check other than the duplicates fails: each check, a
//   card per failure saying what to do, the probable duplicates, and "Publication indisponible";
// - "Aperçu mobile avant publication" (F20), once only the duplicates may remain: each probable
//   duplicate to name as a different product, the public card as a buyer's catalog result and as a
//   row of Mes produits, the optional note, and "Publier la version N";
// - "Version publiée" (F21): the version published, what it changed from the one before, the
//   action as recorded, and what every publication keeps;
// - the discard's confirmation and its outcome, built from components (no frame);
// - the refused state (handoff 2's F47).
// The photograph's box says "Visuel non disponible", as the frames draw it; the editor chooses the
// image there (slice 3b): another approved image of the library allowed on the entry, or on `dev` the
// labelled placeholder (cat §4.1; T71; FQ56). The editor keeps
// what the operator typed when the entry is read again after a conflict, laid over the version now
// (src/entry-form.ts rebase): a field someone else changed too says the value saved meanwhile, and
// a change the published version now fixes is dropped and said. It starts again from the version
// saved after a save, and needs the category's schema and a variant's family values as read: without
// them the entry is read, with a word. Each form posts
// to one server action
// (./actions.ts); focus moves to the title when the step changes, and to what went wrong when a step
// fails and stays (T51).
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from "react";

import type { CatalogEntryBody, PublishPreviewBody } from "../../../../../src/api.ts";
import { capitalised, packText } from "../../../../../src/catalog.ts";
import {
  attributesLine,
  blockingChecks,
  changesOf,
  CHECKS,
  checkWords,
  codeLine,
  conditionsText,
  duplicatesStop,
  identityKept,
  imageText,
  isNameable,
  kindWords,
  latest,
  photoKind,
  probableDuplicates,
  stateWords,
  titleOf,
  versionLine,
  type Attribute,
  type BlockingCheck,
  type Card,
  type DuplicatesStop,
  type EntryVersion,
  type PublishMissing,
} from "../../../../../src/entries.ts";
import {
  fixedOf,
  imageValueOf,
  libraryImage,
  PLACEHOLDER_IMAGE,
  rebase,
  sameValues,
  startOf,
  stillInvalid,
  type FormValues,
  type Invalid,
  type SchemaAttribute,
} from "../../../../../src/entry-form.ts";
import { indexStatusOf, indexStatusWords, STATUS_BODY, statusHref } from "../../../../../src/indexing.ts";
import type { CurrentImage, PhotoChoice } from "../../../../../src/photos.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { useHydrated } from "../../../../use-hydrated.ts";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { ChoiceImage, choiceLine } from "../../photos/photo-choice.tsx";
import { SquareFigure } from "../../photos/photo-square.tsx";
import { CatalogPhoto } from "../catalog-photo.tsx";
import { EntryFields, FieldNote, invalidText, placed } from "../entry-fields.tsx";
import { entryStep } from "./actions.ts";
import type { DiscardState, EntryState, Notice, PreviewState, Problem } from "./steps.ts";
import { OperatorLine } from "../../../viewer-access.tsx";

type Act = (form: FormData) => void;

/**
 * Sends a form to its step without React's reset after a form action, which would put a chosen
 * option back to the first one while the editor still holds it: the editor's fields are its own
 * state, kept when a save is refused. The button pressed names the intent. The form also takes the
 * step as its `action`, so one pressed before the page's scripts run is a POST to it, never a GET
 * with its fields in the address (T13); once they run, this handler sends it and React's own
 * submit, seeing it prevented, resets nothing.
 */
export function sendWith(act: Act) {
  return (event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget, event.nativeEvent.submitter);
    startTransition(() => {
      act(form);
    });
  };
}

/** What the editor is made from, as Studio read it: the category's published schema, and a variant's
 * family values (none for a family). */
export interface Editor {
  readonly schema: readonly SchemaAttribute[];
  readonly family: readonly Attribute[];
  readonly images: EditorImages;
}

/** The images the editor offers (cat §4.1; T71; FQ56). */
export interface EditorImages {
  /** The approved images allowed on the entry (src/photos.ts choicesFor), or null when the library
   * couldn't be read. */
  readonly choices: readonly PhotoChoice[] | null;
  /** More approved images than the page read. */
  readonly more: boolean;
  /** Studio is on `dev`, where the labelled placeholder may be chosen. */
  readonly placeholder: boolean;
  /** The version's image is no longer approved (withdrawn since, cat §4.3): the API refuses a draft
   * that keeps it, so another must be chosen. */
  readonly withdrawn: boolean;
  /** The version's image, read; null when it has none or it couldn't be read. */
  readonly current: CurrentImage | null;
}

/** The editor's image field, in the photograph's card. */
interface ImageField {
  readonly images: EditorImages;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid: Invalid | undefined;
  /** Someone else changed the image too, saved meanwhile (rebase): the version's is theirs. */
  readonly collided: boolean;
}

/** A family's variants, drafts included; "unavailable" when they couldn't be read; null for a variant. */
export type Variants = { readonly items: readonly CatalogEntryBody[]; readonly more: boolean } | "unavailable" | null;

interface Shared {
  readonly entry: CatalogEntryBody;
  readonly category: string;
  readonly badge: string | null;
  /** The instant dates are written against. */
  readonly today: string;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  /** The viewer may archive (an administrator, or roles unknown: the API decides). */
  readonly canArchive: boolean;
  /** The shop's proposal the entry is prepared for (slice 4c, `?proposition=`), or null. */
  readonly proposal: string | null;
  /** The viewer may read the indexing jobs (an administrator, or roles unknown: the API decides). */
  readonly canIndex: boolean;
}

const START: EntryState = { view: "entry" };
const SECTION = () => t("catalog.section");
const BACK = "/catalogue/produits";
const hrefOf = (id: string) => `${BACK}/${encodeURIComponent(id)}`;

export function EntryFlow({
  entry,
  category,
  variants,
  badge,
  now,
  canPublish,
  canDiscard,
  canArchive,
  canEdit,
  canIndex = false,
  editor,
  created,
  proposal = null,
}: {
  readonly entry: CatalogEntryBody;
  readonly category: string;
  readonly variants: Variants;
  readonly badge: string | null;
  /** When the API answered (its Date header), or null. */
  readonly now: string | null;
  readonly canPublish: boolean;
  readonly canDiscard: boolean;
  readonly canArchive: boolean;
  readonly canEdit: boolean;
  /** The viewer may read the indexing jobs, where the entry's status line leads (S02 / Indexation). */
  readonly canIndex?: boolean;
  /** The editor's schema and family values; null when they couldn't be read. */
  readonly editor: Editor | null;
  /** The entry was just created (a new family or variant opens here). */
  readonly created: boolean;
  /** The shop's proposal the entry is prepared for (slice 4c), kept in the address. */
  readonly proposal?: string | null;
}) {
  const [state, act, pending] = useActionState(entryStep, START);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string>("entry");
  // "Brouillon créé" is said once: the address loses `?cree=1`, so a reload doesn't say it again;
  // it keeps the proposal the entry is prepared for.
  useEffect(() => {
    if (created) window.history.replaceState(null, "", forProposal(hrefOf(entry.id), proposal));
  }, [created, entry.id, proposal]);
  useEffect(() => {
    const failed =
      "problem" in state ||
      "missing" in state ||
      "notice" in state ||
      "invalid" in state ||
      "unchanged" in state ||
      "saved" in state;
    const moved = shown.current !== state.view;
    shown.current = state.view;
    // The button pressed was disabled while the step ran, so focus would be lost: a step that
    // failed and stayed shows what went wrong, a new step its title (T51).
    if (failed) document.getElementById("problem-title")?.focus();
    else if (moved) title.current?.focus();
  }, [state]);

  const shared: Shared = {
    entry,
    category,
    badge,
    today: now ?? entry.updated_at,
    act,
    pending,
    titleRef: title,
    canArchive,
    proposal,
    canIndex,
  };
  switch (state.view) {
    case "entry":
      if (canEdit && entry.state !== "archived" && latest(entry) !== undefined && editor !== null) {
        return (
          <EditorView
            {...shared}
            state={state}
            variants={variants}
            canPublish={canPublish}
            canDiscard={canDiscard}
            editor={editor}
            created={created}
          />
        );
      }
      return (
        <EntryView
          {...shared}
          state={state}
          variants={variants}
          canPublish={canPublish}
          canDiscard={canDiscard}
          unread={canEdit && entry.state !== "archived" && editor === null}
        />
      );
    case "preview":
      return blockingChecks(state.preview, state.duplicatesRefused === true).length > 0 ? (
        <ChecksView key={state.command.key} {...shared} state={state} />
      ) : (
        <ReadyView key={state.command.key} {...shared} state={state} />
      );
    case "published":
      return <PublishedView {...shared} record={state.record} note={state.note} />;
    case "discard":
      return <DiscardView {...shared} state={state} />;
    case "discarded":
      return <DiscardedView {...shared} record={state.record} />;
    case "refused":
      return (
        <>
          <PageHead section={SECTION()} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation={state.operation} scope="action" roles={state.roles} reference={state.reference}>
            <form action={act}>
              <button type="submit" name="intent" value="back" className="secondary-button">
                {t("catalog.entries.preview.back")}
              </button>
            </form>
          </Refused>
        </>
      );
  }
}

/** The fields every form sends: the entry and the version the page read (If-Match). */
function Target({ entry }: { readonly entry: CatalogEntryBody }) {
  return (
    <>
      <input type="hidden" name="entry" value={entry.id} />
      <input type="hidden" name="version" value={String(entry.version)} />
    </>
  );
}

/** "Variante exacte · var_x · version 2 brouillon · famille Smart TV 43 pouces": F18's line under the
 * title; the editor, whose title says the kind, leads with the entry's title instead. */
function entryLine(entry: CatalogEntryBody, lead?: string): string {
  const version = latest(entry);
  const status: "published" | "draft" | "archived" =
    entry.state === "archived" ? "archived" : entry.draft === undefined ? "published" : "draft";
  return [
    lead ?? kindWords(entry.kind, version),
    entry.id,
    ...(version === undefined
      ? []
      : [
          t("catalog.entries.entry.version", {
            number: version.number,
            status: t(`catalog.entries.entry.status.${status}`),
          }),
        ]),
    ...(entry.family === undefined ? [] : [t("catalog.entries.entry.family", { title: entry.family.title })]),
  ].join(" · ");
}

/** One field as F17 and F18 lay them out: its label above, its value in a box. */
function Field({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "fieldbox wide" : "fieldbox"}>
      <dt>{label}</dt>
      <dd className="readout">{children}</dd>
    </div>
  );
}

function VariantFields({ version }: { readonly version: EntryVersion }) {
  return (
    <>
      {version.generic === true ? null : (
        <>
          <Field label={t("catalog.entries.entry.fieldBrand")}>{version.brand ?? "—"}</Field>
          <Field label={t("catalog.entries.entry.fieldModel")}>{version.model ?? "—"}</Field>
        </>
      )}
      {version.grade === undefined ? null : (
        <Field label={t("catalog.entries.entry.fieldGrade")}>{version.grade}</Field>
      )}
      {version.gtin === undefined ? null : <Field label={t("catalog.entries.entry.fieldGtin")}>{version.gtin}</Field>}
      {version.attributes.map((attribute) => (
        <Field key={attribute.key} label={attribute.label}>
          {attribute.display}
        </Field>
      ))}
      {version.pack === undefined ? null : (
        <Field label={t("catalog.entries.entry.fieldPack")}>{capitalised(packText(version.pack))}</Field>
      )}
      <Field label={t("catalog.entries.entry.fieldConditions")}>{conditionsText(version.conditions) ?? "—"}</Field>
    </>
  );
}

function FamilyFields({ version, category }: { readonly version: EntryVersion; readonly category: string }) {
  const labels = new Map(version.attributes.map((a) => [a.key, a.label]));
  const required = (version.required_attribute_keys ?? []).map((key) => labels.get(key) ?? key);
  return (
    <>
      <Field label={t("catalog.entries.entry.fieldCategory")} wide>
        {category}
      </Field>
      <Field label={t("catalog.entries.entry.fieldFamilyValues")} wide>
        {version.attributes.length === 0 ? t("catalog.entries.entry.valuesNone") : attributesLine(version.attributes)}
      </Field>
      <Field label={t("catalog.entries.entry.fieldRequired")} wide>
        {required.length === 0 ? t("catalog.entries.entry.requiredNone") : required.join(" · ")}
      </Field>
    </>
  );
}

/** The line a published entry's fixed identity keeps (T64; CAT-07), when the new version keeps it. */
const unchanged = (kind: CatalogEntryBody["kind"], before: EntryVersion, after: EntryVersion) =>
  identityKept(kind, before, after)
    ? t(kind === "family" ? "catalog.entries.entry.unchangedFamily" : "catalog.entries.entry.unchangedVariant")
    : null;

/** An attempt that got no answer may have gone through: said until an answer settles it. */
function Doubt({
  step,
  unanswered,
  problem,
}: {
  readonly step: "publish" | "discard";
  readonly unanswered: string | undefined;
  readonly problem: Problem | undefined;
}) {
  if (unanswered === undefined || problem !== undefined) return null;
  return (
    <StatusPanel
      tone="neutral"
      role="status"
      titleId="doubt-title"
      icon="clock"
      title={t("catalog.entries.problem.unknownTitle")}
    >
      <p>
        {t(step === "discard" ? "catalog.entries.problem.unknownDiscard" : "catalog.entries.problem.unknownPublish")}
      </p>
    </StatusPanel>
  );
}

const NOTICE = {
  changed: ["catalog.entries.problem.changedTitle", "catalog.entries.problem.changed", "warning"],
  noDraft: ["catalog.entries.problem.noDraftTitle", "catalog.entries.problem.noDraft", "info"],
  archived: ["catalog.entries.edit.archivedTitle", "catalog.entries.edit.archived", "lock"],
} as const;

function noticePanel(notice: Notice | undefined, uncertain: boolean, problem: Problem | undefined, extra?: ReactNode) {
  if (notice !== undefined) {
    return (
      <StatusPanel
        tone="neutral"
        role="status"
        titleId="problem-title"
        icon={NOTICE[notice][2]}
        title={t(NOTICE[notice][0])}
      >
        <p>{t(NOTICE[notice][1])}</p>
        {uncertain ? <p>{t("catalog.entries.problem.maybeYours")}</p> : null}
        {extra}
      </StatusPanel>
    );
  }
  return problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />;
}

function EntryView({
  entry,
  category,
  badge,
  today,
  act,
  pending,
  titleRef,
  state,
  variants,
  canPublish,
  canDiscard,
  canArchive,
  proposal,
  canIndex,
  unread = false,
}: Shared & {
  readonly state: Extract<EntryState, { view: "entry" }>;
  readonly variants: Variants;
  readonly canPublish: boolean;
  readonly canDiscard: boolean;
  /** The editor couldn't be made: the category's schema or the family wasn't read. */
  readonly unread?: boolean;
}) {
  const version = latest(entry);
  const when = (at: string) => formatDateTime(at, { now: today });
  const before = entry.published;
  const after = entry.draft;
  const changes =
    before !== undefined && after !== undefined
      ? { lines: changesOf(before, after), kept: unchanged(entry.kind, before, after) }
      : null;
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={titleOf(entry)} titleRef={titleRef}>
        <p className="secondary">{entryLine(entry)}</p>
        <p className="badges">
          {stateWords(entry).map((word) => (
            <span key={word} className="badge">
              {word}
            </span>
          ))}
        </p>
      </PageHead>
      {noticePanel(state.notice, state.uncertain === true, state.problem)}
      {unread ? (
        <StatusPanel tone="neutral" role="status" icon="info" title={t("catalog.entries.edit.unreadTitle")}>
          <p>{t("catalog.entries.edit.unread")}</p>
          <Link className="link-button" href={forProposal(hrefOf(entry.id), proposal)} prefetch={false}>
            {t("common.retry")}
          </Link>
        </StatusPanel>
      ) : null}
      <div className="recordgrid">
        <div className="stack">
          {version === undefined ? null : (
            <section className="card" aria-labelledby="fields">
              <h2 id="fields" className="visually-hidden">
                {t("catalog.entries.entry.fields", { number: version.number })}
              </h2>
              <dl className="fieldgrid">
                {entry.kind === "family" ? (
                  <FamilyFields version={version} category={category} />
                ) : (
                  <VariantFields version={version} />
                )}
                <Field label={t("catalog.entries.entry.fieldAliases")} wide>
                  {version.aliases.length === 0 ? t("catalog.entries.entry.aliasesNone") : version.aliases.join(" · ")}
                </Field>
              </dl>
            </section>
          )}
          {changes === null ? null : (
            <section className="card" aria-labelledby="changes">
              <h2 id="changes">{t("catalog.entries.entry.changesTitle")}</h2>
              {changes.lines.length === 0 ? (
                <p>{t("catalog.entries.entry.changesNone")}</p>
              ) : (
                <ul className="plain-list">
                  {changes.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
              {changes.kept === null ? null : <p className="secondary">{changes.kept}</p>}
            </section>
          )}
          {variants === null ? null : <VariantsCard variants={variants} />}
        </div>
        <div className="stack">
          <ProposalCard entry={entry} proposal={proposal} />
          {version === undefined ? null : <PhotoCard entry={entry} version={version} />}
          <IndexCard entry={entry} canIndex={canIndex} />
          <VersionsCard entry={entry} when={when} />
          <UsageCard entry={entry} when={when} />
          <ArchiveLink entry={entry} canArchive={canArchive} />
          {entry.state === "archived" ? (
            <p className="secondary">{t("catalog.entries.entry.archivedBody")}</p>
          ) : entry.draft === undefined ? (
            <p className="secondary">{t("catalog.entries.entry.noDraft")}</p>
          ) : canPublish || canDiscard ? (
            <form action={act} className="card decision">
              <Target entry={entry} />
              <p className="secondary">
                {t(
                  entry.published === undefined
                    ? "catalog.entries.entry.neverPublished"
                    : "catalog.entries.entry.draftStudio",
                )}
              </p>
              {canPublish ? (
                <button type="submit" name="intent" value="check" className="primary" disabled={pending}>
                  {t("catalog.entries.entry.check")}
                </button>
              ) : null}
              {canDiscard ? (
                <button
                  type="submit"
                  name="intent"
                  value="discard-open"
                  className="secondary-button"
                  disabled={pending}
                >
                  {t("catalog.entries.entry.discard")}
                </button>
              ) : null}
            </form>
          ) : null}
          <Link className="link-button" href={BACK} prefetch={false}>
            {t("catalog.entries.entry.back")}
          </Link>
        </div>
      </div>
    </>
  );
}

/** The catalog photograph's card: its box and the approved image's label; in the editor, the image
 * field (part 7's F59). Its id is the anchor F27's "Choisir une image approuvée" leads to. */
function PhotoCard({
  entry,
  version,
  edit,
}: {
  readonly entry: CatalogEntryBody;
  readonly version: EntryVersion;
  readonly edit?: ImageField;
}) {
  if (edit !== undefined) {
    return (
      <div id="image" className="card">
        <ImageChoices version={version} edit={edit} />
      </div>
    );
  }
  return (
    <section id="image" className="card stack" aria-labelledby="photo">
      <h2 id="photo" className={entry.kind === "family" ? undefined : "visually-hidden"}>
        {t(entry.kind === "family" ? "catalog.entries.entry.photoFamily" : "catalog.entries.photo.title")}
      </h2>
      <CatalogPhoto kind={photoKind(version)} />
      <dl className="rows">
        <div className="row">
          <dt>{t("catalog.entries.photo.main")}</dt>
          <dd className="code">{imageText(version)}</dd>
        </div>
      </dl>
    </section>
  );
}

/**
 * The editor's image field (part 7's F59; cat §4.1, §8.2; T64, T71; FQ56): the image the version shows
 * in its square, kept unless another is chosen; the approved images of the library allowed on the
 * entry (any representative one, an exact one only on its own variant); and on `dev` the labelled
 * placeholder. None is offered once the version shows one: the contract can't take an image away. An
 * image withdrawn since is said in a panel, and no longer a choice: none is chosen until another is,
 * and the API refuses a draft that keeps it. The save sends the image only when it changed, and the
 * API decides (INVALID_REQUEST naming `image`, said here).
 */
function ImageChoices({ version, edit }: { readonly version: EntryVersion; readonly edit: ImageField }) {
  const { images, value, onChange, invalid, collided } = edit;
  const current = imageValueOf(version);
  const others = (images.choices ?? []).filter((choice) => libraryImage(choice.id) !== current);
  const placeholder = images.placeholder && current !== PLACEHOLDER_IMAGE;
  const withdrawn = images.withdrawn && version.image !== undefined;
  const radio = (option: string) => ({
    type: "radio" as const,
    name: "image",
    value: option,
    checked: value === option,
    onChange: () => {
      onChange(option);
    },
  });
  const words =
    version.image === undefined
      ? t(current === PLACEHOLDER_IMAGE ? "catalog.entries.photo.placeholder" : "catalog.entries.image.none")
      : choiceLine({ ...version.image, entry: images.current?.entry ?? null });
  const square = images.current?.square ?? null;
  const help =
    images.choices === null
      ? t(withdrawn ? "catalog.entries.image.unreadWithdrawn" : "catalog.entries.image.unread")
      : others.length === 0 && !placeholder
        ? t("catalog.entries.image.noOther")
        : images.more
          ? `${t("catalog.entries.image.help")} ${t("catalog.entries.image.more")}`
          : t("catalog.entries.image.help");
  return (
    <fieldset
      className="choices image-field"
      aria-invalid={invalid !== undefined}
      aria-describedby={[
        withdrawn ? "image-withdrawn-text" : null,
        "error-image",
        collided ? "note-image" : null,
        "help-image",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <legend className="legend-title">
        <h2>{t("catalog.entries.image.label")}</h2>
      </legend>
      <h3 id="image-current" className="field-label">
        {t(withdrawn ? "catalog.entries.image.currentWithdrawn" : "catalog.entries.image.current")}
      </h3>
      {square === null || version.image === undefined ? (
        <CatalogPhoto kind={photoKind(version)} square />
      ) : (
        <SquareFigure square={square} alt={square.alt} kind={version.image.kind} />
      )}
      {withdrawn ? (
        <CircleCard
          id="image-withdrawn"
          icon="warning"
          tone="warn"
          title={t("catalog.entries.image.withdrawnTitle")}
          level={3}
        >
          <p id="image-withdrawn-text">{t("catalog.entries.image.withdrawn")}</p>
        </CircleCard>
      ) : null}
      <label className="choice">
        <input
          {...radio(current)}
          {...(withdrawn ? { checked: false, disabled: true } : {})}
          aria-describedby="image-current"
        />
        <span className={version.image === undefined ? undefined : "code"}>{words}</span>
      </label>
      {others.map((choice) => (
        <label key={choice.id} className="choice photochoice">
          <input {...radio(libraryImage(choice.id))} />
          <ChoiceImage choice={choice} size={64} />
          <span className="code">{choiceLine(choice)}</span>
        </label>
      ))}
      {placeholder ? (
        <label className="choice">
          <input {...radio(PLACEHOLDER_IMAGE)} aria-describedby="help-placeholder" />
          <span>{t("catalog.entries.photo.placeholder")}</span>
        </label>
      ) : null}
      <p id="error-image" className="field-error" role="alert">
        {invalid === undefined ? null : invalidText("image", invalid)}
      </p>
      <FieldNote name="image" note={collided ? t("catalog.entries.edit.meanwhile", { value: words }) : undefined} />
      {placeholder ? (
        <p id="help-placeholder" className="secondary">
          {t("catalog.entries.image.placeholderHelp")}
        </p>
      ) : null}
      <p id="help-image" className="secondary">
        {help}
      </p>
      <Link className="link-button centred-link" href="/catalogue/photos" prefetch={false}>
        {t("catalog.entries.image.library")}
      </Link>
    </fieldset>
  );
}

/** "Versions conservées" (F25): the published version and the draft as rows, each with when it was
 * saved, and a variant's family. */
function VersionsCard({ entry, when }: { readonly entry: CatalogEntryBody; readonly when: (at: string) => string }) {
  return (
    <section className="card" aria-labelledby="versions">
      <h2 id="versions">{t("catalog.entries.entry.versionsTitle")}</h2>
      <dl className="rows">
        {entry.published === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.entries.entry.versionPublished", { number: entry.published.number })}</dt>
            <dd>{when(entry.published.published_at ?? entry.published.saved_at)}</dd>
          </div>
        )}
        {entry.draft === undefined ? null : (
          <div className="row">
            <dt>
              {t(
                entry.draft.ready_for_review
                  ? "catalog.entries.entry.versionReview"
                  : "catalog.entries.entry.versionDraft",
                { number: entry.draft.number },
              )}
            </dt>
            <dd>{when(entry.draft.saved_at)}</dd>
          </div>
        )}
        {entry.family === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.entries.entry.familyRow")}</dt>
            <dd>
              <Link href={hrefOf(entry.family.id)} prefetch={false}>
                {entry.family.title}
              </Link>
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}

/** F27's status line (Stage 2A; ADR-048; cat §3.2): whether search finds the published version by its
 * meaning, that exact and keyword search find it meanwhile, and the way to its jobs for whoever may read
 * them. Nothing for an entry the API gives no status (one never published). */
function IndexCard({ entry, canIndex }: { readonly entry: CatalogEntryBody; readonly canIndex: boolean }) {
  const status = indexStatusOf(entry.index_status);
  const number = entry.published?.number;
  if (status === null || number === undefined) return null;
  return (
    <section className="card stack" aria-labelledby="index-status">
      <h2 id="index-status" className="card-lead">
        {t("indexing.entry.title", { status: indexStatusWords(status) })}
      </h2>
      <p>{t(STATUS_BODY[status], { number: String(number) })}</p>
      {/* F27 writes it in the body's ink: what still works is the card's point. */}
      {status === "current" ? null : <p>{t("indexing.entry.keyword")}</p>}
      {canIndex ? (
        <Link className="secondary-button" href={statusHref(status)} prefetch={false}>
          {t("indexing.entry.open")}
        </Link>
      ) : null}
    </section>
  );
}

/** How the entry is used: the branches' registrations, its comparison key, a merge or an archive. */
function UsageCard({ entry, when }: { readonly entry: CatalogEntryBody; readonly when: (at: string) => string }) {
  return (
    <section className="card" aria-labelledby="usage">
      <h2 id="usage">{t("catalog.entries.entry.usageTitle")}</h2>
      <dl className="rows">
        <div className="row">
          <dt>{t("catalog.entries.entry.registrations")}</dt>
          <dd>{String(entry.registrations)}</dd>
        </div>
        {entry.equivalence_key === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.entries.entry.equivalence")}</dt>
            <dd className="code">{entry.equivalence_key}</dd>
          </div>
        )}
        {entry.merged_into === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.entries.entry.mergedInto")}</dt>
            <dd>
              <Link href={hrefOf(entry.merged_into.id)} prefetch={false}>
                {entry.merged_into.label}
              </Link>
            </dd>
          </div>
        )}
        {entry.archived_at === undefined ? null : (
          <div className="row">
            <dt>{t("catalog.entries.entry.archivedAt")}</dt>
            <dd>{when(entry.archived_at)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

/** "Archiver l'entrée", to F22's preview: a published entry not archived yet, for an administrator
 * (handoff 3's F18 draws no archive control; its place here is the web lane's). */
function ArchiveLink({ entry, canArchive }: { readonly entry: CatalogEntryBody; readonly canArchive: boolean }) {
  if (!canArchive || entry.state === "archived" || entry.published === undefined) return null;
  return (
    <Link className="secondary-button" href={`${hrefOf(entry.id)}/archiver`} prefetch={false}>
      {t("catalog.entries.entry.archive")}
    </Link>
  );
}

/** An address in the catalog, with the shop's proposal it works for (slice 4c), when there is one. */
const forProposal = (href: string, proposal: string | null) =>
  proposal === null ? href : `${href}${href.includes("?") ? "&" : "?"}proposition=${encodeURIComponent(proposal)}`;

/** Where a new variant of this family, or another entry beside this one, is created. */
const newVariantHref = (familyId: string, proposal: string | null = null) =>
  forProposal(`${BACK}/nouvelle-variante?famille=${encodeURIComponent(familyId)}`, proposal);

/**
 * "Proposition d’une boutique" (slice 4c; built from components): an entry made for a shop's
 * proposal shows the way back to it. A variant goes back to the proposal's approval with it chosen
 * (`?approuver=`; the proposal's page reads it and says if it can't be chosen yet); a family offers
 * to add the proposal's variant to it.
 */
function ProposalCard({ entry, proposal }: { readonly entry: CatalogEntryBody; readonly proposal: string | null }) {
  if (proposal === null) return null;
  const back = `/catalogue/${encodeURIComponent(proposal)}`;
  if (entry.kind === "family") {
    return (
      <section className="card" aria-labelledby="for-proposal">
        <h2 id="for-proposal">{t("catalog.entries.proposal.title")}</h2>
        <p>{t("catalog.entries.proposal.family", { id: proposal })}</p>
        {entry.state === "archived" ? null : (
          <Link className="secondary-button wide-button" href={newVariantHref(entry.id, proposal)} prefetch={false}>
            {t("catalog.entries.proposal.addVariant")}
          </Link>
        )}
        <Link className="link-button" href={back} prefetch={false}>
          {t("catalog.entries.proposal.back")}
        </Link>
      </section>
    );
  }
  return (
    <section className="card" aria-labelledby="for-proposal">
      <h2 id="for-proposal">{t("catalog.entries.proposal.title")}</h2>
      <p>
        {t(
          entry.published === undefined
            ? "catalog.entries.proposal.variant"
            : "catalog.entries.proposal.variantPublished",
          { id: proposal },
        )}
      </p>
      <Link
        className="secondary-button wide-button"
        href={`${back}?approuver=${encodeURIComponent(entry.id)}`}
        prefetch={false}
      >
        {t("catalog.entries.proposal.back")}
      </Link>
    </section>
  );
}
const anotherHref = (entry: CatalogEntryBody) =>
  entry.kind === "family"
    ? `${BACK}/nouvelle-famille?categorie=${encodeURIComponent(entry.category_id)}`
    : entry.family === undefined
      ? null
      : newVariantHref(entry.family.id);

/** What a save said: saved, nothing to save, the fields refused, no answer, or the API's refusal. */
function SaveOutcome({
  state,
  dirty,
  created,
  rebased,
}: {
  readonly state: Extract<EntryState, { view: "entry" }>;
  readonly dirty: boolean;
  readonly created: boolean;
  /** What the entry read again did to the form's changes. */
  readonly rebased: { readonly dropped: boolean; readonly collided: boolean };
}) {
  if (state.notice === "changed" && state.saving === true) {
    return (
      <StatusPanel
        tone="critical"
        role="status"
        titleId="problem-title"
        icon="warning"
        title={t("catalog.entries.problem.changedTitle")}
      >
        <p>{t("catalog.entries.edit.changed")}</p>
        {state.uncertain === true ? <p>{t("catalog.entries.problem.maybeYours")}</p> : null}
        {dirty ? <p>{t("catalog.entries.edit.changedKept")}</p> : null}
        {rebased.collided ? <p>{t("catalog.entries.edit.changedCollided")}</p> : null}
        {rebased.dropped ? <p>{t("catalog.entries.edit.changedDropped")}</p> : null}
      </StatusPanel>
    );
  }
  if (state.notice !== undefined) return noticePanel(state.notice, state.uncertain === true, undefined);
  if (state.saved !== undefined) {
    return (
      <StatusPanel
        tone="neutral"
        role="status"
        titleId="problem-title"
        icon="check"
        title={t("catalog.entries.edit.savedTitle")}
      >
        <p>{t("catalog.entries.edit.saved", { number: state.saved.number })}</p>
      </StatusPanel>
    );
  }
  if (state.unchanged === true) {
    return (
      <StatusPanel
        tone="neutral"
        role="status"
        titleId="problem-title"
        icon="info"
        title={t("catalog.entries.edit.unchangedTitle")}
      >
        <p>{t("catalog.entries.edit.unchanged")}</p>
      </StatusPanel>
    );
  }
  if (state.invalid !== undefined) {
    const elsewhere = Object.entries(state.invalid).filter(([name]) => !placed(name));
    return (
      <StatusPanel
        tone="critical"
        role="alert"
        titleId="problem-title"
        icon="warning"
        title={t("catalog.entries.edit.invalidTitle")}
      >
        <p>{t("catalog.entries.edit.invalidBody")}</p>
        {elsewhere.map(([name, why]) => (
          <p key={name}>{name === "form" ? t("catalog.entries.edit.invalidForm") : invalidText(name, why)}</p>
        ))}
      </StatusPanel>
    );
  }
  if (state.problem?.kind === "unsaved") {
    return (
      <StatusPanel
        tone="critical"
        role="alert"
        titleId="problem-title"
        icon="clock"
        title={t("catalog.entries.problem.unknownTitle")}
      >
        <p>{t("catalog.entries.edit.unsaved")}</p>
        <p className="secondary">{t("common.help")}</p>
      </StatusPanel>
    );
  }
  if (state.problem !== undefined) {
    return <ProblemPanel problem={state.problem} step={state.saving === true ? "save" : "preview"} />;
  }
  if (created) {
    return (
      <StatusPanel tone="neutral" role="status" icon="check" title={t("catalog.entries.edit.createdTitle")}>
        <p>{t("catalog.entries.edit.created")}</p>
      </StatusPanel>
    );
  }
  return null;
}

/** The editor's form: the version it started from (`base`), what the operator typed (`values`), and,
 * once the entry was read again under the operator's changes, the version saved meanwhile for the
 * fields both changed (`collided`) and whether a change was dropped as fixed now. */
interface EditorForm {
  readonly version: CatalogEntryBody["version"];
  readonly base: FormValues | null;
  readonly values: FormValues | null;
  readonly meanwhile: FormValues | null;
  readonly collided: ReadonlySet<string>;
  readonly dropped: boolean;
}

const FRESH = { meanwhile: null, collided: new Set<string>(), dropped: false } as const;

/** F17 and F18: an entry's editor, for an administrator while the entry isn't archived. */
function EditorView({
  entry,
  category,
  badge,
  today,
  act,
  pending,
  titleRef,
  state,
  variants,
  canPublish,
  canDiscard,
  canArchive,
  editor,
  created,
  proposal,
  canIndex,
}: Shared & {
  readonly state: Extract<EntryState, { view: "entry" }>;
  readonly variants: Variants;
  readonly canPublish: boolean;
  readonly canDiscard: boolean;
  readonly editor: Editor;
  readonly created: boolean;
}) {
  const { schema, family } = editor;
  const version = latest(entry);
  const start = startOf(entry);
  const fixed = fixedOf(entry);
  const hydrated = useHydrated();
  const [form, setForm] = useState<EditorForm>(() => ({
    ...FRESH,
    version: entry.version,
    base: start,
    values: start,
  }));
  // The entry read again (a save that went through, a conflict, another step): the form starts
  // from the version now, with only what the operator changed laid over it, unless the save that
  // made this version was theirs; a change the published version now fixes is dropped, and one
  // someone else made too is said beside its field.
  let current = form;
  if (form.version !== entry.version) {
    if (start === null || form.base === null || form.values === null || state.saved?.version === entry.version) {
      current = { ...FRESH, version: entry.version, base: start, values: start };
    } else {
      const next = rebase(form.base, form.values, start, fixed);
      current = {
        version: entry.version,
        base: start,
        values: next.values,
        meanwhile: next.collided.length === 0 ? null : start,
        collided: new Set(next.collided),
        dropped: next.dropped.length > 0,
      };
    }
    setForm(current);
  }
  // The form as a refusal found it: a field changed since no longer says it was refused.
  const [refused, setRefused] = useState<{ readonly from: EntryState; readonly values: FormValues } | null>(null);
  let found = refused;
  if (state.invalid !== undefined && current.values !== null && refused?.from !== state) {
    found = { from: state, values: current.values };
    setRefused(found);
  }
  if (version === undefined || current.values === null || current.base === null) return null;
  const values = current.values;
  const dirty = !sameValues(current.base, values);
  const when = (at: string) => formatDateTime(at, { now: today });
  const before = entry.published;
  const after = entry.draft;
  const changes =
    before !== undefined && after !== undefined
      ? { lines: changesOf(before, after, editor.images.withdrawn), kept: unchanged(entry.kind, before, after) }
      : null;
  const listed = new Set(schema.map((a) => a.key));
  const invalid = stillInvalid(state.invalid, found?.from === state ? found.values : null, values);
  const heading =
    entry.kind === "family"
      ? "catalog.entries.edit.titleFamily"
      : version.generic === true
        ? "catalog.entries.edit.titleGeneric"
        : "catalog.entries.edit.titleExact";
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={t(heading)} titleRef={titleRef}>
        <p className="secondary">{entryLine(entry, titleOf(entry))}</p>
        <p className="badges">
          {stateWords(entry).map((word) => (
            <span key={word} className="badge">
              {word}
            </span>
          ))}
        </p>
      </PageHead>
      <SaveOutcome
        state={state}
        dirty={dirty}
        created={created}
        rebased={{ dropped: current.dropped, collided: current.collided.size > 0 }}
      />
      <form
        action={act}
        onSubmit={sendWith(act)}
        className="recordgrid"
        noValidate
        onKeyDown={(event) => {
          // Enter in a field saves a change; with nothing changed it sends nothing, rather than
          // the checks the first button of a clean form opens.
          if (event.key === "Enter" && !dirty && event.target instanceof HTMLInputElement) event.preventDefault();
        }}
      >
        <Target entry={entry} />
        <div className="stack">
          <section className="card" aria-labelledby="fields">
            <h2 id="fields" className="visually-hidden">
              {t("catalog.entries.edit.fields", { number: version.number })}
            </h2>
            <EntryFields
              kind={entry.kind}
              generic={version.generic === true}
              schema={schema}
              values={values}
              onChange={(next) => {
                setForm({ ...current, values: next });
              }}
              invalid={invalid}
              locks={fixed}
              locked={family}
              stated={version.attributes}
              kept={version.attributes.filter((a) => !listed.has(a.key))}
              meanwhile={current.meanwhile === null ? null : { values: current.meanwhile, collided: current.collided }}
              category={category}
              another={anotherHref(entry)}
              pending={pending}
            />
          </section>
          {changes === null ? null : (
            <section className="card" aria-labelledby="changes">
              <h2 id="changes">{t("catalog.entries.entry.changesTitle")}</h2>
              {changes.lines.length === 0 ? (
                <p>{t("catalog.entries.entry.changesNone")}</p>
              ) : (
                <ul className="plain-list">
                  {changes.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
              {changes.kept === null ? null : <p className="secondary">{changes.kept}</p>}
            </section>
          )}
        </div>
        <div className="stack">
          <ProposalCard entry={entry} proposal={proposal} />
          <PhotoCard
            entry={entry}
            version={version}
            edit={{
              images: editor.images,
              value: values.image,
              onChange: (image) => {
                setForm({ ...current, values: { ...values, image } });
              },
              invalid: invalid?.["image"],
              collided: current.collided.has("image"),
            }}
          />
          <IndexCard entry={entry} canIndex={canIndex} />
          {variants === null ? (
            <VersionsCard entry={entry} when={when} />
          ) : (
            <VariantsCard variants={variants} add={newVariantHref(entry.id, proposal)} />
          )}
          {/* F25's actions, in their own card with the way back. Each button keeps its own key:
              "Annuler les modifications" never becomes, under the press that made the form clean, the
              submit button that took its place. */}
          <div className="card decision">
            {dirty ? (
              <>
                <p className="secondary">
                  {t(entry.draft === undefined ? "catalog.entries.edit.saveNew" : "catalog.entries.edit.saveFirst")}
                </p>
                <button key="save" type="submit" name="intent" value="save" className="primary" disabled={pending}>
                  {t("catalog.entries.edit.save")}
                </button>
                <button
                  key="reset"
                  type="button"
                  className="secondary-button"
                  disabled={pending}
                  onClick={() => {
                    setForm({ ...FRESH, version: current.version, base: current.base, values: current.base });
                  }}
                >
                  {t("catalog.entries.edit.reset")}
                </button>
              </>
            ) : entry.draft === undefined ? (
              <p className="secondary">{t("catalog.entries.edit.noDraft")}</p>
            ) : (
              <>
                <p className="secondary">
                  {t(
                    entry.published === undefined
                      ? "catalog.entries.entry.neverPublished"
                      : "catalog.entries.entry.draftStudio",
                  )}
                </p>
                {/* Telling a changed form from a clean one takes the scripts: before they run, the
                    checks would be of the draft as saved, whatever was typed, so they wait. */}
                {canPublish ? (
                  <button
                    key="check"
                    type="submit"
                    name="intent"
                    value="check"
                    className="primary"
                    disabled={pending || !hydrated}
                  >
                    {t("catalog.entries.entry.check")}
                  </button>
                ) : null}
                {canDiscard ? (
                  <button
                    key="discard"
                    type="submit"
                    name="intent"
                    value="discard-open"
                    className="secondary-button"
                    disabled={pending}
                  >
                    {t("catalog.entries.entry.discard")}
                  </button>
                ) : null}
              </>
            )}
            <Link className="link-button centred-link" href={BACK} prefetch={false}>
              {t("catalog.entries.entry.back")}
            </Link>
          </div>
          {variants === null ? null : <VersionsCard entry={entry} when={when} />}
          <UsageCard entry={entry} when={when} />
          <ArchiveLink entry={entry} canArchive={canArchive} />
        </div>
      </form>
    </>
  );
}

function VariantsCard({
  variants,
  add = null,
}: {
  readonly variants: Exclude<Variants, null>;
  /** Where "Ajouter une variante" goes, for an administrator. */
  readonly add?: string | null;
}) {
  return (
    <section className="card" aria-labelledby="variants">
      <h2 id="variants">{t("catalog.entries.entry.variantsTitle")}</h2>
      {variants === "unavailable" ? (
        <p>{t("catalog.entries.entry.variantsUnavailable")}</p>
      ) : variants.items.length === 0 ? (
        <p>{t("catalog.entries.entry.variantsNone")}</p>
      ) : (
        <>
          <ul className="plain-list">
            {variants.items.map((variant) => (
              <li key={variant.id}>
                <Link className="link-button" href={hrefOf(variant.id)} prefetch={false}>
                  {titleOf(variant)}
                  <Icon name="chevron" />
                </Link>
                <span className="secondary"> {stateWords(variant).join(" · ")}</span>
              </li>
            ))}
          </ul>
          {variants.more ? <p className="secondary">{t("catalog.entries.entry.variantsMore")}</p> : null}
        </>
      )}
      {add === null ? null : (
        <Link className="secondary-button wide-button" href={add} prefetch={false}>
          {t("catalog.entries.edit.addVariant")}
        </Link>
      )}
    </section>
  );
}

/** Why a step didn't go through, in its words: what happened, what changed (nothing, or perhaps the
 * step itself when no answer came), and the reference. A refusal while an earlier attempt is in doubt
 * (`doubt`) says so, never that nothing changed. */
function ProblemPanel({
  problem,
  step,
  doubt = false,
}: {
  readonly problem: Problem;
  readonly step: "preview" | "publish" | "discard" | "save";
  readonly doubt?: boolean;
}) {
  const unknown = problem.kind === "unreachable";
  const title = unknown
    ? "catalog.entries.problem.unknownTitle"
    : problem.kind === "stale" || problem.kind === "checks"
      ? "catalog.entries.problem.publishTitle"
      : step === "save"
        ? "catalog.entries.edit.invalidTitle"
        : step === "publish"
          ? "catalog.entries.problem.publishTitle"
          : step === "discard"
            ? "catalog.entries.problem.discardTitle"
            : "catalog.entries.problem.previewTitle";
  return (
    <StatusPanel
      tone="critical"
      role="alert"
      titleId="problem-title"
      icon={unknown ? "clock" : "warning"}
      title={t(title)}
    >
      {problem.kind === "unreachable" ? (
        <p>
          {t(
            step === "publish"
              ? "catalog.entries.problem.unknownPublish"
              : step === "discard"
                ? "catalog.entries.problem.unknownDiscard"
                : doubt
                  ? "common.noAnswer"
                  : "catalog.entries.problem.unknownPreview",
          )}
        </p>
      ) : null}
      {problem.kind === "unreachable" && doubt && step !== "publish" && step !== "discard" ? (
        <p className="strong">{t("common.earlier")}</p>
      ) : null}
      {problem.kind === "gone" ? <p>{t("catalog.entries.problem.gone")}</p> : null}
      {problem.kind === "stale" ? <p>{t("catalog.entries.problem.stale")}</p> : null}
      {problem.kind === "checks" ? (
        <>
          <p>{t("catalog.entries.problem.checksFailed")}</p>
          {problem.checks.length === 0 ? null : (
            <p>{t("catalog.entries.problem.checksNamed", { checks: problem.checks.map(checkWords).join(" · ") })}</p>
          )}
        </>
      ) : null}
      {(problem.kind === "checks" || problem.kind === "stale") && problem.unread === true ? (
        <p>{t("catalog.entries.problem.unread")}</p>
      ) : null}
      {problem.kind === "refused" ? (
        <>
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          {problem.reference === null ? null : (
            <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
          )}
        </>
      ) : null}
      {problem.kind === "unreachable" || problem.kind === "refused" ? (
        <p className="secondary">{t("common.help")}</p>
      ) : null}
    </StatusPanel>
  );
}

/** A duplicate the check lists: a probable one (F19's "Doublon probable"), or an entry whose name,
 * label or identity the catalog already holds, which naming doesn't resolve (FQ78); its title and id,
 * and a way to open it in a new window. Merging is an explicit decision, never automatic. */
function DuplicateCard({
  duplicate,
  children,
}: {
  readonly duplicate: PublishPreviewBody["duplicates"][number];
  readonly children?: ReactNode;
}) {
  const id = `duplicate-${duplicate.id}`;
  const probable = isNameable(duplicate);
  const lead = t(probable ? "catalog.entries.preview.duplicateTitle" : "catalog.entries.preview.heldTitle");
  // The lead is in the heading for a screen reader too, so moving by heading tells a held entry
  // from a probable duplicate.
  return (
    <section className="card" aria-labelledby={id}>
      <p className="badges" aria-hidden="true">
        <span className="badge">{lead}</span>
      </p>
      <h2 id={id} className="card-lead">
        <span className="visually-hidden">{t("catalog.entries.preview.headingLead", { lead })}</span>
        {duplicate.title}
      </h2>
      <p className="secondary code">
        {[t(`catalog.entries.kindWord.${duplicate.kind === "family" ? "family" : "exact"}`), duplicate.id].join(" · ")}
      </p>
      <p>{t(probable ? "catalog.entries.preview.duplicateBody" : "catalog.entries.preview.heldBody")}</p>
      <a className="secondary-button wide" href={hrefOf(duplicate.id)} target="_blank" rel="noopener noreferrer">
        {t("catalog.entries.preview.duplicateOpen")}
        <span className="visually-hidden"> {t("catalog.entries.preview.newWindow")}</span>
      </a>
      {children}
      <p className="secondary">{t("catalog.entries.preview.duplicateNote")}</p>
    </section>
  );
}

/** F19: a check failed that naming probable duplicates doesn't resolve, so nothing can be published
 * yet. */
function ChecksView({ entry, badge, act, pending, titleRef, state }: Shared & { readonly state: PreviewState }) {
  const { preview } = state;
  const refusedNamed = state.duplicatesRefused === true;
  const blocking = blockingChecks(preview, refusedNamed);
  const stop = duplicatesStop(preview, refusedNamed);
  const ordered = [...preview.checks].sort((a, b) => CHECKS.indexOf(a.check) - CHECKS.indexOf(b.check));
  // F28: an entry the catalog holds first, the probable duplicates after it, each in the API's order.
  const listed = [...preview.duplicates].sort((a, b) => Number(isNameable(a)) - Number(isNameable(b)));
  const [note, setNote] = useState(state.note);
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={t("catalog.entries.preview.titleBlocked")} titleRef={titleRef}>
        <p className="secondary">
          {t("catalog.entries.preview.subBlocked", {
            kind: kindWords(entry.kind, latest(entry)),
            title: titleOf(entry),
            number: preview.draft_number,
          })}
        </p>
      </PageHead>
      <Doubt step="publish" unanswered={state.unanswered} problem={state.problem} />
      {state.problem === undefined ? null : (
        <ProblemPanel
          problem={state.problem}
          step={state.problem.kind === "checks" || state.problem.kind === "stale" ? "publish" : "preview"}
          doubt={state.unanswered !== undefined}
        />
      )}
      <div className="recordgrid">
        <div className="stack">
          {listed.map((duplicate) => (
            <DuplicateCard key={duplicate.id} duplicate={duplicate} />
          ))}
          <section className="card" aria-labelledby="checks">
            <h2 id="checks">{t("catalog.entries.preview.checksTitle")}</h2>
            <ul className="checklist">
              {ordered.map((check) => (
                <li key={check.check} className={check.passed ? "passed" : "failed"}>
                  <Icon name={check.passed ? "check" : "warning"} />
                  <span>{checkWords(check.check)}</span>
                  <span className="badge">
                    {t(check.passed ? "catalog.entries.preview.passed" : "catalog.entries.preview.failed")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="stack">
          {blocking.map((check) => (
            <FixCard key={check} check={check} stop={stop} />
          ))}
          <section className="card" aria-labelledby="unavailable">
            <h2 id="unavailable">{t("catalog.entries.preview.unavailableTitle")}</h2>
            <p>{t("catalog.entries.preview.unavailableBody")}</p>
            <form action={act} className="decision">
              <Target entry={entry} />
              {/* F30: the note typed for the publication stays, and goes with "Vérifier à nouveau". */}
              <ReasonField
                label={t("catalog.entries.preview.noteLabel")}
                help={t("catalog.entries.preview.noteHelp")}
                missing={t("catalog.entries.preview.noteTooLong")}
                placeholder={t("catalog.entries.preview.notePlaceholder")}
                value={note}
                required={false}
                invalid={false}
                onChange={setNote}
                onBlur={() => undefined}
              />
              <button type="submit" name="intent" value="again" className="secondary-button" disabled={pending}>
                {t("catalog.entries.preview.again")}
              </button>
              <button type="submit" name="intent" value="back" className="link-button centred-link" disabled={pending}>
                {t("catalog.entries.preview.fix")}
              </button>
              <button type="button" className="primary" disabled>
                {t("catalog.entries.preview.publishDisabled")}
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}

/** What to do about one blocking check. The duplicates' card says why naming doesn't resolve them:
 * an entry the catalog holds, listed; more than one publication names; or a cause the preview lists
 * no entry for. */
const STOP_WORDS = { held: "duplicates", tooMany: "duplicatesTooMany", unlisted: "duplicatesUnlisted" } as const;

function FixCard({ check, stop }: { readonly check: BlockingCheck; readonly stop: DuplicatesStop | null }) {
  const words = check === "duplicates" ? STOP_WORDS[stop ?? "unlisted"] : check;
  return (
    <CircleCard id={`fix-${check}`} icon="warning" tone="warn" title={t(`catalog.entries.fix.${words}.title`)}>
      <p>{t(`catalog.entries.fix.${words}.body`)}</p>
    </CircleCard>
  );
}

/** F20's two phones: the public card as a buyer's catalog result, and as a row of a branch's Mes
 * produits (a family is never registered, so it has the first only, FQ53). They show the API's card,
 * exactly as it will read; the buttons in them are pictures, not controls. */
function CardPreviews({ card }: { readonly card: Card }) {
  const head = (
    <div className="mediahead">
      <div>
        <h3>{card.title}</h3>
        <p className="secondary">{attributesLine(card.attributes)}</p>
      </div>
      <CatalogPhoto kind={card.image?.kind ?? "missing"} compact />
    </div>
  );
  return (
    <section className="stack" aria-labelledby="cards">
      <h2 id="cards" className="visually-hidden">
        {t("catalog.entries.preview.cardsTitle")}
      </h2>
      <div className="equalgrid">
        <figure
          className="phonepreview"
          aria-label={t("catalog.entries.preview.previewLabel", { label: t("catalog.entries.preview.buyerLabel") })}
        >
          <div className="card">
            <p className="card-lead">{t("catalog.entries.preview.buyerLabel")}</p>
            {head}
            {card.kind === "variant" ? (
              <>
                <p className="secondary">{versionLine("variant", card)}</p>
                <span className="button-look">{t("catalog.entries.preview.choose")}</span>
              </>
            ) : (
              <>
                {card.variants === undefined ? null : (
                  <p className="secondary">
                    {card.variants.length === 1
                      ? t("catalog.entries.preview.familyVariantsOne")
                      : t("catalog.entries.preview.familyVariantsMany", { count: card.variants.length })}
                  </p>
                )}
                <p className="secondary">{t("catalog.entries.preview.familyNote")}</p>
              </>
            )}
          </div>
        </figure>
        {card.kind === "variant" ? (
          <figure
            className="phonepreview"
            aria-label={t("catalog.entries.preview.previewLabel", { label: t("catalog.entries.preview.shopLabel") })}
          >
            <div className="card">
              <p className="card-lead">{t("catalog.entries.preview.shopLabel")}</p>
              {head}
              <span className="badge">{t("catalog.entries.preview.active")}</span>
              <dl className="rows">
                <div className="row">
                  <dt>{t("catalog.entries.preview.soldAs")}</dt>
                  <dd>{conditionsText(card.conditions) ?? "—"}</dd>
                </div>
                <div className="row">
                  <dt>{t("catalog.entries.preview.availability")}</dt>
                  <dd>{t("catalog.entries.preview.availabilityUnknown")}</dd>
                </div>
              </dl>
              <span className="link-look">
                {t("catalog.entries.preview.manage")}
                <Icon name="chevron" />
              </span>
            </div>
          </figure>
        ) : null}
      </div>
    </section>
  );
}

function missingText(missing: PublishMissing): string {
  switch (missing.kind) {
    case "checks":
      return t("catalog.entries.problem.checksNamed", { checks: missing.checks.map(checkWords).join(" · ") });
    case "duplicates":
      return t("catalog.entries.preview.duplicatesMissing");
    case "note":
      return t("catalog.entries.preview.noteTooLong");
  }
}

/** F20: every check but the probable duplicates passed. Each probable duplicate is named a different
 * product before publishing, or the operator goes back to merge instead. */
function ReadyView({ entry, badge, act, pending, titleRef, state }: Shared & { readonly state: PreviewState }) {
  const { preview } = state;
  const [ticked, setTicked] = useState<readonly string[]>(state.ticked);
  const [note, setNote] = useState(state.note);
  const probable = probableDuplicates(preview);
  const count = probable.length;
  const sub =
    count === 0
      ? t("catalog.entries.preview.subReady", { id: entry.id, number: preview.draft_number })
      : count === 1
        ? t("catalog.entries.preview.subDuplicatesOne", { id: entry.id, number: preview.draft_number })
        : t("catalog.entries.preview.subDuplicatesMany", { id: entry.id, number: preview.draft_number, count });
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={t("catalog.entries.preview.titleReady")} titleRef={titleRef}>
        <p className="secondary">{sub}</p>
      </PageHead>
      <Doubt step="publish" unanswered={state.unanswered} problem={state.problem} />
      {state.problem === undefined ? null : (
        <ProblemPanel problem={state.problem} step="publish" doubt={state.unanswered !== undefined} />
      )}
      {state.missing === undefined ? null : (
        <StatusPanel
          tone="critical"
          role="alert"
          titleId="problem-title"
          icon="warning"
          title={t("catalog.entries.problem.publishTitle")}
        >
          <p>{missingText(state.missing)}</p>
        </StatusPanel>
      )}
      <form action={act} className="stack">
        <Target entry={entry} />
        {count === 0 ? null : (
          <fieldset className="stack plain-fieldset">
            <legend className="visually-hidden">{t("catalog.entries.preview.duplicatesLegend")}</legend>
            {probable.map((duplicate) => (
              <DuplicateCard key={duplicate.id} duplicate={duplicate}>
                <label className="checkline">
                  <input
                    type="checkbox"
                    name="not_duplicate"
                    value={duplicate.id}
                    checked={ticked.includes(duplicate.id)}
                    onChange={(event) => {
                      const on = event.target.checked;
                      setTicked((now) => (on ? [...now, duplicate.id] : now.filter((id) => id !== duplicate.id)));
                    }}
                  />
                  <span>{t("catalog.entries.preview.notDuplicate")}</span>
                </label>
              </DuplicateCard>
            ))}
          </fieldset>
        )}
        <CardPreviews card={preview.card} />
        <div className="publish-line">
          <div className="stack">
            <ReasonField
              label={t("catalog.entries.preview.noteLabel")}
              help={t("catalog.entries.preview.noteHelp")}
              missing={t("catalog.entries.preview.noteTooLong")}
              placeholder={t("catalog.entries.preview.notePlaceholder")}
              value={note}
              required={false}
              invalid={state.missing?.kind === "note"}
              onChange={setNote}
              onBlur={() => undefined}
            />
          </div>
          <button type="submit" name="intent" value="publish" className="primary" disabled={pending}>
            {t("catalog.entries.preview.publish", { number: preview.draft_number })}
          </button>
        </div>
        <OperatorLine operation="publishCatalogEntry" effect="access.takesEffect" />
        <div>
          <button type="submit" name="intent" value="back" className="secondary-button" disabled={pending}>
            {t("catalog.entries.preview.back")}
          </button>
        </div>
      </form>
    </>
  );
}

/** F21: the version published, what it changed from the one before (the entry as the page read it),
 * the action as recorded, and what every publication keeps (T64, T72). */
function PublishedView({
  entry,
  badge,
  today,
  act,
  pending,
  titleRef,
  record,
  note,
  proposal,
}: Shared & { readonly record: CatalogEntryBody; readonly note: string | null }) {
  const published = record.published;
  const number = published?.number ?? 0;
  const before = entry.published !== undefined && entry.published.number < number ? entry.published : undefined;
  const changes = before === undefined || published === undefined ? null : changesOf(before, published);
  const kept = before === undefined || published === undefined ? null : unchanged(record.kind, before, published);
  const who = published?.published_by?.display_name ?? t("catalog.entries.publishedView.unnamed");
  const at = published?.published_at ?? record.updated_at;
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={t("catalog.entries.publishedView.title")} titleRef={titleRef}>
        <p className="secondary">{t("catalog.entries.publishedView.sub", { id: record.id, number })}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard
            id="published"
            icon="check"
            tone="confirmed"
            title={t("catalog.entries.publishedView.cardTitle", { number })}
          >
            <p>
              {t(
                record.kind === "family"
                  ? "catalog.entries.publishedView.bodyFamily"
                  : "catalog.entries.publishedView.body",
              )}
            </p>
          </CircleCard>
          {published === undefined ? null : (
            <section className="card" aria-labelledby="change">
              <div className="mediahead">
                <div>
                  <p className="strong">{published.title}</p>
                  <p className="secondary">{attributesLine(published.attributes)}</p>
                </div>
                <CatalogPhoto kind={photoKind(published)} compact />
              </div>
              <h2 id="change">{t("catalog.entries.publishedView.changeTitle")}</h2>
              {changes === null ? (
                <p>{t("catalog.entries.publishedView.first")}</p>
              ) : (
                <>
                  {changes.length === 0 ? (
                    <p>{t("catalog.entries.entry.changesNone")}</p>
                  ) : (
                    <ul className="plain-list">
                      {changes.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  )}
                  {kept === null ? null : <p>{kept}</p>}
                </>
              )}
              {before === undefined ? null : (
                <dl className="rows">
                  <div className="row">
                    <dt>{t("catalog.entries.publishedView.oldVersion")}</dt>
                    <dd>{t("catalog.entries.publishedView.oldKept", { number: before.number })}</dd>
                  </div>
                </dl>
              )}
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card audit" aria-labelledby="audit">
            <h2 id="audit" className="card-lead">
              {t("catalog.entries.publishedView.auditTitle")}
            </h2>
            <p className="secondary">
              {t("catalog.entries.publishedView.auditBy", { who, when: formatDateTime(at, { now: today }) })}
            </p>
            <p>{note ?? t("catalog.entries.publishedView.noNote")}</p>
          </section>
          <ProposalCard entry={record} proposal={proposal} />
          <form action={act}>
            <button type="submit" name="intent" value="back" className="secondary-button wide" disabled={pending}>
              {t("catalog.entries.publishedView.open")}
            </button>
          </form>
          <section className="panel status neutral with-icon">
            <Icon name="info" />
            <p>{t("catalog.entries.publishedView.kept")}</p>
          </section>
        </div>
      </div>
    </>
  );
}

/** The discard's confirmation (no frame: built from components): what stays, and what becomes of
 * an entry never published. */
function DiscardView({ entry, badge, act, pending, titleRef, state }: Shared & { readonly state: DiscardState }) {
  const draft = entry.draft;
  return (
    <>
      <PageHead section={SECTION()} badge={badge} title={t("catalog.entries.discardView.title")} titleRef={titleRef} />
      <Doubt step="discard" unanswered={state.unanswered} problem={state.problem} />
      {state.problem === undefined ? null : (
        <ProblemPanel problem={state.problem} step="discard" doubt={state.unanswered !== undefined} />
      )}
      <CircleCard
        id="discard"
        icon="warning"
        tone="warn"
        title={t("catalog.entries.discardView.cardTitle", { number: draft?.number ?? 0, title: titleOf(entry) })}
      >
        <p>
          {entry.published === undefined
            ? t("catalog.entries.discardView.neverPublished")
            : t("catalog.entries.discardView.published", { number: entry.published.number })}
        </p>
        <form action={act} className="decision">
          <Target entry={entry} />
          <button type="submit" name="intent" value="discard" className="primary" disabled={pending}>
            {t("catalog.entries.discardView.confirm")}
          </button>
          <button type="submit" name="intent" value="back" className="secondary-button" disabled={pending}>
            {t("catalog.entries.discardView.back")}
          </button>
        </form>
      </CircleCard>
    </>
  );
}

function DiscardedView({ badge, act, pending, titleRef, record }: Shared & { readonly record: CatalogEntryBody }) {
  return (
    <>
      <PageHead
        section={SECTION()}
        badge={badge}
        title={t("catalog.entries.discardedView.title")}
        titleRef={titleRef}
      />
      <CircleCard id="discarded" icon="check" tone="confirmed" title={titleOf(record)}>
        <p>{codeLine(record)}</p>
        <p>
          {record.published === undefined
            ? t("catalog.entries.discardedView.archived")
            : t("catalog.entries.discardedView.published", { number: record.published.number })}
        </p>
        <form action={act}>
          <button type="submit" name="intent" value="back" className="secondary-button" disabled={pending}>
            {t("catalog.entries.discardedView.back")}
          </button>
        </form>
      </CircleCard>
    </>
  );
}
