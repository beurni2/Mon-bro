// M06's guided offer (Stage 2A slice 6; ai §3, §7.2, §12.2; T8, T22, T67, T69;
// docs/plans/stage-2a-app-offer-guidance.md), from handoff 4's part 1 (F26 to F29, F34; checked
// against them by `app/st2a-frames-pro`):
// - M06 / Décrire l'offre (`OfferDescribe`, F26): the request's card, « Votre description de
//   l'offre », « Préremplir mon offre » and « Remplir le formulaire »;
// - each value the session proposes, in its field's place on the form (`ProposalCard`, F27): its
//   field, its value, where it came from, « À confirmer » dashed or « Confirmé » solid, « Confirmer »
//   (« Confirmé », held, once it is), « Modifier » and « Retirer »;
// - M06 / Explication (`OfferExplain`, F28): one of the lead's requirements, in the app's words.
// Nothing here draws a word the session wrote: only values the form takes and the lead's own terms,
// through the app's strings (T67). The flow (src/pro/OffersFlow.tsx) holds every piece of state.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { MOST_MESSAGE } from "../api/guidance.ts";
import { tp } from "../copy/index.ts";
import type { DescribeLine } from "../pro/offerGuide.ts";
import type { ExplainView, ProposalView } from "../pro/offerGuided.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Rows } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import type { Said } from "./Leads.tsx";
import { Dock, RoleLine } from "./Pro.tsx";
import { CardHead } from "./Products.tsx";
import { Offline } from "./Register.tsx";

/** F26's card of the request: its reference, the product with its condition and quantity, and what
 * the buyer requires (never the budget or the buyer, T8). */
export type DescribeCard = { reference: Said; product: string; required: string | null };

export type DescribeProps = {
  header: ReactNode;
  role?: string | undefined;
  place: string;
  card: DescribeCard;
  words: string;
  onWords: (words: string) => void;
  busy: boolean;
  line: DescribeLine | null;
  /** RATE_LIMITED's words, in vous (`tooManyPro`). */
  limited?: string | undefined;
  onPrefill: () => void;
  onManual: () => void;
  offline: boolean;
};

/** M06 / Décrire l'offre (F26). */
export function OfferDescribe(props: DescribeProps) {
  const { card, line } = props;
  const lost =
    line?.kind === "lost"
      ? line.offline
        ? tp("offers.guide.lostOffline")
        : tp("offers.guide.lost")
      : line?.kind === "limited"
        ? props.limited
        : undefined;
  return (
    <Screen
      testID="offer-describe"
      tabbed
      header={props.header}
      dock={
        <Dock place={props.place}>
          <Button
            label={tp("offers.guide.prefill")}
            busy={props.busy}
            disabled={props.words.trim() === "" || props.offline}
            onPress={props.onPrefill}
            testID="offer-guide-prefill"
          />
          <Button kind="text" label={tp("offers.guide.manual")} onPress={props.onManual} testID="offer-guide-manual" />
        </Dock>
      }
    >
      <RoleLine role={props.role} />
      <Txt variant="title" accessibilityRole="header">
        {tp("offers.guide.describeTitle")}
      </Txt>
      <Card testID="offer-guide-lead">
        <Txt variant="strong" accessibilityLabel={card.reference.spoken}>
          {card.reference.text}
        </Txt>
        <Txt>{card.product}</Txt>
        {card.required ? <Txt variant="sub">{card.required}</Txt> : null}
      </Card>
      <TextField
        label={tp("offers.guide.field")}
        value={props.words}
        onChange={props.onWords}
        multiline
        maxLength={MOST_MESSAGE}
        autoCapitalize="sentences"
        returnKeyType="default"
        hint={tp("offers.guide.hint")}
        testID="offer-guide-words"
      />
      {props.busy ? (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="offer-guide-reading">
          {tp("offers.guide.reading")}
        </Txt>
      ) : null}
      {lost ? (
        <Txt tone="critical" accessibilityLiveRegion="polite" testID="offer-guide-line">
          {lost}
        </Txt>
      ) : null}
      <Offline offline={props.offline} />
    </Screen>
  );
}

/** One value the session proposes, in its field's place (F27). */
export function ProposalCard({
  view,
  onConfirm,
  onModify,
  onRemove,
}: {
  view: ProposalView;
  onConfirm: () => void;
  onModify: () => void;
  onRemove: () => void;
}) {
  const id = view.field;
  const named = `${view.title}, ${view.match ? view.match.named : view.value}`;
  return (
    <Card testID={`offer-proposal-${id}`}>
      <Txt variant="strong" accessibilityRole="header">
        {view.title}
      </Txt>
      {view.match ? <CardHead card={view.match} /> : null}
      <Txt variant={view.match ? "sub" : "section"} testID={`offer-proposal-value-${id}`}>
        {view.value}
      </Txt>
      <Txt variant="sub">{view.origin}</Txt>
      <View style={styles.mark} testID={`offer-proposal-mark-${id}`}>
        {view.confirmed ? <Icon name="check" color={color.forest} size={18} /> : null}
        {/* Dashed while it waits, solid once confirmed (part 1's F27, as B05's F03). */}
        <Badge
          label={view.confirmed ? tp("offers.guide.confirmed") : tp("offers.guide.pending")}
          dashed={!view.confirmed}
          testID={`offer-proposal-tag-${id}`}
        />
      </View>
      {/* Once confirmed, the button says so where the press left the focus (F27's « ✓ Confirmé »). */}
      <Button
        kind="secondary"
        icon="check"
        label={view.confirmed ? tp("offers.guide.confirmed") : tp("offers.guide.confirm")}
        spoken={
          view.confirmed
            ? `${tp("offers.guide.confirmed")}, ${named}`
            : tp("offers.guide.confirmSpoken", { value: named })
        }
        disabled={view.confirmed}
        onPress={onConfirm}
        testID={`offer-proposal-confirm-${id}`}
      />
      <View style={styles.pair}>
        <View style={styles.grow}>
          <Button
            kind="text"
            label={tp("offers.guide.modify")}
            spoken={tp("offers.guide.modifySpoken", { value: named })}
            onPress={onModify}
            testID={`offer-proposal-modify-${id}`}
          />
        </View>
        <View style={styles.grow}>
          <Button
            kind="text"
            label={tp("offers.guide.remove")}
            spoken={tp("offers.guide.removeSpoken", { value: named })}
            onPress={onRemove}
            testID={`offer-proposal-remove-${id}`}
          />
        </View>
      </View>
    </Card>
  );
}

/** M06 / Explication (F28): the requirement, its value, what it means for the offer. */
export function OfferExplain({
  header,
  role,
  place,
  view,
  onBack,
  offline,
}: {
  header: ReactNode;
  role?: string | undefined;
  place: string;
  view: ExplainView;
  onBack: () => void;
  offline: boolean;
}) {
  return (
    <Screen
      testID="offer-explain"
      tabbed
      header={header}
      dock={
        <Dock place={place}>
          <Button label={tp("offers.guide.back")} onPress={onBack} testID="offer-explain-back" />
        </Dock>
      }
    >
      <RoleLine role={role} />
      <Txt variant="title" accessibilityRole="header">
        {view.title}
      </Txt>
      <Card testID="offer-explain-card">
        <Txt variant="section">{view.title}</Txt>
        <Rows bare rows={[{ label: tp("offers.guide.asked"), value: view.value, testID: "offer-explain-value" }]} />
        <Txt>{view.meaning}</Txt>
      </Card>
      <Txt variant="sub" accessibilityLabel={view.of.spoken} testID="offer-explain-of">
        {view.of.text}
      </Txt>
      <Offline offline={offline} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  mark: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  pair: { flexDirection: "row", gap: 8 },
  grow: { flex: 1 },
});
