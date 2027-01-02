// Giving something up, asked in the page before it's done: « Annuler ma participation » (B20; src/plans/useLeave.ts) and
// « Quitter le plan » (B33; src/plans/useQuit.ts). « Ajouter cette zone » (B34; src/plans/useAddZone.ts) is asked the same
// way, and gives nothing up.
import type { ComponentRef, Ref } from "react";
import type { Pressable } from "react-native";

import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard } from "../ui/Card.tsx";
import type { IconName } from "../ui/Icon.tsx";
import { News } from "../ui/News.tsx";
import { Txt } from "../ui/Txt.tsx";

/** What it does, asked, sent, and what came of the last press. */
export type LeaveProps = {
  /** What it does; null once they can't. */
  asked: Said | null;
  asking: boolean;
  busy: boolean;
  /** What the last press came to; `said`, once each. */
  notice: { text: string; said: string } | null;
  /** The server asked them to wait, as `notice` says. */
  waiting: boolean;
  offline: boolean;
  /** The press after which the plan says they left: where it's said comes into view. */
  left: number | null;
  /** Their payment, while the plan hasn't been read since a press. */
  payment: string | null;
  onAsk: () => void;
  onConfirm: () => void;
  onKeep: () => void;
};

export type LeaveRef = Ref<ComponentRef<typeof Pressable> | null> | undefined;

export type LeaveWords = {
  icon?: IconName;
  ask: string;
  title: string;
  keep: string;
  leaving: string;
  offline: string;
};

/** `id`: the testIDs' prefix. */
export function Leave({
  leave,
  leaveRef,
  words,
  id,
}: {
  leave: LeaveProps;
  leaveRef: LeaveRef;
  words: LeaveWords;
  id: string;
}) {
  const { asked, notice } = leave;
  const why = leave.offline ? words.offline : leave.waiting ? notice?.text : undefined;
  const waits = why ? { hint: why, disabled: true } : {};
  return (
    <>
      {leave.offline && asked !== null ? (
        <Txt variant="sub" testID={`${id}-waits`}>
          {words.offline}
        </Txt>
      ) : null}
      <News said={notice?.said ?? null}>
        <StatusCard icon="warning" title={notice?.text ?? ""} edge="warn" testID={`${id}-notice`} />
      </News>
      <News said={asked !== null && leave.asking ? "ask" : null}>
        <StatusCard icon={words.icon ?? "warning"} title={words.title} testID={`${id}-ask`}>
          <Txt accessibilityLabel={asked?.spoken}>{asked?.text}</Txt>
          <Button
            label={words.ask}
            onPress={leave.onConfirm}
            busy={leave.busy}
            busyLabel={words.leaving}
            {...waits}
            testID={`${id}-confirm`}
          />
          <Button
            kind="secondary"
            label={words.keep}
            onPress={leave.onKeep}
            disabled={leave.busy}
            testID={`${id}-keep`}
          />
        </StatusCard>
      </News>
      {asked === null || leave.asking ? null : (
        <Button kind="text" label={words.ask} onPress={leave.onAsk} {...waits} ref={leaveRef} testID={id} />
      )}
    </>
  );
}
