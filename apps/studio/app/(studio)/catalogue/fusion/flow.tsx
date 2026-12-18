"use client";
// S02's merge of two references and its steps (spec §19, §24, §26; ux §27; T1, T54, T59), built from
// handoff 2's F32, F35 and F36 and handoff 1's F51:
// - the choice (F32): the duplicate, then the variant kept, each found with the catalog's search and
//   named by its label, its pack and its specs; both in the page's address (./page.tsx);
// - the preview (F51): both references, the branches, stock lines and units the merge moves, the
//   history kept, F51's three checks, the reason, and a plain line that a merge can't be undone
//   (spec §24); it counts down from the time the API gave it (T1), and at zero shows "Aperçu
//   périmé" itself, with the reason kept, as the API would;
// - "Fusion bloquée" (F35) while units are reserved or pooled, "Fusion faite" (F36), and the
//   refused state (F47).
// Each step posts to one server action (./actions.ts) and shows what comes back; focus moves to the
// title when the step changes, to what went wrong when a step fails and stays, and to the first
// field a merge lacks.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type RefObject } from "react";

import type { VariantBody } from "../../../../src/api.ts";
import { MERGE_CHECKS, mergeBody, variantLine, type MergeCheck, type MergeMissing } from "../../../../src/catalog.ts";
import { secondsLeft } from "../../../../src/command.ts";
import { duration } from "../../../../src/format.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import { Icon } from "../../../icons.tsx";
import { useHydrated } from "../../../use-hydrated.ts";
import { AccessCard } from "../../access.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { ReasonField } from "../../reason-field.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { mergeStep } from "./actions.ts";
import type { MergeState, Previewed, Problem } from "./steps.ts";

/** A variant named in the address, as getVariant answered it. */
export type Loaded =
  | { readonly kind: "ok"; readonly variant: VariantBody }
  | { readonly kind: "missing" }
  | { readonly kind: "unavailable" };

/** A search with the catalog's public search: the words, and the active variants it found (null
 * when it failed). */
export interface Found {
  readonly q: string;
  readonly results: readonly VariantBody[] | null;
}

type Act = (form: FormData) => void;

interface Shared {
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

const CHOOSE: MergeState = { view: "choose" };

/** The variant when it was read and can be merged, or null. */
const usable = (loaded: Loaded | null) =>
  loaded?.kind === "ok" && loaded.variant.status === "active" ? loaded.variant : null;

export function MergeFlow({
  badge,
  roles,
  source,
  target,
  found,
}: {
  readonly badge: string | null;
  readonly roles: readonly StudioRole[] | null;
  /** The duplicate named in the address (`?doublon=`), or null. */
  readonly source: Loaded | null;
  /** The variant kept named in the address (`?cible=`), or null. */
  readonly target: Loaded | null;
  readonly found: Found | null;
}) {
  const [state, act, pending] = useActionState(mergeStep, CHOOSE);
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

  const shared: Shared = { badge, roles, act, pending, titleRef: title };
  switch (state.view) {
    case "choose":
      return <ChooseView {...shared} source={source} target={target} found={found} problem={state.problem} />;
    case "preview":
      return <PreviewView key={state.preview.body.preview_id} {...shared} state={state} />;
    case "stale":
      return <StaleView {...shared} state={state} />;
    case "blocked":
      return <BlockedView {...shared} source={source} uncertain={state.uncertain === true} />;
    case "merged":
      return <MergedView {...shared} state={state} />;
    case "refused":
      return (
        <>
          <PageHead section={t("catalog.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation={state.operation} scope="action" roles={state.roles} reference={state.reference}>
            <form action={act}>
              <button type="submit" name="intent" value="cancel" className="secondary-button">
                {t("catalog.merge.cancel")}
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
}: {
  readonly problem: Problem;
  readonly step: "preview" | "merge";
  readonly doubt?: boolean;
}) {
  const unknown = problem.kind === "unreachable" && step === "merge";
  const titleKey: StringKey = unknown
    ? "catalog.merge.unknownTitle"
    : step === "merge"
      ? "catalog.merge.mergeFailedTitle"
      : "catalog.merge.previewFailedTitle";
  return (
    <StatusPanel tone="critical" role="alert" titleId="problem-title" level={3} title={t(titleKey)}>
      {problem.kind === "unreachable" ? (
        <p>{t(unknown ? "catalog.merge.unknown" : doubt ? "common.noAnswer" : "common.unchanged")}</p>
      ) : null}
      {problem.kind === "gone" ? <p>{t("catalog.merge.variantGone")}</p> : null}
      {problem.kind === "refused" ? (
        <>
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt && step === "merge" ? <p className="strong">{t("catalog.merge.maybeMerged")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "gone" ? null : <p className="secondary">{t("common.help")}</p>}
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

/** A variant as F32 names it: its label, then its pack and specs. */
function VariantCard({
  id,
  title,
  variant,
  kept,
  change,
}: {
  readonly id: string;
  readonly title: string;
  readonly variant: { readonly label: string; readonly line?: string };
  /** True for the variant kept: F32's check beside "Conserver cette référence principale". */
  readonly kept?: boolean;
  /** The link back to choose it again. */
  readonly change?: string;
}) {
  return (
    <section className="card" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <p className="strong">{variant.label}</p>
      {variant.line === undefined || variant.line === "" ? null : <p className="secondary">{variant.line}</p>}
      {kept === true ? (
        <p className="with-icon">
          <Icon name="check" />
          {t("catalog.merge.keep")}
        </p>
      ) : null}
      {change === undefined ? null : (
        <Link className="link-button" href={change} prefetch={false}>
          {t("catalog.merge.change")}
          <span className="visually-hidden"> {title}</span>
        </Link>
      )}
    </section>
  );
}

/** The search form and its results, each with the link that chooses it. */
function SearchCard({
  heading,
  hidden,
  found,
  exclude,
  chooseLabel,
  chooseHref,
}: {
  readonly heading: string;
  /** The choice already made, carried by the search's address. */
  readonly hidden: Readonly<Record<string, string>>;
  readonly found: Found | null;
  readonly exclude: string | null;
  readonly chooseLabel: string;
  readonly chooseHref: (id: string) => string;
}) {
  const results = (found?.results ?? []).filter((variant) => variant.id !== exclude);
  return (
    <section className="card" aria-labelledby="search">
      <h2 id="search">{heading}</h2>
      <form action="/catalogue/fusion" method="get" className="search-row" role="search">
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label htmlFor="q" className="card-lead">
          {t("catalog.merge.searchLabel")}
        </label>
        <input
          id="q"
          name="q"
          type="search"
          className="search-input"
          maxLength={100}
          defaultValue={found?.q ?? ""}
          placeholder={t("catalog.merge.searchPlaceholder")}
          aria-describedby="q-help"
        />
        <p id="q-help" className="secondary">
          {t("catalog.merge.searchHelp")}
        </p>
        <button type="submit" className="secondary-button">
          {t("catalog.merge.searchButton")}
        </button>
      </form>
      {found === null ? null : found.results === null ? (
        <p className="notice">{t("catalog.merge.searchUnavailable")}</p>
      ) : results.length === 0 ? (
        <p className="secondary">{t("catalog.merge.noResult", { q: found.q })}</p>
      ) : (
        <>
          <h3>{t("catalog.merge.results", { q: found.q })}</h3>
          <ul className="history-list">
            {results.map((variant) => (
              <li key={variant.id}>
                <p className="strong">{variant.label}</p>
                <p className="secondary">{variantLine(variant)}</p>
                <Link className="link-button" href={chooseHref(variant.id)} prefetch={false}>
                  {chooseLabel}
                  <span className="visually-hidden"> {variant.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** F32: choose the duplicate, then the variant kept; once both are chosen, preview the merge. */
function ChooseView({
  source,
  target,
  found,
  problem,
  ...shared
}: Shared & {
  readonly source: Loaded | null;
  readonly target: Loaded | null;
  readonly found: Found | null;
  readonly problem: Problem | undefined;
}) {
  const duplicate = usable(source);
  const keptVariant = duplicate === null ? null : usable(target);
  const same = duplicate !== null && keptVariant !== null && duplicate.id === keptVariant.id;
  const ready = duplicate !== null && keptVariant !== null && !same;
  const sourceIssue = unusable(source);
  const targetIssue = duplicate === null ? null : same ? t("catalog.merge.same") : unusable(target);
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t(duplicate === null ? "catalog.merge.sourceTitle" : "catalog.merge.targetTitle")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{t("catalog.merge.subtitle")}</p>
      </PageHead>
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
      <div className="recordgrid">
        <div className="stack">
          {duplicate === null ? (
            <>
              {sourceIssue === null ? null : <p className="notice">{sourceIssue}</p>}
              <SearchCard
                heading={t("catalog.merge.sourceTitle")}
                hidden={{}}
                found={found}
                exclude={null}
                chooseLabel={t("catalog.merge.chooseSource")}
                chooseHref={(id) => mergeHref(id)}
              />
            </>
          ) : (
            <>
              <VariantCard
                id="source"
                title={t("catalog.merge.sourceCard")}
                variant={{ label: duplicate.label, line: variantLine(duplicate) }}
                change={mergeHref(null)}
              />
              {targetIssue === null ? null : <p className="notice">{targetIssue}</p>}
              {ready ? (
                <VariantCard
                  id="target"
                  title={t("catalog.merge.targetCard")}
                  variant={{ label: keptVariant.label, line: variantLine(keptVariant) }}
                  kept
                  change={mergeHref(duplicate.id)}
                />
              ) : (
                <SearchCard
                  heading={t("catalog.merge.targetTitle")}
                  hidden={{ doublon: duplicate.id }}
                  found={found}
                  exclude={duplicate.id}
                  chooseLabel={t("catalog.merge.chooseTarget")}
                  chooseHref={(id) => mergeHref(duplicate.id, id)}
                />
              )}
            </>
          )}
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="next">
            <h2 id="next">{t("catalog.merge.nextTitle")}</h2>
            <p>{t(ready ? "catalog.merge.next" : "catalog.merge.chooseFirst")}</p>
            <form action={shared.act} className="decision">
              {ready ? (
                <>
                  <input type="hidden" name="source" value={duplicate.id} />
                  <input type="hidden" name="target" value={keptVariant.id} />
                  <button type="submit" name="intent" value="preview" className="primary" disabled={shared.pending}>
                    {t("catalog.merge.previewButton")}
                  </button>
                </>
              ) : null}
              <Link className="link-button centred-link" href="/catalogue" prefetch={false}>
                {t("catalog.merge.cancel")}
              </Link>
            </form>
          </section>
          <AccessCard operation="mergeVariants" roles={shared.roles} />
        </div>
      </div>
    </>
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

/** The branches, stock lines and units the merge moves into the variant kept, through the ledger:
 * a `merge_out` and a `merge_in` movement at each branch (the contract's VariantMerge; T22). */
function TouchedCard({ preview }: { readonly preview: Previewed }) {
  const { affected } = preview.body;
  return (
    <section className="card" aria-labelledby="touched">
      <h2 id="touched">{t("catalog.merge.touchedTitle")}</h2>
      <dl className="rows">
        <div className="row">
          <dt>{t("catalog.merge.branches")}</dt>
          <dd className="figure">{affected.branches}</dd>
        </div>
        <div className="row">
          <dt>{t("catalog.merge.lines")}</dt>
          <dd className="figure">{affected.stock_lines}</dd>
        </div>
        <div className="row">
          <dt>{t("catalog.merge.units")}</dt>
          <dd className="figure">{affected.units}</dd>
        </div>
      </dl>
    </section>
  );
}

/** F51's "Historique conservé": the duplicate's ids and labels stay with what already names it
 * (spec §26; T59). */
function HistoryCard() {
  return (
    <section className="card" aria-labelledby="history">
      <h2 id="history">{t("catalog.merge.historyTitle")}</h2>
      <p>{t("catalog.merge.history")}</p>
    </section>
  );
}

function PreviewView({ state, ...shared }: Shared & { readonly state: Extract<MergeState, { view: "preview" }> }) {
  const { preview } = state;
  const { act, pending, titleRef } = shared;
  const [reason, setReason] = useState(state.reason);
  const [checks, setChecks] = useState<readonly MergeCheck[]>(state.checks);
  // F49 marks the empty field; it's announced as invalid once it was left empty or sent empty. The
  // merge's button stays disabled while something lacks, so once the reason was left the checks
  // that lack say so too.
  const [touched, setTouched] = useState(false);
  const left = useSecondsLeft(preview);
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
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.merge.title")}
        titleRef={titleRef}
      >
        <p className="secondary">{t("catalog.merge.previewSubtitle")}</p>
      </PageHead>
      <form
        action={act}
        onSubmit={() => {
          setSending("merge");
        }}
        className="recordgrid"
        noValidate
      >
        <div className="stack">
          <VariantCard id="source" title={t("catalog.merge.sourceSelected")} variant={preview.body.source} />
          <VariantCard id="target" title={t("catalog.merge.main")} variant={preview.body.target} kept />
          <TouchedCard preview={preview} />
          <HistoryCard />
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="checks-title">
            <h2 id="checks-title">{t("catalog.merge.checksTitle")}</h2>
            <fieldset className="choices" aria-describedby="checks-error">
              <legend className="visually-hidden">{t("catalog.merge.checksTitle")}</legend>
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
            <div className="decision">
              <ReasonField
                label={t("catalog.merge.reason")}
                help={t("catalog.merge.reasonHelp")}
                missing={t("catalog.merge.reasonMissing")}
                placeholder={t("catalog.form.placeholder")}
                value={reason}
                required
                invalid={shows("reason")}
                onChange={setReason}
                onBlur={() => {
                  setTouched(true);
                }}
              />
              <p className="strong with-icon">
                <Icon name="warning" />
                {t("catalog.merge.final")}
              </p>
              {state.problem === undefined ? null : (
                <ProblemPanel problem={state.problem} step="merge" doubt={state.unanswered !== undefined} />
              )}
              <p className="secondary with-icon">
                <Icon name="clock" />
                {expired ? t("catalog.merge.expired") : t("catalog.merge.validFor", { time: duration(left) })}
              </p>
              <button
                type="submit"
                name="intent"
                value="merge"
                className="primary"
                disabled={pending || (hydrated && lacking.length > 0)}
              >
                {pending ? t("catalog.merge.saving") : t("catalog.merge.confirm")}
              </button>
              <button type="submit" name="intent" value="cancel" className="text-button centred" disabled={pending}>
                {t("catalog.merge.cancel")}
              </button>
            </div>
          </section>
          <AccessCard operation="mergeVariants" roles={shared.roles} />
        </div>
      </form>
    </>
  );
}

/** "Aperçu périmé": nothing was merged; preview again, with the reason kept, before merging. */
function StaleView({
  state,
  onSend,
  ...shared
}: Shared & { readonly state: Extract<MergeState, { view: "stale" }>; readonly onSend?: () => void }) {
  const { preview } = state;
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.merge.staleTitle")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">
          {preview === null
            ? t("catalog.merge.subtitle")
            : t("catalog.merge.staleLine", { source: preview.body.source.label, target: preview.body.target.label })}
        </p>
      </PageHead>
      {state.problem === undefined ? null : (
        <ProblemPanel problem={state.problem} step="preview" doubt={state.uncertain === true} />
      )}
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="stale" icon="clock" tone="warn" title={t("catalog.merge.staleCard")}>
            <p>{t("catalog.merge.stale")}</p>
            <p className={state.uncertain === true ? "strong" : undefined}>
              {t(state.uncertain === true ? "catalog.merge.maybeMerged" : "catalog.merge.nothingMerged")}
            </p>
          </CircleCard>
          {preview === null ? null : (
            <section className="card" aria-labelledby="stale-merge">
              <h2 id="stale-merge">{t("catalog.merge.staleMerge")}</h2>
              <dl className="rows">
                <div className="row">
                  <dt>{t("catalog.merge.staleInitial")}</dt>
                  <dd>{preview.at}</dd>
                </div>
                <div className="row">
                  <dt>{t("catalog.merge.staleSource")}</dt>
                  <dd>{preview.body.source.label}</dd>
                </div>
                <div className="row">
                  <dt>{t("catalog.merge.staleTarget")}</dt>
                  <dd>{preview.body.target.label}</dd>
                </div>
              </dl>
              <p>{t("catalog.merge.staleKept")}</p>
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="stale-actions">
            <h2 id="stale-actions">{t(state.reason === "" ? "catalog.merge.actions" : "catalog.merge.reasonKept")}</h2>
            {state.reason === "" ? null : <p>{state.reason}</p>}
            <form action={shared.act} onSubmit={onSend} className="decision">
              <input type="hidden" name="source" value={state.source} />
              <input type="hidden" name="target" value={state.target} />
              <input type="hidden" name="reason" value={state.reason} />
              <button type="submit" name="intent" value="preview" className="primary" disabled={shared.pending}>
                {t("catalog.merge.again")}
              </button>
              <button type="button" className="primary" disabled>
                {t("catalog.merge.confirm")}
              </button>
              <button
                type="submit"
                name="intent"
                value="cancel"
                className="text-button centred"
                disabled={shared.pending}
              >
                {t("catalog.merge.cancel")}
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}

/** "Fusion bloquée" (handoff 2's F35): units of the duplicate are reserved or pooled, so the merge
 * waits for them (UNITS_COMMITTED). The contract's refusal carries no counts, so F35's "Stock
 * concerné" and its "Consulter les allocations" are left out. */
function BlockedView({
  source,
  uncertain,
  ...shared
}: Shared & { readonly source: Loaded | null; readonly uncertain: boolean }) {
  const duplicate = source?.kind === "ok" ? source.variant : null;
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.merge.blockedTitle")}
        titleRef={shared.titleRef}
      >
        {duplicate === null ? null : <p className="secondary">{duplicate.label}</p>}
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="blocked" icon="lock" tone="warn" title={t("catalog.merge.lockTitle")}>
            <p>{t("catalog.merge.lock")}</p>
            <p className={uncertain ? "strong" : "secondary"}>
              {t(uncertain ? "catalog.merge.maybeMerged" : "catalog.merge.nothingMerged")}
            </p>
          </CircleCard>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="blocked-actions">
            <h2 id="blocked-actions">{t("catalog.merge.actions")}</h2>
            <div className="decision">
              <button type="button" className="primary" disabled>
                {t("catalog.merge.confirm")}
              </button>
              <Link className="secondary-button" href="/catalogue" prefetch={false}>
                {t("catalog.merge.back")}
              </Link>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

/** "Fusion faite" (handoff 2's F36): the merge as the API recorded it, the variant kept, the
 * movements through the ledger, and the history kept (T59). */
function MergedView({ state, ...shared }: Shared & { readonly state: Extract<MergeState, { view: "merged" }> }) {
  const { merge, at } = state;
  const name = merge.by.display_name;
  return (
    <>
      <PageHead
        section={t("catalog.section")}
        badge={shared.badge}
        title={t("catalog.merge.mergedTitle")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{name === undefined ? at : t("catalog.merge.by", { time: at, name })}</p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="merged" icon="check" tone="confirmed" title={t("catalog.merge.doneTitle")}>
            <p>{t("catalog.merge.done")}</p>
            <dl className="rows">
              <div className="row">
                <dt>{t("catalog.merge.sourceSelected")}</dt>
                <dd>{merge.source.label}</dd>
              </div>
              <div className="row">
                <dt>{t("catalog.merge.movements")}</dt>
                <dd className="figure">{merge.movements}</dd>
              </div>
            </dl>
            <p className="secondary kept-text">{t("catalog.merge.reasonRecorded", { reason: merge.reason })}</p>
          </CircleCard>
          <VariantCard id="kept" title={t("catalog.merge.keptTitle")} variant={merge.target} />
        </div>
        <div className="stack">
          <HistoryCard />
          <Link className="secondary-button" href="/catalogue" prefetch={false}>
            {t("catalog.merge.back")}
          </Link>
        </div>
      </div>
    </>
  );
}
