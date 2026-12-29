// B31 · La boutique (ux §27; spec §18, §20; FQ42, FQ44, FQ52; docs/plans/stage-2-app-storefront.md),
// as handoff 3's part 1 draws it (F56 Fiche, F57 Autre succursale, F58 Fermée aujourd'hui, F59
// Inactive ou restreinte): the branch's name and place, « Changer de succursale », what Mon Bro checked,
// the address, the landmark and the week, the categories, its prices of the day (Stage 3, slice 4b), its Plans
// d'offre that run (Stage 6, slice 11), what the shop offers now, and the reviews of completed purchases. It draws only what the public projection
// says (T9); what waits for a buyer's way to do it is left out: « Signaler cet avis » (the contract's report
// is the shop's), and the shop's photo (no frame draws one). Every word comes from
// src/requests/shopWords.ts, src/daily/dayWords.ts or strings/buyer.json.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import type { ShopReviewView, ShopView } from "../requests/shopWords.ts";
import { Button } from "../ui/Button.tsx";
import { ActionCard, Badge, Card, FailurePanel, Notice, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen, useLabAnchor } from "../ui/Screen.tsx";
import { hairline } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { KeptLine, PageHeart, type HeartProps } from "./Heart.tsx";
import { Simulated } from "./Payments.tsx";
import { PlanTile } from "./PlanTile.tsx";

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
  /** Its prices of the day: whether all are shown or the first three, and one pack's comparison. */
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
      <Button
        kind="secondary"
        icon="shop"
        label={tb("shop.change")}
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

/** One review (F56): « Achat vérifié » with the purchase's month, the five ratings kept apart (spec
 * §20), the text, then the shop's one response. */
function Review({ review }: { review: ShopReviewView }) {
  return (
    <Card testID={`shop-review-${review.id}`}>
      <Badge label={tb("receipt.verified")} />
      <Txt variant="fine">{review.month}</Txt>
      <Rows bare rows={review.rows} closed={review.text !== null || review.response !== null} />
      {review.text ? <Txt>{review.text}</Txt> : null}
      {review.response ? (
        <>
          <Txt variant="strong">{tb("shop.response")}</Txt>
          <Txt>{review.response}</Txt>
        </>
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

/** The latest prices shown before « Voir tous les prix », as the shop's public page shows them (W03); and the plans
 * soonest to close, before « Voir tout ». */
const FIRST_PRICES = 3;
const FIRST_PLANS = 3;

/** The shop's prices of the day (Stage 3, slice 4b; spec §18), in handoff 6's plain lines (its F20): the
 * exact pack, the price, when it was confirmed, and « Comparer ». One with none says nothing of them. */
function Prices({ list, prices }: { list: ShopView["prices"]; prices: ShopPageProps["prices"] }) {
  const stacked = useStacked();
  // The Lab's « Plusieurs prix » state opens at the list (src/ui/Screen.tsx `OpensAtAnchor`).
  const anchor = useLabAnchor();
  if (list.length === 0) return null;
  const shown = prices.all ? list : list.slice(0, FIRST_PRICES);
  return (
    <View ref={anchor} testID="shop-prices">
      <Txt variant="section" accessibilityRole="header">
        {tb("daily.title")}
      </Txt>
      <Txt variant="sub">{tb("daily.retail")}</Txt>
      {shown.map((one) => (
        <View key={one.id} style={[styles.price, stacked && styles.stacked]} testID={`shop-price-${one.id}`}>
          <View accessible accessibilityLabel={one.spoken} style={stacked ? undefined : styles.words}>
            <Txt variant="strong">{one.title}</Txt>
            {one.detail === "" ? null : <Txt variant="sub">{one.detail}</Txt>}
            <Txt variant="strong">{one.amount}</Txt>
            <Txt variant="sub">{one.says}</Txt>
          </View>
          <Link
            label={tb("daily.compare")}
            accessibilityLabel={tb("daily.compareOf", { product: one.title })}
            onPress={() => {
              prices.onCompare(one.variantId);
            }}
            style={stacked ? undefined : styles.compare}
            testID={`shop-compare-${one.id}`}
          />
        </View>
      ))}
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
    <View ref={anchor} style={styles.plans} testID="shop-plans">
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

/** The address with its landmark, and the week, closed today said inside it (F58). */
function Details({ view }: { view: ShopView }) {
  return (
    <Card testID="shop-details">
      <Txt variant="section">{tb("shop.address")}</Txt>
      <Txt testID="shop-address">{view.address}</Txt>
      <Txt variant="sub" testID="shop-landmark">
        {view.landmark}
      </Txt>
      <Txt variant="section">{tb("shop.hours")}</Txt>
      {view.hours.length === 0 ? <Txt variant="sub">{tb("shop.noHours")}</Txt> : null}
      {view.hours.map((line, index) => (
        <Txt key={line} variant={index === 0 ? "body" : "sub"} testID={`shop-hours-${String(index)}`}>
          {line}
        </Txt>
      ))}
      {view.closed ? (
        <StatusCard inside icon="clock" title={tb("shop.closedToday")} testID="shop-closed-today">
          <Txt accessibilityLabel={view.closed.next.spoken}>{view.closed.next.text}</Txt>
          <Txt variant="sub">{view.closed.today}</Txt>
        </StatusCard>
      ) : null}
    </Card>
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
          <View style={styles.head}>
            <Txt variant="title" testID="shop-name">
              {view.name}
            </Txt>
            <Txt variant="sub" testID="shop-place">
              {view.place}
            </Txt>
          </View>
          {view.others.length > 0 ? <Branches others={view.others} branches={props.branches} /> : null}
          <StatusCard
            icon={view.standing === "closed" ? "shop" : "check"}
            edge={view.standing === "closed" ? undefined : "confirmed"}
            title={tb(`shop.standing.${view.standing}.title`)}
            testID="shop-standing"
          >
            <Txt>{tb(`shop.standing.${view.standing}.line`)}</Txt>
          </StatusCard>
          <Details view={view} />
          {props.categories ? (
            <View style={styles.section}>
              <Txt variant="section">{tb("shop.categories")}</Txt>
              <Txt testID="shop-categories">{props.categories}</Txt>
            </View>
          ) : null}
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
  plans: { gap: 12 },
  head: { gap: 4 },
  section: { gap: 8 },
  words: { flex: 1 },
  compare: { alignSelf: "center" },
  price: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: hairline.row,
  },
  stacked: { flexDirection: "column", alignItems: "flex-start", gap: 0 },
});
