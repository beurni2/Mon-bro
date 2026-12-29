// « Ton code de retrait » on « Ma réservation » (B23, its page now B22's; docs/plans/simple-reservation.md;
// spec §14; T13, T49, T51; FQ50): the check of the product and the amount, « Afficher mon code » held
// until it's ticked (handoff 3's D1), then the six digits and what to do at the counter, and « Obtenir
// un nouveau code », asked first. Handoff 4's part 5 (F07, F08, V01) draws the code's area in a
// card on the forest edge, no box beside a code shown. « Remplacer mon code » hides the code at once;
// with no answer back it stays hidden (F08: « Code de retrait masqué », the notice, and « Réessayer »,
// which sends the replacement again under its key, T54); answered, the new code alone and « Ton nouveau
// code est affiché. L’ancien ne fonctionne plus. » (V01). Not read now, offline or its read failed, the
// card says the code is masked and why (F48).
// Every word comes from the strings or src/requests/pickupWords.ts; this file only draws it.
import { useEffect, useRef, type ComponentRef, type Ref } from "react";
import { AccessibilityInfo, StyleSheet, View, type Pressable } from "react-native";

import { tb } from "../copy/index.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Notice } from "../ui/Card.tsx";
import { CheckRow } from "../ui/Choice.tsx";
import { color, ground, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

/** The code once read: the digits, and how a screen reader says them. It stops working at the
 * reservation's deadline, which the page says once. */
export type ShownCode = { digits: string; spoken: string };

/** The code's card (F44): the check, « Afficher mon code », the code, and a new one on request. */
export type CodeProps = {
  checked: boolean;
  onCheck: () => void;
  /** Chosen once ticked: the code is read then, never before. */
  onShow: () => void;
  /** Read and shown; null before « Afficher mon code », while it's read, or if it couldn't be. */
  shown: ShownCode | null;
  loading: boolean;
  /** The read failed with nothing shown: why (the wait after too many reads, or the connection) and
   * « Réessayer ». */
  failed: { body: string; retry: () => void } | null;
  /** No connection and no code read yet: « Afficher mon code » held. */
  offline: boolean;
  reissue: {
    asking: boolean;
    /** The replacement sent and not yet answered: the code is hidden at once. */
    busy: boolean;
    /** Sent with no answer back (F08): the code stays hidden until « Réessayer » settles it. */
    unconfirmed: boolean;
    /** What became of the last replacement: `done`, the new code shown (V01). */
    notice: { text: string; done: boolean } | null;
    onAsk: () => void;
    onConfirm: () => void;
    onKeep: () => void;
    /** F08's « Réessayer »: the replacement again, under its key. */
    onRetry: () => void;
  };
};

type Focusable = Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0];

/** The code's card (F44; part 5's F07, F08, V01): the check, then « Afficher mon code »; once the code
 * shows, the code in its area and what to do with it; hidden while a replacement is under way or
 * unconfirmed. For a screen reader (T51), a replacement with no answer back gives the focus to
 * « Réessayer », and a new code shown takes it (the question's opener is gone by then). `quiet`: another
 * question is asked on the page, so « Obtenir un nouveau code » waits. */
export function CodeCard({
  check,
  howTo,
  code,
  quiet,
  openerRef,
}: {
  check: Said;
  /** What to do with the code at the counter. */
  howTo: string;
  code: CodeProps;
  quiet: boolean;
  /** « Obtenir un nouveau code », for the reader's focus to come back to it when the question closes. */
  openerRef?: Ref<ComponentRef<typeof Pressable> | null> | undefined;
}) {
  const { shown, reissue } = code;
  const retry = useRef<Focusable | null>(null);
  const digits = useRef<Focusable | null>(null);
  const done = reissue.notice?.done === true;
  useEffect(() => {
    if (reissue.unconfirmed && retry.current) AccessibilityInfo.sendAccessibilityEvent(retry.current, "focus");
  }, [reissue.unconfirmed]);
  useEffect(() => {
    if (done && digits.current) AccessibilityInfo.sendAccessibilityEvent(digits.current, "focus");
  }, [done]);
  const hidden = reissue.busy || reissue.unconfirmed;
  // The code shown, or hidden in its place by a replacement: the check is behind (F07's note: no box
  // beside a code shown).
  const past = code.checked && (shown !== null || hidden);
  return (
    <Card testID="pickup-code-card" style={styles.codeCard}>
      <Txt variant="section" accessibilityRole="header">
        {tb("pickup.codeTitle")}
      </Txt>
      {past ? null : (
        <>
          <Txt variant="sub">{tb("pickup.codeLead")}</Txt>
          <CheckRow
            label={check.text}
            spoken={check.spoken}
            checked={code.checked}
            onPress={code.onCheck}
            testID="pickup-check"
          />
        </>
      )}
      {past && hidden ? (
        <View style={[styles.codeArea, styles.masked]} testID="pickup-code-masked">
          <Txt variant="strong" accessibilityRole="header">
            {tb("pickup.maskedTitle")}
          </Txt>
          {reissue.unconfirmed ? <Txt variant="sub">{tb("pickup.maskedRetryBody")}</Txt> : null}
        </View>
      ) : null}
      {past && shown && !hidden ? (
        <>
          <View style={styles.codeArea} testID="pickup-code">
            <Txt
              variant="amount"
              style={styles.digits}
              accessibilityLabel={shown.spoken}
              ref={digits}
              testID="pickup-digits"
            >
              {shown.digits}
            </Txt>
          </View>
          <Txt variant="sub">{howTo}</Txt>
        </>
      ) : null}
      {past ? null : (
        <>
          {code.loading ? <Txt variant="sub">{tb("pickup.codeLoading")}</Txt> : null}
          {code.failed ? (
            <FailurePanel
              look="notice"
              tone="stopped"
              icon="warning"
              title={tb("pickup.codeFailed")}
              retry={{ label: tb("pickup.retry"), onPress: code.failed.retry, testID: "pickup-code-retry" }}
              testID="pickup-code-failed"
            >
              {code.failed.body}
            </FailurePanel>
          ) : null}
          {!code.loading && !code.failed ? (
            <Button
              label={tb("pickup.show")}
              onPress={code.onShow}
              disabled={!code.checked || code.offline}
              testID="pickup-show"
            />
          ) : null}
        </>
      )}
      {reissue.notice ? (
        <Notice
          icon={reissue.notice.done ? "check" : "info"}
          edge={reissue.notice.done ? "confirmed" : undefined}
          testID="pickup-reissue-notice"
        >
          {reissue.notice.text}
        </Notice>
      ) : null}
      {reissue.unconfirmed ? (
        <>
          <Notice icon="clock" testID="pickup-reissue-unconfirmed">
            {tb("pickup.reissueUnconfirmed")}
          </Notice>
          <Button
            kind="secondary"
            label={tb("pickup.retry")}
            onPress={reissue.onRetry}
            busy={reissue.busy}
            busyLabel={tb("pickup.reissuing")}
            disabled={code.offline}
            ref={retry}
            testID="pickup-reissue-retry"
          />
        </>
      ) : null}
      {past && shown && !hidden && !reissue.asking && !reissue.notice?.done && !quiet ? (
        <Button
          kind="text"
          label={tb("pickup.reissue")}
          onPress={reissue.onAsk}
          disabled={code.offline || reissue.busy}
          ref={openerRef}
          testID="pickup-reissue"
        />
      ) : null}
      {code.checked && reissue.asking ? (
        <Card testID="pickup-reissue-ask">
          <Txt variant="section" accessibilityRole="header">
            {tb("pickup.reissueTitle")}
          </Txt>
          <Txt>{tb("pickup.reissueBody")}</Txt>
          <Button
            label={tb("pickup.reissueConfirm")}
            onPress={reissue.onConfirm}
            busy={reissue.busy}
            busyLabel={tb("pickup.reissuing")}
            disabled={code.offline}
            testID="pickup-reissue-confirm"
          />
          <Button
            kind="secondary"
            label={tb("pickup.reissueKeep")}
            onPress={reissue.onKeep}
            disabled={reissue.busy}
            testID="pickup-reissue-keep"
          />
        </Card>
      ) : null}
    </Card>
  );
}

/** The code not read now (F48): masked, with why. */
export function MaskedCode({ online }: { online: boolean }) {
  return (
    <Card testID="pickup-masked">
      <Txt variant="section" accessibilityRole="header">
        {tb("pickup.maskedTitle")}
      </Txt>
      <Txt>{online ? tb("pickup.maskedRetryBody") : tb("pickup.maskedBody")}</Txt>
    </Card>
  );
}

const styles = StyleSheet.create({
  // `.code-card`: the card's edge in forest; the code on the ground of what counts most on a page (ADR-088), in its
  // middle; `.masked-code` dashed; `.pickup-code` 36 points, 0.14 em apart, in forest.
  codeCard: { borderColor: color.forest },
  codeArea: { backgroundColor: ground.panel, borderRadius: radius.control, padding: 14, gap: 8 },
  masked: { backgroundColor: color.cream, borderWidth: 1, borderColor: color.control, borderStyle: "dashed" },
  digits: { fontSize: 36, lineHeight: 50, letterSpacing: 5, color: color.forest, textAlign: "center" },
});
