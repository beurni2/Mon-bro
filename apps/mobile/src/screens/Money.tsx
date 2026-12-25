// The shop's money (Stage 4, slice 4; ux §16; spec §18; docs/plans/stage-4-app-shop-money.md), as handoff 7's F08 and F09
// draw it, their differences in docs/design/handoff-7/check.md (D1, D7):
// - `MoneyPage`, M18 / Vue d'ensemble: the two totals, each over what it's made of, set in a little; a thin line closes
//   each group, and what isn't the shop's stands after the last. What the shop has to give back comes before them. « Bloqué » opens its page, its chevron beside its name
//   so that the amounts stay in one column.
// - `BlockedPage`, M18 / Bloqué: each sale whose money is held, and why.
// Nothing here pays, gives back or asks for a payout (T43). « Simulation — aucun argent réel » is over every amount of the
// simulated partner's (T44).
// Every word comes from src/pro/moneyWords.ts; the flow is src/pro/MoneyFlow.tsx.
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { Said } from "../pro/counterWords.ts";
import type { BlockedView, MoneyRow, MoneyView } from "../pro/moneyWords.ts";
import { FailurePanel, Notice, Rows, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { HANG, Room, Txt } from "../ui/Txt.tsx";
import { Simulated } from "./Payments.tsx";
import { ProStalePanel, Refreshing, type ProStale } from "./Pro.tsx";

export type Stops = {
  header: ReactNode;
  stale: ProStale | null;
  /** When what's shown was read, while it's read again. */
  refreshing: string | null;
  failed: { offline: boolean; onRetry: () => void } | null;
};

/** The page's title, then why it can't be read, or the wait. */
export function Unread({
  stale,
  failed,
  waiting,
  id,
  title = tp("money.failed"),
}: Pick<Stops, "stale" | "failed"> & { waiting: boolean; id: string; title?: string }) {
  if (stale) return <ProStalePanel stale={stale} id={id} />;
  if (!waiting) return null;
  if (!failed)
    return (
      <Txt variant="sub" testID={`${id}-loading`}>
        {tp("loading")}
      </Txt>
    );
  return (
    <FailurePanel
      tone="stopped"
      icon={failed.offline ? "offline" : "warning"}
      title={title}
      retry={{ label: tp("stopped.retry"), onPress: failed.onRetry, testID: `${id}-retry` }}
      testID={`${id}-failed`}
    >
      {failed.offline ? tp("stopped.offlineBody") : tp("stopped.unavailableBody")}
    </FailurePanel>
  );
}

const Wide = ({ said }: { said: readonly string[] }) =>
  said.map((words) => (
    <Notice key={words} testID="money-wide">
      {words}
    </Notice>
  ));

/** A sum on its own line. At the amounts' size and 200 % text, a million francs is wider than a phone. */
function Sum({ amount, testID }: { amount: Said; testID?: string }) {
  const large = useStacked();
  return (
    <Txt
      variant={large ? "section" : "amount"}
      accessibilityRole="text"
      accessibilityLabel={amount.spoken}
      testID={testID}
    >
      {amount.text}
      <Room />
    </Txt>
  );
}

function Total({ label, amount, testID }: { label: string; amount: Said; testID: string }) {
  return (
    <View accessible accessibilityLabel={`${label}, ${amount.spoken}`} testID={testID} style={styles.total}>
      <Txt variant="strong">{label}</Txt>
      <Sum amount={amount} />
    </View>
  );
}

/** A line of the total that opens its own page. */
function OpenRow({ row, onOpen }: { row: MoneyRow; onOpen: () => void }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="link"
      accessibilityLabel={`${row.label}, ${row.spoken}`}
      testID={row.testID}
      style={({ pressed }) => [styles.open, stacked && styles.openStacked, pressed && styles.pressed]}
    >
      <View style={[styles.openLabel, !stacked && styles.wide]}>
        <Txt variant="fine" tone="ink">
          {row.label}
          {HANG}
        </Txt>
        <Icon name="forward" color={color.ink} />
      </View>
      <Txt variant="strong" style={stacked ? undefined : styles.openValue}>
        {row.value}
        <Room />
      </Txt>
    </Pressable>
  );
}

/** How many payouts are drawn at first, and how many more at each press: there can be one a day. */
const PAYOUTS = 10;
const OLDER = 30;

/** What the shop has to give back (FQ128), with the reference that goes with it. */
function Owes({ owes }: { owes: NonNullable<MoneyView["owes"]> }) {
  return (
    <View style={styles.group} testID="money-to-return">
      <Total label={tp("money.toReturn")} amount={owes.amount} testID="money-to-return-amount" />
      <Txt variant="sub">{tp("money.toReturnWhy")}</Txt>
      {owes.debts.map((debt) => (
        <View key={debt.id} style={styles.total} testID={`money-debt-${debt.id}`}>
          <Txt accessibilityLabel={debt.sale.spoken}>{debt.sale.text}</Txt>
          {debt.amount ? (
            <Txt variant="strong" accessibilityLabel={debt.amount.spoken}>
              {debt.amount.text}
              <Room />
            </Txt>
          ) : null}
          <Txt variant="strong" accessibilityLabel={debt.reference.spoken}>
            {debt.reference.text}
            <Room />
          </Txt>
        </View>
      ))}
    </View>
  );
}

export type MoneyPageProps = Stops & { view: MoneyView | null; onBlocked: () => void; onAccount: () => void };

/** M18 · « Argent de la boutique ». */
export function MoneyPage({ header, stale, refreshing, failed, view, onBlocked, onAccount }: MoneyPageProps) {
  const [drawn, setDrawn] = useState(PAYOUTS);
  return (
    <Screen testID={view ? "money" : "money-waiting"} tabbed header={header}>
      {view?.simulated ? <Simulated /> : null}
      <Txt variant="title">{tp("money.title")}</Txt>
      <Unread stale={stale} failed={failed} waiting={view === null} id="money" />
      {view ? <Wide said={view.wide} /> : null}
      {view?.none ? <Txt testID="money-none">{tp("money.none")}</Txt> : null}
      {view && !view.none ? (
        <>
          {view.owes ? <Owes owes={view.owes} /> : null}
          <View style={styles.group}>
            <Total label={tp("money.atPartner")} amount={view.atPartner} testID="money-at-partner" />
            <View style={styles.parts}>
              {view.parts.length > 0 ? (
                <Rows bare plain labels="semibold" rows={view.parts} testID="money-parts" />
              ) : null}
              {view.wait ? (
                <Txt variant="sub" testID="money-wait">
                  {view.wait}
                </Txt>
              ) : null}
              {view.blocked ? <OpenRow row={view.blocked} onOpen={onBlocked} /> : null}
            </View>
          </View>
          <View style={styles.group}>
            <Total label={tp("money.paidOut")} amount={view.paidOut} testID="money-paid-out" />
            {view.payouts.length > 0 ? (
              <View style={styles.parts}>
                <Rows bare plain labels="ink" rows={view.payouts.slice(0, drawn)} testID="money-payouts" />
                {view.payouts.length > drawn ? (
                  <Link
                    label={tp("money.older")}
                    role="button"
                    onPress={() => {
                      setDrawn(drawn + OLDER);
                    }}
                    testID="money-older"
                  />
                ) : null}
              </View>
            ) : null}
          </View>
          {view.apart.length > 0 ? <Rows bare plain rows={view.apart} testID="money-apart" /> : null}
        </>
      ) : null}
      {view ? <Link label={tp("account.title")} chevron onPress={onAccount} testID="money-account" /> : null}
      <Refreshing since={refreshing} id="money" />
    </Screen>
  );
}

/** `onCase`, `onAsk`: the sale's case, or the way to open one about it; null for whoever opens none. A sale held only by
 * what holds them all, said once over them, has no way of its own: its answer isn't about that sale. */
export type BlockedPageProps = Stops & {
  view: BlockedView | null;
  onCase: ((id: string) => void) | null;
  onAsk: ((saleId: string) => void) | null;
};

/** M18 · « Bloqué ». */
export function BlockedPage({ header, stale, refreshing, failed, view, onCase, onAsk }: BlockedPageProps) {
  return (
    <Screen testID={view ? "blocked" : "blocked-waiting"} tabbed header={header}>
      {view?.simulated ? <Simulated /> : null}
      <Txt variant="title">{tp("money.blocked")}</Txt>
      <Unread stale={stale} failed={failed} waiting={view === null} id="blocked" />
      {view?.none ? <Txt testID="blocked-none">{tp("money.noneBlocked")}</Txt> : null}
      {view && !view.none ? (
        <>
          <Sum amount={view.amount} testID="blocked-amount" />
          {view.said.map((words) => (
            <Txt key={words} variant="sub" testID="blocked-said">
              {words}
            </Txt>
          ))}
          {view.sales.map((sale) => (
            <View key={sale.id} style={styles.sale} testID={`blocked-${sale.id}`}>
              <Txt variant="strong">
                {sale.title}
                <Room />
              </Txt>
              <Txt variant="section" accessibilityRole="text" accessibilityLabel={sale.amount.spoken}>
                {sale.amount.text}
                <Room />
              </Txt>
              <Txt variant="sub" accessibilityLabel={sale.collected.spoken}>
                {sale.collected.text}
              </Txt>
              <Txt variant="sub" accessibilityLabel={sale.reference.spoken}>
                {sale.reference.text}
              </Txt>
              {sale.reasons.map((reason) => (
                <Txt key={reason}>{reason}</Txt>
              ))}
              {onCase && sale.caseId !== null ? (
                <Link
                  label={tp("cases.see")}
                  accessibilityLabel={`${tp("cases.see")}, ${sale.reference.spoken}`}
                  chevron
                  onPress={() => {
                    onCase(sale.caseId ?? "");
                  }}
                  testID={`blocked-case-${sale.id}`}
                />
              ) : onAsk && sale.reasons.length > 0 ? (
                <Link
                  label={tp("cases.new.title")}
                  accessibilityLabel={`${tp("cases.new.title")}, ${sale.reference.spoken}`}
                  chevron
                  onPress={() => {
                    onAsk(sale.id);
                  }}
                  testID={`blocked-ask-${sale.id}`}
                />
              ) : null}
            </View>
          ))}
        </>
      ) : null}
      <Refreshing since={refreshing} id="blocked" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: 4, borderBottomWidth: 1, borderBottomColor: hairline.row, paddingBottom: 12 },
  total: { gap: 4 },
  // F08 sets the parts in a little under their total.
  parts: { paddingLeft: 14 },
  open: { minHeight: touch, flexDirection: "row", alignItems: "center", gap: 12 },
  openStacked: { flexDirection: "column", alignItems: "flex-start", justifyContent: "center", gap: 2 },
  openLabel: { flexDirection: "row", alignItems: "center", gap: 6 },
  wide: { flex: 1 },
  openValue: { flex: 1, textAlign: "right" },
  pressed: { opacity: 0.7 },
  sale: { gap: 4, borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 12 },
});
