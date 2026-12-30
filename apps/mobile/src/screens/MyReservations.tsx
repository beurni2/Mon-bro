// B22 / Mes réservations (ux §15: Moi holds the reservations, À retirer apart from the history; spec
// §14; docs/plans/stage-2-app-reservations.md, part 7b), as handoff 3's part 1 F38 draws it, and the
// card Accueil puts first for a pickup due today (B04 / Retrait du jour, F01).
// - Each reservation is one card (`ReservationCard`): its state's badge, the product's title, « Wend
//   Électronique · Pissy », « Neuf · quantité 1 » beside the catalog photo when there is one, as F38 and
//   F01 draw them (the list carries the product since the api lane's PR #184); to collect, « À payer au
//   retrait » with the amount and « Avant le 3 décembre à 14 h ». The whole card opens « Ma réservation », its one
//   page, whatever its state (docs/plans/stage-6-app-reservations.md).
// - « À retirer », then « Historique », each only when it has something; the first's cards without
//   the badge its heading already is, the second's saying when each ended (docs/plans/simple-home.md).
//   None to collect, one card says so.
// - Offline with the list kept: « Hors connexion » and the time of its last refresh (T52), the copy
//   under it; with nothing kept, offline or after a read that failed, the panel and « Réessayer ».
//   Both built from components.
// Part 5 of handoff 4 (docs/plans/stage-2a-app-frames.md, 8.5a; F05, F06): the way to one to collect an
// outlined button, to one that ended a text button; the deadline beside its clock; offline, part 3's
// notice look with « Réessayer » across it and the words F06 draws.
// Every word comes from src/requests/reservationWords.ts; this file only draws it.
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import { allSimulated } from "../payments/paymentWords.ts";
import type { ReservationCardView } from "../requests/reservationWords.ts";
import { Badge, Card, FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";
import { Simulated } from "./Payments.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

/** One reservation, on Accueil and in Mes réservations: its photo, its product, its shop, what's to pay and by when;
 * the whole card opens it, as a plan's does. Read as one, what its photo shows with it, as on every card (T71). */
export function ReservationCard({
  card,
  onOpen,
  stateSaid = false,
  simulationSaid = false,
}: {
  card: ReservationCardView;
  onOpen: (id: string) => void;
  /** The heading above it says its state: no badge (« Ton retrait du jour », « À retirer »). */
  stateSaid?: boolean;
  /** « Simulation » is over the cards, for them all (T44). */
  simulationSaid?: boolean;
}) {
  const stacked = useStacked();
  const id = `reservation-card-${card.id}`;
  const simulated = card.simulated && !simulationSaid;
  return (
    <Pressable
      onPress={() => {
        onOpen(card.id);
      }}
      accessibilityRole="link"
      accessibilityLabel={[
        tb("reserve.open"),
        // Money that isn't real is always said (T44).
        simulated ? tb("payments.simulated") : null,
        stateSaid ? card.spokenStateSaid : card.spoken,
        stacked ? null : entryPhotoSpoken(card.photo),
      ]
        .filter(Boolean)
        .join(". ")}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
      testID={`${id}-open`}
    >
      <Card testID={id}>
        {simulated ? <Simulated /> : null}
        {stateSaid ? null : (
          <View style={styles.badges}>
            <Badge label={card.badge} testID={`${id}-state`} />
          </View>
        )}
        <View style={styles.inline}>
          {stacked ? null : <EntryPhoto entry={card.photo} size="row" quiet />}
          <View style={styles.grow}>
            <Txt variant="strong">
              {card.title}
              <Room />
            </Txt>
            <Txt variant="sub">{card.place}</Txt>
            <Txt variant="sub" testID={`${id}-line`}>
              {card.line}
            </Txt>
          </View>
          <Icon name="forward" color={color.ink} />
        </View>
        {card.pay ? (
          <View testID={`${id}-pay`}>
            <Txt variant="sub">{tb("reserve.payTitle")}</Txt>
            {/* At large text a size smaller, so that the sum and its « F CFA » stay on one line (T51). */}
            <Txt variant={stacked ? "section" : "amount"}>
              {card.pay.text}
              <Room />
            </Txt>
          </View>
        ) : null}
        {card.deadline ? (
          // Not a line of its own for a screen reader: the card is heard as one.
          <View style={styles.when}>
            <Icon name="clock" color={color.forest} />
            <Txt variant="strong" style={styles.grow} testID={`${id}-deadline`}>
              {card.deadline.text}
              <Room />
            </Txt>
          </View>
        ) : null}
        {card.held ? <Txt testID={`${id}-held`}>{card.held}</Txt> : null}
        {card.ended ? (
          <Txt variant="sub" testID={`${id}-ended`}>
            {card.ended.text}
          </Txt>
        ) : null}
      </Card>
    </Pressable>
  );
}

export type MyReservationsProps = {
  onBack: () => void;
  /** The buyer's reservations as last read, split by their state as of now; null until the first
   * answer. */
  list: { due: readonly ReservationCardView[]; history: readonly ReservationCardView[] } | null;
  /** The list couldn't be read, offline or failed: with a copy kept, shown under the panel, or with
   * nothing to show. */
  stopped: { kind: "kept"; stale: Stale } | { kind: "failed"; offline: boolean; onRetry: () => void } | null;
  /** « Ma réservation ». */
  onOpen: (reservationId: string) => void;
};

/** B22 / Mes réservations (F38). */
export function MyReservations({ onBack, list, stopped, onOpen }: MyReservationsProps) {
  const simulated = allSimulated(list?.due ?? []);
  return (
    <Screen
      title={tb("reserve.listTitle")}
      onBack={onBack}
      backLabel={tb("reserve.backMe")}
      tabbed
      testID="my-reservations"
    >
      {stopped?.kind === "kept" ? (
        <StalePanel stale={stopped.stale} id="my-reservations" look="notice" body={tb("pickup.offlineBody")} />
      ) : null}
      {stopped?.kind === "failed" && !list ? (
        <FailurePanel
          look="notice"
          tone="stopped"
          icon={stopped.offline ? "offline" : "warning"}
          title={tb("reserve.listFailed")}
          retry={{ label: tb("reserve.retry"), onPress: stopped.onRetry, testID: "my-reservations-retry" }}
          testID="my-reservations-failed"
        >
          {stopped.offline ? tb("reserve.failedBody") : tb("reserve.listFailedBody")}
        </FailurePanel>
      ) : null}
      {!list && !stopped ? (
        <Txt variant="sub" testID="my-reservations-loading">
          {tb("reserve.listLoading")}
        </Txt>
      ) : null}
      {list ? (
        <>
          {list.due.length > 0 ? (
            <>
              <Txt variant="section" accessibilityRole="header" testID="my-reservations-due-title">
                {tb("reserve.toCollect")}
              </Txt>
              {simulated ? <Simulated /> : null}
              {list.due.map((card) => (
                <ReservationCard key={card.id} card={card} onOpen={onOpen} stateSaid simulationSaid={simulated} />
              ))}
            </>
          ) : (
            <StatusCard icon="bag" title={tb("reserve.noneToCollect")} testID="my-reservations-none-due">
              <Txt>{tb("reserve.noneToCollectBody")}</Txt>
            </StatusCard>
          )}
          {list.history.length > 0 ? (
            <>
              <Txt variant="section" accessibilityRole="header" testID="my-reservations-history-title">
                {tb("reserve.history")}
              </Txt>
              {list.history.map((card) => (
                <ReservationCard key={card.id} card={card} onOpen={onOpen} />
              ))}
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  inline: { flexDirection: "row", alignItems: "center", gap: 12 },
  when: { flexDirection: "row", alignItems: "center", gap: 8 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  pressed: { opacity: 0.7 },
  grow: { flex: 1 },
});
