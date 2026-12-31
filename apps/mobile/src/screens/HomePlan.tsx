// One Plan d'offre on Accueil (B04), from the founder's picture of 31 December 2026, on white instead of green, then the
// better version they asked for, with the words they chose for a plan's price (ADR-106;
// docs/plans/stage-6-app-home-plan.md): the name, the shop and its zone and the price of one piece, the largest thing
// there, beside the product; under them, across the card, how low that price can still go and how many of its pieces are reserved. A plan the buyer takes
// part in is the same card, with « Tu participes » over it. Its end, its steps and what is paid to take part are its
// page's: the whole card opens it. The words are src/plans/planWords.ts's.
import { Pressable, StyleSheet, View } from "react-native";

import type { HomePlanView } from "../plans/planWords.ts";
import { useStacked } from "../ui/Card.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";
import { Lower, PriceNow, Progress } from "./PlanParts.tsx";

/** « 14 000 F »: a longer price is written smaller, or it would break inside its figure beside the product (T51). */
const LONGEST = 8;

export function HomePlan({ plan, onOpen }: { plan: HomePlanView; onOpen: (id: string) => void }) {
  // At large text the product stands over its words, across the card.
  const stacked = useStacked();
  const { price, progress } = plan;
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
              <PriceNow price={price} large={!stacked && price.amount.text.length <= LONGEST} />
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
      <View style={styles.progress}>
        {price?.lower ? <Lower lower={price.lower} /> : null}
        {price?.apart ? <Txt variant="sub">{price.apart}</Txt> : null}
        <Progress progress={progress} inCard />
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
  progress: { gap: 8, padding: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: hairline.row },
});
