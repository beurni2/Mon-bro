"use client";
// Merging a duplicate variant into the one kept, and its steps (studio §6.3, §14.1; spec §19, §24,
// §26; ux §27; T1, T54, T59), from a variant's page:
// - the choice: the duplicate, then the product kept, each found with the catalog's search and named
//   by its label, its pack and its specs; both in the page's address (./page.tsx);
// - the check: the branches, stock lines, units and shops' registrations the merge moves, those it
//   removes and why, the open requests and offers, and the history kept; beside them what the two
//   products plainly don't share, the three checks, the reason, and a plain line that a merge can't be undone (spec §24). It
//   counts down from the time the API gave it (T1), and at zero shows "Aperçu périmé" itself, with
//   the reason kept, as the API would;
// - a merge that waits while units are reserved or pooled, the merge made, and the refused state.
// Each step posts to one server action (./actions.ts) and shows what comes back; focus moves to the
// title when the step changes, to what went wrong when a step fails and stays, and to the first
// field a merge lacks (T51).
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import type { VariantBody } from "../../../../src/api.ts";
import {
  differences,
  MERGE_CHECKS,
  mergeBody,
  variantLine,
  type MergeCheck,
  type MergeMissing,
} from "../../../../src/catalog.ts";
import { secondsLeft } from "../../../../src/command.ts";
import { entryHref } from "../../../../src/entries.ts";
import { dailyEnds, dailyUseFacts } from "../../../../src/daily-pack.ts";
import { duration } from "../../../../src/format.ts";
import { askedBy } from "../../../../src/live-search.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import { useHydrated } from "../../../use-hydrated.ts";
import { useStep } from "../../../use-step.ts";
import { Facts, type Fact } from "../../facts.tsx";
import { Leave } from "../../leave.tsx";
import { PageHead } from "../../head.tsx";
import { LiveForm } from "../../live-form.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { useSecondsLeft } from "../../seconds-left.ts";
import { sendWith } from "../../send-with.ts";
import { StatusPanel } from "../../status.tsx";
import { OperatorLine } from "../../viewer-access.tsx";
import { mergeStep } from "./actions.ts";
import type { MergeState, Previewed, Problem } from "./steps.ts";
import { Doing } from "../../../interrupted.tsx";

/** A variant named in the address, as getVariant answered it. */
export type Loaded =
  | { readonly kind: "ok"; readonly variant: VariantBody }
  | { readonly kind: "missing" }
  | { readonly kind: "unavailable" };

/** A search among the catalog's published variants: the words, and what it found (null when it
 * failed), each with its name and the line that tells it from the next. */
export interface Found {
  readonly q: string;
  readonly results: readonly { readonly id: string; readonly label: string; readonly line: string }[] | null;
  /** More match than the page shows. */
  readonly more: boolean;
}

type Act = (form: FormData) => void;

interface Shared {
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

const CHOOSE: MergeState = { view: "choose" };

/** The variant when it was read and can be merged, or null. */
const usable = (loaded: Loaded | null) =>
  loaded?.kind === "ok" && loaded.variant.status === "active" ? loaded.variant : null;

export function MergeFlow({
  source,
  target,
  found,
}: {
  /** The duplicate named in the address (`?doublon=`), or null. */
  readonly source: Loaded | null;
  /** The variant kept named in the address (`?cible=`), or null. */
  readonly target: Loaded | null;
  readonly found: Found | null;
}) {
  const [state, act, pending] = useStep(mergeStep, CHOOSE);
  const title = useRef<HTMLHeadingElement>(null);
  // The step shown, a preview by its id: a new preview from one whose time ran out is a new step.
  const step = state.view === "preview" ? `preview:${state.preview.body.preview_id}` : state.view;
  const shown = useRef(step);
  useEffect(() => {
    const failed = "problem" in state; // a state carries `problem` only when one happened
    const moved = shown.current !== step;
    shown.current = step;
    // The button pressed was disabled while the step ran, so focus would be lost: a step that
    // failed and stayed shows what went wrong, a new step its title.
    if (failed) document.getElementById("problem-title")?.focus();
    else if (moved) title.current?.focus();
  }, [state, step]);

  const shared: Shared = { act, pending, titleRef: title };
  switch (state.view) {
    case "choose":
      return <ChooseView {...shared} source={source} target={target} found={found} problem={state.problem} />;
    case "preview":
      return (
        <PreviewView key={state.preview.body.preview_id} {...shared} source={source} target={target} state={state} />
      );
    case "stale":
      return <StaleView {...shared} state={state} />;
    // Units of the duplicate are reserved or pooled, so the merge waits for them (UNITS_COMMITTED);
    // the refusal carries no counts.
    case "blocked":
      return (
        <>
          <PageHead title={t("catalog.merge.blockedTitle")} titleRef={title}>
            {source?.kind === "ok" ? <p>{source.variant.label}</p> : null}
          </PageHead>
          <p>{t("catalog.merge.lock")}</p>
          <p className={state.uncertain === true ? "strong" : undefined}>
            {t(state.uncertain === true ? "catalog.merge.maybeMerged" : "catalog.merge.nothingMerged")}
          </p>
          <Link className="secondary-button" href={entryHref(state.source)} prefetch={false}>
            {t("catalog.merge.openSource")}
          </Link>
        </>
      );
    case "merged":
      return (
        <>
          <PageHead title={t("catalog.merge.mergedTitle")} titleRef={title}>
            <p>{t("catalog.merge.done")}</p>
          </PageHead>
          <Facts
            facts={[
              { label: t("catalog.merge.source"), value: state.merge.source.label },
              { label: t("catalog.merge.target"), value: state.merge.target.label },
              { label: t("catalog.merge.movements"), value: state.merge.movements, figure: true },
              { label: t("catalog.merge.merged"), value: state.at },
              state.merge.by.display_name === undefined
                ? null
                : { label: t("catalog.merge.mergedBy"), value: state.merge.by.display_name },
              { label: t("catalog.merge.reason"), value: state.merge.reason, long: true },
            ]}
          />
          <p>{t("catalog.merge.history")}</p>
          <div className="actions-row">
            <Link className="secondary-button" href={entryHref(state.merge.target.id)} prefetch={false}>
              {t("catalog.merge.openTarget")}
            </Link>
            <Link className="secondary-button" href="/catalogue/produits" prefetch={false}>
              {t("catalog.entries.entry.back")}
            </Link>
          </div>
        </>
      );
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
            <form action={act}>
              <button type="submit" name="intent" value="cancel" className="secondary-button">
                {t("catalog.merge.toChoice")}
              </button>
            </form>
          </Refused>
        </>
      );
  }
}

/** What a step didn't get through, with the request's reference when there is one. A merge that got
 * no answer may have been made, and its retry with nothing changed gets the first receipt (T54); a
 * step refused or unanswered while a merge is in doubt (`doubt`) never says nothing changed: the merge
 * step says the merge may have been made, the out-of-date view's card already does. */
function ProblemPanel({
  problem,
  step,
  doubt = false,
  concluded = false,
}: {
  readonly problem: Problem;
  readonly step: "preview" | "merge";
  readonly doubt?: boolean;
  /** The view under it already says whether something was merged. */
  readonly concluded?: boolean;
}) {
  const unknown = problem.kind === "unreachable" && step === "merge";
  const titleKey: StringKey = unknown
    ? "catalog.merge.unknownTitle"
    : step !== "merge"
      ? "catalog.merge.previewFailedTitle"
      : doubt
        ? "review.notTakenTitle"
        : "catalog.merge.mergeFailedTitle";
  return (
    <StatusPanel
      tone={problem.kind === "unreachable" ? "neutral" : "critical"}
      role="alert"
      titleId="problem-title"
      title={t(titleKey)}
      level={3}
    >
      {problem.kind === "unreachable" ? (
        <p>{t(unknown ? "catalog.merge.unknown" : doubt ? "common.noAnswer" : "common.unchanged")}</p>
      ) : null}
      {problem.kind === "gone" ? <p>{t("catalog.merge.variantGone")}</p> : null}
      {problem.kind === "unfit" ? (
        <>
          <p>{t("catalog.merge.unfit")}</p>
          {concluded ? null : (
            <p className={doubt ? "strong" : undefined}>
              {t(doubt ? "catalog.merge.maybeMerged" : "catalog.merge.nothingMerged")}
            </p>
          )}
        </>
      ) : null}
      {problem.kind === "refused" ? (
        <>
          {doubt && step === "merge" ? (
            <p className="strong">{t("catalog.merge.maybeMerged")}</p>
          ) : (
            <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          )}
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "gone" || problem.kind === "unfit" ? null : <p className="secondary">{t("common.help")}</p>}
    </StatusPanel>
  );
}

/** The address of the choice: the words searched, the duplicate, the variant kept. */
function mergeHref(source: string | null, target: string | null = null): string {
  const query = new URLSearchParams();
  if (source !== null) query.set("doublon", source);
  if (target !== null) query.set("cible", target);
  const text = query.toString();
  return text === "" ? "/catalogue/fusion" : `/catalogue/fusion?${text}`;
}

/** Why a variant named in the address can't be used, or null when it can. */
function unusable(loaded: Loaded | null): string | null {
  if (loaded === null) return null;
  if (loaded.kind === "missing") return t("catalog.merge.variantGone");
  if (loaded.kind === "unavailable") return t("catalog.merge.variantUnavailable");
  return loaded.variant.status === "active" ? null : t("catalog.merge.notActive");
}

/** A product chosen, named by its label, its pack and its specs, and the way to choose another. */
function chosen(label: string, variant: VariantBody, change: string): Fact {
  return {
    label,
    value: (
      <>
        <span className="strong">{variant.label}</span>
        <span className="block">{variantLine(variant)}</span>
        <Link className="link-button" href={change} prefetch={false}>
          <span>
            {t("catalog.merge.change")}
            <span className="visually-hidden"> {label}</span>
          </span>
        </Link>
      </>
    ),
  };
}

/** The search among the catalog's published variants, and what it found, each with the link that
 * chooses it. */
function Search({
  hidden,
  found,
  exclude,
  choose,
  chooseHref,
}: {
  /** The choice already made, carried by the search's address. */
  readonly hidden: string | null;
  readonly found: Found | null;
  readonly exclude: string | null;
  readonly choose: string;
  readonly chooseHref: (id: string) => string;
}) {
  const results = (found?.results ?? []).filter((variant) => variant.id !== exclude);
  const none =
    found === null || results.length > 0
      ? null
      : found.results === null
        ? t("catalog.merge.searchUnavailable")
        : t("catalog.merge.noResult", { q: found.q });
  return (
    <>
      <LiveForm
        action="/catalogue/fusion"
        shown={askedBy([
          ["doublon", hidden ?? ""],
          ["q", found?.q ?? ""],
        ])}
        says={none}
        className="filters"
        role="search"
      >
        {hidden === null ? null : <input type="hidden" name="doublon" value={hidden} />}
        <label className="filter filter-search">
          <span className="secondary">{t("catalog.merge.searchLabel")}</span>
          <input name="q" type="search" className="text-input" maxLength={100} defaultValue={found?.q ?? ""} />
        </label>
      </LiveForm>
      {found === null ? null : none !== null ? (
        <p className={found.results === null ? "notice" : undefined}>{none}</p>
      ) : (
        <section className="stack" aria-labelledby="results">
          <h2 id="results">{t("catalog.merge.results", { q: found.q })}</h2>
          <ul className="choice-list">
            {results.map((variant) => (
              <li key={variant.id}>
                <div>
                  <h3>{variant.label}</h3>
                  <p>{variant.line}</p>
                </div>
                <Link className="link-button" href={chooseHref(variant.id)} prefetch={false}>
                  <span>
                    {choose}
                    <span className="visually-hidden"> {variant.label}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {found.more ? <p className="secondary">{t("catalog.merge.more")}</p> : null}
        </section>
      )}
    </>
  );
}

/** The duplicate, then the product kept; once both are chosen, the merge is checked. */
function ChooseView({
  source,
  target,
  found,
  problem,
  act,
  pending,
  titleRef,
}: Shared & {
  readonly source: Loaded | null;
  readonly target: Loaded | null;
  readonly found: Found | null;
  readonly problem: Problem | undefined;
}) {
  const duplicate = usable(source);
  const kept = duplicate === null ? null : usable(target);
  const same = duplicate !== null && kept?.id === duplicate.id;
  const issue = duplicate === null ? unusable(source) : same ? t("catalog.merge.same") : unusable(target);
  const ready = duplicate !== null && kept !== null && !same;
  return (
    <>
      <PageHead
        title={t(
          duplicate === null
            ? "catalog.merge.sourceTitle"
            : ready
              ? "catalog.merge.title"
              : "catalog.merge.targetTitle",
        )}
        titleRef={titleRef}
      >
        <p>{t("catalog.merge.subtitle")}</p>
      </PageHead>
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
      {duplicate === null ? null : (
        <Facts
          facts={[
            chosen(t("catalog.merge.source"), duplicate, mergeHref(null)),
            ready ? chosen(t("catalog.merge.target"), kept, mergeHref(duplicate.id)) : null,
          ]}
        />
      )}
      {issue === null ? null : <p className="notice">{issue}</p>}
      {ready ? (
        <form action={act} className="actions-row">
          <input type="hidden" name="source" value={duplicate.id} />
          <input type="hidden" name="target" value={kept.id} />
          <button type="submit" name="intent" value="preview" className="primary" disabled={pending}>
            {t("catalog.merge.previewButton")}
          </button>
          <Cancel source={duplicate.id} pending={pending} />
        </form>
      ) : (
        <>
          <Search
            hidden={duplicate?.id ?? null}
            found={found}
            exclude={duplicate?.id ?? null}
            choose={t(duplicate === null ? "catalog.merge.chooseSource" : "catalog.merge.chooseTarget")}
            chooseHref={(id) => (duplicate === null ? mergeHref(id) : mergeHref(duplicate.id, id))}
          />
          <Cancel source={duplicate?.id ?? null} pending={pending} />
        </>
      )}
    </>
  );
}

/** Back to the duplicate's page, where a merge starts, or to the products. */
const Cancel = ({ source, pending }: { readonly source: string | null; readonly pending: boolean }) => (
  <Leave href={source === null ? "/catalogue/produits" : entryHref(source)} pending={pending} />
);

/** A product to merge by its name and its id: two duplicates may bear one name. */
const Named = ({ variant }: { readonly variant: Previewed["body"]["source"] }) => (
  <>
    <span className="block">{variant.label}</span>
    <span className="reference secondary">{variant.id}</span>
  </>
);

/** The shops' registrations a merge removes, and why (the contract's `registrations_doubled` and
 * `registrations_ended`): none, nothing. */
function Removed({ doubled, ended }: { readonly doubled: number; readonly ended: number }) {
  if (doubled + ended === 0) return null;
  return (
    <section className="stack" aria-labelledby="removed">
      <h2 id="removed">{t("catalog.merge.removedTitle")}</h2>
      <ul className="plain-list">
        {ended === 0 ? null : (
          <li>{t(ended === 1 ? "catalog.merge.endedSale.one" : "catalog.merge.endedSale.many", { n: ended })}</li>
        )}
        {doubled === 0 ? null : (
          <li>{t(doubled === 1 ? "catalog.merge.doubled.one" : "catalog.merge.doubled.many", { n: doubled })}</li>
        )}
      </ul>
    </section>
  );
}

/** The open requests, offers and Plans d'achat that name the duplicate, and what becomes of them (T65, T72). */
function Open({
  requests,
  offers,
  buyingPlans,
}: {
  readonly requests: number;
  readonly offers: number;
  readonly buyingPlans: number;
}) {
  return (
    <section className="stack" aria-labelledby="open">
      <h2 id="open">{t("catalog.merge.openTitle")}</h2>
      <Facts
        facts={[
          { label: t("catalog.merge.requests"), value: requests, figure: true },
          { label: t("catalog.merge.offers"), value: offers, figure: true },
          // None is the usual answer: said only when there are some.
          buyingPlans === 0 ? null : { label: t("catalog.merge.buyingPlans"), value: buyingPlans, figure: true },
        ]}
      />
      {requests === 0 ? null : <p>{t("catalog.merge.requestsGo")}</p>}
      {offers === 0 ? null : <p>{t("catalog.merge.offersGo")}</p>}
      {buyingPlans === 0 ? null : <p>{t("catalog.merge.buyingPlansGo")}</p>}
    </section>
  );
}

/** What the merge does, as the API's preview counted it: the branches, stock lines, units and shops'
 * registrations moved into the product kept, through the ledger (the contract's VariantMerge; T22), those it
 * removes, the open requests and offers, and the history that stays (spec §26; T59); beside it, what can be
 * done. */
function StepView({
  titleRef,
  title,
  preview,
  children,
}: {
  readonly titleRef: Shared["titleRef"];
  readonly title: string;
  readonly preview: Previewed | null;
  readonly children: ReactNode;
}) {
  const affected = preview?.body.affected;
  const doubled = affected?.registrations_doubled ?? 0;
  const ended = affected?.registrations_ended ?? 0;
  const daily = affected?.daily_pack;
  const counted = daily === undefined ? [] : dailyUseFacts(daily);
  return (
    <>
      <PageHead title={title} titleRef={titleRef}>
        <p>{t("catalog.merge.subtitle")}</p>
      </PageHead>
      <div className="record">
        <div className="record-main">
          {preview === null ? null : (
            <>
              <Facts
                facts={[
                  { label: t("catalog.merge.source"), value: <Named variant={preview.body.source} /> },
                  { label: t("catalog.merge.target"), value: <Named variant={preview.body.target} /> },
                ]}
              />
              <section className="stack" aria-labelledby="touched">
                <h2 id="touched">{t("catalog.merge.touchedTitle")}</h2>
                <Facts
                  facts={[
                    { label: t("catalog.merge.branches"), value: preview.body.affected.branches, figure: true },
                    { label: t("catalog.merge.lines"), value: preview.body.affected.stock_lines, figure: true },
                    { label: t("catalog.merge.units"), value: preview.body.affected.units, figure: true },
                    preview.body.affected.registrations === undefined
                      ? null
                      : {
                          label: t("catalog.merge.registrations"),
                          value: Math.max(0, preview.body.affected.registrations - doubled - ended),
                          figure: true,
                        },
                  ]}
                />
              </section>
              <Removed doubled={doubled} ended={ended} />
              {affected?.open_requests === undefined || affected.open_offers === undefined ? null : (
                <Open
                  requests={affected.open_requests}
                  offers={affected.open_offers}
                  buyingPlans={affected.open_buying_plans ?? 0}
                />
              )}
              {daily === undefined ? null : (
                <section className="stack" aria-labelledby="daily">
                  <h2 id="daily">{t("catalog.entries.daily.fact")}</h2>
                  {counted.length === 0 ? null : <Facts facts={counted} />}
                  <p>{t("catalog.entries.daily.duplicateLeaves")}</p>
                  {dailyEnds(daily).length > 0 ? <p>{t("catalog.entries.daily.duplicateAsked")}</p> : null}
                </section>
              )}
            </>
          )}
          <section className="stack" aria-labelledby="history">
            <h2 id="history">{t("catalog.merge.historyTitle")}</h2>
            <p>{t("catalog.merge.history")}</p>
          </section>
        </div>
        <section className="record-actions" aria-labelledby="actions-title">
          <h2 id="actions-title">{t("review.actions")}</h2>
          {children}
        </section>
      </div>
    </>
  );
}

function PreviewView({
  source,
  target,
  state,
  ...shared
}: Shared & {
  /** Both products as the page read them, to say what they plainly don't share. */
  readonly source: Loaded | null;
  readonly target: Loaded | null;
  readonly state: Extract<MergeState, { view: "preview" }>;
}) {
  const { preview } = state;
  const differ =
    source?.kind === "ok" &&
    target?.kind === "ok" &&
    source.variant.id === preview.body.source.id &&
    target.variant.id === preview.body.target.id
      ? differences(source.variant, target.variant)
      : [];
  const { act, pending, titleRef } = shared;
  const [reason, setReason] = useState(state.reason);
  const [checks, setChecks] = useState<readonly MergeCheck[]>(state.checks);
  // The empty field is announced as invalid once it was left empty or sent empty. The merge's button
  // stays disabled while something lacks, so once the reason was left the checks that lack say so too.
  const [touched, setTouched] = useState(false);
  const left = useSecondsLeft(secondsLeft(preview.body));
  // Which button sent the step that's running: only a merge on its way keeps the preview past its
  // time; a new preview asked from "Aperçu périmé" keeps that view while it runs.
  const [sending, setSending] = useState<"merge" | "preview" | null>(null);
  const hydrated = useHydrated();
  const expired = left <= 0;
  const checked = mergeBody(preview.body.preview_id, checks, reason);
  const lacking: readonly MergeMissing[] = "missing" in checked ? checked.missing : [];
  const sent = state.missing ?? [];
  const shows = (field: MergeMissing) => lacking.includes(field) && (sent.includes(field) || touched);
  useEffect(() => {
    // After a send that lacked something, focus its first field.
    const first = state.missing?.[0];
    if (first !== undefined) document.getElementById(`field-${first}`)?.focus();
  }, [state]);
  // Out of time, the preview shows "Aperçu périmé" in the page, unless a merge is on its way or an
  // attempt is in doubt: then only an answer to the same key can tell whether it was made, so the
  // preview stays, with its retry (T54).
  const outOfTime = expired && !(pending && sending === "merge") && state.unanswered === undefined;
  useEffect(() => {
    if (outOfTime) titleRef.current?.focus();
  }, [outOfTime, titleRef]);

  if (outOfTime) {
    return (
      <StaleView
        {...shared}
        state={{
          view: "stale",
          source: preview.body.source.id,
          target: preview.body.target.id,
          preview,
          reason,
        }}
        onSend={() => {
          setSending("preview");
        }}
      />
    );
  }
  return (
    <StepView titleRef={titleRef} title={t("catalog.merge.checkTitle")} preview={preview}>
      {state.problem === undefined ? null : (
        <ProblemPanel problem={state.problem} step="merge" doubt={state.unanswered !== undefined} />
      )}
      <form
        action={act}
        onSubmit={(event) => {
          setSending("merge");
          sendWith(act)(event);
        }}
        className="stack"
        noValidate
      >
        <fieldset
          className="choices"
          aria-describedby={differ.length === 0 ? "checks-error" : "differences checks-error"}
        >
          <legend className="card-lead">{t("catalog.merge.checksTitle")}</legend>
          {differ.length === 0 ? null : (
            <div id="differences" className="stack">
              {differ.map((line) => (
                <p key={line} className="notice">
                  {line}
                </p>
              ))}
            </div>
          )}
          {MERGE_CHECKS.map((check, index) => (
            <label key={check} className="choice">
              <input
                type="checkbox"
                id={index === 0 ? "field-checks" : undefined}
                name="check"
                value={check}
                aria-invalid={shows("checks")}
                checked={checks.includes(check)}
                onChange={(event) => {
                  const on = event.target.checked;
                  setChecks((current) => MERGE_CHECKS.filter((c) => (c === check ? on : current.includes(c))));
                }}
              />
              <span>{t(`catalog.merge.check.${check}`)}</span>
            </label>
          ))}
          <p id="checks-error" className="field-error" role="alert">
            {shows("checks") ? t("catalog.merge.checksMissing") : null}
          </p>
        </fieldset>
        <div className="stack">
          <ReasonField
            label={t("catalog.merge.reason")}
            help={t("catalog.merge.reasonHelp")}
            missing={t("catalog.merge.reasonMissing")}
            value={reason}
            required
            invalid={shows("reason")}
            onChange={setReason}
            onBlur={() => {
              setTouched(true);
            }}
          />
        </div>
        <p className="strong">{t("catalog.merge.final")}</p>
        <p className="secondary">
          {expired ? t("catalog.merge.expired") : t("catalog.merge.validFor", { time: duration(left) })}
        </p>
        <OperatorLine operation="mergeVariants" effect="access.takesEffect" />
        <div className="actions-row">
          <button
            type="submit"
            name="intent"
            value="merge"
            className="primary"
            disabled={pending || (hydrated && lacking.length > 0)}
          >
            <Doing pending={pending} busy={t("catalog.merge.saving")}>
              {t("catalog.merge.confirm")}
            </Doing>
          </button>
          <button type="submit" name="intent" value="cancel" className="secondary-button" disabled={pending}>
            {t("catalog.merge.toChoice")}
          </button>
        </div>
      </form>
    </StepView>
  );
}

/** "Aperçu périmé": nothing was merged, or an earlier attempt may have been; a new preview, with the
 * reason kept, comes before merging. */
function StaleView({
  state,
  onSend,
  act,
  pending,
  titleRef,
}: Shared & { readonly state: Extract<MergeState, { view: "stale" }>; readonly onSend?: () => void }) {
  const { preview, reason } = state;
  const doubt = state.uncertain === true;
  return (
    <StepView titleRef={titleRef} title={t("catalog.merge.staleTitle")} preview={preview}>
      {state.problem === undefined ? null : (
        <ProblemPanel problem={state.problem} step="preview" doubt={doubt} concluded />
      )}
      <div className="stack">
        <p>{t("catalog.merge.stale")}</p>
        <p className={doubt ? "strong" : undefined}>
          {t(doubt ? "catalog.merge.maybeMerged" : "catalog.merge.nothingMerged")}
        </p>
        {preview === null ? null : <p className="secondary">{t("catalog.merge.previewedAt", { time: preview.at })}</p>}
      </div>
      {reason === "" ? null : (
        <Facts stacked facts={[{ label: t("catalog.merge.reasonKept"), value: reason, long: true }]} />
      )}
      <form action={act} onSubmit={onSend} className="actions-row">
        <input type="hidden" name="source" value={state.source} />
        <input type="hidden" name="target" value={state.target} />
        <input type="hidden" name="reason" value={reason} />
        <button type="submit" name="intent" value="preview" className="primary" disabled={pending}>
          {t("catalog.merge.again")}
        </button>
        <button type="submit" name="intent" value="cancel" className="secondary-button" disabled={pending}>
          {t("catalog.merge.toChoice")}
        </button>
      </form>
    </StepView>
  );
}
