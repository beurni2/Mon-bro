// B15 · Les bons plans: the segment between Plans d'offre and Plans d'achat as handoff 0's sheet 11 draws it
// (selection marked by fill, check and label, T49), then the plans of the buyer's zones, the soonest to close
// first, as handoff 8's F02 draws them (Stage 6, slice 2; ux §10; docs/plans/stage-6-app.md; its differences in
// docs/design/handoff-8/check.md): one line each, the whole line opening the plan, with the chevron such lines
// have (D2) by the title. The price now, its maximum and what is paid now are together on every line (T28); a count is
// confirmed payments, never people interested (T30).
// The running plans the buyer takes part in come first, whatever their zones (slice 5; src/screens/MyPlans.tsx).
// None in the zones: handoff 2's F07, with the zones under it. « Élargir la recherche » and « Créer un Plan d'achat »
// (F07, F08) come with what they open: until then the line says what will appear.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { MyPlanView, PlanLineView } from "../plans/planWords.ts";
import { StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, radius, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Stale, Stopped, type DayStale, type DayStopped } from "./Daily.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";
import { MyPlanLines } from "./MyPlans.tsx";
import { Simulated } from "./Payments.tsx";

export type PlanKind = "offers" | "buying";

/** « Prix collectif provisoire » and its amount: side by side, one over the other at large text. */
function Amount({
  label,
  amount,
  strong = false,
  stacked,
}: {
  label: string;
  amount: string;
  strong?: boolean;
  stacked: boolean;
}) {
  return (
    <View style={stacked ? undefined : styles.amount}>
      <Txt variant={strong ? "strong" : "body"} style={stacked ? undefined : styles.grow}>
        {label}
      </Txt>
      <Txt variant="strong">
        {amount}
        <Room />
      </Txt>
    </View>
  );
}

/** One plan, the whole line its target. At large text its photo's place goes: its page has it. */
function PlanLine({ plan, onOpen }: { plan: PlanLineView; onOpen: (id: string) => void }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={() => {
        onOpen(plan.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={[plan.spoken, entryPhotoSpoken(plan.entry)].filter(Boolean).join(". ")}
      testID={`plan-${plan.id}`}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
    >
      {stacked ? null : <EntryPhoto entry={plan.entry} size="row" />}
      <View style={styles.words}>
        <View style={styles.name}>
          <Txt variant="strong" style={styles.fill}>
            {plan.entry.title}
            <Room />
          </Txt>
          <Icon name="forward" color={color.ink} />
        </View>
        {plan.exact ? <Txt variant="sub">{plan.exact}</Txt> : null}
        <Txt variant="sub">{plan.shop}</Txt>
        <Amount label={tb("plan.price.provisional")} amount={plan.price} stacked={stacked} />
        <Amount label={tb("plan.maximum")} amount={plan.maximum} strong stacked={stacked} />
        <Txt>{plan.upfront}</Txt>
        <Txt>{plan.count}</Txt>
        {plan.held ? <Txt variant="strong">{plan.held}</Txt> : null}
        <Txt variant="sub">{plan.when}</Txt>
      </View>
    </Pressable>
  );
}

export type PlansProps = {
  kind: PlanKind;
  zones?: readonly string[] | undefined;
  onKind: (kind: PlanKind) => void;
  /** The running ones the buyer takes part in. */
  mine: readonly MyPlanView[];
  /** Why theirs can't be said, when the plans of their zones can. */
  mineStopped: DayStopped | null;
  /** The other Plans d'offre, in the server's order; null until they're read. */
  plans: readonly PlanLineView[] | null;
  /** One of them at least is the simulated partner's (T44). */
  simulated: boolean;
  stopped: DayStopped | null;
  stale: DayStale | null;
  onOpen: (id: string) => void;
};

export function Plans({
  kind,
  zones,
  onKind,
  mine,
  mineStopped,
  plans,
  simulated,
  stopped,
  stale,
  onOpen,
}: PlansProps) {
  const where = zones && zones.length > 0 ? <Txt variant="sub">{zones.join(" · ")}</Txt> : null;
  return (
    <Screen testID="plans" tabbed>
      <View style={styles.major}>
        <Txt variant="title">{tb("plans.title")}</Txt>
        {kind === "offers" && (mine.length > 0 || plans?.length) ? null : <Txt variant="sub">{tb("plans.lead")}</Txt>}
      </View>
      <View style={styles.seg} accessibilityRole="tablist">
        {(["offers", "buying"] as const).map((k) => {
          const on = k === kind;
          const label = tb(k === "offers" ? "plans.offers" : "plans.buying");
          return (
            <Pressable
              key={k}
              onPress={() => {
                onKind(k);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={label}
              style={[styles.option, on && styles.on]}
              testID={`plans-${k}`}
            >
              {on ? <Icon name="check" size={16} color={color.cream} /> : null}
              <Txt variant="strong" style={[styles.label, { color: on ? color.cream : color.forest }]}>
                {label}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      {kind === "offers" ? (
        <>
          {stale ? <Stale stale={stale} failed={tb("plans.failed")} body={null} /> : null}
          {simulated ? <Simulated /> : null}
          {mine.length > 0 ? <MyPlanLines plans={mine} onOpen={onOpen} /> : null}
          {mineStopped ? <Stopped stopped={mineStopped} failed={tb("plans.mineFailed")} /> : null}
          {stopped ? (
            <Stopped
              stopped={stopped}
              loading={tb("plans.loading")}
              failed={tb("plans.failed")}
              noZones={tb("plans.noZones")}
            />
          ) : null}
          {plans?.length ? (
            <View>
              {plans.map((plan) => (
                <PlanLine key={plan.id} plan={plan} onOpen={onOpen} />
              ))}
            </View>
          ) : plans && mine.length === 0 && !mineStopped ? (
            <StatusCard icon="tag" title={tb("plans.noOffers")}>
              <Txt>{tb("plans.noOffersBody")}</Txt>
              {where}
            </StatusCard>
          ) : null}
        </>
      ) : (
        <StatusCard icon="bag" title={tb("plans.noBuying")}>
          <Txt>{tb("plans.noBuyingBody")}</Txt>
          {where}
        </StatusCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  major: { gap: 6 },
  seg: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: color.control,
    backgroundColor: color.surface,
    borderRadius: radius.control,
    padding: 3,
    gap: 4,
  },
  option: {
    flex: 1,
    minHeight: touch,
    borderRadius: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 6,
  },
  on: { backgroundColor: color.forest },
  label: { fontFamily: "SourceSans3_600SemiBold", textAlign: "center", flexShrink: 1 },
  // F02's lines: no card, a rule after each, the photo's box at the top of the words. The chevron sits by the
  // title, so the amounts have the words' whole width.
  line: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    minHeight: touch,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: hairline.row,
  },
  pressed: { opacity: 0.7 },
  words: { flex: 1, gap: 2 },
  name: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  fill: { flex: 1 },
  grow: { flexShrink: 1 },
  // On a narrow phone an amount goes under its label, whole, rather than break the label's words.
  amount: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 8 },
});
