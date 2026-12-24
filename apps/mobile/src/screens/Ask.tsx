// « Demander le prix » on a pack's own page (Stage 3, slice 5; B11 / Aucun prix, B12 / Envoyée;
// docs/plans/stage-3-ask-price.md), as handoff 6's F04 and F05 draw it: one button, who will read the
// request and what they won't; once sent, until when they may answer, in the button's place. Zones added
// since can be asked too (docs/design/handoff-6/check.md, D7). src/screens/Asked.tsx draws the answers.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { AskWords } from "../daily/askWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Notice } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { Txt } from "../ui/Txt.tsx";

/** Why a press didn't go through. */
export type AskNotice = {
  text: string;
  /** A wait being counted down. */
  wait: boolean;
  /** « Choisir d’autres zones », when one asked in is closed. */
  onZones: (() => void) | null;
};

/** A way to ask, whatever page it's on. */
export type AskAction = {
  busy: boolean;
  /** No connection: nothing can go (T52). */
  offline: boolean;
  /** The server asked to wait: the notice counts it down. */
  held: boolean;
  notice: AskNotice | null;
  onAsk: () => void;
};

export const NoticeLine = ({ notice }: { notice: AskNotice | null }) =>
  notice ? (
    <>
      <Notice icon={notice.wait ? "clock" : "warning"} testID="ask-notice">
        {notice.text}
      </Notice>
      {notice.onZones ? <Link label={tb("ask.otherZones")} onPress={notice.onZones} testID="ask-zones" /> : null}
    </>
  ) : null;

export function Sent({ until, where }: { until: Said; where: boolean }) {
  const after = where ? ` ${tb("ask.where")}` : "";
  return (
    <View style={styles.lines} testID="ask-sent">
      <Txt variant="strong">{tb("ask.sent")}</Txt>
      <Txt variant="sub" accessibilityLabel={`${until.spoken}${after}`}>
        {`${until.text}${after}`}
      </Txt>
    </View>
  );
}

/** A pack's page without a price: « Demander le prix », or what was sent (B11 / Aucun prix, B12 / Envoyée).
 * `answered`: its answers are already one line above. */
export function Ask({ words, action, answered }: { words: AskWords; action: AskAction; answered: boolean }) {
  return (
    <>
      {words.sent ? <Sent until={words.sent} where={!answered} /> : null}
      {words.button ? (
        <View style={styles.ask}>
          <NoticeLine notice={action.notice} />
          <Button
            kind={words.sent ? "secondary" : "primary"}
            label={words.button.label}
            onPress={action.onAsk}
            busy={action.busy || (words.button.line === null && !action.offline)}
            disabled={action.offline || action.held}
            testID="ask-price"
          />
          {action.offline || words.button.line !== null ? (
            <Txt variant="sub" testID="ask-who">
              {action.offline ? tb("ask.offline") : words.button.line}
            </Txt>
          ) : null}
        </View>
      ) : null}
      {words.nobody ? <Txt testID="ask-nobody">{words.nobody}</Txt> : null}
    </>
  );
}

const styles = StyleSheet.create({
  lines: { gap: 4 },
  ask: { gap: 8 },
});
