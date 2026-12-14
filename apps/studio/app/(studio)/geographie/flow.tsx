"use client";
// S01 / Localités et zones and its steps (spec §2, §19; ux §19, §27), built from handoff 2's frames
// F26 to F30 and F47 and, for a zone's preview, handoff 1's F48 and F49:
// - the list (F26): each locality, its zones with their state and branches, and for an
//   administrator the change each offers ("Gérer la localité", and a zone's own change);
// - a change's preview (F27, F28; F48, F49): who it affects as counts, its effect, the reason;
// - "Aperçu périmé" (F29), "Changement appliqué" (F30), and the refused state (F47).
// Each step posts to one server action (./actions.ts) and shows what comes back; focus moves to
// the title when the step changes, and to what went wrong when a step fails and stays.
// The preview counts down from the time the API gave it (T1): the seconds left when it answered,
// then the browser's monotonic clock, never its date. At zero the page shows "Aperçu périmé"
// itself, with the reason kept, as the API would.
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type RefObject } from "react";

import type { LocalityListBody } from "../../../src/api.ts";
import { duration } from "../../../src/format.ts";
import {
  actionFor,
  cleanReason,
  findTarget,
  onLocality,
  opens,
  REASON_MAX,
  secondsLeft,
  type GeographyAction,
} from "../../../src/geography.ts";
import type { StudioRole } from "../../../src/roles.ts";
import { t, type StringKey } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";
import { useHydrated } from "../../use-hydrated.ts";
import { AccessCard } from "../access.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";
import { geographyStep } from "./actions.ts";
import { PageHead } from "../head.tsx";
import type { GeographyState, Picked, Previewed, Problem } from "./steps.ts";

const LIST: GeographyState = { view: "list" };

type Act = (form: FormData) => void;

interface Shared {
  readonly list: LocalityListBody;
  readonly badge: string | null;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  /** The viewer's roles; null when the overview couldn't say. */
  readonly roles: readonly StudioRole[] | null;
}

export function GeographyFlow({
  list,
  badge,
  refreshed,
  canChange,
  readOnly,
  roles,
  initial = LIST,
}: {
  readonly list: LocalityListBody;
  readonly badge: string | null;
  /** "2 décembre à 08:40": when the API answered the list. */
  readonly refreshed: string | null;
  readonly canChange: boolean;
  /** The viewer's roles are known and none may change the geography. */
  readonly readOnly: boolean;
  readonly roles: readonly StudioRole[] | null;
  /** The step to start at: a preview opened from the history's link. */
  readonly initial?: GeographyState;
}) {
  const [state, act, pending] = useActionState(geographyStep, initial);
  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef<GeographyState["view"]>("list");
  useEffect(() => {
    const failed = "problem" in state; // a state carries `problem` only when one happened
    const moved = shown.current !== state.view;
    shown.current = state.view;
    // The button pressed was disabled while the step ran, so focus would be lost: a step that
    // failed and stayed shows what went wrong, a new step its title. "Aperçu périmé" asked again
    // can stay "Aperçu périmé" with its button gone (the change found in place), so it takes the
    // title too; a preview sent without its reason keeps the focus on the reason field.
    if (failed) document.getElementById("problem-title")?.focus();
    else if (moved || state.view === "stale") title.current?.focus();
  }, [state]);
  useEffect(() => {
    // A preview opened from the history's link: a reload shows the list, not another preview.
    if (initial.view !== "list") window.history.replaceState(null, "", "/geographie");
  }, [initial]);

  const shared: Shared = { list, badge, act, pending, titleRef: title, roles };
  switch (state.view) {
    case "list":
      return (
        <ListView {...shared} refreshed={refreshed} canChange={canChange} readOnly={readOnly} problem={state.problem} />
      );
    case "preview":
      return <PreviewView key={state.preview.body.preview_id} {...shared} state={state} />;
    case "stale":
      return (
        <StaleView
          {...shared}
          picked={state.picked}
          preview={state.preview}
          reason={state.reason}
          inPlace={state.inPlace === true}
          problem={state.problem}
        />
      );
    case "applied":
      return <AppliedView {...shared} state={state} />;
    case "refused":
      return (
        <>
          <PageHead section={t("geography.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation={state.operation} scope="action" roles={state.roles} reference={state.reference}>
            <form action={act}>
              <button type="submit" name="intent" value="cancel" className="secondary-button">
                {t("geography.back")}
              </button>
            </form>
          </Refused>
        </>
      );
  }
}

/** A change's locality or zone: its name, and where it is ("Pissy · Ouagadougou" for a zone). */
function placeOf(list: LocalityListBody, picked: Picked) {
  const target = findTarget(list, picked.targetId);
  const name = target?.name ?? t("geography.unknownPlace");
  const locality = target?.locality ?? null;
  // A no-break space keeps the separator with the name before it, whatever the width.
  return { target, name, locality, where: locality === null ? name : `${name}\u00A0· ${locality}` };
}

const pickedFrom = (preview: Previewed): Picked => ({
  action: preview.body.action,
  targetId: preview.body.target_id,
});

const stateWord = (active: boolean) => t(active ? "geography.state.active" : "geography.state.inactive");

/** "1 zone", "4 zones": French keeps 0 and 1 singular. */
const count = (n: number, one: StringKey, many: StringKey) => t(n > 1 ? many : one, { count: n });

/** Why a step didn't go through, with the request's reference when there is one. A change that got
 * no answer may have been made, and its retry with the same reason gets the first receipt (T54). A
 * refusal or a failed preview changed nothing, unless an earlier change is still in doubt (`doubt`). */
function ProblemPanel({
  problem,
  step,
  level = 2,
  doubt = false,
}: {
  readonly problem: Problem;
  readonly step: "preview" | "apply";
  readonly level?: 2 | 3;
  readonly doubt?: boolean;
}) {
  const unknown = step === "apply" && problem.kind === "unreachable";
  return (
    <StatusPanel
      tone="critical"
      role="alert"
      titleId="problem-title"
      level={level}
      title={t(
        unknown
          ? "geography.problem.unknownTitle"
          : step === "apply"
            ? "geography.problem.applyTitle"
            : "geography.problem.previewTitle",
      )}
    >
      {problem.kind === "gone" ? <p>{t("geography.problem.gone")}</p> : null}
      {problem.kind === "unreachable" ? <p>{t(unknown ? "geography.problem.unknown" : "common.unchanged")}</p> : null}
      {problem.kind === "refused" ? (
        <>
          <p>{t(doubt ? "common.notTaken" : "common.unchangedRefused")}</p>
          {doubt ? <p className="strong">{t("common.earlier")}</p> : null}
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "gone" ? null : <p className="secondary">{t("common.help")}</p>}
    </StatusPanel>
  );
}

function ListView({
  list,
  badge,
  act,
  pending,
  titleRef,
  refreshed,
  canChange,
  readOnly,
  problem,
}: Shared & {
  readonly refreshed: string | null;
  readonly canChange: boolean;
  readonly readOnly: boolean;
  readonly problem: Problem | undefined;
}) {
  const places = list.items.map((locality) => {
    const branches = locality.zones.reduce((sum, zone) => sum + zone.branch_count, 0);
    const heading = `place-${locality.id}`;
    return (
      <section key={locality.id} className="locality" aria-labelledby={heading}>
        <div className="card">
          <div className="spread">
            <h2 id={heading}>{locality.name}</h2>
            <p className="place-state" data-active={locality.active}>
              {stateWord(locality.active)}
            </p>
          </div>
          <p className="secondary">
            {count(locality.zones.length, "geography.zoneOne", "geography.zoneMany")} ·{" "}
            {count(branches, "geography.branchOne", "geography.branchMany")}
          </p>
        </div>
        {locality.zones.length === 0 ? (
          <p className="card">{t("geography.noZones")}</p>
        ) : (
          // The roles keep the table's meaning for assistive technology when it stacks below 960
          // points (globals.css).
          <table className="datatable" role="table">
            <caption className="visually-hidden">{t("geography.table.caption", { locality: locality.name })}</caption>
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  {t("geography.table.zone")}
                </th>
                <th scope="col" role="columnheader">
                  {t("geography.table.state")}
                </th>
                <th scope="col" role="columnheader">
                  {t("geography.table.branches")}
                </th>
                {canChange ? (
                  <th scope="col" role="columnheader">
                    {t("geography.table.change")}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {locality.zones.map((zone) => {
                const action = actionFor({ kind: "zone", active: zone.active });
                return (
                  <tr key={zone.id} role="row">
                    <th scope="row" role="rowheader">
                      {zone.name}
                    </th>
                    <td role="cell" data-label={t("geography.table.state")}>
                      {stateWord(zone.active)}
                    </td>
                    <td role="cell" data-label={t("geography.table.branches")}>
                      {zone.branch_count}
                    </td>
                    {canChange ? (
                      <td role="cell" className="change">
                        <button
                          type="submit"
                          name="target"
                          value={`${action}:${zone.id}`}
                          className="text-button"
                          disabled={pending}
                        >
                          {t(`geography.do.${action}`, { name: zone.name })}
                        </button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {canChange ? (
          <div className="actions-row">
            <button
              type="submit"
              name="target"
              value={`${actionFor({ kind: "locality", active: locality.active })}:${locality.id}`}
              className="secondary-button"
              disabled={pending}
            >
              {t("geography.manage")}
              <span className="visually-hidden"> {locality.name}</span>
            </button>
          </div>
        ) : null}
      </section>
    );
  });
  return (
    <>
      <PageHead section={t("geography.section")} badge={badge} title={t("geography.title")} titleRef={titleRef}>
        {refreshed === null ? null : <p className="secondary">{t("common.refreshed", { time: refreshed })}</p>}
        <p role="status" className="secondary">
          {pending ? t("geography.previewing") : null}
        </p>
      </PageHead>
      {readOnly ? <p className="notice">{t("geography.readOnly")}</p> : null}
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
      {list.items.length === 0 ? (
        <p className="card">{t("geography.noLocality")}</p>
      ) : canChange ? (
        <form action={act} className="places">
          <input type="hidden" name="intent" value="preview" />
          {places}
        </form>
      ) : (
        <div className="places">{places}</div>
      )}
      <div className="actions-row">
        <Link className="link-button" href="/geographie/historique" prefetch={false}>
          {t("geography.historyLink")}
        </Link>
      </div>
    </>
  );
}

/** "Aperçu du périmètre" (F27): who a change affects, as counts, never a buyer's name; for a zone,
 * the first branches by name, as F48 lists them. */
function ScopeCard({ list, preview }: { readonly list: LocalityListBody; readonly preview: Previewed }) {
  const { body } = preview;
  const whole = onLocality(body.action);
  const locality = whole ? list.items.find((item) => item.id === body.target_id) : undefined;
  const more = body.impact.branches - body.affected_branches.length;
  return (
    <section className="card" aria-labelledby="scope">
      <h2 id="scope">{t("geography.preview.scope")}</h2>
      <dl className="rows">
        {locality === undefined ? null : (
          <div className="row">
            <dt>{t("geography.preview.activeZones")}</dt>
            <dd>{locality.zones.filter((zone) => zone.active).length}</dd>
          </div>
        )}
        <div className="row">
          <dt>{t("geography.preview.branches")}</dt>
          <dd>{body.impact.branches}</dd>
        </div>
        <div className="row">
          <dt>{t("geography.preview.buyers")}</dt>
          <dd>{body.impact.buyers}</dd>
        </div>
        <div className="row">
          <dt>{t("geography.preview.requests")}</dt>
          <dd>{body.impact.open_requests}</dd>
        </div>
        {whole
          ? null
          : body.affected_branches.map((branch) => (
              <div key={branch.id} className="row">
                <dt>{t("geography.preview.branch")}</dt>
                <dd>
                  {branch.name}
                  {"\u00A0· "}
                  {branch.zone.name}
                </dd>
              </div>
            ))}
      </dl>
      {whole || more <= 0 ? null : (
        <p className="secondary">{count(more, "geography.preview.moreOne", "geography.preview.moreMany")}</p>
      )}
    </section>
  );
}

/** "Activer Ouagadougou", then where it is (F27; F48). */
function ChangeHead({ list, badge, titleRef, picked }: Shared & { readonly picked: Picked }) {
  const { target, name, locality } = placeOf(list, picked);
  // A place the list doesn't hold (yet) is named by its kind: "Activer la zone".
  const heading =
    target === null ? t(`geography.preview.confirm.${picked.action}`) : t(`geography.do.${picked.action}`, { name });
  return (
    <PageHead section={t("geography.section")} badge={badge} title={heading} titleRef={titleRef}>
      <p className="secondary">
        {locality === null || onLocality(picked.action)
          ? t("geography.preview.subtitleLocality")
          : t("geography.preview.subtitleZone", { locality })}
      </p>
    </PageHead>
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

function PreviewView({ state, ...shared }: Shared & { readonly state: Extract<GeographyState, { view: "preview" }> }) {
  const { preview } = state;
  const { act, pending, titleRef } = shared;
  const [reason, setReason] = useState(state.reason);
  // F49 marks the empty field; it's announced as invalid once it was left empty or sent empty.
  const [touched, setTouched] = useState(false);
  const left = useSecondsLeft(preview);
  const hydrated = useHydrated();
  const field = useRef<HTMLTextAreaElement>(null);
  const expired = left <= 0;
  useEffect(() => {
    if (state.reasonMissing === true) field.current?.focus();
  }, [state]);
  useEffect(() => {
    if (expired) titleRef.current?.focus();
  }, [expired, titleRef]);

  const picked = pickedFrom(preview);
  if (expired) {
    return (
      <StaleView {...shared} picked={picked} preview={preview} reason={reason} inPlace={false} problem={undefined} />
    );
  }

  const action: GeographyAction = preview.body.action;
  const open = opens(action);
  const empty = cleanReason(reason) === null;
  return (
    <>
      <ChangeHead {...shared} picked={picked} />
      <div className="recordgrid">
        <div className="stack">
          <ScopeCard list={shared.list} preview={preview} />
          {open ? (
            <section className="card" aria-labelledby="effect">
              <h2 id="effect">{t("geography.preview.effectTitle")}</h2>
              <p>{t(`geography.preview.effect.${action}`)}</p>
            </section>
          ) : (
            <section className="card warn" aria-labelledby="effect">
              <div className="with-circle">
                <span className="circle">
                  <Icon name="warning" />
                </span>
                <h2 id="effect" className="card-lead">
                  {t(onLocality(action) ? "geography.preview.stopLocality" : "geography.preview.stopZone")}
                </h2>
              </div>
              <p>{t(`geography.preview.effect.${action}`)}</p>
              {action === "archive_zone" ? <p>{t("geography.preview.replacement")}</p> : null}
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("geography.preview.review")}</h2>
            <dl className="rows">
              <div className="row">
                <dt>{t(onLocality(action) ? "geography.preview.stateOfLocality" : "geography.preview.stateOfZone")}</dt>
                <dd>{t("geography.preview.transition", { before: stateWord(!open), after: stateWord(open) })}</dd>
              </div>
              <div className="row">
                <dt>{t("geography.preview.takesEffect")}</dt>
                <dd>{t("geography.preview.atConfirmation")}</dd>
              </div>
            </dl>
            <form action={act} className="decision" noValidate>
              <label htmlFor="reason" className="card-lead">
                {t("geography.preview.reason")}
              </label>
              <textarea
                ref={field}
                id="reason"
                name="reason"
                rows={2}
                maxLength={REASON_MAX}
                required
                className={empty ? "reason-field invalid" : "reason-field"}
                placeholder={t("geography.preview.reasonPlaceholder")}
                aria-invalid={empty && (touched || state.reasonMissing === true)}
                aria-describedby="reason-help reason-error"
                value={reason}
                onChange={(event) => {
                  setReason(event.target.value);
                }}
                onBlur={() => {
                  setTouched(true);
                }}
              />
              <p id="reason-help" className="secondary">
                {t("geography.preview.reasonHelp")}
              </p>
              <p id="reason-error" className="field-error" role="alert">
                {state.reasonMissing === true && empty ? t("geography.preview.reasonMissing") : null}
              </p>
              {state.problem === undefined ? null : (
                <ProblemPanel problem={state.problem} step="apply" level={3} doubt={state.unanswered !== undefined} />
              )}
              <p className="secondary with-icon">
                <Icon name="clock" />
                {t("geography.preview.validFor", { time: duration(left) })}
              </p>
              <button
                type="submit"
                name="intent"
                value="apply"
                className="primary"
                disabled={pending || (hydrated && empty)}
              >
                {pending ? t("geography.preview.saving") : t(`geography.preview.confirm.${action}`)}
              </button>
              <button type="submit" name="intent" value="cancel" className="text-button centred" disabled={pending}>
                {t("geography.preview.cancel")}
              </button>
            </form>
          </section>
          <AccessCard operation="applyGeographyChange" roles={shared.roles} />
        </div>
      </div>
    </>
  );
}

/** "Aperçu périmé" (F29): nothing changed; preview again, with the reason kept, before the change
 * can be applied. The change is checked against the list as it is now, which the server read
 * again behind this step: if it's already in place (another operator's, or a first attempt whose
 * answer was lost), or the API refused the preview as asking for the state the place already has
 * (`inPlace`), the page says so and offers the history, never the opposite change with the reason
 * typed for this one. */
function StaleView({
  picked,
  preview,
  reason,
  inPlace,
  problem,
  ...shared
}: Shared & {
  readonly picked: Picked;
  readonly preview: Previewed | null;
  readonly reason: string;
  /** The API refused the preview as asking for the state the place already has. */
  readonly inPlace: boolean;
  readonly problem: Problem | undefined;
}) {
  const { target, where } = placeOf(shared.list, picked);
  const done = inPlace || (target !== null && actionFor(target) !== picked.action);
  return (
    <>
      <PageHead
        section={t("geography.section")}
        badge={shared.badge}
        title={t(onLocality(picked.action) ? "geography.stale.titleLocality" : "geography.stale.titleZone")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">{where}</p>
      </PageHead>
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
      <div className="recordgrid">
        <div className="stack">
          {done ? (
            <section className="card confirmed" aria-labelledby="stale">
              <div className="with-circle">
                <span className="circle">
                  <Icon name="check" />
                </span>
                <h2 id="stale" className="card-lead">
                  {t("geography.stale.doneTitle")}
                </h2>
              </div>
              <p>{t(`geography.stale.done.${picked.action}`)}</p>
              <p className="secondary">{t("geography.stale.doneBody")}</p>
            </section>
          ) : (
            <>
              {preview === null ? null : <ScopeCard list={shared.list} preview={preview} />}
              <section className="card warn" aria-labelledby="stale">
                <div className="with-circle">
                  <span className="circle">
                    <Icon name="clock" />
                  </span>
                  <h2 id="stale" className="card-lead">
                    {t("geography.stale.title")}
                  </h2>
                </div>
                <p>{t("geography.stale.body")}</p>
                {target === null ? <p>{t("geography.problem.gone")}</p> : null}
                {preview === null ? null : (
                  <p className="secondary">{t("geography.stale.previewedAt", { time: preview.at })}</p>
                )}
              </section>
            </>
          )}
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="stale-actions">
            <h2 id="stale-actions">{t("geography.stale.actions")}</h2>
            <form action={shared.act} className="decision">
              {done ? (
                <Link className="secondary-button" href="/geographie/historique" prefetch={false}>
                  {t("geography.stale.history")}
                </Link>
              ) : (
                <>
                  {target === null ? null : (
                    <>
                      <input type="hidden" name="target" value={`${picked.action}:${target.id}`} />
                      <input type="hidden" name="reason" value={reason} />
                      <button type="submit" name="intent" value="preview" className="primary" disabled={shared.pending}>
                        {t("geography.stale.again")}
                      </button>
                    </>
                  )}
                  <button type="button" className="primary" disabled>
                    {t("geography.stale.apply")}
                  </button>
                </>
              )}
              <button
                type="submit"
                name="intent"
                value="cancel"
                className="text-button centred"
                disabled={shared.pending}
              >
                {t(done ? "geography.back" : "geography.preview.cancel")}
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}

/** "Changement appliqué" (F30): what changed, by whom and when, the counts it was decided on, and
 * the reason recorded. */
function AppliedView({ state, ...shared }: Shared & { readonly state: Extract<GeographyState, { view: "applied" }> }) {
  const { change } = state;
  const { name, where } = placeOf(shared.list, { action: change.action, targetId: change.target_id });
  const open = opens(change.action);
  return (
    <>
      <PageHead
        section={t("geography.section")}
        badge={shared.badge}
        title={t("geography.applied.title")}
        titleRef={shared.titleRef}
      >
        <p className="secondary">
          {where} · {state.effectiveAt}
        </p>
      </PageHead>
      <div className="recordgrid">
        <div className="stack">
          <section className="card confirmed" aria-labelledby="applied-what">
            <div className="with-circle">
              <span className="circle">
                <Icon name="check" />
              </span>
              <h2 id="applied-what" className="card-lead">
                {t(`geography.applied.done.${change.action}`)}
              </h2>
            </div>
            <p>{t(`geography.applied.body.${change.action}`, { name })}</p>
            {change.by.display_name === undefined ? null : (
              <p className="secondary">{t("geography.applied.author", { name: change.by.display_name })}</p>
            )}
          </section>
          <ScopeCard list={shared.list} preview={state.preview} />
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="recorded">
            <h2 id="recorded">{t("geography.applied.recorded")}</h2>
            <dl className="rows">
              <div className="row">
                <dt>{t("geography.applied.before")}</dt>
                <dd>{stateWord(!open)}</dd>
              </div>
              <div className="row">
                <dt>{t("geography.applied.after")}</dt>
                <dd>{stateWord(open)}</dd>
              </div>
            </dl>
            <p>{t("geography.applied.reason", { reason: change.reason })}</p>
            <form action={shared.act} className="decision">
              <Link className="secondary-button" href="/geographie/historique" prefetch={false}>
                {t("geography.applied.history")}
              </Link>
              <button type="submit" name="intent" value="cancel" className="text-button centred">
                {t("geography.back")}
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
