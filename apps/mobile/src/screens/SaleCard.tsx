// One reservation or one sale at a branch, the same card wherever it's listed: Ventes, the cashier's Accueil and a plan's
// own (ADR-088, ADR-108; docs/plans/stage-6-app-pro-sales.md). Its photo, what it is, the reference the buyer shows, what's
// to collect in large, and until when, or how it ended; the whole card opens it. Every word comes from src/pro/counterWords.ts and
// src/pro/reservationWords.ts.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { allSimulated } from "../payments/paymentWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { Badge, Card, useStacked } from "../ui/Card.tsx";
import { Growing } from "../ui/Growing.tsx";
import { Icon } from "../ui/Icon.tsx";
import { color } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { heardOf, ProductPhoto, type PhotoView } from "./Products.tsx";

export type SaleCardView = {
  id: string;
  /** It says a sum, in the simulated partner's money (T44). */
  simulated: boolean;
  photo: PhotoView;
  title: string;
  /** « Taille M · coton · Neuf · quantité 1 ». */
  line: string;
  reference: Said;
  /** How it ended, once it did: « Retirée », « Expirée ». */
  status: string | null;
  /** « 14 000 F CFA à encaisser », while it's to hand over. */
  amount: Said | null;
  /** Until when, or when it was. */
  time: Said | null;
  /** A case holds it: nothing is handed over until it's decided. */
  held: string | null;
  /** What to put right before it's handed over: its stock falls short (spec §9). */
  problem: string | null;
  /** What it opens, by ear; null for one that opens nothing. */
  opens: string | null;
  /** The card as one, for a screen reader. */
  spoken: string;
};

/** What a card read as one says of its photo: what the catalog says of it, and « représentative » (T71); null for one without. */
export const photoHeard = (photo: PhotoView): string | null => photo && heardOf(photo);

/** Its photo before its words, heard with the card (`photoHeard`): a reader doesn't stop on it. */
export const QuietPhoto = ({ photo }: { photo: PhotoView }) => (
  <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
    <ProductPhoto photo={photo} size="row" />
  </View>
);

/** The cards one after the other, wherever a page lists them. */
export function SaleCards({ cards, onOpen }: { cards: readonly SaleCardView[]; onOpen: (card: SaleCardView) => void }) {
  // What's to pay is said of all of them at once; a card without a sum says nothing of it (T44).
  const simulated = allSimulated(cards);
  return (
    <>
      {simulated ? <Simulated /> : null}
      <Growing total={cards.length}>
        {(shown) =>
          cards.slice(0, shown).map((card) => (
            <SaleCard
              key={card.id}
              card={card}
              simulationSaid={simulated}
              onOpen={() => {
                onOpen(card);
              }}
              testID={`sale-${card.id}`}
            />
          ))
        }
      </Growing>
    </>
  );
}

export function SaleCard({
  card,
  simulationSaid = false,
  onOpen,
  testID,
}: {
  card: SaleCardView;
  /** « Simulation » is over the cards, for them all (T44). */
  simulationSaid?: boolean;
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
      {card.status ? <Badge label={card.status} testID={`${testID}-status`} /> : null}
      {card.amount ? (
        // At large text a size smaller, so that the sum and its « F CFA » stay on one line (T51).
        <Txt variant={stacked ? "strong" : "section"} accessibilityRole="text" testID={`${testID}-amount`}>
          {card.amount.text}
          <Room />
        </Txt>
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
      {card.problem ? (
        <Txt tone="critical" testID={`${testID}-stock`}>
          {card.problem}
        </Txt>
      ) : null}
      {card.held ? (
        <View style={styles.when}>
          <Icon name="lock" color={color.critical} />
          <Txt variant="strong" tone="critical" style={styles.grow} testID={`${testID}-held`}>
            {card.held}
          </Txt>
        </View>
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
