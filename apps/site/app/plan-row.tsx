import { formatFullDateTime } from "@monbro/domain/format";

import type { ShopPlan } from "../src/plan.ts";
import { titleWords } from "../src/product.ts";
import { shortDayTime } from "../src/short-date.ts";
import { t } from "../src/strings.ts";
import { Icon } from "./icons.tsx";
import { PlanPrice } from "./plan-price.tsx";
import { PictureWords, ProductPicture } from "./product-picture.tsx";
import { Said } from "./said.tsx";

/** What each list calls it: under a Plan d'achat, « ce plan » would be that one. */
const PLAN = { open: "storefront.planOpen", stopped: "plan.stopped" } as const;
const OFFER = { open: "wanted.offers.open", stopped: "wanted.offers.stopped" } as const;

/** A plan's line, as the app's cards say it (the founder's redesign of 29 December 2026): its price as its own
 * page says it (T28; ADR-106), how many pieces are reserved, until when. What is paid now, its fees and every condition
 * are on its own page (W01): here, that there are fees. On its shop's page it starts with the product; given its `shop`,
 * with the shop's name and zone, as in the app's list of what shops answered a Plan d'achat. */
export function PlanRow({
  plan,
  simulated,
  shop = null,
}: {
  readonly plan: ShopPlan;
  readonly simulated: boolean;
  readonly shop?: { readonly name: string; readonly zone: string } | null;
}) {
  const { price, photo, opensAt, confirmed: count, places } = plan;
  const says = shop === null ? PLAN : OFFER;
  const title = titleWords(plan.title);
  const condition = t(`plan.condition.${plan.condition}`);
  const link = (name: string) => (
    <h3>
      <a href={`/plan-offre/${encodeURIComponent(plan.publicId)}`}>{name}</a>
    </h3>
  );
  const words = (when: string) => t(opensAt === null ? "plan.ends" : "plan.opens", { when });
  const at = opensAt ?? plan.closesAt;
  return (
    <li className="price">
      {shop === null ? <ProductPicture photo={photo} /> : null}
      <div className="price-words">
        {shop === null ? (
          <>
            <PictureWords photo={photo} />
            {link(title)}
          </>
        ) : (
          <>
            {link(t("plan.place", { shop: shop.name, zone: shop.zone }))}
            <p className="sub">{[title, plan.pack, condition].filter((one) => one !== null).join(" · ")}</p>
          </>
        )}
        {simulated ? <p className="sub">{t("plan.simulated")}</p> : null}
        {shop !== null || plan.pack === null ? null : <p>{plan.pack}</p>}
        {shop !== null || plan.condition === "new" ? null : <p className="sub">{condition}</p>}
        <div className="pale">
          <PlanPrice price={price} card />
          {plan.fees ? <p className="sub">{t("plan.feesApart")}</p> : null}
        </div>
        {opensAt === null ? (
          <>
            <p>
              <span aria-hidden="true">
                <strong>{t("plan.count", { count, places })}</strong> {t("plan.countWhat")}
              </span>
              <span className="visually-hidden">
                {t(count <= 1 ? "plan.countOneSpoken" : "plan.countSpoken", { count, places })}
              </span>
            </p>
            <progress className="plan-bar" value={count} max={places} aria-hidden="true" />
          </>
        ) : null}
        {plan.closedToNew === null ? null : (
          <p className="sub">{t(plan.closedToNew === "full" ? "plan.full.title" : says.stopped)}</p>
        )}
        <div className="card-foot">
          <p className="sub">
            <Icon name="calendar" />
            <Said shown={words(shortDayTime(at))} spoken={words(formatFullDateTime(at))} />
          </p>
          {/* The whole card is the link its name says. */}
          <span className="go" aria-hidden="true">
            {t(says.open)}
            <Icon name="chevron" />
          </span>
        </div>
      </div>
    </li>
  );
}
