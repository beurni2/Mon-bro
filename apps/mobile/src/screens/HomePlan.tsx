// One Plan d'offre on Accueil (B04), from the founder's picture of 31 December 2026, on white instead of green, then the
// better version they asked for (ADR-106; docs/plans/stage-6-app-home-plan.md): the name, the shop and its zone and the
// price of one piece, the largest thing there, beside the product; under them, across the card, the bar that leads to the
// next price and how many pieces are missing. A plan the buyer takes part in is the same card, with « Tu participes » over
// it. Its end, its steps and what is paid to take part are its page's: the whole card opens it. The words are
// src/plans/planWords.ts's.
import { Pressable, StyleSheet, View } from "react-native";

import type { HomePlanView } from "../plans/planWords.ts";
import { useStacked } from "../ui/Card.tsx";
import { FillBar, Gently } from "../ui/Gently.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";

export function HomePlan({ plan, onOpen }: { plan: HomePlanView; onOpen: (id: string) => void }) {
  // At large text the product stands over its words, across the card.
  const stacked = useStacked();
  const { price, goal } = plan;
  return (
    <Pressable
      onPress={() => {
        onOpen(plan.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={[plan.spoken, entryPhotoSpoken(plan.entry)].filter(Boolean).join(". ")}
      testID={`${plan.stands ? "my-plan" : "plan"}-${plan.id}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={stacked ? styles.over : styles.beside}>
        {stacked ? <EntryPhoto entry={plan.entry} size="card" quiet /> : null}
        <View style={stacked ? styles.words : [styles.words, styles.wide]}>
          {plan.stands ? (
            <View style={styles.stands}>
              <Txt variant="fine" tone="cream">
                {plan.stands}
                <Room />
              </Txt>
            </View>
          ) : null}
          <View>
            <Txt variant="section">
              {/* A name's « · » never starts a line. */}
              {plan.entry.title.replaceAll(" · ", "\u00a0· ")}
              <Room />
            </Txt>
            {plan.exact ? <Txt variant="sub">{plan.exact}</Txt> : null}
            <Txt variant="sub">{plan.shop}</Txt>
          </View>
          {price ? (
            <View>
              <Gently of={price.amount}>
                <Txt variant={stacked ? "amount" : "price"}>
                  {price.amount}
                  <Room />
                </Txt>
              </Gently>
              <Txt variant="sub">{price.label}</Txt>
              {price.most ? <Txt variant="sub">{price.most}</Txt> : null}
            </View>
          ) : null}
          {plan.over ? <Txt variant="strong">{plan.over}</Txt> : null}
        </View>
        {stacked ? null : (
          <View style={styles.photo}>
            <EntryPhoto entry={plan.entry} size="side" quiet />
          </View>
        )}
      </View>
      <View style={styles.goal} testID="plan-count">
        <View style={styles.way}>
          <View style={styles.bar}>
            <FillBar share={goal.share} />
          </View>
          {goal.amount ? (
            <View style={styles.next} testID="home-plan-next">
              <Txt variant="strong">
                {goal.amount}
                <Room />
              </Txt>
            </View>
          ) : null}
        </View>
        <Txt>
          {goal.line}
          <Room />
        </Txt>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    overflow: "hidden",
  },
  // The product reaches closer to the edge than the words.
  beside: { flexDirection: "row", alignItems: "center", gap: 8, padding: 16, paddingRight: 8 },
  over: { gap: 12, padding: 16 },
  pressed: { opacity: 0.7 },
  words: { gap: 8 },
  wide: { flex: 1.15, minWidth: 154 },
  photo: { flex: 1 },
  stands: {
    alignSelf: "flex-start",
    backgroundColor: color.forest,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  goal: { gap: 8, padding: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: hairline.row },
  way: { flexDirection: "row", alignItems: "center", gap: 10 },
  bar: { flex: 1 },
  next: { backgroundColor: color.sunshine, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 4 },
});
