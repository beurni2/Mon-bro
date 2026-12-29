// B16 · Un Plan d'offre, « Ma participation » (B20) and « Les conditions du plan », as the founder's mockups of 29 December
// 2026 draw them (ADR-086; docs/plans/stage-6-app-redesign.md; ux §11; spec §10.3), and what they don't draw from the same
// parts (src/screens/PlanParts.tsx):
// - Its photo, its name, its shop; one price, how low it can still go and, once it's below it, its maximum; how many have
//   paid, with a bar and what the next buyers bring; the steps down to the best price; its end and the collection; what
//   comes back, and the conditions, on a page of their own.
// - What stops a plan is said first; what no longer holds goes with it.
// - « Je participe » in the bar at the foot, beside what is paid to take part, for whoever may. « Partager » is in the bar
//   at the top; for a buyer who takes part, it's the button at the foot too.
// - A buyer who takes part reads « Ma participation »: that they do, what they paid and the most that's left to pay.
//   « Annuler ma participation » is quiet, last; asked in the page, with what comes back.
// - A place that's gone, with its money, has a page of its own (`Over`): it says that, and follows the money. The plan is
//   one press away, where « Participer de nouveau » is a choice of its own.
// - Once it's decided, a buyer who had a place in it reads what it means for them: src/screens/PlanOutcome.tsx (B21).
// Every word comes from src/plans/planWords.ts; the flow is src/plans/PlansFlow.tsx.
import { useRef, type ComponentRef, type Ref, type RefObject } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { OverView, PlaceView, PlanOffer, PlanTerm, PlanView } from "../plans/planWords.ts";
import type { SharedPlan } from "../plans/share.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { News, useBroughtUp } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import { EntryPhotos } from "./Find.tsx";
import { Simulated } from "./Payments.tsx";
import { Outcome, OutcomeDock } from "./PlanOutcome.tsx";
import {
  Fact,
  MoneyRow,
  PagePrice,
  Panel,
  Pill,
  ProductRow,
  Progress,
  RowAmount,
  StateHead,
  Steps,
} from "./PlanParts.tsx";

/** « Partager », in the bar at the top. */
const Share = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    hitSlop={4}
    style={({ pressed }) => [styles.hit, pressed && styles.pressed]}
    testID="plan-share"
  >
    <Icon name="share" color={color.forest} />
  </Pressable>
);

/** When it ends, when to collect, what comes back, and the way to the conditions; `joins`: what is paid to take part is
 * beside « Je participe », else it's first here (T28); `ruled`: the lines above end with their own rule. */
function Offer({
  offer,
  joins,
  ruled,
  onTerms,
}: {
  offer: PlanOffer;
  joins: boolean;
  ruled: boolean;
  onTerms: () => void;
}) {
  return (
    <View style={[styles.facts, !ruled && styles.factsRule]}>
      {offer.upfront && !joins ? <Fact icon="receipt" said={offer.upfront} testID="plan-upfront" /> : null}
      <View style={styles.dates}>
        <Fact icon="calendar" said={offer.ends} />
        <Fact icon="box" said={offer.pickup} />
      </View>
      {offer.back.map((line) => (
        <Fact key={line} icon="shield" said={{ text: line, spoken: line }} />
      ))}
      <Link label={tb("plan.termsTitle")} chevron onPress={onTerms} testID="plan-terms" />
    </View>
  );
}

/** Where this buyer's place stands. */
function Place({ place }: { place: PlaceView | null }) {
  return place && (place.title ?? place.body) ? (
    <Panel testID="plan-place">
      <View style={styles.place}>
        <Icon name={place.confirmed ? "check" : "info"} color={color.forest} />
        <View style={styles.grow}>
          {place.title ? (
            <Txt variant="strong">
              {place.title}
              <Room />
            </Txt>
          ) : null}
          {place.body ? <Txt accessibilityLabel={place.body.spoken}>{place.body.text}</Txt> : null}
        </View>
      </View>
    </Panel>
  ) : null;
}

/** What this buyer paid, and the most that's left to pay at the counter. */
const Sums = ({ place }: { place: PlaceView }) => (
  <View testID="plan-sums">
    {place.paid ? (
      <MoneyRow label={place.paid.label} spoken={place.paid.amount.spoken} testID="plan-paid">
        <RowAmount amount={place.paid.amount} />
      </MoneyRow>
    ) : null}
    {place.left.map((one, index) => (
      <MoneyRow key={one.label} label={one.label} spoken={one.amount.spoken} testID={`plan-left-${String(index)}`}>
        <RowAmount amount={one.amount} />
      </MoneyRow>
    ))}
  </View>
);

/** `turn`: the press after which the page says it. Drawn before it too, so that the page that replaces the plan's is
 * brought to its top. */
function BroughtUp({ turn, block }: { turn: number | null; block: RefObject<ComponentRef<typeof View> | null> }) {
  useBroughtUp(turn, block);
  return null;
}

/** « Participation annulée »: what became of a place that's gone, and of its money. */
function Over({
  view,
  over,
  head,
  onPlan,
}: {
  view: PlanView;
  over: OverView;
  head: Ref<ComponentRef<typeof View>>;
  onPlan: () => void;
}) {
  const { refund } = over;
  return (
    <>
      <View ref={head} collapsable={false}>
        <StateHead icon={over.icon} title={over.title} line={over.line} testID="plan-place" />
      </View>
      {view.simulated ? <Simulated /> : null}
      {refund ? (
        <View style={styles.ruled}>
          <MoneyRow label={refund.label} spoken={refund.amount.spoken} testID="plan-refund">
            <RowAmount amount={refund.amount} />
          </MoneyRow>
          <MoneyRow label={tb("plan.over.state")} spoken={refund.state} testID="plan-refund-state">
            <Pill label={refund.state} />
          </MoneyRow>
        </View>
      ) : null}
      <ProductRow entry={view.entry} exact={view.exact} shop={view.shop} onPress={onPlan} testID="plan-open" />
    </>
  );
}

/** « Annuler ma participation »: what it does, asked, sent, and what came of the last press. */
export type LeaveProps = {
  /** What it does; null once they can't. */
  asked: Said | null;
  asking: boolean;
  busy: boolean;
  /** What the last press came to; `said`, once each. */
  notice: { text: string; said: string } | null;
  /** The server asked them to wait, as `notice` says. */
  waiting: boolean;
  offline: boolean;
  /** The press after which the plan says they left: where it's said comes into view. */
  left: number | null;
  /** Their payment, while the plan hasn't been read since a press. */
  payment: string | null;
  onAsk: () => void;
  onConfirm: () => void;
  onKeep: () => void;
};

type LeaveRef = Ref<ComponentRef<typeof Pressable> | null> | undefined;

function Leave({ leave, leaveRef }: { leave: LeaveProps; leaveRef: LeaveRef }) {
  const { asked, notice } = leave;
  const why = leave.offline ? tb("plan.leave.offline") : leave.waiting ? notice?.text : undefined;
  const waits = why ? { hint: why, disabled: true } : {};
  return (
    <>
      {leave.offline && asked !== null ? (
        <Txt variant="sub" testID="plan-leave-waits">
          {tb("plan.leave.offline")}
        </Txt>
      ) : null}
      <News said={notice?.said ?? null}>
        <StatusCard icon="warning" title={notice?.text ?? ""} edge="warn" testID="plan-leave-notice" />
      </News>
      <News said={asked !== null && leave.asking ? "ask" : null}>
        <StatusCard icon="warning" title={tb("plan.leave.title")} testID="plan-leave-ask">
          <Txt accessibilityLabel={asked?.spoken}>{asked?.text}</Txt>
          <Button
            label={tb("plan.leave.ask")}
            onPress={leave.onConfirm}
            busy={leave.busy}
            busyLabel={tb("plan.leave.leaving")}
            {...waits}
            testID="plan-leave-confirm"
          />
          <Button
            kind="secondary"
            label={tb("plan.leave.keep")}
            onPress={leave.onKeep}
            disabled={leave.busy}
            testID="plan-leave-keep"
          />
        </StatusCard>
      </News>
      {asked === null || leave.asking ? null : (
        <Button
          kind="text"
          label={tb("plan.leave.ask")}
          onPress={leave.onAsk}
          {...waits}
          ref={leaveRef}
          testID="plan-leave"
        />
      )}
    </>
  );
}

export type PlanPageProps = {
  onBack: () => void;
  /** Null until it's read, or when it can't be. */
  view: PlanView | null;
  /** It's gone, or never was (T7). */
  gone: { onOthers: () => void } | null;
  /** « Retrait à Pissy, en dehors de tes zones. » (T18). */
  outside: string | null;
  stopped: DayStopped | null;
  stale: DayStale | null;
  /** The plan itself was asked for, from the page of a place that's gone. */
  asPlan?: boolean;
  onTerms: () => void;
  /** From that page to the plan. */
  onPlan: () => void;
  /** « Je participe »; held without a connection. */
  join: { onPress: () => void; offline: boolean } | null;
  onPayment: (paymentId: string) => void;
  /** « Voir mon retrait »: the reservation the plan made (B22, B23). */
  onPickup: (reservationId: string) => void;
  /** « Partager »; null without a public page to send. */
  onShare: ((plan: SharedPlan) => void) | null;
  leave: LeaveProps | null;
  /** « Annuler ma participation »: where the reader goes back to once the question closes. */
  leaveRef?: LeaveRef;
};

/** The bar at the foot: one way on, whatever the plan and the buyer's place have come to; null when there's none. */
function dockOf({
  view,
  over,
  pending,
  join,
  share,
  asked,
  stacked,
  onPayment,
  onPickup,
}: Pick<PlanPageProps, "join" | "onPayment" | "onPickup"> & {
  view: PlanView;
  over: OverView | null;
  /** Their payment, while it isn't settled. */
  pending: string | null;
  share: { label: string; onPress: () => void } | null;
  /** « Annuler ma participation ? » is asked in the page: it has the filled button (handoff 8's D10). */
  asked: boolean;
  stacked: boolean;
}) {
  if (view.outcome) {
    const { pickup, payment } = view.outcome;
    return (pickup ?? payment) ? (
      <OutcomeDock outcome={view.outcome} onPickup={onPickup} onPayment={onPayment} />
    ) : null;
  }
  if (asked) return null;
  const follow = over
    ? over.follow
    : pending === null
      ? null
      : { paymentId: pending, label: tb("plan.participation.payment") };
  if (over || (follow && !view.join))
    return follow ? (
      <Button
        label={follow.label}
        onPress={() => {
          onPayment(follow.paymentId);
        }}
        testID="plan-payment"
      />
    ) : null;
  if (view.join && join)
    return (
      <>
        {join.offline ? (
          <Txt variant="sub" style={styles.waits} testID="plan-join-waits">
            {tb("plan.joinOffline")}
          </Txt>
        ) : null}
        <View style={stacked ? styles.joinStacked : styles.join}>
          {view.offer?.upfront ? (
            <Txt
              variant="strong"
              accessibilityLabel={view.offer.upfront.spoken}
              style={stacked ? styles.waits : styles.grow}
              testID="plan-upfront"
            >
              {view.offer.upfront.text}
              <Room />
            </Txt>
          ) : null}
          <View style={stacked ? undefined : styles.joinButton}>
            <Button
              label={view.join.text}
              spoken={view.join.spoken}
              {...(join.offline ? { hint: tb("plan.joinOffline") } : {})}
              disabled={join.offline}
              onPress={join.onPress}
              testID="plan-join"
            />
          </View>
        </View>
      </>
    );
  return share && view.share?.first ? (
    <Button label={share.label} onPress={share.onPress} testID="plan-share-first" />
  ) : null;
}

/** B16 and B20 · Paliers, Paiement intégral, Sous le minimum, Complet, Clôturé, Annulé; Ma participation. */
export function PlanPage({
  onBack,
  view,
  gone,
  outside,
  stopped,
  stale,
  asPlan = false,
  onTerms,
  onPlan,
  join,
  onPayment,
  onPickup,
  onShare,
  leave,
  leaveRef,
}: PlanPageProps) {
  const head = useRef<ComponentRef<typeof View>>(null);
  const stacked = useStacked();
  const outcome = view?.outcome ?? null;
  const over = outcome || asPlan ? null : (view?.over ?? null);
  // What became of a place that's gone is its page's to say, never the plan's: but that its payment isn't settled.
  const place = view?.over ? view.over.waiting : (view?.place ?? null);
  const paymentId = place?.paymentId ?? leave?.payment ?? null;
  const pending = place?.confirmed ? null : paymentId;
  const shared = view?.share ?? null;
  const share =
    shared && onShare && !over
      ? {
          label: shared.label,
          onPress: () => {
            onShare(shared.plan);
          },
        }
      : null;
  const asked = leave !== null && leave.asking && leave.asked !== null;
  const theirs = outcome !== null || over !== null || Boolean(place?.confirmed);
  const dock = view ? dockOf({ view, over, pending, join, share, asked, stacked, onPayment, onPickup }) : null;
  return (
    <Screen
      title={tb(theirs ? "plan.mine" : "plan.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      plain
      action={share ? <Share {...share} /> : undefined}
      dock={dock ?? undefined}
      testID={view ? "plan" : gone ? "plan-gone" : "plan-waiting"}
    >
      <BroughtUp turn={leave?.left ?? null} block={head} />
      {stale ? <Stale stale={stale} failed={tb("plan.failed")} body={null} /> : null}
      {stopped ? <Stopped stopped={stopped} loading={tb("plan.loading")} failed={tb("plan.failed")} /> : null}
      {gone ? (
        <>
          <Txt variant="strong">{tb("plan.gone")}</Txt>
          <Button kind="secondary" label={tb("plan.others")} onPress={gone.onOthers} testID="plan-others" />
        </>
      ) : null}
      {view && outcome ? <Outcome view={view} outcome={outcome} onPayment={onPayment} /> : null}
      {view && over ? <Over view={view} over={over} head={head} onPlan={onPlan} /> : null}
      {view && !outcome && !over ? (
        <>
          {view.simulated ? <Simulated /> : null}
          <EntryPhotos entry={view.entry} size="card" />
          <View>
            <Txt variant="section">
              {view.entry.title}
              <Room />
            </Txt>
            {view.exact ? <Txt variant="sub">{view.exact}</Txt> : null}
            <Txt variant="sub">{view.shop}</Txt>
            <Txt variant="sub">{view.facts}</Txt>
            {outside ? <Txt testID="plan-outside">{outside}</Txt> : null}
          </View>
          {view.status ? (
            <StatusCard
              icon={view.status.icon}
              title={view.status.title}
              spoken={view.status.spoken}
              testID="plan-status"
            >
              {view.status.body ? <Txt>{view.status.body}</Txt> : null}
            </StatusCard>
          ) : null}
          <Place place={place} />
          {view.price ? (
            <PagePrice price={view.price}>
              {view.fixed ? (
                <Txt variant="sub" accessibilityLabel={view.fixed.spoken} testID="plan-fixed">
                  {view.fixed.text}
                </Txt>
              ) : null}
            </PagePrice>
          ) : null}
          {view.progress ? <Progress progress={view.progress} next={view.offer?.next ?? null} /> : null}
          {view.offer?.reached ? <Fact icon="check" said={REACHED()} testID="plan-reached" /> : null}
          {view.tiers.length > 0 ? <Steps tiers={view.tiers} /> : null}
          {place?.paid ? <Sums place={place} /> : null}
          {view.offer ? (
            <Offer
              offer={view.offer}
              joins={Boolean(view.join && join)}
              ruled={Boolean(place?.paid)}
              onTerms={onTerms}
            />
          ) : null}
          {paymentId !== null && (pending === null || view.join) ? (
            <Link
              label={tb(place?.refunding ? "plan.participation.refund" : "plan.participation.payment")}
              chevron
              onPress={() => {
                onPayment(paymentId);
              }}
              testID="plan-payment"
            />
          ) : null}
          {leave ? <Leave leave={leave} leaveRef={leaveRef} /> : null}
        </>
      ) : null}
    </Screen>
  );
}

const REACHED = (): Said => ({ text: tb("plan.reached"), spoken: tb("plan.reached") });

/** « Les conditions du plan »: short answers, one after the other (ai §10.3); null while they're read. */
export function PlanTerms({
  onBack,
  product,
  terms,
  stale = null,
}: {
  onBack: () => void;
  /** What it sells, and whether its amounts are the simulated partner's (T44); null while it's read. */
  product: { title: string; simulated: boolean } | null;
  terms: readonly PlanTerm[] | null;
  /** They're as last read: the price among them has an age (T52). */
  stale?: DayStale | null;
}) {
  return (
    <Screen title={tb("plan.termsTitle")} onBack={onBack} backLabel={tb("daily.back")} testID="plan-terms-page">
      {stale ? <Stale stale={stale} failed={tb("plan.failed")} body={null} /> : null}
      {terms ? null : <Stopped stopped={{ kind: "loading" }} loading={tb("plan.loading")} />}
      {terms && product ? (
        <View style={styles.lines}>
          <Txt variant="strong">{product.title}</Txt>
          {product.simulated ? <Simulated /> : null}
        </View>
      ) : null}
      <View>
        {terms?.map((term) => (
          <View key={term.id} style={styles.term} testID={`plan-term-${term.id}`}>
            <Txt variant="strong" accessibilityRole="header">
              {term.title}
              <Room />
            </Txt>
            <Txt accessibilityLabel={term.spoken}>{term.text}</Txt>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lines: { gap: 4 },
  grow: { flex: 1 },
  pressed: { opacity: 0.7 },
  hit: { width: touch, minHeight: touch, alignItems: "center", justifyContent: "center" },
  facts: { gap: 10 },
  factsRule: { borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 14 },
  // Side by side where they fit, one under the other on a narrow phone or at large text.
  dates: { flexDirection: "row", flexWrap: "wrap", columnGap: 20, rowGap: 8 },
  place: { flexDirection: "row", alignItems: "center", gap: 10 },
  ruled: { borderTopWidth: 1, borderTopColor: hairline.row },
  join: { flexDirection: "row", alignItems: "center", gap: 12 },
  joinStacked: { gap: 6 },
  joinButton: { flexShrink: 0, minWidth: "48%", maxWidth: "60%" },
  waits: { textAlign: "center" },
  term: { gap: 2, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: hairline.row },
});
