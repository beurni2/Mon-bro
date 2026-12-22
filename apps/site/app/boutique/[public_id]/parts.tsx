// W03's parts, as handoff 4's part 8 draws them (F44 to F48), with handoff 3's F13 and F15: the
// standing (FQ42), the photos or the labelled missing-photo state (FQ19), the address and hours, an
// empty section, and the reviews from completed purchases under their summary (FQ44). Each renders
// only the model's words (src/storefront.ts): no id, and nothing of a buyer.
import type { Read } from "../../../src/api.ts";
import {
  averageWords,
  hoursLines,
  monthWords,
  RATINGS,
  ratingWords,
  type Photo,
  type Review,
  type Reviews,
  type Storefront,
  type Standing as StandingKind,
} from "../../../src/storefront.ts";
import { t } from "../../../src/strings.ts";
import { Icon, type IconName } from "../../icons.tsx";
import { StatusCard } from "../../status-card.tsx";

export function Standing({ standing }: { readonly standing: StandingKind }) {
  const closed = standing === "closed";
  return (
    <StatusCard
      icon={closed ? "shop" : "check"}
      title={t(`storefront.standing.${standing}.title`)}
      level={2}
      confirmed={!closed}
    >
      <p>{t(`storefront.standing.${standing}.line`)}</p>
    </StatusCard>
  );
}

/** The branch's photos, public copies under the Storage prefix (T14, ADR-056), one under the other,
 * each whole in its own proportions with its caption (F45 to F47): the first loaded at once, the
 * others when they near the screen. None: the labelled missing-photo state (F44). A caption says what
 * its photo's `alt` says (or the box above it), so it's read once. */
export function Photos({ photos, name }: { readonly photos: readonly Photo[]; readonly name: string }) {
  if (photos.length === 0) {
    return (
      <figure className="branch-photo">
        <div className="photo missing" aria-hidden="true">
          <Icon name="photo" />
          <span className="missing-title">{t("storefront.photoMissingTitle")}</span>
          <span>{t("storefront.photoMissingLine")}</span>
        </div>
        <figcaption className="fine">{t("storefront.photoMissing")}</figcaption>
      </figure>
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
    <div className="card">
      <h2>{t("storefront.addressTitle")}</h2>
      <p className="inline">
        <Icon name="pin" />
        <span>{t("storefront.place", { zone: shop.zone, locality: shop.locality })}</span>
      </p>
      {shop.address === null ? null : <p>{shop.address}</p>}
      {shop.landmark === null ? null : <p className="sub">{shop.landmark}</p>}
      {shop.address === null && shop.landmark === null ? <p className="sub">{t("storefront.addressNone")}</p> : null}
      <h2>{t("storefront.hoursTitle")}</h2>
      {hours.length === 0 ? <p className="sub">{t("storefront.hoursNone")}</p> : null}
      {hours.map((line) => (
        <p key={line.text} className={line.closed ? "sub" : undefined}>
          {line.text}
        </p>
      ))}
    </div>
  );
}

export function EmptySection({
  heading,
  icon,
  title,
  body,
}: {
  readonly heading: string;
  readonly icon: IconName;
  readonly title: string;
  readonly body: string;
}) {
  return (
    <section className="section">
      <h2>{heading}</h2>
      <StatusCard icon={icon} title={title} level={3}>
        <p>{body}</p>
      </StatusCard>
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
    <dl className="rows">
      {RATINGS.map((key) => (
        <div key={key} className="row">
          <dt>{t(`storefront.ratings.${key}`)}</dt>
          <dd>{words(values[key] ?? 0)}</dd>
        </div>
      ))}
    </dl>
  );
}

function ReviewCard({ review }: { readonly review: Review }) {
  return (
    <li className="card review">
      <span className="badge">{t("storefront.verified")}</span>
      {/* Each review's own heading, so its response (h4) reads as that review's. */}
      <h3>{monthWords(review.month)}</h3>
      <Rows values={review.ratings} words={ratingWords} />
      {review.text === null ? null : <p>{review.text}</p>}
      {review.response === null ? null : (
        <>
          <h4 className="strong">{t("storefront.response")}</h4>
          <p>{review.response}</p>
        </>
      )}
    </li>
  );
}

export function ReviewsSection({ read }: { readonly read: Read<Reviews> }) {
  const heading = <h2>{t("storefront.reviewsTitle")}</h2>;
  if (read.kind !== "ok") {
    return (
      <section className="section">
        {heading}
        <StatusCard icon="info" title={t("storefront.reviewsUnavailable")} level={3}>
          <p>{t("storefront.reviewsUnavailableBody")}</p>
        </StatusCard>
      </section>
    );
  }
  const { count, averages, items, more } = read.value;
  if (items.length === 0) {
    return (
      <section className="section">
        {heading}
        <StatusCard icon="receipt" title={t("storefront.reviewsNone")} level={3}>
          <p>{t("storefront.reviewsNoneBody")}</p>
        </StatusCard>
      </section>
    );
  }
  return (
    <section className="section">
      {heading}
      {averages === null ? null : (
        <div className="card review-summary">
          <h3 className="summary-title">{t("storefront.reviewsCount", { count })}</h3>
          <h4 className="strong">{t("storefront.reviewsAverages")}</h4>
          <Rows values={averages} words={averageWords} />
        </div>
      )}
      <ul className="reviews">
        {items.map((review, index) => (
          <ReviewCard key={index} review={review} />
        ))}
      </ul>
      {more ? (
        <p className="sub">
          {items.length === 1
            ? t("storefront.reviewsNewestOne")
            : t("storefront.reviewsNewest", { shown: items.length })}
        </p>
      ) : null}
    </section>
  );
}
