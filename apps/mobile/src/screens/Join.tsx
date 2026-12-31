// B17 · « Confirmer ma participation » (ux §11; spec §11), as the founder's mockup of 29 December 2026 draws it (ADR-086;
// docs/plans/stage-6-app-redesign.md): the product, how many of it where a plan lets each buyer take several (their
// drawing of 30 December 2026; ADR-098), what is paid now, alone and large; the highest price of a plan that
// succeeds and the most that's left to pay; what becomes of the money; where and when to collect.
// Then what the mockup leaves out and the rules ask for: how to pay, until when to leave, and the one box, which names the
// maximum (T33), with « les conditions du plan » as a target of its own that doesn't tick it. « Payer » is held until
// everything is chosen, with what's missing over it.
// Every word comes from src/plans/joinWords.ts; the flow is src/plans/JoinFlow.tsx.
import { StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { AmountRow, JoinView } from "../plans/joinWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { StatusCard, useStacked } from "../ui/Card.tsx";
import { CheckRow, RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Stepper } from "../ui/Stepper.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Stopped, type DayStopped } from "./Daily.tsx";
import { Simulated } from "./Payments.tsx";
import { Fact, Panel, ProductRow } from "./PlanParts.tsx";

/** « Avant · 10 500 F CFA »: what an amount was when the buyer last agreed. */
const was = (amount: Said | null) =>
  amount && { text: tb("join.was", { amount: amount.text }), spoken: tb("join.was", { amount: amount.spoken }) };

/** « Reste à payer au maximum · 11 500 F », and what it was under it when it changed. */
function Amount({ row, stacked }: { row: AmountRow; stacked: boolean }) {
  const before = was(row.was);
  return (
    <View
      accessible
      accessibilityLabel={[row.label.spoken, row.amount.spoken, before?.spoken].filter(Boolean).join(", ")}
      testID={`join-${row.id}`}
      style={stacked ? undefined : styles.row}
    >
      <Txt style={stacked ? undefined : styles.label}>{row.label.text}</Txt>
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
  onPieces: (count: number) => void;
  /** Its page is in front: what moved under another one is said on the way back. */
  inFront?: boolean;
  /** The amounts are being asked for, for another number or because those read no longer hold: there's nothing to accept
   * yet. */
  held: boolean;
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
      plain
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
          <ProductRow entry={view.entry} exact={view.exact} shop={view.shop} testID="join-product" />
          {view.changed ? (
            <StatusCard icon="info" title={view.changed.title} testID="join-changed">
              <Txt>{props.accepted ? view.changed.accepted : view.changed.body}</Txt>
            </StatusCard>
          ) : null}
          {view.pieces ? (
            <Stepper
              label={tb("join.pieces.title")}
              note={view.pieces.note}
              value={view.pieces.value}
              most={view.pieces.most}
              onChange={props.onPieces}
              less={tb("join.pieces.less")}
              more={tb("join.pieces.more")}
              disabled={props.locked}
              inFront={props.inFront}
              testID="join-pieces"
            />
          ) : null}
          <Panel>
            <View
              accessible
              accessibilityLabel={[`${tb("join.now")}, ${view.total.spoken}`, was(view.totalWas)?.spoken]
                .filter(Boolean)
                .join(", ")}
              testID="join-total"
            >
              <Txt>{tb("join.now")}</Txt>
              <Txt variant={stacked ? "amount" : "price"}>
                {view.total.text}
                <Room />
              </Txt>
              {view.totalWas ? <Txt variant="sub">{was(view.totalWas)?.text}</Txt> : null}
            </View>
            {view.parts.map((row) => (
              <Amount key={row.id} row={row} stacked={stacked} />
            ))}
          </Panel>
          {view.rows.length > 0 ? (
            <View>
              {view.rows.map((row) => (
                <View key={row.id} style={styles.ruled}>
                  <Amount row={row} stacked={stacked} />
                </View>
              ))}
              {view.rest ? (
                <Txt variant="sub" style={styles.rest}>
                  {view.rest}
                </Txt>
              ) : null}
            </View>
          ) : null}
          <Panel>
            <View style={styles.assured}>
              <Icon name="shield" color={color.forest} />
              <View style={styles.sentences}>
                {view.assured.map((line) => (
                  <Txt key={line}>{line}</Txt>
                ))}
              </View>
            </View>
          </Panel>
          <View style={styles.lines}>
            <Fact icon="pin" said={view.pickup} testID="join-pickup" />
            <Txt variant="sub" accessibilityLabel={view.pickupLast.spoken} testID="join-pickup-last">
              {view.pickupLast.text}
            </Txt>
            {view.address.map((line) => (
              <Txt key={line}>{line}</Txt>
            ))}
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
              disabled={props.locked || props.held}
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
  ruled: {
    minHeight: touch,
    justifyContent: "center",
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: hairline.row,
  },
  rest: { paddingTop: 8 },
  assured: { flexDirection: "row", alignItems: "center", gap: 12 },
  sentences: { flex: 1, gap: 4 },
  lines: { gap: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  label: { flexShrink: 1 },
  right: { alignItems: "flex-end" },
  // Under the box's words: 26 points of box, 14 beside it.
  conditions: { marginLeft: 40 },
  waits: { textAlign: "center" },
});
