// M07 · Catalogue partagé, in Espace Pro's Offres tab (ux §16: "Search exact reference, assign
// branch items and propose a missing product. Track review."; docs/plans/stage-1-app-pro-catalog-stock.md):
// - F33 · Recherche: the search field for the exact product and pack; each result a card with its
//   product, its brand or grade and pack, the "Marque" and "Conditionnement" rows, the labelled
//   missing-photo state (FQ19: the catalog has no photo), and "Choisir cette référence" for someone
//   who may count the branch's stock; F33's check line, and "Je ne trouve pas mon produit".
// - F15 · Aucun résultat (F50 at 320 points): the panel, and "Je ne trouve pas mon produit".
// - Mes propositions, under the search (built from components): each proposal with its status.
// Stage 1's F34 and F35 (a product proposed, and its review) gave way to Mes produits' F12 to F15 in
// slice 3b (src/screens/Proposals.tsx).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { ActionCard, Card, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField } from "../ui/TextField.tsx";
import { color, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { ProStalePanel, type ProStale } from "./Pro.tsx";
import { Problems, type Stopped } from "./Register.tsx";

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
