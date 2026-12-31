// One Plan d'offre on Accueil (B04), as the founder's picture of 31 December 2026 draws it, on white instead of green
// (ADR-106; docs/plans/stage-6-app-home-plan.md): the name, the shop and its zone, the price of one piece, the next price
// on sunshine with the pieces it takes, the bar and how many are reserved, and the product large beside them. A plan the
// buyer takes part in is the same card, with « Tu participes » over it. Its end, its steps and what is paid to take part
// are its page's: the whole card opens it. The words are src/plans/planWords.ts's.
import { Pressable, StyleSheet, View } from "react-native";

import type { HomePlanView } from "../plans/planWords.ts";
import { useStacked } from "../ui/Card.tsx";
import { FillBar, Gently } from "../ui/Gently.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";
import { Pill } from "./PlanParts.tsx";

export function HomePlan({ plan, onOpen }: { plan: HomePlanView; onOpen: (id: string) => void }) {
  // At large text the product stands over its words, across the card.
  const stacked = useStacked();
  const { price } = plan;
  return (
    <Pressable
      onPress={() => {
        onOpen(plan.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={[plan.spoken, entryPhotoSpoken(plan.entry)].filter(Boolean).join(". ")}
      testID={`${plan.stands ? "my-plan" : "plan"}-${plan.id}`}
      style={({ pressed }) => [styles.card, stacked ? styles.over : styles.beside, pressed && styles.pressed]}
    >
      {stacked ? <EntryPhoto entry={plan.entry} size="card" quiet /> : null}
      <View style={stacked ? styles.words : [styles.words, styles.wide]}>
        {plan.stands ? (
          <View style={styles.fitted}>
            <Pill label={plan.stands} />
          </View>
        ) : null}
        <View>
          <Txt variant="section" style={styles.name}>
            {plan.entry.title}
            <Room />
          </Txt>
          {plan.exact ? <Txt variant="sub">{plan.exact}</Txt> : null}
          <Txt variant="sub">{plan.shop}</Txt>
        </View>
        {price ? (
          <View>
            <Gently of={price.amount}>
              <Txt variant="amount">
                {price.amount}
                <Room />
              </Txt>
            </Gently>
            <Txt variant="sub">{price.label}</Txt>
            {price.most ? <Txt variant="sub">{price.most}</Txt> : null}
          </View>
        ) : null}
        {plan.over ? <Txt variant="strong">{plan.over}</Txt> : null}
        {price?.next ? (
          <View style={[styles.fitted, styles.next]} testID="home-plan-next">
            <Txt variant="strong">
              {price.next}
              <Room />
            </Txt>
          </View>
        ) : null}
        <View style={styles.count} testID="plan-count">
          <FillBar share={plan.share} sunny />
          <Txt variant="sub">
            {plan.count}
            <Room />
          </Txt>
        </View>
      </View>
      {stacked ? null : (
        <View style={styles.photo}>
          <EntryPhoto entry={plan.entry} size="side" quiet />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    padding: 16,
  },
  // The product reaches closer to the edge than the words.
  beside: { flexDirection: "row", alignItems: "center", gap: 8, paddingRight: 8 },
  over: { gap: 12 },
  pressed: { opacity: 0.7 },
  words: { gap: 10 },
  wide: { flex: 1.2, minWidth: 154 },
  photo: { flex: 1 },
  // The picture's name, a step over a card's own.
  name: { fontSize: 23, lineHeight: 28 },
  fitted: { alignSelf: "flex-start" },
  // On one line at 320 points, as the picture has it; how low the price can go, with no count, takes two.
  next: { backgroundColor: color.sunshine, borderRadius: 18, paddingHorizontal: 8, paddingVertical: 4 },
  count: { gap: 6 },
});
