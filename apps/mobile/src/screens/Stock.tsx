// M11 · Stock de la boutique, in Espace Pro's Boutique tab (ux §16: "Count branch stock, review
// allocation history and report discrepancies. Block over-allocation."; spec §9;
// docs/plans/stage-1-app-pro-catalog-stock.md):
// - F16 · Aucun article: the panel and "Ouvrir le catalogue"; and the branch's lines, each with its
//   condition ("Neuf", "D’occasion": a variant held both ways has two lines, ADR-052), its stock on
//   hand and free stock, opening its history (built from components). Every screen below names the
//   line's condition under its label ("État · Neuf").
// - F37 · Historique des allocations: the four counts (FQ30's default for the Plan d'offre's units),
//   the movements newest first, each with its reason, its units, who recorded it and when, in branch
//   time; "Compter le stock" and "Signaler un écart" for a person who may move stock, and the count
//   of the other condition when the catalog allows it and the branch holds none (built from
//   components). F37's "Dans le
//   pool de 30" card waits for Stage 4's pools: the contract has no per-pool counts (T53).
// - F36 · Comptage: the counts read when the count started, "Quantité physiquement comptée",
//   "Motif du comptage", F36's line, "Enregistrer le comptage". A new article says no stock is
//   recorded yet; one the catalog allows new and used asks "État de l’article" first (built from
//   components, as Mes produits' F06 asks it).
// - F38 · Écart: "Stock réellement présent", the required "Motif", the difference to be recorded,
//   "Enregistrer l'écart". F38's "Vérification nécessaire" shows only while units are reserved or in a
//   Plan d'offre, and, once a number is typed, only if the écart takes more than free stock: only then
//   does it leave promised units missing, which pauses the line's new reservations (the api lane's
//   slice 5 part 2, spec §9). A count below what's reserved or pooled says the same; so does the
//   history while units are missing (built from components).
// - F39 · Allocation impossible: a Lab state until Plans d'offre allocate stock (Stage 6).
// The free stock is the emphasised row, as the frames draw it; every count is a whole number of units.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import type { LineCondition } from "../api/catalog.ts";
import { tp } from "../copy/index.ts";
import { grouped, unitsWord } from "../pro/catalogWords.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { ActionCard, Card, FailurePanel, StatusCard } from "../ui/Card.tsx";
import { Chip } from "../ui/Choice.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

export type StockCounts = { on_hand: number; free: number; reserved: number; pooled: number; uncovered?: number };

/** The four counts, free stock last and emphasised (F36 to F39), each row read as one; while
 * reservations hold units the branch no longer has, those too, before free stock (built from
 * components, FQ34's default words). */
export function CountsCard({ title, counts, testID }: { title?: string; counts: StockCounts; testID?: string }) {
  const rows = [
    { label: tp("stock.onHand"), value: counts.on_hand, id: "on-hand" },
    { label: tp("stock.reserved"), value: counts.reserved, id: "reserved" },
    { label: tp("stock.pooled"), value: counts.pooled, id: "pooled" },
    ...(counts.uncovered ? [{ label: tp("stock.uncovered"), value: counts.uncovered, id: "uncovered" }] : []),
  ];
  return (
    <Card testID={testID}>
      {title ? <Txt variant="section">{title}</Txt> : null}
      {rows.map((row, index) => (
        <View
          key={row.id}
          accessible
          accessibilityLabel={`${row.label}, ${unitsWord(row.value)}`}
          testID={testID ? `${testID}-${row.id}` : undefined}
          style={[styles.row, index > 0 && styles.rule]}
        >
          <Txt variant="sub" style={styles.grow} {...(row.id === "uncovered" ? { tone: "critical" as const } : {})}>
            {row.label}
          </Txt>
          <Txt variant="strong" {...(row.id === "uncovered" ? { tone: "critical" as const } : {})}>
            {grouped(row.value)}
          </Txt>
        </View>
      ))}
      <View
        accessible
        accessibilityLabel={`${tp("stock.free")}, ${unitsWord(counts.free)}`}
        testID={testID ? `${testID}-free` : undefined}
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
  /** "Maison Awa · Gounghin". */
  place: string;
  lines: readonly StockLineItem[];
  stale?: ProStale | null | undefined;
  onLine: (id: string, condition: LineCondition) => void;
  onCatalog: () => void;
};

/** F16 · Aucun article, and the branch's lines. */
export function StockList({ header, place, lines, stale, onLine, onCatalog }: StockListProps) {
  const empty = lines.length === 0;
  return (
    <Screen
      testID={empty ? "stock-empty" : "stock-list"}
      tabbed
      header={header}
      dock={empty ? <Button label={tp("stock.openCatalog")} onPress={onCatalog} testID="stock-catalog" /> : undefined}
    >
      <Txt variant="title">{tp("stock.title")}</Txt>
      {stale ? <ProStalePanel stale={stale} id="stock" /> : null}
      {empty ? (
        <StatusCard icon="list" title={tp("stock.emptyTitle")}>
          <Txt>{tp("stock.emptyBody")}</Txt>
          <Txt variant="sub">{place}</Txt>
        </StatusCard>
      ) : (
        <>
          {lines.map((line) => (
            <ActionCard
              key={`${line.id}-${line.condition}`}
              title={line.label}
              line={tp(line.uncovered > 0 ? "stock.lineUncovered" : "stock.line", {
                condition: line.conditionWord,
                onHand: grouped(line.onHand),
                free: grouped(line.free),
                uncovered: grouped(line.uncovered),
              })}
              onPress={() => {
                onLine(line.id, line.condition);
              }}
              testID={`stock-line-${line.id}-${line.condition}`}
            />
          ))}
          <Link label={tp("stock.openCatalog")} onPress={onCatalog} chevron testID="stock-catalog" />
        </>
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

/** F37 · Historique des allocations. */
export function StockHistory(props: StockHistoryProps) {
  const now = new Date(props.now);
  return (
    <Screen testID="stock-history" tabbed header={props.header}>
      <Txt variant="title">{tp("stock.historyTitle")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="stock-history" /> : null}
      <Article label={props.label} condition={props.condition} place={props.place} />
      <CountsCard counts={props.counts} testID="stock-counts" />
      {props.counts.uncovered ? <CheckPanel id="stock-history" /> : null}
      {props.onCount ? (
        <Button
          label={tp("stock.count")}
          onPress={props.onCount}
          disabled={Boolean(props.offline)}
          testID="stock-count"
        />
      ) : null}
      <Card testID="stock-movements">
        <Txt variant="section">{tp("stock.movements")}</Txt>
        {props.movements === null ? <Txt variant="sub">{tp("loading")}</Txt> : null}
        {props.movements?.length === 0 ? <Txt variant="sub">{tp("stock.noMovements")}</Txt> : null}
        {props.movements?.map((movement, index) => {
          const at = new Date(movement.at);
          const by = tp("stock.by", { who: movement.by, when: formatDateTime(at, { now }) });
          const spokenBy = tp("stock.by", { who: movement.by, when: formatFullDateTime(at) });
          const note = movement.note ? tp("stock.note", { note: movement.note }) : null;
          return (
            <View
              key={movement.id}
              accessible
              accessibilityLabel={[`${movement.reason}, ${movement.units}`, spokenBy, note].filter(Boolean).join(". ")}
              testID={`stock-movement-${movement.id}`}
              style={[styles.movement, index > 0 && styles.rule]}
            >
              <View style={styles.inline}>
                <Txt variant="sub" style={styles.grow}>
                  {movement.reason}
                </Txt>
                <Txt variant="strong">{movement.units}</Txt>
              </View>
              <Txt variant="fine">{by}</Txt>
              {note ? <Txt variant="fine">{note}</Txt> : null}
            </View>
          );
        })}
      </Card>
      <Problems stopped={props.stopped} id="stock-history" />
      {props.onGap ? (
        <Link
          label={tp("stock.gap")}
          onPress={props.onGap}
          chevron
          disabled={Boolean(props.offline)}
          testID="stock-gap"
        />
      ) : null}
      {props.onCountOther ? (
        <Link
          label={tp(props.onCountOther.condition === "used" ? "stock.countUsed" : "stock.countNew")}
          onPress={props.onCountOther.onPress}
          chevron
          disabled={Boolean(props.offline)}
          testID="stock-count-other"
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
  /** The save held: nothing left to take, or a reference that can't take a movement any more. */
  held?: boolean | undefined;
  onSave: () => void;
};

function Refusal({ refusal, id }: { refusal: MoveForm["refusal"]; id: string }) {
  // A panel's role alone isn't announced when it appears (TalkBack, VoiceOver): say it, as
  // `Problems` says a refusal in a line.
  const spoken = refusal?.title ? `${refusal.title}. ${refusal.body}` : null;
  useAnnounce(spoken, spoken ?? undefined);
  if (!refusal) return null;
  if (!refusal.title) return <Problems refusal={refusal.body} id={id} />;
  return (
    <FailurePanel tone="stopped" icon="warning" title={refusal.title} retry={refusal.action} testID={`${id}-refusal`}>
      {refusal.body}
    </FailurePanel>
  );
}

/** "État de l’article", when the catalog allows the article new and used and the count doesn't
 * name one yet. */
export type ConditionChoice = {
  options: readonly { value: LineCondition; label: string }[];
  /** Null until one is chosen. */
  value: LineCondition | null;
  onChoose: (value: LineCondition) => void;
  error?: string | undefined;
  disabled?: boolean | undefined;
};

export type StockCountProps = MoveForm & {
  choice?: ConditionChoice | undefined;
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

/** F36 · Comptage. */
export function StockCount(props: StockCountProps) {
  const choice = props.choice;
  const unchosen = choice !== undefined && choice.value === null;
  // A missing condition said aloud: an alert's role alone isn't announced on Android (TalkBack).
  useAnnounce(choice?.error ?? null, choice?.error);
  return (
    <Screen
      testID="stock-count-form"
      tabbed
      header={props.header}
      dock={
        <Button
          label={tp("stock.countSave")}
          onPress={props.onSave}
          busy={Boolean(props.busy)}
          busyLabel={tp("stock.busy")}
          disabled={Boolean(props.offline) || Boolean(props.held)}
          testID="stock-count-save"
        />
      }
    >
      <Txt variant="title">{tp("stock.count")}</Txt>
      <Article label={props.label} condition={props.condition} place={tp("stock.branchLine", { place: props.place })} />
      {choice ? (
        <View style={styles.stack}>
          <Txt variant="section">{tp("stock.conditionLabel")}</Txt>
          <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={tp("stock.conditionLabel")}>
            {choice.options.map((one) => (
              <Chip
                key={one.value}
                role="radio"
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
          {choice.error ? (
            <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="stock-condition-error">
              {choice.error}
            </Txt>
          ) : null}
        </View>
      ) : null}
      {unchosen ? null : props.reading ? (
        <Txt variant="sub" testID="stock-count-reading">
          {tp("loading")}
        </Txt>
      ) : props.counts ? (
        <CountsCard title={tp("stock.recorded")} counts={props.counts} testID="stock-count-counts" />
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
        testID="stock-counted"
      />
      <TextField
        label={tp("stock.countReason")}
        value={props.note}
        onChange={props.onNote}
        maxLength={300}
        autoCapitalize="sentences"
        editable={!props.busy}
        focusOnError={!props.countedError}
        testID="stock-count-note"
      />
      {props.short ? <CheckPanel id="stock-count" /> : null}
      <Txt variant="sub">{tp("stock.countNote")}</Txt>
      <Txt variant="sub">{props.place}</Txt>
      <Refusal refusal={props.refusal} id="stock-count" />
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

/** F38 · Écart. */
export function StockGap(props: StockGapProps) {
  const committed = props.counts.reserved + props.counts.pooled > 0;
  return (
    <Screen
      testID="stock-gap-form"
      tabbed
      header={props.header}
      dock={
        <Button
          label={tp("stock.gapSave")}
          onPress={props.onSave}
          busy={Boolean(props.busy)}
          busyLabel={tp("stock.busy")}
          disabled={Boolean(props.offline) || Boolean(props.held)}
          testID="stock-gap-save"
        />
      }
    >
      <Txt variant="title">{tp("stock.gap")}</Txt>
      <Article label={props.label} condition={props.condition} place={props.place} />
      <CountsCard counts={props.counts} testID="stock-gap-counts" />
      <TextField
        label={tp("stock.present")}
        placeholder={tp("stock.presentPlaceholder")}
        value={props.present}
        onChange={props.onPresent}
        error={props.presentError}
        keyboardType="number-pad"
        maxLength={7}
        editable={!props.busy}
        testID="stock-present"
      />
      {props.missing !== null ? (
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
        testID="stock-motive"
      />
      {committed && (props.missing === null || props.missing > props.counts.free) ? (
        <CheckPanel id="stock-gap" />
      ) : null}
      <Txt variant="sub">{props.place}</Txt>
      <Refusal refusal={props.refusal} id="stock-gap" />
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
  movement: { gap: 2, paddingVertical: 8 },
  stack: { gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  inline: { flexDirection: "row", alignItems: "center", gap: 12 },
});
