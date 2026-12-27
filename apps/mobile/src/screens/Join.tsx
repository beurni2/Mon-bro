// B17 · « Vérifier et payer » (Stage 6, slice 3; ux §11; spec §11; docs/plans/stage-6-app-pay.md), as handoff 8's
// F05 draws it, with the differences of docs/design/handoff-8/check.md: the product first (D18), « les conditions du
// plan » as a target of its own that doesn't tick the box (D7), fees on their own line (D15).
// One page: what's paid now, what's left at the counter now and at most, where and until when to collect, how to pay,
// until when to leave. One box. « Payer » is held until everything is chosen, with what's missing over it.
// Every word comes from src/plans/joinWords.ts; the flow is src/plans/JoinFlow.tsx.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { AmountRow, JoinView } from "../plans/joinWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard, useStacked } from "../ui/Card.tsx";
import { CheckRow, RadioRow } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { hairline } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Stopped, type DayStopped } from "./Daily.tsx";
import { Simulated } from "./Payments.tsx";

/** « Avant · 10 500 F CFA »: what an amount was when the buyer last agreed. */
const was = (amount: Said | null) =>
  amount && { text: tb("join.was", { amount: amount.text }), spoken: tb("join.was", { amount: amount.spoken }) };

/** « Au maximum · 12 000 F CFA », and what it was under it when it changed. */
function Amount({ row, stacked }: { row: AmountRow; stacked: boolean }) {
  const before = was(row.was);
  return (
    <View
      accessible
      accessibilityLabel={[row.label, row.amount.spoken, before?.spoken].filter(Boolean).join(", ")}
      testID={`join-${row.id}`}
      style={stacked ? undefined : styles.row}
    >
      <Txt style={stacked ? undefined : styles.label}>{row.label}</Txt>
      <View style={stacked ? undefined : styles.right}>
        <Txt variant="strong">
          {row.amount.text}
          <Room />
        </Txt>
        {before ? <Txt variant="sub">{before.text}</Txt> : null}
      </View>
    </View>
  );
}

export type JoinProps = {
  onBack: () => void;
  /** Null until it's quoted, or once it can't be. */
  view: JoinView | null;
  stopped: DayStopped | null;
  /** Nobody can join now, in a sentence; the plan's page says more. */
  ended: string | null;
  network: string | null;
  onNetwork: (id: string) => void;
  collects: boolean;
  onCollects: () => void;
  accepted: boolean;
  onAccept: () => void;
  onTerms: () => void;
  /** What « Payer » waits for; null once it can be pressed. */
  waits: string | null;
  busy: boolean;
  /** « Payer » is on its way, or its answer was lost: what was accepted stays as it is. */
  locked: boolean;
  /** What came of the last press: over the button, in place of what it waits for. */
  said: string | null;
  onPay: () => void;
};

export function Join(props: JoinProps) {
  const { view, stopped, ended, waits } = props;
  const stacked = useStacked();
  return (
    <Screen
      title={tb("join.title")}
      onBack={props.onBack}
      backLabel={tb("daily.back")}
      testID={view ? "join" : ended ? "join-ended" : "join-waiting"}
      dock={
        view ? (
          <>
            {props.said && (!waits || props.locked) ? (
              <Txt style={styles.waits} testID="join-said">
                {props.said}
              </Txt>
            ) : null}
            {waits ? (
              <Txt variant="sub" style={styles.waits} testID="join-waits">
                {waits}
              </Txt>
            ) : null}
            <Button
              label={view.pay.text}
              spoken={view.pay.spoken}
              {...(waits ? { hint: waits } : {})}
              disabled={waits !== null}
              busy={props.busy}
              onPress={props.onPay}
              testID="join-pay"
            />
          </>
        ) : undefined
      }
    >
      {stopped ? <Stopped stopped={stopped} loading={tb("join.loading")} failed={tb("join.failed")} /> : null}
      {ended ? (
        <>
          <Txt variant="strong">{ended}</Txt>
          <Button label={tb("join.back")} onPress={props.onBack} testID="join-back" />
        </>
      ) : null}
      {view ? (
        <>
          {view.simulated ? <Simulated /> : null}
          <View>
            <Txt variant="strong">
              {view.entry.title}
              <Room />
            </Txt>
            {view.exact ? <Txt variant="sub">{view.exact}</Txt> : null}
          </View>
          {view.changed ? (
            <StatusCard icon="info" title={view.changed.title} testID="join-changed">
              <Txt>{props.accepted ? view.changed.accepted : view.changed.body}</Txt>
            </StatusCard>
          ) : null}
          <View style={styles.block}>
            <View
              accessible
              accessibilityLabel={[`${tb("join.now")}, ${view.total.spoken}`, view.kind, was(view.totalWas)?.spoken]
                .filter(Boolean)
                .join(", ")}
              testID="join-total"
            >
              <Txt variant="sub">{tb("join.now")}</Txt>
              <Txt variant="amount">
                {view.total.text}
                <Room />
              </Txt>
              {view.parts.length > 0 ? null : <Txt variant="sub">{view.kind}</Txt>}
              {view.totalWas ? <Txt variant="sub">{was(view.totalWas)?.text}</Txt> : null}
            </View>
            {view.parts.map((row) => (
              <Amount key={row.id} row={row} stacked={stacked} />
            ))}
          </View>
          <View style={[styles.block, styles.ruled]}>
            {view.paidUp ? (
              <Txt testID="join-paid-up">{view.paidUp}</Txt>
            ) : (
              <>
                <Txt variant="strong" accessibilityRole="header">
                  {tb("join.left")}
                </Txt>
                {view.left.map((row) => (
                  <Amount key={row.id} row={row} stacked={stacked} />
                ))}
              </>
            )}
          </View>
          <View style={styles.lines}>
            <Txt variant="strong" testID="join-shop">
              {view.shop}
            </Txt>
            {view.address.map((line) => (
              <Txt key={line}>{line}</Txt>
            ))}
            <Txt accessibilityLabel={view.dates.spoken}>{view.dates.text}</Txt>
            {view.collect ? (
              <CheckRow
                label={view.collect}
                checked={props.collects}
                onPress={props.onCollects}
                disabled={props.locked}
                testID="join-collect"
              />
            ) : null}
          </View>
          <View accessibilityRole="radiogroup">
            <Txt variant="strong" accessibilityRole="header">
              {tb("join.network")}
            </Txt>
            {view.networks.map((one) => (
              <RadioRow
                key={one.id}
                label={one.name}
                checked={props.network === one.id}
                onPress={() => {
                  props.onNetwork(one.id);
                }}
                disabled={props.locked}
                testID={`join-network-${one.id}`}
              />
            ))}
          </View>
          <View style={styles.lines}>
            {view.rules.map((rule) => (
              <Txt key={rule.text} accessibilityLabel={rule.spoken}>
                {rule.text}
              </Txt>
            ))}
          </View>
          <View>
            <CheckRow
              label={view.accept.text}
              spoken={view.accept.spoken}
              checked={props.accepted}
              onPress={props.onAccept}
              disabled={props.locked}
              testID="join-accept"
            >
              <Txt variant="strong">
                {view.accept.text}
                <Room />
              </Txt>
              {view.mostWas ? <Txt variant="sub">{was(view.mostWas)?.text}</Txt> : null}
            </CheckRow>
            <Link
              label={tb("join.conditions")}
              accessibilityLabel={tb("plan.termsTitle")}
              onPress={props.onTerms}
              disabled={props.busy}
              style={styles.conditions}
              testID="join-conditions"
            />
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  ruled: { borderBottomWidth: 1, borderBottomColor: hairline.row, paddingBottom: 14 },
  lines: { gap: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  label: { flexShrink: 1 },
  right: { alignItems: "flex-end" },
  // Under the box's words: 26 points of box, 14 beside it.
  conditions: { marginLeft: 40 },
  waits: { textAlign: "center" },
});
