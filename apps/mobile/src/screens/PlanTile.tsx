// One Plan d'offre on its card, as the founder's mockup of 29 December 2026 draws it (ADR-086; docs/plans/
// stage-6-app-redesign.md): in « Les bons plans » (B15) and on its shop's page (B31). Accueil's is its own (src/screens/HomePlan.tsx; ADR-106).
// Its photo, its name, its shop, one price and how low it can go, how many have paid, and its last day: what is paid to
// take part, the steps and the conditions are its page's. A count is confirmed payments, never people interested (T30).
// The whole card opens it. The words are src/plans/planWords.ts's.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { MyPlanView, PlanLineView } from "../plans/planWords.ts";
import { useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { color, font, hairline, radius, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";
import { CardPrice, Fact, Pill, Progress } from "./PlanParts.tsx";

/** « Voir le plan », as the card's own words: the card is the target. `filled` on the first card of a page alone, so that
 * one thing stands out. */
function Way({ filled, stacked }: { filled: boolean; stacked: boolean }) {
  return (
    <View style={[styles.way, filled && styles.filled, stacked && styles.across]}>
      <Txt style={[styles.wayWords, { color: filled ? color.cream : color.forest }]}>
        {tb("plan.open")}
        <Room />
      </Txt>
      {filled ? null : <Icon name="forward" color={color.forest} size={20} />}
    </View>
  );
}

/** One plan anyone may join. `first`: the first card of the page. */
export function PlanTile({
  plan,
  first = false,
  onOpen,
}: {
  plan: PlanLineView;
  first?: boolean;
  onOpen: (id: string) => void;
}) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={() => {
        onOpen(plan.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={[plan.spoken, entryPhotoSpoken(plan.entry)].filter(Boolean).join(". ")}
      testID={`plan-${plan.id}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <EntryPhoto entry={plan.entry} size="card" quiet flush />
      <View style={[styles.words, styles.under]}>
        <View>
          <Txt variant="section">
            {plan.entry.title}
            <Room />
          </Txt>
          {plan.exact ? <Txt variant="sub">{plan.exact}</Txt> : null}
          {plan.shop ? <Txt variant="sub">{plan.shop}</Txt> : null}
        </View>
        <CardPrice price={plan.price} />
        <Progress progress={plan.progress} inCard />
        {plan.held ? <Txt variant="strong">{plan.held}</Txt> : null}
        <View style={stacked ? styles.footStacked : styles.foot}>
          <Fact icon="calendar" said={{ text: plan.when, spoken: plan.when }} tone="sub" />
          <Way filled={first} stacked={stacked} />
        </View>
      </View>
    </Pressable>
  );
}

/** One the buyer takes part in: where they stand in it, how many have paid, its end. Its price is its page's. */
export function MyPlanTile({ plan, onOpen }: { plan: MyPlanView; onOpen: (id: string) => void }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={() => {
        onOpen(plan.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={[plan.spoken, entryPhotoSpoken(plan.entry)].filter(Boolean).join(". ")}
      testID={`my-plan-${plan.id}`}
      style={({ pressed }) => [styles.card, styles.words, pressed && styles.pressed]}
    >
      <View style={styles.head}>
        {stacked ? null : <EntryPhoto entry={plan.entry} size="row" quiet />}
        <View style={styles.fill}>
          <Txt variant="strong">
            {plan.entry.title}
            <Room />
          </Txt>
          {plan.exact ? <Txt variant="sub">{plan.exact}</Txt> : null}
          <Txt variant="sub">{plan.shop}</Txt>
          <View style={styles.stands}>
            <Pill label={plan.stands} />
          </View>
        </View>
        <Icon name="forward" color={color.forest} />
      </View>
      <Progress progress={plan.progress} inCard />
      <Fact icon="calendar" said={{ text: plan.when, spoken: plan.when }} tone="sub" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    // The photo's white is the card's, to its corners.
    overflow: "hidden",
  },
  words: { padding: 16, gap: 12 },
  // The photo has its own air under it.
  under: { paddingTop: 0 },
  pressed: { opacity: 0.7 },
  fill: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  stands: { alignSelf: "flex-start", marginTop: 6 },
  foot: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 },
  footStacked: { gap: 12 },
  way: { minHeight: touch, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  filled: { backgroundColor: color.forest, borderRadius: radius.control, paddingHorizontal: 24 },
  across: { alignSelf: "stretch" },
  wayWords: { fontFamily: font.bold },
});
