// The counter, Espace Pro's Ventes (ux §16; spec §14, §18; docs/plans/stage-2-app-counter.md, part 8b),
// as handoff 3's part 2 and handoff 0 draw it:
// - M16 (F30 to F32): the role, « Ventes », the filters « À remettre », « Remis », « Contestés ». À
//   remettre's cards: « À remettre », the title, « Quantité 1 », « Réservation R3K8-4TXD », « À
//   encaisser au comptoir » and the amount, « Échéance · … », « Ouvrir cette réservation ». Remis':
//   « Remise confirmée », « Remis le … », « Ouvrir le reçu ». Contestés': F32's head card (the
//   reference, the title and the quantity) above the sale's card, « Vente · Remise suspendue », the
//   amount and why it waits. Then « Réservations de la boutique » (M12), and the dock: the branch and
//   « Ouvrir le comptoir ».
// - M17 (F21, F33, F34, F37): « Confirmer la remise », the order, the amount to collect on forest
//   beside what was paid online, the code the buyer presents (one field, the digits shown as typed),
//   the shop's receipt number when money is due, the acknowledgement unticked, « Une fois la remise
//   confirmée, le code est utilisé. », the branch and « Confirmer la remise » in the dock. A refused
//   code: the field marked and « Code non reconnu. Vérifiez les six chiffres et réessayez. », the same
//   for a wrong branch (T25).
// - F35: the recorded receipt; after an attempt that found it, « Aucune nouvelle remise effectuée ».
// - F36: « Remise non confirmée », the last try, the order as last read, « Confirmer la remise » held
//   and « Vérifier la vente » in the dock.
// - Remise suspendue, Réservation introuvable, and the counter's search by reference (built from
//   components).
// Every word comes from src/pro/counterWords.ts or the strings; this file only draws it.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { BoardCardView, CounterFilter, HandoverView, OrderView, ReceiptView, Said } from "../pro/counterWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { CheckRow, Chip } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { TimeLine } from "./Leads.tsx";
import { Dock, ProStalePanel, RoleLine, type ProStale } from "./Pro.tsx";
import { AmountRow } from "./ShopReservations.tsx";

/** One card of M16's board (F30, F31), or Contestés' two (F32). */
export function BoardCard({ card, onOpen }: { card: BoardCardView; onOpen: (card: BoardCardView) => void }) {
  const id = `counter-card-${card.id}`;
  const open = (
    <Button
      kind="text"
      label={card.open.label}
      spoken={card.open.spoken}
      onPress={() => {
        onOpen(card);
      }}
      testID={`${id}-open`}
    />
  );
  const amount = card.amount ? (
    <AmountRow label={card.amount.label} amount={card.amount.text} testID={`${id}-amount`} />
  ) : null;
  if (card.head)
    return (
      <View style={styles.section} testID={id}>
        <Card testID={`${id}-head`}>
          <View style={styles.stack} accessible accessibilityLabel={card.head.spoken}>
            <Txt variant="section">{card.reference.text}</Txt>
            <Txt>{card.head.line}</Txt>
          </View>
        </Card>
        <Card testID={`${id}-sale`}>
          <View style={styles.stack} accessible accessibilityLabel={card.spoken} testID={`${id}-words`}>
            <View style={styles.badges}>
              <Badge label={card.badge} testID={`${id}-state`} />
            </View>
            {amount}
            {card.held ? (
              <View style={styles.ruled}>
                <Txt testID={`${id}-held`}>{card.held}</Txt>
              </View>
            ) : null}
          </View>
          {open}
        </Card>
      </View>
    );
  return (
    <Card testID={id}>
      <View style={styles.stack} accessible accessibilityLabel={card.spoken} testID={`${id}-words`}>
        <View style={styles.badges}>
          <Badge label={card.badge} testID={`${id}-state`} />
        </View>
        <Txt variant="strong">{card.title}</Txt>
        <Txt variant="sub">{card.line}</Txt>
        <Txt variant="sub" testID={`${id}-reference`}>
          {card.reference.text}
        </Txt>
        {amount}
        {card.time ? (
          <View style={amount ? styles.ruled : styles.stack}>
            <TimeLine bare when={card.time} testID={`${id}-time`} />
          </View>
        ) : null}
      </View>
      {open}
    </Card>
  );
}

export type SalesBoardProps = {
  header: ReactNode;
  role?: string | undefined;
  filters: readonly { filter: CounterFilter; label: string }[];
  filter: CounterFilter;
  onFilter: (filter: CounterFilter) => void;
  /** The cards the filter keeps; null until the first answer. */
  cards: readonly BoardCardView[] | null;
  none: string;
  stale?: ProStale | null | undefined;
  failed?: { offline: boolean; onRetry: () => void } | null | undefined;
  onOpen: (card: BoardCardView) => void;
  onReservations: () => void;
  /** « Maison Awa · Gounghin », above « Ouvrir le comptoir ». */
  place: string;
  onCounter: () => void;
};

/** M16: F30, F31, F32. */
export function SalesBoard(props: SalesBoardProps) {
  return (
    <Screen
      testID="counter-board"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button label={tp("counter.counterOpen")} onPress={props.onCounter} testID="counter-board-counter" />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.title")}
      </Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="counter-board" /> : null}
      {props.failed && !props.cards ? (
        <FailurePanel
          tone="stopped"
          icon={props.failed.offline ? "offline" : "warning"}
          title={tp("counter.failedTitle")}
          retry={{ label: tp("stopped.retry"), onPress: props.failed.onRetry, testID: "counter-board-retry" }}
          testID="counter-board-failed"
        >
          {props.failed.offline ? tp("stopped.offlineBody") : tp("reservations.failedBody")}
        </FailurePanel>
      ) : null}
      {!props.cards && !props.failed ? (
        <Txt variant="sub" testID="counter-board-loading">
          {tp("loading")}
        </Txt>
      ) : null}
      {props.cards ? (
        <>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={tp("counter.filtersLabel")}>
            {props.filters.map((one) => (
              <Chip
                key={one.filter}
                role="radio"
                label={one.label}
                checked={props.filter === one.filter}
                onPress={() => {
                  props.onFilter(one.filter);
                }}
                testID={`counter-board-filter-${one.filter}`}
              />
            ))}
          </View>
          {props.cards.length === 0 ? (
            <Txt variant="sub" testID="counter-board-none">
              {props.none}
            </Txt>
          ) : null}
          {props.cards.map((card) => (
            <BoardCard key={card.id} card={card} onOpen={props.onOpen} />
          ))}
        </>
      ) : null}
      <Link
        label={tp("counter.reservationsLink")}
        chevron
        onPress={props.onReservations}
        testID="counter-board-reservations"
      />
    </Screen>
  );
}

export type HandoverFormProps = {
  header: ReactNode;
  role?: string | undefined;
  view: HandoverView;
  code: string;
  onCode: (typed: string) => void;
  /** The code refused: F33's words, the same for every cause (T25). */
  codeError?: string | null | undefined;
  receipt: string;
  onReceipt: (typed: string) => void;
  receiptError?: string | null | undefined;
  acked: boolean;
  onAck: () => void;
  /** Why the last try didn't hand over, besides the code: a changed amount, the shelf, too many tries. */
  notice?: string | null | undefined;
  /** Too many tries, until the server's wait ends (F43): no code can be typed. */
  waiting: boolean;
  busy: boolean;
  /** Six digits, the receipt number when due, the tick, online, no wait: « Confirmer la remise » works. */
  ready: boolean;
  offline: boolean;
  onConfirm: () => void;
  place: string;
};

/** M17 / Acquittement (F21, F37), Code invalide (F33), Mauvaise boutique (F34); handoff 4's part 6,
 * Remise impossible (F41) and Trop d'essais (F43), whose order is one paragraph under the title and
 * whose amounts end with a rule. */
export function HandoverForm(props: HandoverFormProps) {
  const view = props.view;
  return (
    <Screen
      testID="handover"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button
            label={tp("counter.handover.confirm")}
            onPress={props.onConfirm}
            disabled={!props.ready || props.busy}
            busy={props.busy}
            busyLabel={tp("counter.handover.sending")}
            {...(props.offline ? { hint: tp("stopped.offlineReason") } : {})}
            testID="handover-confirm"
          />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.handover.title")}
      </Txt>
      <Txt variant="sub" accessibilityLabel={view.head.spoken} testID="handover-head">
        {view.head.text}
      </Txt>
      <View style={styles.due} accessible accessibilityLabel={view.due.spoken} testID="handover-due">
        <Txt variant="fine" tone="cream">
          {view.due.label}
        </Txt>
        <Txt variant="amount" tone="cream" testID="handover-due-amount">
          {view.due.text}
        </Txt>
      </View>
      <View style={styles.online} accessible accessibilityLabel={view.paidOnline.spoken}>
        <AmountRow label={view.paidOnline.label} amount={view.paidOnline.text} testID="handover-paid-online" />
      </View>
      {props.notice ? <StatusCard icon="warning" title={props.notice} edge="warn" testID="handover-notice" /> : null}
      <TextField
        label={tp("counter.handover.codeLabel")}
        value={props.code}
        onChange={props.onCode}
        hint={tp("counter.handover.codeHint")}
        hintWithError
        error={props.codeError ?? undefined}
        keyboardType="number-pad"
        autoComplete="off"
        textContentType="none"
        editable={!props.busy && !props.waiting}
        testID="handover-code"
      />
      {view.needsReceipt ? (
        <TextField
          label={tp("counter.handover.receiptLabel")}
          value={props.receipt}
          onChange={props.onReceipt}
          error={props.receiptError ?? undefined}
          maxLength={40}
          autoCapitalize="characters"
          autoComplete="off"
          editable={!props.busy}
          testID="handover-receipt"
        />
      ) : null}
      <CheckRow
        label={view.ack.text}
        spoken={view.ack.spoken}
        checked={props.acked}
        onPress={props.onAck}
        disabled={props.busy}
        testID="handover-ack"
      />
      <Notice>{tp("counter.handover.notice")}</Notice>
    </Screen>
  );
}

export type HandoverReceiptProps = {
  header: ReactNode;
  role?: string | undefined;
  /** Just handed over (« Remise confirmée ») or found handed over (« Cette remise est déjà
   * enregistrée. »). */
  done: boolean;
  receipt: ReceiptView;
  /** An attempt met it handed over: « Aucune nouvelle remise effectuée ». */
  met: boolean;
  place: string;
  onBack: () => void;
};

/** M17 / Déjà remis (F35), and the handover's own receipt (built from it). */
export function HandoverReceipt(props: HandoverReceiptProps) {
  const receipt = props.receipt;
  return (
    <Screen
      testID="handover-receipt"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button label={tp("counter.back")} onPress={props.onBack} testID="handover-back" />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header" testID="handover-receipt-title">
        {props.done ? tp("counter.receipt.done") : tp("counter.receipt.already")}
      </Txt>
      <Card testID="handover-receipt-card">
        <View style={styles.badges}>
          <Badge label={tp("counter.receipt.badge")} />
        </View>
        <Txt variant="section" accessibilityLabel={receipt.title.spoken} testID="handover-receipt-number">
          {receipt.title.text}
        </Txt>
        <Txt>{receipt.line}</Txt>
        <Rows bare rows={receipt.rows} />
      </Card>
      {props.met ? (
        <StatusCard icon="check" title={tp("counter.receipt.noneNew")} edge="confirmed" testID="handover-receipt-met">
          <Txt>{tp("counter.receipt.noneNewBody")}</Txt>
          <Txt variant="sub" accessibilityLabel={receipt.meta.spoken}>
            {receipt.meta.text}
          </Txt>
        </StatusCard>
      ) : null}
    </Screen>
  );
}

/** F36's order card, and Remise suspendue's: the order as last read. */
function OrderCard({ order }: { order: OrderView }) {
  return (
    <Card testID="handover-order">
      <Txt variant="section" accessibilityLabel={order.reference.spoken}>
        {order.reference.text}
      </Txt>
      <Txt>{order.line}</Txt>
      <Txt variant="sub">{order.place}</Txt>
      <View accessible accessibilityLabel={order.due.spoken}>
        <AmountRow label={order.due.label} amount={order.due.text} testID="handover-order-due" />
      </View>
      <View style={styles.rule} accessible accessibilityLabel={order.paidOnline.spoken}>
        <AmountRow label={order.paidOnline.label} amount={order.paidOnline.text} testID="handover-order-online" />
      </View>
    </Card>
  );
}

export type HandoverUnconfirmedProps = {
  header: ReactNode;
  role?: string | undefined;
  order: OrderView;
  last: Said;
  checking: boolean;
  offline: boolean;
  onCheck: () => void;
  place: string;
};

/** M17 / Remise non confirmée (F36). */
export function HandoverUnconfirmed(props: HandoverUnconfirmedProps) {
  return (
    <Screen
      testID="handover-unconfirmed"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button
            label={tp("counter.unconfirmed.check")}
            onPress={props.onCheck}
            busy={props.checking}
            busyLabel={tp("counter.unconfirmed.checking")}
            disabled={props.checking}
            testID="handover-check"
          />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.unconfirmed.title")}
      </Txt>
      <FailurePanel
        tone="stopped"
        icon="clock"
        title={tp("counter.unconfirmed.lead")}
        when={props.last}
        testID="handover-unconfirmed-panel"
      >
        {props.offline ? tp("stopped.offlineBody") : tp("counter.unconfirmed.body")}
      </FailurePanel>
      <OrderCard order={props.order} />
      <Button kind="secondary" label={tp("counter.handover.confirm")} disabled testID="handover-confirm-held" />
    </Screen>
  );
}

/** M17 / Remise suspendue: a case holds it; nothing to confirm until it's decided (spec §17). */
export function HandoverSuspended(props: {
  header: ReactNode;
  role?: string | undefined;
  order: OrderView;
  place: string;
  onBack: () => void;
}) {
  return (
    <Screen
      testID="handover-suspended"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button label={tp("counter.back")} onPress={props.onBack} testID="handover-back" />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.suspended.title")}
      </Txt>
      <StatusCard icon="warning" title={tp("counter.badges.held")} edge="warn" testID="handover-suspended-panel">
        <Txt>{tp("reservations.held")}</Txt>
      </StatusCard>
      <OrderCard order={props.order} />
    </Screen>
  );
}

/** Another branch's purchase, or one that isn't there (T7): said the same (F44). */
export function HandoverMissing(props: {
  header: ReactNode;
  role?: string | undefined;
  place: string;
  onBack: () => void;
}) {
  return (
    <Screen
      testID="handover-missing"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button label={tp("counter.back")} onPress={props.onBack} testID="handover-back" />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.missing.title")}
      </Txt>
      <Txt>{tp("counter.missing.body")}</Txt>
    </Screen>
  );
}

export type CounterSearchProps = {
  header: ReactNode;
  role?: string | undefined;
  value: string;
  onChange: (typed: string) => void;
  error?: string | null | undefined;
  busy: boolean;
  offline: boolean;
  onSearch: () => void;
  /** The answer: the purchase found, none, or not asked yet. */
  found: BoardCardView | "none" | null;
  onOpen: (card: BoardCardView) => void;
  place: string;
};

/** The counter's search: the branch's order by the reference the buyer shows (spec §14). */
export function CounterSearch(props: CounterSearchProps) {
  return (
    <Screen
      testID="counter-search"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button
            label={tp("counter.search.send")}
            onPress={props.onSearch}
            busy={props.busy}
            busyLabel={tp("counter.search.searching")}
            disabled={props.busy || props.offline || props.value.trim() === ""}
            {...(props.offline ? { hint: tp("stopped.offlineReason") } : {})}
            testID="counter-search-send"
          />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("counter.search.title")}
      </Txt>
      <TextField
        label={tp("counter.search.label")}
        value={props.value}
        onChange={props.onChange}
        onSubmit={props.onSearch}
        hint={tp("counter.search.hint")}
        hintWithError
        error={props.error ?? undefined}
        maxLength={12}
        autoCapitalize="characters"
        autoComplete="off"
        returnKeyType="search"
        testID="counter-search-reference"
      />
      {props.found === "none" ? <Notice testID="counter-search-none">{tp("counter.search.none")}</Notice> : null}
      {props.found && props.found !== "none" ? <BoardCard card={props.found} onOpen={props.onOpen} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 4 },
  section: { gap: 12 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start", marginBottom: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  ruled: { borderTopWidth: 1, borderTopColor: hairline.row, paddingTop: 12, gap: 8 },
  rule: { borderTopWidth: 1, borderTopColor: hairline.row },
  online: { borderBottomWidth: 1, borderBottomColor: hairline.row },
  due: { backgroundColor: color.forest, borderRadius: radius.card, padding: 16, gap: 4 },
});
