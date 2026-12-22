// B22 · reserving an offer and the reservation (ux §06, §15; spec §14; T1, T13, T24, T27, T71, T72;
// FQ46, FQ47; docs/plans/stage-2-app-reservations.md, part 7a), as handoff 3's frames draw them:
// - F37 · À retirer (`ReservationReview`): « Vérifier ma réservation », « Vérifie ton retrait », the
//   product with its catalog photo labelled, the card « À payer au retrait » with « Rien à payer
//   maintenant. », Quantité, the price's rows and Garantie, the branch's card with its address,
//   landmark, hours and "Voir la boutique" (B31), the deadline and how long the hold lasts, then
//   "Réserver".
// - F40 · Prix modifié: the old total struck through beside the new one, « Rien n’a encore été
//   réservé. », the box to tick, "Réserver" held until it's ticked, and "Refuser ce changement".
// - F42 · Rupture de stock: the offer's card with « Indisponible », « Ta réservation n’a pas été
//   créée. », "Réserver" held, and "Voir les autres offres". F42 draws sizes the buyer chooses; an
//   offer is one variant at the request's quantity, so its title says the article was reserved.
// - The reservation (`ReservationPage`): F39 · Réservation expirée, F41 · Annulée, F43 · Boutique
//   suspendue, and, built from components, the reservation to collect (F43 without its notice), with
//   "Annuler ma réservation" asked first, collected, resolved and held by a case. "Voir mon retrait"
//   (B23, slice 8a) opens Mon retrait; F43's "Ouvrir un dossier d’assistance" and, once a
//   case holds or resolved it, "Suivre mon dossier" lead to B30 (slice 10).
// Part 5 of handoff 4 (docs/plans/stage-2a-app-frames.md, 8.5a) draws the reservation again (F01 to
// F04): the product's condition in semibold, a second line of hours in the small type, « Voir la
// conversation » outlined and « Annuler ma réservation » a text button, the question on the neutral
// edge with « Garder ma réservation » outlined, a try with no answer in part 3's notice look.
// Every word comes from src/requests/reservationWords.ts or matchWords.ts; these screens only draw it.
import type { ComponentRef, ReactNode, Ref } from "react";
import { StyleSheet, useWindowDimensions, View, type Pressable } from "react-native";

import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, font, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { MediaHead } from "./Find.tsx";
import { DateLine } from "./Publish.tsx";

/** The product as the offer names it, beside its catalog photo labelled (T71, T72). */
export type ProductView = { title: string; photo: BuyerEntry; lines: readonly string[] };
/** The branch's card: « Wend Électronique · Pissy », the address, its landmark and the week. */
export type PickupView = { title: string; address: string; landmark: string | null; hours: readonly string[] };
export type RowView = { label: string; value: string };

/** What stopped the review: being read, offline or failed with nothing shown yet. */
export type ReviewStopped =
  | { kind: "loading" }
  | { kind: "offline" }
  /** `title`: too many tries, with the wait; otherwise the review couldn't be read. */
  | { kind: "failed"; title?: string | null | undefined; onRetry: () => void };

/** F37's review, as the preview answered it. */
export type ReviewView = {
  product: ProductView;
  pay: Said;
  rows: readonly RowView[];
  pickup: PickupView;
  deadline: Said;
  hold: string;
};

/** F40: the offer changed since the buyer saw it; nothing is reserved until the new total is ticked. */
export type ChangedView = {
  title: string;
  oldTotal: Said;
  newLabel: string;
  newTotal: Said;
  feeRows: readonly RowView[];
  tick: Said;
  /** The same total, other terms: the review's rows are shown too, so the change can be seen. */
  termsOnly: boolean;
  ticked: boolean;
  onTick: () => void;
  onRefuse: () => void;
};

/** F42: the units went to someone else before this reservation. */
export type StockView = { title: string; rows: readonly RowView[]; badge: string };

/** A notice under the review: a reservation sent and not answered (the same key is sent again), or
 * too many tries (`wait`, its title saying the wait, with no body). Part 3's notice look either way
 * (part 5's F03): the clock, the neutral edge; a try with no answer keeps its clock in the circle. */
export type ReviewNotice = { title: string; body: string | null; wait: boolean } | null;

type ReviewProps = {
  onBack: () => void;
  backLabel: string;
  stopped: ReviewStopped | null;
  review: ReviewView | null;
  changed: ChangedView | null;
  stock: StockView | null;
  product: ProductView | null;
  /** A refusal that ends the review, in its words, with « Revenir aux offres ». */
  refused: string | null;
  notice: ReviewNotice;
  busy: boolean;
  offline: boolean;
  /** « Réessayer » in place of "Réserver" once a try's answer was lost: the same key again. */
  unconfirmed: boolean;
  onReserve: () => void;
  onOthers: () => void;
  /** « Voir la boutique » (B31), where the offer names its branch's public page. */
  onShop?: (() => void) | undefined;
};

/** The reserved product's head (part 5's F01 to F03): its title and lines beside its photo, the
 * condition and quantity in semibold (`.mediahead .fine`). */
function ProductHead({ product, testID }: { product: ProductView; testID: string }) {
  return (
    <MediaHead photo={product.photo} testID={testID}>
      <Txt variant="section">{product.title}</Txt>
      {product.lines.map((line, index) => (
        <Txt key={line} variant="sub" style={index === 1 ? styles.semibold : undefined}>
          {line}
        </Txt>
      ))}
    </MediaHead>
  );
}

/** F37's forest card: « À payer au retrait », the amount, « Rien à payer maintenant. »; at the counter
 * (B23, part 5's F07) without the last line (`atCounter`; its `pay` heard without it too: `dueOf`). */
export function PayCard({ pay, atCounter = false }: { pay: Said; atCounter?: boolean }) {
  return (
    <View style={styles.pay} accessible accessibilityLabel={pay.spoken} testID="reserve-pay">
      <Txt tone="cream">{tb("reserve.payTitle")}</Txt>
      <Txt variant="amount" tone="cream" testID="reserve-pay-amount">
        {pay.text}
      </Txt>
      {atCounter ? null : <Txt tone="cream">{tb("reserve.payNothing")}</Txt>}
    </View>
  );
}

/** The branch's card: its name and zone, the address with its pin, the landmark, the week: its first
 * line beside the clock, the others in the small type under it (part 5's F01, F03, F07); then « Voir la
 * boutique » (B31, slice 9; handoff 3's F37, F43, F44) where its public page is known. */
export function PickupCard({ pickup, onShop }: { pickup: PickupView; onShop?: (() => void) | undefined }) {
  return (
    <Card testID="reserve-pickup">
      <Txt variant="section" accessibilityRole="header">
        {pickup.title}
      </Txt>
      <View style={styles.inline}>
        <Icon name="pin" color={color.forest} />
        <Txt style={styles.grow}>{pickup.address}</Txt>
      </View>
      {pickup.landmark ? <Txt variant="sub">{pickup.landmark}</Txt> : null}
      {pickup.hours.map((line, index) =>
        index === 0 ? (
          <View key={line} style={styles.inline}>
            <Icon name="clock" color={color.forest} />
            <Txt style={styles.grow}>{line}</Txt>
          </View>
        ) : (
          <Txt key={line} variant="sub">
            {line}
          </Txt>
        ),
      )}
      {onShop ? <Link label={tb("shop.open")} onPress={onShop} chevron testID="reserve-shop" /> : null}
    </Card>
  );
}

export function Deadline({ deadline, lines }: { deadline: Said; lines: readonly string[] }) {
  return (
    <View style={styles.stack} testID="reserve-deadline">
      <DateLine text={deadline.text} spoken={deadline.spoken} />
      {lines.map((line) => (
        <Txt key={line} variant="sub">
          {line}
        </Txt>
      ))}
    </View>
  );
}

/** F40's card: the old total struck through, the new one, the fees. */
/** F40 draws the old total beside the new one; the new one, in the amount's size, leaves the old too
 * little room on a narrower screen or with larger text (at 320 points « 125 000 F CFA » broke before
 * « CFA »), so below 360 points at the user's text size the two stack, each amount whole. */
const TOTALS_SIDE_BY_SIDE = 360;

function useTotalsStacked(): boolean {
  const { width, fontScale } = useWindowDimensions();
  return width / fontScale < TOTALS_SIDE_BY_SIDE;
}

function Changed({ changed }: { changed: ChangedView }) {
  const stacked = useTotalsStacked();
  return (
    <Card testID="reserve-changed">
      <Txt variant="section" accessibilityRole="header">
        {tb("reserve.checkTotal")}
      </Txt>
      <View style={stacked ? styles.stack : styles.beforeAfter} testID="reserve-totals">
        <View style={[styles.stack, !stacked && styles.grow]} accessible accessibilityLabel={changed.oldTotal.spoken}>
          <Txt variant="sub" style={styles.semibold}>
            {tb("reserve.oldTotal")}
          </Txt>
          <Txt variant="strong" style={styles.struck} testID="reserve-old-total">
            {changed.oldTotal.text}
          </Txt>
        </View>
        <View style={styles.stack} accessible accessibilityLabel={changed.newTotal.spoken}>
          <Txt variant="sub" style={styles.semibold}>
            {changed.newLabel}
          </Txt>
          <Txt variant="amount" testID="reserve-new-total">
            {changed.newTotal.text}
          </Txt>
        </View>
      </View>
      <Rows bare rows={changed.feeRows} testID="reserve-changed-fees" />
    </Card>
  );
}

/** B22 before reserving: F37, F40 and F42 by what the server answered. */
export function ReservationReview(props: ReviewProps) {
  const { review, changed, stock, refused, notice } = props;
  const held = props.offline || props.busy || (changed !== null && !changed.ticked);
  const dock = refused ? (
    <Button label={tb("reserve.backOffers")} onPress={props.onOthers} testID="reserve-others" />
  ) : stock ? (
    <Button label={tb("reserve.others")} onPress={props.onOthers} testID="reserve-others" />
  ) : review ? (
    <>
      <Button
        kind={props.unconfirmed ? "secondary" : "primary"}
        label={props.unconfirmed ? tb("reserve.retry") : tb("reserve.action")}
        onPress={props.onReserve}
        busy={props.busy}
        busyLabel={tb("reserve.reserving")}
        disabled={held}
        testID="reserve-confirm"
      />
      {changed ? (
        <Button
          kind="secondary"
          label={tb("reserve.refuse")}
          onPress={changed.onRefuse}
          disabled={props.busy}
          testID="reserve-refuse"
        />
      ) : null}
    </>
  ) : undefined;
  const title = stock
    ? stock.title
    : changed
      ? changed.title
      : refused
        ? tb("reserve.stoppedTitle")
        : tb("reserve.heading");
  return (
    <Screen
      title={tb("reserve.reviewTitle")}
      onBack={props.onBack}
      backLabel={props.backLabel}
      dock={dock}
      testID={stock ? "reserve-stock" : refused ? "reserve-refused" : changed ? "reserve-changed-page" : "reserve"}
    >
      <Txt variant="title" accessibilityRole="header">
        {title}
      </Txt>
      {props.stopped?.kind === "loading" ? <Txt variant="sub">{tb("reserve.loading")}</Txt> : null}
      {props.stopped?.kind === "offline" ? (
        <FailurePanel tone="stopped" icon="offline" title={tb("reserve.failedTitle")} testID="reserve-offline">
          {tb("reserve.failedBody")}
        </FailurePanel>
      ) : null}
      {props.stopped?.kind === "failed" ? (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={props.stopped.title ?? tb("reserve.failedTitle")}
          retry={{ label: tb("reserve.retry"), onPress: props.stopped.onRetry, testID: "reserve-retry-read" }}
          testID="reserve-failed"
        >
          {tb("reserve.failedBody")}
        </FailurePanel>
      ) : null}
      {refused ? (
        <StatusCard icon="info" title={refused} testID="reserve-refusal">
          {props.product ? <Txt variant="sub">{props.product.title}</Txt> : null}
        </StatusCard>
      ) : null}
      {stock && props.product ? (
        <>
          <Card testID="reserve-stock-card">
            <ProductHead product={props.product} testID="reserve-stock-head" />
            <Rows bare rows={stock.rows} testID="reserve-stock-rows" />
            <View style={styles.badges}>
              <Badge label={stock.badge} testID="reserve-stock-badge" />
            </View>
          </Card>
          <Txt>{tb("reserve.notCreated")}</Txt>
          <Button
            kind="secondary"
            label={tb("reserve.action")}
            onPress={() => undefined}
            disabled
            testID="reserve-held"
          />
        </>
      ) : null}
      {review && !stock && !refused ? (
        <>
          <ProductHead product={review.product} testID="reserve-head" />
          {changed ? (
            <>
              <Changed changed={changed} />
              {changed.termsOnly ? <Rows bare rows={review.rows} testID="reserve-rows" /> : null}
              <Txt variant="sub">{tb("reserve.nothingYet")}</Txt>
            </>
          ) : (
            <>
              <PayCard pay={review.pay} />
              <Rows bare rows={review.rows} testID="reserve-rows" />
            </>
          )}
          <PickupCard pickup={review.pickup} onShop={props.onShop} />
          {/* How long the hold lasts isn't said while nobody knows if it was made (part 5's F03). */}
          <Deadline
            deadline={review.deadline}
            lines={
              changed || props.unconfirmed ? [tb("reserve.deadlineEnds")] : [tb("reserve.deadlineEnds"), review.hold]
            }
          />
          {notice ? (
            <FailurePanel
              look="notice"
              tone={notice.wait ? "wait" : "stopped"}
              icon="clock"
              title={notice.title}
              testID="reserve-notice"
            >
              {notice.body ?? undefined}
            </FailurePanel>
          ) : null}
          {changed ? (
            <CheckRow
              label={changed.tick.text}
              spoken={changed.tick.spoken}
              checked={changed.ticked}
              onPress={changed.onTick}
              disabled={props.busy}
              testID="reserve-tick"
            />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

/** What the reservation's page shows at its top, by its state. */
export type ReservationStatus = {
  icon: "clock" | "check" | "info" | "warning";
  title: string;
  body?: string | undefined;
  line?: Said | undefined;
};

export type ReservationView = {
  badge: string;
  product: ProductView;
  /** The reservation to collect: what the counter collects, the branch, the deadline. */
  live: {
    pay: Said;
    pickup: PickupView;
    /** None while a case holds it: the deadline waits for the case's decision (spec §14, §17). */
    deadline: Said | null;
    created: Said;
  } | null;
  /** F43: the branch was suspended since (FQ46). */
  suspended: boolean;
  status: ReservationStatus | null;
  /** « Ta recherche peut reprendre »: the request's title and validity (F39, F41). */
  resume: { title: string; valid: Said; onResume: () => void } | null;
  seenAt: Said | null;
};

/** The cancellation, asked first, then sent; and what became of the last try. */
export type CancelProps = {
  /** Offered while the reservation reads reserved. */
  offered: boolean;
  asking: boolean;
  busy: boolean;
  notice: string | null;
  onAsk: () => void;
  onConfirm: () => void;
  onKeep: () => void;
};

type PageProps = {
  onBack: () => void;
  backLabel: string;
  view: ReservationView | null;
  stopped:
    { kind: "loading" } | { kind: "offline" } | { kind: "failed"; onRetry: () => void } | { kind: "gone" } | null;
  stale: ReactNode;
  cancel: CancelProps;
  /** « Annuler ma réservation », for the reader's focus to come back to it when the question closes. */
  openerRef?: Ref<ComponentRef<typeof Pressable> | null> | undefined;
  onConversation?: (() => void) | undefined;
  /** Slice 8a: to collect, « Voir mon retrait » in the dock opens B23 (F43). */
  onPickup?: (() => void) | undefined;
  /** « Voir la boutique » (B31), where the reservation names its branch's public page. */
  onShop?: (() => void) | undefined;
  /** Slice 10: F43's « Ouvrir un dossier d’assistance » while the shop is suspended; « Suivre mon
   * dossier » with the case's reference and date, once one holds the reservation or resolved it. */
  support?: { onOpen: (() => void) | null; follow: { line: Said; onPress: () => void } | null } | undefined;
  offline: boolean;
};

/** B22 / Ma réservation, by its state (F39, F41, F43; built from components: to collect, collected,
 * resolved, held by a case). */
export function ReservationPage(props: PageProps) {
  const {
    view,
    cancel,
    openerRef,
    onBack,
    backLabel,
    stale,
    stopped,
    onConversation,
    onPickup,
    onShop,
    support,
    offline,
  } = props;
  return (
    <Screen
      title={tb("reserve.pageTitle")}
      onBack={onBack}
      backLabel={backLabel}
      dock={
        // Not while the cancellation is asked, or under way: one question at a time.
        view && onPickup && !cancel.asking && !cancel.busy ? (
          <Button label={tb("pickup.open")} onPress={onPickup} testID="reservation-pickup" />
        ) : undefined
      }
      testID={view ? "reservation" : "reservation-waiting"}
    >
      {stale}
      {stopped?.kind === "loading" ? <Txt variant="sub">{tb("reserve.pageLoading")}</Txt> : null}
      {stopped?.kind === "gone" ? (
        <Notice icon="info" testID="reservation-gone">
          {tb("reserve.gone")}
        </Notice>
      ) : null}
      {stopped?.kind === "offline" ? (
        <FailurePanel tone="stopped" icon="offline" title={tb("reserve.pageFailed")} testID="reservation-offline">
          {tb("reserve.failedBody")}
        </FailurePanel>
      ) : null}
      {stopped?.kind === "failed" ? (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={tb("reserve.pageFailed")}
          retry={{ label: tb("reserve.retry"), onPress: stopped.onRetry, testID: "reservation-retry" }}
          testID="reservation-failed"
        >
          {tb("reserve.failedBody")}
        </FailurePanel>
      ) : null}
      {view ? (
        <>
          {view.seenAt ? (
            <DateLine text={view.seenAt.text} spoken={view.seenAt.spoken} testID="reservation-seen" />
          ) : null}
          <View style={styles.badges}>
            <Badge label={view.badge} testID="reservation-state" />
          </View>
          {view.suspended ? (
            <StatusCard icon="info" title={tb("reserve.suspendedTitle")} testID="reservation-suspended">
              <Txt>{tb("reserve.suspendedBody")}</Txt>
              {support?.onOpen ? <Txt variant="sub">{tb("reserve.suspendedHelp")}</Txt> : null}
            </StatusCard>
          ) : null}
          <ProductHead product={view.product} testID="reservation-head" />
          {view.status ? (
            <StatusCard
              icon={view.status.icon}
              title={view.status.title}
              edge={view.status.icon === "warning" ? "warn" : undefined}
              testID="reservation-status"
            >
              {view.status.body ? <Txt>{view.status.body}</Txt> : null}
              {view.status.line ? (
                <Txt variant="sub" accessibilityLabel={view.status.line.spoken}>
                  {view.status.line.text}
                </Txt>
              ) : null}
              {support?.follow ? (
                <Txt variant="sub" accessibilityLabel={support.follow.line.spoken} testID="reservation-case">
                  {support.follow.line.text}
                </Txt>
              ) : null}
            </StatusCard>
          ) : null}
          {view.live ? (
            <>
              <PayCard pay={view.live.pay} />
              <PickupCard pickup={view.live.pickup} onShop={onShop} />
              {view.live.deadline ? (
                <Deadline deadline={view.live.deadline} lines={[tb("reserve.deadlineEnds")]} />
              ) : null}
              <Txt variant="sub" accessibilityLabel={view.live.created.spoken} testID="reservation-created">
                {view.live.created.text}
              </Txt>
            </>
          ) : null}
          {view.resume ? (
            <Card testID="reservation-resume">
              <Txt variant="section" accessibilityRole="header">
                {tb("reserve.resumeTitle")}
              </Txt>
              <Txt variant="sub">{view.resume.title}</Txt>
              <Txt variant="sub" style={styles.semibold} accessibilityLabel={view.resume.valid.spoken}>
                {view.resume.valid.text}
              </Txt>
              <Button
                kind="secondary"
                label={tb("reserve.resume")}
                onPress={view.resume.onResume}
                testID="reservation-resume-open"
              />
            </Card>
          ) : null}
          {/* Not while the cancellation is asked: one question at a time (part 5's F02). */}
          {support?.follow && !cancel.asking ? (
            <Button
              kind="secondary"
              label={tb("support.follow")}
              onPress={support.follow.onPress}
              testID="reservation-follow"
            />
          ) : support?.onOpen && !cancel.asking ? (
            <Button
              kind="secondary"
              label={tb("support.openCase")}
              onPress={support.onOpen}
              testID="reservation-open-case"
            />
          ) : null}
          {onConversation && !cancel.asking ? (
            <Button
              kind="secondary"
              label={tb("reserve.conversation")}
              onPress={onConversation}
              testID="reservation-conversation"
            />
          ) : null}
          {cancel.notice ? (
            <StatusCard icon="warning" title={cancel.notice} edge="warn" testID="reservation-cancel-notice" />
          ) : null}
          {cancel.offered && !cancel.asking ? (
            <Button
              kind="text"
              label={tb("reserve.cancel")}
              onPress={cancel.onAsk}
              disabled={offline || cancel.busy}
              ref={openerRef}
              testID="reservation-cancel"
            />
          ) : null}
          {cancel.offered && cancel.asking ? (
            <StatusCard icon="warning" title={tb("reserve.cancelTitle")} testID="reservation-cancel-ask">
              <Txt>{tb("reserve.cancelBody")}</Txt>
              <Button
                label={tb("reserve.cancelConfirm")}
                onPress={cancel.onConfirm}
                busy={cancel.busy}
                busyLabel={tb("reserve.cancelling")}
                disabled={offline}
                testID="reservation-cancel-confirm"
              />
              <Button
                kind="secondary"
                label={tb("reserve.cancelKeep")}
                onPress={cancel.onKeep}
                disabled={cancel.busy}
                testID="reservation-cancel-keep"
              />
            </StatusCard>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  stack: { gap: 4 },
  grow: { flex: 1 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  semibold: { fontFamily: font.semibold },
  struck: { textDecorationLine: "line-through" },
  beforeAfter: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "flex-end" },
  pay: { backgroundColor: color.forest, borderRadius: radius.card, padding: 16, gap: 4 },
});
