// M11 · Stock de la boutique, in Espace Pro's Boutique tab (ux §16: "Count branch stock, review
// allocation history and report discrepancies. Block over-allocation."; spec §9;
// docs/plans/stage-1-app-pro-catalog-stock.md), said in a shop's words with three numbers (ADR-067;
// docs/plans/simple-products.md): « En boutique », the stock on hand; « Réservés », what buyers'
// reservations and a Plan d'offre hold; « Libres », what's left. They come from handoff 4's part 6
// (F29 to F34) and handoff 1's F16 and F36 to F39:
// - Stock (F29, F33): the products the branch sells (Mes produits), each a card with its condition
//   ("Neuf", "D’occasion": a variant sold both ways has two, ADR-052) and the three numbers, opening
//   its history; or « pas encore compté », opening its count (docs/plans/simple-count.md). Those whose
//   reservations hold units the branch no longer has come first, « À régler », on the critical edge.
//   "Ajouter des produits" in the dock, as in Mes produits; F16 · none yet.
// - A product (F37, R02; F30 offline, F34 with units missing): its name, the three numbers, then its
//   history, newest first: each movement's reason, its units (held, released or handed over, or the
//   change a count made), who recorded it, when (branch time) and its note; for a person who may
//   move stock, "Compter le stock" in the dock and "Retirer des unités". Offline or while units are
//   missing the two are outlined buttons at the page's end, offline held with the reason. F37's "Dans
//   le pool de 30" card waits for Stage 4's pools: the contract has no per-pool counts (T53).
// - Compter (F36): the numbers recorded when the count started, how many were counted, a note that
//   can stay empty.
// - Retirer des unités (F38, the contract's discrepancy): how many are left, and what happened.
// - A number typed that leaves promised units missing says how many, before it's saved: the line's
//   new reservations pause (the api lane's slice 5 part 2, spec §9). The product's page says the same
//   while units are missing (F34).
// - A count on a reference Studio merged meanwhile (F31): what it became under the product, what was
//   typed held, and "Ouvrir le produit qui le remplace" in the dock.
// - F39 · Allocation impossible: a Lab state until Plans d'offre allocate stock (Stage 6).
// The free stock is the emphasised row, as the frames draw it; every count is a whole number of units.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { useEffect, useRef, type ReactNode } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";

import type { LineCondition } from "../api/catalog.ts";
import { tp } from "../copy/index.ts";
import { countsWord, grouped, promisedUnits, unitsWord } from "../pro/catalogWords.ts";
import { useAnnounce, type Focusable } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { Growing } from "../ui/Growing.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Room, ROOM_MARGIN, Txt } from "../ui/Txt.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

export type StockCounts = { on_hand: number; free: number; reserved: number; pooled: number; uncovered?: number };

/** One count of the card, read as one with its units. */
function CountRow(props: { label: string; value: number; ruled?: boolean; testID?: string }) {
  return (
    <View
      accessible
      accessibilityLabel={`${props.label}, ${unitsWord(props.value)}`}
      testID={props.testID}
      style={[styles.row, props.ruled && styles.rule]}
    >
      <Txt style={styles.grow}>{props.label}</Txt>
      <Txt variant="strong">{grouped(props.value)}</Txt>
    </View>
  );
}

/** The three numbers, free stock last and emphasised; what a Plan d'offre holds of the reserved ones
 * under them, only when it holds some. */
export function CountsCard({ counts, testID }: { counts: StockCounts; testID?: string }) {
  const id = (row: string) => (testID ? { testID: `${testID}-${row}` } : {});
  return (
    <Card testID={testID}>
      <View>
        <CountRow label={tp("stock.onHand")} value={counts.on_hand} {...id("on-hand")} />
        <CountRow label={tp("stock.reserved")} value={promisedUnits(counts)} ruled {...id("reserved")} />
        {counts.pooled > 0 ? (
          <Txt variant="sub" {...id("pooled")}>
            {tp("stock.pooled", { n: grouped(counts.pooled) })}
          </Txt>
        ) : null}
      </View>
      <View
        accessible
        accessibilityLabel={`${tp("stock.free")}, ${unitsWord(counts.free)}`}
        {...id("free")}
        style={styles.free}
      >
        <Txt variant="strong" style={styles.grow}>
          {tp("stock.free")}
        </Txt>
        <Txt variant="section" tone="forest">
          {grouped(counts.free)}
        </Txt>
      </View>
    </Card>
  );
}

/** The numbers a count or a removal starts from, in one line. */
function Recorded({ counts, testID }: { counts: StockCounts; testID: string }) {
  return (
    <Txt variant="sub" testID={testID}>
      {tp("stock.recorded", { counts: countsWord(counts) })}
    </Txt>
  );
}

/** F38's "Vérification nécessaire": promised units are missing (or will be, `ahead`, once what's
 * typed is saved), so the line's new reservations pause until a count settles it, and the Mon Bro team
 * handles the orders already made (spec §9). */
export function CheckPanel({ missing, ahead, id }: { missing: number; ahead?: boolean; id: string }) {
  return (
    <FailurePanel
      tone="stopped"
      icon="warning"
      title={tp(ahead ? "stock.willTitle" : "stock.checkTitle", { units: unitsWord(missing) })}
      testID={`${id}-check`}
    >
      {tp(ahead ? "stock.willBody" : "stock.checkBody")}
    </FailurePanel>
  );
}

/** The product a count is for, and its condition. The branch it's at is in the header, and again above
 * the button that moves its stock (T20). */
function Article({ label, condition }: { label: string; condition: string }) {
  return (
    <Card>
      <Txt variant="strong">{label}</Txt>
      <Txt variant="sub" testID="stock-article-condition">
        {condition}
      </Txt>
    </Card>
  );
}

export type StockLineItem = {
  id: string;
  condition: LineCondition;
  label: string;
  /** "Neuf", "D’occasion". */
  conditionWord: string;
  /** Null for a product not counted yet. */
  counts: StockCounts | null;
};

export type StockListProps = {
  header: ReactNode;
  lines: readonly StockLineItem[];
  stale?: ProStale | null | undefined;
  /** The products not counted yet are still being read, or couldn't be. */
  reading?: boolean | undefined;
  stopped?: Stopped | null | undefined;
  /** Opens the product's history, or its count when it isn't counted yet. */
  onLine: (id: string, condition: LineCondition, counted: boolean) => void;
  /** Mes produits' "Ajouter des produits". */
  onAdd: () => void;
  offline?: boolean | undefined;
};

/** One line, the whole card its way to its product's page: the title beside the chevron, its condition
 * and its numbers under them across the card; units missing first in what's said, on the critical
 * edge (part 6's F33). */
function LineCard({ line, onPress }: { line: StockLineItem; onPress: () => void }) {
  const counts = `${line.conditionWord}\u00A0· ${line.counts ? countsWord(line.counts) : tp("stock.notCounted")}`;
  const uncovered = line.counts?.uncovered ?? 0;
  const short = uncovered > 0 ? tp("stock.short", { units: unitsWord(uncovered) }) : null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={[line.label, short, counts].filter(Boolean).join(". ")}
      testID={`stock-line-${line.id}-${line.condition}`}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
    >
      <Card style={short ? styles.short : styles.line}>
        <View style={styles.inline}>
          <Txt variant="strong" style={styles.grow}>
            {line.label}
          </Txt>
          <Icon name="forward" color={color.ink} />
        </View>
        {short ? (
          <Txt variant="strong" tone="critical">
            {short}
          </Txt>
        ) : null}
        <Txt variant="sub">{counts}</Txt>
      </Card>
    </Pressable>
  );
}

/** F29 and F33 · the branch's products with their numbers; F16 · Aucun article when it has none. */
export function StockList({ header, lines, stale, reading, stopped, onLine, onAdd, offline }: StockListProps) {
  const empty = lines.length === 0;
  return (
    <Screen
      testID={empty ? "stock-empty" : "stock-list"}
      tabbed
      header={header}
      dock={
        empty ? (
          <Button label={tp("products.add")} onPress={onAdd} disabled={Boolean(offline)} testID="stock-add" />
        ) : (
          <Dock>
            <Button
              kind="secondary"
              label={tp("products.add")}
              onPress={onAdd}
              disabled={Boolean(offline)}
              testID="stock-add"
            />
          </Dock>
        )
      }
    >
      <Txt variant="title">{tp("stock.title")}</Txt>
      {stale ? <ProStalePanel stale={stale} id="stock" /> : null}
      {empty ? (
        <StatusCard icon="list" title={tp("stock.emptyTitle")}>
          <Txt>{tp("stock.emptyBody")}</Txt>
        </StatusCard>
      ) : (
        <Growing total={lines.length}>
          {(shown) =>
            lines.slice(0, shown).map((line) => (
              <LineCard
                key={`${line.id}-${line.condition}`}
                line={line}
                onPress={() => {
                  onLine(line.id, line.condition, line.counts !== null);
                }}
              />
            ))
          }
        </Growing>
      )}
      {reading ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      <Problems stopped={stopped} id="stock" />
    </Screen>
  );
}

export type MovementItem = { id: string; reason: string; units: string; by: string; at: string; note?: string };

/** « Voir les mouvements plus anciens »: being read, or not read at the last press. */
export type OlderMovements = { reading: boolean; failed: boolean; offline: boolean; onMore: () => void };

export type StockHistoryProps = {
  header: ReactNode;
  label: string;
  /** The line's condition: "Neuf", "D’occasion". */
  condition: string;
  counts: StockCounts;
  /** Newest first; null while they're read, "unread" when they couldn't be: no list then, rather than an empty one. */
  movements: readonly MovementItem[] | "unread" | null;
  /** The way to older movements, while there are some. */
  older?: OlderMovements | undefined;
  now: string;
  /** The person may move this branch's stock (`adjust_stock`). */
  onCount?: (() => void) | undefined;
  onGap?: (() => void) | undefined;
  /** Moves are held offline (nothing is queued, T52). */
  offline?: boolean | undefined;
  stale?: ProStale | null | undefined;
  stopped?: Stopped | null | undefined;
};

/** One movement: its reason and its units, then who recorded it and when, and why, read as one. */
function Movement({ movement, now, ref }: { movement: MovementItem; now: Date; ref: (row: Focusable | null) => void }) {
  const stacked = useStacked();
  const at = new Date(movement.at);
  const by = tp("stock.by", { who: movement.by, when: formatDateTime(at, { now }) });
  const spokenBy = tp("stock.by", { who: movement.by, when: formatFullDateTime(at) });
  return (
    <View
      ref={ref}
      accessible
      accessibilityLabel={[`${movement.reason}, ${movement.units}`, spokenBy, movement.note].filter(Boolean).join(". ")}
      testID={`stock-movement-${movement.id}`}
      style={styles.movement}
    >
      <View style={stacked ? undefined : styles.moved}>
        <Txt variant="strong" style={stacked ? undefined : styles.reason}>
          {movement.reason}
        </Txt>
        <Txt variant="fine" style={stacked ? undefined : styles.units}>
          {movement.units}
          <Room />
        </Txt>
      </View>
      <Txt variant="sub">{by}</Txt>
      {movement.note ? <Txt variant="sub">{movement.note}</Txt> : null}
    </View>
  );
}

/** At the list's end, the way further back; what it couldn't read is said over the button. */
function Older({ older, onPress }: { older: OlderMovements; onPress: () => void }) {
  useAnnounce(older.failed ? "older-failed" : null, tp("stock.olderUnread"));
  return (
    <>
      {older.failed ? (
        <Txt variant="sub" testID="stock-older-failed">
          {tp("stock.olderUnread")}
        </Txt>
      ) : null}
      <Button
        kind="text"
        label={older.failed ? tp("stopped.retry") : tp("stock.older")}
        onPress={() => {
          onPress();
          older.onMore();
        }}
        disabled={older.offline || older.reading}
        busy={older.reading}
        testID="stock-older"
      />
    </>
  );
}

/** The line's movements, newest first. Once older ones are read, a screen reader goes on at the first of them: the
 * button it was on is further down, or gone. */
function Movements({
  movements,
  older,
  now,
}: {
  movements: readonly MovementItem[] | null;
  older: OlderMovements | undefined;
  now: Date;
}) {
  const rows = useRef<(Focusable | null)[]>([]);
  const next = useRef<number | null>(null);
  const count = movements?.length ?? 0;
  const reading = older?.reading ?? false;
  const stopped = older ? older.failed || older.offline : false;
  useEffect(() => {
    if (next.current === null || reading || stopped) return;
    const row = rows.current[Math.min(next.current, count - 1)];
    next.current = null;
    if (row) AccessibilityInfo.sendAccessibilityEvent(row, "focus");
  }, [reading, stopped, count]);
  return (
    <Card testID="stock-movements">
      <Txt variant="section">{tp("stock.movements")}</Txt>
      {movements === null ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {movements?.length === 0 ? <Txt variant="sub">{tp("stock.noMovements")}</Txt> : null}
      {movements?.map((movement, at) => (
        <Movement
          key={movement.id}
          movement={movement}
          now={now}
          ref={(row) => {
            rows.current[at] = row;
          }}
        />
      ))}
      {older ? (
        <Older
          older={older}
          onPress={() => {
            next.current = count;
          }}
        />
      ) : null}
    </Card>
  );
}

/** A product in the stock: F37, as R02 draws it; F30 offline and F34 with units missing. */
export function StockHistory(props: StockHistoryProps) {
  const now = new Date(props.now);
  // F30 and F34 set the actions at the page's end, under what they answer to; R02 leads with the
  // count in the dock.
  const inPage = Boolean(props.offline) || Boolean(props.counts.uncovered);
  const count = props.onCount ? (
    <Button
      {...(inPage ? { kind: "secondary" as const } : {})}
      label={tp("stock.count")}
      onPress={props.onCount}
      disabled={Boolean(props.offline)}
      testID="stock-count"
    />
  ) : null;
  return (
    <Screen
      testID="stock-history"
      tabbed
      header={props.header}
      dock={count && !inPage ? <Dock>{count}</Dock> : undefined}
    >
      <View style={styles.named}>
        <Txt variant="title">{props.label}</Txt>
        <Txt variant="sub" testID="stock-article-condition">
          {props.condition}
        </Txt>
      </View>
      {props.stale ? <ProStalePanel stale={props.stale} id="stock-history" /> : null}
      {props.counts.uncovered ? <CheckPanel missing={props.counts.uncovered} id="stock-history" /> : null}
      <CountsCard counts={props.counts} testID="stock-counts" />
      {props.movements === "unread" ? null : <Movements movements={props.movements} older={props.older} now={now} />}
      <Problems stopped={props.stopped} id="stock-history" />
      {inPage ? count : null}
      {props.onGap ? (
        <Button
          kind={inPage ? "secondary" : "text"}
          label={tp("stock.gap")}
          onPress={props.onGap}
          disabled={Boolean(props.offline)}
          testID="stock-gap"
        />
      ) : null}
      {props.onCount || props.onGap ? <Offline offline={props.offline} /> : null}
    </Screen>
  );
}

type MoveForm = {
  header: ReactNode;
  label: string;
  /** The line's condition: "Neuf", "D’occasion". */
  condition: string;
  /** "Maison Awa · Gounghin". */
  place: string;
  busy?: boolean | undefined;
  offline?: boolean | undefined;
  stopped?: Stopped | null | undefined;
  /** A refusal said in words, with its title when it's a panel (STOCK_CONFLICT: "Stock insuffisant"),
   * and where to go instead when there's somewhere (a merged reference's replacement). */
  refusal?:
    | {
        title?: string | undefined;
        body: string;
        action?: { label: string; onPress: () => void; testID: string } | undefined;
      }
    | null
    | undefined;
  /** The save held: nothing left to take. */
  held?: boolean | undefined;
  /** The reference can't take a movement any more (merged or archived): the save and the fields held. */
  closed?: boolean | undefined;
  onSave: () => void;
};

/** Where to go instead of saving: a merged reference's replacement, the page's one action (F31). */
const wayOn = (refusal: MoveForm["refusal"]) => refusal?.action;

/** A panel's role alone isn't announced when it appears (TalkBack, VoiceOver): said once, as
 * `Problems` says a refusal in a line. Kept by the form, whose page a merged reference redraws. */
function useRefusalSaid(refusal: MoveForm["refusal"]) {
  const spoken = refusal?.title ? `${refusal.title}. ${refusal.body}` : null;
  useAnnounce(spoken, spoken ?? undefined);
}

function Refusal({ refusal, id }: { refusal: MoveForm["refusal"]; id: string }) {
  if (!refusal) return null;
  if (!refusal.title) return <Problems refusal={refusal.body} id={id} />;
  return (
    <FailurePanel tone="stopped" icon="warning" title={refusal.title} testID={`${id}-refusal`}>
      {refusal.body}
    </FailurePanel>
  );
}

/** The form's one action: the save, or the way on once its reference was merged (F31). */
function MoveDock(props: MoveForm & { label: string; testID: string }) {
  const next = wayOn(props.refusal);
  return (
    <Dock place={props.place}>
      {next ? (
        <Button label={next.label} onPress={next.onPress} testID={next.testID} />
      ) : (
        <Button
          label={props.label}
          onPress={props.onSave}
          busy={Boolean(props.busy)}
          busyLabel={tp("stock.busy")}
          disabled={Boolean(props.offline) || Boolean(props.held) || Boolean(props.closed)}
          testID={props.testID}
        />
      )}
    </Dock>
  );
}

export type StockCountProps = MoveForm & {
  /** The line as read when the count started; null for a product not counted yet. */
  counts: StockCounts | null;
  counted: string;
  onCounted: (text: string) => void;
  countedError?: string | undefined;
  note: string;
  onNote: (text: string) => void;
  /** How many promised units the number typed would leave missing (F38's "Vérification nécessaire"). */
  short?: number | undefined;
};

/** F36 · Comptage; F31 once its reference was merged. */
export function StockCount(props: StockCountProps) {
  const merged = Boolean(wayOn(props.refusal));
  useRefusalSaid(props.refusal);
  return (
    <Screen
      // A merged reference is said at the top of the page: the page opens there again.
      key={merged ? "merged" : "form"}
      testID="stock-count-form"
      tabbed
      header={props.header}
      dock={<MoveDock {...props} label={tp("stock.countSave")} testID="stock-count-save" />}
    >
      <Txt variant="title">{tp("stock.count")}</Txt>
      <Article label={props.label} condition={props.condition} />
      {merged ? (
        <Refusal refusal={props.refusal} id="stock-count" />
      ) : props.counts ? (
        <Recorded counts={props.counts} testID="stock-count-counts" />
      ) : (
        <Txt variant="sub" testID="stock-count-new">
          {tp("stock.newLine")}
        </Txt>
      )}
      <TextField
        label={tp("stock.counted")}
        value={props.counted}
        onChange={props.onCounted}
        error={props.countedError}
        keyboardType="number-pad"
        maxLength={7}
        editable={!props.busy}
        held={props.closed}
        testID="stock-counted"
      />
      <TextField
        label={tp("stock.countReason")}
        value={props.note}
        onChange={props.onNote}
        maxLength={300}
        autoCapitalize="sentences"
        editable={!props.busy}
        held={props.closed}
        focusOnError={!props.countedError}
        testID="stock-count-note"
      />
      {props.short && !props.closed ? <CheckPanel missing={props.short} ahead id="stock-count" /> : null}
      {merged ? null : <Refusal refusal={props.refusal} id="stock-count" />}
      <Problems stopped={props.stopped} id="stock-count" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

export type StockGapProps = MoveForm & {
  counts: StockCounts;
  present: string;
  onPresent: (text: string) => void;
  presentError?: string | undefined;
  motive: string;
  onMotive: (text: string) => void;
  motiveError?: string | undefined;
  /** The units the discrepancy takes, once the count typed is below stock on hand. */
  missing: number | null;
};

/** F38 · Écart; as F31 once its reference was merged. */
export function StockGap(props: StockGapProps) {
  const merged = Boolean(wayOn(props.refusal));
  // The promised units that what's left won't cover, those already missing included.
  const left = props.counts.on_hand - (props.missing ?? 0);
  const short = props.missing === null ? 0 : Math.max(promisedUnits(props.counts) - left, 0);
  useRefusalSaid(props.refusal);
  return (
    <Screen
      key={merged ? "merged" : "form"}
      testID="stock-gap-form"
      tabbed
      header={props.header}
      dock={<MoveDock {...props} label={tp("stock.gapSave")} testID="stock-gap-save" />}
    >
      <Txt variant="title">{tp("stock.gap")}</Txt>
      <Article label={props.label} condition={props.condition} />
      {merged ? (
        <Refusal refusal={props.refusal} id="stock-gap" />
      ) : (
        <Recorded counts={props.counts} testID="stock-gap-counts" />
      )}
      <TextField
        label={tp("stock.present")}
        value={props.present}
        onChange={props.onPresent}
        error={props.presentError}
        keyboardType="number-pad"
        maxLength={7}
        editable={!props.busy}
        held={props.closed}
        testID="stock-present"
      />
      {props.missing !== null && !props.closed ? (
        <Txt variant="sub" testID="stock-gap-preview">
          {tp("stock.gapPreview", { units: unitsWord(props.missing) })}
        </Txt>
      ) : null}
      <TextField
        label={tp("stock.motive")}
        placeholder={tp("stock.motivePlaceholder")}
        value={props.motive}
        onChange={props.onMotive}
        error={props.motiveError}
        focusOnError={!props.presentError}
        maxLength={300}
        autoCapitalize="sentences"
        editable={!props.busy}
        held={props.closed}
        testID="stock-motive"
      />
      {short > 0 && !props.closed ? <CheckPanel missing={short} ahead id="stock-gap" /> : null}
      {merged ? null : <Refusal refusal={props.refusal} id="stock-gap" />}
      <Problems stopped={props.stopped} id="stock-gap" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

export type AllocationRefusedProps = {
  header: ReactNode;
  label: string;
  counts: StockCounts;
  asked: number;
  checkedAt: string;
  now: string;
  onChange: () => void;
  onSee: () => void;
};

/** F39 · Allocation impossible: a Plan d'offre asked for more than the branch has free (A09; M13). What was asked is
 * read here, and corrected on the plan's own page. */
export function AllocationRefused(props: AllocationRefusedProps) {
  const at = new Date(props.checkedAt);
  return (
    <Screen
      testID="stock-allocation-refused"
      tabbed
      header={props.header}
      dock={<Button label={tp("stock.allocChange")} onPress={props.onChange} testID="stock-allocation-change" />}
    >
      <Txt variant="title">{tp("stock.allocTitle")}</Txt>
      <Card>
        <Txt variant="strong">{props.label}</Txt>
      </Card>
      <CountsCard counts={props.counts} />
      <TextField
        label={tp("stock.allocQty")}
        value={grouped(props.asked)}
        onChange={() => undefined}
        editable={false}
        error={tp("stock.allocMax", { units: unitsWord(props.counts.free) })}
        focusOnError={false}
        keyboardType="number-pad"
      />
      <FailurePanel
        tone="stopped"
        icon="warning"
        title={tp("stock.allocShort")}
        when={{
          text: tp("stock.checkedAt", { when: formatDateTime(at, { now: new Date(props.now) }) }),
          spoken: tp("stock.checkedAt", { when: formatFullDateTime(at) }),
        }}
      >
        {tp("stock.allocBody", { asked: unitsWord(props.asked), free: unitsWord(props.counts.free) })}
      </FailurePanel>
      <Link label={tp("stock.allocSee")} onPress={props.onSee} chevron />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  rule: { borderTopWidth: 1, borderTopColor: hairline.row },
  named: { gap: 4 },
  grow: { flex: 1 },
  free: {
    minHeight: touch,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 8,
    backgroundColor: color.cream,
    borderRadius: 8,
  },
  line: { minHeight: 84 },
  // The frames' `.stockline.short`: the critical edge of a line whose reservations lack units.
  short: { minHeight: 84, borderLeftWidth: 3, borderLeftColor: color.critical },
  pressed: { opacity: 0.7 },
  movement: { gap: 4, paddingTop: 12, paddingBottom: 4, borderTopWidth: 1, borderTopColor: hairline.row },
  moved: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  // Two boxes of their own, as `Rows`: one only as wide as its words could lose its last on Android.
  reason: { flex: 3 },
  units: { flex: 2, textAlign: "right", marginRight: ROOM_MARGIN },
  inline: { flexDirection: "row", alignItems: "center", gap: 12 },
});
