// W01's parts, in the order and words of B16 and B21 (handoff 8): one column, no card, one amount on
// sunshine, hairlines in the ladder alone. Each renders only the model's words (src/plan.ts).
import {
  formatAmount,
  formatDateTime,
  formatDay,
  formatDayTime,
  formatFullDateTime,
  formatTime,
  spokenAmount,
} from "@monbro/domain/format";

import { isRunning, takesPeople, type Plan, type PlanStep } from "../../../src/plan.ts";
import { titleWords } from "../../../src/product.ts";
import { t } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";
import { Line, PaidNow } from "../../paid-now.tsx";
import { Money, Said } from "../../said.tsx";
import { ShareButton } from "./share-button.tsx";

function Photo({ photo }: { readonly photo: Plan["photo"] }) {
  if (photo === null) {
    return (
      <div className="price-photo missing">
        <Icon name="photo" />
        <span>{t("plan.photoNone")}</span>
      </div>
    );
  }
  return (
    // A Storage URL the CSP names (src/headers.ts): next/image would fetch it through the site.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="price-photo"
      src={photo.url}
      width={photo.side}
      height={photo.side}
      alt={photo.alt}
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}

export function Product({ plan }: { readonly plan: Plan }) {
  const condition = t(`plan.condition.${plan.condition}`);
  return (
    <div className="told">
      {plan.simulated ? <p className="sub">{t("plan.simulated")}</p> : null}
      <div className="price">
        <Photo photo={plan.photo} />
        <div className="price-words">
          <h1 className="plan-name">{titleWords(plan.title)}</h1>
          {plan.pack === null ? null : <p className="sub">{plan.pack}</p>}
          {plan.photo === null ? null : <p className="sub">{t(`plan.photo.${plan.photo.kind}`)}</p>}
        </div>
      </div>
      <p className="sub">
        {plan.warrantyMonths === null
          ? condition
          : t("plan.facts", { condition, warranty: t("plan.warranty", { months: plan.warrantyMonths }) })}
      </p>
      <p className="sub shop-link">
        <a href={`/boutique/${encodeURIComponent(plan.shop.publicId)}`}>
          {t("plan.place", { shop: plan.shop.name, zone: plan.shop.zone })}
        </a>
      </p>
    </div>
  );
}

const Confirmed = ({ plan: { confirmed: count, places } }: { readonly plan: Plan }) => (
  <p className="strong">
    <Said shown={t("plan.confirmed", { count, places })} spoken={t("plan.confirmedSpoken", { count, places })} />
  </p>
);

/** A sentence with a day and hour, said in full, with its year, for a screen reader (T4). */
const When = ({
  words,
  at,
  now,
}: {
  readonly words: (when: string) => string;
  readonly at: string;
  readonly now: string;
}) => <Said shown={words(formatDayTime(at, { now }))} spoken={words(formatFullDateTime(at))} />;

/** « Encore 3 pour atteindre 12 000 F CFA ». */
function Next({ next }: { readonly next: NonNullable<Plan["next"]> }) {
  const words = (price: string) =>
    next.missing === 1 ? t("plan.nextOne", { price }) : t("plan.nextMany", { count: next.missing, price });
  return <Said shown={words(formatAmount(next.priceXof))} spoken={words(spokenAmount(next.priceXof))} />;
}

/** Why nobody new can take part now, without the cause (T10, A14). */
const closedWords = (closed: NonNullable<Plan["closedToNew"]>): string =>
  t(closed === "full" ? "plan.full" : "plan.stopped");

/** Below it, there's no price at all. A plan that one buyer is enough for ends so with nobody to pay back. */
const Minimum = ({ plan: { minimum: count } }: { readonly plan: Plan }) =>
  count === 1 ? null : <p className="sub">{t("plan.minimum", { count })}</p>;

/** « Le prix est fixé vers 18:10… »: the hour alone, beside the close's day, or with its own day. */
function priceExpected({ priceExpectedAt: at, closesAt, serverTime: now }: Plan): string {
  const sameDay = formatDay(at, { now }) === formatDay(closesAt, { now });
  const time = formatTime(at);
  return sameDay ? t("plan.priceAt", { time }) : t("plan.priceAtDay", { day: formatDay(at, { now }), time });
}

/** Until the decision: the price of the moment, always called provisional (T37), or when it opens. */
export function PriceNow({ plan, priceXof }: { readonly plan: Plan; readonly priceXof: number }) {
  if (plan.state === "scheduled") {
    return (
      <div className="told">
        <p className="strong">
          <When words={(when) => t("plan.opens", { when })} at={plan.opensAt} now={plan.serverTime} />
        </p>
        {plan.closedToNew === null ? null : <p className="sub">{closedWords(plan.closedToNew)}</p>}
      </div>
    );
  }
  const checking = plan.state === "verifying";
  const late = checking && Date.parse(plan.serverTime) > Date.parse(plan.priceExpectedAt);
  return (
    <section className="told">
      {checking ? <p className="strong">{t("plan.checking")}</p> : null}
      <h2 className="strong">{t("plan.price.now")}</h2>
      <p className="price-now">
        <span>
          <Money xof={priceXof} />
        </span>
      </p>
      <Confirmed plan={plan} />
      {checking ? (
        <>
          <p className="sub">{late ? t("plan.checkingLate") : priceExpected(plan)}</p>
          <Minimum plan={plan} />
        </>
      ) : plan.closedToNew !== null ? (
        <p className="sub">{closedWords(plan.closedToNew)}</p>
      ) : plan.next === null ? null : (
        <p className="sub">
          <Next next={plan.next} />
        </p>
      )}
    </section>
  );
}

function bandWords(step: PlanStep, index: number): string {
  const { from, to } = step;
  if (index === 0) {
    if (from < to) return t("plan.bandFirst", { from, to });
    return from === 1 ? t("plan.buyersOne") : t("plan.buyers", { count: from });
  }
  return from === to ? t("plan.bandOne", { from }) : t("plan.band", { from, to });
}

/** « Actuel » only once the plan is open: before, no price is anybody's yet. Nor is one that starts at the
 * plan's minimum, until that many have paid. */
function markWords(step: PlanStep, index: number, { steps, state, confirmed }: Plan): string {
  const reached = state !== "scheduled" && confirmed >= (step.from === 1 ? 0 : step.from);
  return [
    index === 0 ? t("plan.mark.maximum") : null,
    step.current && reached ? t("plan.mark.current") : null,
    index === steps.length - 1 && index > 0 && !step.current ? t("plan.mark.lowest") : null,
  ]
    .filter((word) => word !== null)
    .join(" · ");
}

/** The ladder: which price from how many buyers (T31). Its marks are words, never a colour alone. A
 * list and not a table: at 200 % each line folds in two instead of leaving the page. Its role is said
 * for the browsers that drop an unstyled list's. */
export function Ladder({ plan }: { readonly plan: Plan }) {
  return (
    <ol className="ladder" role="list" aria-label={t("plan.ladder")}>
      {plan.steps.map((step, index) => (
        <li key={step.from}>
          <span>{bandWords(step, index)}</span>
          <strong>
            <Money xof={step.priceXof} />
          </strong>
          <strong className="mark">{markWords(step, index, plan)}</strong>
        </li>
      ))}
    </ol>
  );
}

export function Cost({ plan }: { readonly plan: Plan }) {
  const { kind, leftAtMostXof, feesXof } = plan.payment;
  return (
    <div className="told">
      <dl className="told">
        <PaidNow payment={plan.payment} />
        {kind === "deposit" && leftAtMostXof !== null ? (
          <Line words={t("plan.leftAtMost")}>
            <Money xof={leftAtMostXof} />
          </Line>
        ) : null}
      </dl>
      {/* One price for all leaves no difference. */}
      {kind === "full" && plan.steps.length > 1 ? <p className="sub">{t("plan.price.final.difference")}</p> : null}
      {feesXof === 0 ? null : <p className="sub">{t("plan.feesKept")}</p>}
    </div>
  );
}

export function Pickup({ plan }: { readonly plan: Plan }) {
  const now = plan.serverTime;
  const { address, landmark, from, until } = plan.pickup;
  return (
    <div className="told">
      <p>
        <Said
          shown={t("plan.pickup", { from: formatDay(from, { now }), to: formatDateTime(until, { now }) })}
          spoken={t("plan.pickup", { from: formatFullDateTime(from), to: formatFullDateTime(until) })}
        />
      </p>
      {address === null ? null : <p className="sub">{address}</p>}
      {landmark === null ? null : <p className="sub">{landmark}</p>}
    </div>
  );
}

/** Until when a buyer may leave (spec §11): the close, the shop's own earlier moment, no more, or never. */
function Cancel({ plan }: { readonly plan: Plan }) {
  const { cancelBefore, closesAt, opensAt, serverTime: now } = plan;
  if (Date.parse(cancelBefore) <= Date.parse(opensAt)) return t("plan.cancelNever");
  if (Date.parse(cancelBefore) <= Date.parse(now))
    return t(takesPeople(plan) ? "plan.cancelOverNow" : "plan.cancelOver");
  if (Date.parse(cancelBefore) >= Date.parse(closesAt)) return t("plan.cancel");
  return <When words={(when) => t("plan.cancelBy", { when })} at={cancelBefore} now={now} />;
}

export function Until({ plan }: { readonly plan: Plan }) {
  const now = plan.serverTime;
  return (
    <div className="told">
      <p>
        <When words={(when) => t("plan.until", { when })} at={plan.closesAt} now={now} />
      </p>
      <p className="sub">{priceExpected(plan)}</p>
      <Minimum plan={plan} />
      <p className="sub">
        <Cancel plan={plan} />
      </p>
    </div>
  );
}

/** After the decision (T36, T37): the one page that says « Prix final », or why there is none. */
export function Outcome({ plan }: { readonly plan: Plan }) {
  const back =
    plan.confirmed === 0 ? null : (
      <>
        <p>{t("plan.moneyBack")}</p>
        {/* A place once confirmed keeps its fees, whatever becomes of the plan (spec §13). */}
        {plan.payment.feesXof === 0 ? null : <p className="sub">{t("plan.feesOver")}</p>}
      </>
    );
  if (plan.priceXof !== null && plan.decidedAt !== null) {
    return (
      <section className="told">
        <h2 className="strong">{t("plan.price.final.label")}</h2>
        <p className="price-final">
          <Money xof={plan.priceXof} />
        </p>
        <p className="sub">
          {plan.confirmed === 1 ? t("plan.buyersOne") : t("plan.buyers", { count: plan.confirmed })}
        </p>
        <p className="sub">{t("plan.fixed", { when: formatDateTime(plan.decidedAt, { now: plan.serverTime }) })}</p>
      </section>
    );
  }
  if (plan.state === "unsuccessful") {
    return (
      <section className="told">
        <h2>{t("plan.failed")}</h2>
        <p>
          {plan.confirmed === 0
            ? t("plan.failedNobody")
            : plan.confirmed === 1
              ? t("plan.failedOne", { minimum: plan.minimum })
              : t("plan.failedCount", { count: plan.confirmed, minimum: plan.minimum })}
        </p>
        {back}
      </section>
    );
  }
  return (
    <section className="told">
      <h2>{t("plan.cancelled")}</h2>
      {back}
    </section>
  );
}

export function PlanPage({ plan }: { readonly plan: Plan }) {
  const joins = takesPeople(plan);
  return (
    <main id="contenu" className="page plan">
      <Product plan={plan} />
      {!isRunning(plan.state) || plan.priceXof === null ? (
        <>
          <Outcome plan={plan} />
          {plan.state === "successful" ? <Pickup plan={plan} /> : null}
        </>
      ) : (
        <>
          <PriceNow plan={plan} priceXof={plan.priceXof} />
          <Ladder plan={plan} />
          <Cost plan={plan} />
          {plan.state === "verifying" ? null : <Until plan={plan} />}
          <Pickup plan={plan} />
          {joins ? <p>{t("plan.join", { zone: plan.shop.zone })}</p> : null}
          <ShareButton label={t(joins && plan.next !== null ? "plan.shareLess" : "plan.share")} title={plan.title} />
        </>
      )}
      <p className="sub">
        <Said
          shown={t("plan.refreshed", { when: formatDateTime(plan.serverTime, { now: plan.serverTime }) })}
          spoken={t("plan.refreshed", { when: formatFullDateTime(plan.serverTime) })}
        />
      </p>
    </main>
  );
}
