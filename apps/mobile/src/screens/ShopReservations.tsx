// Ventes (M12, M16; ux §16; spec §9, §14, §18; ADR-108; docs/plans/stage-6-app-pro-sales.md), as the founder approved it
// on 31 December 2026:
// - `Sales`: the number a buyer shows, typed at the top, and one list of the branch's reservations in two views, « À
//   remettre » and « Terminées », each on its card (src/screens/SaleCard.tsx). While a number is typed, only those that
//   hold it show, whichever view they're in.
// - Libérée: one expired or cancelled, its units back in free stock once (T23), and M11's line.
// A shop never ends a buyer's reservation (FQ45): nothing here sends anything.
// Every word comes from src/pro/reservationWords.ts; this file only draws it.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { ReleasedView, SalesView } from "../pro/reservationWords.ts";
import { Button } from "../ui/Button.tsx";
import { FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Segment } from "../ui/Segment.tsx";
import { SearchField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline } from "./Register.tsx";
import { SaleCard, SaleCards, type SaleCardView } from "./SaleCard.tsx";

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

/** What a typed number finds: its cards; or why there's none. */
export type SalesFound = {
  cards: readonly SaleCardView[];
  /** The number isn't whole yet, or is nobody's here. */
  none: string | null;
  searching: boolean;
  failed: { onRetry: () => void } | null;
  offline: boolean;
};

export type SalesProps = {
  header: ReactNode;
  views: readonly { of: SalesView; label: string }[];
  view: SalesView;
  onView: (view: SalesView) => void;
  /** The cards the view keeps; null until the first answer. */
  cards: readonly SaleCardView[] | null;
  none: string;
  /** The branch has none at all yet. */
  never?: boolean | undefined;
  typed: string;
  onType: (typed: string) => void;
  /** Null while nothing is typed. */
  found: SalesFound | null;
  /** Offline or after a failed read with a copy kept: the copy under the panel. */
  stale?: ProStale | null | undefined;
  /** Nothing to show: offline or the read failed. */
  failed?: { offline: boolean; onRetry: () => void } | null | undefined;
  onOpen: (card: SaleCardView) => void;
};

function Found({ found, onOpen }: { found: SalesFound; onOpen: (card: SaleCardView) => void }) {
  return (
    <>
      {found.searching ? (
        <Txt variant="sub" testID="sales-searching">
          {tp("counter.search.searching")}
        </Txt>
      ) : null}
      {found.none ? <Txt testID="sales-found-none">{found.none}</Txt> : null}
      {found.failed ? (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={tp("counter.search.failed")}
          retry={{ label: tp("stopped.retry"), onPress: found.failed.onRetry, testID: "sales-found-retry" }}
          testID="sales-found-failed"
        />
      ) : null}
      <Offline offline={found.offline} />
      <SaleCards cards={found.cards} onOpen={onOpen} />
    </>
  );
}

/** The tab itself. */
export function Sales(props: SalesProps) {
  return (
    <Screen testID="sales" tabbed header={props.header}>
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.title")}
      </Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="sales" /> : null}
      <SearchField
        label={tp("counter.search.label")}
        value={props.typed}
        onChange={props.onType}
        maxLength={12}
        code
        testID="sales-search"
      />
      {props.found ? (
        <Found found={props.found} onOpen={props.onOpen} />
      ) : (
        <>
          {props.failed && !props.cards ? (
            <FailurePanel
              tone="stopped"
              icon={props.failed.offline ? "offline" : "warning"}
              look="outlined"
              title={tp("counter.failedTitle")}
              retry={{ label: tp("stopped.retry"), onPress: props.failed.onRetry, testID: "sales-retry" }}
              testID="sales-failed"
            >
              {props.failed.offline ? tp("stopped.offlineBody") : tp("reservations.failedBody")}
            </FailurePanel>
          ) : null}
          {!props.cards && !props.failed ? (
            <Txt variant="sub" testID="sales-loading">
              {tp("loading")}
            </Txt>
          ) : null}
          {props.never ? (
            <StatusCard icon="receipt" title={tp("empty.salesTitle")} testID="sales-never">
              <Txt>{tp("empty.salesBody")}</Txt>
            </StatusCard>
          ) : props.cards ? (
            <>
              <Segment options={props.views} chosen={props.view} onChoose={props.onView} testID="sales-view" />
              {props.cards.length === 0 ? (
                <Txt variant="sub" testID="sales-none">
                  {props.none}
                </Txt>
              ) : null}
              <SaleCards cards={props.cards} onOpen={props.onOpen} />
            </>
          ) : null}
        </>
      )}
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
          <Button label={tp("counter.back")} onPress={props.onBack} testID="shop-reservation-back" />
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
  // `Rows`' row (src/ui/Card.tsx), without a node of its own for a screen reader.
  amountRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 10 },
  amountStacked: { gap: 2, paddingVertical: 10 },
  grow: { flex: 1 },
  end: { flex: 1, textAlign: "right" },
});
