// One Plan d'achat, read for its two pages (S05; spec §7, §19; studio §8.4, §8.5; ADR-116, FQ186; T6, T7, T9, T12, T13):
// under « Activité du marché », to read, and under « Signalements », to decide. Written once: what everyone sees of it,
// with the way to its public page unless it was removed; the account behind it by its masked reference; the offers that
// answer it, each opening its own page (S06); its reports, never who sent them; and what was decided before. Nobody who
// joined is named, nor where anyone collects: counts alone.
// A session the API no longer takes (401) is signed out at /deconnexion; a role it refuses gets the refused state; a
// plan it doesn't show, or an id Studio wouldn't send, is missing.
import { formatAmount } from "@monbro/domain/format";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { call, type BuyingPlanBody } from "../../../src/api.ts";
import {
  buyingPlanHref,
  createdWords,
  pickBuyingPlan,
  planOutcomeWords,
  publicPlan,
  type BuyingPlan,
  type PlanDecision,
} from "../../../src/buying-plans.ts";
import { siteUrl } from "../../../src/config.ts";
import { conditionWords } from "../../../src/intents.ts";
import { isBeforeEnd, planHref } from "../../../src/plans.ts";
import { idOf } from "../../../src/reading.ts";
import { reasonWords } from "../../../src/review-reports.ts";
import type { StudioRole } from "../../../src/roles.ts";
import { t } from "../../../src/page-strings.ts";
import { Facts } from "../facts.tsx";
import { PageHead } from "../head.tsx";
import { Refused } from "../refused.tsx";
import { StatusPanel } from "../status.tsx";
import { PlansTable, type When } from "./plans-table.tsx";

type Read = { readonly plan: BuyingPlan } | { readonly plan: null; readonly view: ReactNode };

export async function readBuyingPlan(
  id: string,
  {
    token,
    mock,
    roles,
    retry,
  }: {
    readonly token: string;
    readonly mock: string | undefined;
    readonly roles: readonly StudioRole[] | null;
    /** The page that reads it, to try again. */
    readonly retry: string;
  },
): Promise<Read> {
  const planId = idOf(id);
  const result =
    planId === null
      ? null
      : await call<BuyingPlanBody>("getStudioBuyingPlan", {
          method: "get",
          path: `/v1/studio/buying-plans/${encodeURIComponent(planId)}`,
          token,
          mock,
        });
  const refusal = result !== null && !result.ok && result.kind === "error" ? result.error : null;
  if (refusal?.code === "UNAUTHENTICATED") redirect("/deconnexion?motif=session");
  if (refusal?.code === "FORBIDDEN") {
    const view = (
      <>
        <PageHead title={t("refused.title")} />
        <Refused operation="getStudioBuyingPlan" scope="page" roles={roles} reference={refusal.request_id} />
      </>
    );
    return { plan: null, view };
  }
  if (result === null || refusal?.code === "NOT_FOUND") {
    const view = (
      <PageHead title={t("buyingPlans.page.notFoundTitle")}>
        <p>{t("buyingPlans.page.notFound")}</p>
      </PageHead>
    );
    return { plan: null, view };
  }
  const plan = result.ok ? pickBuyingPlan(result.data) : null;
  // An answer for another plan than the one asked for is no answer.
  if (plan !== null && plan.id === planId) return { plan };
  const view = (
    <>
      <PageHead title={t("buyingPlans.page.pageTitle")} />
      <StatusPanel tone="critical" title={t("buyingPlans.page.unavailableTitle")} role="alert">
        {refusal === null ? (
          <p>{t("common.unavailable")}</p>
        ) : (
          <>
            <p>{t("common.refusedRequest")}</p>
            <p className="secondary">{t("common.reference", { reference: refusal.request_id })}</p>
          </>
        )}
        <p className="secondary">{t("common.help")}</p>
        <Link className="link-button" href={retry} prefetch={false}>
          {t("common.retry")}
        </Link>
      </StatusPanel>
    </>
  );
  return { plan: null, view };
}

interface PartProps {
  readonly plan: BuyingPlan;
  readonly when: When;
}

/** What everyone sees of it, in its public page's order, and the account behind it (T13). */
export function Wanted({ plan, when }: PartProps) {
  const { state, brand, pack, details, endedAt } = plan;
  const open = publicPlan(siteUrl(), plan);
  return (
    <section className="stack" aria-labelledby="plan-title">
      <h2 id="plan-title">{t("buyingPlans.page.planTitle")}</h2>
      <p>{createdWords(plan)}</p>
      <Facts
        facts={[
          { label: t("buyingPlans.page.condition"), value: conditionWords(plan.condition) },
          brand === null ? null : { label: t("buyingPlans.page.brand"), value: brand },
          pack === null ? null : { label: t("buyingPlans.page.pack"), value: pack },
          ...details.map(({ label, words }) => ({ label, value: words })),
          { label: t("buyingPlans.page.price"), value: formatAmount(plan.desiredXof), figure: true },
          { label: t("buyingPlans.page.interested"), value: String(plan.interested), figure: true },
          { label: t("buyingPlans.page.zones"), value: plan.zones.join(" · ") },
          { label: t("buyingPlans.page.started"), value: when(plan.startedAt) },
          {
            label: t(
              state === "open"
                ? "buyingPlans.page.ends"
                : state === "closed"
                  ? "buyingPlans.page.closedAt"
                  : "buyingPlans.page.removedAt",
            ),
            value: when(endedAt ?? plan.endsAt),
          },
          { label: t("buyingPlans.page.account"), value: <span className="reference">{plan.account}</span> },
        ]}
      />
      {state === "open" && !plan.takesMembers ? <p className="secondary">{t("buyingPlans.page.nobody")}</p> : null}
      {open === null ? null : (
        <a className="link-button" href={open} target="_blank" rel="noopener noreferrer">
          <span>
            {t("buyingPlans.page.openPublic")}
            <span className="visually-hidden"> {t("verification.dossier.newWindow")}</span>
          </span>
        </a>
      )}
    </section>
  );
}

/** The most offers beside a decision, which a phone shows after them. */
const BESIDE = 5;

/** The Plans d'offre that answer it, ended ones included, the last answered first; beside its decision (`some`), a few
 * of them, those that still take buyers first, and the way to its page, which has them all. */
export function Offers({ plan, when, some = false }: PartProps & { readonly some?: boolean }) {
  const { id, offers } = plan;
  const going = (still: boolean) => offers.filter(({ state }) => isBeforeEnd(state) === still);
  return (
    <section className="stack" aria-labelledby="offers-title">
      <h2 id="offers-title">{t("buyingPlans.page.offersTitle")}</h2>
      {offers.length === 0 ? (
        <p>{t("buyingPlans.page.noOffers")}</p>
      ) : (
        <PlansTable
          plans={some ? [...going(true), ...going(false)].slice(0, BESIDE) : offers}
          caption={t("buyingPlans.page.offersTitle")}
          when={when}
          hrefOf={(offer) => planHref(offer)}
        />
      )}
      {some && offers.length > BESIDE ? (
        <Link className="link-button" href={buyingPlanHref(id)} prefetch={false}>
          {t("buyingPlans.page.everyOffer", { count: offers.length })}
        </Link>
      ) : null}
    </section>
  );
}

/** Each report: why, what was added, when. Never who (T9). */
export function Reports({ plan, when }: PartProps) {
  return (
    <section className="stack" aria-labelledby="reports-title">
      <h2 id="reports-title">{t("buyingPlans.page.reportsTitle")}</h2>
      <ul className="history">
        {plan.reports.map(({ id, state, reason, note, receivedAt }) => (
          <li key={id}>
            <div className="history-head">
              <h3>{reasonWords(reason)}</h3>
              <p className="secondary">
                {t(state === "open" ? "buyingPlans.page.received" : "buyingPlans.page.settled", {
                  when: when(receivedAt),
                })}
              </p>
            </div>
            {note === null ? null : <p className="kept-text">{note}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Who decided, and when. */
export const decidedLine = ({ by, decidedAt }: PlanDecision, when: When): string =>
  t("buyingPlans.page.decidedBy", { who: by === "" ? t("buyingPlans.page.team") : by, when: when(decidedAt) });

/** The decisions before the one that stands, or every one while a report waits; nothing without any. */
export function Earlier({ plan, when }: PartProps) {
  const earlier = plan.openReports === 0 ? plan.decisions.slice(1) : plan.decisions;
  return earlier.length === 0 ? null : (
    <section className="stack" aria-labelledby="earlier-title">
      <h2 id="earlier-title">{t("buyingPlans.page.earlierTitle")}</h2>
      <ul className="history">
        {earlier.map((decision, index) => (
          // Two may be the same words: the last first is the key.
          <li key={index}>
            <div className="history-head">
              <h3>{planOutcomeWords(decision.outcome)}</h3>
              <p className="secondary">{decidedLine(decision, when)}</p>
            </div>
            <p className="kept-text">{decision.reason}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
