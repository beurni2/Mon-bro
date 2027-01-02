"use client";
// Archiving a published product and its steps (studio §6.3, §14.1; cat §2.3, §11.1; T1, T54, T59, T72):
// - what archiving touches, counted now by the API's preview (the shops that registered it, the
//   reservations held and the units on hand; for a family, its published variants; the open requests
//   and offers that name it), what stops and what stays; beside it the reason, that it's final (FQ78)
//   and "Archiver le produit". It counts
//   down from the time the API gave it (T1), and at zero shows "Aperçu périmé" itself, with the
//   reason kept, as the API would;
// - "Aperçu périmé", which asks for a new preview; the product archived; one archived meanwhile or
//   never published; and the refused state.
// Each step posts to one server action (./actions.ts) and shows what comes back; focus moves to the
// title when the step changes, and to what went wrong when a step fails and stays (T51).
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { secondsLeft } from "../../../../../../src/command.ts";
import { dailyEnds, dailyUseFacts } from "../../../../../../src/daily-pack.ts";
import { entryHref, type EntryPlace } from "../../../../../../src/entries.ts";
import { duration } from "../../../../../../src/format.ts";
import { t, type StringKey } from "../../../../../../src/strings.ts";
import { useStep } from "../../../../../use-step.ts";
import { Facts } from "../../../../facts.tsx";
import { Leave } from "../../../../leave.tsx";
import { PageHead } from "../../../../head.tsx";
import { ReasonField } from "../../../../reason-field.tsx";
import { Refused } from "../../../../refused.tsx";
import { useSecondsLeft } from "../../../../seconds-left.ts";
import { StatusPanel } from "../../../../status.tsx";
import { OperatorLine } from "../../../../viewer-access.tsx";
import { archiveStep } from "./actions.ts";
import type { ArchiveEntry, ArchiveState, Previewed, Problem } from "./steps.ts";
import { Doing } from "../../../../../interrupted.tsx";

type Act = (form: FormData) => void;

interface Shared {
  readonly entry: ArchiveEntry;
  /** The product's page, as it was left. */
  readonly back: string;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

/** What tells one step from the next: its view, and a preview by its id, so a new preview after
 * "Aperçu périmé" is a new step too. */
const stepOf = (state: ArchiveState): string =>
  state.view === "preview" ? `preview ${state.preview.body.preview_id}` : state.view;

export function ArchiveFlow({
  entry,
  place,
  initial,
}: {
  readonly entry: ArchiveEntry;
  readonly place: EntryPlace;
  /** The first preview, run by the page, or what stopped it. */
  readonly initial: ArchiveState;
}) {
  const [state, act, pending] = useStep(archiveStep, initial);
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
    // failed and stayed shows what went wrong, a new step its title.
    if (failed) document.getElementById("problem-title")?.focus();
    else if (moved) title.current?.focus();
  }, [state]);

  const back = entryHref(entry.id, place);
  const shared: Shared = { entry, back, act, pending, titleRef: title };
  switch (state.view) {
    case "start":
      return <StartView {...shared} problem={state.problem} />;
    case "preview":
      return <PreviewView key={state.preview.body.preview_id} {...shared} state={state} />;
    case "stale":
      return <StaleView {...shared} state={state} />;
    case "decided":
      return (
        <EndView {...shared} titleKey="catalog.entries.archive.decidedTitle">
          <p>{t("catalog.entries.archive.decided")}</p>
          {state.uncertain === true ? <p className="strong">{t("catalog.entries.archive.maybeYours")}</p> : null}
        </EndView>
      );
    case "archived": {
      const { name, at, reason } = state.archive;
      return (
        <EndView {...shared} titleKey="catalog.entries.archive.archivedTitle">
          <p>{t(entry.kind === "family" ? "catalog.entries.archive.doneFamily" : "catalog.entries.archive.done")}</p>
          <Facts
            facts={[
              { label: t("catalog.entries.archive.archived"), value: at },
              name === null ? null : { label: t("catalog.entries.archive.archivedBy"), value: name },
              { label: t("catalog.entries.archive.reason"), value: reason, long: true },
            ]}
          />
        </EndView>
      );
    }
    case "refused":
      return (
        <>
          <PageHead title={t("refused.title")} titleRef={title} />
          <Refused
            operation={state.operation}
            scope="action"
            roles={state.roles}
            reference={state.reference}
            earlier={state.uncertain === true}
          >
            <Link className="secondary-button" href={back} prefetch={false}>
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
    : step !== "archive"
      ? "catalog.entries.archive.previewFailedTitle"
      : inDoubt
        ? "review.notTakenTitle"
        : "catalog.entries.archive.failedTitle";
  return (
    <StatusPanel
      tone={problem.kind === "unreachable" ? "neutral" : "critical"}
      role="alert"
      titleId="problem-title"
      title={t(titleKey)}
      level={3}
    >
      {problem.kind === "unreachable" ? (
        <p>{t(unknown ? "catalog.entries.archive.unknown" : inDoubt ? "common.noAnswer" : "common.unchanged")}</p>
      ) : null}
      {problem.kind === "gone" ? <p>{t("catalog.entries.entry.notFound")}</p> : null}
      {problem.kind === "refused" ? (
        <>
          {/* Before a preview, the page says it of the earlier archive. */}
          <p className={inDoubt && step === "archive" ? "strong" : undefined}>
            {t(
              !inDoubt
                ? "common.unchangedRefused"
                : step === "archive"
                  ? "catalog.entries.archive.maybeArchived"
                  : "common.notTaken",
            )}
          </p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "gone" ? null : <p className="secondary">{t("common.help")}</p>}
    </StatusPanel>
  );
}

/** What archiving touches, counted by the preview (none before one), what stops and what stays. */
function Effects({ entry, preview }: { readonly entry: ArchiveEntry; readonly preview: Previewed | null }) {
  const affected = preview?.body.affected;
  const family = entry.kind === "family";
  const buyingPlans = affected?.open_buying_plans ?? 0;
  return (
    <div className="record-main">
      {affected === undefined ? null : (
        <section className="stack" aria-labelledby="touches">
          <h2 id="touches">{t("catalog.entries.archive.touches")}</h2>
          <Facts
            facts={[
              // A shop never sells a general product: nothing of it is on sale, reserved or in stock.
              family
                ? { label: t("catalog.entries.archive.variants"), value: affected.variants, figure: true }
                : {
                    label: t("catalog.entries.archive.registrations"),
                    value: affected.registrations,
                    figure: true,
                  },
              { label: t("catalog.entries.archive.requests"), value: affected.open_requests, figure: true },
              { label: t("catalog.entries.archive.offers"), value: affected.open_offers, figure: true },
              family || affected.reservations === undefined
                ? null
                : { label: t("catalog.entries.archive.reservations"), value: affected.reservations, figure: true },
              family || affected.units === undefined
                ? null
                : { label: t("catalog.entries.archive.units"), value: affected.units, figure: true },
              // None is the usual answer: said only when there are some.
              (affected.campaigns ?? 0) === 0
                ? null
                : { label: t("catalog.entries.archive.plans"), value: affected.campaigns, figure: true },
              buyingPlans === 0
                ? null
                : { label: t("catalog.entries.archive.buyingPlans"), value: buyingPlans, figure: true },
              ...(affected.daily_pack === undefined ? [] : dailyUseFacts(affected.daily_pack)),
            ]}
          />
        </section>
      )}
      <section className="stack" aria-labelledby="stops">
        <h2 id="stops">{t("catalog.entries.archive.stopsTitle")}</h2>
        <ul className="plain-list">
          <li>{t(family ? "catalog.entries.archive.stopsGeneral" : "catalog.entries.archive.stops")}</li>
          <li>{t(family ? "catalog.entries.archive.stopsRequests" : "catalog.entries.archive.stopsRegistrations")}</li>
          {!family && (affected?.open_requests ?? 0) > 0 ? (
            <li>{t("catalog.entries.archive.stopsOpenRequests")}</li>
          ) : null}
          {(affected?.open_offers ?? 0) > 0 ? <li>{t("catalog.entries.archive.stopsOffers")}</li> : null}
          {buyingPlans === 0 ? null : <li>{t("catalog.entries.archive.stopsBuyingPlans")}</li>}
          {!family && (affected?.units ?? 0) > 0 ? (
            <li>{t(`catalog.entries.archive.${(affected?.campaigns ?? 0) > 0 ? "stopsUnitsPlans" : "stopsUnits"}`)}</li>
          ) : null}
          {family ? <li>{t("catalog.entries.archive.stopsFamily")}</li> : null}
          {affected?.daily_pack === undefined ? null : <li>{t("catalog.entries.daily.leaves")}</li>}
          {dailyEnds(affected?.daily_pack).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
      <section className="stack" aria-labelledby="stays">
        <h2 id="stays">{t("catalog.entries.archive.staysTitle")}</h2>
        <p>{t("catalog.entries.archive.stays")}</p>
        {!family && (affected?.reservations ?? 0) > 0 ? <p>{t("catalog.entries.archive.staysReservations")}</p> : null}
        {(affected?.campaigns ?? 0) > 0 ? <p>{t("catalog.entries.archive.staysPlans")}</p> : null}
        {/* A product's Plans d'offre are counted and said just above; a general product's never are. */}
        {buyingPlans === 0 ? null : (
          <p>{t(`catalog.entries.archive.${family ? "staysBuyingPlansFamily" : "staysBuyingPlans"}`)}</p>
        )}
      </section>
    </div>
  );
}

/** A step before the archive: its title and the product, what archiving touches, then its actions. */
function StepView({
  entry,
  titleRef,
  titleKey,
  preview,
  children,
}: Shared & { readonly titleKey: StringKey; readonly preview: Previewed | null; readonly children: ReactNode }) {
  return (
    <>
      <PageHead title={t(titleKey)} titleRef={titleRef}>
        <p>{entry.title}</p>
      </PageHead>
      <div className="record">
        <Effects entry={entry} preview={preview} />
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("review.actions")}</h2>
          {children}
        </section>
      </div>
    </>
  );
}

/** Nothing left to do here: what happened, and the way back. */
function EndView({
  entry,
  back,
  titleRef,
  titleKey,
  children,
}: Shared & { readonly titleKey: StringKey; readonly children: ReactNode }) {
  return (
    <>
      <PageHead title={t(titleKey)} titleRef={titleRef}>
        <p>{entry.title}</p>
      </PageHead>
      {children}
      <Link className="secondary-button" href={back} prefetch={false}>
        {t("catalog.entries.archive.toEntry")}
      </Link>
    </>
  );
}

function Reason({
  value,
  required = false,
  invalid = false,
  onChange,
  onBlur = () => undefined,
}: {
  readonly value: string;
  readonly required?: boolean;
  readonly invalid?: boolean;
  readonly onChange: (value: string) => void;
  readonly onBlur?: () => void;
}) {
  return (
    <ReasonField
      label={t("catalog.entries.archive.reason")}
      help={t("catalog.entries.archive.reasonHelp")}
      missing={t("catalog.entries.archive.reasonMissing")}
      value={value}
      required={required}
      invalid={invalid}
      onChange={onChange}
      onBlur={onBlur}
    />
  );
}

/** A new preview, asked with the reason typed, or the way back. */
function PreviewAgain({
  entry,
  back,
  act,
  pending,
  initial,
  doubt = false,
  onSend,
}: Shared & {
  readonly initial: string;
  /** An earlier send may have archived it: there's nothing left to cancel. */
  readonly doubt?: boolean;
  readonly onSend?: (() => void) | undefined;
}) {
  const [reason, setReason] = useState(initial);
  return (
    <form action={act} onSubmit={onSend} className="stack">
      <input type="hidden" name="entry" value={entry.id} />
      <div className="stack">
        <Reason value={reason} onChange={setReason} />
      </div>
      <div className="actions-row">
        <button type="submit" name="intent" value="preview" className="primary" disabled={pending}>
          {t("catalog.entries.archive.previewAgain")}
        </button>
        <Leave href={back} pending={pending} words={doubt ? t("catalog.entries.archive.toEntry") : null} />
      </div>
    </form>
  );
}

/** No preview yet: the page's failed, and is asked again from here. */
function StartView({ problem, ...shared }: Shared & { readonly problem: Problem | undefined }) {
  // The API no longer shows the product: it's missing, as on its page (T7).
  if (problem?.kind === "gone") {
    return (
      <>
        <PageHead title={t("catalog.entries.entry.notFoundTitle")} titleRef={shared.titleRef} />
        <p>{t("catalog.entries.entry.notFound")}</p>
        <Link className="secondary-button" href="/catalogue/produits" prefetch={false}>
          {t("catalog.entries.entry.back")}
        </Link>
      </>
    );
  }
  return (
    <StepView {...shared} titleKey="catalog.entries.archive.title" preview={null}>
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
      <PreviewAgain {...shared} initial="" />
    </StepView>
  );
}

function PreviewView({ state, ...shared }: Shared & { readonly state: Extract<ArchiveState, { view: "preview" }> }) {
  const { preview } = state;
  const { entry, back, act, pending, titleRef } = shared;
  const [reason, setReason] = useState(state.reason);
  // The empty field is announced as invalid once it was left empty or sent empty.
  const [touched, setTouched] = useState(false);
  const left = useSecondsLeft(secondsLeft(preview.body));
  const expired = left <= 0;
  // Which button sent the step that's running: only an archive on its way keeps the preview past its
  // time; a new preview asked from "Aperçu périmé" keeps that view while it runs.
  const [sent, setSent] = useState<"archive" | "preview" | null>(null);
  const lacking = reason.trim() === "";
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
    <StepView {...shared} titleKey="catalog.entries.archive.title" preview={preview}>
      {state.problem !== undefined ? (
        <ProblemPanel problem={state.problem} step="archive" inDoubt={state.unanswered !== undefined} />
      ) : state.unanswered === undefined ? null : (
        <p className="strong" role="status">
          {t("catalog.entries.archive.maybeArchived")}
        </p>
      )}
      {entry.kind === "variant" ? (
        <div>
          <p>{t("catalog.entries.archive.mergeLead")}</p>
          <Link
            className="link-button"
            href={`/catalogue/fusion?doublon=${encodeURIComponent(entry.id)}`}
            prefetch={false}
          >
            {t("catalog.entries.archive.mergeLink")}
          </Link>
        </div>
      ) : null}
      <form
        action={act}
        onSubmit={() => {
          setSent("archive");
        }}
        className="stack"
        noValidate
      >
        <input type="hidden" name="entry" value={entry.id} />
        <div className="stack">
          <Reason
            value={reason}
            required
            invalid={lacking && (touched || state.reasonMissing === true)}
            onChange={setReason}
            onBlur={() => {
              setTouched(true);
            }}
          />
        </div>
        <p className="strong">{t("catalog.entries.archive.final")}</p>
        <p className="secondary">
          {expired
            ? t("catalog.entries.archive.expired")
            : t("catalog.entries.archive.validFor", { time: duration(left) })}
        </p>
        <OperatorLine operation="archiveCatalogEntry" effect="access.takesEffect" />
        <div className="actions-row">
          <button type="submit" name="intent" value="archive" className="primary" disabled={pending}>
            <Doing pending={pending} busy={t("catalog.entries.archive.saving")}>
              {t("catalog.entries.archive.confirm")}
            </Doing>
          </button>
          <Leave
            href={back}
            pending={pending}
            words={state.unanswered === undefined ? null : t("catalog.entries.archive.toEntry")}
          />
        </div>
      </form>
    </StepView>
  );
}

/** "Aperçu périmé": nothing was archived, or an earlier attempt may have been; the reason stays, and
 * a new preview comes before archiving. */
function StaleView({
  state,
  onSend,
  ...shared
}: Shared & { readonly state: Extract<ArchiveState, { view: "stale" }>; readonly onSend?: () => void }) {
  const doubt = state.uncertain === true;
  return (
    <StepView {...shared} titleKey="catalog.entries.archive.staleTitle" preview={state.preview}>
      {state.problem === undefined ? null : <ProblemPanel problem={state.problem} step="preview" inDoubt={doubt} />}
      <div className="stack">
        <p>{t("catalog.entries.archive.stale")}</p>
        <p className={doubt ? "strong" : undefined}>
          {t(doubt ? "catalog.entries.archive.maybeArchived" : "catalog.entries.archive.nothing")}
        </p>
        {state.preview === null ? null : (
          <p className="secondary">{t("catalog.entries.archive.previewedAt", { time: state.preview.at })}</p>
        )}
      </div>
      <PreviewAgain {...shared} initial={state.reason} doubt={doubt} onSend={onSend} />
    </StepView>
  );
}
