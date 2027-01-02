"use client";
// S14 / Fonctions and its steps (spec §19, §40; ai §17; studio §10.3, §14.1, §15; T1, T44, T54, T69; FQ59,
// FQ98):
// - the list: every feature where a switch is set for it, then the AI workflows for Mon Bro as a whole,
//   each with its state, since when, and the change it offers; what the environment says of paid joins;
//   the month's AI budget reached, which stops every model call and is no switch;
// - "Nouvel interrupteur" (./nouveau/page.tsx): a feature at a locality or a zone, or at a merchant or one
//   of its branches found by name;
// - a switch's page (../change.tsx): the state before (as the list read beside the preview said) and
//   after, who it touches as counts, or for an AI workflow, which counts nobody, what stops and what
//   stays; the way to undo it; the reason; the time its preview has left; out of date, a new preview to
//   ask for with the reason kept;
// - "Changement enregistré" from the API's answer, with the opposite change's preview; "Changement déjà en
//   place"; "Activation refusée", for paid joins and the AI outside `dev`; and the refused state.
// Each step posts to one server action (./actions.ts) and shows what comes back.
import { formatDateTime } from "@monbro/domain/format";
import Link from "next/link";
import { useEffect, useRef, useState, type RefObject } from "react";

import type { FeatureSwitchListBody, LocalityListBody, ShopPageBody, OverviewBody } from "../../../../src/api.ts";
import { askedBy } from "../../../../src/live-search.ts";
import { t } from "../../../../src/switch-strings.ts";
import {
  aiPick,
  aiSwitches,
  byFeature,
  FEATURES,
  findSwitch,
  flip,
  inPlace,
  isAi,
  isWidest,
  mayTurn,
  paidJoinsOpen,
  pickFrom,
  pickValue,
  PLATFORM,
  type Pick,
} from "../../../../src/switches.ts";
import { useStep } from "../../../use-step.ts";
import type { Fact } from "../../facts.tsx";
import { Facts } from "../../facts.tsx";
import { PageHead } from "../../head.tsx";
import { LiveForm } from "../../live-form.tsx";
import { sendWith } from "../../send-with.ts";
import { StatusPanel } from "../../status.tsx";
import { ChangeEnded, ChangeForm, ChangeRefused, ProblemPanel, useStepFocus, type Back } from "../change.tsx";
import { madeBy } from "../change-log.tsx";
import { switchStep } from "./actions.ts";
import type { Problem, SwitchState } from "./steps.ts";
import { SwitchTable, type SwitchLine } from "./table.tsx";
import { featureName, scopeLine, scopeWords, stateWord, subject } from "./words.ts";
import { Doing } from "../../../interrupted.tsx";

const LIST: SwitchState = { view: "list" };
const HERE = "/reglages/fonctions";
const HISTORY = `${HERE}/historique`;

type Environment = OverviewBody["environment"] | null;

/** A merchant found, as a new switch's scope names it. */
export interface MerchantFound {
  readonly id: string;
  readonly business_name: string;
  readonly branches: ShopPageBody["items"][number]["branches"];
}

/** A search for a merchant by its name or a branch's as it's typed (`?commerce=`): the words, the first
 * page found (null when the search failed or was refused), the scope it proposes, and whether more
 * merchants match than it shows. */
export interface MerchantSearch {
  readonly q: string;
  readonly items: readonly MerchantFound[] | null;
  /** The first merchant found, or its branch when that is what was named. */
  readonly place: string | null;
  readonly more: boolean;
}

/** What names a switch and its scope, and what the environment allows. */
interface Known {
  readonly list: FeatureSwitchListBody;
  /** The localities and zones; null when they couldn't be read. */
  readonly places: LocalityListBody | null;
  /** The merchants found for a new switch's scope; null when none was searched. */
  readonly merchants: MerchantSearch | null;
  readonly environment: Environment;
  /** When the API answered the list: a date drops its year only when it's the same. */
  readonly now: string | null;
}

interface Shared extends Known {
  readonly act: (form: FormData) => void;
  readonly pending: boolean;
  readonly titleRef: RefObject<HTMLHeadingElement | null>;
  readonly back: Back;
}

/** The steps, and where the focus goes from one to the next. */
function useSwitchSteps(initial: SwitchState) {
  const [state, act, pending] = useStep(switchStep, initial);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useStepFocus(state, state.view === "preview" ? `preview ${state.preview.preview_id}` : state.view, titleRef);
  return { state, act, pending, titleRef };
}

/** Every step but the first, which is the list's or the new switch's. */
function Step({ state, ...shared }: Shared & { readonly state: Exclude<SwitchState, { view: "list" }> }) {
  switch (state.view) {
    case "preview":
      return <PreviewView key={state.preview.preview_id} {...shared} state={state} />;
    case "stale":
      return inPlace(shared.list, state.pick) ? (
        <AlreadySo {...shared} pick={state.pick} uncertain={state.uncertain === true} />
      ) : (
        <OutOfDate {...shared} state={state} />
      );
    case "unchanged":
      return <AlreadySo {...shared} pick={state.pick} uncertain={state.uncertain === true} />;
    case "locked":
      return <Locked {...shared} pick={state.pick} />;
    case "applied":
      return <Applied {...shared} state={state} />;
    case "refused":
      return <ChangeRefused {...shared} state={state} />;
  }
}

export function SwitchFlow({
  aiStopped = false,
  refreshed,
  canChange,
  initial = LIST,
  fromLink = false,
  ...known
}: Omit<Known, "merchants"> & {
  /** True when the month's AI budget is reached: no model is called whatever the switches say;
   * null when the overview didn't answer, so the page doesn't know. */
  readonly aiStopped?: boolean | null;
  /** "2 décembre à 08:40": when the API answered the list. */
  readonly refreshed: string | null;
  readonly canChange: boolean;
  /** The step to start at: a preview opened from the history's link. */
  readonly initial?: SwitchState;
  /** True when the page was opened from the history's link (`?apercu=`), whatever it led to. */
  readonly fromLink?: boolean;
}) {
  const { state, ...steps } = useSwitchSteps(initial);
  useEffect(() => {
    // Opened from the history's link: a reload shows the list, not another preview.
    if (fromLink) window.history.replaceState(null, "", HERE);
  }, [fromLink]);
  const shared: Shared = { ...known, ...steps, merchants: null, back: { words: t("switches.back") } };
  return state.view === "list" ? (
    <ListView {...shared} refreshed={refreshed} canChange={canChange} aiStopped={aiStopped} problem={state.problem} />
  ) : (
    <Step {...shared} state={state} />
  );
}

export function NewSwitchFlow(known: Known) {
  const { state, ...steps } = useSwitchSteps(LIST);
  const shared: Shared = { ...known, ...steps, back: { words: t("switches.back"), href: HERE } };
  return state.view === "list" ? <NewSwitch {...shared} problem={state.problem} /> : <Step {...shared} state={state} />;
}

/** The first locality, where a new switch starts from. */
function firstPlace(places: LocalityListBody | null): string {
  const first = places?.items[0];
  return first === undefined ? "" : `locality:${first.id}`;
}

/** A pick's scope in words, from the switches set there, the preview's own words, the geography or
 * the merchants found; "Lieu inconnu" when none names it. */
function pickWords(shared: Known, pick: Pick, preview: Extract<SwitchState, { view: "stale" }>["preview"]) {
  const { list, places, merchants } = shared;
  const { scope, scopeId } = pick;
  const set = list.items.find((item) => item.scope === scope && item.scope_id === scopeId);
  if (set !== undefined) return scopeWords(places, scope, scopeId, set.scope_name, set.scope_zone);
  if (preview !== null && preview.scope === scope && preview.scope_id === scopeId) {
    return scopeWords(places, scope, scopeId, preview.scope_name, preview.scope_zone);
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

/** Paid joins as the environment allows them: on `dev`, simulated only, with the simulated partner;
 * elsewhere, locked until the partner's evidence is in (T44). Nothing when the overview couldn't name the
 * environment. */
function paidWords(list: FeatureSwitchListBody, environment: Environment): string | null {
  if (environment === "dev") return t("switches.paid.dev");
  return environment === null || paidJoinsOpen(list).length > 0 ? null : t("switches.paid.locked");
}

function ListView({
  list,
  places,
  environment,
  act,
  pending,
  titleRef,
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
  const since = (at: string) => formatDateTime(at, { now: now ?? at });
  const features = byFeature(list).flatMap(({ key, switches }): SwitchLine[] =>
    switches.length === 0
      ? [
          {
            id: key,
            key,
            where: t("switches.table.everywhere"),
            state: t("switches.state.offNone"),
            since: null,
            offer: null,
          },
        ]
      : switches.map((item) => {
          const words = scopeWords(places, item.scope, item.scope_id, item.scope_name, item.scope_zone);
          return {
            id: `${key}:${item.scope}:${item.scope_id}`,
            key,
            where: scopeLine(item.scope, words),
            state: stateWord(item.enabled),
            since: since(item.changed_at),
            offer: { pick: flip(item), scope: words },
          };
        }),
  );
  const workflows = aiSwitches(list).map(({ key, item }): SwitchLine => ({
    id: key,
    key,
    where: null,
    // On, unless the month's budget stopped every model call, which changes no switch (ai §15.3; FQ98).
    state:
      item === null
        ? t("switches.state.offNone")
        : item.enabled && aiStopped === true
          ? t("switches.state.stopped")
          : stateWord(item.enabled),
    since: item === null ? null : since(item.changed_at),
    offer: { pick: aiPick(key, !(item?.enabled ?? false)), scope: t("switches.ai.platform") },
  }));
  const paid = paidWords(list, environment);
  const tables = (
    <>
      <div className="stack">
        <SwitchTable
          caption={t("switches.table.caption")}
          feature={t("switches.table.feature")}
          lines={features}
          canChange={canChange}
          pending={pending}
        />
        {paid === null ? null : <p className="secondary">{paid}</p>}
      </div>
      <section className="stack" aria-labelledby="ai">
        <h2 id="ai">{t("switches.ai.title")}</h2>
        <p className="secondary">
          {t(
            environment === null
              ? "switches.ai.about"
              : environment === "dev"
                ? "switches.ai.aboutDev"
                : "switches.ai.aboutProd",
          )}
          {/* Outside `dev`, turning one on is refused until the founder's yes for production (AI_LOCKED,
              FQ59); turning one off never is. */}
          {canChange && environment !== null && environment !== "dev" ? ` ${t("switches.ai.prodNote")}` : null}
        </p>
        {aiStopped === true ? (
          <StatusPanel tone="neutral" level={3} titleId="ai-stopped" title={t("switches.ai.stoppedTitle")}>
            <p>{t("switches.ai.stoppedBody")}</p>
            <Link className="link-button" href="/reglages/ia/budget" prefetch={false}>
              {t("switches.ai.budgetLink")}
            </Link>
          </StatusPanel>
        ) : null}
        <SwitchTable
          caption={t("switches.ai.caption")}
          feature={t("switches.ai.feature")}
          lines={workflows}
          canChange={canChange}
          pending={pending}
        />
      </section>
    </>
  );
  return (
    <>
      <PageHead title={t("switches.title")} titleRef={titleRef}>
        {refreshed === null ? null : <p className="secondary">{t("common.refreshed", { time: refreshed })}</p>}
        {canChange ? (
          <Link className="secondary-button head-action" href={`${HERE}/nouveau`} prefetch={false}>
            {t("switches.new.title")}
          </Link>
        ) : null}
        <p role="status" className="secondary">
          <Doing pending={pending} busy={t("change.previewing")} />
        </p>
      </PageHead>
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" gone={t("switches.gone")} />}
      <p>{t("switches.rule")}</p>
      {canChange ? (
        <form action={act} className="places">
          <input type="hidden" name="intent" value="preview" />
          {tables}
        </form>
      ) : (
        <div className="places">{tables}</div>
      )}
      <p>
        <Link className="link-button" href={HISTORY} prefetch={false}>
          {t("switches.historyLink")}
        </Link>
      </p>
    </>
  );
}

/** Whether "Où" still offers a place, once another search found other merchants. */
function isOffered(place: string, places: LocalityListBody | null, merchants: MerchantSearch | null): boolean {
  const [kind, id] = place.split(":");
  switch (kind) {
    case "merchant":
      return merchants?.items?.some((merchant) => merchant.id === id) === true;
    case "branch":
      return merchants?.items?.some(({ branches }) => branches.some((branch) => branch.id === id)) === true;
    default:
      return places !== null;
  }
}

/** A new switch at a locality, a zone, a merchant or a branch. The merchant comes from a search by name
 * as it's typed (`?commerce=`, ../../live-form.tsx), which adds what it found to "Où" and chooses the one
 * that was named. The preview's form sends its three fields; the server makes the pick. */
function NewSwitch({
  places,
  merchants,
  act,
  pending,
  titleRef,
  problem,
}: Shared & { readonly problem: Problem | undefined }) {
  // What was chosen stays chosen when a preview fails.
  const [key, setKey] = useState<string>(FEATURES[0]);
  const [place, setPlace] = useState(merchants?.place ?? firstPlace(places));
  const [turned, setTurned] = useState<"on" | "off">("off");
  // Another search: the place it names, else the one chosen while it's still there. One that found
  // nothing, or failed, leaves what's offered as it is (adjusting state during render, React's own
  // pattern).
  const [offered, setOffered] = useState(merchants);
  if (merchants?.items?.length && (offered?.q !== merchants.q || offered.items === null)) {
    setOffered(merchants);
    if (merchants.place != null) setPlace(merchants.place);
    else if (!isOffered(place, places, merchants)) setPlace(firstPlace(places));
  }
  const found = offered?.items ?? [];
  const localities = places?.items ?? [];
  const said =
    merchants === null
      ? null
      : merchants.items === null
        ? t("switches.new.searchUnavailable")
        : merchants.items.length === 0
          ? t("switches.new.noMerchant", { q: merchants.q })
          : t(merchants.more ? "switches.new.foundMore" : "switches.new.found", { q: merchants.q });
  return (
    <>
      <PageHead title={t("switches.new.title")} titleRef={titleRef}>
        <p>{t("switches.new.note")}</p>
        <p role="status" className="secondary">
          <Doing pending={pending} busy={t("change.previewing")} />
        </p>
      </PageHead>
      {problem === undefined ? null : <ProblemPanel problem={problem} step="preview" gone={t("switches.gone")} />}
      <div className="edit-form">
        <LiveForm
          action={`${HERE}/nouveau`}
          shown={askedBy([["commerce", merchants?.q ?? ""]])}
          says={said}
          held={pending}
          className="stack"
          role="search"
        >
          <div className="filters">
            <label className="filter filter-search">
              <span className="card-lead">{t("switches.new.search")}</span>
              <input
                name="commerce"
                type="search"
                className="text-input"
                defaultValue={merchants?.q ?? ""}
                maxLength={80}
                aria-describedby="merchant-search-help"
              />
            </label>
          </div>
          <p
            id="merchant-search-help"
            className={merchants === null ? "secondary" : "visually-hidden"}
            hidden={merchants !== null}
          >
            {t("switches.new.searchHelp")}
          </p>
          {said === null ? null : <p>{said}</p>}
        </LiveForm>
        {places === null ? <p>{t("switches.new.unavailable")}</p> : null}
        {localities.length === 0 && found.length === 0 ? null : (
          <form action={act} onSubmit={sendWith(act)} className="edit-fields">
            <input type="hidden" name="intent" value="preview" />
            <div className="fieldbox">
              <label htmlFor="field-key">{t("switches.new.feature")}</label>
              <select
                id="field-key"
                name="key"
                className="select-input"
                value={key}
                onChange={(event) => {
                  setKey(event.target.value);
                }}
              >
                {FEATURES.map((feature) => (
                  <option key={feature} value={feature}>
                    {featureName(feature)}
                  </option>
                ))}
              </select>
            </div>
            <div className="fieldbox">
              <label htmlFor="field-place">{t("switches.new.where")}</label>
              <select
                id="field-place"
                name="place"
                className="select-input"
                value={place}
                onChange={(event) => {
                  setPlace(event.target.value);
                }}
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
              <legend>{t("switches.new.state")}</legend>
              {(["off", "on"] as const).map((state) => (
                <label key={state} className="choice">
                  <input
                    type="radio"
                    name="state"
                    value={state}
                    checked={turned === state}
                    onChange={() => {
                      setTurned(state);
                    }}
                  />
                  {t(`switches.do.${state}`)}
                </label>
              ))}
            </fieldset>
            <div className="actions-row">
              <button type="submit" className="primary" disabled={pending}>
                {t("switches.new.preview")}
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}

/** "Désactiver « Le Prix du Jour »", then where: "Zone · Pissy · Ouagadougou". */
function SwitchHead({ titleRef, pick, words }: Shared & { readonly pick: Pick; readonly words: string }) {
  return (
    <PageHead
      title={t(pick.enabled ? "switches.preview.titleOn" : "switches.preview.titleOff", {
        feature: featureName(pick.key),
      })}
      titleRef={titleRef}
    >
      <p className="secondary">{isWidest(pick.scope) ? words : scopeLine(pick.scope, words)}</p>
    </PageHead>
  );
}

const confirmWords = (pick: Pick) =>
  t(
    isAi(pick.key)
      ? pick.enabled
        ? "switches.confirm.aiOn"
        : "switches.confirm.aiOff"
      : pick.enabled
        ? "switches.confirm.on"
        : "switches.confirm.off",
  );

/** Turning it back on is refused outside `dev`, for paid joins (T44) and the AI (FQ59): said before it's
 * turned off there, and when the page doesn't know where it is. */
function wayBackWords(pick: Pick, environment: Environment): string {
  if (!pick.enabled && environment !== "dev") {
    if (isAi(pick.key)) return t("switches.preview.noReturn");
    if (pick.key === "paid_joins") return t("switches.preview.noReturnPaid");
  }
  return t("change.recovery");
}

/** Both switches a running Plan d'offre needs to take someone new (T44): off, it takes nobody, and goes on to its end. */
const ofOfferPlans = (key: Pick["key"]): boolean => key === "offer_plans" || key === "paid_joins";

/** Plans d'achat turned off: in a whole city, nobody starts, joins or answers one; at a zone, a merchant or a branch,
 * only the shops there stop, since buyers choose where they collect. Those that exist stay, with their offers (T18). */
const BuyingPlansOff = ({ whole }: { readonly whole: boolean }) => (
  <>
    <p>{t(whole ? "switches.preview.off.buying_plans" : "switches.preview.offBuyingPlansNarrow")}</p>
    <p>
      {whole ? `${t("switches.preview.offKeptBuyingPlans")} ` : null}
      {t("switches.preview.offKeptAnswers")}
    </p>
  </>
);

/** What the switch does: closing suspends the feature's new activity and keeps what exists; opening
 * opens only where no narrower switch closes it, and a narrower switch only where a wider one opened it.
 * Paid joins on `dev` are simulated (T44). */
function Effect({
  pick,
  environment,
  buyingPlans,
}: {
  readonly pick: Pick;
  readonly environment: Environment;
  /** The Plans d'achat going on that the switch touches. */
  readonly buyingPlans: number;
}) {
  if (isAi(pick.key)) return pick.enabled ? <p>{t("switches.preview.onAi")}</p> : null;
  if (!pick.enabled && pick.key === "buying_plans") return <BuyingPlansOff whole={isWidest(pick.scope)} />;
  if (!pick.enabled) {
    const stops = t(`switches.preview.off.${pick.key}`);
    return ofOfferPlans(pick.key) ? (
      <>
        <p>{stops}</p>
        <p>{t("switches.preview.offKeptPlans")}</p>
      </>
    ) : (
      <p>
        {stops} {t("switches.preview.offKept")}
      </p>
    );
  }
  return (
    <>
      {isWidest(pick.scope) ? (
        <p>{t("switches.preview.on")}</p>
      ) : (
        <p>
          {t("switches.preview.onNarrow")} {t("switches.preview.narrowOn")}
        </p>
      )}
      {pick.key === "offer_plans" ? <p>{t("switches.preview.onPlans")}</p> : null}
      {pick.key === "buying_plans" && isWidest(pick.scope) && buyingPlans > 0 ? (
        <p>{t("switches.preview.onBuyingPlans")}</p>
      ) : null}
      {pick.key === "paid_joins" && environment === "dev" ? <p>{t("switches.preview.simulated")}</p> : null}
    </>
  );
}

function PreviewView({ state, ...shared }: Shared & { readonly state: Extract<SwitchState, { view: "preview" }> }) {
  const { preview, before } = state;
  const pick = pickFrom(preview);
  const words = scopeWords(shared.places, preview.scope, preview.scope_id, preview.scope_name, preview.scope_zone);
  const after = stateWord(pick.enabled);
  // An AI workflow counts nobody: it's switched for Mon Bro as a whole.
  const touched: readonly (Fact | null)[] = isAi(pick.key)
    ? pick.enabled
      ? []
      : [
          { label: t("switches.preview.stopsTitle"), value: t(`switches.preview.stops.${pick.key}`), long: true },
          { label: t("switches.preview.staysTitle"), value: t(`switches.preview.stays.${pick.key}`), long: true },
        ]
    : [
        { label: t("change.branches"), value: preview.impact.branches, figure: true },
        // Plans d'achat off at a zone, a merchant or a branch stop its shops alone (BuyingPlansOff).
        pick.key === "buying_plans" && !pick.enabled && !isWidest(pick.scope)
          ? null
          : { label: t("change.buyers"), value: preview.impact.buyers, figure: true },
        { label: t("change.requests"), value: preview.impact.open_requests, figure: true },
        // No other feature's switch touches a Plan d'achat.
        pick.key !== "buying_plans" || preview.impact.open_buying_plans === undefined
          ? null
          : { label: t("change.buyingPlans"), value: preview.impact.open_buying_plans, figure: true },
      ];
  return (
    <>
      <SwitchHead {...shared} pick={pick} words={words} />
      <ChangeForm
        act={shared.act}
        pending={shared.pending}
        attempt={state}
        preview={preview}
        again={{ name: "pick", value: pickValue(pick) }}
        gone={t("switches.gone")}
        confirm={confirmWords(pick)}
        back={shared.back}
        history={HISTORY}
      >
        <section className="stack" aria-labelledby="what">
          <h2 id="what">{t("change.what")}</h2>
          <Facts
            facts={[
              {
                label: t("change.state"),
                value: before === null ? after : t("change.transition", { before: stateWord(before, pick.key), after }),
              },
              { label: t("change.effective"), value: t("change.atConfirmation") },
              ...touched,
            ]}
          />
          <Effect pick={pick} environment={shared.environment} buyingPlans={preview.impact.open_buying_plans ?? 0} />
          {state.moneyWaits === true ? <p>{t("switches.preview.moneyWaits")}</p> : null}
          <p className="secondary">{wayBackWords(pick, shared.environment)}</p>
        </section>
      </ChangeForm>
    </>
  );
}

/** A preview the API takes no more, with the switch not yet as asked in the list read again behind this
 * step: a new preview to ask for, the reason kept. */
function OutOfDate({ state, ...shared }: Shared & { readonly state: Extract<SwitchState, { view: "stale" }> }) {
  const { pick, preview } = state;
  return (
    <>
      <SwitchHead {...shared} pick={pick} words={pickWords(shared, pick, preview)} />
      <ChangeForm
        act={shared.act}
        pending={shared.pending}
        attempt={state}
        preview={null}
        again={{ name: "pick", value: pickValue(pick) }}
        gone={t("switches.gone")}
        confirm={confirmWords(pick)}
        back={shared.back}
        history={HISTORY}
      />
    </>
  );
}

/** "Changement déjà en place": the switch is already as asked, so there's nothing to confirm, and the
 * history says who made it so. With no switch at that scope (the API's no-op for a locality closed by
 * having none, or a narrower scope opened by having none), no change made it so, and no history names
 * one. Nothing here says that nothing was changed while a switch is set: a preview that finds it so may
 * follow the operator's own attempt that got no answer and made it so (T54). */
function AlreadySo({ pick, uncertain, ...shared }: Shared & { readonly pick: Pick; readonly uncertain: boolean }) {
  const set = findSwitch(shared.list, pick);
  const doubt = uncertain ? <p className="strong">{t("common.earlier")}</p> : null;
  return (
    <>
      <PageHead title={t("change.inPlaceTitle")} titleRef={shared.titleRef}>
        <p>{subject(pick.key, pick.scope, pickWords(shared, pick, null))}</p>
      </PageHead>
      {set === null ? (
        <ChangeEnded
          act={shared.act}
          pending={shared.pending}
          tone="neutral"
          title={t("switches.inPlace.noneTitle")}
          words={
            <>
              {doubt}
              <p>
                {t(
                  pick.enabled
                    ? "switches.inPlace.noneOn"
                    : isAi(pick.key)
                      ? "switches.inPlace.aiNoneOff"
                      : "switches.inPlace.noneOff",
                )}
              </p>
              {pick.enabled && !isWidest(pick.scope) ? <p>{t("switches.preview.narrowOn")}</p> : null}
            </>
          }
          back={shared.back}
        />
      ) : (
        <ChangeEnded
          act={shared.act}
          pending={shared.pending}
          tone="neutral"
          title={t(pick.enabled ? "switches.inPlace.on" : "switches.inPlace.off")}
          words={
            <>
              {doubt}
              <p>{t("change.inPlace")}</p>
            </>
          }
          facts={[
            {
              label: t("switches.inPlace.since"),
              value: formatDateTime(set.changed_at, { now: shared.now ?? set.changed_at }),
            },
          ]}
          back={shared.back}
          history={HISTORY}
        />
      )}
    </>
  );
}

/** "Activation refusée": paid joins can't be turned on outside `dev` until the partner's evidence is
 * recorded; the API refused before any reason was typed, or at the change (PAID_JOINS_LOCKED, T44). From
 * Stage 2A, an AI workflow likewise until the founder's own yes for production (AI_LOCKED, FQ59). Every
 * attempt at it is refused, so nothing was created or changed. */
function Locked({ pick, ...shared }: Shared & { readonly pick: Pick }) {
  const ai = isAi(pick.key);
  // An AI workflow stays as its switch for Mon Bro has it, off where none is set; paid joins stay off
  // everywhere, as the list says too.
  const now = findSwitch(shared.list, pick)?.enabled ?? false;
  return (
    <>
      <PageHead title={t("switches.locked.title")} titleRef={shared.titleRef}>
        <p>{subject(pick.key, pick.scope, pickWords(shared, pick, null))}</p>
      </PageHead>
      <ChangeEnded
        act={shared.act}
        pending={shared.pending}
        tone="critical"
        title={t("switches.locked.card")}
        words={<p>{t(ai ? "switches.locked.aiBody" : "switches.locked.body")}</p>}
        facts={[
          { label: t("switches.locked.now"), value: stateWord(now) },
          {
            label: t("switches.locked.checks"),
            value: t(ai ? "switches.locked.aiChecksBody" : "switches.locked.checksBody"),
            long: true,
          },
        ]}
        back={shared.back}
      />
    </>
  );
}

/** "Changement enregistré", from the API's answer: what is true now, when, by whom and why; then the
 * opposite change, previewed at once at the same scope, when a switch can undo it. */
function Applied({ state, ...shared }: Shared & { readonly state: Extract<SwitchState, { view: "applied" }> }) {
  const { change, inverse, effectiveAt } = state;
  const { key, enabled, scope } = change;
  const words = scopeWords(shared.places, scope, change.scope_id, change.scope_name, change.scope_zone);
  const ai = isAi(key);
  return (
    <>
      <PageHead title={t("change.doneTitle")} titleRef={shared.titleRef}>
        <p>{subject(key, scope, words)}</p>
      </PageHead>
      <ChangeEnded
        act={shared.act}
        pending={shared.pending}
        tone="confirmed"
        title={t(
          ai
            ? enabled
              ? "switches.done.aiOn"
              : "switches.done.aiOff"
            : enabled
              ? isWidest(scope)
                ? "switches.done.on"
                : "switches.done.onNarrow"
              : "switches.done.off",
        )}
        words={
          <p>
            {t(
              ai
                ? enabled
                  ? "switches.done.aiBodyOn"
                  : "switches.done.aiBodyOff"
                : !enabled
                  ? key === "buying_plans" && !isWidest(scope)
                    ? "switches.done.bodyOffBuyingPlansNarrow"
                    : "switches.done.bodyOff"
                  : isWidest(scope)
                    ? "switches.done.bodyOn"
                    : "switches.preview.narrowOn",
            )}
          </p>
        }
        facts={[
          { label: t("change.log.who"), value: madeBy(change.by, effectiveAt) },
          { label: t("change.why"), value: <span className="kept-text">{change.reason}</span>, long: true },
        ]}
        back={shared.back}
        history={HISTORY}
      >
        {inverse === null || !mayTurn(inverse, shared.environment) ? null : (
          <form action={shared.act}>
            <input type="hidden" name="intent" value="preview" />
            <button
              type="submit"
              name="pick"
              value={pickValue(inverse)}
              className="secondary-button"
              disabled={shared.pending}
            >
              {t("change.log.undo")}
            </button>
          </form>
        )}
      </ChangeEnded>
    </>
  );
}
