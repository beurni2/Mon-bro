// B22 / Mes réservations (ux §15: Moi holds the reservations, À retirer apart from the history; spec
// §14; docs/plans/stage-2-app-reservations.md, part 7b), as handoff 3's part 1 F38 draws it, and the
// card Accueil puts first for a pickup due today (B04 / Retrait du jour, F01).
// - Each reservation is one card (`ReservationCard`): its state's badge, the product's title, « Wend
//   Électronique · Pissy », « Neuf · quantité 1 » beside the catalog photo, labelled, or its labelled
//   placeholder (FQ56), as F38 and F01 draw them (the list carries the product since the api lane's PR
//   #184); to collect, « À payer au retrait » with the amount and « Avant le 3 décembre à 14 h »; then
//   « Réservation R-3218 » (« · terminée le … » once it lapsed), and « Voir mon retrait », which opens
//   B23 / Mon retrait (slice 8a), or, once it ended, « Voir ma réservation », which opens B22 / Ma
//   réservation.
// - « À retirer », then « Historique »; each part's empty state in the frame's words (« Aucune
//   ancienne réservation », « Tes réservations terminées apparaîtront ici. »), À retirer's built from
//   components.
// - Offline with the list kept: « Hors connexion » and the time of its last refresh (T52), the copy
//   under it; with nothing kept, offline or after a read that failed, the panel and « Réessayer ».
//   Both built from components.
// Part 5 of handoff 4 (docs/plans/stage-2a-app-frames.md, 8.5a; F05, F06): « Voir mon retrait » an
// outlined button and « Voir ma réservation » a text button, centred, where both were links; the
// deadline beside its clock; offline, part 3's notice look with « Réessayer » across it and the
// words F06 draws (« Ces informations sont celles de ta dernière actualisation. », B23's own).
// Every word comes from src/requests/reservationWords.ts; this file only draws it.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { ReservationCardView } from "../requests/reservationWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { MediaHead } from "./Find.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

/** « À payer au retrait » and the amount at the row's end, as F38 draws them; the amount under its label
 * when the text is large for the screen (T51), as `Rows` does. Not a node of its own for a screen
 * reader: the card's words are heard once, as one. */
function PayRow({ amount, testID }: { amount: string; testID: string }) {
  const stacked = useStacked();
  return (
    <View style={stacked ? styles.payStacked : styles.payRow} testID={testID}>
      <Txt variant="sub" style={stacked ? undefined : styles.grow}>
        {tb("reserve.payTitle")}
      </Txt>
      <Txt variant="strong" style={stacked ? undefined : styles.end}>
        {amount}
      </Txt>
    </View>
  );
}

/** One reservation (F38's card, F01's on Accueil). The card's words are read as one, its photo
 * silent, since the title names the product; « Voir mon retrait » (to collect: B23) or « Voir ma
 * réservation » (ended: B22) names the product it opens. */
export function ReservationCard({
  card,
  onOpen,
}: {
  card: ReservationCardView;
  onOpen: (id: string, pickup: boolean) => void;
}) {
  return (
    <Card testID={`reservation-card-${card.id}`}>
      <View
        style={styles.stack}
        accessible
        accessibilityLabel={card.spoken}
        testID={`reservation-card-${card.id}-words`}
      >
        <View style={styles.badges}>
          <Badge label={card.badge} testID={`reservation-card-${card.id}-state`} />
        </View>
        {/* The photo beside the title, the branch and the line, as F38 and part 5's F05 draw it; the
            card is read as one, so the photo isn't read again. */}
        <MediaHead photo={card.photo} photoHidden>
          <Txt variant="section">{card.title}</Txt>
          <Txt variant="sub">{card.place}</Txt>
          <Txt variant="sub" style={styles.semibold} testID={`reservation-card-${card.id}-line`}>
            {card.line}
          </Txt>
        </MediaHead>
        {card.pay ? <PayRow amount={card.pay.text} testID={`reservation-card-${card.id}-pay`} /> : null}
        {card.deadline || card.held || card.ended ? (
          <View style={card.pay ? styles.ruled : undefined}>
            {card.deadline ? (
              // Beside its clock, as part 5's F06 draws it; not DateLine, whose own label would be heard
              // apart from the card's words, read as one.
              <View style={styles.inline}>
                <Icon name="clock" color={color.ink} />
                <Txt
                  variant="sub"
                  style={[styles.grow, styles.semibold]}
                  testID={`reservation-card-${card.id}-deadline`}
                >
                  {card.deadline.text}
                </Txt>
              </View>
            ) : null}
            {card.held ? <Txt testID={`reservation-card-${card.id}-held`}>{card.held}</Txt> : null}
            {card.ended ? (
              <Txt variant="sub" testID={`reservation-card-${card.id}-ended`}>
                {card.ended.text}
              </Txt>
            ) : null}
          </View>
        ) : null}
      </View>
      <Button
        kind={card.pickup ? "secondary" : "text"}
        label={card.pickup ? tb("pickup.open") : tb("reserve.open")}
        spoken={
          card.pickup ? tb("pickup.openLabel", { title: card.title }) : tb("reserve.openLabel", { title: card.title })
        }
        onPress={() => {
          onOpen(card.id, card.pickup);
        }}
        testID={`reservation-card-${card.id}-open`}
      />
    </Card>
  );
}

export type MyReservationsProps = {
  onBack: () => void;
  /** The buyer's reservations as last read, split by their state as of now; null until the first
   * answer. */
  list: { due: readonly ReservationCardView[]; history: readonly ReservationCardView[] } | null;
  /** The list couldn't be read: offline with a copy kept (the copy is shown under the panel), or
   * nothing to show, offline or failed. */
  stopped: { kind: "offline"; stale: Stale } | { kind: "failed"; offline: boolean; onRetry: () => void } | null;
  /** `pickup`: to collect, B23 opens; otherwise B22. */
  onOpen: (reservationId: string, pickup: boolean) => void;
};

/** B22 / Mes réservations (F38). */
export function MyReservations({ onBack, list, stopped, onOpen }: MyReservationsProps) {
  return (
    <Screen
      title={tb("reserve.listTitle")}
      onBack={onBack}
      backLabel={tb("reserve.backMe")}
      tabbed
      testID="my-reservations"
    >
      {stopped?.kind === "offline" ? (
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
          <Txt variant="section" accessibilityRole="header" testID="my-reservations-due-title">
            {tb("reserve.toCollect")}
          </Txt>
          {list.due.length > 0 ? (
            list.due.map((card) => <ReservationCard key={card.id} card={card} onOpen={onOpen} />)
          ) : (
            <StatusCard icon="bag" title={tb("reserve.noneToCollect")} testID="my-reservations-none-due">
              <Txt>{tb("reserve.noneToCollectBody")}</Txt>
            </StatusCard>
          )}
          <Txt variant="section" accessibilityRole="header" testID="my-reservations-history-title">
            {tb("reserve.history")}
          </Txt>
          {list.history.length > 0 ? (
            list.history.map((card) => <ReservationCard key={card.id} card={card} onOpen={onOpen} />)
          ) : (
            <StatusCard icon="receipt" title={tb("reserve.noHistory")} testID="my-reservations-no-history">
              <Txt>{tb("reserve.noHistoryBody")}</Txt>
            </StatusCard>
          )}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 4 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start", marginBottom: 4 },
  semibold: { fontFamily: "SourceSans3_600SemiBold" },
  ruled: { borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 12, gap: 4 },
  // `Rows`' row (src/ui/Card.tsx), without a node of its own for a screen reader.
  payRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 10 },
  payStacked: { gap: 2, paddingVertical: 10 },
  grow: { flex: 1 },
  end: { flex: 1, textAlign: "right" },
});
