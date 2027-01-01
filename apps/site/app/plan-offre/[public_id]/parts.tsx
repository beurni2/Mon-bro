// W01's parts (the founder's redesign of 29 December 2026; spec §10 to §13): the product, then the price in
// large with what it can become, how many pieces are reserved, each price and from how many, and its two dates; the
// rest is in « Les conditions du plan ». The words are the app's own page's (B16). Each part renders only the
// model's words (src/plan.ts).
import type { ReactNode } from "react";

import {
  formatAmount,
  formatAmountShort,
  formatDateTime,
  formatDay,
  formatFullDateTime,
  formatTime,
  spokenAmount,
} from "@monbro/domain/format";

import { endedKey, isRunning, planPrice, takesPeople, type Plan, type PlanStep } from "../../../src/plan.ts";
import { titleWords } from "../../../src/product.ts";
import { shortDays, shortDayTime } from "../../../src/short-date.ts";
import { t } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";
import { PictureWords, ProductPicture } from "../../product-picture.tsx";
import { PlanPrice } from "../../plan-price.tsx";
import { Price, Said } from "../../said.tsx";
import { ShareButton } from "./share-button.tsx";

/** The product's one to five photos (ADR-084), the main one first: one fills the page's width, several slide
 * beside each other under a finger, without a script. A similar product's photo says so (T71), once when they all are. */
function Photos({ photos }: { readonly photos: Plan["photos"] }) {
  const [main] = photos;
  if (main === undefined) return <ProductPicture photo={null} />;
  const same = photos.every(({ kind }) => kind === main.kind);
  return (
    <div className="told">
      {photos.length === 1 ? (
        <ProductPicture photo={main} first />
      ) : (
        // A list that slides is reached by the keyboard too (WCAG 2.1.1).
        <ul className="plan-photos" role="list" aria-label={t("plan.photos")} tabIndex={0}>
          {photos.map((photo, index) => (
            <li key={photo.url}>
              <ProductPicture photo={photo} first={index === 0} />
              {/* Every slide keeps a line for it, so that their photos stay as tall as each other. */}
              {same ? null : photo.kind === "representative" ? (
                <PictureWords photo={photo} />
              ) : (
                <p className="sub" aria-hidden="true">
                  {"\u00A0"}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {same ? <PictureWords photo={main} /> : null}
    </div>
  );
}

export function Product({ plan }: { readonly plan: Plan }) {
  const facts = [
    t(`plan.condition.${plan.condition}`),
    ...(plan.warrantyMonths === null ? [] : [t("plan.warranty", { months: plan.warrantyMonths })]),
    // Once it's over, nobody takes any more.
    ...(plan.maxEach === null || !isRunning(plan.state) ? [] : [t("plan.maxEach", { count: plan.maxEach })]),
  ];
  return (
    <div className="told">
      {plan.simulated ? <p className="sub">{t("plan.simulated")}</p> : null}
      <Photos photos={plan.photos} />
      <h1 className="plan-name">{titleWords(plan.title)}</h1>
      {plan.pack === null ? null : <p>{plan.pack}</p>}
      <p className="shop-link">
        <a href={`/boutique/${encodeURIComponent(plan.shop.publicId)}`}>
          {t("plan.place", { shop: plan.shop.name, zone: plan.shop.zone })}
        </a>
      </p>
      <p className="sub">{facts.join(" · ")}</p>
    </div>
  );
}

/** Why nobody new can take part now, without the cause (T10, A14), or that the last payments are checked. */
function State({ plan }: { readonly plan: Plan }) {
  if (plan.state === "verifying") {
    const late = Date.parse(plan.serverTime) > Date.parse(plan.priceExpectedAt);
    return (
      <div className="told">
        <h2 className="strong">{t("plan.verifying.title")}</h2>
        <p className="sub">{late ? t("plan.checkingLate") : priceExpected(plan)}</p>
      </div>
    );
  }
  return (
    <>
      {plan.state === "scheduled" ? (
        <p className="strong">
          <When words="plan.opens" at={plan.opensAt} />
        </p>
      ) : null}
      {plan.closedToNew === null ? null : (
        <div className="told">
          <p className="strong">{t(plan.closedToNew === "full" ? "plan.full.title" : "plan.stopped")}</p>
          {plan.closedToNew === "full" ? <p className="sub">{t("plan.full.body")}</p> : null}
        </div>
      )}
    </>
  );
}

/** « Fin le 4 déc. à 18 h », said in full, with its weekday and its year, for a screen reader (T4). */
const When = ({ words, at }: { readonly words: "plan.opens" | "plan.ends"; readonly at: string }) => (
  <Said shown={t(words, { when: shortDayTime(at) })} spoken={t(words, { when: formatFullDateTime(at) })} />
);

/** « Le prix est fixé vers 18:10… »: the hour alone, beside the close's day, or with its own day. */
function priceExpected({ priceExpectedAt: at, closesAt, serverTime: now }: Plan): string {
  const sameDay = formatDay(at, { now }) === formatDay(closesAt, { now });
  const when = formatTime(at);
  return sameDay ? t("plan.result", { when }) : t("plan.resultOn", { day: formatDay(at, { now }), when });
}

/** « Encore 3 pièces pour débloquer le plan. », for a plan that has a minimum (ADR-095), then for the next price (T31), only while somebody can still
 * join; and the best price once it's there. */
function StillNeeded({ plan }: { readonly plan: Plan }) {
  // Without a minimum, the first piece unlocks nothing (ADR-095).
  const missing = plan.minimum === 1 ? 0 : plan.minimum - plan.confirmed;
  if (!takesPeople(plan) && (missing > 0 || plan.next !== null)) return null;
  if (missing > 0)
    return <p className="sub">{t(missing === 1 ? "plan.unlockOne" : "plan.unlock", { count: missing })}</p>;
  if (plan.next === null) return plan.steps.length === 1 ? null : <p className="sub">{t("plan.best")}</p>;
  const { missing: count, priceXof } = plan.next;
  const words = (amount: string) => t(count === 1 ? "plan.nextOne" : "plan.next", { count, amount });
  return (
    <p className="sub">
      <Said shown={words(formatAmountShort(priceXof))} spoken={words(spokenAmount(priceXof))} />
    </p>
  );
}

/** How many pieces are reserved out of the plan's, and how many it still misses. The bar adds nothing to the words. */
function Count({ plan }: { readonly plan: Plan }) {
  const { confirmed: count, places, minimum } = plan;
  return (
    <section className="told">
      <p>
        <span aria-hidden="true">
          <strong>{t("plan.count", { count, places })}</strong> {t("plan.countWhat")}
        </span>
        <span className="visually-hidden">
          {t(count <= 1 ? "plan.countOneSpoken" : "plan.countSpoken", { count, places })}
        </span>
      </p>
      <progress className="plan-bar" value={count} max={places} aria-hidden="true" />
      {plan.state === "open" ? <StillNeeded plan={plan} /> : null}
      {count >= minimum && minimum > 1 ? (
        <p className="reached">
          <Icon name="check" />
          {t("plan.reached")}
        </p>
      ) : null}
    </section>
  );
}

function bandWords({ from, to }: PlanStep): ReactNode {
  if (from === to) return from === 1 ? t("plan.piecesOne") : t("plan.pieces", { count: from });
  return <Said shown={t("plan.tierRange", { from, to })} spoken={t("plan.tierSpoken", { from, to })} />;
}

/** The prices of a piece, to the plan's last one (T31; ADR-085, ADR-095). « Prix actuel » only once the first is
 * reserved, or as many as its minimum, since before no price is anybody's yet; « Meilleur prix » on the last one; both when the price is there. */
export function Ladder({ plan }: { readonly plan: Plan }) {
  const { state, confirmed, minimum, steps } = plan;
  const counts = state !== "scheduled" && confirmed >= minimum;
  return (
    <section className="told">
      <h2>{t("plan.tiersTitle")}</h2>
      <ol className="ladder" role="list">
        {steps.map((step, index) => {
          const [current, best] = [counts && step.current, index === steps.length - 1];
          const marks = [...(current ? [t("plan.marks.current")] : []), ...(best ? [t("plan.marks.best")] : [])];
          return (
            <li key={step.from} className={best ? "best" : current ? "current" : undefined}>
              <span>
                {marks.length === 0 ? bandWords(step) : <strong>{bandWords(step)}</strong>}
                {marks.length === 0 ? null : <span className="mark sub">{marks.join(" · ")}</span>}
              </span>
              <strong>
                <Price xof={step.priceXof} />
              </strong>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** « Fin le 4 déc. à 18 h » and « Retrait du 5 au 11 déc. », beside each other where they fit. */
function Dates({ plan }: { readonly plan: Plan }) {
  const { from, until } = plan.pickup;
  // Said without its hour, a collection that ends at midnight ends on the day before.
  const days = shortDays(from, new Date(Date.parse(until) - 1).toISOString());
  const pickup = typeof days === "string" ? t("plan.pickupDay", { day: days }) : t("plan.pickup", days);
  return (
    <ul className="dates" role="list">
      {plan.state === "verifying" ? null : (
        <li>
          <Icon name="clock" />
          <span>
            <When words="plan.ends" at={plan.closesAt} />
          </span>
        </li>
      )}
      <li>
        <Icon name="bag" />
        <span>
          <Said
            shown={pickup}
            spoken={t("plan.pickup", { from: formatFullDateTime(from), until: formatFullDateTime(until) })}
          />
        </span>
      </li>
    </ul>
  );
}

/** The days of collection in full, with their last hour (T4): two days, or one alone. */
function pickupWords(
  { pickup, serverTime: now }: Plan,
  both: "plan.pickup" | "plan.terms.balance.when",
  one: "plan.pickupDayUntil" | "plan.terms.balance.whenDay",
): string {
  const [from, until] = [formatDay(pickup.from, { now }), formatDay(pickup.until, { now })];
  return from === until
    ? t(one, { day: from, time: formatTime(pickup.until) })
    : t(both, { from, until: formatDateTime(pickup.until, { now }) });
}

/** An amount of the plan's, which is one piece's: « 2 500 F CFA par pièce » where a buyer may take several. */
const perPiece = ({ maxEach }: Plan, amount: string): string =>
  maxEach === null ? amount : t("plan.each", { amount });

/** What is paid online now, the same for everyone (T28, T32): « Acompte : 2 500 F CFA ». The fees are paid once,
 * whatever the pieces. A plan paid in full takes its first price even once the price is below it: beside that price
 * struck out, it says what becomes of the difference. */
function PaidNow({ plan }: { readonly plan: Plan }) {
  const { kind, nowXof, feesXof } = plan.payment;
  const words = (piece: string, fees: string) => {
    const paid = perPiece(plan, piece);
    return t(`plan.upfront.${kind}`, { amount: feesXof === 0 ? paid : t("plan.withFees", { paid, fees }) });
  };
  return (
    <>
      <p className="paid-now">
        <Said
          shown={words(formatAmount(nowXof), formatAmount(feesXof))}
          spoken={words(spokenAmount(nowXof), spokenAmount(feesXof))}
        />
      </p>
      {kind === "full" && nowXof > (planPrice(plan)?.xof ?? nowXof) ? <p>{t("plan.difference")}</p> : null}
    </>
  );
}

/** What comes back to a buyer: all of it, or all but the fees of a place once confirmed (spec §13). */
const backWords = ({ payment }: Plan): string => t(`plan.terms.back.${payment.feesXof === 0 ? "paid" : "product"}`);

/** Until when a buyer may leave (spec §11): the close, the shop's own earlier moment, no more, or never. */
function cancelWords(plan: Plan): string {
  const { cancelBefore, closesAt, opensAt, serverTime: now } = plan;
  if (Date.parse(cancelBefore) <= Date.parse(opensAt)) return t("plan.cancelNever");
  if (Date.parse(cancelBefore) <= Date.parse(now))
    return t(takesPeople(plan) ? "plan.cancelOverNow" : "plan.cancelOver");
  if (Date.parse(cancelBefore) >= Date.parse(closesAt)) return `${t("plan.cancel")} ${backWords(plan)}`;
  return `${t("plan.cancelBy", { when: formatDateTime(cancelBefore, { now }) })} ${backWords(plan)}`;
}

const Term = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => (
  <div>
    <dt>{title}</dt>
    <dd>{children}</dd>
  </div>
);

/** One sentence with one amount, in full by eye and by ear. */
const Amount = ({ words, xof }: { readonly words: (amount: string) => string; readonly xof: number }) => (
  <Said shown={words(formatAmount(xof))} spoken={words(spokenAmount(xof))} />
);

/** Where the plan is collected: the address it was published with, or its shop's new one first when that changed (FQ176). */
function Address({ pickup, className }: { readonly pickup: Plan["pickup"]; readonly className?: string }) {
  const { address, landmark, movedTo } = pickup;
  const lines =
    movedTo === null
      ? [address, landmark]
      : [
          t("plan.address.now", { address: movedTo.address }),
          movedTo.landmark,
          address === null ? null : t("plan.address.before", { address }),
        ];
  return lines.map((line, index) =>
    line === null ? null : (
      <p key={index} className={className}>
        {line}
      </p>
    ),
  );
}

/** « Les conditions du plan », whole, with their full dates and amounts: the browser's own disclosure, so that they
 * open without a script. Once nobody can join, nothing speaks of paying or of leaving (T35). */
export function Terms({ plan }: { readonly plan: Plan }) {
  const { kind, nowXof, feesXof, totalXof, leftAtMostXof } = plan.payment;
  const over = plan.state === "verifying";
  const moves = plan.maximumXof > plan.lowestXof;
  // How the price can still move from where it is, one way or both: up only while a buyer can leave.
  const price = over ? null : planPrice(plan);
  const falls = price !== null && price.lowestXof !== null;
  const canLeave = !over && Date.parse(plan.cancelBefore) > Date.parse(plan.serverTime);
  const rises = canLeave && plan.priceXof !== null && plan.priceXof < (plan.steps[0]?.priceXof ?? 0);
  // Until enough are reserved, the price is what that many bring.
  const from = price === null ? null : price.from;
  const paid = kind === "deposit" ? "plan.terms.deposit" : moves ? "plan.terms.full" : ("plan.terms.fullOne" as const);
  const starting =
    `plan.terms.starting.${plan.maxEach === null ? "body" : "each"}${feesXof === 0 ? "" : "Fees"}` as const;
  return (
    <details className="terms">
      <summary>{t("plan.termsTitle")}</summary>
      <dl>
        <Term title={t(moves ? "plan.terms.starting.title" : "plan.priceTitle")}>
          <p>
            <Amount words={(amount) => t(starting, { amount })} xof={plan.maximumXof} />
            {moves ? ` ${t("plan.terms.starting.most")}` : null}
          </p>
          {over ? null : (
            <p>
              <Amount words={(amount) => t(paid, { amount: perPiece(plan, amount) })} xof={nowXof} />
            </p>
          )}
          {feesXof === 0 || over ? null : (
            <p>
              {plan.maxEach === null ? (
                <Amount words={(amount) => t("plan.terms.total", { amount })} xof={totalXof} />
              ) : (
                // What several pieces come to is for the app to say: here, the part that doesn't grow with them.
                <Amount words={(amount) => t("plan.terms.feesOnce", { amount })} xof={feesXof} />
              )}
            </p>
          )}
          {feesXof === 0 ? null : <p>{t("plan.feesKept")}</p>}
        </Term>
        {/* One price for all is said just above, and the pieces it waits for under « Si le plan s’arrête ». */}
        {price === null || price.single || !(falls || rises || from !== null) ? null : (
          <Term
            title={t(
              from === null && price.startingXof !== null ? "plan.terms.price.titleNow" : "plan.terms.price.title",
            )}
          >
            {from === null ? null : (
              <p>
                <Amount words={(amount) => t("plan.terms.price.from", { amount, count: from })} xof={price.xof} />
              </p>
            )}
            {falls || rises ? (
              <p>
                {falls ? t("plan.terms.price.falls") : null} {rises ? t("plan.terms.price.rises") : null}
              </p>
            ) : null}
          </Term>
        )}
        <Term title={t("plan.terms.end.title")}>
          <p>{t("plan.terms.end.body", { when: formatFullDateTime(plan.closesAt) })}</p>
          {/* Said above while the payments are checked. */}
          {over ? null : (
            <p>
              {priceExpected(plan)} {t("plan.terms.end.same")}
            </p>
          )}
        </Term>
        <Term title={t("plan.terms.balance.title")}>
          <p>{pickupWords(plan, "plan.terms.balance.when", "plan.terms.balance.whenDay")}</p>
          <Address pickup={plan.pickup} />
          {leftAtMostXof === null || kind === "full" ? null : (
            <p>
              <Amount
                words={(left) =>
                  t(moves ? "plan.terms.balance.most" : "plan.terms.balance.rest", { left: perPiece(plan, left) })
                }
                xof={leftAtMostXof}
              />
            </p>
          )}
        </Term>
        {over ? null : (
          <Term title={t("plan.terms.cancel.title")}>
            <p>{cancelWords(plan)}</p>
          </Term>
        )}
        <Term title={t("plan.terms.back.title")}>
          <p>
            {plan.minimum === 1 ? t("plan.terms.back.none") : t("plan.terms.back.body", { count: plan.minimum })}{" "}
            {backWords(plan)}
          </p>
        </Term>
      </dl>
    </details>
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
      <section className="price-panel">
        <h2>{t("plan.price.final.label")}</h2>
        <p className="price-now">
          <Price xof={plan.priceXof} />
        </p>
        <p>{plan.confirmed === 1 ? t("plan.bookedOne") : t("plan.booked", { count: plan.confirmed })}</p>
        <p className="sub">{t("plan.fixed", { when: formatDateTime(plan.decidedAt, { now: plan.serverTime }) })}</p>
      </section>
    );
  }
  if (plan.state === "unsuccessful") {
    return (
      <section className="told">
        <h2>{t(endedKey(plan))}</h2>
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
      <h2>{t(endedKey(plan))}</h2>
      {back}
    </section>
  );
}

/** When and where a plan that ended well is collected, in full: its conditions are no longer on the page. */
function Place({ plan }: { readonly plan: Plan }) {
  return (
    <div className="told">
      <p>{pickupWords(plan, "plan.pickup", "plan.pickupDayUntil")}</p>
      <Address pickup={plan.pickup} className="sub" />
    </div>
  );
}

export function PlanPage({ plan }: { readonly plan: Plan }) {
  const { state } = plan;
  const price = planPrice(plan);
  const joins = takesPeople(plan);
  return (
    <main id="contenu" className="page plan">
      <Product plan={plan} />
      {price === null ? (
        <>
          {state === "successful" ? <p className="strong">{t("plan.ended")}</p> : null}
          <Outcome plan={plan} />
          {state === "successful" ? <Place plan={plan} /> : null}
        </>
      ) : (
        <>
          <State plan={plan} />
          <section className="price-panel">
            <h2 className="visually-hidden">{t("plan.priceTitle")}</h2>
            <PlanPrice price={price} />
          </section>
          {state === "scheduled" ? null : <Count plan={plan} />}
          {/* One price for all: it's the one in large. */}
          {plan.steps.length === 1 ? null : <Ladder plan={plan} />}
          <Dates plan={plan} />
          {state === "verifying" ? null : <PaidNow plan={plan} />}
          {joins ? <p>{t("plan.join", { zone: plan.shop.zone })}</p> : null}
          <ShareButton label={t(joins && plan.next !== null ? "plan.shareLess" : "plan.share")} title={plan.title} />
          <Terms plan={plan} />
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
