// B16 · Un Plan d'offre, and « Les conditions du plan » (Stage 6, slice 2; ux §11; spec §10.3;
// docs/plans/stage-6-app-offers.md), as handoff 8's F03 and F04 draw it, its differences in
// docs/design/handoff-8/check.md:
// - The product with its condition, its warranty and its shop; the price now on sunshine, the count under it
//   and how many more bring the next price; the ladder, each step's place on it in words (T49); what is paid
//   now, until when, when to collect, what too few buyers do.
// - « Les conditions du plan » under them (D17), on a page of its own.
// - What stops a plan is said first; what no longer holds goes with it.
// - « Je participe » in the bar at the foot, for whoever may; a buyer who has a place reads where it stands instead,
//   and what they paid and will pay, as F06 draws it (B20).
// - « Partager » (slice 11): theirs is the bar's button; for anyone else it's a quiet line under the conditions.
// - Once it's decided, a buyer who had a place in it reads what it means for them: src/screens/PlanOutcome.tsx (B21).
// - « Annuler ma participation », quietly, last; asked in the page, with what comes back, as F08 has it and where B22
//   asks it (D10).
// Every word comes from src/plans/planWords.ts; the flow is src/plans/PlansFlow.tsx.
import { useRef, type ComponentRef, type Ref } from "react";
import { StyleSheet, View, type Pressable } from "react-native";

import { tb } from "../copy/index.ts";
import type { PlaceView, PlanOffer, PlanTerm, PlanView, TierView } from "../plans/planWords.ts";
import type { SharedPlan } from "../plans/share.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { News, useBroughtUp } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { PackHead, Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import { Simulated } from "./Payments.tsx";
import { Outcome, OutcomeDock } from "./PlanOutcome.tsx";

/** One step: from how many buyers, the price, its place on the ladder. In a row, or its buyers over the rest at
 * large text (ux §11). */
function Tier({ tier, stacked }: { tier: TierView; stacked: boolean }) {
  return (
    <View
      accessible
      accessibilityLabel={tier.spoken}
      style={stacked ? undefined : styles.tier}
      testID={`plan-tier-${tier.id}`}
    >
      <Txt variant={tier.current ? "strong" : "body"} style={stacked ? undefined : styles.buyers}>
        {tier.buyers}
        <Room />
      </Txt>
      <View style={stacked ? styles.under : styles.rest}>
        <Txt variant="strong">
          {tier.amount}
          <Room />
        </Txt>
        <View style={stacked ? styles.under : styles.marks}>
          {tier.marks.map((mark) => (
            <Txt key={mark} variant="strong">
              {mark}
              <Room />
            </Txt>
          ))}
        </View>
      </View>
    </View>
  );
}

function Offer({
  offer,
  onTerms,
  share,
}: {
  offer: PlanOffer;
  onTerms: () => void;
  share: { label: string; onPress: () => void } | null;
}) {
  return (
    <>
      <View style={styles.lines}>
        {offer.upfront ? (
          <Txt variant="strong" accessibilityLabel={offer.upfront.spoken} testID="plan-upfront">
            {offer.upfront.text}
          </Txt>
        ) : null}
        {offer.dates.map((one) => (
          <Txt key={one.text} accessibilityLabel={one.spoken}>
            {one.text}
          </Txt>
        ))}
        {offer.notes.map((note) => (
          <Txt key={note} variant="sub">
            {note}
          </Txt>
        ))}
      </View>
      <Link label={tb("plan.termsTitle")} onPress={onTerms} testID="plan-terms" />
      {share ? <Link label={share.label} role="button" onPress={share.onPress} testID="plan-share" /> : null}
    </>
  );
}

/** Where this buyer's place stands. */
function Place({ place, left }: { place: PlaceView | null; left: number | null }) {
  const block = useRef<ComponentRef<typeof View>>(null);
  useBroughtUp(left, block);
  return place && (place.title ?? place.body) ? (
    <View ref={block} collapsable={false} style={styles.lines} testID="plan-place">
      {place.title ? (
        <Txt variant="strong">
          {place.title}
          <Room />
        </Txt>
      ) : null}
      {place.body ? <Txt accessibilityLabel={place.body.spoken}>{place.body.text}</Txt> : null}
    </View>
  ) : null;
}

/** What this buyer paid, and what's left at the counter. */
function Sums({ place }: { place: PlaceView }) {
  const row = ({ label, amount }: PlaceView["left"][number], testID: string) => ({
    label,
    value: amount.text,
    spoken: amount.spoken,
    testID,
  });
  return (
    <View testID="plan-sums">
      {place.paid ? <Rows bare plain rows={[row(place.paid, "plan-paid")]} /> : null}
      {place.left.length > 0 ? (
        <>
          <Txt variant="strong" accessibilityRole="header">
            {tb("join.left")}
          </Txt>
          <Rows bare plain rows={place.left.map((one, index) => row(one, `plan-left-${String(index)}`))} />
        </>
      ) : null}
    </View>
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
  onTerms: () => void;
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

/** B16 · Paliers, Paiement intégral, Sous le minimum, Complet, Clôturé, Annulé. */
export function PlanPage({
  onBack,
  view,
  gone,
  outside,
  stopped,
  stale,
  onTerms,
  join,
  onPayment,
  onPickup,
  onShare,
  leave,
  leaveRef,
}: PlanPageProps) {
  const stacked = useStacked();
  const place = view?.place ?? null;
  const paymentId = place?.paymentId ?? leave?.payment ?? null;
  const outcome = view?.outcome ?? null;
  const shared = view?.share ?? null;
  const share =
    shared && onShare
      ? {
          label: shared.label,
          onPress: () => {
            onShare(shared.plan);
          },
        }
      : null;
  // The question in the page has the filled button while it's asked (the handoff's D10).
  const asked = leave !== null && leave.asking && leave.asked !== null;
  return (
    <Screen
      title={tb("plan.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      dock={
        outcome ? (
          (outcome.pickup ?? outcome.payment) ? (
            <OutcomeDock outcome={outcome} onPickup={onPickup} onPayment={onPayment} />
          ) : undefined
        ) : view?.join && join ? (
          <>
            {join.offline ? (
              <Txt variant="sub" style={styles.waits} testID="plan-join-waits">
                {tb("plan.joinOffline")}
              </Txt>
            ) : null}
            <Button
              label={view.join.text}
              spoken={view.join.spoken}
              {...(join.offline ? { hint: tb("plan.joinOffline") } : {})}
              disabled={join.offline}
              onPress={join.onPress}
              testID="plan-join"
            />
          </>
        ) : share && shared?.first && !asked ? (
          <Button label={share.label} onPress={share.onPress} testID="plan-share" />
        ) : undefined
      }
      testID={view ? "plan" : gone ? "plan-gone" : "plan-waiting"}
    >
      {stale ? <Stale stale={stale} failed={tb("plan.failed")} body={null} /> : null}
      {stopped ? <Stopped stopped={stopped} loading={tb("plan.loading")} failed={tb("plan.failed")} /> : null}
      {gone ? (
        <>
          <Txt variant="strong">{tb("plan.gone")}</Txt>
          <Button kind="secondary" label={tb("plan.others")} onPress={gone.onOthers} testID="plan-others" />
        </>
      ) : null}
      {view && outcome ? <Outcome view={view} outcome={outcome} onPayment={onPayment} /> : null}
      {view && !outcome ? (
        <>
          {view.simulated ? <Simulated /> : null}
          <PackHead entry={view.entry} detail={view.exact} />
          <View style={styles.lines}>
            <Txt variant="sub">{view.facts}</Txt>
            <Txt variant="sub">{view.shop}</Txt>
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
          <Place place={place} left={leave?.left ?? null} />
          {view.price ? (
            <View style={styles.lines}>
              <View
                accessible
                accessibilityLabel={`${view.price.label}, ${view.price.amount.spoken}`}
                testID="plan-price"
              >
                <Txt>{view.price.label}</Txt>
                <View style={view.price.now ? styles.sun : undefined}>
                  <Txt variant="amount">
                    {view.price.amount.text}
                    <Room />
                  </Txt>
                </View>
              </View>
              {view.fixed ? (
                <Txt variant="sub" accessibilityLabel={view.fixed.spoken} testID="plan-fixed">
                  {view.fixed.text}
                </Txt>
              ) : null}
              {view.count ? (
                <Txt variant="strong" accessibilityLabel={view.count.spoken} testID="plan-count">
                  {view.count.text}
                </Txt>
              ) : null}
              {view.offer?.next ? (
                <Txt variant="sub" accessibilityLabel={view.offer.next.spoken} testID="plan-next">
                  {view.offer.next.text}
                </Txt>
              ) : null}
            </View>
          ) : null}
          {view.tiers.length > 0 ? (
            <View style={styles.tiers} testID="plan-tiers">
              {view.tiers.map((tier) => (
                <Tier key={tier.id} tier={tier} stacked={stacked} />
              ))}
            </View>
          ) : null}
          {view.offer ? <Offer offer={view.offer} onTerms={onTerms} share={view.share?.first ? null : share} /> : null}
          {place?.paid ? <Sums place={place} /> : null}
          {paymentId !== null ? (
            <Link
              // Named by what comes back once that's said above.
              label={tb(place?.refunding ? "plan.participation.refund" : "plan.participation.payment")}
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

/** « Les conditions du plan »: seven short answers, one after the other (ai §10.3); null while they're read. */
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
  // F03: the price's ground is as wide as its words. « Prix final » has none (B21).
  sun: {
    alignSelf: "flex-start",
    backgroundColor: color.sunshine,
    borderRadius: 6,
    paddingHorizontal: 10,
    marginVertical: 4,
  },
  tiers: { gap: 14 },
  tier: { flexDirection: "row", alignItems: "baseline", gap: 8 },
  // At 320 points, both widths are the row's: « 1 à 9 acheteurs », then « 15 000 F CFA » and « Maximum » (160), each on
  // one line. A wider screen gives half of what it adds to each.
  buyers: { flexGrow: 1, flexShrink: 1, flexBasis: 118 },
  // The amounts line up on their left, the marks on the page's right edge; beside a longer amount, the mark goes under
  // it, never past the edge.
  rest: {
    flexGrow: 1,
    flexBasis: 162,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "baseline",
    columnGap: 8,
  },
  marks: { alignItems: "flex-end" },
  under: { flexDirection: "row", flexWrap: "wrap", columnGap: 12 },
  waits: { textAlign: "center" },
  term: { gap: 2, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: hairline.row },
});
