// W03's parts, in the order of the founder's Mes boutiques (31 December 2026, §4; ADR-101; docs/plans/stage-6-web-boutiques.md)
// and as the app's page of a shop draws them: the photo, or the name's first letter in its place; the name, the place
// and the standing (FQ42); one card for the address and the hours; then the shop's Plans d'offre, its products with
// their prices that count (T2, T71), and the reviews from completed purchases under their averages (FQ44). A section
// with nothing in it isn't there; one that couldn't be read says so. Each renders only the model's words
// (src/storefront.ts): no id but a plan's public one, and nothing of a buyer.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";

import type { ReactNode } from "react";

import type { Read } from "../../../src/api.ts";
import {
  averageWords,
  hoursLines,
  initialOf,
  monthWords,
  openWords,
  RATINGS,
  ratingWords,
  type Photo,
  type Product,
  type Products,
  type Review,
  type Reviews,
  type Presentation,
  type Storefront,
} from "../../../src/storefront.ts";
import { type ShopPlan } from "../../../src/plan.ts";
import { titleWords } from "../../../src/product.ts";
import { shortDayTime } from "../../../src/short-date.ts";
import { t } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";
import { PlanPrice } from "../../plan-price.tsx";
import { PictureWords, ProductPicture } from "../../product-picture.tsx";
import { Price, Said } from "../../said.tsx";
import { Voice } from "./voice.tsx";

/** When the page was read, by the server's clock (T1). */
export function Refreshed({ at }: { readonly at: string }) {
  return (
    <p className="sub">
      <Said
        shown={t("storefront.refreshed", { when: formatDateTime(at, { now: at }) })}
        spoken={t("storefront.refreshed", { when: formatFullDateTime(at) })}
      />
    </p>
  );
}

/** How many of its merchant's kinds a shop says under its name, the first by name, on one line of a phone with its zone. */
const KINDS_SHOWN = 2;

/** The photo, the name, what the shop sells, its zone and its standing. A shop that welcomes no buyer, or whose activities are
 * restricted, says it in a sentence (FQ42); a verified one in two words. */
export function Identity({ shop }: { readonly shop: Storefront }) {
  const closed = shop.standing === "closed";
  const pictured = !closed && shop.photos.length > 0;
  const sold = shop.kinds.slice(0, KINDS_SHOWN).join(", ");
  return (
    <div className="identity">
      {pictured ? <Photos photos={shop.photos} name={shop.name} /> : null}
      <div className="who">
        {pictured ? null : (
          <span className="letter" aria-hidden="true">
            {initialOf(shop.name)}
          </span>
        )}
        <div className="major">
          <h1>{shop.name}</h1>
          <p className="sub">{sold === "" ? shop.zone : `${sold} · ${shop.zone}`}</p>
          {closed ? null : (
            <p className="verified">
              <Icon name="check" />
              {t(`storefront.standing.${shop.standing}.title`)}
            </p>
          )}
        </div>
      </div>
      {shop.standing === "verified" ? null : (
        <div className="told">
          {closed ? <h2 className="strong">{t("storefront.standing.closed.title")}</h2> : null}
          <p>{t(`storefront.standing.${shop.standing}.line`)}</p>
        </div>
      )}
    </div>
  );
}

/** One photo, a public copy under the Storage prefix (T14, ADR-056), whole. A phone whose screen shows two pixels a
 * point or fewer gets its small copy, a sharper phone and a wider screen the large one (T52). */
function BranchPhoto({
  photo,
  words,
  first,
}: {
  readonly photo: Photo;
  readonly words: string;
  readonly first: boolean;
}) {
  return (
    <picture>
      {photo.smallUrl === null ? null : <source media="(min-width: 480px)" srcSet={photo.url} />}
      {/* A Storage URL the CSP names (src/headers.ts): next/image would fetch it through the site. */}
      <img
        className="branch-photo"
        src={photo.url}
        // At 1x too: without it a browser counts `src`, the large one, as the copy for that screen.
        srcSet={photo.smallUrl === null ? undefined : `${photo.smallUrl} 1x, ${photo.smallUrl} 2x, ${photo.url} 3x`}
        width={photo.width}
        height={photo.height}
        alt={words}
        loading={first ? "eager" : "lazy"}
        decoding="async"
        referrerPolicy="no-referrer"
      />
    </picture>
  );
}

/** The branch's photos at the top: one across the page, several sliding beside each other under a finger, without
 * a script. */
function Photos({ photos, name }: { readonly photos: readonly Photo[]; readonly name: string }) {
  const [main] = photos;
  if (main !== undefined && photos.length === 1) {
    return <BranchPhoto photo={main} words={t("storefront.photoAlt", { name })} first />;
  }
  return (
    // A list that slides is reached by the keyboard too (WCAG 2.1.1).
    <ul className="branch-photos" role="list" aria-label={t("storefront.photos")} tabIndex={0}>
      {photos.map((photo, index) => (
        <li key={index}>
          <BranchPhoto
            photo={photo}
            words={t("storefront.photoAltOf", { n: index + 1, count: photos.length, name })}
            first={index === 0}
          />
        </li>
      ))}
    </ul>
  );
}

/** Where the shop is, with its city, whether it's open and its week, on one card: a line it hasn't given isn't there. A
 * shop that welcomes no buyer isn't said to be open. */
export function Practical({ shop }: { readonly shop: Storefront }) {
  const hours = hoursLines(shop.hours);
  const now = shop.standing === "closed" ? null : openWords(shop.hours, shop.serverTime);
  return (
    <section className="card practical" aria-label={t("storefront.practical")}>
      <div>
        <Icon name="pin" />
        <div>
          {shop.address === null ? null : <p>{shop.address}</p>}
          {shop.landmark === null ? null : <p className="sub">{shop.landmark}</p>}
          <p className="sub">{shop.locality}</p>
        </div>
      </div>
      {hours.length === 0 ? null : (
        <div>
          <Icon name="clock" />
          <div>
            {now === null ? null : <p>{now}</p>}
            {hours.map((line) => (
              <p key={line} className="sub">
                {line}
              </p>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

/** What the shop says of itself: its words as it wrote them, then its recording, heard at the press. */
export function Presented({ says, at }: { readonly says: Presentation | null; readonly at: string }) {
  if (says === null) return null;
  const { note, voice } = says;
  return (
    <section className="presented" aria-label={t("storefront.says")}>
      {note === null ? null : <blockquote>{t("storefront.quote", { words: note })}</blockquote>}
      {voice === null ? null : (
        <Voice
          src={at}
          label={
            <Said
              shown={t("storefront.listen", { seconds: voice.seconds })}
              spoken={t(voice.seconds === 1 ? "storefront.listenSpokenOne" : "storefront.listenSpoken", {
                seconds: voice.seconds,
              })}
            />
          }
          player={t("storefront.recording")}
          waiting={t("storefront.waiting")}
          unheard={t("storefront.unheard")}
        />
      )}
    </section>
  );
}

/** A section the page couldn't read: what it is, and when to come back. Never « aucun ». */
function Unread({ heading, title, body }: { readonly heading: string; readonly title: string; readonly body: string }) {
  return (
    <section className="section">
      <h2>{heading}</h2>
      <div className="told">
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
    </section>
  );
}

/** How wide a product's square is drawn (app/globals.css): alone in its row, or two or more to a row. */
const ALONE = "(min-width: 30rem) 11.25rem, 70vw";
const TILED = "(min-width: 30rem) 11.25rem, (min-width: 20.75rem) 38vw, 70vw";

function ProductRow({
  product: { title, pack, photo, price },
  now,
  alone,
}: {
  readonly product: Product;
  readonly now: string;
  readonly alone: boolean;
}) {
  return (
    <li className="price">
      <ProductPicture photo={photo} sizes={alone ? ALONE : TILED} />
      <div className="price-words">
        <PictureWords photo={photo} />
        <h3>{titleWords(title)}</h3>
        {pack === null ? null : <p>{pack}</p>}
        {price === null ? (
          <p className="sub">{t("storefront.priceInShop")}</p>
        ) : (
          <>
            <p className="amount">
              <Price xof={price.amountXof} />
            </p>
            <p className="sub">
              <Said
                shown={t("storefront.priceConfirmed", { when: formatDateTime(price.confirmedAt, { now }) })}
                spoken={t("storefront.priceConfirmed", { when: formatFullDateTime(price.confirmedAt) })}
              />
            </p>
          </>
        )}
      </div>
    </li>
  );
}

/** How many cards show at once, the products two to a row on a phone; the others open in place, without a script. */
const PRODUCTS_SHOWN = 4;
const PLANS_SHOWN = 3;

function Listed({
  rows,
  shown,
  all,
  end = null,
  wide = false,
}: {
  readonly rows: readonly ReactNode[];
  readonly shown: number;
  readonly all: string;
  /** What to say after the last card, once they're all open. */
  readonly end?: string | null;
  /** One to a row on a phone, for cards that say more. */
  readonly wide?: boolean;
}) {
  const kind = wide ? "cards wide" : "cards";
  return (
    <>
      <ul className={kind} role="list">
        {rows.slice(0, shown)}
      </ul>
      {rows.length <= shown ? null : (
        <details className="others">
          <summary>{all}</summary>
          <ul className={kind} role="list">
            {rows.slice(shown)}
          </ul>
          {end === null ? null : <p className="sub">{end}</p>}
        </details>
      )}
    </>
  );
}

/** What the shop has now, the products with a price first (T2, T11): each price with its confirmation's day and hour,
 * never "aujourd'hui", which a page left open overnight would make false (T48). */
export function ProductsSection({ products, now }: { readonly products: Products | null; readonly now: string }) {
  const heading = t("storefront.productsTitle");
  if (products === null) {
    return (
      <Unread
        heading={heading}
        title={t("storefront.productsUnavailable")}
        body={t("storefront.productsUnavailableBody")}
      />
    );
  }
  const { items, more } = products;
  if (items.length === 0) return null;
  const rows = items.map((product, index) => (
    <ProductRow key={index} product={product} now={now} alone={items.length === 1} />
  ));
  return (
    <section className="section">
      <h2>{heading}</h2>
      <div className="listed">
        <Listed
          rows={rows}
          shown={PRODUCTS_SHOWN}
          all={t("storefront.productsAll")}
          end={more ? t("storefront.productsSome", { shown: rows.length }) : null}
        />
        {items.some(({ price }) => price !== null) ? <p className="sub">{t("storefront.pricesNote")}</p> : null}
      </div>
    </section>
  );
}

/** A plan's line, as the app's cards say it (the founder's redesign of 29 December 2026): its price as its own
 * page says it (T28; ADR-106), how many pieces are reserved, until when. What is paid now, its fees and every condition
 * are on its own page (W01): here, that there are fees. */
function PlanRow({ plan, simulated }: { readonly plan: ShopPlan; readonly simulated: boolean }) {
  const { price, photo, opensAt, confirmed: count, places } = plan;
  const words = (when: string) => t(opensAt === null ? "plan.ends" : "plan.opens", { when });
  const at = opensAt ?? plan.closesAt;
  return (
    <li className="price">
      <ProductPicture photo={photo} />
      <div className="price-words">
        <PictureWords photo={photo} />
        <h3>
          <a href={`/plan-offre/${encodeURIComponent(plan.publicId)}`}>{titleWords(plan.title)}</a>
        </h3>
        {simulated ? <p className="sub">{t("plan.simulated")}</p> : null}
        {plan.pack === null ? null : <p>{plan.pack}</p>}
        {plan.condition === "new" ? null : <p className="sub">{t(`plan.condition.${plan.condition}`)}</p>}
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
          <p className="sub">{t(plan.closedToNew === "full" ? "plan.full.title" : "plan.stopped")}</p>
        )}
        <div className="card-foot">
          <p className="sub">
            <Icon name="calendar" />
            <Said shown={words(shortDayTime(at))} spoken={words(formatFullDateTime(at))} />
          </p>
          {/* The whole card is the link its name says. */}
          <span className="go" aria-hidden="true">
            {t("storefront.planOpen")}
            <Icon name="chevron" />
          </span>
        </div>
      </div>
    </li>
  );
}

/** The shop's plans open or about to open, the soonest to close first, as the server lists them. */
export function PlansSection({ plans }: { readonly plans: Storefront["plans"] }) {
  // A page never says « aucun » of what the server didn't say.
  if (plans === "unsaid") return null;
  const heading = t("storefront.plansTitle");
  if (plans === null) {
    return (
      <Unread heading={heading} title={t("storefront.plansUnavailable")} body={t("storefront.plansUnavailableBody")} />
    );
  }
  if (plans.length === 0) return null;
  // Said once above them all, or beside each simulated one when another takes real money (T44).
  const allSimulated = plans.every((plan) => plan.simulated);
  return (
    <section className="section">
      <h2>{heading}</h2>
      <div className="listed">
        {allSimulated ? <p className="sub">{t("plan.simulated")}</p> : null}
        <Listed
          rows={plans.map((plan) => (
            <PlanRow key={plan.publicId} plan={plan} simulated={plan.simulated && !allSimulated} />
          ))}
          shown={PLANS_SHOWN}
          all={t("storefront.plansAll")}
          wide
        />
      </div>
    </section>
  );
}

function Rows({
  values,
  words,
}: {
  readonly values: Readonly<Record<string, number>>;
  readonly words: (value: number) => string;
}) {
  return (
    <dl>
      {RATINGS.map((key) => (
        <div key={key} className="row">
          <dt>{t(`storefront.ratings.${key}`)}</dt>
          <dd>{words(values[key] ?? 0)}</dd>
        </div>
      ))}
    </dl>
  );
}

function ReviewRow({ review }: { readonly review: Review }) {
  return (
    <li className="review">
      {/* Each review's own heading, so its response (h4) reads as that review's. */}
      <h3>{t("storefront.verified", { month: monthWords(review.month) })}</h3>
      <Rows values={review.ratings} words={ratingWords} />
      {review.text === null ? null : <p>{review.text}</p>}
      {review.response === null ? null : (
        <div>
          <h4 className="strong">{t("storefront.response")}</h4>
          <p>{review.response}</p>
        </div>
      )}
    </li>
  );
}

/** Each rating's average over all the reviews, then the newest ones behind « Lire les avis ». */
export function ReviewsSection({ read }: { readonly read: Read<Reviews> }) {
  const heading = t("storefront.reviewsTitle");
  if (read.kind !== "ok") {
    return (
      <Unread
        heading={heading}
        title={t("storefront.reviewsUnavailable")}
        body={t("storefront.reviewsUnavailableBody")}
      />
    );
  }
  const { count, averages, items, more } = read.value;
  if (items.length === 0) return null;
  return (
    <section className="section">
      <h2>{heading}</h2>
      {averages === null ? null : (
        <div className="averages">
          <h3>{t("storefront.reviewsCount", { count })}</h3>
          <Rows values={averages} words={averageWords} />
        </div>
      )}
      <details className="others">
        <summary>{t("storefront.reviewsRead")}</summary>
        {/* Still announced as a list where a browser drops an unstyled list's role. */}
        <ul className="lines" role="list">
          {items.map((review, index) => (
            <ReviewRow key={index} review={review} />
          ))}
        </ul>
        {more ? (
          <p className="sub">
            {items.length === 1
              ? t("storefront.reviewsNewestOne")
              : t("storefront.reviewsNewest", { shown: items.length })}
          </p>
        ) : null}
      </details>
    </section>
  );
}
