// M04 · Espace Pro's Accueil (ux §16; spec §18), as the founder asked for it on 23 December 2026: one
// list of what to do now, in a shop's words (ADR-067; docs/plans/simple-home.md), drawn from their mockups of the 29th
// (ADR-088; docs/plans/stage-6-app-pro-pages.md):
// - `Dashboard` (handoff 0's F19, handoff 2's F12): « À faire maintenant », one line for each thing that
//   waits, how many in front of it in large, pressed as a whole: the reservations to hand over and what to put
//   right before the requests (KD11), or F12's panel when nothing does. « Répondre aux recherches » is the tab Demandes, below.
// - `CounterDashboard` (handoff 3's part 2, F01), for someone whose only task there is the counter:
//   « Réservations à remettre », the next ones as M16's cards (src/screens/SaleCard.tsx), and
//   « Rechercher une réservation » held above the tabs, as on Ventes.
// - « Revenir à mes achats » closes both: the frames draw no way back but Android's Back, and iOS has
//   none.
// The time of the last refresh shows with the copy kept: under it while it's read again, in the panel
// offline or after a read that failed (T52).
// Every word comes from src/pro/homeWords.ts, src/pro/counterWords.ts or the strings; this file only
// draws it.
import type { ReactNode } from "react";

import { tp } from "../copy/index.ts";
import type { BoardCardView } from "../pro/counterWords.ts";
import type { Todo, TodoKind } from "../pro/homeWords.ts";
import { Button } from "../ui/Button.tsx";
import { FailurePanel, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Way, WaysCard } from "../ui/Way.tsx";
import { BoardCards } from "./Counter.tsx";
import { Dock, ProStalePanel, Refreshing, type ProStale } from "./Pro.tsx";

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

const Back = ({ onBack }: { onBack: () => void }) => (
  <Button kind="text" label={tp("back")} onPress={onBack} testID="pro-back" />
);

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
  onBack: () => void;
};

/** M04 / Tableau de bord (F19), M04 / Rien à traiter (F12) and M04 / Finance. */
export function Dashboard(props: DashboardProps) {
  const { header, todos, all, stale, failed, onOpen, check, onBack } = props;
  return (
    <Screen testID="pro-home" tabbed header={header}>
      <Txt variant="title">{tp("home.title")}</Txt>
      {stale ? <ProStalePanel stale={stale} id="pro-home" /> : null}
      {todos === null ? (
        failed ? (
          <Failed failed={failed} />
        ) : (
          <Loading />
        )
      ) : todos.length > 0 || check ? (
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
      ) : props.onMoney ? null : (
        <StatusCard icon="check" title={tp("empty.homeTitle")} testID="pro-home-none">
          {all ? <Txt>{tp("empty.homeBody")}</Txt> : null}
        </StatusCard>
      )}
      {props.onMoney ? (
        <WaysCard testID="pro-home-money">
          <Way first icon="receipt" label={tp("money.title")} onPress={props.onMoney} testID="sales-money" />
        </WaysCard>
      ) : null}
      <Refreshing since={props.refreshing} id="pro-home" />
      <Back onBack={onBack} />
    </Screen>
  );
}

export type CounterDashboardProps = {
  header: ReactNode;
  /** The next purchases to hand over, the nearest deadline first; null until the first answer. */
  cards: readonly BoardCardView[] | null;
  stale?: ProStale | null | undefined;
  /** As `Dashboard`'s. */
  refreshing?: string | null | undefined;
  failed?: HomeFailure | null | undefined;
  onOpen: (card: BoardCardView) => void;
  onSearch: () => void;
  /** More wait than the page names: Ventes has them all. */
  onMore?: (() => void) | undefined;
  onBack: () => void;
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
        <BoardCards cards={props.cards} onOpen={props.onOpen} />
      ) : (
        <Txt variant="sub" testID="pro-home-none">
          {tp("counter.none.ready")}
        </Txt>
      )}
      {props.onMore ? (
        <Link label={tp("home.counter.more")} chevron onPress={props.onMore} testID="pro-home-more" />
      ) : null}
      <Refreshing since={props.refreshing} id="pro-home" />
      <Back onBack={props.onBack} />
    </Screen>
  );
}
