// W04's parts (docs/plans/stage-7-web.md; the founder's design rules of 29 December 2026), in the app's own words and
// order: the product and who started the plan, the price they hope for, how many want it, where and until when, how to
// join, then what shops answered. The price they hope for is nobody's offer: it never goes without « Prix souhaité »,
// and never in a Plan d'offre's price panel (T28, T29). Each part renders only the model's words (src/buying-plan.ts).
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import {
  offersWords,
  peopleWords,
  sharing,
  stillOpen,
  untilWords,
  zoneWords,
  zonesNamed,
  type BuyingPlan,
  type Offers,
} from "../../../src/buying-plan.ts";
import { titleWords } from "../../../src/product.ts";
import { t } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";
import { Listed, PLANS_SHOWN } from "../../listed.tsx";
import { PlanRow } from "../../plan-row.tsx";
import { ProductPhotos } from "../../product-photos.tsx";
import { Money, Said } from "../../said.tsx";
import { ShareButton } from "../../share-button.tsx";
import { Unread } from "../../unread.tsx";

function Product({ plan }: { readonly plan: BuyingPlan }) {
  const { title, brand, pack, condition, details, creator } = plan;
  return (
    <div className="told">
      <ProductPhotos photos={plan.photos} />
      <h1 className="plan-name">{titleWords(title)}</h1>
      {pack === null ? null : <p>{pack}</p>}
      <p>{[t(`wanted.condition.${condition}`), brand, ...details].filter((one) => one !== null).join(" · ")}</p>
      <p className="sub">{creator === null ? t("wanted.creatorSomeone") : t("wanted.creator", { creator })}</p>
    </div>
  );
}

/** The zones one can collect in: past four, the first three and how many others, which open in place (ADR-113). */
function Zones({ zones }: { readonly zones: readonly string[] }) {
  const named = zonesNamed(zones);
  if (named === zones.length) return <span>{zoneWords(zones)}</span>;
  return (
    <details className="others">
      <summary>{zoneWords(zones)}</summary>
      <p>{zones.slice(named).join(", ")}</p>
    </details>
  );
}

/** How many want it, where, and until when. */
function About({ plan }: { readonly plan: BuyingPlan }) {
  const { interested, zones, open, endsAt } = plan;
  return (
    <ul className="about" role="list">
      {interested === 0 ? null : (
        <li>
          <Icon name="person" />
          <span>{peopleWords(interested)}</span>
        </li>
      )}
      {zones.length === 0 ? null : (
        <li>
          <Icon name="pin" />
          <span className="visually-hidden">{t("wanted.zonesSpoken")}</span>
          <Zones zones={zones} />
        </li>
      )}
      {open ? (
        <li>
          <Icon name="calendar" />
          <span>
            <Said shown={untilWords(plan)} spoken={t("wanted.until", { day: formatFullDateTime(endsAt) })} />
          </span>
        </li>
      ) : null}
    </ul>
  );
}

/** What shops answered, in the order they did (T73); nothing for a closed plan without an offer, which no shop can
 * answer any more. */
function OffersSection({ plan, offers }: { readonly plan: BuyingPlan; readonly offers: Offers | null }) {
  const total = offers?.total ?? plan.offers;
  if (total === 0) {
    return plan.open ? (
      <section className="section">
        <h2 className="strong">{t("wanted.offers.none")}</h2>
      </section>
    ) : null;
  }
  const heading = offersWords(total);
  if (offers === null) {
    return (
      <Unread heading={heading} title={t("wanted.offers.unavailable")} body={t("wanted.offers.unavailableBody")} />
    );
  }
  const still = plan.open ? null : stillOpen(offers);
  // Said once above them all, or beside each simulated one when another takes real money (T44).
  const allSimulated = offers.items.every((one) => one.plan.simulated);
  return (
    <section className="section">
      <h2>{heading}</h2>
      <div className="listed">
        {still === null ? null : <p>{still}</p>}
        {allSimulated ? <p className="sub">{t("plan.simulated")}</p> : null}
        <Listed
          rows={offers.items.map((one) => (
            <PlanRow
              key={one.plan.publicId}
              plan={one.plan}
              shop={one.shop}
              simulated={one.plan.simulated && !allSimulated}
            />
          ))}
          shown={PLANS_SHOWN}
          all={t("wanted.offers.all")}
          end={offers.more ? t("wanted.offers.first") : null}
          wide
        />
      </div>
    </section>
  );
}

export function BuyingPlanPage({
  plan,
  offers,
  title,
}: {
  readonly plan: BuyingPlan;
  /** Null when they couldn't be read. */
  readonly offers: Offers | null;
  /** What « Partager » calls the link. */
  readonly title: string;
}) {
  const when = formatDateTime(plan.serverTime, { now: plan.serverTime });
  return (
    <main id="contenu" className="page plan">
      {plan.open ? null : (
        <div className="told">
          <h2>{t("wanted.closed")}</h2>
          <p>{t("wanted.closedBody")}</p>
        </div>
      )}
      <Product plan={plan} />
      <section className="wanted-panel">
        <h2>{t("wanted.price")}</h2>
        <p className={plan.desiredXof > 99_999_999 ? "price-now long" : "price-now"}>
          <Money xof={plan.desiredXof} />
        </p>
      </section>
      <About plan={plan} />
      {plan.joinable ? (
        <div className="told">
          <p className="strong">{t("wanted.free")}</p>
          <p>{t("wanted.join")}</p>
        </div>
      ) : plan.open ? (
        <p className="strong">{t("wanted.notNow")}</p>
      ) : null}
      {sharing(plan, offers) ? <ShareButton label={t("plan.share")} title={title} /> : null}
      <OffersSection plan={plan} offers={offers} />
      <p className="sub">
        <Said
          shown={t("plan.refreshed", { when })}
          spoken={t("plan.refreshed", { when: formatFullDateTime(plan.serverTime) })}
        />
      </p>
    </main>
  );
}
