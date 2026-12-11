"use client";
// S02 / Archivage and its steps (handoff 3's F22; cat §2.3, §11.1; T1, T54, T59, T72):
// - the preview (F22): the entry, what archiving touches, counted now (the registrations that stop
//   granting demand; for a family, its published variants; the open requests and offers that name
//   it, which keep their snapshot), what stops and what stays, the effect at the confirmation, the
//   reason, and "Archiver l'entrée"; it counts down from the time the API gave it (T1), and at zero
//   shows "Aperçu périmé" itself, with the reason kept, as the API would;
// - "Aperçu périmé", the archive made ("Entrée archivée"), an entry archived meanwhile or never
//   published, and the refused state (F47): built from components, as the merge's are.
// Each step posts to one server action (./actions.ts) and shows what comes back; focus moves to the
// title when the step changes, and to what went wrong when a step fails and stays.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type RefObject } from "react";

import type { CatalogEntryBody } from "../../../../../../src/api.ts";
import { secondsLeft } from "../../../../../../src/command.ts";
import { latest, photoKind, titleOf, versionLine } from "../../../../../../src/entries.ts";
import { duration } from "../../../../../../src/format.ts";
import type { StudioRole } from "../../../../../../src/roles.ts";
import { t, type StringKey } from "../../../../../../src/strings.ts";
import { Icon } from "../../../../../icons.tsx";
import { AccessCard } from "../../../../access.tsx";
import { CircleCard } from "../../../../circle-card.tsx";
import { PageHead } from "../../../../head.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { CatalogPhoto } from "../flow.tsx";
import { archiveStep } from "./actions.ts";
import type { ArchiveState, Previewed, Problem } from "./steps.ts";

type Act = (form: FormData) => void;

interface Shared {
  readonly entry: CatalogEntryBody;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

const hrefOf = (id: string) => `/catalogue/produits/${encodeURIComponent(id)}`;

export function ArchiveFlow({
  entry,
  badge,
  roles,
  initial,
}: {
  readonly entry: CatalogEntryBody;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  /** The first preview, run by the page, or what stopped it. */
  readonly initial: ArchiveState;
}) {
  const [state, act, pending] = useActionState(archiveStep, initial);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<ArchiveState["view"]>(initial.view);
  useEffect(() => {
    const failed = "problem" in state; // a state carries `problem` only when one happened
    const moved = shown.current !== state.view;
    shown.current = state.view;
    // The button pressed was disabled while the step ran, so focus would be lost: a step that
    // failed and stayed shows what went wrong, a new step its title (T51).
    if (failed) document.getElementById("problem-title")?.focus();
    else if (moved) title.current?.focus();
  }, [state]);

  const shared: Shared = { entry, badge, roles, act, pending, titleRef: title };
  switch (state.view) {
    case "start":
      return <StartView {...shared} problem={state.problem} />;
    case "preview":
      return <PreviewView key={state.preview.body.preview_id} {...shared} state={state} />;
    case "stale":
      return <StaleView {...shared} state={state} />;
    case "decided":
      return <DecidedView {...shared} uncertain={state.uncertain === true} />;
    case "archived":
      return <ArchivedView {...shared} state={state} />;
    case "refused":
      return (
        <>
          <PageHead section={t("catalog.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation={state.operation} scope="action" roles={state.roles} reference={state.reference}>
            <Link className="secondary-button" href={hrefOf(entry.id)} prefetch={false}>
              {t("catalog.entries.archive.toEntry")}
            </Link>
          </Refused>
        </>
      );
  }
}

/** What a step didn't get through, with the request's reference when there is one. An archive that
 * got no answer may have been made, and its retry with nothing changed gets the first receipt (T54). */
function ProblemPanel({ problem, step }: { readonly problem: Problem; readonly step: "preview" | "archive" }) {
  const unknown = problem.kind === "unreachable" && step === "archive";
  const titleKey: StringKey = unknown
    ? "catalog.entries.archive.unknownTitle"
    : step === "archive"
      ? "catalog.entries.archive.failedTitle"
      : "catalog.entries.archive.previewFailedTitle";
  return (
    <StatusPanel tone="critical" role="alert" titleId="problem-title" level={3} title={t(titleKey)}>
      {problem.kind === "unreachable" ? (
        <p>{t(unknown ? "catalog.entries.archive.unknown" : "common.unchanged")}</p>
      ) : null}
      {problem.kind === "gone" ? <p>{t("catalog.entries.entry.notFound")}</p> : null}
      {problem.kind === "refused" ? (
        <>
          <p>{t("common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "gone" ? null : <p className="secondary">{t("common.help")}</p>}
    </StatusPanel>
  );
}

/** The seconds the preview has left: from the API's answer, measured since with the browser's
 * monotonic clock (T1). The page keys this view by the preview's id, so a failed attempt at the
 * same preview keeps the count. */
function useSecondsLeft(preview: Previewed): number {
  const total = secondsLeft(preview.body);
  const [left, setLeft] = useState(total);
  useEffect(() => {
    if (total <= 0) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const remaining = Math.max(0, total - (performance.now() - start) / 1000);
      setLeft(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [total]);
  return left;
}

function Head({ entry, badge, titleRef, titleKey }: Shared & { readonly titleKey: StringKey }) {
  return (
    <PageHead section={t("catalog.section")} badge={badge} title={t(titleKey)} titleRef={titleRef}>
      <p className="secondary">{t("catalog.entries.archive.line", { id: entry.id, title: titleOf(entry) })}</p>
    </PageHead>
  );
}

/** F22's card: the entry by its title, its line and its photograph's label; what archiving touches,
 * counted by the preview (none before one); what stops and what stays. */
function EntryCard({ entry, preview }: { readonly entry: CatalogEntryBody; readonly preview: Previewed | null }) {
  const version = latest(entry);
  const affected = preview?.body.affected;
  return (
    <section className="card entrycard" aria-labelledby="archived-entry">
      <div className="mediahead">
        <div>
          <h2 id="archived-entry">{titleOf(entry)}</h2>
          <p className="secondary">{versionLine(entry.kind, version)}</p>
        </div>
        <CatalogPhoto kind={version === undefined ? null : photoKind(version)} compact />
      </div>
      {affected === undefined ? null : (
        <dl className="rows">
          <div className="row">
            <dt>{t("catalog.entries.archive.registrations")}</dt>
            <dd className="figure">{affected.registrations}</dd>
          </div>
          {entry.kind === "family" ? (
            <div className="row">
              <dt>{t("catalog.entries.archive.variants")}</dt>
              <dd className="figure">{affected.variants}</dd>
            </div>
          ) : null}
          <div className="row">
            <dt>{t("catalog.entries.archive.requests")}</dt>
            <dd className="figure">{affected.open_requests}</dd>
          </div>
          <div className="row">
            <dt>{t("catalog.entries.archive.offers")}</dt>
            <dd className="figure">{affected.open_offers}</dd>
          </div>
        </dl>
      )}
      <h3>{t("catalog.entries.archive.stopsTitle")}</h3>
      <p>{t("catalog.entries.archive.stops")}</p>
      {entry.kind === "family" ? <p>{t("catalog.entries.archive.stopsFamily")}</p> : null}
      <h3>{t("catalog.entries.archive.staysTitle")}</h3>
      <p>{t("catalog.entries.archive.stays")}</p>
    </section>
  );
}

/** F22's note under the card: nothing that names the entry is rewritten (T72). */
function KeptNote() {
  return (
    <section className="panel status neutral with-icon">
      <Icon name="info" />
      <p>{t("catalog.entries.archive.kept")}</p>
    </section>
  );
}

/** F22's note beside the decision: a duplicate is merged, not archived. */
function MergeNote({ entry }: { readonly entry: CatalogEntryBody }) {
  if (entry.kind !== "variant") return null;
  return (
    <section className="panel status neutral with-icon">
      <Icon name="info" />
      <div>
        <p>{t("catalog.entries.archive.mergeLead")}</p>
        <Link href="/catalogue/fusion" prefetch={false}>
          {t("catalog.entries.archive.mergeLink")}
        </Link>
      </div>
    </section>
  );
}

const Cancel = ({ entry }: { readonly entry: CatalogEntryBody }) => (
  <Link className="text-button centred" href={hrefOf(entry.id)} prefetch={false}>
    {t("catalog.entries.archive.cancel")}
  </Link>
);

/** No preview yet: the page's failed, and is asked again from here. */
function StartView({ problem, ...shared }: Shared & { readonly problem: Problem | undefined }) {
  const { entry, act, pending } = shared;
  return (
    <>
      <Head {...shared} titleKey="catalog.entries.archive.title" />
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
      <div className="recordgrid">
        <div className="stack">
          <EntryCard entry={entry} preview={null} />
          <KeptNote />
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="archive-actions">
            <h2 id="archive-actions">{t("catalog.entries.archive.actions")}</h2>
            <form action={act} className="decision">
              <input type="hidden" name="entry" value={entry.id} />
              <button type="submit" name="intent" value="preview" className="primary" disabled={pending}>
                {t("catalog.entries.archive.previewAgain")}
              </button>
              <Cancel entry={entry} />
            </form>
          </section>
        </div>
      </div>
    </>
  );
}

function PreviewView({ state, ...shared }: Shared & { readonly state: Extract<ArchiveState, { view: "preview" }> }) {
  const { preview } = state;
  const { entry, act, pending, titleRef } = shared;
  const [reason, setReason] = useState(state.reason);
  // F49 marks the empty field; it's announced as invalid once it was left empty or sent empty.
  const [touched, setTouched] = useState(false);
  const left = useSecondsLeft(preview);
  const expired = left <= 0;
  const lacking = reason.trim() === "";
  const shows = lacking && (touched || state.reasonMissing === true);
  useEffect(() => {
    if (state.reasonMissing === true) document.getElementById("field-reason")?.focus();
  }, [state]);
  // Out of time, the preview shows "Aperçu périmé" in the page, unless an archive is on its way or
  // an attempt is in doubt: then only an answer to the same key can tell whether it was made, so
  // the preview stays, with its retry (T54).
  const outOfTime = expired && !pending && state.unanswered === undefined;
  useEffect(() => {
    if (outOfTime) titleRef.current?.focus();
  }, [outOfTime, titleRef]);

  if (outOfTime) {
    return <StaleView {...shared} state={{ view: "stale", entryId: entry.id, preview, reason }} />;
  }
  return (
    <>
      <Head {...shared} titleKey="catalog.entries.archive.title" />
      <form action={act} className="recordgrid" noValidate>
        <input type="hidden" name="entry" value={entry.id} />
        <div className="stack">
          <EntryCard entry={entry} preview={preview} />
          <KeptNote />
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="archive-decision">
            <h2 id="archive-decision" className="visually-hidden">
              {t("catalog.entries.archive.actions")}
            </h2>
            <dl className="rows">
              <div className="row">
                <dt>{t("catalog.entries.archive.effect")}</dt>
                <dd className="strong">{t("catalog.entries.archive.effectAt")}</dd>
              </div>
            </dl>
            <div className="decision">
              <ReasonField
                label={t("catalog.entries.archive.reason")}
                help={t("catalog.entries.archive.reasonHelp")}
                missing={t("catalog.entries.archive.reasonMissing")}
                placeholder={t("catalog.entries.archive.reasonPlaceholder")}
                value={reason}
                required
                invalid={shows}
                onChange={setReason}
                onBlur={() => {
                  setTouched(true);
                }}
              />
              {state.problem === undefined ? null : <ProblemPanel problem={state.problem} step="archive" />}
              <p className="secondary with-icon">
                <Icon name="clock" />
                {expired
                  ? t("catalog.entries.archive.expired")
                  : t("catalog.entries.archive.validFor", { time: duration(left) })}
              </p>
              <button type="submit" name="intent" value="archive" className="primary" disabled={pending}>
                {pending ? t("catalog.entries.archive.saving") : t("catalog.entries.archive.confirm")}
              </button>
            </div>
          </section>
          <MergeNote entry={entry} />
          <AccessCard operation="archiveCatalogEntry" roles={shared.roles} />
          <Cancel entry={entry} />
        </div>
      </form>
    </>
  );
}

/** "Aperçu périmé": nothing was archived; preview again, with the reason kept, before archiving. */
function StaleView({ state, ...shared }: Shared & { readonly state: Extract<ArchiveState, { view: "stale" }> }) {
  const { entry, act, pending } = shared;
  const { preview } = state;
  return (
    <>
      <Head {...shared} titleKey="catalog.entries.archive.staleTitle" />
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} step="preview" />}
      <div className="recordgrid">
        <div className="stack">
          <EntryCard entry={entry} preview={preview} />
          <CircleCard id="stale" icon="clock" tone="warn" title={t("catalog.entries.archive.staleCard")}>
            <p>{t("catalog.entries.archive.stale")}</p>
            <p className={state.uncertain === true ? "strong" : "secondary"}>
              {t(
                state.uncertain === true ? "catalog.entries.archive.maybeArchived" : "catalog.entries.archive.nothing",
              )}
            </p>
            {preview === null ? null : (
              <p className="secondary">{t("catalog.entries.archive.previewedAt", { time: preview.at })}</p>
            )}
          </CircleCard>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="stale-actions">
            <h2 id="stale-actions">{t("catalog.entries.archive.actions")}</h2>
            <form action={act} className="decision">
              <input type="hidden" name="entry" value={entry.id} />
              <input type="hidden" name="reason" value={state.reason} />
              <button type="submit" name="intent" value="preview" className="primary" disabled={pending}>
                {t("catalog.entries.archive.previewAgain")}
              </button>
              <button type="button" className="primary" disabled>
                {t("catalog.entries.archive.confirm")}
              </button>
              <Cancel entry={entry} />
            </form>
          </section>
        </div>
      </div>
    </>
  );
}

/** The entry takes no archive from here: archived meanwhile (perhaps by the operator's own attempt
 * that got no answer), or never published. */
function DecidedView({ uncertain, ...shared }: Shared & { readonly uncertain: boolean }) {
  const { entry } = shared;
  return (
    <>
      <Head {...shared} titleKey="catalog.entries.archive.decidedTitle" />
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="decided" icon="lock" tone="neutral" title={t("catalog.entries.archive.decidedCard")}>
            <p>{t("catalog.entries.archive.decided")}</p>
            {uncertain ? <p className="strong">{t("catalog.entries.archive.maybeYours")}</p> : null}
          </CircleCard>
        </div>
        <div className="stack">
          <Link className="secondary-button" href={hrefOf(entry.id)} prefetch={false}>
            {t("catalog.entries.archive.toEntry")}
          </Link>
        </div>
      </div>
    </>
  );
}

/** "Entrée archivée": the archive as the API recorded it, its reason, and what it keeps (T72). */
function ArchivedView({ state, ...shared }: Shared & { readonly state: Extract<ArchiveState, { view: "archived" }> }) {
  const { archive, at } = state;
  const name = archive.by.display_name;
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.entries.archive.archivedTitle")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{name === undefined ? at : t("catalog.entries.archive.by", { time: at, name })}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="archived" icon="check" tone="confirmed" title={archive.entry.title}>
            <p>{t("catalog.entries.archive.done")}</p>
            <p className="secondary kept-text">
              {t("catalog.entries.archive.reasonRecorded", { reason: archive.reason })}
            </p>
          </CircleCard>
          <KeptNote />
        </div>
        <div className="stack">
          <Link className="secondary-button" href={hrefOf(archive.entry.id)} prefetch={false}>
            {t("catalog.entries.archive.toEntry")}
          </Link>
          <Link className="link-button" href="/catalogue/produits" prefetch={false}>
            {t("catalog.entries.entry.back")}
          </Link>
        </div>
      </div>
    </>
  );
}
