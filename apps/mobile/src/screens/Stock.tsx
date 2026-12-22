// M11 · Stock de la boutique, in Espace Pro's Boutique tab (ux §16: "Count branch stock, review
// allocation history and report discrepancies. Block over-allocation."; spec §9;
// docs/plans/stage-1-app-pro-catalog-stock.md):
// - Handoff 4's part 6 F29 and F33 · Stock: the branch's lines, each a card that opens its history:
//   its product, then its condition ("Neuf", "D’occasion": a variant held both ways has two lines,
//   ADR-052), its stock on hand and its free stock; one whose reservations hold units the branch no
//   longer has says how many are missing, on the critical edge. "Ouvrir le catalogue" in the dock.
//   With none, handoff 2's F16 · Aucun article.
// - F37 · Historique des allocations, as part 6's reference R02 and its F30 and F34 draw it: the four
//   counts (FQ30's default for the Plan d'offre's units), the movements newest first, each with its
//   reason, its units (held, released or handed over, or the change a count or an écart made), who
//   recorded it, when (branch time) and its reason in words; for a person who may move stock,
//   "Compter le stock" in the dock, the other condition's count when the catalog allows it and the
//   branch holds none, and "Signaler un écart". Offline (F30) or while units are missing (F34) the
//   three are outlined buttons at the page's end, offline held with the reason. F37's "Dans le pool
//   de 30" card waits for Stage 4's pools: the contract has no per-pool counts (T53).
// - F36 · Comptage: the counts read when the count started, "Quantité physiquement comptée",
//   "Motif du comptage", F36's line, "Enregistrer le comptage". A new article says no stock is
//   recorded yet; one the catalog allows new and used asks "État de l’article" first, its fields
//   after (part 6's F32).
// - F38 · Écart: "Stock réellement présent", the required "Motif", the difference to be recorded,
//   "Enregistrer l'écart". F38's "Vérification nécessaire" shows only while units are reserved or in a
//   Plan d'offre, and, once a number is typed, only if the écart takes more than free stock: only then
//   does it leave promised units missing, which pauses the line's new reservations (the api lane's
//   slice 5 part 2, spec §9). A count below what's reserved or pooled says the same; so does the
//   history while units are missing (F34).
// - A count or an écart on a reference Studio merged meanwhile (part 6's F31): what it became under
//   the article, what was typed held, and "Ouvrir la référence qui la remplace" in the dock.
// - F39 · Allocation impossible: a Lab state until Plans d'offre allocate stock (Stage 6).
// The free stock is the emphasised row, as the frames draw it; every count is a whole number of units.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { LineCondition } from "../api/catalog.ts";
import { tp } from "../copy/index.ts";
import { grouped, unitsWord } from "../pro/catalogWords.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, StatusCard, useStacked } from "../ui/Card.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, font, hairline, touch } from "../ui/theme.ts";
import { Room, ROOM_MARGIN, Txt } from "../ui/Txt.tsx";
import { Dock, ProStalePanel, RoleLine, type ProStale } from "./Pro.tsx";
import { CardHead, type CardView } from "./Products.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

export type StockCounts = { on_hand: number; free: number; reserved: number; pooled: number; uncovered?: number };

/** One count of the card, read as one with its units; `missing`, the units reservations hold that the
 * branch no longer has, in the critical colour and in bold (part 6's F34). */
function CountRow(props: { label: string; value: number; ruled?: boolean; missing?: boolean; testID?: string }) {
  const tone = props.missing ? { tone: "critical" as const } : {};
  return (
    <View
      accessible
      accessibilityLabel={`${props.label}, ${unitsWord(props.value)}`}
      testID={props.testID}
      style={[styles.row, props.ruled && styles.rule, props.missing && styles.ruleUnder]}
    >
      <Txt variant="sub" {...tone} style={[styles.grow, props.missing && styles.bold]}>
        {props.label}
      </Txt>
      <Txt variant="strong" {...tone}>
        {grouped(props.value)}
      </Txt>
    </View>
  );
}

/** The four counts, free stock last and emphasised (F36 to F39); while reservations hold units the
 * branch no longer has, those too, before free stock (part 6's F34). */
export function CountsCard({ title, counts, testID }: { title?: string; counts: StockCounts; testID?: string }) {
  const id = (row: string) => (testID ? { testID: `${testID}-${row}` } : {});
  return (
    <Card testID={testID}>
      {title ? <Txt variant="section">{title}</Txt> : null}
      <View>
        <CountRow label={tp("stock.onHand")} value={counts.on_hand} {...id("on-hand")} />
        <CountRow label={tp("stock.reserved")} value={counts.reserved} ruled {...id("reserved")} />
        <CountRow label={tp("stock.pooled")} value={counts.pooled} ruled {...id("pooled")} />
      </View>
      {counts.uncovered ? (
        <CountRow label={tp("stock.uncovered")} value={counts.uncovered} missing {...id("uncovered")} />
      ) : null}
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

/** F38's "Vérification nécessaire": promised units are missing, so the line's new reservations pause
 * until a count settles it, and the Mon Bro team handles the orders already made (spec §9). */
function CheckPanel({ id }: { id: string }) {
  return (
    <FailurePanel tone="stopped" icon="warning" title={tp("stock.checkTitle")} testID={`${id}-check`}>
      {tp("stock.checkBody")}
    </FailurePanel>
  );
}

/** The article and where it is: its label, its condition ("État · Neuf") once known, then the branch
 * (F36's "Boutique · Maison Awa · Gounghin", F37's "Maison Awa · Gounghin"). */
function Article({ label, condition, place }: { label: string; condition?: string | undefined; place: string }) {
  return (
    <Card>
      <Txt variant="strong">{label}</Txt>
      {condition ? (
        <Txt variant="sub" testID="stock-article-condition">
          {tp("stock.conditionOf", { condition })}
        </Txt>
      ) : null}
      <Txt variant="sub">{place}</Txt>
    </Card>
  );
}

export type StockLineItem = {
  id: string;
  condition: LineCondition;
  label: string;
  /** "Neuf", "D’occasion". */
  conditionWord: string;
  onHand: number;
  free: number;
  /** Units reservations hold that the branch no longer has; 0 when none. */
  uncovered: number;
};

export type StockListProps = {
  header: ReactNode;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
  /** "Maison Awa · Gounghin". */
  place: string;
  lines: readonly StockLineItem[];
  stale?: ProStale | null | undefined;
  onLine: (id: string, condition: LineCondition) => void;
  onCatalog: () => void;
};

/** One line, the whole card its way to its history: the title beside the chevron, its counts under
 * them across the card; units missing on the critical edge, said in its words too (part 6's F33). */
function LineCard({ line, onPress }: { line: StockLineItem; onPress: () => void }) {
  const counts = tp(line.uncovered > 0 ? "stock.lineUncovered" : "stock.line", {
    condition: line.conditionWord,
    onHand: grouped(line.onHand),
    free: grouped(line.free),
    uncovered: grouped(line.uncovered),
  });
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${line.label}. ${counts}`}
      testID={`stock-line-${line.id}-${line.condition}`}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
    >
      <Card style={line.uncovered > 0 ? styles.short : styles.line}>
        <View style={styles.inline}>
          <Txt variant="strong" style={styles.grow}>
            {line.label}
          </Txt>
          <Icon name="forward" color={color.ink} />
        </View>
        <Txt variant="sub">{counts}</Txt>
      </Card>
    </Pressable>
  );
}

/** F29 and F33 · the branch's lines; F16 · Aucun article when it has none. */
export function StockList({ header, role, place, lines, stale, onLine, onCatalog }: StockListProps) {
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
          <Dock place={place}>
            <Button kind="secondary" label={tp("stock.openCatalog")} onPress={onCatalog} testID="stock-catalog" />
          </Dock>
        )
      }
    >
      <RoleLine role={role} />
      <Txt variant="title">{tp("stock.title")}</Txt>
      {stale ? <ProStalePanel stale={stale} id="stock" /> : null}
      {empty ? (
        <StatusCard icon="list" title={tp("stock.emptyTitle")}>
          <Txt>{tp("stock.emptyBody")}</Txt>
          <Txt variant="sub">{place}</Txt>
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
  role?: string | undefined;
  label: string;
  /** The line's condition: "Neuf", "D’occasion". */
  condition: string;
  place: string;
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
  const note = movement.note ? tp("stock.note", { note: movement.note }) : null;
  return (
    <View
      accessible
      accessibilityLabel={[`${movement.reason}, ${movement.units}`, spokenBy, note].filter(Boolean).join(". ")}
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
      {note ? <Txt variant="sub">{note}</Txt> : null}
    </View>
  );
}

/** F37 · Historique des allocations, as R02 draws it; F30 offline and F34 with units missing. */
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
      dock={count && !inPage ? <Dock place={props.place}>{count}</Dock> : undefined}
    >
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("stock.historyTitle")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="stock-history" /> : null}
      <Article label={props.label} condition={props.condition} place={props.place} />
      <CountsCard counts={props.counts} testID="stock-counts" />
      {props.counts.uncovered ? <CheckPanel id="stock-history" /> : null}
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
  role?: string | undefined;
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

/** "État de l’article", when the catalog allows the article new and used and the count doesn't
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
  /** The number typed is below what reservations and Plans d'offre hold: promised units would be
   * missing (F38's "Vérification nécessaire"). */
  short?: boolean | undefined;
};

/** F36 · Comptage; F32 with the condition to choose; F31 once its reference was merged. */
export function StockCount(props: StockCountProps) {
  // Its reference merged or archived, the count names its condition as any other (F31).
  const { choice, product } = props.closed ? {} : props;
  const unchosen = choice !== undefined && choice.value === null;
  const merged = Boolean(wayOn(props.refusal));
  const branch = tp("stock.branchLine", { place: props.place });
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
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("stock.count")}</Txt>
      {product ? (
        <Card>
          <CardHead card={product} />
          <Txt variant="sub">{branch}</Txt>
        </Card>
      ) : (
        <Article label={props.label} condition={props.condition} place={branch} />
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
          {unchosen ? (
            <Txt variant="sub" tone="critical" testID="stock-condition-error">
              {tp("stock.errors.chooseCondition")}
            </Txt>
          ) : null}
        </View>
      ) : null}
      {unchosen ? null : (
        <>
          {props.reading ? (
            <Txt variant="sub" testID="stock-count-reading">
              {tp("loading")}
            </Txt>
          ) : props.counts && !merged ? (
            <CountsCard title={tp("stock.recorded")} counts={props.counts} testID="stock-count-counts" />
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
          {props.short && !props.closed ? <CheckPanel id="stock-count" /> : null}
          {props.closed ? null : <Txt variant="sub">{tp("stock.countNote")}</Txt>}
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
  const committed = props.counts.reserved + props.counts.pooled > 0;
  const merged = Boolean(wayOn(props.refusal));
  useRefusalSaid(props.refusal);
  return (
    <Screen
      key={merged ? "merged" : "form"}
      testID="stock-gap-form"
      tabbed
      header={props.header}
      dock={<MoveDock {...props} label={tp("stock.gapSave")} testID="stock-gap-save" />}
    >
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("stock.gap")}</Txt>
      <Article label={props.label} condition={props.condition} place={props.place} />
      {merged ? (
        <Refusal refusal={props.refusal} id="stock-gap" />
      ) : (
        <CountsCard counts={props.counts} testID="stock-gap-counts" />
      )}
      <TextField
        label={tp("stock.present")}
        placeholder={tp("stock.presentPlaceholder")}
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
      {committed && !props.closed && (props.missing === null || props.missing > props.counts.free) ? (
        <CheckPanel id="stock-gap" />
      ) : null}
      {merged ? null : <Refusal refusal={props.refusal} id="stock-gap" />}
      <Problems stopped={props.stopped} id="stock-gap" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

export type AllocationRefusedProps = {
  header: ReactNode;
  label: string;
  place: string;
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
        <Txt variant="sub">{props.place}</Txt>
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
      <Txt variant="sub">{props.place}</Txt>
      <Link label={tp("stock.allocSee")} onPress={props.onSee} chevron />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  rule: { borderTopWidth: 1, borderTopColor: hairline.row },
  ruleUnder: { borderBottomWidth: 1, borderBottomColor: hairline.row },
  bold: { fontFamily: font.bold },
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
