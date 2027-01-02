// M04 · Espace Pro's Accueil (ux §16; spec §18), as the founder asked for it on 23 December 2026: one
// list of what to do now, in a shop's words (ADR-067; docs/plans/simple-home.md), drawn from their mockups of the 29th
// (ADR-088; docs/plans/stage-6-app-pro-pages.md):
// - `Dashboard` (handoff 0's F19, handoff 2's F12): « À faire », one line for each thing that waits, how many in front of it
//   in large, pressed as a whole: the reservations to hand over and what to put right first (KD11). Then the clients'
//   requests themselves (ADR-108; docs/plans/stage-6-app-pro-home.md), each on its card, and « Mes réponses ». F12's panel
//   when nothing waits at all. Under them, in a part of their own, the Plans d'achat the shop could answer (M23;
//   src/screens/ShopWanted.tsx).
// - `CounterDashboard` (handoff 3's part 2, F01), for someone whose only task there is the counter:
//   « Réservations à remettre », the next ones as Ventes' cards (src/screens/SaleCard.tsx), and
//   « Rechercher une réservation » held above the tabs, as on Ventes.
// - « Revenir à mes achats » closes both: the frames draw no way back but Android's Back, and iOS has
//   none.
// The time of the last refresh shows with the copy kept: under it while it's read again, in the panel
// offline or after a read that failed (T52).
// Every word comes from src/pro/homeWords.ts, src/pro/counterWords.ts or the strings; this file only
// draws it.
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { Todo, TodoKind } from "../pro/homeWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { Growing } from "../ui/Growing.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Way, WaysCard } from "../ui/Way.tsx";
import { Dock, ProStalePanel, Refreshing, type ProStale } from "./Pro.tsx";
import type { PhotoView } from "./Products.tsx";
import { WantedCards, type WantedCardsProps } from "./ShopWanted.tsx";
import { QuietPhoto, SaleCards, type SaleCardView } from "./SaleCard.tsx";

/** Why nothing could be read, with nothing kept to show. */
export type HomeFailure = { kind: "offline" | "unavailable"; retry: () => void };

function Failed({ failed }: { failed: HomeFailure }) {
  const offline = failed.kind === "offline";
  return (
    <FailurePanel
      tone="stopped"
      look="outlined"
      icon={offline ? "offline" : "warning"}
      title={tp(offline ? "stopped.offlineTitle" : "stopped.unavailableTitle")}
      retry={{ label: tp("stopped.retry"), onPress: failed.retry, testID: "pro-home-retry" }}
      testID="pro-home-failed"
    >
      {tp(offline ? "stopped.offlineBody" : "stopped.unavailableBody")}
    </FailurePanel>
  );
}

const Loading = () => (
  <Txt variant="sub" testID="pro-home-loading">
    {tp("loading")}
  </Txt>
);

/** A client's request on Accueil: a private one, or a price asked for. */
export type RequestCardView = {
  key: string;
  of: "lead" | "asked";
  /** The request's, or the product's variant. */
  id: string;
  photo: PhotoView;
  title: string;
  /** « 1 article · Neuf · Wi-Fi », « 2 clients demandent votre prix ». */
  line: string;
  /** What isn't a plain request to answer: a pause, or its answer that expired. */
  badge: string | null;
  /** « Cherche moins cher » (ADR-094). */
  note: string | null;
  /** « Répondre avant le 9 décembre à 10 h »; null once every client is answered. */
  until: string | null;
  spoken: string;
};

/** The clients' requests, for whoever may answer them. */
export type RequestsProps = {
  /** Null until the first answer. */
  cards: readonly RequestCardView[] | null;
  /** One of the two kinds can't be read: which words say it, over what the other gives. */
  failed: { title: string; retry: () => void } | null;
  onOpen: (card: RequestCardView) => void;
  /** « Mes réponses »: for whoever answers private requests. */
  onAnswers: (() => void) | null;
};

/** One request, the whole card its way there, heard as one. */
function RequestCard({ card, onOpen }: { card: RequestCardView; onOpen: () => void }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={card.spoken}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
      testID={`request-${card.key}`}
    >
      <Card>
        <View style={styles.request}>
          {stacked ? null : <QuietPhoto photo={card.photo} />}
          <View style={styles.words}>
            <Txt variant="strong">
              {card.title}
              <Room />
            </Txt>
            <Txt variant="sub" testID={`request-${card.key}-line`}>
              {card.line}
            </Txt>
            {card.note ? (
              <Txt variant="sub" testID={`request-${card.key}-note`}>
                {card.note}
              </Txt>
            ) : null}
            {card.until ? (
              <Txt variant="sub" testID={`request-${card.key}-until`}>
                {card.until}
              </Txt>
            ) : null}
            {card.badge ? <Badge label={card.badge} testID={`request-${card.key}-badge`} /> : null}
          </View>
          <Icon name="forward" color={color.ink} />
        </View>
      </Card>
    </Pressable>
  );
}

/** « Mes réponses », under the requests. */
const Answers = ({ onAnswers }: { onAnswers: () => void }) => (
  <Link label={tp("home.answers")} chevron onPress={onAnswers} testID="pro-home-answers" />
);

/** `quiet`: nothing waits at all, the page has said so already. */
function Requests({ requests, quiet }: { requests: RequestsProps; quiet: boolean }) {
  const { cards, failed } = requests;
  if (quiet) return requests.onAnswers ? <Answers onAnswers={requests.onAnswers} /> : null;
  return (
    <>
      <Txt variant="section" accessibilityRole="header">
        {tp("home.requests.title")}
      </Txt>
      {failed ? (
        <FailurePanel
          tone="stopped"
          look="outlined"
          icon="warning"
          title={failed.title}
          retry={{ label: tp("stopped.retry"), onPress: failed.retry, testID: "requests-retry" }}
          testID="requests-failed"
        />
      ) : null}
      {cards === null && !failed ? <Loading /> : null}
      {cards?.length === 0 && !failed ? (
        <Txt variant="sub" testID="requests-none">
          {tp("home.requests.none")}
        </Txt>
      ) : null}
      {cards ? (
        <Growing total={cards.length}>
          {(shown) =>
            cards.slice(0, shown).map((card) => (
              <RequestCard
                key={card.key}
                card={card}
                onOpen={() => {
                  requests.onOpen(card);
                }}
              />
            ))
          }
        </Growing>
      ) : null}
      {requests.onAnswers ? <Answers onAnswers={requests.onAnswers} /> : null}
    </>
  );
}

export type DashboardProps = {
  header: ReactNode;
  /** What waits, in order; empty for nothing; null until the first answer. */
  todos: readonly Todo[] | null;
  /** F12's line, when nothing waits: only for someone who'll see all it names there. */
  all: boolean;
  stale?: ProStale | null | undefined;
  /** When what shows was read, while it's read again; null once it's fresh, or under `stale`. */
  refreshing?: string | null | undefined;
  failed?: HomeFailure | null | undefined;
  onOpen: (kind: TodoKind) => void;
  /** The owner's turn to have this branch checked (FQ146), before anything else waits there. */
  check?: { label: string; onOpen: () => void } | null | undefined;
  /** For someone who only follows the branch's money, the way to it, whatever waits (M04 / Finance). */
  onMoney?: (() => void) | null;
  /** The clients' requests; null for a role that answers none. */
  requests?: RequestsProps | null | undefined;
  /** The Plans d'achat the branch could answer, in their own part under them (T66); null for who reads none. */
  wanteds?: WantedCardsProps | null | undefined;
};

/** M04 / Tableau de bord (F19), M04 / Rien à traiter (F12) and M04 / Finance. */
export function Dashboard(props: DashboardProps) {
  const { header, todos, all, stale, failed, onOpen, check, requests, wanteds } = props;
  const some = todos !== null && (todos.length > 0 || check);
  // With requests under it, a page with nothing else to do starts at them.
  const asked =
    [requests, wanteds].some((one) => one && (one.cards === null || one.failed)) ||
    Boolean(requests?.cards?.length) ||
    // One already answered waits for nothing.
    Boolean(wanteds?.cards?.some((one) => !one.answered));
  return (
    <Screen testID="pro-home" tabbed header={header}>
      <Txt variant="title" accessibilityRole="header">
        {tp("home.title")}
      </Txt>
      {stale ? <ProStalePanel stale={stale} id="pro-home" /> : null}
      {todos === null ? (
        failed ? (
          <Failed failed={failed} />
        ) : (
          <Loading />
        )
      ) : some ? (
        <WaysCard testID="pro-home-todos">
          {check ? (
            <Way first icon="shield" label={check.label} onPress={check.onOpen} testID="pro-home-check" />
          ) : null}
          {todos.map((one, index) => (
            <Way
              key={one.kind}
              first={index === 0 && !check}
              label={one.label}
              count={one.count}
              what={one.what}
              onPress={() => {
                onOpen(one.kind);
              }}
              testID={`pro-home-${one.kind}`}
            />
          ))}
        </WaysCard>
      ) : props.onMoney || asked ? null : (
        <StatusCard icon="check" title={tp("empty.homeTitle")} testID="pro-home-none">
          {all ? <Txt>{tp("empty.homeBody")}</Txt> : null}
        </StatusCard>
      )}
      {props.onMoney ? (
        <WaysCard testID="pro-home-money">
          <Way first icon="receipt" label={tp("money.title")} onPress={props.onMoney} testID="sales-money" />
        </WaysCard>
      ) : null}
      {requests && !(todos === null && failed && requests.cards === null) ? (
        <Requests requests={requests} quiet={todos !== null && !some && !asked} />
      ) : null}
      {wanteds && !(todos === null && failed && wanteds.cards === null) ? <WantedCards {...wanteds} /> : null}
      <Refreshing since={props.refreshing} id="pro-home" />
    </Screen>
  );
}

export type CounterDashboardProps = {
  header: ReactNode;
  /** The next purchases to hand over, the nearest deadline first; null until the first answer. */
  cards: readonly SaleCardView[] | null;
  stale?: ProStale | null | undefined;
  /** As `Dashboard`'s. */
  refreshing?: string | null | undefined;
  failed?: HomeFailure | null | undefined;
  onOpen: (card: SaleCardView) => void;
  onSearch: () => void;
  /** More wait than the page names: Ventes has them all. */
  onMore?: (() => void) | undefined;
};

/** M04 / Caissier (F01). */
export function CounterDashboard(props: CounterDashboardProps) {
  return (
    <Screen
      testID="pro-home-counter"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button label={tp("counter.search.open")} onPress={props.onSearch} testID="pro-home-search" />
        </Dock>
      }
    >
      <Txt variant="title">{tp("home.counter.title")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="pro-home" /> : null}
      {props.cards === null ? (
        props.failed ? (
          <Failed failed={props.failed} />
        ) : (
          <Loading />
        )
      ) : props.cards.length > 0 ? (
        <SaleCards cards={props.cards} onOpen={props.onOpen} />
      ) : (
        <Txt variant="sub" testID="pro-home-none">
          {tp("sales.none.ready")}
        </Txt>
      )}
      {props.onMore ? (
        <Link label={tp("home.counter.more")} chevron onPress={props.onMore} testID="pro-home-more" />
      ) : null}
      <Refreshing since={props.refreshing} id="pro-home" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  request: { flexDirection: "row", alignItems: "center", gap: 12 },
  words: { flex: 1, gap: 2 },
});
