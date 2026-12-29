// M12 · Réservations, Espace Pro's Ventes (ux §16; spec §9, §14, §18; docs/plans/stage-2-app-reservations.md, part 7c),
// drawn again from the founder's mockups (ADR-088; docs/plans/stage-6-app-pro-pages.md):
// - The list: the filters « Toutes », « Réservées · 1 », « Expirées · 1 », then a section per state, whose heading says
//   it for its cards (src/screens/SaleCard.tsx). A reserved one opens the counter's handover (M17, slice 8b), one
//   released its own page, one a plan made its page there.
// - Libérée: the same card, its units back in free stock once (T23), and M11's line.
// A shop never ends a buyer's reservation (FQ45): nothing here sends anything.
// Every word comes from src/pro/reservationWords.ts; this file only draws it.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { allSimulated } from "../payments/paymentWords.ts";
import type { ReleasedView, ShopCardView, ShopFilter } from "../pro/reservationWords.ts";
import { Button } from "../ui/Button.tsx";
import { FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { Chip } from "../ui/Choice.tsx";
import { firstOf, Growing } from "../ui/Growing.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { SaleCard } from "./SaleCard.tsx";

/** A label and its amount at the row's end, as the counter's pages draw them (M17); the amount under its label when
 * the text is large for the screen (T51). Not a node of its own for a screen reader: the card's
 * words are heard once, as one. */
export function AmountRow({ label, amount, testID }: { label: string; amount: string; testID: string }) {
  const stacked = useStacked();
  return (
    <View style={stacked ? styles.amountStacked : styles.amountRow} testID={testID}>
      <Txt variant="sub" style={stacked ? undefined : styles.grow}>
        {label}
      </Txt>
      <Txt variant="strong" style={stacked ? undefined : styles.end}>
        {amount}
      </Txt>
    </View>
  );
}

export type ShopReservationsProps = {
  header: ReactNode;
  /** Each with its words, and as a screen reader hears it (« Réservées, 1 »). */
  filters: readonly { filter: ShopFilter; label: string; spoken: string }[];
  filter: ShopFilter;
  onFilter: (filter: ShopFilter) => void;
  /** The reservations the filter keeps, by state; null until the first answer. */
  sections: readonly { state: string; title: string; cards: readonly ShopCardView[] }[] | null;
  /** The line when the filter keeps none. */
  none: string;
  /** Offline or after a failed read with a copy kept: the copy under the panel. */
  stale?: ProStale | null | undefined;
  /** Nothing to show: offline or the read failed. */
  failed?: { offline: boolean; onRetry: () => void } | null | undefined;
  onOpen: (id: string) => void;
};

/** The list. */
export function ShopReservations(props: ShopReservationsProps) {
  // Said of a whole section, whatever part of it is drawn.
  const sections = (props.sections ?? []).map((section) => ({
    ...section,
    simulated: allSimulated(section.cards),
  }));
  return (
    <Screen testID="shop-reservations" tabbed header={props.header}>
      <Txt variant="title" accessibilityRole="header">
        {tp("reservations.title")}
      </Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="shop-reservations" /> : null}
      {props.failed && !props.sections ? (
        <FailurePanel
          tone="stopped"
          icon={props.failed.offline ? "offline" : "warning"}
          look="outlined"
          title={tp("reservations.failedTitle")}
          retry={{ label: tp("stopped.retry"), onPress: props.failed.onRetry, testID: "shop-reservations-retry" }}
          testID="shop-reservations-failed"
        >
          {props.failed.offline ? tp("stopped.offlineBody") : tp("reservations.failedBody")}
        </FailurePanel>
      ) : null}
      {!props.sections && !props.failed ? (
        <Txt variant="sub" testID="shop-reservations-loading">
          {tp("loading")}
        </Txt>
      ) : null}
      {props.sections ? (
        <>
          <View
            style={styles.chips}
            accessibilityRole="radiogroup"
            accessibilityLabel={tp("reservations.filtersLabel")}
          >
            {props.filters.map((one) => (
              <Chip
                key={one.filter}
                role="radio"
                label={one.label}
                spoken={one.spoken}
                checked={props.filter === one.filter}
                onPress={() => {
                  props.onFilter(one.filter);
                }}
                testID={`shop-reservations-filter-${one.filter}`}
              />
            ))}
          </View>
          {props.sections.length === 0 ? (
            <Txt variant="sub" testID="shop-reservations-none">
              {props.none}
            </Txt>
          ) : null}
          <Growing total={sections.reduce((sum, { cards }) => sum + cards.length, 0)}>
            {(shown) =>
              firstOf(sections, shown).map((section) => (
                <View key={section.state} style={styles.section} testID={`shop-reservations-${section.state}`}>
                  <Txt variant="section" accessibilityRole="header">
                    {section.title}
                  </Txt>
                  {section.simulated ? <Simulated /> : null}
                  {section.cards.map((card) => (
                    <SaleCard
                      key={card.id}
                      card={card}
                      simulationSaid={section.simulated}
                      problem={card.stockException}
                      onOpen={() => {
                        props.onOpen(card.id);
                      }}
                      testID={`shop-reservation-${card.id}`}
                    />
                  ))}
                </View>
              ))
            }
          </Growing>
        </>
      ) : null}
    </Screen>
  );
}

export type ReleasedReservationProps = {
  header: ReactNode;
  /** The reservation released; null when the list no longer holds it. */
  released: ReleasedView | null;
  /** M11's history of the line, for a role that may manage stock; none otherwise. */
  onMovement?: (() => void) | undefined;
  onBack: () => void;
};

/** One released. */
export function ReleasedReservation(props: ReleasedReservationProps) {
  const released = props.released;
  return (
    <Screen
      testID="shop-reservation-released"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button label={tp("reservations.released.back")} onPress={props.onBack} testID="shop-reservation-back" />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {released ? tp("reservations.released.title") : tp("reservations.title")}
      </Txt>
      {released ? (
        <>
          <SaleCard card={released.card} testID="shop-reservation-card" />
          <StatusCard icon="check" title={released.units} edge="confirmed" testID="shop-reservation-units">
            {released.cancelled ? <Txt testID="shop-reservation-cancelled">{released.cancelled}</Txt> : null}
          </StatusCard>
          {props.onMovement ? (
            <Button
              kind="secondary"
              label={tp("reservations.released.movement")}
              onPress={props.onMovement}
              testID="shop-reservation-movement"
            />
          ) : null}
        </>
      ) : (
        <StatusCard icon="info" title={tp("reservations.released.goneTitle")} testID="shop-reservation-gone">
          <Txt>{tp("reservations.released.goneBody")}</Txt>
        </StatusCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  // `Rows`' row (src/ui/Card.tsx), without a node of its own for a screen reader.
  amountRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 10 },
  amountStacked: { gap: 2, paddingVertical: 10 },
  grow: { flex: 1 },
  end: { flex: 1, textAlign: "right" },
});
