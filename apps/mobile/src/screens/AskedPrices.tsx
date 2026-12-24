// M09 · Prix demandés, in Espace Pro's Demandes tab (ux §16: « default to “Répondre à ce client”. Explicit
// “Publier aussi comme prix en boutique” starts a separate public confirmation. »; spec §6; T10, T11;
// ADR-067; docs/plans/stage-3-answer-price.md), as handoff 6 draws it, its differences in
// docs/design/handoff-6/check.md:
// - `AskedSection` (F16): above the buyers' requests, one line a product however many ask for it (A07);
// - `AskedPrice` (F17, F18): one buyer at a time, the price for them alone, then « Réponse envoyée à ce
//   client »; the shop's other answers that hold at the foot, each with its way back;
// - `PublishPrice` (F19): a page of its own, so nobody publishes by habit.
// The tabs stay under each, and one filled button a page is in the bar above them (D1, D2). The words come
// from src/pro/askedWords.ts, the state from src/pro/AskedFlow.tsx.
import { useContext, useEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { AskedRow, MineRow } from "../pro/askedWords.ts";
import { BringToTop, useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { FailurePanel } from "../ui/Card.tsx";
import { Link } from "../ui/Link.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { hairline } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import type { Said } from "./Leads.tsx";
import { CURRENCY } from "./Offers.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { PlainHead, type CardView } from "./Products.tsx";
import { Offline, type Stopped } from "./Register.tsx";

export type AskedSectionProps = {
  rows: readonly AskedRow[];
  /** They can't be read; nothing says so while the phone is offline, which the page says once. */
  stopped: Stopped | null;
  onOpen: (variantId: string) => void;
};

/** F16's « Prix demandés »: nothing at all while nobody asks. */
export function AskedSection({ rows, stopped, onOpen }: AskedSectionProps) {
  if (stopped)
    return (
      <FailurePanel
        tone="stopped"
        look="outlined"
        icon="warning"
        title={tp("asked.unread")}
        retry={{ label: tp("stopped.retry"), onPress: stopped.retry, testID: "asked-retry" }}
        testID="asked-stopped"
      />
    );
  if (rows.length === 0) return null;
  return (
    <View testID="asked-section">
      <Txt variant="section" accessibilityRole="header">
        {tp("asked.section")}
      </Txt>
      {rows.map((row) => (
        <RowLink
          key={row.id}
          title={row.title}
          detail={row.detail}
          line={row.line}
          more={row.until}
          spoken={row.spoken}
          onPress={() => {
            onOpen(row.id);
          }}
          testID={`asked-${row.id}`}
        />
      ))}
    </View>
  );
}

/** A price being typed. */
export type AmountField = {
  value: string;
  onChange: (text: string) => void;
  error?: string | undefined;
  /** How many times it was sent: its error takes the focus on each. */
  attempt: number;
};

/** What the last send did, or why it did nothing; `spoken` when it's heard otherwise than it's read. */
export type AskedNotice = { words: string; spoken?: string; critical: boolean };

/** Above the field, and brought into view when it comes: the press that made it was at the page's foot, which on
 * a small phone, at 200 % or with the keyboard up is all there is to see. */
export function NoticeLine({ notice }: { notice: AskedNotice | null }) {
  const words = notice?.words ?? null;
  const spoken = notice?.spoken ?? notice?.words;
  useAnnounce(words, spoken);
  const bring = useContext(BringToTop);
  const line = useRef<ComponentRef<typeof View>>(null);
  const shown = useRef(words);
  useEffect(() => {
    if (words === shown.current) return;
    shown.current = words;
    if (words !== null && line.current) bring?.(line.current);
  }, [words, bring]);
  return notice ? (
    <View ref={line} collapsable={false}>
      <Txt
        variant="sub"
        accessibilityLabel={spoken}
        {...(notice.critical ? { tone: "critical" as const } : {})}
        testID="asked-notice"
      >
        {notice.words}
      </Txt>
    </View>
  ) : null;
}

/** Whose turn it is, and where they stand. */
export type TurnView =
  /** They wait: « Client 1 sur 2 · demandé aujourd’hui à 10 h », and the price for them. `moved`: this buyer
   * took another's place on the page, so a screen reader goes to the field. */
  | { kind: "waiting"; id: string; line: Said; field: AmountField; moved: boolean }
  /** The branch's answer, which they read. */
  | { kind: "sent"; line: Said }
  /** They no longer wait. */
  | { kind: "over" };

export type AskedPriceProps = {
  header: ReactNode;
  /** The product; null once nobody asks for it. */
  card: CardView | null;
  /** None when every answer is given, or nobody asks. */
  turn: TurnView | null;
  /** Somebody else waits: « Répondre au client suivant », the page's button once this one's turn is over, a
   * link under their form when their answer was taken back. */
  onNext: (() => void) | null;
  /** The shop's other answers that hold. */
  mine: readonly MineRow[];
  /** The price for everyone: the shop's as buyers read it, or the way to publish one. */
  retail: { shown: Said } | "publish" | null;
  notice: AskedNotice | null;
  /** What's under way. */
  busy: "answer" | "takeBack" | null;
  onAnswer: () => void;
  /** Takes the shown answer back, or by its row the buyer's of « Vos réponses ». */
  onTakeBack: (id?: string) => void;
  onPublish: () => void;
  /** Back to Demandes, when nobody asks any more. */
  onList: () => void;
  stale: ProStale | null;
  offline: boolean;
};

export function AskedPrice(props: AskedPriceProps) {
  const { card, turn, onNext, mine, retail, busy, offline } = props;
  const waiting = turn?.kind === "waiting" ? turn : null;
  const nobody = card === null;
  const held = offline || busy !== null;
  // What the page came to without moving is heard too.
  const outcome =
    turn?.kind === "sent"
      ? turn.line
      : turn?.kind === "over"
        ? said("asked.over")
        : nobody
          ? said("asked.nobody")
          : null;
  useAnnounce(outcome?.text ?? null, outcome?.spoken);
  const dock = waiting ? (
    <Dock>
      <Button
        label={tp("asked.answer")}
        onPress={props.onAnswer}
        busy={busy === "answer"}
        busyLabel={tp("prices.busy")}
        disabled={held}
        testID="asked-answer"
      />
    </Dock>
  ) : onNext ? (
    <Dock>
      <Button label={tp("asked.next")} onPress={onNext} disabled={busy !== null} testID="asked-next" />
    </Dock>
  ) : nobody ? (
    <Dock>
      <Button label={tp("leads.back")} onPress={props.onList} testID="asked-back-list" />
    </Dock>
  ) : undefined;
  return (
    <Screen testID={`asked-${nobody ? "nobody" : (turn?.kind ?? "answered")}`} tabbed header={props.header} dock={dock}>
      <Txt variant="title" accessibilityRole="header">
        {tp("asked.title")}
      </Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="asked" /> : null}
      {card ? <PlainHead card={card} /> : null}
      <NoticeLine notice={props.notice} />
      {nobody ? <Txt testID="asked-nobody-line">{tp("asked.nobody")}</Txt> : null}
      {turn ? <Turn turn={turn} busy={busy === "answer"} /> : null}
      {waiting && onNext ? (
        <Link label={tp("asked.next")} role="button" onPress={onNext} disabled={busy !== null} testID="asked-skip" />
      ) : null}
      {!waiting && retail === "publish" ? (
        <Link label={tp("asked.publish")} onPress={props.onPublish} disabled={held} testID="asked-publish" />
      ) : null}
      {!waiting && retail !== null && retail !== "publish" ? (
        <Txt accessibilityLabel={retail.shown.spoken} testID="asked-retail">
          {retail.shown.text}
        </Txt>
      ) : null}
      {turn?.kind === "sent" ? (
        <Link
          label={tp("asked.takeBack")}
          role="button"
          onPress={() => {
            props.onTakeBack();
          }}
          disabled={held}
          testID="asked-take-back"
        />
      ) : null}
      {mine.length > 0 ? (
        <View testID="asked-mine">
          <Txt variant="section" accessibilityRole="header">
            {tp("asked.mine")}
          </Txt>
          {mine.map((row) => (
            <View key={row.id} style={styles.mine} testID={`asked-mine-${row.id}`}>
              <View style={styles.words} accessible accessibilityLabel={row.spoken}>
                <Txt variant="strong">{row.title}</Txt>
                <Txt variant="sub">{row.line}</Txt>
              </View>
              <Link
                label={tp("asked.takeBackShort")}
                accessibilityLabel={row.takeBack}
                role="button"
                onPress={() => {
                  props.onTakeBack(row.id);
                }}
                disabled={held}
                testID={`asked-take-back-${row.id}`}
              />
            </View>
          ))}
        </View>
      ) : null}
      <Offline offline={offline && !props.stale} />
    </Screen>
  );
}

const said = (words: "asked.over" | "asked.nobody"): Said => ({ text: tp(words), spoken: tp(words) });

function Turn({ turn, busy }: { turn: TurnView; busy: boolean }) {
  if (turn.kind === "over") return <Txt testID="asked-over-line">{tp("asked.over")}</Txt>;
  if (turn.kind === "sent")
    return (
      <Txt variant="strong" accessibilityLabel={turn.line.spoken} testID="asked-sent-line">
        {turn.line.text}
      </Txt>
    );
  const { field, line } = turn;
  return (
    <View style={styles.form}>
      <Txt variant="sub" accessibilityLabel={line.spoken} testID="asked-client">
        {line.text}
      </Txt>
      <TextField
        key={turn.id}
        label={tp("prices.field")}
        value={field.value}
        onChange={field.onChange}
        keyboardType="number-pad"
        returnKeyType="done"
        suffix={CURRENCY}
        maxLength={13}
        error={field.error}
        attempt={field.attempt}
        held={busy}
        hint={tp("asked.note")}
        hintWithError
        opens={turn.moved}
        testID="asked-amount"
      />
    </View>
  );
}

export type PublishPriceProps = {
  header: ReactNode;
  card: CardView;
  field: AmountField;
  notice: AskedNotice | null;
  busy: boolean;
  /** The pack left the shop's list: nothing more to publish here, only the way back. */
  gone: boolean;
  onPublish: () => void;
  onCancel: () => void;
  offline: boolean;
};

/** F19 · Publier un prix pour tous. */
export function PublishPrice(props: PublishPriceProps) {
  const { field, busy, offline } = props;
  return (
    <Screen
      testID="publish"
      tabbed
      header={props.header}
      dock={
        props.gone ? (
          <Dock>
            <Button label={tp("leads.back")} onPress={props.onCancel} testID="publish-back" />
          </Dock>
        ) : (
          <Dock>
            <Button
              label={tp("asked.publishButton")}
              onPress={props.onPublish}
              busy={busy}
              busyLabel={tp("prices.busy")}
              disabled={offline}
              testID="publish-send"
            />
          </Dock>
        )
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("asked.publishTitle")}
      </Txt>
      <PlainHead card={props.card} />
      <NoticeLine notice={props.notice} />
      {props.gone ? null : (
        <TextField
          label={tp("asked.publishField")}
          value={field.value}
          onChange={field.onChange}
          keyboardType="number-pad"
          returnKeyType="done"
          suffix={CURRENCY}
          maxLength={13}
          error={field.error}
          attempt={field.attempt}
          held={busy}
          hint={tp("asked.publishNote")}
          hintWithError
          testID="publish-amount"
        />
      )}
      <Offline offline={offline} />
      {props.gone ? null : (
        <Button
          kind="text"
          label={tp("prices.cancel")}
          onPress={props.onCancel}
          disabled={busy}
          testID="publish-cancel"
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  words: { gap: 2 },
  mine: { paddingTop: 12, borderBottomWidth: 1, borderBottomColor: hairline.row },
});
