// B31 · La boutique (ux §27; spec §18, §20; FQ42, FQ44, FQ52; docs/plans/stage-2-app-storefront.md),
// as handoff 3's part 1 draws it (F56 Fiche, F57 Autre succursale, F58 Fermée aujourd'hui, F59
// Inactive ou restreinte): the branch's name and place, « Changer de succursale », what Mon Bro checked,
// the address, the landmark and the week, the categories, what the shop offers now, and the reviews of
// completed purchases. It draws only what the public projection says (T9); what waits for its data, or
// for a buyer's way to do it, is left out: Le Prix du Jour's card and the words on prices and stock
// (Stage 3), « Signaler cet avis » (the contract's report is the shop's), the shop's photo (no frame
// draws one). Every word comes from src/requests/shopWords.ts or strings/buyer.json.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import type { ShopReviewView, ShopView } from "../requests/shopWords.ts";
import { Button } from "../ui/Button.tsx";
import { ActionCard, Badge, Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";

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
  /** The page as last read, offline or after a failed read: when it was read (T49). */
  stale: { reason: "offline" | "failed"; refreshedAt: Said | null; onRetry: () => void } | null;
  /** Reached from another branch of the same shop (F57). */
  changed: boolean;
  /** « Électronique · Maison », once the catalog's names are read. */
  categories: string;
  reviews: ShopReviewsProps;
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
      testID={view ? "shop" : "shop-waiting"}
    >
      {stale ? (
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
          <Txt variant="section">{tb("shop.opportunities")}</Txt>
          {view.standing === "closed" ? (
            <StatusCard icon="shop" title={tb("shop.noReservations")} testID="shop-no-reservations">
              <Txt>{tb("shop.noReservationsBody")}</Txt>
            </StatusCard>
          ) : (
            <StatusCard icon="tag" title={tb("shop.noPlans")} testID="shop-no-plans">
              <Txt>{tb("shop.noPlansBody")}</Txt>
            </StatusCard>
          )}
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
  head: { gap: 4 },
  section: { gap: 8 },
});
