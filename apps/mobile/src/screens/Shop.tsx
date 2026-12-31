// B31 · La boutique (ux §27; spec §18, §20; FQ42, FQ44, FQ52; docs/plans/stage-2-app-storefront.md), under the founder's
// design rules of 29 December 2026 (ADR-088) and their drawing of the 31st (ADR-100; docs/plans/
// stage-6-app-mes-boutiques.md): its photo, or its first letter; its name, what it sells and its zone; « Suivre la
// boutique », the page's one filled button; where it is and whether it's open; its Plans
// d'offre and what it sells, each on the card its own page draws; then the reviews of completed purchases. Nothing is said
// of what it doesn't have. It draws only what the projection says (T9); « Signaler cet avis » is left out (the contract's
// report is the shop's). Every word comes from src/requests/shopWords.ts, src/daily/dayWords.ts or strings/buyer.json.
import { useRef, type ComponentRef, type Ref } from "react";
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import type { ShopReviewView, ShopView } from "../requests/shopWords.ts";
import { Button } from "../ui/Button.tsx";
import { ActionCard, Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { ProductPhotos } from "../ui/CatalogPhotos.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen, useLabAnchor } from "../ui/Screen.tsx";
import { ShopFace } from "../ui/ShopFace.tsx";
import { color } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { photosWords } from "./Find.tsx";
import { KeptLine, type HeartProps } from "./Heart.tsx";
import { Packs } from "./PackTile.tsx";
import { Simulated } from "./Payments.tsx";
import { Panel } from "./PlanParts.tsx";
import { PlanTile } from "./PlanTile.tsx";
import { ShareButton } from "./Share.tsx";
import { StopFollowing, type StopFollowingProps } from "./ShopRows.tsx";
import { ShopSays, type ShopSaysView } from "./ShopSays.tsx";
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
  /** Follows the shop (ADR-100); null until it's known whether it's followed. */
  follow: HeartProps | null;
  /** « Ne plus suivre … ? », once « Boutique suivie » is pressed. */
  stop: StopFollowingProps;
  /** What it tells of itself, in its own words; null when it says nothing. */
  says?: ShopSaysView | null | undefined;
  /** « Partager »: its public page's address; null without one. */
  onShare: (() => void) | null;
  /** Reached from another branch of the same shop (F57). */
  changed: boolean;
  reviews: ShopReviewsProps;
  /** What it sells: whether all are shown or the first four, and one product's page at this shop. */
  products: { all: boolean; onAll: () => void; onOpen: (variantId: string) => void };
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

/** The shop's photos at the top, each opening large. A shop that welcomes no buyer for now shows none, as on its public
 * page (F59). */
function Photos({ view }: { view: ShopView }) {
  const { photos } = view;
  if (photos.length === 0) return null;
  const words = photosWords();
  return (
    <ProductPhotos
      photos={photos.map((photo) => ({
        ...photo,
        kind: null,
        spoken: tb("shop.photoOf", { name: view.name }),
      }))}
      size="shop"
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

/** Nothing before they're read, and nothing for a shop without any. */
function Reviews({ reviews, here }: { reviews: ShopReviewsProps; here: boolean }) {
  if (reviews.kind === "loading") return null;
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
  if (reviews.items.length === 0) return null;
  return (
    <>
      <Txt variant="section">{tb(here ? "shop.reviewsHere" : "shop.reviews")}</Txt>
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

/** What is shown of its products before « Voir tout », two rows of them; and the plans soonest to close. */
const FIRST_PRODUCTS = 4;
const FIRST_PLANS = 3;

/** What the shop sells (spec §18; ADR-100): each product's photo, its name, this shop's price and when it was confirmed
 * (T4), the whole card opening it at this shop. */
function Products({ view, products }: { view: ShopView; products: ShopPageProps["products"] }) {
  const { products: list, productCount } = view;
  // The Lab's « Plusieurs prix » state opens at the list (src/ui/Screen.tsx `OpensAtAnchor`).
  const anchor = useLabAnchor();
  if (list.length === 0) return null;
  const shown = products.all ? list : list.slice(0, FIRST_PRODUCTS);
  return (
    <View ref={anchor} style={styles.group} testID="shop-products">
      <Txt variant="section" accessibilityRole="header">
        {tb("shop.products")}
      </Txt>
      <Packs packs={shown} onOpen={products.onOpen} />
      {shown.length < list.length ? (
        <Link
          label={tb("shop.productsAll")}
          accessibilityLabel={tb("shop.productsAllSpoken")}
          role="button"
          onPress={products.onAll}
          testID="shop-products-all"
        />
      ) : list.length < productCount ? (
        <Txt variant="sub">{tb("shop.productsFirst", { count: list.length })}</Txt>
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
        {tb("plans.title")}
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

/** Where it is, whether it's open now, and its week (F58). Its phone is on no page (T13; the founder, 31 December 2026:
 * « No number for now »). */
function Details({ view }: { view: ShopView }) {
  const hours = view.open === null ? view.hours : [view.open, ...view.hours];
  if (view.address === null && view.landmark === null && hours.length === 0) return null;
  return (
    <Card testID="shop-details">
      <Whereabouts address={view.address} landmark={view.landmark} hours={hours} id="shop" />
    </Card>
  );
}

/** What limits a shop, on a card of its own; « Boutique vérifiée » is under its name. */
function Standing({ standing }: { standing: ShopView["standing"] }) {
  if (standing === "verified") return null;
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

/** Its name, what it sells and its zone, « Boutique vérifiée »; beside its first letter when it has no photo. */
function Head({ view }: { view: ShopView }) {
  return (
    <View style={styles.head}>
      {view.photos.length === 0 ? <ShopFace name={view.name} photo={null} size={72} /> : null}
      <View style={styles.names}>
        <Txt variant="title" testID="shop-name">
          {view.name}
          <Room />
        </Txt>
        <Txt variant="sub" testID="shop-place">
          {view.line}
          <Room />
        </Txt>
        {view.standing === "verified" ? (
          <View
            style={styles.line}
            accessible
            accessibilityLabel={`${tb("shop.standing.verified.title")}. ${tb("shop.standing.verified.line")}`}
            testID="shop-standing"
          >
            <Icon name="check" color={color.forest} size={18} />
            <Txt variant="fine" tone="forest" style={styles.words}>
              {tb("shop.standing.verified.title")}
              <Room />
            </Txt>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** « Suivre la boutique », the page's one filled button; once it's followed, « Boutique suivie », outlined and checked. */
const Follow = ({ follow, ref }: { follow: HeartProps; ref: Ref<ComponentRef<typeof View> | null> }) =>
  follow.kept ? (
    <Button
      ref={ref}
      kind="secondary"
      icon="check"
      label={tb("follow.pageFollowed")}
      spoken={tb("follow.pageFollowedSpoken")}
      onPress={follow.onPress}
      testID="shop-follow"
    />
  ) : (
    <Button ref={ref} icon="plus" label={tb("follow.page")} onPress={follow.onPress} testID="shop-follow" />
  );

/** B31 · La boutique. */
export function ShopPage(props: ShopPageProps) {
  const { view, stopped, stale } = props;
  const followRef = useRef<ComponentRef<typeof View>>(null);
  return (
    <>
      <Screen
        title={tb("shop.pageTitle")}
        onBack={props.onBack}
        backLabel={tb("shop.pageTitle")}
        action={
          view && props.onShare ? (
            <ShareButton label={tb("shop.share")} onPress={props.onShare} testID="shop-share" />
          ) : undefined
        }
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
            <Head view={view} />
            {/* A shop that welcomes no buyer for now isn't followed from here; who follows it may stop. */}
            {props.follow && (view.standing !== "closed" || props.follow.kept) ? (
              <View style={styles.follow}>
                <Follow ref={followRef} follow={props.follow} />
                <KeptLine heart={props.follow} added={tb("follow.added")} />
              </View>
            ) : null}
            <Standing standing={view.standing} />
            <Details view={view} />
            {props.says && view.standing !== "closed" ? <ShopSays says={props.says} itself testID="shop-says" /> : null}
            {view.others.length > 0 ? <Branches others={view.others} branches={props.branches} /> : null}
            <Plans view={view} plans={props.plans} />
            <Products view={view} products={props.products} />
            {props.changed && view.standing !== "closed" ? (
              <Txt variant="sub" testID="shop-confirm-pickup">
                {tb("shop.confirmPickup")}
              </Txt>
            ) : null}
            <Reviews reviews={props.reviews} here={props.changed} />
          </>
        ) : null}
      </Screen>
      <StopFollowing {...props.stop} openerRef={followRef} />
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  names: { flex: 1, gap: 2 },
  follow: { gap: 8 },
  line: { flexDirection: "row", alignItems: "center", gap: 6 },
  words: { flex: 1 },
});
