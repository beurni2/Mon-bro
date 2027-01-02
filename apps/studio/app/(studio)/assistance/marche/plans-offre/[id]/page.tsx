// S06, one Plan d'offre (spec §10 to §13, §19, §33; ux §20; studio §8.5; FQ133, FQ135, FQ140, FQ142; T6, T7,
// T9, T13, T22, T28, T31, T36, T37, T44, T72): the exact product and the shop that sells it; what's wrong with
// it, if anything; its pieces while they can be taken, then its last list and what was decided from it, or its
// cancellation; every price, with the one that holds; what became of the purchases and of the pieces; its terms;
// and what Mon Bro decided there. A price, a date, a place or a close never changes here; an administrator stops new
// places, opens them again or cancels the plan, each on a page of its own (./act.tsx; FQ143), unless they
// work at its shop or have a place in it: then another person decides (FQ150). Counts alone: a person's
// purchase is read from their payment or their case. A plan that answers a Plan d'achat says which, for the roles that
// may open it (ADR-111).
import { formatAmount, formatDateTime } from "@monbro/domain/format";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { buyingPlanHref } from "../../../../../../src/buying-plans.ts";
import { mockCookie, sessionState } from "../../../../../../src/cookies.ts";
import { isPast } from "../../../../../../src/instant.ts";
import {
  actsOf,
  bandWords,
  isBeforeEnd,
  isRunning,
  keptKey,
  moreGoesBack,
  planActHref,
  planHref,
  planListOf,
  planWords,
  piecesWords,
  settlesLate,
  type Plan,
  type PlanClose,
} from "../../../../../../src/plans.ts";
import { cursorIn } from "../../../../../../src/review-reports.ts";
import { allows, financeAlone } from "../../../../../../src/roles.ts";
import { EVERY_SHOP, shopHref } from "../../../../../../src/shops.ts";
import { t } from "../../../../../../src/page-strings.ts";
import { viewerRoles, workIsLate } from "../../../../../../src/viewer.ts";
import { Icon } from "../../../../../icons.tsx";
import { AnotherPerson } from "../../../../another-person.tsx";
import { Facts, Lines, type Fact } from "../../../../facts.tsx";
import { Simulation } from "../../../../finances/simulation.tsx";
import { PageHead } from "../../../../head.tsx";
import { StatusPanel } from "../../../../status.tsx";
import { readPlan } from "./read.tsx";

export const metadata: Metadata = { title: t("plans.page.pageTitle") };

type When = (at: string) => string;
interface PartProps {
  readonly plan: Plan;
  readonly when: When;
}

export default async function PlanPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const session = await sessionState();
  if (session === null) redirect("/connexion");
  const [{ id }, query, mock, roles, workLate] = await Promise.all([
    params,
    searchParams,
    mockCookie(),
    viewerRoles(),
    workIsLate(),
  ]);
  const place = [planListOf(query), cursorIn(query)] as const;
  const read = await readPlan(id, { token: session.access_token, mock, roles, retry: planHref(id, ...place) });
  if (read.plan === null) return read.view;
  const { plan } = read;

  const when: When = (at) => formatDateTime(at, { now: plan.serverTime });
  const trouble = troubleOf(plan, when, workLate);
  const acts = roles === null || allows(roles, "decideStudioCampaign") ? actsOf(plan) : [];
  const shop = t("plans.page.shop", { shop: plan.shop, zone: plan.zone });
  return (
    <>
      <PageHead title={plan.title}>
        <div className="head-line">
          <p className="badge">{planWords(plan)}</p>
          <Simulation on={plan.simulated} />
        </div>
        {allows(roles, "getStudioShop") ? (
          <Link className="link-button" href={shopHref(plan.merchantId, EVERY_SHOP)} prefetch={false}>
            {shop}
          </Link>
        ) : (
          <p>{shop}</p>
        )}
        <p className="secondary">{t("common.refreshed", { time: when(plan.serverTime) })}</p>
      </PageHead>
      <div className={trouble === null && acts.length === 0 ? "stack" : "record"}>
        {/* What's wrong comes first, also where it stands under the head (below 1024 points). */}
        {trouble === null && acts.length === 0 ? null : (
          <div className="record-actions stack">
            {trouble}
            {acts.length === 0 ? null : plan.yourPart !== null ? (
              <AnotherPerson to="plan" part={plan.yourPart} />
            ) : (
              <section className="stack" aria-labelledby="actions-title">
                <h2 id="actions-title">{t("review.actions")}</h2>
                <ul className="action-list">
                  {acts.map((act) => (
                    <li key={act}>
                      <Link className="action-link" href={planActHref(plan.id, act, ...place)} prefetch={false}>
                        {t(`plans.acts.${act}.title`)}
                        <Icon name="chevron" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
        <div className="record-main">
          <Standing plan={plan} when={when} />
          <Prices plan={plan} />
          <Pickups plan={plan} cases={roles === null || !financeAlone(roles)} />
          <Stock plan={plan} />
          <Terms plan={plan} when={when} wanted={roles === null || allows(roles, "getStudioBuyingPlan")} />
        </div>
        <Decisions plan={plan} when={when} />
      </div>
    </>
  );
}

/** What someone should look at: a result awaited too long; why nobody new can take part; or, once the plan has
 * ended, buyers still to deal with, and pieces the shop lacks for the buyers still to come. With `workLate`,
 * « Travail automatique » says what waits, that Mon Bro tries again and when to tell someone: its link stands alone. */
function troubleOf(plan: Plan, when: When, workLate: boolean): ReactNode {
  const { late, resultExpectedAt, stops, state, confirmed, stock } = plan;
  const next = workLate ? (
    <Link className="link-button" href="/reglages/ia/service" prefetch={false}>
      {t("service.line.link")}
    </Link>
  ) : (
    <p>{t("plans.page.lateTell")}</p>
  );
  if (late) {
    // The decision never waits for the partner past its ten minutes (FQ142): ours is the one that didn't come.
    return (
      <StatusPanel tone="critical" title={t("plans.page.lateTitle")} titleId="trouble-title">
        <p>{t("plans.page.lateSince", { when: when(resultExpectedAt) })}</p>
        {next}
      </StatusPanel>
    );
  }
  if (isBeforeEnd(state)) {
    return stops.length === 0 ? null : (
      <StatusPanel
        tone={stops.includes("units_missing") ? "critical" : "neutral"}
        title={t("plans.stopsTitle")}
        titleId="trouble-title"
      >
        {stops.map((stop) => (
          <p key={stop}>{t(`plans.stop.${stop}`)}</p>
        ))}
        {confirmed === 0 ? null : <p className="secondary">{t(keptKey(plan))}</p>}
      </StatusPanel>
    );
  }
  const waiting = settlesLate(plan);
  return !waiting && stock.short === 0 ? null : (
    <>
      {waiting ? (
        <StatusPanel tone="critical" title={t("plans.page.unsettledTitle")} titleId="unsettled-title">
          <p>
            {plan.unsettled === 1
              ? t("plans.page.unsettledOne")
              : t("plans.page.unsettledMany", { n: String(plan.unsettled) })}
          </p>
          {next}
        </StatusPanel>
      ) : null}
      {stock.short === 0 ? null : (
        <StatusPanel tone="critical" title={t("plans.page.shortTitle")} titleId="trouble-title">
          <p>{t("plans.page.short")}</p>
        </StatusPanel>
      )}
    </>
  );
}

const fact = (label: string, n: number): Fact => ({ label, value: String(n), figure: true });
/** What goes back to the buyers of a plan that failed or was cancelled; nothing when nobody had paid. */
const back = ({ backXof }: Plan): Fact | null =>
  backXof === null || backXof === 0
    ? null
    : { label: t("plans.page.back"), value: formatAmount(backXof), figure: true };
/** Beside that sum: a payment that comes later, or came with another sum, goes back too. */
const BackToo = ({ plan }: { readonly plan: Plan }) =>
  back(plan) !== null && moreGoesBack(plan) ? <p className="secondary">{t("plans.page.backToo")}</p> : null;
/** The pieces on the last list that didn't count, by reason. */
const others = ({ notCounted }: PlanClose): Fact | null =>
  notCounted.length === 0
    ? null
    : {
        label: t("plans.page.notCounted"),
        value: (
          <Lines
            lines={notCounted.map(({ reason, places }) =>
              t("plans.page.ofReason", { reason: t(`plans.placeEnd.${reason}`), n: String(places) }),
            )}
          />
        ),
        figure: true,
      };
/** A count worth a line only when there's one. */
const some = (label: string, n: number): Fact | null => (n === 0 ? null : fact(label, n));
/** The pieces given up at the last moment, once the price had fallen with them (T28). */
const leftLate = (plan: Plan): Fact | null => some(t("plans.page.leftLate"), plan.leftLate);
/** The buyers its end hasn't reached yet; once that's late, they're said with what's wrong. */
const settling = (plan: Plan): Fact | null =>
  settlesLate(plan) ? null : some(t("plans.page.unsettled"), plan.unsettled);

function Part({ id, title, children }: { readonly id: string; readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="stack" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

/** What was published, which nothing changes since (T31, T72): but what only counts while the plan goes on, and the
 * Plans d'achat it answers. `wanted`: the reader may open those. */
function Terms({ plan, when, wanted }: PartProps & { readonly wanted: boolean }) {
  const { pack, condition, warrantyMonths, payment, publishedAt, opensAt, cancelBefore, closesAt, pickup } = plan;
  const { state, cancelled, minimum, maxEach } = plan;
  const kind = t(`plans.page.${condition}`);
  return (
    <Part id="terms" title={t("plans.page.planTitle")}>
      <Facts
        facts={[
          !wanted || plan.answers.length === 0
            ? null
            : {
                label: t(plan.answers.length === 1 ? "plans.page.answers" : "plans.page.answersMany"),
                value: plan.answers.map(({ id, title }) => (
                  <span key={id} className="block">
                    <Link className="link-button" href={buyingPlanHref(id)} prefetch={false}>
                      {title}
                    </Link>
                  </span>
                )),
              },
          pack === null ? null : { label: t("plans.page.pack"), value: pack },
          {
            label: t("plans.page.condition"),
            value:
              warrantyMonths === 0
                ? kind
                : t("plans.page.warranty", { condition: kind, months: String(warrantyMonths) }),
          },
          publishedAt === opensAt ? null : { label: t("plans.page.published"), value: when(publishedAt) },
          cancelled !== null && !isPast(opensAt, cancelled.at)
            ? null
            : { label: t("plans.page.opens"), value: when(opensAt) },
          {
            // Cancelled before it, that end never came.
            label: t(cancelled === null || plan.close !== null ? "plans.page.closes" : "plans.page.closesExpected"),
            value: when(closesAt),
          },
          // One each, or no minimum: nothing to say of it (ADR-095).
          minimum === 1 ? null : { label: t("plans.page.minimum"), value: piecesWords(minimum), figure: true },
          maxEach === 1 ? null : { label: t("plans.page.maxEach"), value: piecesWords(maxEach), figure: true },
          {
            label: t("plans.page.payment"),
            value: (
              <Lines
                lines={[
                  t(`plans.page.${payment.kind}${maxEach === 1 ? "" : "Each"}`, {
                    amount: formatAmount(payment.nowXof),
                  }),
                  ...(payment.feesXof === 0
                    ? []
                    : [
                        t(maxEach === 1 ? "plans.page.fees" : "plans.page.feesOnce", {
                          amount: formatAmount(payment.feesXof),
                        }),
                      ]),
                ]}
              />
            ),
            figure: true,
          },
          isBeforeEnd(state)
            ? {
                label: t("plans.page.cancelBefore"),
                value:
                  cancelBefore === closesAt
                    ? t("plans.page.cancelUntilEnd")
                    : t("plans.page.until", { when: when(cancelBefore) }),
              }
            : null,
          isRunning(state) || state === "successful"
            ? {
                label: t("plans.page.pickup"),
                value: t("plans.page.pickupDates", { from: when(pickup.from), until: when(pickup.until) }),
              }
            : null,
        ]}
      />
    </Part>
  );
}

/** Its pieces while they can be taken; from the end, its last list; or its cancellation, with that list when the plan
 * had closed. */
function Standing({ plan, when }: PartProps) {
  const { close } = plan;
  if (plan.cancelled !== null) {
    return (
      <Part id="cancelled" title={t("plans.page.cancelledTitle")}>
        <Facts
          facts={[
            { label: t("plans.page.cancelledAt"), value: when(plan.cancelled.at) },
            { label: t("plans.page.cancelledBy"), value: t(`plans.page.by.${plan.cancelled.by}`) },
            close === null ? null : fact(t("plans.page.listed"), close.listed),
            fact(t("plans.page.paid"), plan.confirmed),
            close === null ? null : others(close),
            leftLate(plan),
            back(plan),
            settling(plan),
          ]}
        />
        <BackToo plan={plan} />
      </Part>
    );
  }
  if (close !== null) return <End plan={plan} close={close} when={when} />;
  return (
    <Part id="pieces" title={t("plans.page.piecesTitle")}>
      <Facts
        facts={[
          fact(t("plans.page.confirmed"), plan.confirmed),
          fact(t("plans.page.beingPaid"), plan.beingPaid),
          fact(t("plans.page.free"), plan.free),
          fact(t("plans.page.places"), plan.places),
          leftLate(plan),
        ]}
      />
    </Part>
  );
}

/** The pieces on the list at the last instant, and what became of each; the decision, once and for good (T36). */
function End({ plan, close, when }: PartProps & { readonly close: PlanClose }) {
  const { confirmed, finalXof, late, resultExpectedAt } = plan;
  const { decidedAt, listed, toCheck } = close;
  return (
    <Part id="end" title={t("plans.page.endTitle")}>
      <Facts
        facts={[
          // Late, the hour is said with what's wrong.
          decidedAt !== null
            ? { label: t("plans.page.decided"), value: when(decidedAt) }
            : late
              ? null
              : { label: t("plans.page.expected"), value: when(resultExpectedAt) },
          finalXof === null
            ? null
            : { label: t("plans.price.final.label"), value: formatAmount(finalXof), figure: true },
          fact(t("plans.page.listed"), listed),
          fact(t(decidedAt === null ? "plans.page.confirmed" : "plans.page.counted"), confirmed),
          some(t("plans.page.toCheck"), toCheck),
          others(close),
          leftLate(plan),
          back(plan),
          settling(plan),
        ]}
      />
      <BackToo plan={plan} />
      {finalXof === null ? null : <p className="secondary">{t("plans.page.fixed")}</p>}
    </Part>
  );
}

/** Every price, with the one that holds now, provisional until the decision (T28, T37). */
function Prices({ plan }: { readonly plan: Plan }) {
  return (
    <Part id="prices" title={t("plans.page.pricesTitle")}>
      <table className="datatable worklist" aria-labelledby="prices-title">
        <thead>
          <tr>
            <th scope="col">{t("plans.page.colPieces")}</th>
            <th scope="col">{t("plans.page.colPrice")}</th>
          </tr>
        </thead>
        <tbody>
          {plan.prices.map((one) => (
            <tr key={one.from}>
              <th scope="row" className="figure">
                {bandWords(one)}
              </th>
              <td className="figure" data-label={t("plans.page.colPrice")}>
                {formatAmount(one.priceXof)}
                {one.current ? (
                  <span className="cell-line strong">
                    {t(plan.finalXof === null ? "plans.page.now" : "plans.price.final.label")}
                  </span>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Part>
  );
}

/** What became of the purchases of a plan that succeeded, one for each buyer (said where they may have taken several
 * pieces, so that these figures are never taken for pieces); those someone must look at are in Dossiers, where finance
 * reads only the cases about money (`cases`: whether the reader finds them there). */
function Pickups({ plan: { pickups, maxEach }, cases }: { readonly plan: Plan; readonly cases: boolean }) {
  if (pickups === null) return null;
  const { toHandOver, handedOver, late, onHold, notSupplied, ended } = pickups;
  return (
    <Part id="pickups" title={t("plans.page.pickupsTitle")}>
      {maxEach === 1 ? null : <p className="secondary">{t("plans.page.pickupsWhat")}</p>}
      <Facts
        facts={[
          {
            label: t("plans.page.toHandOver"),
            value: (
              <Lines
                lines={[
                  String(toHandOver),
                  ...(late === 0 ? [] : [t("plans.page.late", { n: String(late) })]),
                  ...(onHold === 0 ? [] : [t("plans.page.onHold", { n: String(onHold) })]),
                ]}
              />
            ),
            figure: true,
          },
          fact(t("plans.page.handedOver"), handedOver),
          some(t("plans.page.notSupplied"), notSupplied),
          some(t("plans.page.ended"), ended),
        ]}
      />
      {!cases || late + onHold + notSupplied === 0 ? null : (
        <Link className="link-button" href="/assistance/dossiers" prefetch={false}>
          {t("plans.page.cases")}
        </Link>
      )}
    </Part>
  );
}

function Stock({ plan }: { readonly plan: Plan }) {
  const { stock } = plan;
  return (
    <Part id="stock" title={t("plans.page.stockTitle")}>
      <Facts
        facts={[
          some(t("plans.page.kept"), stock.kept),
          some(t("plans.page.sold"), stock.sold),
          some(t("plans.page.givenBack"), stock.givenBack),
          some(t("plans.page.missing"), stock.short),
        ]}
      />
    </Part>
  );
}

/** What Mon Bro decided on this plan, the last first, each with its reason. */
function Decisions({ plan: { decisions }, when }: PartProps) {
  return decisions.length === 0 ? null : (
    <div className="record-history">
      <section className="card stack" aria-labelledby="decisions-title">
        <h2 id="decisions-title">{t("plans.page.decisionsTitle")}</h2>
        <ol className="history">
          {decisions.map(({ act, reason, by, at }, index) => (
            // Two decisions may be recorded at one instant: their order is the key.
            <li key={index}>
              <div className="history-head">
                <h3>{t(`plans.act.${act}`)}</h3>
                <p className="secondary">
                  {`${by === "" ? t("payments.page.byTeam") : t("payments.page.by", { name: by })} · ${when(at)}`}
                </p>
              </div>
              <p className="kept-text note">{reason}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
