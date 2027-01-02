// B33 / Zones du plan (Stage 7, slice 3; ux §09; T18, T29; docs/design/handoff-9/dessins-acheteur.jpg, page 5): « Où peux-tu
// retirer le produit ? », the plan's zones to tick, for this plan alone; to join it, or to change them once in it. Every word
// comes from src/plans/buyingWords.ts; the flow is src/plans/ZonesFlow.tsx.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { ZonesView } from "../plans/buyingWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { News } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Room, Txt } from "../ui/Txt.tsx";
import { Stopped, type DayStopped } from "./Daily.tsx";
import { SelectedLine } from "./Places.tsx";

export type PlanZonesProps = {
  onBack: () => void;
  /** Null until it's read, or when there's nothing to choose. */
  view: ZonesView | null;
  selected: readonly string[];
  onToggle: (zoneId: string) => void;
  onAll: () => void;
  /** There's nothing to choose, and why. */
  held: { title: string; body: string | null; onPlan: () => void } | null;
  stopped: DayStopped | null;
  /** What the last press came to, or what changed meanwhile; `said`, once each. */
  notice: { text: string; said: string } | null;
  /** Why the button waits; null when it doesn't. */
  waits: string | null;
  busy: boolean;
  onSend: () => void;
};

export function PlanZones({
  onBack,
  view,
  selected,
  onToggle,
  onAll,
  held,
  stopped,
  notice,
  waits,
  busy,
  onSend,
}: PlanZonesProps) {
  return (
    <Screen
      title={tb("buying.title")}
      onBack={onBack}
      backLabel={tb("daily.back")}
      plain
      dock={
        view ? (
          <>
            {waits ? (
              <Txt variant="sub" style={styles.waits} testID="join-plan-waits">
                {waits}
              </Txt>
            ) : null}
            <Button
              label={view.label}
              {...(waits ? { hint: waits } : {})}
              disabled={waits !== null}
              busy={busy}
              busyLabel={tb("buying.join.joining")}
              onPress={onSend}
              testID="join-plan-send"
            />
          </>
        ) : undefined
      }
      testID={view ? "join-plan" : "join-plan-waiting"}
    >
      {stopped ? <Stopped stopped={stopped} loading={tb("buying.loadingOne")} failed={tb("buying.failedOne")} /> : null}
      {held ? (
        <>
          <StatusCard icon="info" title={held.title} testID="join-plan-held">
            {held.body ? <Txt>{held.body}</Txt> : null}
          </StatusCard>
          <Button kind="secondary" label={tb("buying.join.see")} onPress={held.onPlan} testID="join-plan-see" />
        </>
      ) : null}
      {view ? (
        <>
          <View>
            <Txt variant="title" accessibilityRole="header">
              {view.title}
              <Room />
            </Txt>
            <Txt variant="sub">{view.plan}</Txt>
          </View>
          <News said={notice?.said ?? null}>
            <StatusCard icon="warning" title={notice?.text ?? ""} edge="warn" testID="join-plan-notice" />
          </News>
          {view.noneOfTheirs ? <Txt testID="join-plan-none-common">{view.noneOfTheirs}</Txt> : null}
          <View>
            <SelectedLine
              count={selected.length}
              read
              all={selected.length === view.zones.length}
              onAll={view.zones.length > 1 && !busy ? onAll : undefined}
              id="join-plan"
            />
            {view.zones.map((zone) => (
              <CheckRow
                key={zone.id}
                label={zone.name}
                checked={selected.includes(zone.id)}
                disabled={busy}
                onPress={() => {
                  onToggle(zone.id);
                }}
                testID={`join-plan-zone-${zone.id}`}
              />
            ))}
          </View>
          <Txt variant="sub">{tb("buying.join.only")}</Txt>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({ waits: { textAlign: "center" } });
