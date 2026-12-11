"use client";
// One catalog entry and the steps on its draft (cat §2.3, §3.2, §11; T64, T71; FQ53), from handoff
// 3's part 3:
// - the entry (F17 S02 / Famille, F18 S02 / Variante, read: editing is slice 2b's): the latest
//   version's fields, its photograph's label, the versions kept, its use, and for a family its
//   variants; with a draft, what it changes from the published version, "Vérifier avant
//   publication" and "Abandonner le brouillon";
// - "Vérifier avant de publier" (F19), while a check other than the duplicates fails: each check, a
//   card per failure saying what to do, the probable duplicates, and "Publication indisponible";
// - "Aperçu mobile avant publication" (F20), once only the duplicates may remain: each probable
//   duplicate to name as a different product, the public card as a buyer's catalog result and as a
//   row of Mes produits, the optional note, and "Publier la version N";
// - "Version publiée" (F21): the version published, what it changed from the one before, the
//   action as recorded, and what every publication keeps;
// - the discard's confirmation and its outcome, built from components (no frame);
// - the refused state (handoff 2's F47).
// The photograph's box says "Visuel non disponible", as the frames draw it, until the storage host
// is in Studio's content security policy (slice 3). Each form posts to one server action
// (./actions.ts); focus moves to the title when the step changes, and to what went wrong when a step
// fails and stays (T51).
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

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
  identityKept,
  imageText,
  kindWords,
  latest,
  photoKind,
  stateWords,
  titleOf,
  versionLine,
  type BlockingCheck,
  type Card,
  type EntryVersion,
  type PublishMissing,
} from "../../../../../src/entries.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { CircleCard } from "../../../circle-card.tsx";
import { PageHead } from "../../../head.tsx";
import { ReasonField } from "../../../reason-field.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { entryStep } from "./actions.ts";
import type { DiscardState, EntryState, Notice, PreviewState, Problem } from "./steps.ts";

type Act = (form: FormData) => void;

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
}: {
  readonly entry: CatalogEntryBody;
  readonly category: string;
  readonly variants: Variants;
  readonly badge: string | null;
  /** When the API answered (its Date header), or null. */
  readonly now: string | null;
  readonly canPublish: boolean;
  readonly canDiscard: boolean;
}) {
  const [state, act, pending] = useActionState(entryStep, START);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<string>("entry");
  useEffect(() => {
    const failed = "problem" in state || "missing" in state || "notice" in state;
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
  };
  switch (state.view) {
    case "entry":
      return (
        <EntryView {...shared} state={state} variants={variants} canPublish={canPublish} canDiscard={canDiscard} />
      );
    case "preview":
      return blockingChecks(state.preview).length > 0 ? (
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
 * title. */
function entryLine(entry: CatalogEntryBody): string {
  const version = latest(entry);
  const status: "published" | "draft" | "archived" =
    entry.state === "archived" ? "archived" : entry.draft === undefined ? "published" : "draft";
  return [
    kindWords(entry.kind, version),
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

/** The catalog photograph's box, as F16 to F21 draw it: its label, its kind, and "Visuel non
 * disponible" while Studio can't load it; that none is approved (null); or, on a public card without
 * an image, the labelled missing photo the app shows instead ("missing", FQ19, FQ56). */
function CatalogPhoto({
  kind,
  compact = false,
}: {
  readonly kind: "exact" | "representative" | "placeholder" | "missing" | null;
  readonly compact?: boolean;
}) {
  return (
    <div className={compact ? "catalogphoto compact" : "catalogphoto"}>
      <Icon name="photo" />
      {kind === "missing" ? (
        <span>{t("catalog.entries.photo.missing")}</span>
      ) : kind === null ? (
        <span>{t("catalog.entries.photo.none")}</span>
      ) : (
        <>
          <span>{t("catalog.entries.photo.title")}</span>
          <span className="imagekind">{t(`catalog.entries.photo.kind.${kind}`)}</span>
          <span className="missingcaption">{t("catalog.entries.photo.missing")}</span>
        </>
      )}
    </div>
  );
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
    <StatusPanel tone="neutral" role="status" titleId="doubt-title" title={t("catalog.entries.problem.unknownTitle")}>
      <p>
        {t(step === "discard" ? "catalog.entries.problem.unknownDiscard" : "catalog.entries.problem.unknownPublish")}
      </p>
    </StatusPanel>
  );
}

function noticePanel(notice: Notice | undefined, uncertain: boolean, problem: Problem | undefined) {
  if (notice !== undefined) {
    return (
      <StatusPanel
        tone="neutral"
        role="status"
        titleId="problem-title"
        title={t(
          notice === "changed" ? "catalog.entries.problem.changedTitle" : "catalog.entries.problem.noDraftTitle",
        )}
      >
        <p>{t(notice === "changed" ? "catalog.entries.problem.changed" : "catalog.entries.problem.noDraft")}</p>
        {uncertain ? <p>{t("catalog.entries.problem.maybeYours")}</p> : null}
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
}: Shared & {
  readonly state: Extract<EntryState, { view: "entry" }>;
  readonly variants: Variants;
  readonly canPublish: boolean;
  readonly canDiscard: boolean;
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
          {version === undefined ? null : (
            <section className="card" aria-labelledby="photo">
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
          )}
          <section className="card" aria-labelledby="versions">
            <h2 id="versions">{t("catalog.entries.entry.versionsTitle")}</h2>
            <ul className="plain-list">
              {entry.published === undefined ? null : (
                <li>
                  {t("catalog.entries.entry.versionPublished", {
                    number: entry.published.number,
                    when: when(entry.published.published_at ?? entry.published.saved_at),
                  })}
                </li>
              )}
              {entry.draft === undefined ? null : (
                <li>
                  {t(
                    entry.draft.ready_for_review
                      ? "catalog.entries.entry.versionReview"
                      : "catalog.entries.entry.versionDraft",
                    { number: entry.draft.number, when: when(entry.draft.saved_at) },
                  )}
                </li>
              )}
            </ul>
            {entry.family === undefined ? null : (
              <dl className="rows">
                <div className="row">
                  <dt>{t("catalog.entries.entry.familyRow")}</dt>
                  <dd>
                    <Link href={hrefOf(entry.family.id)} prefetch={false}>
                      {entry.family.title}
                    </Link>
                  </dd>
                </div>
              </dl>
            )}
          </section>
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
          {entry.state === "archived" ? (
            <p className="secondary">{t("catalog.entries.entry.archivedBody")}</p>
          ) : entry.draft === undefined ? (
            <p className="secondary">{t("catalog.entries.entry.noDraft")}</p>
          ) : canPublish || canDiscard ? (
            <form action={act} className="decision">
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

function VariantsCard({ variants }: { readonly variants: Exclude<Variants, null> }) {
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
    </section>
  );
}

/** Why a step didn't go through, in its words: what happened, what changed (nothing, or perhaps the
 * step itself when no answer came), and the reference. */
function ProblemPanel({
  problem,
  step,
}: {
  readonly problem: Problem;
  readonly step: "preview" | "publish" | "discard";
}) {
  const unknown = problem.kind === "unreachable";
  const title = unknown
    ? "catalog.entries.problem.unknownTitle"
    : step === "publish"
      ? "catalog.entries.problem.publishTitle"
      : step === "discard"
        ? "catalog.entries.problem.discardTitle"
        : "catalog.entries.problem.previewTitle";
  return (
    <StatusPanel tone="critical" role="alert" titleId="problem-title" title={t(title)}>
      {problem.kind === "unreachable" ? (
        <p>
          {t(
            step === "publish"
              ? "catalog.entries.problem.unknownPublish"
              : step === "discard"
                ? "catalog.entries.problem.unknownDiscard"
                : "catalog.entries.problem.unknownPreview",
          )}
        </p>
      ) : null}
      {problem.kind === "gone" ? <p>{t("catalog.entries.problem.gone")}</p> : null}
      {problem.kind === "checks" ? (
        <>
          <p>{t("catalog.entries.problem.checksFailed")}</p>
          {problem.checks.length === 0 ? null : (
            <p>{t("catalog.entries.problem.checksNamed", { checks: problem.checks.map(checkWords).join(" · ") })}</p>
          )}
        </>
      ) : null}
      {problem.kind === "refused" ? (
        <>
          <p>{t("common.unchangedRefused")}</p>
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

/** A probable duplicate (F19's "Doublon probable"): its title and id, and a way to open it in a new
 * window. Merging is an explicit decision, never automatic. */
function DuplicateCard({
  duplicate,
  children,
}: {
  readonly duplicate: PublishPreviewBody["duplicates"][number];
  readonly children?: ReactNode;
}) {
  const id = `duplicate-${duplicate.id}`;
  return (
    <section className="card" aria-labelledby={id}>
      <p className="card-lead">{t("catalog.entries.preview.duplicateTitle")}</p>
      <h2 id={id}>{duplicate.title}</h2>
      <p className="secondary">
        {[t(`catalog.entries.kindWord.${duplicate.kind === "family" ? "family" : "exact"}`), duplicate.id].join(" · ")}
      </p>
      <p>{t("catalog.entries.preview.duplicateBody")}</p>
      <a className="link-button" href={hrefOf(duplicate.id)} target="_blank" rel="noopener noreferrer">
        {t("catalog.entries.preview.duplicateOpen")}
        <span className="visually-hidden"> {t("catalog.entries.preview.newWindow")}</span>
        <Icon name="chevron" />
      </a>
      {children}
      <p className="secondary">{t("catalog.entries.preview.duplicateNote")}</p>
    </section>
  );
}

/** F19: a check other than the duplicates failed, so nothing can be published yet. */
function ChecksView({ entry, badge, act, pending, titleRef, state }: Shared & { readonly state: PreviewState }) {
  const { preview } = state;
  const blocking = blockingChecks(preview);
  const ordered = [...preview.checks].sort((a, b) => CHECKS.indexOf(a.check) - CHECKS.indexOf(b.check));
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
        <ProblemPanel problem={state.problem} step={state.problem.kind === "checks" ? "publish" : "preview"} />
      )}
      <div className="recordgrid">
        <div className="stack">
          {preview.duplicates.map((duplicate) => (
            <DuplicateCard key={duplicate.id} duplicate={duplicate} />
          ))}
          <section className="card" aria-labelledby="checks">
            <h2 id="checks">{t("catalog.entries.preview.checksTitle")}</h2>
            <ul className="checklist">
              {ordered.map((check) => (
                <li key={check.check} className={check.passed ? "passed" : "failed"}>
                  <Icon name={check.passed ? "check" : "warning"} />
                  <span>{checkWords(check.check)}</span>
                  <span className="secondary">
                    {t(check.passed ? "catalog.entries.preview.passed" : "catalog.entries.preview.failed")}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="stack">
          {blocking.map((check) => (
            <FixCard key={check} check={check} />
          ))}
          <section className="card" aria-labelledby="unavailable">
            <h2 id="unavailable">{t("catalog.entries.preview.unavailableTitle")}</h2>
            <p>{t("catalog.entries.preview.unavailableBody")}</p>
            <form action={act} className="decision">
              <Target entry={entry} />
              <button type="submit" name="intent" value="again" className="secondary-button" disabled={pending}>
                {t("catalog.entries.preview.again")}
              </button>
              <button type="submit" name="intent" value="back" className="secondary-button" disabled={pending}>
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

function FixCard({ check }: { readonly check: BlockingCheck }) {
  return (
    <CircleCard id={`fix-${check}`} icon="warning" tone="warn" title={t(`catalog.entries.fix.${check}.title`)}>
      <p>{t(`catalog.entries.fix.${check}.body`)}</p>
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

/** F20: every check but the duplicates passed. Each probable duplicate is named a different product
 * before publishing, or the operator goes back to merge instead. */
function ReadyView({ entry, badge, act, pending, titleRef, state }: Shared & { readonly state: PreviewState }) {
  const { preview } = state;
  const [ticked, setTicked] = useState<readonly string[]>(state.ticked);
  const [note, setNote] = useState(state.note);
  const count = preview.duplicates.length;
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
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} step="publish" />}
      {state.missing === undefined ? null : (
        <StatusPanel
          tone="critical"
          role="alert"
          titleId="problem-title"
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
            {preview.duplicates.map((duplicate) => (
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
        <p className="secondary">{t("catalog.entries.preview.footer")}</p>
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
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} step="discard" />}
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
