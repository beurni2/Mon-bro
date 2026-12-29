// One reservation or one sale at a branch, as Ventes lists them: M12's reservations, M16's board, the cashier's
// Accueil and a plan's own (the founder's design rules, ADR-088; docs/plans/stage-6-app-pro-pages.md). Its photo, what it
// is, the reference the buyer shows, what's to collect in large, and until when; the whole card opens it. What its
// heading or its filter says already isn't said again on it. Every word comes from src/pro/counterWords.ts and
// src/pro/reservationWords.ts.
import { Pressable, StyleSheet, View } from "react-native";

import { tb, tp } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { Card, StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { color } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { ProductPhoto, type PhotoView } from "./Products.tsx";

export type SaleCardView = {
  id: string;
  /** It says a sum, in the simulated partner's money (T44). */
  simulated: boolean;
  photo: PhotoView;
  title: string;
  /** « Taille M · coton · Neuf · quantité 1 ». */
  line: string;
  reference: Said;
  /** `due`: the counter collects it, so it's what counts most there; what was only planned stays small. */
  amount: { due: boolean; label: string; text: string; spoken: string } | null;
  /** Until when, or when it was. */
  time: Said | null;
  /** A case holds it: nothing is handed over until it's decided. */
  held: { title: string; body: string } | null;
  /** What it opens, by ear; null for one that opens nothing. */
  opens: string | null;
  /** The card as one, for a screen reader. */
  spoken: string;
};

/** What a card read as one says of its photo: what the catalog says of it and its kind (T71); null for one without. */
export const photoHeard = (photo: PhotoView): string | null =>
  photo && tp("products.photoSpokenOf", { alt: photo.alt, kind: tp(`products.photoKind.${photo.kind}`) });

/** Its photo before its words, heard with the card (`photoHeard`): a reader doesn't stop on it. */
export const QuietPhoto = ({ photo }: { photo: PhotoView }) => (
  <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <ProductPhoto photo={photo} size="row" />
  </View>
);

export function SaleCard({
  card,
  simulationSaid = false,
  problem = null,
  onOpen,
  testID,
}: {
  card: SaleCardView;
  /** « Simulation » is over the cards, for them all (T44). */
  simulationSaid?: boolean;
  /** What to put right before it's handed over: its stock falls short. */
  problem?: string | null;
  /** None for a card on its own page: it opens nothing there. */
  onOpen?: () => void;
  testID: string;
}) {
  const stacked = useStacked();
  const simulated = card.simulated && !simulationSaid;
  const spoken = [card.opens, simulated ? tb("payments.simulated") : null, card.spoken, photoHeard(card.photo)]
    .filter(Boolean)
    .join(". ");
  const drawn = (
    <Card testID={testID}>
      {simulated ? <Simulated /> : null}
      <View style={styles.inline}>
        {stacked ? null : <QuietPhoto photo={card.photo} />}
        <View style={styles.grow}>
          <Txt variant="strong">
            {card.title}
            <Room />
          </Txt>
          <Txt variant="sub">{card.line}</Txt>
          <Txt variant="sub" testID={`${testID}-reference`}>
            {card.reference.text}
          </Txt>
        </View>
        {card.opens === null ? null : <Icon name="forward" color={color.ink} />}
      </View>
      {card.amount ? (
        <View testID={`${testID}-amount`}>
          <Txt variant="sub">{card.amount.label}</Txt>
          {/* At large text a size smaller, so that the sum and its « F CFA » stay on one line (T51). */}
          <Txt variant={!card.amount.due ? "strong" : stacked ? "section" : "amount"} accessibilityRole="text">
            {card.amount.text}
            <Room />
          </Txt>
        </View>
      ) : null}
      {card.time ? (
        <View style={styles.when}>
          <Icon name="clock" color={color.forest} />
          <Txt variant="strong" style={styles.grow} testID={`${testID}-time`}>
            {card.time.text}
            <Room />
          </Txt>
        </View>
      ) : null}
      {problem ? (
        <Txt tone="critical" testID={`${testID}-stock`}>
          {problem}
        </Txt>
      ) : null}
      {card.held ? (
        <StatusCard inside icon="lock" title={card.held.title} testID={`${testID}-held`}>
          <Txt>{card.held.body}</Txt>
        </StatusCard>
      ) : null}
    </Card>
  );
  return card.opens === null ? (
    <View accessible accessibilityLabel={spoken} testID={`${testID}-words`}>
      {drawn}
    </View>
  ) : (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
      testID={`${testID}-open`}
    >
      {drawn}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  inline: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  when: { flexDirection: "row", alignItems: "center", gap: 8 },
});
