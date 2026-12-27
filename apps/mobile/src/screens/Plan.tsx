// B16 · Un Plan d'offre, and « Les conditions du plan » (Stage 6, slice 2; ux §11; spec §10.3;
// docs/plans/stage-6-app-offers.md), as handoff 8's F03 and F04 draw it, its differences in
// docs/design/handoff-8/check.md:
// - The product with its condition, its warranty and its shop; the price now on sunshine, the count under it
//   and how many more bring the next price; the ladder, each step's place on it in words (T49); what is paid
//   now, until when, when to collect, what too few buyers do.
// - « Les conditions du plan » under them (D17), on a page of its own.
// - What stops a plan is said first; what no longer holds goes with it.
// - « Je participe » comes with the page it opens (slice 3), « Partager » with W01 (slice 11).
// Every word comes from src/plans/planWords.ts; the flow is src/plans/PlansFlow.tsx.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { PlanOffer, PlanTerm, PlanView, TierView } from "../plans/planWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard, useStacked } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { PackHead, Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import { Simulated } from "./Payments.tsx";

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

function Offer({ offer, onTerms }: { offer: PlanOffer; onTerms: () => void }) {
  return (
    <>
      <View style={styles.lines}>
        <Txt variant="strong" accessibilityLabel={offer.upfront.spoken} testID="plan-upfront">
          {offer.upfront.text}
        </Txt>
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
};

/** B16 · Paliers, Paiement intégral, Sous le minimum, Complet, Clôturé, Annulé. */
export function PlanPage({ onBack, view, gone, outside, stopped, stale, onTerms }: PlanPageProps) {
  const stacked = useStacked();
  return (
    <Screen
      title={tb("plan.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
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
      {view ? (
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
          {view.offer ? <Offer offer={view.offer} onTerms={onTerms} /> : null}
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
  buyers: { flex: 4 },
  // The amounts line up on their left, the marks on the page's right edge.
  rest: { flex: 5, flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 },
  marks: { alignItems: "flex-end" },
  under: { flexDirection: "row", flexWrap: "wrap", columnGap: 12 },
  term: { gap: 2, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: hairline.row },
});
