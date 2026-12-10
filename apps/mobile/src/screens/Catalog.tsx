// M07 · Catalogue partagé, in Espace Pro's Offres tab (ux §16: "Search exact reference, assign
// branch items and propose a missing product. Track review."; docs/plans/stage-1-app-pro-catalog-stock.md):
// - F33 · Recherche: the search field for the exact product and pack; each result a card with its
//   product, its brand or grade and pack, the "Marque" and "Conditionnement" rows, the labelled
//   missing-photo state (FQ19: the catalog has no photo), and "Choisir cette référence" for someone
//   who may count the branch's stock; F33's check line, and "Je ne trouve pas mon produit".
// - F15 · Aucun résultat (F50 at 320 points): the panel, and "Je ne trouve pas mon produit".
// - Mes propositions, under the search (built from components): each proposal with its status.
// - F34 · Produit proposé: the category (the contract needs one), the product, the brand if any, the
//   pack in its parts (the contract's), the variant (required, F34's error), the photo card, F34's
//   line, "Enregistrer la proposition" and "Garder le brouillon".
// - F35 · En revue, after the proposal; and the proposal itself ("Voir ma proposition"), with
//   Studio's answer once given: the reference it became or was matched to, or the reason for a
//   refusal (built from components).
// F35's "et compléter les informations demandées" is left out: Studio can't ask a proposal for more
// (FQ33's default), so the line says only what's true (T53).
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { ActionCard, Card, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { Chip } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField, TextField } from "../ui/TextField.tsx";
import { color, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { PhotoCard, type PhotoCardProps } from "./Attachments.tsx";
import { ProStalePanel, type ProStale } from "./Pro.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";

/** A variant as a result card shows it. */
export type ResultItem = {
  id: string;
  product: string;
  /** Its brand or grade, its specs and its pack: "Marque du Marché · sac de 25 kg". */
  line: string;
  /** "Marque" or "Qualité", and its value; none for a variant with neither. */
  brand?: { label: string; value: string } | undefined;
  pack: string;
  /** Already counted at this branch: choosing opens its history. */
  stocked: boolean;
};

/** A proposal as Mes propositions lists it. */
export type ProposalItem = { id: string; product: string; status: string };

export type SearchState =
  | { kind: "short" }
  | { kind: "loading" }
  | { kind: "results"; items: readonly ResultItem[] }
  | { kind: "none" }
  | { kind: "stopped"; stopped: Stopped };

/** The missing-photo state, labelled (FQ19; F33's dashed box). */
function NoPhoto() {
  return (
    <View style={styles.photo} accessible accessibilityLabel={tp("catalog.photoNone")}>
      <Icon name="image" color={color.ink} size={28} />
      <Txt variant="sub" style={styles.photoText}>
        {tp("catalog.photo")}
      </Txt>
    </View>
  );
}

function Result({ item, onChoose }: { item: ResultItem; onChoose?: (() => void) | undefined }) {
  return (
    <Card testID={`catalog-result-${item.id}`}>
      <Txt variant="strong">{item.product}</Txt>
      {item.line ? <Txt variant="sub">{item.line}</Txt> : null}
      <Rows
        bare
        rows={[
          ...(item.brand ? [{ label: item.brand.label, value: item.brand.value }] : []),
          { label: tp("catalog.pack"), value: item.pack },
        ]}
      />
      <NoPhoto />
      {item.stocked ? <Txt variant="sub">{tp("catalog.stocked")}</Txt> : null}
      {onChoose ? (
        <Button
          kind="secondary"
          label={tp("catalog.choose")}
          hint={tp("catalog.chooseOn", { label: [item.product, item.line].filter(Boolean).join(" · ") })}
          onPress={onChoose}
          testID={`catalog-choose-${item.id}`}
        />
      ) : null}
    </Card>
  );
}

export type CatalogSearchProps = {
  header: ReactNode;
  words: string;
  onWords: (words: string) => void;
  state: SearchState;
  /** The person may count the active branch's stock (`adjust_stock`): the results can be chosen. */
  onChoose?: ((id: string) => void) | undefined;
  /** "Je ne trouve pas mon produit", for a role that may propose one (none for a cashier or finance staff). */
  onNotFound?: (() => void) | undefined;
  /** The proposals made from the person's branches; null while read or never read. */
  proposals: readonly ProposalItem[] | null;
  onProposal: (id: string) => void;
  stale?: ProStale | null | undefined;
};

/** F33 · Recherche, F15 · Aucun résultat, and Mes propositions. */
export function CatalogSearch(props: CatalogSearchProps) {
  const { state, onChoose } = props;
  return (
    <Screen testID={`catalog-${state.kind}`} tabbed header={props.header}>
      <Txt variant="title">{tp("catalog.title")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="catalog" /> : null}
      <SearchField
        label={tp("catalog.search")}
        value={props.words}
        onChange={props.onWords}
        maxLength={100}
        testID="catalog-search"
      />
      {state.kind === "short" ? <Txt variant="sub">{tp("catalog.searchHint")}</Txt> : null}
      {state.kind === "loading" ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {state.kind === "stopped" ? <Problems stopped={state.stopped} id="catalog" /> : null}
      {state.kind === "results"
        ? state.items.map((item) => (
            <Result
              key={item.id}
              item={item}
              onChoose={
                onChoose
                  ? () => {
                      onChoose(item.id);
                    }
                  : undefined
              }
            />
          ))
        : null}
      {state.kind === "results" && onChoose ? <Notice>{tp("catalog.check")}</Notice> : null}
      {state.kind === "none" ? (
        <>
          <StatusCard icon="search" title={tp("catalog.noneTitle")} testID="catalog-none-panel">
            <Txt>{tp("catalog.noneBody")}</Txt>
          </StatusCard>
          {props.onNotFound ? (
            <Button
              kind="secondary"
              label={tp("catalog.notFound")}
              onPress={props.onNotFound}
              testID="catalog-not-found"
            />
          ) : null}
        </>
      ) : props.onNotFound ? (
        <Link label={tp("catalog.notFound")} onPress={props.onNotFound} chevron testID="catalog-not-found" />
      ) : null}
      {props.proposals && props.proposals.length > 0 ? (
        <>
          <Txt variant="section">{tp("catalog.mine")}</Txt>
          {props.proposals.map((proposal) => (
            <ActionCard
              key={proposal.id}
              title={proposal.product}
              line={proposal.status}
              onPress={() => {
                props.onProposal(proposal.id);
              }}
              testID={`catalog-proposal-${proposal.id}`}
            />
          ))}
        </>
      ) : null}
    </Screen>
  );
}

/** The units a pack's amount can be in (the contract's). */
export const SIZE_UNITS = ["g", "kg", "ml", "l"] as const;
export type SizeUnit = (typeof SIZE_UNITS)[number];

export type ProposalFields = {
  category: string | null;
  product: string;
  brand: string;
  container: string;
  size: string;
  unit: SizeUnit | null;
  count: string;
  variant: string;
};

export type ProposalErrors = Partial<Record<keyof ProposalFields, string>>;

export type ProposalFormProps = {
  header: ReactNode;
  /** The catalog's categories; null while they're read. */
  categories: readonly { id: string; name: string }[] | null;
  fields: ProposalFields;
  onField: <K extends keyof ProposalFields>(field: K, value: ProposalFields[K]) => void;
  errors: ProposalErrors;
  /** The product's photo card; null for a role the server won't take a photo from (only the owner
   * and a role that manages branches may send one). */
  photo: Omit<PhotoCardProps, "testID" | "of"> | null;
  busy?: boolean | undefined;
  /** A try nobody knows the end of: the form holds what it sent, for "Réessayer" to send it again. */
  locked?: boolean | undefined;
  offline?: boolean | undefined;
  stopped?: Stopped | null | undefined;
  refusal?: string | undefined;
  onSend: () => void;
  onKeep: () => void;
};

const FIELD_ORDER: readonly (keyof ProposalFields)[] = [
  "category",
  "product",
  "brand",
  "container",
  "size",
  "unit",
  "count",
  "variant",
];

/** F34 · Produit proposé. */
export function ProposalForm(props: ProposalFormProps) {
  const { fields, errors, onField } = props;
  const first = FIELD_ORDER.find((field) => errors[field] !== undefined);
  const text = (field: "product" | "brand" | "container" | "size" | "count" | "variant") => ({
    value: fields[field],
    onChange: (value: string) => {
      onField(field, value);
    },
    error: errors[field],
    focusOnError: first === field,
    editable: !props.busy && !props.locked,
    testID: `propose-${field}`,
  });
  return (
    <Screen
      testID="propose"
      tabbed
      header={props.header}
      dock={
        <>
          <Button
            label={tp("catalog.send")}
            onPress={props.onSend}
            busy={Boolean(props.busy)}
            busyLabel={tp("catalog.busy")}
            disabled={Boolean(props.offline)}
            testID="propose-send"
          />
          <Button
            kind="text"
            label={tp("catalog.keep")}
            onPress={props.onKeep}
            disabled={Boolean(props.busy) || Boolean(props.locked)}
            testID="propose-keep"
          />
        </>
      }
    >
      <Txt variant="title">{tp("catalog.proposeTitle")}</Txt>
      <View style={styles.stack}>
        <Txt variant="strong">{tp("catalog.category")}</Txt>
        {props.categories ? (
          <View style={styles.chips}>
            {props.categories.map((category) => (
              <Chip
                key={category.id}
                label={category.name}
                checked={fields.category === category.id}
                onPress={() => {
                  onField("category", category.id);
                }}
                disabled={Boolean(props.busy) || Boolean(props.locked)}
                testID={`propose-category-${category.id}`}
              />
            ))}
          </View>
        ) : (
          <Txt variant="sub">{tp("loading")}</Txt>
        )}
        {errors.category ? (
          <Txt variant="sub" tone="critical" testID="propose-category-error">
            {errors.category}
          </Txt>
        ) : null}
      </View>
      <TextField label={tp("catalog.product")} maxLength={80} {...text("product")} />
      <TextField label={tp("catalog.brand")} hint={tp("catalog.brandHint")} maxLength={60} {...text("brand")} />
      <Txt variant="section">{tp("catalog.pack")}</Txt>
      <TextField
        label={tp("catalog.container")}
        hint={tp("catalog.containerHint")}
        maxLength={40}
        autoCapitalize="none"
        {...text("container")}
      />
      <TextField
        label={tp("catalog.size")}
        hint={tp("catalog.sizeHint")}
        keyboardType="decimal-pad"
        maxLength={9}
        {...text("size")}
      />
      <View style={styles.stack}>
        <Txt variant="strong">{tp("catalog.unit")}</Txt>
        <View style={styles.chips}>
          {SIZE_UNITS.map((unit) => (
            <Chip
              key={unit}
              label={unit}
              spoken={tp(`catalog.unitSpoken.${unit}`)}
              checked={fields.unit === unit}
              onPress={() => {
                onField("unit", fields.unit === unit ? null : unit);
              }}
              disabled={Boolean(props.busy) || Boolean(props.locked)}
              testID={`propose-unit-${unit}`}
            />
          ))}
        </View>
        {errors.unit ? (
          <Txt variant="sub" tone="critical" testID="propose-unit-error">
            {errors.unit}
          </Txt>
        ) : null}
      </View>
      <TextField label={tp("catalog.count")} keyboardType="number-pad" maxLength={4} {...text("count")} />
      <TextField
        label={tp("catalog.variant")}
        placeholder={tp("catalog.variantPlaceholder")}
        hint={tp("catalog.variantHint")}
        maxLength={80}
        autoCapitalize="sentences"
        {...text("variant")}
      />
      {props.photo ? (
        <PhotoCard
          {...props.photo}
          disabled={props.photo.disabled === true || Boolean(props.locked)}
          of="product"
          testID="propose-photo"
        />
      ) : null}
      <Txt variant="sub">{tp("catalog.review")}</Txt>
      <Problems stopped={props.stopped} refusal={props.refusal} id="propose" />
      <Offline offline={props.offline} />
    </Screen>
  );
}

/** A proposal's summary, as F35's card shows it: the product, its line, the branch and the status. */
export type ProposalSummary = {
  product: string;
  line: string;
  branch: string;
  status: string;
};

function SummaryCard({ summary, rows = [] }: { summary: ProposalSummary; rows?: { label: string; value: string }[] }) {
  return (
    <Card testID="proposal-summary">
      <Txt variant="strong">{summary.product}</Txt>
      {summary.line ? <Txt variant="sub">{summary.line}</Txt> : null}
      <Rows
        bare
        rows={[
          ...rows,
          { label: tp("catalog.branch"), value: summary.branch },
          { label: tp("catalog.statusLabel"), value: summary.status, testID: "proposal-status" },
        ]}
      />
    </Card>
  );
}

/** A time in branch time, and what a screen reader says for it (T4). */
function when(at: string, now: string) {
  return { text: formatDateTime(new Date(at), { now: new Date(now) }), spoken: formatFullDateTime(new Date(at)) };
}

export type ProposalSentProps = {
  header: ReactNode;
  summary: ProposalSummary;
  sentAt: string;
  now: string;
  onSee: () => void;
};

/** F35 · En revue. */
export function ProposalSent({ header, summary, sentAt, now, onSee }: ProposalSentProps) {
  const at = when(sentAt, now);
  return (
    <Screen testID="proposal-sent" tabbed header={header}>
      <Txt variant="title">{tp("catalog.sentTitle")}</Txt>
      <StatusCard icon="clock" title={tp("catalog.sentStatus")}>
        <Txt>{tp("catalog.sentBody")}</Txt>
        <Txt variant="sub" accessibilityLabel={tp("catalog.sentAt", { when: at.spoken })}>
          {tp("catalog.sentAt", { when: at.text })}
        </Txt>
      </StatusCard>
      <SummaryCard summary={summary} />
      <Txt>{tp("catalog.follow")}</Txt>
      <Link label={tp("catalog.see")} onPress={onSee} chevron testID="proposal-see" />
    </Screen>
  );
}

export type ProposalViewProps = {
  header: ReactNode;
  summary: ProposalSummary;
  /** The category, the brand, the pack and the variant, as proposed. */
  rows: { label: string; value: string }[];
  sentAt: string;
  decidedAt?: string | undefined;
  now: string;
  /** The reference it became or was matched to. */
  reference?: string | undefined;
  /** Studio's reason, with a refusal only. */
  reason?: string | undefined;
  stale?: ProStale | null | undefined;
  onBack: () => void;
};

/** The proposal as made, and Studio's answer once given (built from components). */
export function ProposalView(props: ProposalViewProps) {
  const sent = when(props.sentAt, props.now);
  const decided = props.decidedAt ? when(props.decidedAt, props.now) : null;
  return (
    <Screen
      testID="proposal-view"
      tabbed
      header={props.header}
      dock={<Button kind="secondary" label={tp("catalog.back")} onPress={props.onBack} testID="proposal-back" />}
    >
      <Txt variant="title">{tp("catalog.viewTitle")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="proposal" /> : null}
      <SummaryCard summary={props.summary} rows={props.rows} />
      {props.reference ? (
        <Rows rows={[{ label: tp("catalog.reference"), value: props.reference, testID: "proposal-reference" }]} />
      ) : null}
      {props.reason ? (
        <Rows rows={[{ label: tp("catalog.reason"), value: props.reason, testID: "proposal-reason" }]} />
      ) : null}
      <Txt variant="sub" accessibilityLabel={tp("catalog.sentAt", { when: sent.spoken })}>
        {tp("catalog.sentAt", { when: sent.text })}
      </Txt>
      {decided ? (
        <Txt variant="sub" accessibilityLabel={tp("catalog.decidedAt", { when: decided.spoken })}>
          {tp("catalog.decidedAt", { when: decided.text })}
        </Txt>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: {
    aspectRatio: 4 / 3,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.control,
    borderRadius: radius.control,
    backgroundColor: color.cream,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 6,
  },
  photoText: { textAlign: "center" },
});
