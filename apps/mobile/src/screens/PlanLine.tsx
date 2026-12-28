// One Plan d'offre in a list, as handoff 8's F02 draws it (docs/design/handoff-8/check.md): in « Bons plans » (B15), on
// Accueil (B04 / Plan en cours) and on its shop's page (B31). The price now, its maximum and what is paid now are always
// together (T28); a count is confirmed payments, never people interested (T30). The words are src/plans/planWords.ts's.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { PlanLineView } from "../plans/planWords.ts";
import { useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";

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

/** One plan, the whole line its target. `bare`: without its photo's place, as F01 draws it; at large text it goes
 * everywhere, since its page has it. */
export function PlanLine({
  plan,
  bare = false,
  onOpen,
}: {
  plan: PlanLineView;
  bare?: boolean;
  onOpen: (id: string) => void;
}) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={() => {
        onOpen(plan.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={[plan.spoken, bare ? null : entryPhotoSpoken(plan.entry)].filter(Boolean).join(". ")}
      testID={`plan-${plan.id}`}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
    >
      {stacked || bare ? null : <EntryPhoto entry={plan.entry} size="row" />}
      <View style={styles.words}>
        <View style={styles.name}>
          <Txt variant="strong" style={styles.fill}>
            {plan.entry.title}
            <Room />
          </Txt>
          <Icon name="forward" color={color.ink} />
        </View>
        {plan.exact ? <Txt variant="sub">{plan.exact}</Txt> : null}
        {plan.shop ? <Txt variant="sub">{plan.shop}</Txt> : null}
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

const styles = StyleSheet.create({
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
