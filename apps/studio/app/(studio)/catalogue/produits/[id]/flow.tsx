"use client";
// The steps on one product of the catalog, beside what the page read of it (./record.tsx; studio
// §6.3, §14.1; cat §2.3, §3.2, §11; T54, T64; FQ53):
// - its actions, one first: with a draft, "Vérifier avant publication"; without one, "Modifier". Then
//   the others it takes now, a line each: its editor (./modifier/page.tsx), a new variant of a
//   family, its follow in Le Prix du Jour (./prix-du-jour/page.tsx), a merge, its draft given up, its
//   archive. What a page of its own does is a link; giving the draft up is confirmed here, once what
//   stays is said;
// - the publication (./publication.tsx): what there is to correct, or the version as buyers and shops
//   will read it, then "Publier la version N";
// - how the last step ended, over the actions: a version published, a draft created, saved or given
//   up, or why a step didn't go through.
// Each form posts to one server action (./actions.ts), which also answers it before the page's
// scripts run. Focus moves to how a step ended, or to the title of the page it opened (T51).
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";

import type { CatalogEntryBody } from "../../../../../src/api.ts";
import { blockingChecks, entryHref, type EntryPlace } from "../../../../../src/entries.ts";
import { t } from "../../../../../src/strings.ts";
import { Icon } from "../../../../icons.tsx";
import { useStep } from "../../../../use-step.ts";
import { PageHead } from "../../../head.tsx";
import { Refused } from "../../../refused.tsx";
import { StatusPanel } from "../../../status.tsx";
import { newVariantHref } from "../links.ts";
import { entryStep } from "./actions.ts";
import { Doubt, NoticePanel, ProblemPanel } from "./problem.tsx";
import type { Changes } from "./changes.tsx";
import { ChecksView, ReadyView } from "./publication.tsx";
import type { EntryState } from "./steps.ts";
import { Target, type Act, type ProductRecord } from "./target.tsx";

/** What the viewer's roles may do; everything while they aren't known, and the API decides (T6). */
export interface Can {
  readonly edit: boolean;
  readonly publish: boolean;
  readonly discard: boolean;
  readonly archive: boolean;
  readonly add: boolean;
  readonly merge: boolean;
  readonly follow: boolean;
}

export type Said = "cree" | "enregistre" | "photo" | null;

const START: EntryState = { view: "entry" };

/** What takes the focus once a step is done; the page's title when none of it is there. */
function focusOn(state: EntryState): string {
  switch (state.view) {
    case "discard":
      return state.problem === undefined ? "discard-title" : "problem-title";
    case "published":
    case "discarded":
      return "result-title";
    default:
      return "problem-title";
  }
}

export function EntryFlow({
  record,
  place,
  head,
  main,
  history,
  changes,
  can,
  said,
  now,
}: {
  readonly record: ProductRecord;
  /** Where the page was opened from: the list as it was, and the shop's proposal it's prepared for. */
  readonly place: EntryPlace;
  readonly head: ReactNode;
  readonly main: ReactNode;
  readonly history: ReactNode;
  readonly changes: Changes | null;
  readonly can: Can;
  /** The draft was just created, or saved; or its photo put on it. */
  readonly said: Said;
  /** The instant dates are written against. */
  readonly now: string;
}) {
  const [state, act, pending] = useStep(entryStep, START);
  const last = useRef(state);
  // Said once: the address loses it, so a reload doesn't say it again.
  useEffect(() => {
    if (said === null) return;
    document.getElementById("result-title")?.focus();
    window.history.replaceState(null, "", entryHref(record.id, place));
  }, [said, record.id, place]);
  // The button pressed was disabled while the step ran, so the focus would be lost.
  useEffect(() => {
    if (last.current === state) return;
    last.current = state;
    (document.getElementById(focusOn(state)) ?? document.querySelector("h1"))?.focus();
  }, [state]);

  if (state.view === "refused") {
    return (
      <>
        <PageHead title={t("refused.title")} />
        <Refused
          operation={state.operation}
          scope="action"
          roles={state.roles}
          reference={state.reference}
          earlier={state.uncertain === true}
        >
          <form action={act}>
            <button type="submit" name="intent" value="back" className="secondary-button">
              {t("catalog.entries.preview.back")}
            </button>
          </form>
        </Refused>
      </>
    );
  }
  if (state.view === "preview") {
    const View = blockingChecks(state.preview, state.duplicatesRefused === true).length > 0 ? ChecksView : ReadyView;
    return (
      <View
        key={state.command.key}
        record={record}
        place={place}
        changes={changes}
        canEdit={can.edit}
        state={state}
        act={act}
        pending={pending}
      />
    );
  }
  const ending = <Ending state={state} record={record} place={place} said={said} now={now} />;
  // A photo put on it is said over the photo; the steps' own ends, among the steps.
  const over = said === "photo" && state === START;
  return (
    <>
      {head}
      <div className="record">
        <div className="record-main">
          {over ? ending : null}
          {main}
        </div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("review.actions")}</h2>
          {over ? null : ending}
          {place.proposal === null ? null : <ForProposal record={record} proposal={place.proposal} />}
          {state.view === "discard" ? (
            <Discard record={record} act={act} pending={pending} />
          ) : record.archived ? (
            <p>
              {t(
                record.kind === "family"
                  ? "catalog.entries.entry.archivedBodyFamily"
                  : "catalog.entries.entry.archivedBody",
              )}
            </p>
          ) : (
            <Offered record={record} place={place} can={can} act={act} pending={pending} />
          )}
        </section>
        {history}
      </div>
    </>
  );
}

/** How the last step ended. */
function Ending({
  state,
  record,
  place,
  said,
  now,
}: {
  readonly state: Exclude<EntryState, { view: "refused" | "preview" }>;
  readonly record: ProductRecord;
  readonly place: EntryPlace;
  readonly said: Said;
  readonly now: string;
}) {
  switch (state.view) {
    case "published":
      return <Published entry={state.record} note={state.note} now={now} />;
    case "discarded":
      return (
        <Done title={t("catalog.entries.discardedView.title")}>
          <p>
            {state.record.published === undefined
              ? t("catalog.entries.discardedView.archived")
              : t("catalog.entries.discardedView.published", { number: state.record.published.number })}
          </p>
        </Done>
      );
    case "discard":
      if (state.problem !== undefined) {
        return <ProblemPanel problem={state.problem} step="discard" doubt={state.unanswered !== undefined} />;
      }
      return state.unanswered === undefined ? null : <Doubt step="discard" />;
    case "entry":
      if (state.notice !== undefined) {
        return <NoticePanel notice={state.notice} uncertain={state.uncertain === true} />;
      }
      if (state.problem !== undefined) {
        return (
          <ProblemPanel
            problem={state.problem}
            step={state.problem.kind === "checks" ? "publish" : "preview"}
            doubt={state.uncertain === true}
          />
        );
      }
      return said === null ? null : <SaidOnce record={record} place={place} said={said} />;
  }
}

function Done({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <StatusPanel tone="confirmed" role="status" titleId="result-title" title={title} level={3}>
      {children}
    </StatusPanel>
  );
}

function Published({
  entry,
  note,
  now,
}: {
  readonly entry: CatalogEntryBody;
  readonly note: string | null;
  readonly now: string;
}) {
  const { published } = entry;
  const when = formatDateTime(published?.published_at ?? entry.updated_at, { now });
  return (
    <Done title={t("catalog.entries.publishedView.title", { number: published?.number ?? 1 })}>
      <p>
        {t(entry.kind === "family" ? "catalog.entries.publishedView.bodyFamily" : "catalog.entries.publishedView.body")}
      </p>
      <p>{t("catalog.entries.publishedView.kept")}</p>
      <p className="secondary">
        {t("catalog.entries.publishedView.by", {
          who: published?.published_by?.display_name ?? t("catalog.entries.publishedView.unnamed"),
          when,
        })}
      </p>
      {note === null ? null : <p className="secondary">{t("catalog.entries.publishedView.note", { note })}</p>}
    </Done>
  );
}

function SaidOnce({
  record,
  place,
  said,
}: {
  readonly record: ProductRecord;
  readonly place: EntryPlace;
  readonly said: Exclude<Said, null>;
}) {
  const photo = entryHref(record.id, place, "photo");
  if (said === "photo") {
    // Published with it, unless it was never published or its draft holds other changes.
    const draft = record.draft !== null;
    return (
      <Done title={t(draft ? "catalog.entries.edit.photoDraftTitle" : "catalog.entries.edit.photoTitle")}>
        <p>{t(draft ? "catalog.entries.edit.photoDraft" : "catalog.entries.edit.photo")}</p>
      </Done>
    );
  }
  const needs = said === "cree" && record.needsPhoto;
  return (
    <Done title={t(said === "cree" ? "catalog.entries.edit.createdTitle" : "catalog.entries.edit.savedTitle")}>
      <p>
        {t(
          needs
            ? "catalog.entries.edit.createdPhoto"
            : said === "cree"
              ? "catalog.entries.edit.created"
              : "catalog.entries.edit.saved",
        )}
      </p>
      {needs ? (
        <Link className="link-button" href={photo} prefetch={false}>
          {t("catalog.entries.entry.photoAdd")}
        </Link>
      ) : null}
    </Done>
  );
}

/**
 * "Proposition d’une boutique" (slice 4c): a product made for a shop's proposal shows the way back to
 * it first. A variant goes back to the proposal's approval with it chosen (`?approuver=`; the
 * proposal's page reads it and says if it can't be chosen yet); a family offers to add the
 * proposal's variant to it.
 */
function ForProposal({ record, proposal }: { readonly record: ProductRecord; readonly proposal: string }) {
  const back = `/catalogue/${encodeURIComponent(proposal)}`;
  const family = record.kind === "family";
  const words = family ? "family" : record.published === null ? "variant" : "variantPublished";
  return (
    <section className="stack" aria-labelledby="for-proposal">
      <h3 id="for-proposal">{t("catalog.entries.proposal.title")}</h3>
      <p>{t(`catalog.entries.proposal.${words}`, { id: proposal })}</p>
      {family && !record.archived ? (
        <Link className="secondary-button" href={newVariantHref(record.id, proposal)} prefetch={false}>
          {t("catalog.entries.proposal.addVariant")}
        </Link>
      ) : null}
      <Link
        className={family ? "link-button" : "secondary-button"}
        href={family ? back : `${back}?approuver=${encodeURIComponent(record.id)}`}
        prefetch={false}
      >
        {t("catalog.entries.proposal.back")}
      </Link>
    </section>
  );
}

/** What can be done with it now. */
function Offered({
  record,
  place,
  can,
  act,
  pending,
}: {
  readonly record: ProductRecord;
  readonly place: EntryPlace;
  readonly can: Can;
  readonly act: Act;
  readonly pending: boolean;
}) {
  const { id, kind, draft, published } = record;
  const check = draft !== null && can.publish;
  const edit = entryHref(id, place, "modifier");
  const links: readonly ({ readonly words: string; readonly href: string } | null)[] = [
    can.edit && draft !== null ? { words: t("catalog.entries.entry.edit"), href: edit } : null,
    // A family opened for a shop's proposal offers its variant first, above (ForProposal).
    can.add && kind === "family" && place.proposal === null
      ? { words: t("catalog.entries.entry.addVariant"), href: newVariantHref(id) }
      : null,
    can.follow && record.followed !== null
      ? {
          words: t(record.followed ? "catalog.entries.daily.stop" : "catalog.entries.daily.follow"),
          href: entryHref(id, place, "prix-du-jour"),
        }
      : null,
    can.merge && kind === "variant" && published !== null
      ? { words: t("catalog.entries.entry.merge"), href: `/catalogue/fusion?doublon=${encodeURIComponent(id)}` }
      : null,
  ];
  return (
    <form action={act} className="stack">
      <Target record={record} />
      {draft === null ? null : (
        <p>{t(published === null ? "catalog.entries.entry.neverPublished" : "catalog.entries.entry.draftStudio")}</p>
      )}
      {check ? (
        <button type="submit" name="intent" value="check" className="primary" disabled={pending}>
          {t("catalog.entries.entry.check")}
        </button>
      ) : draft === null && can.edit ? (
        <Link className="primary" href={edit} prefetch={false}>
          {t("catalog.entries.entry.editNew")}
        </Link>
      ) : null}
      <ul className="action-list">
        {links.map((link) =>
          link === null ? null : (
            <li key={link.words}>
              <Link className="action-link" href={link.href} prefetch={false}>
                {link.words}
                <Icon name="chevron" />
              </Link>
            </li>
          ),
        )}
        {draft !== null && can.discard ? (
          <li>
            <button type="submit" name="intent" value="discard-open" className="action-link" disabled={pending}>
              {t("catalog.entries.entry.discard")}
              <Icon name="chevron" />
            </button>
          </li>
        ) : null}
        {can.archive && published !== null ? (
          <li>
            <Link className="action-link" href={entryHref(id, place, "archiver")} prefetch={false}>
              {t("catalog.entries.entry.archive")}
              <Icon name="chevron" />
            </Link>
          </li>
        ) : null}
      </ul>
    </form>
  );
}

/** Giving the draft up, confirmed: what stays, and what becomes of a product never published. */
function Discard({
  record,
  act,
  pending,
}: {
  readonly record: ProductRecord;
  readonly act: Act;
  readonly pending: boolean;
}) {
  return (
    <form action={act} className="stack">
      <Target record={record} />
      <h3 id="discard-title" tabIndex={-1}>
        {t("catalog.entries.discardView.title", { number: record.draft ?? 1 })}
      </h3>
      <p>
        {record.published === null
          ? t("catalog.entries.discardView.neverPublished")
          : t("catalog.entries.discardView.published", { number: record.published })}
      </p>
      <div className="actions-row">
        <button type="submit" name="intent" value="discard" className="primary" disabled={pending}>
          {t("catalog.entries.discardView.confirm")}
        </button>
        <button type="submit" name="intent" value="back" className="secondary-button" disabled={pending}>
          {t("catalog.entries.discardView.back")}
        </button>
      </div>
    </form>
  );
}
