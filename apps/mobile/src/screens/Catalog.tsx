// M07 · Catalogue partagé, opened from the stock in Espace Pro's Boutique tab, or from M06 / Aucune
// offre in Offres (ux §16: "Search exact reference, assign branch items and propose a missing product.
// Track review."; docs/plans/stage-1-app-pro-catalog-stock.md; docs/plans/stage-2a-app-frames.md):
// - F23 of handoff 4's part 6 (after F33 of handoff 1) · the search field for the exact product and
//   pack, its label over it and its hint under; each result a card headed by its product with its brand
//   or grade, what tells it apart and its pack, beside the labelled missing-photo state (FQ19: this
//   search's variants carry no photo), then the "Marque" and "Conditionnement" rows, and "Choisir
//   cette référence" for someone who may count the branch's stock; F33's check line, and "Je ne trouve
//   pas mon produit".
// - F15 · Aucun résultat (F50 at 320 points): the panel, and "Je ne trouve pas mon produit".
// - Mes propositions, under the search: each proposal a card with its status and its way in.
// Stage 1's F34 and F35 (a product proposed, and its review) gave way to Mes produits' F12 to F15 in
// slice 3b (src/screens/Proposals.tsx).
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { tp } from "../copy/index.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, Notice, Rows, StatusCard } from "../ui/Card.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { Txt } from "../ui/Txt.tsx";
import { ProStalePanel, RoleLine, type ProStale } from "./Pro.tsx";
import { CardHead } from "./Products.tsx";
import { Problems, type Stopped } from "./Register.tsx";

/** A variant as a result card shows it. */
export type ResultItem = {
  id: string;
  /** Its product with its brand or grade: "Riz parfumé · Marque du Marché". */
  title: string;
  /** What tells it apart, then its pack: "Grain long · sac de 25 kg". */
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

function Result({ item, onChoose }: { item: ResultItem; onChoose?: (() => void) | undefined }) {
  const label = [item.title, item.line].filter(Boolean).join(" · ");
  return (
    <Card testID={`catalog-result-${item.id}`}>
      <CardHead
        card={{ id: item.id, title: item.title, line: item.line, named: label, photo: null, photoKind: "exact" }}
      />
      <Rows
        bare
        rows={[
          ...(item.brand ? [{ label: item.brand.label, value: item.brand.value }] : []),
          { label: tp("catalog.pack"), value: item.pack },
        ]}
      />
      {item.stocked ? <Txt variant="sub">{tp("catalog.stocked")}</Txt> : null}
      {onChoose ? (
        <Button
          kind="secondary"
          label={tp("catalog.choose")}
          hint={tp("catalog.chooseOn", { label })}
          onPress={onChoose}
          testID={`catalog-choose-${item.id}`}
        />
      ) : null}
    </Card>
  );
}

export type CatalogSearchProps = {
  header: ReactNode;
  /** The person's roles at the branch ("Responsable"). */
  role?: string | undefined;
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

/** F23 · Catalogue partagé, F15 · Aucun résultat, and Mes propositions. */
export function CatalogSearch(props: CatalogSearchProps) {
  const { state, onChoose } = props;
  return (
    <Screen testID={`catalog-${state.kind}`} tabbed header={props.header}>
      <RoleLine role={props.role} />
      <Txt variant="title">{tp("catalog.title")}</Txt>
      {props.stale ? <ProStalePanel stale={props.stale} id="catalog" /> : null}
      <TextField
        label={tp("catalog.field")}
        placeholder={tp("catalog.search")}
        hint={tp("catalog.searchHint")}
        value={props.words}
        onChange={props.onWords}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        maxLength={100}
        testID="catalog-search"
      />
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
        <Button kind="text" label={tp("catalog.notFound")} onPress={props.onNotFound} testID="catalog-not-found" />
      ) : null}
      {props.proposals && props.proposals.length > 0 ? (
        <>
          <Txt variant="section">{tp("catalog.mine")}</Txt>
          {props.proposals.map((proposal) => (
            <Card key={proposal.id} testID={`catalog-proposal-${proposal.id}`}>
              <Txt variant="strong">{proposal.product}</Txt>
              <View style={styles.badges}>
                <Badge label={proposal.status} testID={`catalog-proposal-status-${proposal.id}`} />
              </View>
              <Button
                kind="text"
                label={tp("catalog.see")}
                spoken={tp("catalog.seeOn", { product: proposal.product })}
                onPress={() => {
                  props.onProposal(proposal.id);
                }}
                testID={`catalog-proposal-see-${proposal.id}`}
              />
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
