// B22 and B23 · reserving an offer, then the reservation and its code on one page (ux §06, §15; spec §14;
// T1, T13, T24, T27, T71, T72; FQ46, FQ47, FQ50; docs/plans/simple-reservation.md). The founder's words of
// 23 December: « One page: the amount, the shop, the deadline, then the code. »
// - `ReservationReview`: « Vérifier ma réservation » (F37): the product, « À payer au retrait » with « Rien
//   à payer maintenant. », the price's rows and the warranty, the shop's card with « Voir la boutique »
//   (B31), the deadline and that it's kept until then, then "Réserver". Its price changed since (F40): the
//   old total struck through beside the new one, the box to tick, "Réserver" held until it's ticked, and
//   "Refuser ce changement". Its units gone (F42): said in the title, with "Voir les autres offres".
// - `ReservationPage`: « Ma réservation »: the product, the amount, the shop, the deadline, the code's card
//   (src/screens/Pickup.tsx), then the conversation, « Signaler un problème » (B30), "Annuler ma
//   réservation", asked first, and the reference. Held by a case or ended (F39, F41, F46, F47): one status
//   saying what happened, and the way on: its receipt, its case, or the request it released. The shop
//   suspended since (F43): a notice above, everything else as it was. Not read now (F48): as last read,
//   with when, its code masked.
// Handoff 4's part 5 (F01 to F10) draws these parts; one page in place of its two is the founder's.
// Every word comes from src/requests/reservationWords.ts, pickupWords.ts or matchWords.ts; these screens
// only draw it.
import type { ComponentRef, Ref } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import type { ReservationView } from "../requests/pickupWords.ts";
import type { ProductView } from "../requests/reservationWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { CheckRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { News } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, font, ground, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto } from "./Find.tsx";
import { Simulated } from "./Payments.tsx";
import { CodeCard, MaskedCode, type CodeProps } from "./Pickup.tsx";
import { StateHead } from "./PlanParts.tsx";
import { Whereabouts } from "./Whereabouts.tsx";

/** The branch's card: « Wend Électronique · Pissy », the address, its landmark and the week. */
export type PickupView = {
  title: string;
  address: string;
  landmark: string | null;
  /** « Ancienne adresse : Rue du marché », once the shop has moved (FQ176). */
  before?: string | null;
  hours: readonly string[];
  /** « Cette boutique n’est pas dans tes zones habituelles. » (T18), at a price of the day. */
  note?: string | null;
};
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
  /** Null while the quantity typed isn't one. */
  pay: Said | null;
  rows: readonly RowView[];
  pickup: PickupView;
  deadline: Said;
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

/** A pickup outside the buyer's zones, to accept before "Réserver" (T18). */
export type TickView = { label: string; ticked: boolean; onTick: () => void };

/** F42: the units went to someone else before this reservation, or fewer are left than asked. */
export type StockView = { title: string };

/** A notice under the review: a reservation sent and not answered (the same key is sent again), or
 * too many tries (`wait`, its title saying the wait, with no body). Part 3's notice look either way
 * (part 5's F03): the clock, the neutral edge; a try with no answer keeps its clock in the circle. */
export type ReviewNotice = { title: string; body: string | null; wait: boolean } | null;

/** How many, at a price of the day or a private answer (FQ115): B06's field. */
export type QuantityField = {
  value: string;
  onChange: (text: string) => void;
  /** « Il n’en reste que 2. », or one that can't be asked for. */
  error: string | undefined;
  hint: string;
};

type ReviewProps = {
  onBack: () => void;
  backLabel: string;
  stopped: ReviewStopped | null;
  review: ReviewView | null;
  changed: ChangedView | null;
  accept?: TickView | null;
  stock: StockView | null;
  product: ProductView | null;
  /** A refusal that ends the review, in its words, with « Revenir aux offres ». */
  refused: string | null;
  /** The way on once refused or out of units, at a price: « Revenir aux prix ». */
  onward?: string;
  quantity?: QuantityField | null;
  /** The server hasn't judged that quantity yet. */
  waiting?: boolean;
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

/** The product reserved or bought: its photo (T71), its title, then its lines, as a plan's pages draw theirs
 * (`ProductRow`). The words alone at large text, which need the whole line (T51), or when the catalog has no photo
 * (ADR-067). */
export function ProductHead({ product, testID }: { product: ProductView; testID: string }) {
  const stacked = useStacked();
  return (
    <View style={styles.product} testID={testID}>
      {product.photo.image && !stacked ? <EntryPhoto entry={product.photo} size="row" /> : null}
      <View style={styles.grow}>
        <Txt variant="section">
          {product.title}
          <Room />
        </Txt>
        {product.lines.map((line) => (
          <Txt key={line} variant="sub">
            {line}
          </Txt>
        ))}
      </View>
    </View>
  );
}

/** What's to pay at the counter, on the ground a plan's pages give their amount: « À payer au retrait », the sum
 * and, before reserving (`before`), « Rien à payer maintenant. », heard the same way (`payOf`, `dueOf`). */
function PayCard({ pay, before = false }: { pay: Said; before?: boolean }) {
  const stacked = useStacked();
  return (
    <View style={styles.pay} accessible accessibilityLabel={pay.spoken} testID="reserve-pay">
      <Txt>{tb("reserve.payTitle")}</Txt>
      {/* At large text a size smaller, so that the sum and its « F CFA » stay on one line (T51). */}
      <Txt variant={stacked ? "section" : "amount"} testID="reserve-pay-amount">
        {pay.text}
        <Room />
      </Txt>
      {before ? <Txt variant="sub">{tb("reserve.payNothing")}</Txt> : null}
    </View>
  );
}

/** Where to collect: the branch's name and zone, its address with the pin and its landmark, its week with the clock.
 * The whole card opens « La boutique » (B31) where its public page is known. */
function PickupCard({ pickup, onShop }: { pickup: PickupView; onShop?: (() => void) | undefined }) {
  const words = (
    <Card testID="reserve-pickup">
      <View style={styles.inline}>
        <Txt variant="section" accessibilityRole={onShop ? undefined : "header"} style={styles.grow}>
          {pickup.title}
          <Room />
        </Txt>
        {onShop ? <Icon name="forward" color={color.ink} /> : null}
      </View>
      <Whereabouts
        address={pickup.address}
        landmark={pickup.landmark}
        before={pickup.before}
        hours={pickup.hours}
        id="reserve"
      />
      {pickup.note ? <Txt testID="reserve-outside">{pickup.note}</Txt> : null}
    </Card>
  );
  return onShop ? (
    <Pressable
      onPress={onShop}
      accessibilityRole="link"
      accessibilityLabel={[
        tb("shop.open"),
        ...[pickup.title, pickup.address, pickup.landmark, pickup.before],
        ...[...pickup.hours, pickup.note],
      ]
        .filter(Boolean)
        .join(". ")}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
      testID="reserve-shop"
    >
      {words}
    </Pressable>
  ) : (
    words
  );
}

/** « À retirer avant le 3 décembre à 14 h », to the hour (T4); before reserving, that the shop keeps the goods until
 * then (FQ47). */
function Deadline({ deadline, kept = false }: { deadline: Said; kept?: boolean }) {
  const line = (
    <View style={styles.inline} accessible accessibilityLabel={deadline.spoken} testID="reserve-deadline">
      <Icon name="clock" color={color.forest} />
      <Txt variant="strong" style={styles.grow}>
        {deadline.text}
        <Room />
      </Txt>
    </View>
  );
  return kept ? (
    <View style={styles.stack}>
      {line}
      <Txt variant="sub">{tb("reserve.kept")}</Txt>
    </View>
  ) : (
    line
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
      {changed.feeRows.length > 0 ? <Rows bare rows={changed.feeRows} testID="reserve-changed-fees" /> : null}
    </Card>
  );
}

/** B22 before reserving: F37, F40 and F42 by what the server answered. */
export function ReservationReview(props: ReviewProps) {
  const { review, changed, accept, stock, refused, notice } = props;
  const held =
    props.offline ||
    props.busy ||
    props.waiting === true ||
    (changed !== null && !changed.ticked) ||
    accept?.ticked === false;
  const cutOff = props.offline && review !== null && !stock && !refused;
  useAnnounce(cutOff ? "offline" : null, `${tb("reserve.offlineTitle")}. ${tb("reserve.offlineBody")}`);
  // The boxes it waits for, which can be under the bar: said over « Réserver ».
  const unticked = [changed?.ticked, accept?.ticked].filter((one) => one === false).length;
  const waits =
    unticked === 0 || props.offline || props.busy || props.waiting === true
      ? null
      : tb(unticked === 1 ? "reserve.tickFirst" : "reserve.tickBoth");
  const onward = props.onward ?? tb(refused ? "reserve.backOffers" : "reserve.others");
  const dock =
    refused || stock ? (
      <Button label={onward} onPress={props.onOthers} testID="reserve-others" />
    ) : review ? (
      <>
        {waits ? (
          <Txt variant="sub" style={styles.waits} testID="reserve-waits">
            {waits}
          </Txt>
        ) : null}
        <Button
          kind={props.unconfirmed ? "secondary" : "primary"}
          label={props.unconfirmed ? tb("reserve.retry") : tb("reserve.action")}
          onPress={props.onReserve}
          busy={props.busy}
          busyLabel={tb("reserve.reserving")}
          disabled={held}
          {...(waits ? { hint: waits } : {})}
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
  // The page's own title says it when there's only the reservation to check.
  const title = stock ? stock.title : changed ? changed.title : refused ? tb("reserve.stoppedTitle") : null;
  return (
    <Screen
      title={tb("reserve.reviewTitle")}
      onBack={props.onBack}
      backLabel={props.backLabel}
      dock={dock}
      testID={stock ? "reserve-stock" : refused ? "reserve-refused" : changed ? "reserve-changed-page" : "reserve"}
    >
      {title ? (
        <Txt variant="title" accessibilityRole="header" testID="reserve-title">
          {title}
        </Txt>
      ) : null}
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
          <ProductHead product={props.product} testID="reserve-stock-head" />
          <Txt>{tb("reserve.notCreated")}</Txt>
        </>
      ) : null}
      {review && !stock && !refused ? (
        <>
          <ProductHead product={review.product} testID="reserve-head" />
          {props.quantity ? (
            <TextField
              label={tb("compose.quantity")}
              value={props.quantity.value}
              onChange={props.quantity.onChange}
              error={props.quantity.error}
              hint={props.quantity.hint}
              keyboardType="number-pad"
              maxLength={2}
              editable={!props.busy}
              selectsAll
              testID="reserve-quantity"
            />
          ) : null}
          {changed ? (
            <>
              <Changed changed={changed} />
              {changed.termsOnly ? <Rows bare rows={review.rows} testID="reserve-rows" /> : null}
              <Txt variant="sub">{tb("reserve.nothingYet")}</Txt>
            </>
          ) : (
            <>
              {review.pay ? <PayCard pay={review.pay} before /> : null}
              {review.rows.length > 0 ? <Rows bare rows={review.rows} testID="reserve-rows" /> : null}
            </>
          )}
          <PickupCard pickup={review.pickup} onShop={props.onShop} />
          {/* Not said while nobody knows if it was made (part 5's F03), nor of a price to look at again. */}
          <Deadline deadline={review.deadline} kept={!changed && !props.unconfirmed} />
          <News said={notice?.title ?? null} sending={props.busy}>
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
          </News>
          {cutOff ? (
            <FailurePanel
              look="notice"
              tone="stopped"
              icon="offline"
              title={tb("reserve.offlineTitle")}
              testID="reserve-cut-off"
            >
              {tb("reserve.offlineBody")}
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
          {accept ? (
            <CheckRow
              label={accept.label}
              checked={accept.ticked}
              onPress={accept.onTick}
              disabled={props.busy}
              testID="reserve-accept"
            />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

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
  view: ReservationView | null;
  stopped:
    { kind: "loading" } | { kind: "offline" } | { kind: "failed"; onRetry: () => void } | { kind: "gone" } | null;
  /** Shown as last read (F48): why, and the server's time of that answer (null if unknown). */
  stale: { reason: "offline" | "failed"; refreshedAt: Said | null } | null;
  code: CodeProps;
  cancel: CancelProps;
  /** « Annuler ma réservation » and « Obtenir un nouveau code », for the reader's focus to come back to
   * each when its question closes. */
  cancelRef?: Ref<ComponentRef<typeof Pressable> | null> | undefined;
  reissueRef?: Ref<ComponentRef<typeof Pressable> | null> | undefined;
  /** Its thread with the shop, still linked (spec §14). */
  onConversation?: (() => void) | undefined;
  /** « Voir la boutique » (B31), where the reservation names its branch's public page. */
  onShop?: (() => void) | undefined;
  /** « Signaler un problème » (B30), while it can be collected. */
  onReport?: (() => void) | undefined;
  /** « Obtenir de l’aide », in its place for one a plan made: about its payment, where its money is. */
  onHelp?: (() => void) | undefined;
  /** Its payment is the simulated partner's (T44). */
  simulated?: boolean;
  /** « Suivre mon dossier », with the case's reference and date, once one holds or resolved it. */
  follow?: { line: Said; onPress: () => void } | null | undefined;
  /** « Reprendre ma recherche »: the request it released. */
  onResume: () => void;
  /** « Voir mon reçu » (B24). */
  onReceipt: () => void;
  /** « Voir mon paiement » (B28), once one a plan made is over. */
  onPayment?: (() => void) | undefined;
  /** « Réessayer » while the page shows what was last read. */
  onRetry: () => void;
  offline: boolean;
};

/** What happened to it, by its state (F39, F41, F46, F47), with the case that holds or resolved it. One that's over
 * says so alone at the head of its page, as a plan that's over does; one still to collect, on a card over the rest. */
function Happened({
  status,
  caseLine,
  over,
}: {
  status: NonNullable<ReservationView["status"]>;
  caseLine: Said | null;
  over: boolean;
}) {
  if (over)
    return (
      <View testID="reservation-status">
        <StateHead plain icon={status.icon} title={status.title} line={status.body} />
        {status.line ? (
          <Txt variant="sub" style={styles.centred} accessibilityLabel={status.line.spoken} testID="reservation-when">
            {status.line.text}
          </Txt>
        ) : null}
        {caseLine ? (
          <Txt variant="sub" style={styles.centred} accessibilityLabel={caseLine.spoken} testID="reservation-case">
            {caseLine.text}
          </Txt>
        ) : null}
      </View>
    );
  return (
    <StatusCard icon={status.icon} title={status.title} edge={status.edge} testID="reservation-status">
      {status.body ? <Txt>{status.body}</Txt> : null}
      {status.line ? (
        <Txt variant="sub" accessibilityLabel={status.line.spoken} testID="reservation-when">
          {status.line.text}
        </Txt>
      ) : null}
      {caseLine ? (
        <Txt variant="sub" accessibilityLabel={caseLine.spoken} testID="reservation-case">
          {caseLine.text}
        </Txt>
      ) : null}
    </StatusCard>
  );
}

/** « Ma réservation »: to collect, with its code; held by a case; or what became of it. */
export function ReservationPage({
  onBack,
  view,
  stopped,
  stale,
  code,
  cancel,
  cancelRef,
  reissueRef,
  onConversation,
  onShop,
  onReport,
  onHelp,
  simulated = false,
  follow,
  onResume,
  onReceipt,
  onPayment,
  onRetry,
  offline,
}: PageProps) {
  // One question at a time (part 5's F02): while one is asked, the page's other ways wait.
  const asked = cancel.asking || cancel.busy || code.reissue.asking;
  const dock =
    !view || asked ? undefined : follow ? (
      <Button label={tb("support.follow")} onPress={follow.onPress} testID="reservation-follow" />
    ) : view.toReceipt ? (
      <Button label={tb("pickup.receipt")} onPress={onReceipt} testID="reservation-receipt" />
    ) : view.toPayment && onPayment ? (
      <Button label={tb("plan.participation.payment")} onPress={onPayment} testID="reservation-payment" />
    ) : undefined;
  return (
    <Screen
      title={tb("reserve.pageTitle")}
      onBack={onBack}
      backLabel={tb("reserve.pageTitle")}
      dock={dock}
      testID={view ? `reservation-${view.kind}` : "reservation-waiting"}
    >
      {stale ? (
        <FailurePanel
          tone="wait"
          icon={stale.reason === "offline" ? "offline" : "warning"}
          title={stale.reason === "offline" ? tb("home.offlineTitle") : tb("reserve.pageFailed")}
          when={stale.refreshedAt ?? undefined}
          retry={{ label: tb("reserve.retry"), onPress: onRetry, testID: "reservation-refresh" }}
          testID="reservation-stale"
        />
      ) : null}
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
          {simulated ? <Simulated /> : null}
          {/* Said by « À retirer avant le … » when there's a deadline. */}
          {view.badge && !view.deadline ? (
            <View style={styles.badges}>
              <Badge label={view.badge} testID="reservation-state" />
            </View>
          ) : null}
          {view.suspended ? (
            <StatusCard icon="info" title={tb("reserve.suspendedTitle")} testID="reservation-suspended">
              <Txt>{view.suspended}</Txt>
            </StatusCard>
          ) : null}
          {view.status ? <Happened status={view.status} caseLine={follow?.line ?? null} over={!view.pay} /> : null}
          <ProductHead product={view.product} testID="reservation-head" />
          {view.pay ? <PayCard pay={view.pay} /> : null}
          {view.parts.length > 0 ? (
            <Rows
              bare
              plain
              rows={view.parts.map(({ label, amount, testID }) => ({
                label,
                value: amount.text,
                spoken: amount.spoken,
                testID,
              }))}
            />
          ) : null}
          {view.pickup ? <PickupCard pickup={view.pickup} onShop={onShop} /> : null}
          {view.deadline ? <Deadline deadline={view.deadline} /> : null}
          {view.check ? (
            <CodeCard check={view.check} howTo={view.howTo} code={code} quiet={asked} openerRef={reissueRef} />
          ) : null}
          {view.code === "masked" ? <MaskedCode online={stale?.reason === "failed"} /> : null}
          {view.resume ? (
            <Card testID="reservation-resume">
              <Txt variant="section" accessibilityRole="header">
                {tb("reserve.resumeTitle")}
              </Txt>
              <Txt variant="sub">{view.resume.title}</Txt>
              <Txt variant="sub" style={styles.semibold} accessibilityLabel={view.resume.valid.spoken}>
                {view.resume.valid.text}
              </Txt>
              <Button label={tb("reserve.resume")} onPress={onResume} testID="reservation-resume-open" />
            </Card>
          ) : null}
          <Txt variant="sub" accessibilityLabel={view.reference.spoken} testID="reservation-reference">
            {view.reference.text}
          </Txt>
          {onConversation && !asked ? (
            <Link
              label={tb("reserve.conversation")}
              chevron
              onPress={onConversation}
              testID="reservation-conversation"
            />
          ) : null}
          {onReport && !asked ? (
            <Link label={tb("support.report")} chevron onPress={onReport} testID="reservation-report" />
          ) : null}
          {onHelp && !asked ? (
            <Link label={tb("payments.help")} chevron onPress={onHelp} testID="reservation-help" />
          ) : null}
          {/* Its case has the bar at the foot. */}
          {view.toPayment && onPayment && follow ? (
            <Link label={tb("plan.participation.payment")} chevron onPress={onPayment} testID="reservation-payment" />
          ) : null}
          {cancel.notice ? (
            <StatusCard icon="warning" title={cancel.notice} edge="warn" testID="reservation-cancel-notice" />
          ) : null}
          {cancel.offered && !asked ? (
            <Button
              kind="text"
              label={tb("reserve.cancel")}
              onPress={cancel.onAsk}
              disabled={offline || cancel.busy}
              ref={cancelRef}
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
  pay: { backgroundColor: ground.panel, borderRadius: radius.control, padding: 14, gap: 4 },
  product: { flexDirection: "row", alignItems: "center", gap: 12 },
  centred: { textAlign: "center" },
  waits: { textAlign: "center" },
  pressed: { opacity: 0.7 },
});
