"use client";
// S14 / Interrupteurs and its steps (spec §19, §40; ux §19, §27; T1, T44, T54), built from handoff
// 1's F56, handoff 2's F45 and F47, and handoff 3's F36 to F41:
// - the list (F56): paid joins as the environment allows them, then each feature's switches from
//   the widest scope to the narrowest, the change each offers, and a new switch at a locality, a
//   zone, or a merchant or one of its branches found by business name;
// - a switch's preview (F45, with F56's panel): before (as the list read beside the preview said)
//   and after, who it affects as counts, the reason, the time the preview has left;
// - "Aperçu d'interrupteur périmé" (F36), "Aucun changement à appliquer" (F37), "Activation
//   refusée" (F38), "Interrupteur modifié" (F39), the new switch's merchant search (F40), the list
//   with no switch anywhere (F41), and the refused state (F47);
// - from Stage 2A, the AI workflows (ai §17; T69; FQ59): each one's switch for Mon Bro as a whole,
//   off until turned on, through the same preview, reason, history and doubt; turning one on
//   outside `dev` refused as F38 refuses paid joins (AI_LOCKED). Their table and their preview are
//   handoff 4's part 2 (F02 to F04): the budget's stop above them, each workflow's switch apart from
//   what it does now, and a preview that says what stops, what stays and how to go back.
// Each step posts to one server action (./actions.ts) and shows what comes back; focus moves to
// the title when the step changes, and to what went wrong when a step fails and stays.
// The preview counts down from the time the API gave it (T1): the seconds left when it answered,
// then the browser's monotonic clock, never its date. At zero the page shows "Aperçu périmé"
// itself, with the reason kept, as the API would; unless a change is on its way or an attempt got
// no answer, since only an answer to the same key can say whether it was made (T54).
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import type { FeatureSwitchListBody, LocalityListBody, MerchantPageBody, OverviewBody } from "../../../../src/api.ts";
import { cleanReason, REASON_MAX, secondsLeft } from "../../../../src/command.ts";
import { duration } from "../../../../src/format.ts";
import type { StudioRole } from "../../../../src/roles.ts";
import { t } from "../../../../src/strings.ts";
import {
  aiPick,
  aiSwitches,
  byFeature,
  FEATURES,
  findSwitch,
  flip,
  inPlace,
  inverseOf,
  isAi,
  isWidest,
  paidJoinsOpen,
  pickFrom,
  pickValue,
  PLATFORM,
  type Pick,
} from "../../../../src/switches.ts";
import { Icon } from "../../../icons.tsx";
import { useHydrated } from "../../../use-hydrated.ts";
import { AccessCard } from "../../access.tsx";
import { CircleCard } from "../../circle-card.tsx";
import { PageHead } from "../../head.tsx";
import { Refused } from "../../refused.tsx";
import { StatusPanel } from "../../status.tsx";
import { switchStep } from "./actions.ts";
import type { Previewed, Problem, SwitchState } from "./steps.ts";
import { featureName, scopeLine, scopeWords, stateWord, subject } from "./words.ts";

const LIST: SwitchState = { view: "list" };

type Act = (form: FormData) => void;
type Environment = OverviewBody["environment"] | null;

/** A search for a merchant by business name (`?commerce=`): the words, the first page found (null
 * when the search failed or was refused), and whether more merchants match than it shows. */
export interface MerchantSearch {
  readonly q: string;
  readonly items: MerchantPageBody["items"] | null;
  readonly more: boolean;
}

interface Shared {
  readonly list: FeatureSwitchListBody;
  readonly places: LocalityListBody | null;
  /** The merchants found for a new switch's scope; null when none was searched. */
  readonly merchants: MerchantSearch | null;
  readonly badge: string | null;
  readonly environment: Environment;
  /** When the API answered the list: a date drops its year only when it's the same. */
  readonly now: string | null;
  readonly act: Act;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  /** The viewer's roles; null when the overview couldn't say. */
  readonly roles: readonly StudioRole[] | null;
}

export function SwitchFlow({
  list,
  places,
  merchants = null,
  badge,
  environment,
  aiStopped = false,
  refreshed,
  now,
  canChange,
  roles,
  initial = LIST,
  fromLink = false,
}: {
  readonly list: FeatureSwitchListBody;
  /** The localities and zones a new switch is picked from; null when they couldn't be read. */
  readonly places: LocalityListBody | null;
  /** The merchants found by the page's search (`?commerce=`); null when none was searched. */
  readonly merchants?: MerchantSearch | null;
  readonly badge: string | null;
  readonly environment: Environment;
  /** True when the month's AI budget is reached: no model is called whatever the switches say;
   * null when the overview didn't answer, so the page doesn't know. */
  readonly aiStopped?: boolean | null;
  /** "2 décembre à 08:40": when the API answered the list. */
  readonly refreshed: string | null;
  /** When the API answered the list: the dates drop their year when it's the same. */
  readonly now: string | null;
  readonly canChange: boolean;
  readonly roles: readonly StudioRole[] | null;
  /** The step to start at: a preview opened from the history's link. */
  readonly initial?: SwitchState;
  /** True when the page was opened from the history's link (`?apercu=`), whatever it led to. */
  readonly fromLink?: boolean;
}) {
  const [state, act, pending] = useActionState(switchStep, initial);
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
  useEffect(() => {
    // Opened from the history's link: a reload shows the list, not another preview.
    if (fromLink) window.history.replaceState(null, "", "/parametres/interrupteurs");
  }, [fromLink]);
  // A merchant search is a page load of its own: that load says what it found, once, where the
  // search was typed. Later steps on the same page (a preview, its cancel) keep their own focus.
  const searched = useRef(merchants !== null && initial.view === "list");
  useEffect(() => {
    if (!searched.current) return;
    searched.current = false;
    document.getElementById("merchant-results")?.focus();
  }, []);

  const shared: Shared = { list, places, merchants, badge, environment, now, act, pending, titleRef: title, roles };
  switch (state.view) {
    case "list":
      return (
        <ListView
          {...shared}
          refreshed={refreshed}
          canChange={canChange}
          aiStopped={aiStopped}
          problem={state.problem}
        />
      );
    case "preview":
      return <PreviewView key={state.preview.body.preview_id} {...shared} state={state} />;
    case "stale":
      return (
        <StaleView
          {...shared}
          pick={state.pick}
          preview={state.preview}
          reason={state.reason}
          problem={state.problem}
        />
      );
    case "unchanged":
      return <StaleView {...shared} pick={state.pick} preview={null} reason="" problem={undefined} unchanged />;
    case "locked":
      return <LockedView {...shared} pick={state.pick} />;
    case "applied":
      return <AppliedView {...shared} state={state} />;
    case "refused":
      return (
        <>
          <PageHead section={t("switches.section")} badge={badge} title={t("refused.title")} titleRef={title} />
          <Refused operation={state.operation} scope="action" roles={state.roles} reference={state.reference}>
            <form action={act}>
              <button type="submit" name="intent" value="cancel" className="secondary-button">
                {t("switches.back")}
              </button>
            </form>
          </Refused>
        </>
      );
  }
}

/** A pick's scope in words, from the switches set there, the preview's own words, the geography or
 * the merchants found; "Portée inconnue" when none names it. */
function pickWords(
  shared: Pick & {
    readonly list: FeatureSwitchListBody;
    readonly places: LocalityListBody | null;
    readonly merchants: MerchantSearch | null;
    readonly preview?: Previewed | null;
  },
) {
  const { list, places, merchants, preview, scope, scopeId } = shared;
  const set = list.items.find((item) => item.scope === scope && item.scope_id === scopeId);
  if (set !== undefined) return scopeWords(places, scope, scopeId, set.scope_name, set.scope_zone);
  const body = preview?.body;
  if (body !== undefined && body.scope === scope && body.scope_id === scopeId) {
    return scopeWords(places, scope, scopeId, body.scope_name, body.scope_zone);
  }
  if (scope === "locality") {
    const locality = places?.items.find((item) => item.id === scopeId);
    if (locality !== undefined) return locality.name;
  }
  // An AI workflow's scope with no switch set yet: Mon Bro as a whole, as the API names it.
  if (scope === PLATFORM && scopeId === PLATFORM) return t("switches.ai.platform");
  if (scope === "zone") {
    const zone = places?.items.flatMap((item) => item.zones).find((z) => z.id === scopeId);
    if (zone !== undefined) return scopeWords(places, scope, scopeId, zone.name);
  }
  const found = merchants?.items ?? [];
  if (scope === "merchant") {
    const merchant = found.find((item) => item.id === scopeId);
    if (merchant !== undefined) return merchant.business_name;
  }
  if (scope === "branch") {
    const branch = found.flatMap((item) => item.branches).find((b) => b.id === scopeId);
    if (branch !== undefined) return scopeWords(places, scope, scopeId, branch.name, branch.zone);
  }
  return t("switches.unknownScope");
}

/** Why a step didn't go through, with the request's reference when there is one. A refusal or a
 * failed preview changed nothing; a change that got no answer may have been made, and its retry
 * with the same reason gets the first receipt (T54). So may a refused change whose earlier
 * attempt is still in doubt (`doubt`): only an answer to that attempt's key can settle it. */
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
  const maybe = step === "apply" && problem.kind === "refused" && doubt;
  const unknown = (step === "apply" && problem.kind === "unreachable") || maybe;
  return (
    <StatusPanel
      tone="critical"
      role="alert"
      titleId="problem-title"
      level={level}
      title={t(
        unknown
          ? "switches.problem.unknownTitle"
          : step === "apply"
            ? "switches.problem.applyTitle"
            : "switches.problem.previewTitle",
      )}
    >
      {problem.kind === "gone" ? <p>{t("switches.problem.gone")}</p> : null}
      {problem.kind === "unreachable" ? <p>{t(unknown ? "switches.problem.unknown" : "common.unchanged")}</p> : null}
      {problem.kind === "refused" ? (
        <>
          <p>{t(maybe ? "switches.problem.maybe" : "common.unchangedRefused")}</p>
          <p className="secondary">{t("common.reference", { reference: problem.reference })}</p>
        </>
      ) : null}
      {problem.kind === "gone" ? null : <p className="secondary">{t("common.help")}</p>}
    </StatusPanel>
  );
}

/** Paid joins as the environment allows them (F56): on `dev`, simulated only, with the simulated
 * partner; elsewhere, locked until the partner's evidence is in (T44). Nothing when the overview
 * couldn't name the environment. */
function PaidJoinsCard({
  list,
  environment,
}: {
  readonly list: FeatureSwitchListBody;
  readonly environment: Environment;
}) {
  if (environment === null) return null;
  const open = paidJoinsOpen(list);
  const state = open.length === 0 ? t("switches.paid.off") : t("switches.paid.on", { places: open.join(", ") });
  if (environment === "dev") {
    return (
      <section className="card" aria-labelledby="paid">
        <h2 id="paid">{t("switches.paid.devTitle")}</h2>
        <dl className="rows">
          <div className="row">
            <dt>{t("switches.paid.simulated")}</dt>
            <dd>{state}</dd>
          </div>
        </dl>
        <p className="secondary">{t("switches.paid.devBody")}</p>
      </section>
    );
  }
  return (
    <section className="card" aria-labelledby="paid">
      <h2 id="paid">{t("switches.paid.prodTitle")}</h2>
      <dl className="rows">
        <div className="row">
          <dt>{t("switches.feature.paid_joins")}</dt>
          <dd>{state}</dd>
        </div>
      </dl>
      {open.length === 0 ? (
        <>
          <p className="with-icon">
            <Icon name="lock" />
            {t("switches.paid.locked")}
          </p>
          <p className="secondary">{t("switches.paid.lockedBody")}</p>
        </>
      ) : null}
    </section>
  );
}

/** A new switch at a locality, a zone, a merchant or a branch. The merchant comes from a search by
 * business name, a page load of its own (`?commerce=`), which adds what it found to the scopes, the
 * first merchant chosen; SwitchFlow focuses what it found. The preview's form sends its three
 * fields; the server makes the pick. */
function NewSwitch({ places, merchants, act, pending }: Shared) {
  const found = merchants?.items ?? [];
  const localities = places?.items ?? [];
  const first = found[0];
  return (
    <section className="card" aria-labelledby="new-switch">
      <h2 id="new-switch">{t("switches.new.title")}</h2>
      <p className="secondary">{t("switches.new.body")}</p>
      <form action="/parametres/interrupteurs" method="get" className="new-switch" role="search">
        <div className="field">
          <label htmlFor="merchant-search" className="card-lead">
            {t("switches.new.search")}
          </label>
          <input
            id="merchant-search"
            name="commerce"
            type="search"
            className="search-input"
            defaultValue={merchants?.q ?? ""}
            required
            pattern={".*\\S.*"}
            maxLength={80}
            aria-describedby="merchant-search-help"
          />
          <p id="merchant-search-help" className="secondary">
            {t("switches.new.searchHelp")}
          </p>
        </div>
        <button type="submit" className="secondary-button">
          {t("switches.new.searchButton")}
        </button>
        {merchants === null ? null : (
          <p tabIndex={-1} id="merchant-results" className={merchants.items === null ? "notice" : "secondary"}>
            {merchants.items === null
              ? t("switches.new.searchUnavailable")
              : found.length === 0
                ? t("switches.new.noMerchant", { q: merchants.q })
                : t(merchants.more ? "switches.new.foundMore" : "switches.new.found", { q: merchants.q })}
          </p>
        )}
      </form>
      {found.length === 0 ? null : (
        <ul className="plain-list" aria-label={t("switches.new.foundList")}>
          {found.map((merchant) => (
            <li key={merchant.id} className="card">
              <p className="strong">{merchant.business_name}</p>
              <p className="secondary">
                {t(merchant.branches.length <= 1 ? "switches.new.branchesOne" : "switches.new.branchesMany", {
                  count: String(merchant.branches.length),
                  zones: [...new Set(merchant.branches.map((branch) => branch.zone.name))].join(", "),
                })}
              </p>
            </li>
          ))}
        </ul>
      )}
      {localities.length === 0 && found.length === 0 ? null : (
        <form action={act} className="new-switch">
          <input type="hidden" name="intent" value="preview" />
          <div className="field">
            <label htmlFor="new-key" className="card-lead">
              {t("switches.new.feature")}
            </label>
            <select id="new-key" name="key" className="select-input" defaultValue="requests">
              {FEATURES.map((key) => (
                <option key={key} value={key}>
                  {featureName(key)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="new-place" className="card-lead">
              {t("switches.new.scope")}
            </label>
            <select
              id="new-place"
              name="place"
              className="select-input"
              defaultValue={first === undefined ? undefined : `merchant:${first.id}`}
            >
              {localities.map((locality) => (
                <optgroup key={locality.id} label={locality.name}>
                  <option value={`locality:${locality.id}`}>
                    {t("switches.new.wholeLocality", { name: locality.name })}
                  </option>
                  {locality.zones.map((zone) => (
                    <option key={zone.id} value={`zone:${zone.id}`}>
                      {t("switches.new.zone", { name: zone.name })}
                    </option>
                  ))}
                </optgroup>
              ))}
              {found.map((merchant) => (
                <optgroup key={merchant.id} label={merchant.business_name}>
                  <option value={`merchant:${merchant.id}`}>
                    {t("switches.new.wholeMerchant", { name: merchant.business_name })}
                  </option>
                  {merchant.branches.map((branch) => (
                    <option key={branch.id} value={`branch:${branch.id}`}>
                      {t("switches.new.branch", { name: branch.name, zone: branch.zone.name })}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <fieldset className="choices">
            <legend className="card-lead">{t("switches.new.state")}</legend>
            <label className="choice">
              <input type="radio" name="state" value="off" defaultChecked />
              {t("switches.do.off")}
            </label>
            <label className="choice">
              <input type="radio" name="state" value="on" />
              {t("switches.do.on")}
            </label>
          </fieldset>
          <button type="submit" className="secondary-button" disabled={pending}>
            {t("switches.new.preview")}
          </button>
        </form>
      )}
      <p className="notice inline-icon">
        <Icon name="info" />
        <span>{t("switches.new.note")}</span>
      </p>
    </section>
  );
}

/** What an AI workflow does now: its switch, unless the month's budget stopped every model call,
 * which changes no switch (ai §15.3; FQ98). */
function effectWord(enabled: boolean, stopped: boolean | null): string {
  // Not knowing whether the budget stopped the calls, the page says only what the switch says.
  if (stopped === null) return t(enabled ? "switches.state.on" : "switches.state.off");
  if (stopped) return t(enabled ? "switches.ai.stoppedState" : "switches.ai.offStopped");
  return enabled ? t("switches.ai.running") : t("switches.state.off");
}

/** The AI workflows' switches (ai §17; T69), as handoff 4's part 2 draws them (F02, F03): the month's
 * budget reached first, when it is, with the way to it; the scope, Mon Bro as a whole on this
 * environment; then each workflow with its switch ("Aucun" where none is set: then it's off), what it
 * does now, and its preview. Without one, the manual paths go on: its preview says which. */
function AiSwitches({
  list,
  environment,
  act,
  pending,
  canChange,
  aiStopped,
}: Shared & { readonly canChange: boolean; readonly aiStopped: boolean | null }) {
  const rows = aiSwitches(list).map(({ key, item }) => {
    const enabled = item?.enabled ?? false;
    return (
      <tr key={key} role="row">
        <th scope="row" role="rowheader">
          {featureName(key)}
        </th>
        <td role="cell" data-label={t("switches.ai.switch")}>
          <span className="badge">{item === null ? t("switches.ai.noSwitch") : stateWord(item.enabled)}</span>
        </td>
        <td role="cell" data-label={t("switches.ai.effect")}>
          {effectWord(enabled, aiStopped)}
        </td>
        {canChange ? (
          <td role="cell" className="change">
            <button
              type="submit"
              name="pick"
              value={pickValue(aiPick(key, !enabled))}
              className="secondary-button"
              disabled={pending}
            >
              {t("switches.ai.preview")}
              <span className="visually-hidden">
                {" "}
                {t(enabled ? "switches.ai.previewOff" : "switches.ai.previewOn", { feature: featureName(key) })}
              </span>
            </button>
          </td>
        ) : null}
      </tr>
    );
  });
  const table = (
    <table className="datatable cards pairs" role="table">
      <caption className="visually-hidden">{t("switches.ai.caption")}</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">
            {t("switches.ai.feature")}
          </th>
          <th scope="col" role="columnheader">
            {t("switches.ai.switch")}
          </th>
          <th scope="col" role="columnheader">
            {t("switches.ai.effect")}
          </th>
          {canChange ? (
            <th scope="col" role="columnheader">
              {t("switches.table.change")}
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody role="rowgroup">{rows}</tbody>
    </table>
  );
  return (
    <section className="feature" aria-labelledby="feature-ai">
      <h2 id="feature-ai">{t("switches.ai.title")}</h2>
      {/* The month's budget reached stops every model call, which is no switch (ai §15.3; FQ98). */}
      {aiStopped === true ? (
        <section className="budget-stop" aria-labelledby="ai-stopped">
          <Icon name="lock" />
          <div className="budget-stop-words">
            <h3 id="ai-stopped">{t("switches.ai.stoppedTitle")}</h3>
            <p className="secondary">{t("switches.ai.stoppedBody")}</p>
          </div>
          <Link className="secondary-button" href="/parametres/ia/budget" prefetch={false}>
            {t("switches.ai.budgetLink")}
          </Link>
        </section>
      ) : null}
      <p className="secondary">
        {environment === null
          ? t("switches.ai.scope")
          : t(environment === "dev" ? "switches.ai.scopeDev" : "switches.ai.scopeProd")}
      </p>
      {/* Outside `dev`, turning one on is refused until the founder's yes for production (AI_LOCKED,
          FQ59); turning one off never is. */}
      {canChange && environment !== null && environment !== "dev" ? (
        <p className="secondary">{t("switches.ai.prodNote")}</p>
      ) : null}
      {canChange ? (
        <form action={act}>
          <input type="hidden" name="intent" value="preview" />
          {table}
        </form>
      ) : (
        table
      )}
    </section>
  );
}

function ListView({
  list,
  places,
  merchants,
  badge,
  environment,
  act,
  pending,
  titleRef,
  roles,
  refreshed,
  now,
  canChange,
  aiStopped,
  problem,
}: Shared & {
  readonly refreshed: string | null;
  readonly canChange: boolean;
  readonly aiStopped: boolean | null;
  readonly problem: Problem | undefined;
}) {
  // F41: with no switch anywhere, one table says each feature is closed everywhere. The AI
  // workflows have their own table either way.
  // An AI workflow's switch is no market feature's: with only those set, F41's table still stands.
  const nothing = byFeature(list).every(({ switches }) => switches.length === 0);
  const ai = (
    <AiSwitches
      list={list}
      places={places}
      merchants={merchants}
      badge={badge}
      environment={environment}
      now={now}
      act={act}
      pending={pending}
      titleRef={titleRef}
      roles={roles}
      canChange={canChange}
      aiStopped={aiStopped}
    />
  );
  const features = byFeature(list).map(({ key, switches }) => {
    const heading = `feature-${key}`;
    return (
      <section key={key} className="feature" aria-labelledby={heading}>
        <h2 id={heading}>{featureName(key)}</h2>
        {switches.length === 0 ? (
          <p className="card">{t("switches.noSwitch")}</p>
        ) : (
          // The roles keep the table's meaning for assistive technology when it stacks below 960
          // points (globals.css).
          <table className="datatable" role="table">
            <caption className="visually-hidden">{t("switches.table.caption", { feature: featureName(key) })}</caption>
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">
                  {t("switches.table.scope")}
                </th>
                <th scope="col" role="columnheader">
                  {t("switches.table.state")}
                </th>
                <th scope="col" role="columnheader">
                  {t("switches.table.since")}
                </th>
                {canChange ? (
                  <th scope="col" role="columnheader">
                    {t("switches.table.change")}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {switches.map((item) => {
                const words = scopeWords(places, item.scope, item.scope_id, item.scope_name, item.scope_zone);
                return (
                  <tr key={`${item.scope}:${item.scope_id}`} role="row">
                    <th scope="row" role="rowheader">
                      {scopeLine(item.scope, words)}
                    </th>
                    <td role="cell" data-label={t("switches.table.state")}>
                      {stateWord(item.enabled)}
                    </td>
                    <td role="cell" data-label={t("switches.table.since")}>
                      {formatDateTime(item.changed_at, { now: now ?? item.changed_at })}
                    </td>
                    {canChange ? (
                      <td role="cell" className="change">
                        <button
                          type="submit"
                          name="pick"
                          value={pickValue(flip(item))}
                          className="text-button"
                          disabled={pending}
                        >
                          {t(item.enabled ? "switches.do.off" : "switches.do.on")}
                          <span className="visually-hidden">
                            {" "}
                            {t("switches.table.which", { feature: featureName(key), scope: words })}
                          </span>
                        </button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    );
  });
  return (
    <>
      <PageHead section={t("switches.section")} badge={badge} title={t("switches.title")} titleRef={titleRef}>
        <p className="secondary">{t(nothing ? "switches.none.subtitle" : "switches.subtitle")}</p>
        {refreshed === null ? null : <p className="secondary">{t("common.refreshed", { time: refreshed })}</p>}
        <p role="status" className="secondary">
          {pending ? t("switches.previewing") : null}
        </p>
      </PageHead>
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
      <div className="recordgrid switches">
        {nothing ? (
          <div className="stack">
            <table className="datatable features-none" role="table">
              <caption className="visually-hidden">{t("switches.none.caption")}</caption>
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">
                    {t("switches.none.feature")}
                  </th>
                  <th scope="col" role="columnheader">
                    {t("switches.none.effective")}
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {FEATURES.map((key) => (
                  <tr key={key} role="row">
                    <th scope="row" role="rowheader">
                      {featureName(key)}
                    </th>
                    <td role="cell" data-label={t("switches.none.effective")}>
                      {t("switches.noSwitch")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {canChange ? (
              <a className="secondary-button wide-button" href="#new-switch">
                {t("switches.none.create")}
              </a>
            ) : null}
            <p className="notice inline-icon">
              <Icon name="info" />
              <span>{t("switches.none.note")}</span>
            </p>
            {ai}
          </div>
        ) : (
          <div className="stack">
            <p className="notice">{t("switches.rule")}</p>
            {canChange ? (
              <form action={act} className="features">
                <input type="hidden" name="intent" value="preview" />
                {features}
              </form>
            ) : (
              <div className="features">{features}</div>
            )}
            {ai}
          </div>
        )}
        <div className="stack">
          <PaidJoinsCard list={list} environment={environment} />
          {canChange ? (
            <NewSwitch
              list={list}
              places={places}
              merchants={merchants}
              badge={badge}
              environment={environment}
              now={now}
              act={act}
              pending={pending}
              titleRef={titleRef}
              roles={roles}
            />
          ) : null}
          {places === null && canChange ? <p className="notice">{t("switches.new.unavailable")}</p> : null}
          <nav className="card" aria-labelledby="more">
            <h2 id="more">{t("switches.more")}</h2>
            <Link className="link-button" href="/parametres/interrupteurs/historique" prefetch={false}>
              {t("switches.historyLink")}
              <Icon name="chevron" />
            </Link>
          </nav>
        </div>
      </div>
    </>
  );
}

/** "Impact prévu" (F45): who the switch affects, as counts, never a buyer's name; then, in the
 * preview, what the switch does. */
function ImpactCard({ preview, children }: { readonly preview: Previewed; readonly children?: ReactNode }) {
  // A market feature's preview alone: an AI workflow's counts nobody (F04 has no impact card).
  const { impact } = preview.body;
  return (
    <section className="card" aria-labelledby="impact">
      <h2 id="impact">{t("switches.preview.impact")}</h2>
      <dl className="rows">
        <div className="row">
          <dt>{t("switches.preview.branches")}</dt>
          <dd>{impact.branches}</dd>
        </div>
        <div className="row">
          <dt>{t("switches.preview.buyers")}</dt>
          <dd>{impact.buyers}</dd>
        </div>
        <div className="row">
          <dt>{t("switches.preview.requests")}</dt>
          <dd>{impact.open_requests}</dd>
        </div>
      </dl>
      {children}
    </section>
  );
}

/** "Prévisualiser un interrupteur", then the feature and its scope (F45). */
function SwitchHead({ badge, titleRef, title, line }: Shared & { readonly title: string; readonly line: string }) {
  return (
    <PageHead section={t("switches.section")} badge={badge} title={title} titleRef={titleRef}>
      <p className="secondary">{line}</p>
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

/** What the switch does (F45's line under the counts, F56's panel): closing suspends the feature's
 * new activity and keeps what exists; opening opens only where no narrower switch closes it, and
 * a narrower switch only where a wider one opened it. Paid joins on `dev` are simulated (T44). */
function Effect({ pick, environment }: { readonly pick: Pick; readonly environment: Environment }) {
  // An AI workflow's preview says it in cards of its own (AiEffect).
  if (isAi(pick.key)) return null;
  if (!pick.enabled) {
    return (
      <p>
        {t(`switches.preview.off.${pick.key}`)}{" "}
        {t(pick.key === "paid_joins" ? "switches.preview.offKeptPaid" : "switches.preview.offKept")}
      </p>
    );
  }
  return (
    <>
      <p>{t("switches.preview.on")}</p>
      {isWidest(pick.scope) ? null : <p className="secondary">{t("switches.preview.narrowOn")}</p>}
      {pick.key === "paid_joins" && environment === "dev" ? (
        <p className="secondary">{t("switches.preview.simulated")}</p>
      ) : null}
    </>
  );
}

function PreviewView({ state, ...shared }: Shared & { readonly state: Extract<SwitchState, { view: "preview" }> }) {
  const { preview } = state;
  const { act, pending, titleRef, places } = shared;
  const [reason, setReason] = useState(state.reason);
  // The empty field is announced as invalid once it was left empty or sent empty.
  const [touched, setTouched] = useState(false);
  const left = useSecondsLeft(preview);
  // Which button sent the step that's running: only a change on its way keeps the preview past its
  // time; a new preview asked from "Aperçu périmé" keeps that view while it runs.
  const [sending, setSending] = useState<"apply" | "preview" | null>(null);
  const hydrated = useHydrated();
  const field = useRef<HTMLTextAreaElement>(null);
  const expired = left <= 0;
  // Out of time, the preview shows "Aperçu périmé" in the page, unless a change is on its way or
  // an attempt got no answer: then only an answer to the same key can tell whether it was made, so
  // the preview stays, with its retry (T54).
  const outOfTime = expired && !(pending && sending === "apply") && state.unanswered === undefined;
  useEffect(() => {
    if (state.reasonMissing === true) field.current?.focus();
  }, [state]);
  useEffect(() => {
    if (outOfTime) titleRef.current?.focus();
  }, [outOfTime, titleRef]);

  const pick = pickFrom(preview.body);
  if (outOfTime) {
    return (
      <StaleView
        {...shared}
        pick={pick}
        preview={preview}
        reason={reason}
        problem={undefined}
        onSend={() => {
          setSending("preview");
        }}
      />
    );
  }

  const body = preview.body;
  const words = scopeWords(places, body.scope, body.scope_id, body.scope_name, body.scope_zone);
  const empty = cleanReason(reason) === null;
  const invalid = empty && (touched || state.reasonMissing === true);
  const form = (
    <form
      action={act}
      onSubmit={() => {
        setSending("apply");
      }}
      className="decision"
      noValidate
    >
      <label htmlFor="reason" className="card-lead">
        {t("switches.preview.reason")}
      </label>
      <textarea
        ref={field}
        id="reason"
        name="reason"
        rows={2}
        maxLength={REASON_MAX}
        required
        className={invalid ? "reason-field invalid" : "reason-field"}
        placeholder={t("switches.preview.reasonPlaceholder")}
        aria-invalid={invalid}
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
        {t("switches.preview.reasonHelp")}
      </p>
      <p id="reason-error" className="field-error" role="alert">
        {invalid ? t("switches.preview.reasonMissing") : null}
      </p>
      {state.problem === undefined ? null : (
        <ProblemPanel problem={state.problem} step="apply" level={3} doubt={state.unanswered !== undefined} />
      )}
      <p className="secondary with-icon">
        <Icon name="clock" />
        {expired ? t("switches.preview.expired") : t("switches.preview.validFor", { time: duration(left) })}
      </p>
      <button type="submit" name="intent" value="apply" className="primary" disabled={pending || (hydrated && empty)}>
        {pending ? t("switches.preview.saving") : t("switches.preview.confirm")}
      </button>
      <button type="submit" name="intent" value="cancel" className="text-button centred" disabled={pending}>
        {t("switches.preview.cancel")}
      </button>
    </form>
  );
  const rows = (
    <dl className="rows">
      {/* An AI workflow's preview names the environment it's switched on, as F04 draws it. */}
      {isAi(pick.key) && shared.environment !== null ? (
        <div className="row">
          <dt>{t("switches.locked.environment")}</dt>
          <dd>{t(shared.environment === "dev" ? "switches.locked.envDev" : "switches.locked.envProd")}</dd>
        </div>
      ) : null}
      {state.before === null ? null : (
        <div className="row">
          <dt>{t("switches.preview.before")}</dt>
          <dd>{stateWord(state.before, pick.key)}</dd>
        </div>
      )}
      <div className="row">
        <dt>{t("switches.preview.after")}</dt>
        <dd>{stateWord(pick.enabled)}</dd>
      </div>
      <div className="row">
        <dt>{t("switches.preview.takesEffect")}</dt>
        <dd>{t("switches.preview.atConfirmation")}</dd>
      </div>
    </dl>
  );
  const head = (
    <SwitchHead {...shared} title={t("switches.preview.title")} line={subject(body.key, body.scope, words)} />
  );
  // An AI workflow's preview (handoff 4's part 2, F04): the change and its reason in one card, the way
  // back; beside them what stops or starts, what stays, and what the budget and the environment
  // still decide. It counts nobody: the workflow is switched for Mon Bro as a whole.
  // What it does comes first, so it's read (and heard) before the reason and the confirmation; from
  // 960 points it stands at the right, as F04 draws it (`.ai-preview`'s areas).
  if (isAi(pick.key)) {
    return (
      <>
        {head}
        <div className="recordgrid ai-preview">
          <div className="stack effects">
            <AiEffect pick={pick} />
            {/* Turning one on, its own words already say the budget stops it. */}
            {pick.enabled ? null : (
              <p className="notice inline-icon">
                <Icon name="info" />
                <span>{t("switches.preview.aiNote")}</span>
              </p>
            )}
          </div>
          <div className="stack decision">
            <section className="card" aria-labelledby="change">
              <h2 id="change">{t("switches.preview.change")}</h2>
              {rows}
              {form}
            </section>
            <section className="card" aria-labelledby="way-back">
              <h2 id="way-back">{t(pick.enabled ? "switches.preview.backOff" : "switches.preview.backOn")}</h2>
              <p>{t("switches.preview.backBody")}</p>
            </section>
          </div>
          <div className="stack access">
            <AccessCard operation="applyFeatureSwitch" roles={shared.roles} />
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      {head}
      <div className="recordgrid">
        <div className="stack">
          <section className="card" aria-labelledby="change">
            <h2 id="change">{t("switches.preview.change")}</h2>
            {rows}
          </section>
          <ImpactCard preview={preview}>
            <Effect pick={pick} environment={shared.environment} />
          </ImpactCard>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="review">
            <h2 id="review">{t("switches.preview.review")}</h2>
            <p>{t("switches.preview.reviewBody")}</p>
            {form}
          </section>
          <AccessCard operation="applyFeatureSwitch" roles={shared.roles} />
        </div>
      </div>
    </>
  );
}

/** What turning an AI workflow off stops and what stays without it, or what turning it on starts
 * (handoff 4's part 2, F04; T69): each in its own card. */
function AiEffect({ pick }: { readonly pick: Pick }) {
  if (!isAi(pick.key)) return null;
  if (pick.enabled) {
    return (
      <section className="card" aria-labelledby="starts">
        <h2 id="starts">{t("switches.preview.startsTitle")}</h2>
        <p>{t("switches.preview.onAi")}</p>
      </section>
    );
  }
  return (
    <>
      <section className="card" aria-labelledby="stops">
        <h2 id="stops">{t("switches.preview.stopsTitle")}</h2>
        <p>{t(`switches.preview.stops.${pick.key}`)}</p>
      </section>
      <section className="card" aria-labelledby="stays">
        <h2 id="stays">{t("switches.preview.staysTitle")}</h2>
        <p>{t(`switches.preview.stays.${pick.key}`)}</p>
      </section>
    </>
  );
}

/** "Aperçu périmé": the preview can't be applied any more; preview again, with the reason kept.
 * The switch is checked against the list as it is now, which the server read again behind this
 * step: if it's already in place (another operator's, or a first attempt whose answer was lost),
 * the page says so and offers the history, never the same switch again. `unchanged`: a preview
 * found it already in place, so there's nothing to confirm ("Changement déjà en place"); with no
 * switch at that scope, it says what having none already means, and offers no history. */
function StaleView({
  pick,
  preview,
  reason,
  problem,
  unchanged = false,
  onSend,
  ...shared
}: Shared & {
  readonly pick: Pick;
  readonly preview: Previewed | null;
  readonly reason: string;
  readonly problem: Problem | undefined;
  readonly unchanged?: boolean;
  /** Called when its form is sent: the preview it's shown for keeps this view while it runs. */
  readonly onSend?: () => void;
}) {
  const set = findSwitch(shared.list, pick);
  const done = unchanged || inPlace(shared.list, pick);
  // Already so with no switch at that scope: the API's no-op for a locality closed by having none,
  // or a narrower scope opened by having none. No change made it so, so no history names one.
  const none = done && set === null;
  const words = pickWords({ ...pick, list: shared.list, places: shared.places, merchants: shared.merchants, preview });
  if (done) {
    return (
      <>
        <SwitchHead {...shared} title={t("switches.stale.doneHead")} line={subject(pick.key, pick.scope, words)} />
        {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
        <div className="stack">
          {none ? (
            <CircleCard id="stale" icon="lock" tone="neutral" title={t("switches.stale.noneTitle")}>
              <p>
                {t(
                  pick.enabled
                    ? "switches.stale.noneOn"
                    : isAi(pick.key)
                      ? "switches.stale.aiNoneOff"
                      : "switches.stale.noneOff",
                )}
              </p>
              {pick.enabled && !isWidest(pick.scope) ? (
                <p className="secondary">{t("switches.preview.narrowOn")}</p>
              ) : null}
              <p className="secondary">{t("switches.stale.noEvent")}</p>
            </CircleCard>
          ) : (
            <>
              <CircleCard id="stale" icon="check" tone="confirmed" title={t("switches.stale.doneTitle")}>
                {/* No "Rien n’a été modifié" (F37): a preview that finds it so may follow the
                    operator's own attempt that got no answer and made it so (T54). */}
                <p>{t(pick.enabled ? "switches.stale.doneOn" : "switches.stale.doneOff")}</p>
              </CircleCard>
              <section className="card" aria-labelledby="existing">
                <h2 id="existing">{t("switches.stale.existing")}</h2>
                <dl className="rows">
                  <div className="row">
                    <dt>{t("switches.stale.currentAndAsked")}</dt>
                    <dd>{stateWord(pick.enabled)}</dd>
                  </div>
                </dl>
                {set === null ? null : (
                  <p className="secondary">
                    {t("switches.stale.lastChange", {
                      time: formatDateTime(set.changed_at, { now: shared.now ?? set.changed_at }),
                    })}
                  </p>
                )}
                <p className="secondary">
                  {t("switches.stale.doneBody")}{" "}
                  <Link href="/parametres/interrupteurs/historique" prefetch={false}>
                    {t("switches.historyLink")}
                  </Link>
                </p>
              </section>
            </>
          )}
          <form action={shared.act} onSubmit={onSend}>
            <button
              type="submit"
              name="intent"
              value="cancel"
              className="secondary-button wide-button"
              disabled={shared.pending}
            >
              {t("switches.back")}
            </button>
          </form>
        </div>
      </>
    );
  }
  const before = set === null ? "none" : set.enabled;
  return (
    <>
      <SwitchHead {...shared} title={t("switches.stale.title")} line={subject(pick.key, pick.scope, words)} />
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" />}
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="stale" icon="clock" tone="warn" title={t("switches.stale.card")}>
            <p>{t("switches.stale.body")}</p>
          </CircleCard>
          <section className="card" aria-labelledby="stale-asked">
            <h2 id="stale-asked" className="visually-hidden">
              {t("switches.stale.recompute")}
            </h2>
            <dl className="rows">
              {preview === null ? null : (
                <div className="row">
                  <dt>{t("switches.stale.initial")}</dt>
                  <dd>{preview.at}</dd>
                </div>
              )}
              <div className="row">
                <dt>{t("switches.stale.requested")}</dt>
                <dd>
                  {t("switches.stale.change", { before: stateWord(before, pick.key), after: stateWord(pick.enabled) })}
                </dd>
              </div>
              <div className="row">
                <dt>{t("switches.stale.scope")}</dt>
                <dd>{words}</dd>
              </div>
            </dl>
          </section>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="stale-actions">
            <h2 id="stale-actions" className="visually-hidden">
              {t("switches.stale.actions")}
            </h2>
            <form action={shared.act} onSubmit={onSend} className="decision">
              <input type="hidden" name="pick" value={pickValue(pick)} />
              <div className="field">
                <label htmlFor="stale-reason" className="card-lead">
                  {t("switches.stale.reason")}
                </label>
                <textarea
                  id="stale-reason"
                  name="reason"
                  className="reason-field"
                  rows={2}
                  maxLength={REASON_MAX}
                  defaultValue={reason}
                  aria-describedby="stale-reason-help"
                />
                <p id="stale-reason-help" className="secondary">
                  {t("switches.stale.reasonKept")}
                </p>
              </div>
              <button type="submit" name="intent" value="preview" className="primary" disabled={shared.pending}>
                {t("switches.stale.again")}
              </button>
              <button type="button" className="primary" disabled>
                {t("switches.preview.confirm")}
              </button>
              <button
                type="submit"
                name="intent"
                value="cancel"
                className="text-button centred"
                disabled={shared.pending}
              >
                {t("switches.preview.cancel")}
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}

/** "Activation refusée" (F38): paid joins can't be turned on outside `dev` until the partner's
 * evidence is recorded; the API refused before any reason was typed, or at the change
 * (PAID_JOINS_LOCKED, T44). From Stage 2A, an AI workflow likewise until the founder's own yes for
 * production (AI_LOCKED, FQ59). Every attempt at it is refused, so nothing was created or changed. */
function LockedView({ pick, ...shared }: Shared & { readonly pick: Pick }) {
  const words = pickWords({ ...pick, list: shared.list, places: shared.places, merchants: shared.merchants });
  // Outside dev, paid joins stay off everywhere until the partner's evidence is in (T44); the list
  // says so too. An AI workflow stays as its switch for Mon Bro has it: off where none is set.
  const open = paidJoinsOpen(shared.list);
  const ai = isAi(pick.key);
  const effective = ai
    ? stateWord(findSwitch(shared.list, pick)?.enabled ?? false)
    : open.length === 0
      ? stateWord(false)
      : t("switches.paid.on", { places: open.join(", ") });
  return (
    <>
      <SwitchHead {...shared} title={t("switches.locked.title")} line={subject(pick.key, pick.scope, words)} />
      <div className="recordgrid">
        <div className="stack">
          <CircleCard id="locked" icon="lock" tone="warn" title={t("switches.locked.card")}>
            <p>{t(ai ? "switches.locked.aiBody" : "switches.locked.body")}</p>
          </CircleCard>
          <section className="card" aria-labelledby="locked-asked">
            <h2 id="locked-asked" className="visually-hidden">
              {t("switches.locked.states")}
            </h2>
            <dl className="rows">
              {shared.environment === null ? null : (
                <div className="row">
                  <dt>{t("switches.locked.environment")}</dt>
                  <dd>{t(shared.environment === "dev" ? "switches.locked.envDev" : "switches.locked.envProd")}</dd>
                </div>
              )}
              <div className="row">
                <dt>{t("switches.locked.asked")}</dt>
                <dd>{stateWord(pick.enabled)}</dd>
              </div>
              <div className="row">
                <dt>{t("switches.locked.effective")}</dt>
                <dd>{effective}</dd>
              </div>
            </dl>
            <p>{t(ai ? "switches.locked.aiDevOnly" : "switches.locked.simulatedOnly")}</p>
          </section>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="locked-actions">
            <h2 id="locked-actions">{t("switches.locked.checks")}</h2>
            <p>{t(ai ? "switches.locked.aiChecksBody" : "switches.locked.checksBody")}</p>
            <form action={shared.act} className="decision">
              <button type="button" className="primary" disabled>
                {t(ai ? "switches.locked.aiTurnOn" : "switches.locked.turnOn")}
              </button>
              <button type="submit" name="intent" value="cancel" className="secondary-button" disabled={shared.pending}>
                {t("switches.back")}
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}

/** "Interrupteur modifié" (F39): what changed, before and after, where with the branches counted at
 * the preview, and when it took effect; then who and why, the history, and the way back previewed
 * at once (the opposite at the same scope, when a switch can undo it). Before is what the list
 * said beside the preview; a switch's first version was set by this change, so there was none.
 * When neither says, only after is shown. */
function AppliedView({ state, ...shared }: Shared & { readonly state: Extract<SwitchState, { view: "applied" }> }) {
  const { change } = state;
  const words = scopeWords(shared.places, change.scope, change.scope_id, change.scope_name, change.scope_zone);
  const was = change.version === 1 ? "none" : state.before === "none" ? null : state.before;
  const inverse = inverseOf(change);
  const branches = state.preview.body.impact.branches;
  return (
    <>
      <SwitchHead
        {...shared}
        title={t("switches.applied.title")}
        line={t("switches.applied.line", {
          subject: subject(change.key, change.scope, words),
          time: state.effectiveAt,
        })}
      />
      <div className="recordgrid">
        <div className="stack">
          <CircleCard
            id="applied-what"
            icon="check"
            tone="confirmed"
            title={t(change.enabled ? "switches.applied.on" : "switches.applied.off", {
              feature: featureName(change.key),
            })}
          >
            <p>
              {isAi(change.key)
                ? t(change.enabled ? "switches.applied.aiOn" : "switches.applied.aiOff")
                : t(change.enabled ? "switches.applied.bodyOn" : "switches.applied.bodyOff", { scope: words })}
            </p>
            {change.enabled && !isWidest(change.scope) ? (
              <p className="secondary">{t("switches.preview.narrowOn")}</p>
            ) : null}
          </CircleCard>
          <section className="card" aria-labelledby="applied-rows">
            <h2 id="applied-rows" className="visually-hidden">
              {t("switches.applied.what")}
            </h2>
            <dl className="rows">
              {was === null ? null : (
                <div className="row">
                  <dt>{t("switches.preview.before")}</dt>
                  <dd>{stateWord(was, change.key)}</dd>
                </div>
              )}
              <div className="row">
                <dt>{t("switches.preview.after")}</dt>
                <dd>{stateWord(change.enabled)}</dd>
              </div>
              <div className="row">
                <dt>{t("switches.table.scope")}</dt>
                <dd>
                  {change.scope === PLATFORM
                    ? words
                    : t(branches <= 1 ? "switches.applied.scopeOne" : "switches.applied.scopeMany", {
                        scope: words,
                        count: String(branches),
                      })}
                </dd>
              </div>
              <div className="row">
                <dt>{t("switches.preview.takesEffect")}</dt>
                <dd>{state.effectiveAt}</dd>
              </div>
            </dl>
          </section>
        </div>
        <div className="stack">
          <section className="card" aria-labelledby="recorded">
            <h2 id="recorded">{t("switches.applied.recorded")}</h2>
            <p className="secondary">
              {change.by.display_name === undefined
                ? state.effectiveAt
                : t("switches.applied.byAt", { name: change.by.display_name, time: state.effectiveAt })}
            </p>
            <p>{t("switches.applied.reason", { reason: change.reason })}</p>
          </section>
          <div className="decision">
            <Link className="secondary-button" href="/parametres/interrupteurs/historique" prefetch={false}>
              {t("switches.historyLink")}
            </Link>
            {inverse === null ? null : (
              // The way back is a preview, the same server step as the list's changes.
              <form action={shared.act} className="decision">
                <input type="hidden" name="intent" value="preview" />
                <button
                  type="submit"
                  name="pick"
                  value={pickValue(inverse)}
                  className="secondary-button"
                  disabled={shared.pending}
                >
                  {t("switches.applied.inverse")}
                </button>
              </form>
            )}
            <form action={shared.act} className="decision">
              <button
                type="submit"
                name="intent"
                value="cancel"
                className="text-button centred"
                disabled={shared.pending}
              >
                {t("switches.back")}
              </button>
            </form>
          </div>
        </div>
      </div>
    </>
  );
}
