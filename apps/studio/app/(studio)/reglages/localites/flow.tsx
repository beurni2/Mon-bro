"use client";
// S01 / Localités et zones and its steps (spec §2, §19; studio §10.1, §14.1, §15):
// - the list: each locality with its state, its zones with theirs and their shops, and for an
//   administrator the change each offers, in its own words ("Désactiver Pissy");
// - a change's page (../change.tsx): the state before and after, who it touches as counts, never a
//   buyer's name, its effect, the reason, and the time its preview has left; out of date, a new preview
//   to ask for with the reason kept;
// - "Changement enregistré", from the API's answer; "Changement déjà en place"; and the refused state.
// Each step posts to one server action (./actions.ts) and shows what comes back.
import Link from "next/link";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";

import type { GeographyPreviewBody, LocalityListBody } from "../../../../src/api.ts";
import { actionFor, findTarget, onLocality, opens } from "../../../../src/geography.ts";
import { allows } from "../../../../src/roles.ts";
import { t, type StringKey } from "../../../../src/strings.ts";
import { useStep } from "../../../use-step.ts";
import { Facts, Lines } from "../../facts.tsx";
import { PageHead } from "../../head.tsx";
import { ChangeEnded, ChangeForm, ChangeRefused, ProblemPanel, useStepFocus } from "../change.tsx";
import { madeBy } from "../change-log.tsx";
import { geographyStep } from "./actions.ts";
import type { GeographyState, Picked, Problem } from "./steps.ts";
import { Doing } from "../../../interrupted.tsx";

const LIST: GeographyState = { view: "list" };
const HISTORY = "/reglages/localites/historique";
const BACK = { words: t("geography.back") };

interface Shared {
  readonly list: LocalityListBody;
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
}

export function GeographyFlow({
  list,
  refreshed,
  canChange,
  figures = null,
  initial = LIST,
}: {
  readonly list: LocalityListBody;
  /** "2 décembre à 08:40": when the API answered the list. */
  readonly refreshed: string | null;
  readonly canChange: boolean;
  /** The market's counts, under the list's title. */
  readonly figures?: ReactNode;
  /** The step to start at: a preview opened from the history's link. */
  readonly initial?: GeographyState;
}) {
  const [state, act, pending] = useStep(geographyStep, initial);
  const title = useRef<HTMLHeadingElement>(null);
  useStepFocus(state, state.view === "preview" ? `preview ${state.preview.preview_id}` : state.view, title);
  useEffect(() => {
    // A preview opened from the history's link: a reload shows the list, not another preview.
    if (initial.view !== "list") window.history.replaceState(null, "", "/reglages/localites");
  }, [initial]);

  const shared: Shared = { list, act, pending, titleRef: title };
  switch (state.view) {
    case "list":
      return (
        <ListView {...shared} refreshed={refreshed} figures={figures} canChange={canChange} problem={state.problem} />
      );
    case "preview":
      return <PreviewView key={state.preview.preview_id} {...shared} state={state} />;
    case "stale":
      return <OutOfDate {...shared} state={state} />;
    case "applied":
      return <Applied {...shared} state={state} />;
    case "refused":
      return (
        <ChangeRefused
          {...shared}
          state={state}
          back={BACK}
          {...(allows(state.roles, "listGeographyChanges") ? { history: HISTORY } : {})}
        />
      );
  }
}

const stateWord = (active: boolean) => t(active ? "geography.state.active" : "geography.state.inactive");

/** "1 zone", "4 zones": French keeps 0 and 1 singular. */
const count = (n: number, one: StringKey, many: StringKey) => t(n > 1 ? many : one, { count: n });

function ListView({
  list,
  act,
  pending,
  titleRef,
  refreshed,
  figures,
  canChange,
  problem,
}: Shared & {
  readonly refreshed: string | null;
  readonly figures: ReactNode;
  readonly canChange: boolean;
  readonly problem: Problem | undefined;
}) {
  const change = (
    kind: "locality" | "zone",
    place: { readonly id: string; readonly name: string },
    active: boolean,
  ) => {
    const action = actionFor({ kind, active });
    return (
      <button type="submit" name="target" value={`${action}:${place.id}`} className="link-button" disabled={pending}>
        {t(opens(action) ? "geography.do.open" : "geography.do.close", { name: place.name })}
      </button>
    );
  };
  const places = list.items.map((locality) => {
    const branches = locality.zones.reduce((sum, zone) => sum + zone.branch_count, 0);
    const heading = `place-${locality.id}`;
    return (
      <section key={locality.id} className="stack" aria-labelledby={heading}>
        <div className="head-line">
          <h2 id={heading}>{locality.name}</h2>
          <p className="badge">{stateWord(locality.active)}</p>
          <p className="secondary">
            {count(locality.zones.length, "geography.zoneOne", "geography.zoneMany")} ·{" "}
            {count(branches, "geography.branchOne", "geography.branchMany")}
          </p>
        </div>
        {locality.zones.length === 0 ? null : (
          // The roles keep the table's meaning for assistive technology when it stacks below 1024
          // points (globals.css).
          <table className="datatable worklist" role="table">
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
                    <span className="visually-hidden">{t("geography.table.change")}</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {locality.zones.map((zone) => (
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
                    <td role="cell" className="open">
                      {change("zone", zone, zone.active)}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {canChange ? <p>{change("locality", locality, locality.active)}</p> : null}
      </section>
    );
  });
  return (
    <>
      <PageHead title={t("geography.title")} titleRef={titleRef}>
        {refreshed === null ? null : <p className="secondary">{t("common.refreshed", { time: refreshed })}</p>}
        {canChange ? null : <p>{t("geography.readOnly")}</p>}
        <p role="status" className="secondary">
          <Doing pending={pending} busy={t("change.previewing")} />
        </p>
      </PageHead>
      {figures}
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" gone={t("geography.gone")} />}
      {list.items.length === 0 ? (
        <p>{t("geography.noLocality")}</p>
      ) : canChange ? (
        <form action={act} className="places">
          <input type="hidden" name="intent" value="preview" />
          {places}
        </form>
      ) : (
        <div className="places">{places}</div>
      )}
      <p>
        <Link className="link-button" href={HISTORY} prefetch={false}>
          {t("geography.historyLink")}
        </Link>
      </p>
    </>
  );
}

/** A change's name, and the locality its zone is in: "Désactiver Pissy", "Ouagadougou". A place the list
 * doesn't hold (yet) is named by its kind: "Désactiver la zone". */
function ChangeHead({ list, titleRef, picked }: Shared & { readonly picked: Picked }) {
  const target = findTarget(list, picked.targetId);
  const locality = target?.locality ?? null;
  return (
    <PageHead
      title={
        target === null
          ? t(`geography.confirm.${picked.action}`)
          : t(opens(picked.action) ? "geography.do.open" : "geography.do.close", { name: target.name })
      }
      titleRef={titleRef}
    >
      {locality === null || onLocality(picked.action) ? null : <p className="secondary">{locality}</p>}
    </PageHead>
  );
}

/** Who a change touches, as counts, never a buyer's name (T9); for a zone, its first shops by name. */
function Scope({ list, preview }: { readonly list: LocalityListBody; readonly preview: GeographyPreviewBody }) {
  const { action, impact, affected_branches: named } = preview;
  const open = opens(action);
  const whole = onLocality(action);
  const locality = whole ? list.items.find((item) => item.id === preview.target_id) : undefined;
  const more = impact.branches - named.length;
  // In a closed city, its zones are already out of the Plans d'achat: one opened or closed there changes nothing yet.
  const unchanged =
    !whole && list.items.some((l) => !l.active && l.zones.some((zone) => zone.id === preview.target_id));
  const buyingPlans = unchanged ? 0 : (impact.open_buying_plans ?? 0);
  return (
    <section className="stack" aria-labelledby="what">
      <h2 id="what">{t("change.what")}</h2>
      <Facts
        facts={[
          {
            label: t("change.state"),
            value: t("change.transition", { before: stateWord(!open), after: stateWord(open) }),
          },
          { label: t("change.effective"), value: t("change.atConfirmation") },
          locality === undefined
            ? null
            : {
                label: t("geography.scope.activeZones"),
                value: locality.zones.filter((zone) => zone.active).length,
                figure: true,
              },
          {
            label: t("change.branches"),
            value:
              whole || named.length === 0 ? (
                impact.branches
              ) : (
                <>
                  {impact.branches}
                  <Lines lines={named.map((branch) => branch.name)} />
                  {more <= 0 ? null : (
                    <span className="secondary block">
                      {count(more, "geography.scope.moreOne", "geography.scope.moreMany")}
                    </span>
                  )}
                </>
              ),
            figure: true,
          },
          { label: t("change.buyers"), value: impact.buyers, figure: true },
          { label: t("change.requests"), value: impact.open_requests, figure: true },
          // None is the usual answer: said only when there are some.
          buyingPlans === 0 ? null : { label: t("change.buyingPlans"), value: buyingPlans, figure: true },
        ]}
      />
      <p>{t(`geography.effect.${action}`)}</p>
      {action === "archive_zone" ? <p>{t("geography.replacement")}</p> : null}
      {buyingPlans === 0 ? null : <p>{t(`geography.buyingPlans.${action}`)}</p>}
      <p className="secondary">{t("change.recovery")}</p>
    </section>
  );
}

function PreviewView({ state, ...shared }: Shared & { readonly state: Extract<GeographyState, { view: "preview" }> }) {
  const { preview } = state;
  const picked: Picked = { action: preview.action, targetId: preview.target_id };
  return (
    <>
      <ChangeHead {...shared} picked={picked} />
      <ChangeForm
        act={shared.act}
        pending={shared.pending}
        attempt={state}
        preview={preview}
        again={{ name: "target", value: `${picked.action}:${picked.targetId}` }}
        gone={t("geography.gone")}
        confirm={t(`geography.confirm.${picked.action}`)}
        back={BACK}
        history={HISTORY}
      >
        <Scope list={shared.list} preview={preview} />
      </ChangeForm>
    </>
  );
}

/** A preview the API takes no more: the change is checked against the list as it is now, which the server
 * read again behind this step. If it's already in place (another operator's, or a first attempt whose
 * answer was lost), or the API refused the preview as asking for the state the place already has
 * (`inPlace`), the page says so and offers the history, never the opposite change with the reason typed
 * for this one. */
function OutOfDate({ state, ...shared }: Shared & { readonly state: Extract<GeographyState, { view: "stale" }> }) {
  const { picked, inPlace, uncertain, problem } = state;
  const target = findTarget(shared.list, picked.targetId);
  if (inPlace === true || (target !== null && actionFor(target) !== picked.action)) {
    return (
      <>
        <PageHead title={t("change.inPlaceTitle")} titleRef={shared.titleRef}>
          <p>{placeWords(shared.list, picked.targetId)}</p>
        </PageHead>
        <ChangeEnded
          act={shared.act}
          pending={shared.pending}
          tone="neutral"
          title={t(`geography.inPlace.${picked.action}`)}
          words={
            <>
              {uncertain === true ? <p className="strong">{t("common.earlier")}</p> : null}
              <p>{t("change.inPlace")}</p>
            </>
          }
          back={BACK}
          history={HISTORY}
        />
      </>
    );
  }
  return (
    <>
      <ChangeHead {...shared} picked={picked} />
      <ChangeForm
        act={shared.act}
        pending={shared.pending}
        attempt={problem === undefined ? state : { ...state, problem }}
        preview={null}
        again={target === null ? null : { name: "target", value: `${picked.action}:${target.id}` }}
        gone={t("geography.gone")}
        confirm={t(`geography.confirm.${picked.action}`)}
        back={BACK}
        history={HISTORY}
      />
    </>
  );
}

/** "Pissy · Ouagadougou" for a zone, "Ouagadougou" for a locality. */
function placeWords(list: LocalityListBody, id: string): string {
  const target = findTarget(list, id);
  if (target === null) return t("geography.unknownPlace");
  // A no-break space keeps the separator with the name before it, whatever the width.
  return target.locality === null ? target.name : `${target.name}\u00A0· ${target.locality}`;
}

/** "Changement enregistré": what changed, when, by whom and why, from the API's answer. */
function Applied({ state, ...shared }: Shared & { readonly state: Extract<GeographyState, { view: "applied" }> }) {
  const { change, effectiveAt } = state;
  const name = findTarget(shared.list, change.target_id)?.name ?? t("geography.unknownPlace");
  return (
    <>
      <PageHead title={t("change.doneTitle")} titleRef={shared.titleRef}>
        <p>{placeWords(shared.list, change.target_id)}</p>
      </PageHead>
      <ChangeEnded
        act={shared.act}
        pending={shared.pending}
        tone="confirmed"
        title={t(`geography.done.${change.action}`)}
        words={<p>{t(opens(change.action) ? "geography.doneOpen" : "geography.doneClosed", { name })}</p>}
        facts={[
          { label: t("change.log.who"), value: madeBy(change.by, effectiveAt) },
          { label: t("change.why"), value: <span className="kept-text">{change.reason}</span>, long: true },
        ]}
        back={BACK}
        history={HISTORY}
      />
    </>
  );
}
