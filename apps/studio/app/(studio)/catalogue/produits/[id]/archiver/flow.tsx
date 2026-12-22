"use client";
// S02 / Archivage and its steps (handoff 3's F22; cat §2.3, §11.1; T1, T54, T59, T72):
// - the preview (F22): the entry, what archiving touches, counted now (the registrations that stop
//   granting demand; for a family, its published variants; the open requests and offers that name
//   it, which keep their snapshot), what stops and what stays, the effect at the confirmation, the
//   reason, and "Archiver l'entrée"; it counts down from the time the API gave it (T1), and at zero
//   shows "Aperçu périmé" itself, with the reason kept, as the API would;
// - "Aperçu périmé", the archive made ("Entrée archivée"), an entry archived meanwhile or never
//   published, and the refused state (F47): built from components, as the merge's are.
// Rebuilt from handoff 4's part 7 in slice 6.3c: "Aperçu périmé" (F31) keeps the reason in the
// actions' card, with the expired preview's card and "Prévisualiser à nouveau" inside it; the archive
// made (F32) is its outcome's card, then the entry's with its reason; a preview the service didn't
// answer (F34) keeps the reason too; each panel has its pictogram, and the note under the entry its
// lock.
// Each step posts to one server action (./actions.ts) and shows what comes back; focus moves to the
// title when the step changes, and to what went wrong when a step fails and stays.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type RefObject } from "react";

import { secondsLeft } from "../../../../../../src/command.ts";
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
import { CatalogPhoto } from "../../catalog-photo.tsx";
import { archiveStep } from "./actions.ts";
import type { ArchiveEntry, ArchiveState, Previewed, Problem } from "./steps.ts";

type Act = (form: FormData) => void;

interface Shared {
  readonly entry: ArchiveEntry;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

const hrefOf = (id: string) => `/catalogue/produits/${encodeURIComponent(id)}`;

/** What tells one step from the next: its view, and a preview by its id, so a new preview after
 * "Aperçu périmé" is a new step too. */
const stepOf = (state: ArchiveState): string =>
  state.view === "preview" ? `preview ${state.preview.body.preview_id}` : state.view;

export function ArchiveFlow({
  entry,
  badge,
  roles,
  initial,
}: {
  readonly entry: ArchiveEntry;
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  /** The first preview, run by the page, or what stopped it. */
  readonly initial: ArchiveState;
}) {
  const [state, act, pending] = useActionState(archiveStep, initial);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<ArchiveState | null>(null);
  useEffect(() => {
    // The page's first state is announced by its own title and panels; focus moves only after a step.
    const before = shown.current;
    shown.current = state;
    if (before === null) return;
    const failed = "problem" in state; // a state carries `problem` only when one happened
    const moved = stepOf(before) !== stepOf(state);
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
function ProblemPanel({
  problem,
  step,
  inDoubt = false,
}: {
  readonly problem: Problem;
  readonly step: "preview" | "archive";
  /** An earlier archive got no answer: this one's failure says nothing about that one. */
  readonly inDoubt?: boolean;
}) {
  const unknown = problem.kind === "unreachable" && step === "archive";
  const titleKey: StringKey = unknown
    ? "catalog.entries.archive.unknownTitle"
    : step === "archive"
      ? "catalog.entries.archive.failedTitle"
      : "catalog.entries.archive.previewFailedTitle";
  // F34 draws a preview the service didn't answer as a notice, with nothing changed.
  const quiet = problem.kind === "unreachable" && step === "preview";
  return (
    <StatusPanel
      tone={quiet ? "neutral" : "critical"}
      role="alert"
      titleId="problem-title"
      // A preview's problem stands under the title; an archive's, in the actions' card.
      level={step === "preview" ? 2 : 3}
      icon={quiet ? "info" : unknown ? "clock" : "warning"}
      title={t(titleKey)}
    >
      {problem.kind === "unreachable" ? (
        <p>{t(unknown ? "catalog.entries.archive.unknown" : "common.unchanged")}</p>
      ) : null}
      {problem.kind === "gone" ? <p>{t("catalog.entries.entry.notFound")}</p> : null}
      {problem.kind === "refused" ? (
        <>
          <p>{t(inDoubt ? "catalog.entries.archive.maybeArchived" : "common.unchangedRefused")}</p>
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
      <p className="secondary">{t("catalog.entries.archive.line", { id: entry.id, title: entry.title })}</p>
    </PageHead>
  );
}

/** F22's card: the entry by its title, its line and its photograph's label; what archiving touches,
 * counted by the preview (none before one); what stops and what stays. */
function EntryCard({ entry, preview }: { readonly entry: ArchiveEntry; readonly preview: Previewed | null }) {
  const affected = preview?.body.affected;
  return (
    <section className="card entrycard" aria-labelledby="archived-entry">
      <div className="mediahead">
        <div>
          <h2 id="archived-entry">{entry.title}</h2>
          <p className="secondary">{entry.line}</p>
        </div>
        <CatalogPhoto kind={entry.photo} compact />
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
      <p>{t("catalog.entries.archive.stopsRegistrations")}</p>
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
      <Icon name="lock" />
      <p>{t("catalog.entries.archive.kept")}</p>
    </section>
  );
}

/** F22's note beside the decision: a duplicate is merged, not archived. */
function MergeNote({ entry }: { readonly entry: ArchiveEntry }) {
  if (entry.kind !== "variant") return null;
  return (
    <section className="panel status neutral with-icon">
      <Icon name="info" />
      <div>
        <p>{t("catalog.entries.archive.mergeLead")}</p>
        <Link className="link-button" href="/catalogue/fusion" prefetch={false}>
          {t("catalog.entries.archive.mergeLink")}
        </Link>
      </div>
    </section>
  );
}

const Cancel = ({ entry }: { readonly entry: ArchiveEntry }) => (
  <Link className="link-button centred-link" href={hrefOf(entry.id)} prefetch={false}>
    {t("catalog.entries.archive.cancel")}
  </Link>
);

/** No preview yet: the page's failed, and is asked again from here. */
function StartView({ problem, ...shared }: Shared & { readonly problem: Problem | undefined }) {
  const { entry, act, pending } = shared;
  const [reason, setReason] = useState("");
  // The API no longer shows the entry: it's missing, as on its page (T7).
  if (problem?.kind === "gone") {
    return (
      <>
        <PageHead
          section={t("catalog.section")}
          badge={shared.badge}
          title={t("catalog.entries.entry.notFoundTitle")}
          titleRef={shared.titleRef}
        />
        <StatusPanel tone="neutral" title={t("catalog.entries.entry.notFoundTitle")}>
          <p>{t("catalog.entries.entry.notFound")}</p>
          <Link className="link-button" href="/catalogue/produits" prefetch={false}>
            {t("catalog.entries.entry.back")}
          </Link>
        </StatusPanel>
      </>
    );
  }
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
            {/* F34: the reason can be written while the preview waits, and goes with it. */}
            <form action={act} className="decision">
              <input type="hidden" name="entry" value={entry.id} />
              <ReasonField
                label={t("catalog.entries.archive.reason")}
                help={t("catalog.entries.archive.reasonHelp")}
                missing={t("catalog.entries.archive.reasonMissing")}
                placeholder={t("catalog.entries.archive.reasonPlaceholder")}
                value={reason}
                required={false}
                invalid={false}
                onChange={setReason}
                onBlur={() => undefined}
              />
              <button type="submit" name="intent" value="preview" className="secondary-button" disabled={pending}>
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
  // Which button sent the step that's running: only an archive on its way keeps the preview past its
  // time; a new preview asked from "Aperçu périmé" keeps that view while it runs.
  const [sent, setSent] = useState<"archive" | "preview" | null>(null);
  const lacking = reason.trim() === "";
  const shows = lacking && (touched || state.reasonMissing === true);
  useEffect(() => {
    if (state.reasonMissing === true) document.getElementById("field-reason")?.focus();
  }, [state]);
  // Out of time, the preview shows "Aperçu périmé" in the page, unless an archive is on its way or
  // an attempt is in doubt: then only an answer to the same key can tell whether it was made, so
  // the preview stays, with its retry (T54).
  const outOfTime = expired && !(pending && sent === "archive") && state.unanswered === undefined;
  useEffect(() => {
    if (outOfTime) titleRef.current?.focus();
  }, [outOfTime, titleRef]);

  if (outOfTime) {
    return (
      <StaleView
        {...shared}
        state={{ view: "stale", entryId: entry.id, preview, reason }}
        onSend={() => {
          setSent("preview");
        }}
      />
    );
  }
  return (
    <>
      <Head {...shared} titleKey="catalog.entries.archive.title" />
      <form
        action={act}
        onSubmit={() => {
          setSent("archive");
        }}
        className="recordgrid"
        noValidate
      >
        <input type="hidden" name="entry" value={entry.id} />
        <div className="stack">
          <EntryCard entry={entry} preview={preview} />
          <KeptNote />
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="archive-decision">
            <h2 id="archive-decision">{t("catalog.entries.archive.actions")}</h2>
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
              {state.problem === undefined ? null : (
                <ProblemPanel problem={state.problem} step="archive" inDoubt={state.unanswered !== undefined} />
              )}
              {state.problem === undefined && state.unanswered !== undefined ? (
                <p className="strong" role="status">
                  {t("catalog.entries.archive.maybeArchived")}
                </p>
              ) : null}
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

/** "Aperçu périmé" (F31): nothing was archived; the reason stays in the actions' card, with the
 * expired preview's card and "Prévisualiser à nouveau" inside it, before archiving. */
function StaleView({
  state,
  onSend,
  ...shared
}: Shared & { readonly state: Extract<ArchiveState, { view: "stale" }>; readonly onSend?: () => void }) {
  const { entry, act, pending } = shared;
  const { preview } = state;
  const [reason, setReason] = useState(state.reason);
  return (
    <>
      <Head {...shared} titleKey="catalog.entries.archive.staleTitle" />
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} step="preview" />}
      <div className="recordgrid">
        <div className="stack">
          <EntryCard entry={entry} preview={preview} />
          <KeptNote />
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="stale-actions">
            <h2 id="stale-actions">{t("catalog.entries.archive.actions")}</h2>
            <form action={act} onSubmit={onSend} className="decision">
              <input type="hidden" name="entry" value={entry.id} />
              <dl className="rows">
                <div className="row">
                  <dt>{t("catalog.entries.archive.effect")}</dt>
                  <dd className="strong">{t("catalog.entries.archive.effectAt")}</dd>
                </div>
              </dl>
              <ReasonField
                label={t("catalog.entries.archive.reason")}
                help={t("catalog.entries.archive.reasonHelp")}
                missing={t("catalog.entries.archive.reasonMissing")}
                placeholder={t("catalog.entries.archive.reasonPlaceholder")}
                value={reason}
                required={false}
                invalid={false}
                onChange={setReason}
                onBlur={() => undefined}
              />
              <CircleCard
                id="stale"
                icon="warning"
                tone="warn"
                level={3}
                title={t("catalog.entries.archive.staleCard")}
              >
                <p>{t("catalog.entries.archive.stale")}</p>
                <p className={state.uncertain === true ? "strong" : "secondary"}>
                  {t(
                    state.uncertain === true
                      ? "catalog.entries.archive.maybeArchived"
                      : "catalog.entries.archive.nothing",
                  )}
                </p>
                {preview === null ? null : (
                  <p className="secondary">{t("catalog.entries.archive.previewedAt", { time: preview.at })}</p>
                )}
                {state.uncertain === true ? (
                  <Link className="link-button" href={hrefOf(entry.id)} prefetch={false}>
                    {t("catalog.entries.archive.toEntry")}
                  </Link>
                ) : null}
                <button type="submit" name="intent" value="preview" className="secondary-button" disabled={pending}>
                  {t("catalog.entries.archive.previewAgain")}
                </button>
              </CircleCard>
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

/** "Entrée archivée" (F32): the archive as the API recorded it, with who and when; the entry with its
 * reason; and what it keeps (T72). */
function ArchivedView({ state, ...shared }: Shared & { readonly state: Extract<ArchiveState, { view: "archived" }> }) {
  const { archive } = state;
  const { name, at } = archive;
  return (
    <>
      <Head {...shared} titleKey="catalog.entries.archive.archivedTitle" />
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="archived" icon="check" tone="confirmed" title={t("catalog.entries.archive.archivedTitle")}>
            <p>{t("catalog.entries.archive.done")}</p>
            <p className="secondary">{name === null ? at : t("catalog.entries.archive.by", { time: at, name })}</p>
          </CircleCard>
          <section className="card" aria-labelledby="archived-entry">
            <h2 id="archived-entry">{archive.entry.title}</h2>
            <p className="kept-text">{t("catalog.entries.archive.reasonRecorded", { reason: archive.reason })}</p>
          </section>
          <KeptNote />
        </div>
        <div className="stack">
          <Link className="secondary-button" href={hrefOf(archive.entry.id)} prefetch={false}>
            {t("catalog.entries.archive.toEntry")}
          </Link>
          <Link className="link-button centred-link" href="/catalogue/produits" prefetch={false}>
            {t("catalog.entries.entry.back")}
          </Link>
        </div>
      </div>
    </>
  );
}
