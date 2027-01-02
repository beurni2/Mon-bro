// B15's card for a Plan d'achat, and B33 / B34, its page with what shops offer for it (Stage 7, slices 2 and 3; ADR-114: today's
// parts, for what handoff 9's F01, F05, F07, F09 and F10 say; docs/design/handoff-9/dessins-acheteur.jpg, pages 1, 4 and 6):
// - The photo, the product, who started it; « Prix souhaité » on pale coral, on its own page alone and never on sunshine
//   (KD7, T49); how many want it, where, until when.
// - Then the shops' offers, each on a card that opens its own page (B16). For someone in the plan, those of their zones
//   first, then the others.
// - What stops it is said first. « Rejoindre le plan » is in the bar at the foot, with that nothing is paid (T29); their zones
//   are changed from their line, and « Quitter le plan », or « Fermer mon plan », is quiet, last, and asks once. « Partager » is at the
//   top, or its creator's button at the foot; « Signaler » is quiet too, for anyone but its creator.
// Every word comes from src/plans/buyingWords.ts.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { ProposalView, WantedLineView, WantedView } from "../plans/buyingWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, font, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import { EntryPhoto, EntryPhotos, entryPhotoSpoken } from "./Find.tsx";
import { Leave, type LeaveProps, type LeaveRef } from "./Leave.tsx";
import { useReportParts, type ReportItemView } from "./Report.tsx";
import { ShareButton } from "./Share.tsx";
import { Simulated } from "./Payments.tsx";
import { Fact, Lower, Pill, PriceNow } from "./PlanParts.tsx";

/** One plan on its card: what people want, at what price, how many they are and how many shops answered. */
export function BuyingPlanTile({ plan, onOpen }: { plan: WantedLineView; onOpen: (id: string) => void }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={() => {
        onOpen(plan.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={[plan.spoken, entryPhotoSpoken(plan.entry)].filter(Boolean).join(". ")}
      testID={`${plan.role ? "my-" : ""}buying-${plan.id}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.head}>
        {stacked ? null : <EntryPhoto entry={plan.entry} size="row" quiet />}
        <View style={styles.fill}>
          <Txt variant="strong">
            {plan.entry.title}
            <Room />
          </Txt>
          <Txt variant="sub">{plan.terms}</Txt>
          <Txt variant="sub">{plan.by}</Txt>
          {plan.role ? (
            <View style={styles.pill}>
              <Pill label={plan.role} />
            </View>
          ) : null}
        </View>
        <Icon name="forward" color={color.forest} />
      </View>
      {plan.held ? <Txt variant="strong">{plan.held}</Txt> : null}
      <View style={styles.desired}>
        <Txt style={styles.label}>{tb("buying.desired")}</Txt>
        <Txt variant="section">
          {plan.desired.text}
          <Room />
        </Txt>
      </View>
      <View style={styles.lines}>
        <Fact icon="person" said={{ text: plan.interested, spoken: plan.interested }} />
        {plan.proposals ? <Txt variant="sub">{plan.proposals}</Txt> : null}
      </View>
    </Pressable>
  );
}

/** A shop's offer for it: its shop, what it sells, its price as « Les bons plans » says it. */
function ProposalTile({ offer, onOpen }: { offer: ProposalView; onOpen: (id: string) => void }) {
  return (
    <Pressable
      onPress={() => {
        onOpen(offer.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={offer.spoken}
      testID={`proposal-${offer.id}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.head}>
        <View style={styles.fill}>
          <Txt variant="strong">
            {offer.shop}
            <Room />
          </Txt>
          <Txt variant="sub">{offer.product}</Txt>
          {offer.stands ? (
            <View style={styles.pill}>
              <Pill label={offer.stands} />
            </View>
          ) : null}
        </View>
        <Icon name="forward" color={color.forest} />
      </View>
      <View style={styles.lines}>
        <PriceNow price={offer.price} />
        {offer.price.lower ? <Lower lower={offer.price.lower} /> : null}
        {offer.price.apart ? <Txt variant="sub">{offer.price.apart}</Txt> : null}
      </View>
      {offer.held ? <Txt variant="strong">{offer.held}</Txt> : null}
      <Txt variant="sub">
        <Txt variant="sub" style={styles.count}>
          {offer.progress.count}
        </Txt>{" "}
        {offer.progress.what} · {offer.when.text}
      </Txt>
    </Pressable>
  );
}

export type BuyingPlanPageProps = {
  onBack: () => void;
  /** Null until it's read, or when it can't be. */
  view: WantedView | null;
  /** It's gone, or never was (T7). */
  gone: { onOthers: () => void } | null;
  stopped: DayStopped | null;
  stale: DayStale | null;
  /** To a shop's offer. */
  onOffer: (campaignId: string) => void;
  /** « Rejoindre le plan »; held without a connection. */
  join: { onPress: () => void; offline: boolean } | null;
  /** « Modifier », beside their zones. */
  onZones: (() => void) | null;
  /** « Partager »; null for one that Mon Bro removed. */
  onShare: (() => void) | null;
  /** « Signaler », for anyone but its creator. */
  report: ReportItemView | null;
  /** « Quitter le plan », or « Fermer mon plan » for its creator. */
  leave: LeaveProps | null;
  leaveRef?: LeaveRef;
};

const endWords = (way: "leave" | "close") => ({
  ask: tb(`buying.${way}.ask`),
  title: tb(`buying.${way}.title`),
  keep: tb(`buying.${way}.keep`),
  leaving: tb(`buying.${way}.leaving`),
  offline: tb(`buying.${way}.offline`),
});

const JoinDock = ({ onPress, offline }: NonNullable<BuyingPlanPageProps["join"]>) => (
  <>
    <Txt variant="sub" style={styles.free} testID="buying-plan-free">
      {tb(offline ? "buying.join.offline" : "buying.join.free")}
    </Txt>
    <Button
      label={tb("buying.join.open")}
      hint={tb(offline ? "buying.join.offline" : "buying.join.free")}
      disabled={offline}
      onPress={onPress}
      testID="buying-plan-join"
    />
  </>
);

function Report({ report }: { report: ReportItemView }) {
  const { action, after } = useReportParts(report, { name: "buying-plan-report", pro: false });
  return (
    <>
      {action}
      {after}
    </>
  );
}

export function BuyingPlanPage({
  onBack,
  view,
  gone,
  stopped,
  stale,
  onOffer,
  join,
  onZones,
  leave,
  leaveRef,
  onShare,
  report,
}: BuyingPlanPageProps) {
  const stacked = useStacked();
  return (
    <Screen
      title={tb("buying.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      plain
      // Its creator's next step is to have it known: a button of its own, where the others have « Rejoindre le plan ».
      action={
        view && onShare && !view.closes ? (
          <ShareButton label={tb("buying.share")} onPress={onShare} testID="buying-plan-share" />
        ) : undefined
      }
      dock={
        view && join ? (
          <JoinDock {...join} />
        ) : view?.closes && onShare ? (
          <Button icon="share" label={tb("buying.shareMine")} onPress={onShare} testID="buying-plan-share" />
        ) : undefined
      }
      testID={view ? "buying-plan" : gone ? "buying-plan-gone" : "buying-plan-waiting"}
    >
      {stale ? <Stale stale={stale} failed={tb("buying.failedOne")} body={null} /> : null}
      {stopped ? <Stopped stopped={stopped} loading={tb("buying.loadingOne")} failed={tb("buying.failedOne")} /> : null}
      {gone ? (
        <>
          <Txt variant="strong">{tb("buying.gone")}</Txt>
          <Button kind="secondary" label={tb("buying.others")} onPress={gone.onOthers} testID="buying-plan-others" />
        </>
      ) : null}
      {view ? (
        <>
          {view.status ? (
            <StatusCard icon={view.status.icon} title={view.status.title} testID="buying-plan-status">
              {view.status.body ? <Txt>{view.status.body}</Txt> : null}
            </StatusCard>
          ) : null}
          <EntryPhotos entry={view.entry} size="card" />
          <View>
            <Txt variant="section">
              {view.entry.title}
              <Room />
            </Txt>
            <Txt variant="sub">{view.terms}</Txt>
            <Txt variant="sub">{view.by}</Txt>
            {view.role ? (
              <View style={styles.pill} testID="buying-plan-role">
                <Pill label={view.role} />
              </View>
            ) : null}
          </View>
          <View
            accessible
            accessibilityLabel={`${tb("buying.desired")}, ${view.desired.spoken}`}
            style={[styles.desired, styles.hope]}
            testID="buying-plan-desired"
          >
            <Txt style={styles.label}>{tb("buying.desired")}</Txt>
            <Txt variant="amount">
              {view.desired.text}
              <Room />
            </Txt>
          </View>
          <View style={styles.facts}>
            <Fact
              icon="person"
              said={{ text: view.interested, spoken: view.interested }}
              testID="buying-plan-interested"
            />
            <View style={stacked ? null : styles.zones}>
              {view.zones ? (
                <View style={stacked ? null : styles.zonesWords}>
                  <Fact icon="pin" said={view.zones} testID="buying-plan-zones" />
                </View>
              ) : null}
              {onZones ? (
                <Link
                  label={tb("buying.join.change")}
                  accessibilityLabel={tb("buying.join.changeSpoken")}
                  onPress={onZones}
                  testID="buying-plan-change"
                />
              ) : null}
            </View>
            {view.until ? <Fact icon="calendar" said={view.until} testID="buying-plan-until" /> : null}
          </View>
          {view.parts.map((part) => (
            <View key={part.id} style={styles.part} testID={`buying-plan-${part.id}`}>
              {part.none ? (
                <Txt>{part.title}</Txt>
              ) : (
                <Txt variant="section" accessibilityRole="header">
                  {part.title}
                  <Room />
                </Txt>
              )}
              {view.simulated && part === view.parts.find(({ none }) => !none) ? <Simulated /> : null}
              {part.offers.map((offer) => (
                <ProposalTile key={offer.id} offer={offer} onOpen={onOffer} />
              ))}
            </View>
          ))}
          {leave ? (
            <Leave
              leave={leave}
              leaveRef={leaveRef}
              words={endWords(view.closes ? "close" : "leave")}
              id="buying-plan-leave"
            />
          ) : null}
          {report ? <Report report={report} /> : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    padding: 16,
    gap: 10,
  },
  pressed: { opacity: 0.7 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  fill: { flex: 1 },
  pill: { alignSelf: "flex-start", marginTop: 6 },
  // Side by side where they fit, the amount under its words at large text or on a narrow phone.
  desired: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 12,
  },
  // Pale coral is a Plan d'achat's ground (KD7): a price hoped for, never one for sale.
  hope: { backgroundColor: color.coralSoft, borderRadius: radius.control, padding: 14 },
  label: { flexShrink: 1 },
  lines: { gap: 4 },
  count: { fontFamily: font.bold },
  facts: { gap: 10 },
  // « Modifier » beside them where it fits, under them at large text.
  zones: { flexDirection: "row", alignItems: "center", gap: 12 },
  zonesWords: { flex: 1 },
  part: { gap: 12 },
  free: { textAlign: "center" },
});
