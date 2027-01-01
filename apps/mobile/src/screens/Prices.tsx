// M08 · Confirmer mes prix, in Espace Pro's Boutique tab (ux §16: "Select, update and confirm prices.
// Treat unavailable variants and per-row conflicts separately."; spec §6; cat §9.2; ADR-067;
// docs/plans/stage-3-shop-prices.md), from handoff 6 (its differences in docs/design/handoff-6/check.md),
// drawn again from the founder's mockups (ADR-088; docs/plans/stage-6-app-pro-pages.md):
// - M08 / Confirmer mes prix (F14): each price on its card: the product's photo, its name, the last price in
//   large and « Modifier »; a box to tick when confirming it again is all there is to do, ticked as the
//   page opens (ADR-108), none for the others, which say why. One button, which counts what's
//   ticked, in the bar above the tabs (D1), so it's in reach from any line; how long buyers see them, or
//   what the last confirmation did, stands over it.
// - M08 / Modifier un prix (F15): one line open at a time, its price in the app's amount field (D12), in
//   stock or not, « Enregistrer » and « Annuler ». Meanwhile the bar waits: one filled button a page (D2),
//   and what was ticked stays ticked.
// - none yet: Mes produits' way. None of the branch's prices reaching buyers: why, said once, and the
//   list to read. Offline: the list as last read, everything held (T52).
import { useRef, type ComponentRef, type ReactNode } from "react";
import { type Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { tp } from "../copy/index.ts";
import type { PriceLine } from "../pro/priceWords.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, StatusCard } from "../ui/Card.tsx";
import { CheckRow, RadioRow } from "../ui/Choice.tsx";
import { Growing } from "../ui/Growing.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField, TextField } from "../ui/TextField.tsx";
import { Room, Txt } from "../ui/Txt.tsx";
import { CURRENCY } from "./Offers.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline } from "./Register.tsx";
import { photoHeard, QuietPhoto } from "./SaleCard.tsx";

export type PriceLineView = PriceLine & {
  /** Null for a line with nothing to tick. */
  ticked: boolean | null;
  /** Why the last confirmation left it as it was. */
  problem?: string | undefined;
  /** What's done on the line itself; none while nothing can be confirmed. */
  way: "edit" | "add" | "products" | null;
};

/** The line open for its price (F15). */
export type PriceForm = {
  id: string;
  amount: string;
  onAmount: (text: string) => void;
  amountError?: string | undefined;
  /** How many times it was sent: its error takes the focus on each. */
  attempt: number;
  availability: "in_stock" | "unavailable";
  /** None for a first price, which has nothing to take down. */
  onAvailability?: ((availability: "in_stock" | "unavailable") => void) | undefined;
  /** Why it wasn't saved. */
  refusal?: string | null | undefined;
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
};

export type PricesProps = {
  header: ReactNode;
  lines: readonly PriceLineView[];
  /** None of the branch's products is followed yet. */
  none: boolean;
  /** A long list shortens as its products are typed. */
  find?: { value: string; onChange: (text: string) => void } | null | undefined;
  /** As many ticked as one confirmation takes: the lines left can't be ticked until it's sent. */
  most?: number | null | undefined;
  form: PriceForm | null;
  onTick: (id: string) => void;
  onWay: (id: string, way: "edit" | "add" | "products") => void;
  /** Mes produits, when none is followed. */
  onProducts: () => void;
  /** None of the branch's prices reaches buyers now: why (`hiddenTitle`). */
  hidden?: string | null | undefined;
  confirm: { label: string; count: number; onPress: () => void; busy: boolean };
  /** What the last confirmation did. */
  result?: string | null | undefined;
  /** Why it did nothing. */
  refusal?: string | null | undefined;
  stale?: ProStale | null | undefined;
  offline: boolean;
};

const WAYS = {
  edit: { label: "prices.edit", spoken: "prices.editOf", role: "button" },
  add: { label: "prices.add", spoken: "prices.addOf", role: "button" },
  products: { label: "prices.products", spoken: "prices.productsOf", role: "link" },
} as const;

/** The product, its price and where it stands. */
function Words({ line }: { line: PriceLineView }) {
  const { width, fontScale } = useWindowDimensions();
  // Beside a box to tick, the photo leaves a narrow phone's line to the product's name.
  const wide = width / fontScale >= SIDE_BY_SIDE;
  return (
    <View style={styles.head}>
      {wide ? <QuietPhoto photo={line.photo} /> : null}
      <View style={styles.words}>
        <Txt variant="strong">{line.title}</Txt>
        {line.detail ? <Txt variant="sub">{line.detail}</Txt> : null}
        <Txt variant={line.state === "never" ? "body" : "section"} accessibilityRole="text">
          {line.price}
          <Room />
        </Txt>
        {line.says ? (
          <Txt variant="sub" {...(line.critical ? { tone: "critical" as const } : {})}>
            {line.says}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

function Line({ line, form, props }: { line: PriceLineView; form: PriceForm | null; props: PricesProps }) {
  const held = props.offline || props.confirm.busy || Boolean(props.form?.busy);
  const way = line.way === null ? null : WAYS[line.way];
  const link = useRef<ComponentRef<typeof Pressable>>(null);
  useFocusOnClose(form !== null, link);
  const heard = [line.spoken, photoHeard(line.photo)].filter(Boolean).join(". ");
  return (
    <Card style={styles.line} testID={`price-${line.id}`}>
      {line.ticked === null ? (
        <View accessible accessibilityLabel={heard} testID={`price-line-${line.id}`}>
          <Words line={line} />
        </View>
      ) : (
        <CheckRow
          label={heard}
          checked={line.ticked}
          onPress={() => {
            props.onTick(line.id);
          }}
          disabled={held || (Boolean(props.most) && !line.ticked)}
          end
          testID={`price-tick-${line.id}`}
        >
          <Words line={line} />
        </CheckRow>
      )}
      <View>
        {line.problem ? (
          <Txt variant="sub" tone="critical" testID={`price-problem-${line.id}`}>
            {line.problem}
          </Txt>
        ) : null}
        {form ? (
          <EditLine line={line} form={form} offline={props.offline} />
        ) : way && line.way ? (
          <Link
            ref={link}
            label={tp(way.label)}
            accessibilityLabel={tp(way.spoken, { title: line.title })}
            role={way.role}
            onPress={() => {
              if (line.way) props.onWay(line.id, line.way);
            }}
            disabled={held && line.way !== "products"}
            style={styles.way}
            testID={`price-${line.way}-${line.id}`}
          />
        ) : null}
      </View>
    </Card>
  );
}

function EditLine({ line, form, offline }: { line: PriceLineView; form: PriceForm; offline: boolean }) {
  const { width, fontScale } = useWindowDimensions();
  // Half a line holds « Indisponible » beside its disc, or « Enregistrer » in its button, from here.
  const stacked = width / fontScale < SIDE_BY_SIDE;
  const gone = form.availability === "unavailable";
  useAnnounce(form.refusal ?? null, form.refusal ?? undefined);
  return (
    <View style={styles.form} testID="price-form">
      <TextField
        label={tp("prices.field")}
        spoken={tp("prices.fieldOf", { title: line.title })}
        value={form.amount}
        onChange={form.onAmount}
        keyboardType="number-pad"
        returnKeyType="done"
        suffix={CURRENCY}
        maxLength={13}
        error={form.amountError}
        attempt={form.attempt}
        held={gone || form.busy}
        opens
        testID="price-amount"
      />
      {form.onAvailability ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={tp("prices.availabilityOf", { title: line.title })}
          style={stacked ? undefined : styles.choices}
        >
          {(["in_stock", "unavailable"] as const).map((one) => (
            <View key={one} style={stacked ? undefined : styles.choice}>
              <RadioRow
                label={tp(one === "in_stock" ? "prices.inStock" : "prices.unavailable")}
                checked={form.availability === one}
                onPress={() => form.onAvailability?.(one)}
                disabled={form.busy}
                testID={`price-${one}`}
              />
            </View>
          ))}
        </View>
      ) : null}
      {form.refusal ? (
        <Txt variant="sub" tone="critical" testID="price-refusal">
          {form.refusal}
        </Txt>
      ) : null}
      <Offline offline={offline} />
      <View style={stacked ? styles.stack : styles.actions}>
        <View style={stacked ? null : styles.half}>
          <Button
            label={tp("prices.save")}
            onPress={form.onSave}
            busy={form.busy}
            busyLabel={tp("prices.busy")}
            disabled={offline}
            testID="price-save"
          />
        </View>
        <View style={stacked ? null : styles.half}>
          <Button
            kind="text"
            label={tp("prices.cancel")}
            onPress={form.onCancel}
            disabled={form.busy}
            testID="price-cancel"
          />
        </View>
      </View>
    </View>
  );
}

/** What the last confirmation did, or why it did nothing, or that it can take no more lines: over the
 * button wherever the list is scrolled. */
function Outcome({ result, refusal, most }: Pick<PricesProps, "result" | "refusal" | "most">) {
  const words = refusal ?? result ?? (most ? tp("prices.most", { count: most }) : null);
  useAnnounce(words, words ?? undefined);
  return words ? (
    <Txt variant="sub" {...(refusal ? { tone: "critical" as const } : {})} testID="prices-outcome">
      {words}
    </Txt>
  ) : null;
}

export function Prices(props: PricesProps) {
  const { lines, form, confirm, hidden } = props;
  // None ticked for the shop, while some have expired: those of more than seven days, or unticked today (FQ172).
  const waits =
    confirm.count === 0 && !props.offline && lines.some((line) => line.state === "expired" && line.ticked === false)
      ? tp("prices.tick")
      : null;
  const dock = props.none ? (
    <Dock>
      <Button label={tp("prices.products")} onPress={props.onProducts} testID="prices-products" />
    </Dock>
  ) : hidden || form ? undefined : (
    <Dock>
      {props.refusal || props.result || props.most ? null : confirm.count > 0 ? (
        <Txt variant="sub" style={styles.dockLine} testID="prices-until">
          {tp("prices.day")}
        </Txt>
      ) : waits ? (
        <Txt variant="sub" style={styles.dockLine} testID="prices-waits">
          {waits}
        </Txt>
      ) : null}
      <Outcome result={props.result} refusal={props.refusal} most={props.most} />
      <Button
        label={confirm.label}
        onPress={confirm.onPress}
        busy={confirm.busy}
        busyLabel={tp("prices.busy")}
        disabled={confirm.count === 0 || props.offline}
        {...(waits ? { hint: waits } : {})}
        testID="prices-confirm"
      />
    </Dock>
  );
  return (
    <Screen testID={props.none ? "prices-none" : "prices"} tabbed header={props.header} dock={dock}>
      <Txt variant="title">{tp(props.none || hidden ? "prices.entry" : "prices.title")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="prices" /> : null}
      {hidden ? (
        <FailurePanel tone="stopped" icon="info" title={hidden} testID="prices-hidden">
          {tp("prices.hiddenBody")}
        </FailurePanel>
      ) : null}
      {props.none ? (
        <StatusCard icon="tag" title={tp("prices.emptyTitle")} testID="prices-empty">
          <Txt>{tp("prices.emptyBody")}</Txt>
        </StatusCard>
      ) : null}
      {props.find ? (
        <SearchField
          label={tp("prices.find")}
          value={props.find.value}
          onChange={props.find.onChange}
          maxLength={100}
          testID="prices-find"
        />
      ) : null}
      {lines.length > 0 ? (
        <View style={styles.lines}>
          <Growing total={lines.length} least={lines.findIndex(({ id }) => id === form?.id) + 1}>
            {(shown) =>
              lines
                .slice(0, shown)
                .map((line) => (
                  <Line key={line.id} line={line} form={form?.id === line.id ? form : null} props={props} />
                ))
            }
          </Growing>
        </View>
      ) : props.none ? null : (
        <Txt variant="sub" testID="prices-no-match">
          {tp("prices.noneMatch")}
        </Txt>
      )}
    </Screen>
  );
}

/** The width of a screen, at the text's normal size, whose line open for its price fits two things side by
 * side past the box (40) and the page's edges (32): 390 points do, 320 don't. */
const SIDE_BY_SIDE = 350;

const styles = StyleSheet.create({
  line: { gap: 4, paddingHorizontal: 12, paddingVertical: 8 },
  lines: { gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  words: { flex: 1, gap: 2 },
  way: { alignSelf: "flex-end" },
  dockLine: { textAlign: "center" },
  form: { gap: 12, paddingVertical: 8 },
  choices: { flexDirection: "row", gap: 16 },
  choice: { flex: 1 },
  actions: { flexDirection: "row", alignItems: "center", gap: 12 },
  half: { flex: 1, minWidth: 0 },
  stack: { gap: 8 },
});
