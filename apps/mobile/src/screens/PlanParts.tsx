// What the Plans d'offre screens are made of, from the founder's mockups of 29 December 2026 (ADR-086;
// docs/plans/stage-6-app-redesign.md; design/reference/screens/founder-plans-d-offre/): one price on its ground, how many
// have paid with a bar, the steps down to the best price, a product's line, and the head of a page that says one thing.
// Every word comes from src/plans/planWords.ts and joinWords.ts.
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { tb } from "../copy/index.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { priceSpoken, type MovedView, type PriceView, type ProgressView, type TierView } from "../plans/planWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { StatusCard, useStacked } from "../ui/Card.tsx";
import { FillBar, Gently } from "../ui/Gently.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { color, ground, hairline, radius, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, entryPhotoSpoken } from "./Find.tsx";

/** What counts most on a page, on its ground. */
export const Panel = ({ children, testID }: { children: ReactNode; testID?: string }) => (
  <View style={styles.panel} testID={testID}>
    {children}
  </View>
);

/** « La boutique a changé d’adresse »: the new one, then the one they joined at (FQ176). */
export const Moved = ({ moved }: { moved: MovedView }) => (
  <StatusCard icon="pin" title={moved.title} testID="plan-moved">
    {moved.lines.map((line, index) => (
      <Txt key={line} variant={index === 0 ? "body" : "sub"}>
        {line}
      </Txt>
    ))}
  </StatusCard>
);

/** « Peut encore baisser à 12 500 F », its amount in forest. */
export const Lower = ({ lower }: { lower: NonNullable<PriceView["lower"]> }) => (
  <Txt>
    {tb("plan.lower")}{" "}
    <Txt variant="strong" tone="forest">
      {lower.text}
    </Txt>
    <Room />
  </Txt>
);

/** « Prix de départ : 14 000 F », the amount alone crossed out: its name says what it is, never the line through it
 * (T49). */
const Start = ({ start }: { start: Said }) => (
  <Txt variant="sub">
    {tb("plan.start")}{" "}
    <Txt variant="sub" style={styles.crossed} testID="plan-start">
      {start.text}
    </Txt>
    <Room />
  </Txt>
);

/** The amount, large, and what it is beside it: « 14 000 F dès 3 acheteurs ». */
const Amount = ({ price, large }: { price: PriceView; large: boolean }) => (
  <View style={styles.amount}>
    <Gently of={price.amount.text}>
      <Txt variant={large ? "price" : "amount"}>
        {price.amount.text}
        <Room />
      </Txt>
    </Gently>
    {price.beside === null ? null : (
      <Txt style={styles.beside}>
        {price.beside}
        <Room />
      </Txt>
    )}
  </View>
);

/** The page's one price: what it started from, the amount, and how low it can still go. */
export function PagePrice({ price, children }: { price: PriceView; children?: ReactNode }) {
  const stacked = useStacked();
  return (
    <View style={[styles.panel, styles.marked]} testID="plan-price">
      <View style={styles.mark} />
      <View style={styles.priceWords}>
        <View accessible accessibilityLabel={priceSpoken(price)} style={styles.lines}>
          {price.start ? <Start start={price.start} /> : null}
          {price.beside === null ? <Txt>{price.label}</Txt> : null}
          <Amount price={price} large={!stacked} />
          {price.lower ? <Lower lower={price.lower} /> : null}
        </View>
        {children}
      </View>
    </View>
  );
}

/** The same on a card. */
export const CardPrice = ({ price }: { price: PriceView }) => (
  <View style={styles.panel}>
    <PriceNow price={price} />
    {price.lower ? <Lower lower={price.lower} /> : null}
    {price.apart ? <Txt variant="sub">{price.apart}</Txt> : null}
  </View>
);

/** What it started from and the price now: on Accueil, `large`, the amount leads its card. */
export const PriceNow = ({ price, large = false }: { price: PriceView; large?: boolean }) => (
  <>
    {price.start ? <Start start={price.start} /> : null}
    <Amount price={price} large={large} />
  </>
);

/** « 5 sur 10 pièces réservées », and its bar. `inCard`: a card is read as one, its count with the rest. */
export function Progress({
  progress,
  next,
  inCard = false,
}: {
  progress: ProgressView;
  next?: Said | null;
  inCard?: boolean;
}) {
  return (
    <View
      style={styles.progress}
      {...(inCard
        ? {}
        : { accessible: true, accessibilityLabel: [progress.spoken, next?.spoken].filter(Boolean).join(". ") })}
      testID="plan-count"
    >
      <Txt>
        <Txt variant="strong">{progress.count}</Txt> {progress.what}
        <Room />
      </Txt>
      <FillBar share={progress.share} />
      {next ? <Txt variant="sub">{next.text}</Txt> : null}
    </View>
  );
}

/** « Plus on en réserve, moins on paie »: each step of a plan that succeeds, the best one on sunshine. */
export function Steps({
  tiers,
  title = tb("plan.tiersTitle"),
}: {
  tiers: readonly TierView[];
  /** Its shop's own words, on its page (M14). */
  title?: string;
}) {
  const stacked = useStacked();
  return (
    <View style={styles.block}>
      <Txt variant="section" accessibilityRole="header">
        {title}
      </Txt>
      <View style={styles.steps} testID="plan-tiers">
        {tiers.map((tier, index) => (
          <View
            key={tier.id}
            accessible
            accessibilityLabel={tier.spoken}
            style={[
              stacked ? styles.stepStacked : styles.step,
              index > 0 && styles.stepRule,
              tier.current && styles.stepNow,
              tier.best && styles.stepBest,
            ]}
            testID={`plan-tier-${tier.id}`}
          >
            <View style={stacked ? undefined : styles.fill}>
              <Txt variant={tier.best || tier.current ? "strong" : "body"}>
                {tier.pieces}
                <Room />
              </Txt>
              {tier.mark ? <Txt variant="sub">{tier.mark}</Txt> : null}
            </View>
            <Txt variant="strong" tone={tier.best ? "forest" : "ink"}>
              {tier.amount}
              <Room />
            </Txt>
          </View>
        ))}
      </View>
    </View>
  );
}

/** A pictogram and its words: a date, a place, what comes back. */
export function Fact({
  icon,
  said,
  tone,
  testID,
}: {
  icon: IconName;
  said: Said;
  tone?: "sub" | undefined;
  testID?: string;
}) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} color={color.forest} size={20} />
      <Txt variant={tone ?? "body"} style={styles.factWords} accessibilityLabel={said.spoken} testID={testID}>
        {said.text}
        <Room />
      </Txt>
    </View>
  );
}

/** What it's about, on one line: its photo, its name, its shop. With `onPress`, the way to the plan. */
export function ProductRow({
  entry,
  exact,
  shop,
  onPress,
  testID,
}: {
  entry: BuyerEntry;
  exact: string;
  shop: string;
  onPress?: (() => void) | undefined;
  testID?: string;
}) {
  const stacked = useStacked();
  const words = (
    <>
      {stacked ? null : <EntryPhoto entry={entry} size="row" />}
      <View style={styles.fill}>
        <Txt variant="strong">
          {entry.title}
          <Room />
        </Txt>
        {exact ? <Txt variant="sub">{exact}</Txt> : null}
        <Txt variant="sub">{shop}</Txt>
      </View>
      {onPress ? <Icon name="forward" color={color.forest} /> : null}
    </>
  );
  return onPress ? (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={[tb("plan.open"), entry.title, exact, shop, entryPhotoSpoken(entry)]
        .filter(Boolean)
        .join(". ")}
      style={({ pressed }) => [styles.product, pressed && styles.pressed]}
      testID={testID}
    >
      {words}
    </Pressable>
  ) : (
    <View style={styles.product} testID={testID}>
      {words}
    </View>
  );
}

/** The head of a page that says one thing: its pictogram in a disc, a title, a line. */
export function StateHead({
  icon,
  title,
  line,
  plain = false,
  testID,
}: {
  icon: IconName;
  title: string;
  line: string | null;
  /** A reservation's: never the sunshine, which is a Plan d'offre's (T49). */
  plain?: boolean;
  testID?: string;
}) {
  return (
    <View style={styles.state} testID={testID}>
      <View style={[styles.disc, { backgroundColor: icon === "check" || plain ? ground.panel : color.sunshineSoft }]}>
        <Icon name={icon} color={color.forest} size={44} />
      </View>
      <Txt variant="title" style={styles.centred}>
        {title}
        <Room />
      </Txt>
      {line ? <Txt style={styles.centred}>{line}</Txt> : null}
    </View>
  );
}

/** « Montant à rembourser · 2 500 F CFA »: a name and what it is, a rule under each. */
export function MoneyRow({
  label,
  spoken,
  children,
  testID,
}: {
  label: string;
  spoken: string;
  children: ReactNode;
  testID?: string;
}) {
  const stacked = useStacked();
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${spoken}`}
      style={[styles.money, stacked ? styles.moneyStacked : styles.moneyRow]}
      testID={testID}
    >
      <Txt style={stacked ? undefined : styles.fill}>{label}</Txt>
      {children}
    </View>
  );
}

/** An amount at the end of its row. */
export const RowAmount = ({ amount }: { amount: Said }) => (
  <Txt variant="strong">
    {amount.text}
    <Room />
  </Txt>
);

/** One word on its state: « En cours ». */
export const Pill = ({ label }: { label: string }) => (
  <View style={styles.pill}>
    <Txt variant="strong" tone="forest">
      {label}
      <Room />
    </Txt>
  </View>
);

const styles = StyleSheet.create({
  lines: { gap: 2 },
  block: { gap: 10 },
  fill: { flex: 1 },
  centred: { textAlign: "center" },
  pressed: { opacity: 0.7 },
  panel: { backgroundColor: ground.panel, borderRadius: radius.control, padding: 14, gap: 4 },
  marked: { flexDirection: "row", gap: 14 },
  // The mockups' bar beside the price: sunshine marks the opportunity, and no price stands on it.
  mark: { width: 5, borderRadius: 3, backgroundColor: color.sunshine },
  priceWords: { flex: 1, gap: 8 },
  crossed: { textDecorationLine: "line-through" },
  amount: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 12 },
  beside: { flexShrink: 1 },
  progress: { gap: 6 },
  steps: { borderWidth: 1, borderColor: hairline.card, borderRadius: radius.control, overflow: "hidden" },
  step: {
    minHeight: touch,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  stepStacked: { minHeight: touch, gap: 2, paddingHorizontal: 14, paddingVertical: 8 },
  stepRule: { borderTopWidth: 1, borderTopColor: hairline.row },
  stepNow: { backgroundColor: ground.panel },
  stepBest: { backgroundColor: color.sunshineSoft },
  fact: { flexDirection: "row", alignItems: "center", gap: 8 },
  factWords: { flexShrink: 1 },
  product: {
    minHeight: touch,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  state: { alignItems: "center", gap: 8, paddingVertical: 12 },
  disc: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  money: { minHeight: touch, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: hairline.row },
  moneyRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  moneyStacked: { gap: 2, alignItems: "flex-start" },
  pill: { backgroundColor: ground.panel, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 4 },
});
