// M04 · Espace Pro's Accueil (ux §16; spec §18; docs/plans/stage-2-app-dashboard.md):
// - `Dashboard` (handoff 0's F19, handoff 2's F12): « Tableau de bord », « À traiter » with one line for
//   each thing that waits and how many, the pickups and what to check before the requests (KD11), or
//   F12's panel with the time of the last refresh when nothing does; then « Actions commerciales ».
//   « Créer un Plan d’offre » and « Confirmer mes Prix du Jour » come with the stages that build them
//   (6 and 3).
// - `CounterDashboard` (handoff 3's part 2, F01): « Votre comptoir » for someone whose only task there
//   is the counter: the next purchases to hand over, as M16's cards, « Vérifier un retrait », and the
//   branch's sales.
// - « Revenir à mes achats » closes both: the frames draw no way back but Android's Back, and iOS has
//   none.
// Every word comes from src/pro/homeWords.ts, src/pro/counterWords.ts or the strings; this file only
// draws it.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { BoardCardView, Said } from "../pro/counterWords.ts";
import type { Todo, TodoKind } from "../pro/homeWords.ts";
import { Button } from "../ui/Button.tsx";
import { ActionCard, Card, FailurePanel, StatusCard } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Txt } from "../ui/Txt.tsx";
import { BoardCard } from "./Counter.tsx";
import { ProStalePanel, RoleLine, type ProStale } from "./Pro.tsx";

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
  /** The time of the last refresh, under the lines or in F12's panel (T52): null for a role that reads no
   * count, or under the stale panel, which gives it. */
  refreshed: Said | null;
  stale?: ProStale | null | undefined;
  failed?: HomeFailure | null | undefined;
  onOpen: (kind: TodoKind) => void;
  /** « Répondre aux recherches »: only for a role that may answer them (T20). */
  onAnswer?: (() => void) | undefined;
  onBack: () => void;
};

/** M04 / Tableau de bord (F19) and M04 / Rien à traiter (F12). */
export function Dashboard(props: DashboardProps) {
  const { header, todos, refreshed, stale, failed, onOpen, onAnswer, onBack } = props;
  const time = refreshed ? (
    <Txt variant="sub" accessibilityLabel={refreshed.spoken} testID="pro-home-refreshed">
      {refreshed.text}
    </Txt>
  ) : null;
  return (
    <Screen testID="pro-home" tabbed header={header}>
      <Txt variant="title">{tp("home.title")}</Txt>
      {stale ? <ProStalePanel stale={stale} id="pro-home" /> : null}
      <Txt variant="section">{tp("home.todo")}</Txt>
      {todos === null ? (
        failed ? (
          <Failed failed={failed} />
        ) : (
          <Loading />
        )
      ) : todos.length > 0 ? (
        <Card testID="pro-home-todos">
          <View style={styles.todos}>
            {todos.map((one) => (
              <Link
                key={one.kind}
                label={one.label}
                accessibilityLabel={one.spoken}
                chevron
                onPress={() => {
                  onOpen(one.kind);
                }}
                testID={`pro-home-${one.kind}`}
              />
            ))}
          </View>
          {time}
        </Card>
      ) : (
        <StatusCard icon="check" title={tp("empty.homeTitle")} testID="pro-home-none">
          {props.all ? <Txt>{tp("empty.homeBody")}</Txt> : null}
          {time}
        </StatusCard>
      )}
      {onAnswer ? (
        <>
          <Txt variant="section">{tp("home.actions")}</Txt>
          <ActionCard title={tp("home.answer")} line={tp("home.answerLine")} onPress={onAnswer} testID="pro-answer" />
        </>
      ) : null}
      <Back onBack={onBack} />
    </Screen>
  );
}

export type CounterDashboardProps = {
  header: ReactNode;
  role: string;
  /** The next purchases to hand over, the nearest deadline first; null until the first answer. */
  cards: readonly BoardCardView[] | null;
  stale?: ProStale | null | undefined;
  failed?: HomeFailure | null | undefined;
  onOpen: (card: BoardCardView) => void;
  onCounter: () => void;
  onSales: () => void;
  onBack: () => void;
};

/** M04 / Caissier (F01). */
export function CounterDashboard(props: CounterDashboardProps) {
  return (
    <Screen testID="pro-home-counter" tabbed header={props.header}>
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("home.counter.title")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="pro-home" /> : null}
      <Txt variant="section">{tp("home.counter.next")}</Txt>
      {props.cards === null ? (
        props.failed ? (
          <Failed failed={props.failed} />
        ) : (
          <Loading />
        )
      ) : props.cards.length > 0 ? (
        props.cards.map((card) => <BoardCard key={card.id} card={card} onOpen={props.onOpen} />)
      ) : (
        <Txt variant="sub" testID="pro-home-none">
          {tp("counter.none.ready")}
        </Txt>
      )}
      <Card testID="pro-home-check">
        <Txt variant="section">{tp("home.counter.checkTitle")}</Txt>
        <Txt>{tp("home.counter.checkBody")}</Txt>
        <Button label={tp("counter.counterOpen")} onPress={props.onCounter} testID="pro-home-open-counter" />
      </Card>
      <Button kind="secondary" label={tp("home.counter.sales")} onPress={props.onSales} testID="pro-home-sales" />
      <Back onBack={props.onBack} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  // F19's lines: 48-point links, 8 apart.
  todos: { gap: 8 },
});
