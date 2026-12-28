// M13 / Dire mes conditions (Stage 6, slice 12; ai §10.1; T67, T69; docs/plans/stage-6-app-guided-terms.md), with the
// parts of M06 / Décrire l'offre (handoff 4's F26): one field for the shop's own words, one button that fills the plan,
// and the way back to filling it by hand. Nothing here draws a word the server read: what it heard goes in the pages'
// own fields. The flow (src/pro/PlanEditorFlow.tsx) holds every piece of state.
import { formatAmount } from "@monbro/domain/format";
import type { ReactNode } from "react";

import { MOST_MESSAGE } from "../api/guidance.ts";
import { tp } from "../copy/index.ts";
import type { DescribeLine } from "../pro/offerGuide.ts";
import { Button } from "../ui/Button.tsx";
import { News } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { Dock } from "./Pro.tsx";
import { Offline } from "./Register.tsx";

/** The example's sums, written as every sum is (T48). */
const EXAMPLE = { first: formatAmount(15_000), lower: formatAmount(12_000), deposit: formatAmount(3_000) };

export type PlanDescribeProps = {
  header: ReactNode;
  /** The product the plan is for. */
  title: string;
  words: string;
  onWords: (words: string) => void;
  busy: boolean;
  line: DescribeLine | null;
  /** RATE_LIMITED's words, in vous (`tooManyPro`). */
  limited?: string | undefined;
  onFill: () => void;
  onClose: () => void;
  offline: boolean;
};

export function PlanDescribe(props: PlanDescribeProps) {
  const { line } = props;
  const failed =
    line?.kind === "lost" ? tp(line.offline ? "plans.say.lostOffline" : "plans.say.lost") : line ? props.limited : null;
  return (
    <Screen
      testID="plan-describe"
      tabbed
      header={props.header}
      dock={
        <Dock>
          <Button
            label={tp("plans.say.fill")}
            busy={props.busy}
            disabled={props.words.trim() === "" || props.offline}
            onPress={props.onFill}
            testID="plan-describe-fill"
          />
          <Button kind="text" label={tp("plans.say.manual")} onPress={props.onClose} testID="plan-describe-close" />
        </Dock>
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("plans.say.title")}
      </Txt>
      <Txt>{props.title}</Txt>
      <TextField
        label={tp("plans.say.field")}
        value={props.words}
        onChange={props.onWords}
        editable={!props.busy}
        multiline
        maxLength={MOST_MESSAGE}
        autoCapitalize="sentences"
        returnKeyType="default"
        hint={tp("plans.say.hint", EXAMPLE)}
        testID="plan-describe-words"
      />
      {props.busy ? (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="plan-describe-reading">
          {tp("plans.say.reading")}
        </Txt>
      ) : null}
      <News said={failed ?? null}>
        <Txt tone="critical" accessibilityLiveRegion="polite" testID="plan-describe-line">
          {failed}
        </Txt>
      </News>
      <Offline offline={props.offline} />
    </Screen>
  );
}
