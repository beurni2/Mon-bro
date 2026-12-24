// W03's parts, as handoff 6's F20 draws the whole page (docs/design/handoff-6/check.md D15): a plain
// column, each section its title and its words, a hairline between a list's rows, and no card. The
// standing (FQ42), the photos or the labelled missing-photo state (FQ19; handoff 4's F44 to F47), the
// address and hours, the shop's current prices (T2, T71), an empty section, and the reviews from
// completed purchases under their summary (FQ44). Each renders only the model's words
// (src/storefront.ts): no id, and nothing of a buyer.
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import type { ReactNode } from "react";

import type { Read } from "../../../src/api.ts";
import {
  averageWords,
  hoursLines,
  monthWords,
  RATINGS,
  ratingWords,
  titleWords,
  type Photo,
  type Price,
  type Prices,
  type ProductPhoto,
  type Review,
  type Reviews,
  type Storefront,
  type Standing as StandingKind,
} from "../../../src/storefront.ts";
import { t } from "../../../src/strings.ts";
import { Icon } from "../../icons.tsx";

/** What the eye reads, and the same in full for a screen reader (T4, ux §22). */
function Said({ shown, spoken }: { readonly shown: string; readonly spoken: string }) {
  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="visually-hidden">{spoken}</span>
    </>
  );
}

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

export function Standing({ standing }: { readonly standing: StandingKind }) {
  return (
    <section className="told">
      <h2 className="strong">{t(`storefront.standing.${standing}.title`)}</h2>
      <p>{t(`storefront.standing.${standing}.line`)}</p>
    </section>
  );
}

/** The branch's photos, public copies under the Storage prefix (T14, ADR-056), one under the other,
 * each whole in its own proportions with its caption (F45 to F47): the first loaded at once, the
 * others when they near the screen. None: the labelled missing-photo state (FQ19), its words once and
 * no taller than they need, since F20 goes straight to the address. A caption says what its photo's
 * `alt` says, so it's read once. */
export function Photos({ photos, name }: { readonly photos: readonly Photo[]; readonly name: string }) {
  if (photos.length === 0) {
    return (
      <p className="photo missing">
        <Icon name="photo" />
        <span>{t("storefront.photoMissing")}</span>
      </p>
    );
  }
  return (
    <div className="photos">
      {photos.map((photo, index) => {
        const words =
          photos.length === 1
            ? t("storefront.photoAlt", { name })
            : t("storefront.photoAltOf", { n: index + 1, count: photos.length, name });
        return (
          <figure key={index} className="branch-photo">
            {/* A Storage URL the CSP names (src/headers.ts): next/image would fetch it through the site. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="photo shown"
              src={photo.url}
              width={photo.width}
              height={photo.height}
              alt={words}
              loading={index === 0 ? "eager" : "lazy"}
              decoding="async"
              referrerPolicy="no-referrer"
            />
            <figcaption className="fine" aria-hidden="true">
              {words}
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

export function Details({ shop }: { readonly shop: Storefront }) {
  const hours = hoursLines(shop.hours);
  return (
    <>
      <section className="told">
        <h2>{t("storefront.addressTitle")}</h2>
        {shop.address === null ? null : <p>{shop.address}</p>}
        {shop.landmark === null ? null : <p className="sub">{shop.landmark}</p>}
        {shop.address === null && shop.landmark === null ? <p className="sub">{t("storefront.addressNone")}</p> : null}
      </section>
      <section className="told">
        <h2>{t("storefront.hoursTitle")}</h2>
        {hours.length === 0 ? <p className="sub">{t("storefront.hoursNone")}</p> : null}
        {hours.map((line) => (
          <p key={line.text} className={line.closed ? "sub" : undefined}>
            {line.text}
          </p>
        ))}
      </section>
    </>
  );
}

/** What a section says when it has nothing to list: its state, then what that means. */
function Told({ title, body }: { readonly title: string; readonly body: string }) {
  return (
    <div className="told">
      <h3>{title}</h3>
      <p>{body}</p>
    </div>
  );
}

export function EmptySection({
  heading,
  title,
  body,
}: {
  readonly heading: string;
  readonly title: string;
  readonly body: string;
}) {
  return (
    <section className="section">
      <h2>{heading}</h2>
      <Told title={title} body={body} />
    </section>
  );
}

/** A list without bullets, still announced as one where a browser drops an unstyled list's role. */
function Lines({ children }: { readonly children: ReactNode }) {
  return (
    <ul className="lines" role="list">
      {children}
    </ul>
  );
}

/** A price's photograph in its place, or « Pas de photo » (T71, FQ56). */
function PriceImage({ photo }: { readonly photo: ProductPhoto | null }) {
  if (photo === null) {
    return (
      <div className="price-photo missing">
        <Icon name="photo" />
        <span>{t("storefront.priceNoPhoto")}</span>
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
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  );
}

function PriceRow({ price, now }: { readonly price: Price; readonly now: string }) {
  return (
    <li className="price">
      <PriceImage photo={price.photo} />
      <div className="price-words">
        <h3>{titleWords(price.title)}</h3>
        {price.pack === null ? null : <p>{price.pack}</p>}
        <p className="amount">
          <Said shown={formatAmount(price.amountXof)} spoken={spokenAmount(price.amountXof)} />
        </p>
        <p className="sub">
          <Said
            shown={t("storefront.priceConfirmed", { when: formatDateTime(price.confirmedAt, { now }) })}
            spoken={t("storefront.priceConfirmed", { when: formatFullDateTime(price.confirmedAt) })}
          />
        </p>
        {price.photo === null ? null : <p className="sub">{t(`storefront.pricePhoto.${price.photo.kind}`)}</p>}
      </div>
    </li>
  );
}

/** How many prices show at once; the others open in place, without a script. */
const SHOWN = 3;

/** The shop's prices that count now (spec §18, §6; T2, T11), each with its confirmation's day and
 * hour, never "aujourd'hui", which a page left open overnight would make false (T48). */
export function PricesSection({ prices, now }: { readonly prices: Prices | null; readonly now: string }) {
  const heading = t("storefront.pricesTitle");
  if (prices === null) {
    return (
      <EmptySection
        heading={heading}
        title={t("storefront.pricesUnavailable")}
        body={t("storefront.pricesUnavailableBody")}
      />
    );
  }
  if (prices.items.length === 0) {
    return <EmptySection heading={heading} title={t("storefront.pricesNone")} body={t("storefront.pricesNoneBody")} />;
  }
  const rows = prices.items.map((price, index) => <PriceRow key={index} price={price} now={now} />);
  return (
    <section className="section">
      <h2>{heading}</h2>
      <div className="listed">
        <Lines>{rows.slice(0, SHOWN)}</Lines>
        {rows.length <= SHOWN ? null : (
          <details className="others">
            <summary>{t("storefront.pricesAll")}</summary>
            <Lines>{rows.slice(SHOWN)}</Lines>
          </details>
        )}
        {prices.more ? <p className="sub">{t("storefront.pricesNewest", { shown: rows.length })}</p> : null}
        <p className="sub">{t("storefront.pricesNote")}</p>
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

export function ReviewsSection({ read }: { readonly read: Read<Reviews> }) {
  const heading = t("storefront.reviewsTitle");
  if (read.kind !== "ok") {
    return (
      <EmptySection
        heading={heading}
        title={t("storefront.reviewsUnavailable")}
        body={t("storefront.reviewsUnavailableBody")}
      />
    );
  }
  const { count, averages, items, more } = read.value;
  if (items.length === 0) {
    return (
      <EmptySection heading={heading} title={t("storefront.reviewsNone")} body={t("storefront.reviewsNoneBody")} />
    );
  }
  return (
    <section className="section">
      <h2>{heading}</h2>
      <div className="listed">
        {averages === null ? null : (
          <div className="averages">
            <h3>{t("storefront.reviewsCount", { count })}</h3>
            <h4 className="strong">{t("storefront.reviewsAverages")}</h4>
            <Rows values={averages} words={averageWords} />
          </div>
        )}
        <Lines>
          {items.map((review, index) => (
            <ReviewRow key={index} review={review} />
          ))}
        </Lines>
        {more ? (
          <p className="sub">
            {items.length === 1
              ? t("storefront.reviewsNewestOne")
              : t("storefront.reviewsNewest", { shown: items.length })}
          </p>
        ) : null}
      </div>
    </section>
  );
}
