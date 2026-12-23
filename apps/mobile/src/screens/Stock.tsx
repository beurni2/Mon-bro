// M11 · Stock de la boutique, in Espace Pro's Boutique tab (ux §16: "Count branch stock, review
// allocation history and report discrepancies. Block over-allocation."; spec §9;
// docs/plans/stage-1-app-pro-catalog-stock.md), said in a shop's words with three numbers (ADR-067;
// docs/plans/simple-products.md): « En boutique », the stock on hand; « Réservés », what buyers'
// reservations and a Plan d'offre hold; « Libres », what's left. They come from handoff 4's part 6
// (F29 to F34) and handoff 1's F16 and F36 to F39:
// - Stock (F29, F33): the branch's lines, each a card that opens its product, with its condition
//   ("Neuf", "D’occasion": a variant held both ways has two lines, ADR-052) and the three numbers.
//   Those whose reservations hold units the branch no longer has come first, « À régler », on the
//   critical edge. "Ajouter un produit au stock" in the dock; F16 · none yet.
// - A product (F37, R02; F30 offline, F34 with units missing): its name, the three numbers, then its
//   history, newest first: each movement's reason, its units (held, released or handed over, or the
//   change a count made), who recorded it, when (branch time) and its note; for a person who may
//   move stock, "Compter le stock" in the dock, the other condition's count when the catalog allows
//   it and the branch holds none, and "Retirer des unités". Offline or while units are missing the
//   three are outlined buttons at the page's end, offline held with the reason. F37's "Dans le pool
//   de 30" card waits for Stage 4's pools: the contract has no per-pool counts (T53).
// - Compter (F36): the numbers recorded when the count started, how many were counted, a note that
//   can stay empty. A product the catalog allows new and used asks which first, its fields after (F32).
// - Retirer des unités (F38, the contract's discrepancy): how many are left, and what happened.
// - A number typed that leaves promised units missing says how many, before it's saved: the line's
//   new reservations pause (the api lane's slice 5 part 2, spec §9). The product's page says the same
//   while units are missing (F34).
// - A count on a reference Studio merged meanwhile (F31): what it became under the product, what was
//   typed held, and "Ouvrir le produit qui le remplace" in the dock.
// - F39 · Allocation impossible: a Lab state until Plans d'offre allocate stock (Stage 6).
// The free stock is the emphasised row, as the frames draw it; every count is a whole number of units.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { LineCondition } from "../api/catalog.ts";
import { tp } from "../copy/index.ts";
import { countsWord, grouped, promisedUnits, unitsWord } from "../pro/catalogWords.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Room, ROOM_MARGIN, Txt } from "../ui/Txt.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { CardHead, type CardView } from "./Products.tsx";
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
function CheckPanel({ missing, ahead, id }: { missing: number; ahead?: boolean; id: string }) {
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

/** The product a count is for, and its condition once known. The branch it's at is in the header, and
 * again above the button that moves its stock (T20). */
function Article({ label, condition }: { label: string; condition?: string | undefined }) {
  return (
    <Card>
      <Txt variant="strong">{label}</Txt>
      {condition ? (
        <Txt variant="sub" testID="stock-article-condition">
          {condition}
        </Txt>
      ) : null}
    </Card>
  );
}

export type StockLineItem = {
  id: string;
  condition: LineCondition;
  label: string;
  /** "Neuf", "D’occasion". */
  conditionWord: string;
  counts: StockCounts;
};

export type StockListProps = {
  header: ReactNode;
  lines: readonly StockLineItem[];
  stale?: ProStale | null | undefined;
  onLine: (id: string, condition: LineCondition) => void;
  onCatalog: () => void;
};

/** One line, the whole card its way to its product's page: the title beside the chevron, its condition
 * and its numbers under them across the card; units missing first in what's said, on the critical
 * edge (part 6's F33). */
function LineCard({ line, onPress }: { line: StockLineItem; onPress: () => void }) {
  const counts = `${line.conditionWord}\u00A0· ${countsWord(line.counts)}`;
  const uncovered = line.counts.uncovered ?? 0;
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

/** F29 and F33 · the branch's lines; F16 · Aucun article when it has none. */
export function StockList({ header, lines, stale, onLine, onCatalog }: StockListProps) {
  const empty = lines.length === 0;
  return (
    <Screen
      testID={empty ? "stock-empty" : "stock-list"}
      tabbed
      header={header}
      dock={
        empty ? (
          <Button label={tp("stock.openCatalog")} onPress={onCatalog} testID="stock-catalog" />
        ) : (
          <Dock>
            <Button kind="secondary" label={tp("stock.openCatalog")} onPress={onCatalog} testID="stock-catalog" />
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
        lines.map((line) => (
          <LineCard
            key={`${line.id}-${line.condition}`}
            line={line}
            onPress={() => {
              onLine(line.id, line.condition);
            }}
          />
        ))
      )}
    </Screen>
  );
}

export type MovementItem = { id: string; reason: string; units: string; by: string; at: string; note?: string };

export type StockHistoryProps = {
  header: ReactNode;
  label: string;
  /** The line's condition: "Neuf", "D’occasion". */
  condition: string;
  counts: StockCounts;
  /** Newest first; null while they're read. */
  movements: readonly MovementItem[] | null;
  now: string;
  /** The person may move this branch's stock (`adjust_stock`). */
  onCount?: (() => void) | undefined;
  onGap?: (() => void) | undefined;
  /** The count of the variant's other condition, when the catalog allows it and the branch holds
   * none yet. */
  onCountOther?: { condition: LineCondition; onPress: () => void } | undefined;
  /** Moves are held offline (nothing is queued, T52). */
  offline?: boolean | undefined;
  stale?: ProStale | null | undefined;
  stopped?: Stopped | null | undefined;
};

/** One movement: its reason and its units, then who recorded it and when, and why, read as one. */
function Movement({ movement, now }: { movement: MovementItem; now: Date }) {
  const stacked = useStacked();
  const at = new Date(movement.at);
  const by = tp("stock.by", { who: movement.by, when: formatDateTime(at, { now }) });
  const spokenBy = tp("stock.by", { who: movement.by, when: formatFullDateTime(at) });
  return (
    <View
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
      <Card testID="stock-movements">
        <Txt variant="section">{tp("stock.movements")}</Txt>
        {props.movements === null ? <Txt variant="sub">{tp("loading")}</Txt> : null}
        {props.movements?.length === 0 ? <Txt variant="sub">{tp("stock.noMovements")}</Txt> : null}
        {props.movements?.map((movement) => (
          <Movement key={movement.id} movement={movement} now={now} />
        ))}
      </Card>
      <Problems stopped={props.stopped} id="stock-history" />
      {inPage ? count : null}
      {props.onCountOther ? (
        <Button
          kind="secondary"
          label={tp(props.onCountOther.condition === "used" ? "stock.countUsed" : "stock.countNew")}
          onPress={props.onCountOther.onPress}
          disabled={Boolean(props.offline)}
          testID="stock-count-other"
        />
      ) : null}
      {props.onGap ? (
        <Button
          kind={inPage ? "secondary" : "text"}
          label={tp("stock.gap")}
          onPress={props.onGap}
          disabled={Boolean(props.offline)}
          testID="stock-gap"
        />
      ) : null}
      {props.onCount || props.onGap || props.onCountOther ? <Offline offline={props.offline} /> : null}
    </Screen>
  );
}

type MoveForm = {
  header: ReactNode;
  label: string;
  /** The line's condition, once known: "Neuf", "D’occasion". */
  condition?: string | undefined;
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
  /** The save held: nothing left to take, or the line of a condition just chosen being read. */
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
function MoveDock(props: MoveForm & { label: string; hint?: string | undefined; testID: string }) {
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
          {...(props.hint ? { hint: props.hint } : {})}
          testID={props.testID}
        />
      )}
    </Dock>
  );
}

/** « Neuf ou d’occasion ? », when the catalog allows the product new and used and the count doesn't
 * name one yet (F32). */
export type ConditionChoice = {
  options: readonly { value: LineCondition; label: string }[];
  /** Null until one is chosen: until then the fields wait and the save is held, with the reason. */
  value: LineCondition | null;
  onChoose: (value: LineCondition) => void;
  disabled?: boolean | undefined;
};

export type StockCountProps = MoveForm & {
  choice?: ConditionChoice | undefined;
  /** The catalog's card of an article whose condition is asked: its line and its photo (F32). */
  product?: CardView | undefined;
  /** The branch holds the article in no condition, as last read: said before one is chosen. */
  unstocked?: boolean | undefined;
  /** The line as read when the count started; null for an article not yet in the branch's stock,
   * or while its condition isn't chosen. */
  counts: StockCounts | null;
  /** The line of a condition just chosen is being read. */
  reading?: boolean | undefined;
  counted: string;
  onCounted: (text: string) => void;
  countedError?: string | undefined;
  note: string;
  onNote: (text: string) => void;
  /** How many promised units the number typed would leave missing (F38's "Vérification nécessaire"). */
  short?: number | undefined;
};

/** F36 · Comptage; F32 with the condition to choose; F31 once its reference was merged. */
export function StockCount(props: StockCountProps) {
  // Its reference merged or archived, the count names its condition as any other (F31).
  const { choice, product } = props.closed ? {} : props;
  const unchosen = choice !== undefined && choice.value === null;
  const merged = Boolean(wayOn(props.refusal));
  const isNew = unchosen ? Boolean(props.unstocked) : !props.reading && !props.counts;
  useRefusalSaid(props.refusal);
  return (
    <Screen
      // A merged reference is said at the top of the page: the page opens there again.
      key={merged ? "merged" : "form"}
      testID="stock-count-form"
      tabbed
      header={props.header}
      dock={
        <MoveDock
          {...props}
          label={tp("stock.countSave")}
          held={unchosen || props.held}
          hint={unchosen ? tp("stock.errors.chooseCondition") : undefined}
          testID="stock-count-save"
        />
      }
    >
      <Txt variant="title">{tp("stock.count")}</Txt>
      {product ? (
        <Card>
          <CardHead card={product} />
        </Card>
      ) : (
        <Article label={props.label} condition={props.condition} />
      )}
      {merged ? <Refusal refusal={props.refusal} id="stock-count" /> : null}
      {isNew && !merged ? (
        <Txt variant="sub" testID="stock-count-new">
          {tp("stock.newLine")}
        </Txt>
      ) : null}
      {choice ? (
        <View>
          <Txt variant="strong">{tp("stock.conditionLabel")}</Txt>
          <View accessibilityRole="radiogroup" accessibilityLabel={tp("stock.conditionLabel")}>
            {choice.options.map((one) => (
              <RadioRow
                key={one.value}
                label={one.label}
                checked={choice.value === one.value}
                onPress={() => {
                  choice.onChoose(one.value);
                }}
                disabled={choice.disabled}
                testID={`stock-condition-${one.value}`}
              />
            ))}
          </View>
        </View>
      ) : null}
      {unchosen ? null : (
        <>
          {props.reading ? (
            <Txt variant="sub" testID="stock-count-reading">
              {tp("loading")}
            </Txt>
          ) : props.counts && !merged ? (
            <Recorded counts={props.counts} testID="stock-count-counts" />
          ) : null}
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
        </>
      )}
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

/** F39 · Allocation impossible: a Lab state until Plans d'offre allocate stock (Stage 6, A09). */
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
