// B31 · La boutique (ux §27; spec §18, §20; FQ42, FQ44, FQ52; docs/plans/stage-2-app-storefront.md), under the founder's
// design rules of 29 December 2026 (ADR-088; docs/plans/stage-6-app-reservations.md): the shop's photo, its name and
// place and what it sells, what Mon Bro checked, where it is and when it opens, its other branches, its prices of the
// day and its Plans d'offre, each on the card its own page draws, then the reviews of completed purchases. It draws only
// what the projection says (T9); « Signaler cet avis » is left out (the contract's report is the shop's). Every word
// comes from src/requests/shopWords.ts, src/daily/dayWords.ts or strings/buyer.json.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import type { ShopReviewView, ShopView } from "../requests/shopWords.ts";
import { ActionCard, Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { CatalogPhoto } from "../ui/CatalogPhoto.tsx";
import { ProductPhotos } from "../ui/CatalogPhotos.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen, useLabAnchor } from "../ui/Screen.tsx";
import { color } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { photosWords } from "./Find.tsx";
import { KeptLine, PageHeart, type HeartProps } from "./Heart.tsx";
import { Packs } from "./PackTile.tsx";
import { Simulated } from "./Payments.tsx";
import { Panel } from "./PlanParts.tsx";
import { PlanTile } from "./PlanTile.tsx";
import { Whereabouts } from "./Whereabouts.tsx";

export type ShopReviewsProps =
  | { kind: "loading" }
  /** Couldn't be read, the page itself could. */
  | { kind: "failed"; onRetry: () => void }
  /** `newest`: how many of the newest are shown, when the branch has more. */
  | { kind: "read"; items: readonly ShopReviewView[]; newest: string | null };

export type ShopPageProps = {
  onBack: () => void;
  view: ShopView | null;
  stopped:
    | { kind: "loading" }
    | { kind: "offline"; onRetry: () => void }
    | { kind: "failed"; onRetry: () => void }
    | { kind: "gone" }
    | null;
  /** The page as last read, offline or after a failed read, or an old copy being read again: when it was read (T49). */
  stale: { reason: "offline" | "failed" | "reading"; refreshedAt: Said | null; onRetry: () => void } | null;
  /** Keeps the shop in Favoris (Stage 3, slice 9; B26); null until it's known whether it's kept. */
  heart: HeartProps | null;
  /** Reached from another branch of the same shop (F57). */
  changed: boolean;
  /** « Électronique · Maison », once the catalog's names are read. */
  categories: string;
  reviews: ShopReviewsProps;
  /** Its prices of the day: whether all are shown or the first four, and one pack's comparison. */
  prices: { all: boolean; onAll: () => void; onCompare: (variantId: string) => void };
  /** Its Plans d'offre: whether all are shown or the first three, and one plan's page. */
  plans: { all: boolean; onAll: () => void; onOpen: (id: string) => void };
  /** « Changer de succursale »: whether the other branches are listed, and the one chosen. */
  branches: { open: boolean; onToggle: () => void; onChoose: (publicId: string) => void };
};

/** « Changer de succursale » and, once pressed, the merchant's other branches under it: each names its
 * branch and zone (never a price), and one that welcomes no buyer for now says so. */
function Branches({ others, branches }: Pick<ShopPageProps, "branches"> & { others: ShopView["others"] }) {
  return (
    <>
      <Link
        label={tb("shop.change")}
        role="button"
        expanded={branches.open}
        onPress={branches.onToggle}
        testID="shop-change"
      />
      {branches.open
        ? others.map((one) => (
            <ActionCard
              key={one.publicId}
              title={one.name}
              line={one.zone}
              tag={one.closed ? tb("shop.standing.closed.title") : undefined}
              onPress={() => {
                branches.onChoose(one.publicId);
              }}
              testID={`shop-branch-${one.publicId}`}
            />
          ))
        : null}
    </>
  );
}

/** The shop's photos at the top, each opening large; « Pas de photo » in their place without one (FQ19). */
function Photos({ view }: { view: ShopView }) {
  const { photos } = view;
  // A shop that welcomes no buyer for now shows none, as on its public page (F59).
  if (view.standing === "closed") return null;
  const words = photosWords();
  if (photos.length === 0)
    return (
      <CatalogPhoto
        photo={null}
        words={{ kind: null, none: tb("find.photoNone"), failed: words.failed }}
        size="card"
        testID="shop-photo"
      />
    );
  return (
    <ProductPhotos
      photos={photos.map((url) => ({
        small: url,
        large: url,
        kind: null,
        spoken: tb("shop.photoOf", { name: view.name }),
      }))}
      size="card"
      words={{ ...words, one: tb("shop.photo") }}
      testID="shop-photo"
    />
  );
}

/** One review (F56): « Achat vérifié » with the purchase's month, the text, the five ratings kept apart (spec
 * §20), then the shop's one response. */
function Review({ review }: { review: ShopReviewView }) {
  return (
    <Card testID={`shop-review-${review.id}`}>
      <View style={styles.line} accessible>
        <Icon name="check" color={color.forest} size={20} />
        <Txt variant="sub" style={styles.words}>
          {tb("shop.reviewed", { month: review.month })}
        </Txt>
      </View>
      {review.text ? <Txt variant="strong">{review.text}</Txt> : null}
      <Rows bare plain rows={review.rows} />
      {review.response ? (
        <Panel testID={`shop-response-${review.id}`}>
          <Txt variant="strong">{tb("shop.response")}</Txt>
          <Txt>{review.response}</Txt>
        </Panel>
      ) : null}
    </Card>
  );
}

function Reviews({ reviews }: { reviews: ShopReviewsProps }) {
  if (reviews.kind === "loading")
    return (
      <Txt variant="sub" testID="shop-reviews-loading">
        {tb("shop.reviewsLoading")}
      </Txt>
    );
  if (reviews.kind === "failed")
    return (
      <FailurePanel
        look="notice"
        tone="stopped"
        icon="info"
        title={tb("shop.reviewsFailed")}
        retry={{ label: tb("receipt.retry"), onPress: reviews.onRetry, testID: "shop-reviews-retry" }}
        testID="shop-reviews-failed"
      />
    );
  if (reviews.items.length === 0)
    return (
      <StatusCard icon="receipt" title={tb("shop.noReviews")} testID="shop-reviews-none">
        <Txt>{tb("shop.noReviewsBody")}</Txt>
      </StatusCard>
    );
  return (
    <>
      {reviews.newest ? (
        <Txt variant="sub" testID="shop-reviews-newest">
          {reviews.newest}
        </Txt>
      ) : null}
      {reviews.items.map((one) => (
        <Review key={one.id} review={one} />
      ))}
    </>
  );
}

/** The latest prices shown before « Voir tous les prix », two rows of them; and the plans soonest to close, before
 * « Voir tout ». */
const FIRST_PRICES = 4;
const FIRST_PLANS = 3;

/** The shop's prices of the day (Stage 3, slice 4b; spec §18), drawn as Le Prix du Jour draws a pack (ADR-088): its
 * photo, its name, the shop's price and when it was confirmed; a press compares it. One with none says nothing of
 * them. */
function Prices({ list, prices }: { list: ShopView["prices"]; prices: ShopPageProps["prices"] }) {
  // The Lab's « Plusieurs prix » state opens at the list (src/ui/Screen.tsx `OpensAtAnchor`).
  const anchor = useLabAnchor();
  if (list.length === 0) return null;
  const shown = prices.all ? list : list.slice(0, FIRST_PRICES);
  return (
    <View ref={anchor} style={styles.group} testID="shop-prices">
      <Txt variant="section" accessibilityRole="header">
        {tb("daily.title")}
      </Txt>
      <Txt variant="sub">{tb("daily.retail")}</Txt>
      <Packs packs={shown} onOpen={prices.onCompare} />
      {shown.length < list.length ? (
        <Link label={tb("daily.all")} role="button" onPress={prices.onAll} testID="shop-prices-all" />
      ) : null}
    </View>
  );
}

/** The shop's Plans d'offre that run, apart from its prices (T66). One with none says nothing of them. */
function Plans({ view, plans }: { view: ShopView; plans: ShopPageProps["plans"] }) {
  const anchor = useLabAnchor();
  if (view.plans.length === 0) return null;
  const shown = plans.all ? view.plans : view.plans.slice(0, FIRST_PLANS);
  return (
    <View ref={anchor} style={styles.group} testID="shop-plans">
      <Txt variant="section" accessibilityRole="header">
        {tb("plans.offers")}
      </Txt>
      {view.simulated ? <Simulated /> : null}
      {shown.map((one) => (
        <PlanTile key={one.id} plan={one} onOpen={plans.onOpen} />
      ))}
      {shown.length < view.plans.length ? (
        <Link
          label={tb("home.allPlans")}
          accessibilityLabel={tb("shop.allPlansSpoken")}
          role="button"
          onPress={plans.onAll}
          testID="shop-plans-all"
        />
      ) : null}
    </View>
  );
}

/** Where it is and when it opens, closed today said with them (F58). */
function Details({ view }: { view: ShopView }) {
  if (view.address === null && view.landmark === null && view.hours.length === 0) return null;
  return (
    <Card testID="shop-details">
      <Whereabouts address={view.address} landmark={view.landmark} hours={view.hours} id="shop" />
      {view.closed ? (
        <StatusCard inside icon="clock" title={tb("shop.closedToday")} testID="shop-closed-today">
          <Txt accessibilityLabel={view.closed.next.spoken}>{view.closed.next.text}</Txt>
          <Txt variant="sub">{view.closed.today}</Txt>
        </StatusCard>
      ) : null}
    </Card>
  );
}

/** « Boutique vérifiée · Adresse et façade examinées. » in one line; what limits a shop, on a card of its own. */
function Standing({ standing }: { standing: ShopView["standing"] }) {
  if (standing === "verified")
    return (
      <View style={styles.line} accessible testID="shop-standing">
        <Icon name="check" color={color.forest} />
        <View style={styles.words}>
          <Txt variant="strong">{tb("shop.standing.verified.title")}</Txt>
          <Txt variant="sub">{tb("shop.standing.verified.line")}</Txt>
        </View>
      </View>
    );
  return (
    <StatusCard
      icon={standing === "closed" ? "shop" : "check"}
      edge={standing === "closed" ? undefined : "confirmed"}
      title={tb(`shop.standing.${standing}.title`)}
      testID="shop-standing"
    >
      <Txt>{tb(`shop.standing.${standing}.line`)}</Txt>
    </StatusCard>
  );
}

/** B31 · La boutique. */
export function ShopPage(props: ShopPageProps) {
  const { view, stopped, stale } = props;
  return (
    <Screen
      title={tb("shop.pageTitle")}
      onBack={props.onBack}
      backLabel={tb("shop.pageTitle")}
      action={view && props.heart ? <PageHeart heart={props.heart} /> : undefined}
      testID={view ? "shop" : "shop-waiting"}
    >
      {stale?.reason === "reading" ? (
        <Txt variant="sub" accessibilityLabel={stale.refreshedAt?.spoken} testID="shop-read-at">
          {stale.refreshedAt?.text}
        </Txt>
      ) : stale ? (
        <FailurePanel
          look="notice"
          tone="wait"
          icon={stale.reason === "offline" ? "offline" : "warning"}
          title={stale.reason === "offline" ? tb("home.offlineTitle") : tb("shop.failed")}
          when={stale.refreshedAt ?? undefined}
          retry={{ label: tb("receipt.retry"), onPress: stale.onRetry, testID: "shop-stale-retry" }}
          testID="shop-stale"
        >
          {tb("receipt.staleBody")}
        </FailurePanel>
      ) : null}
      <KeptLine heart={props.heart} />
      {stopped?.kind === "loading" ? (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="shop-loading">
          {tb("shop.loading")}
        </Txt>
      ) : null}
      {stopped?.kind === "gone" ? <Notice testID="shop-gone">{tb("shop.gone")}</Notice> : null}
      {stopped?.kind === "offline" ? (
        <FailurePanel
          look="notice"
          tone="stopped"
          icon="offline"
          title={tb("shop.failed")}
          retry={{ label: tb("receipt.retry"), onPress: stopped.onRetry, testID: "shop-offline-retry" }}
          testID="shop-offline"
        >
          {tb("receipt.failedBody")}
        </FailurePanel>
      ) : null}
      {stopped?.kind === "failed" ? (
        <FailurePanel
          look="notice"
          tone="stopped"
          icon="warning"
          title={tb("shop.failed")}
          retry={{ label: tb("receipt.retry"), onPress: stopped.onRetry, testID: "shop-failed-retry" }}
          testID="shop-failed"
        />
      ) : null}
      {view ? (
        <>
          <Photos view={view} />
          <View style={styles.head}>
            <Txt variant="title" testID="shop-name">
              {view.name}
              <Room />
            </Txt>
            <Txt variant="sub" testID="shop-place">
              {view.place}
            </Txt>
            {props.categories ? (
              <Txt variant="sub" testID="shop-categories">
                {props.categories}
              </Txt>
            ) : null}
          </View>
          <Standing standing={view.standing} />
          <Details view={view} />
          {view.others.length > 0 ? <Branches others={view.others} branches={props.branches} /> : null}
          <Prices list={view.prices} prices={props.prices} />
          <Plans view={view} plans={props.plans} />
          {view.standing === "closed" ? (
            <StatusCard icon="shop" title={tb("shop.noReservations")} testID="shop-no-reservations">
              <Txt>{tb("shop.noReservationsBody")}</Txt>
            </StatusCard>
          ) : null}
          {props.changed && view.standing !== "closed" ? (
            <Txt variant="sub" testID="shop-confirm-pickup">
              {tb("shop.confirmPickup")}
            </Txt>
          ) : null}
          <Txt variant="section">{tb(props.changed ? "shop.reviewsHere" : "shop.reviews")}</Txt>
          <Reviews reviews={props.reviews} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: 12 },
  head: { gap: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  words: { flex: 1 },
});
