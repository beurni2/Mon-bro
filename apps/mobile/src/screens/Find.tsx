// B05 · Trouve-moi ça, choosing the product (ux §04; ai §7.1, §7.3; cat §2.2;
// docs/plans/stage-2-app-requests.md, part 4a), as handoff 3's part 1 draws it:
// - F02 · Résultats: "Ta recherche" with the buyer's words, Mes zones under it, then "Choisis ton
//   produit": each family with its labelled photo or placeholder (T71), "Toutes marques", for a
//   signed-in buyer the honest count of branches in Mes zones that registered a matching product
//   (ai §7.3, T73) and "Voir la famille et ses modèles"; then "Modèles du catalogue", each model with
//   its photo, its brand and card attributes, its own count and "Choisir ce modèle"; the note that
//   counts don't add up. A guest sees no count: the count is a signed-in read of Mes zones.
// - F03 · Modèle à préciser: "Un modèle précis ou toutes marques ?", the family's models side by
//   side (one under the other when the text is large for the screen), then the family with what it
//   fixes ("Obligatoire" for a feature every model has) and "Garder toutes les marques".
// - F04 · Aucun résultat: "Aucun produit trouvé" and "Garder mon brouillon". F04's privacy card and
//   "Proposer ce produit" wait for part 4d, which lets a buyer suggest the product: until then they'd
//   promise what nothing offers.
// - F05 · Brouillon hors ligne: the words kept on the phone with the time they were kept, nothing
//   sent, and "Réessayer".
// Built from components: the search being read, and a search that failed. Results are catalog
// entries alone, never a quote, a plan, a shop or a price (T66, FQ52). The flow
// (src/requests/FindFlow.tsx) holds every piece of state; these screens only draw it.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { Image, StyleSheet, View } from "react-native";

import type { BuyerAttribute, BuyerEntry, BuyerFamily } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { MOST_WORDS } from "../requests/draft.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField } from "../ui/TextField.tsx";
import { color, hairline, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";

/** What stopped the search: the phone offline (its words kept, F05), or the service. */
export type FindStopped = { kind: "offline"; keptAt: string } | { kind: "failed" };

/** A photo's kind as its badge says it: a family's stands for every model, a model's is the
 * product itself (cat §4). Without a photo, the placeholder says which it would be. */
const photoKind = (entry: BuyerEntry) => entry.image?.kind ?? (entry.kind === "family" ? "representative" : "exact");

/** The entry's catalog photo with its label, or the labelled placeholder (FQ56): `small` beside a
 * family's title, `wide` across a model's card. */
export function EntryPhoto({ entry, size }: { entry: BuyerEntry; size: "small" | "wide" }) {
  const kind = tb(`find.photoKind.${photoKind(entry)}`);
  const box = [styles.photo, size === "wide" ? styles.photoWide : styles.photoSmall];
  if (entry.image)
    return (
      <View style={box} testID={`find-photo-${entry.id}`}>
        <Image
          source={{ uri: entry.image.url }}
          resizeMode="contain"
          style={size === "wide" ? styles.imageWide : styles.imageSmall}
          accessible
          accessibilityLabel={tb("find.photoSpokenOf", { alt: entry.image.alt, kind })}
        />
        <Badge label={kind} />
      </View>
    );
  return (
    <View
      style={[box, styles.dashed]}
      accessible
      accessibilityLabel={tb("find.photoNoneSpoken", { kind })}
      testID={`find-photo-${entry.id}`}
    >
      <Icon name="image" color={color.ink} size={24} />
      <Txt variant="fine" tone="ink" style={styles.centred}>
        {tb("find.photo")}
      </Txt>
      <Badge label={kind} />
      <Txt variant="fine" style={styles.centred}>
        {tb("find.photoNone")}
      </Txt>
    </View>
  );
}

/** A family's head: its badge, title and "Toutes marques" beside its photo, or above it when the
 * text is large for the screen. */
function FamilyHead({ family }: { family: BuyerEntry }) {
  const stacked = useStacked();
  return (
    <View style={stacked ? styles.stack : styles.headRow}>
      <View style={[styles.stack, !stacked && styles.grow]}>
        <View style={styles.badges}>
          <Badge label={tb("find.family")} />
        </View>
        <Txt variant="section">{family.title}</Txt>
        <Txt variant="sub">{tb("find.allBrands")}</Txt>
      </View>
      <EntryPhoto entry={family} size={stacked ? "wide" : "small"} />
    </View>
  );
}

/** How a family's count reads (ai §7.3's words): branches, never a shop's name (T73). */
const familyCount = (count: number) =>
  count === 0
    ? tb("find.countFamilyNone")
    : count === 1
      ? tb("find.countFamilyOne")
      : tb("find.countFamily", { count });

const modelCount = (count: number) =>
  count === 0 ? tb("find.modelCountNone") : count === 1 ? tb("find.modelCountOne") : tb("find.modelCount", { count });

/** A model's rows: its brand, then the attributes its card states. */
const modelRows = (model: BuyerEntry) => [
  ...(model.brand ? [{ label: tb("find.brand"), value: model.brand }] : []),
  ...model.attributes.filter((one) => one.onCard).map((one) => ({ label: one.label, value: one.display })),
];

/** A family's rows on F03: what every model of it has, a feature it requires as "Obligatoire". */
const familyRows = (attributes: readonly BuyerAttribute[]) =>
  attributes.map((one) => ({ label: one.label, value: one.yes === true ? tb("find.required") : one.display }));

/** F02's model card: the photo across it, the title, the rows, the count and "Choisir ce modèle". */
function ModelCard({
  model,
  count,
  onChoose,
  narrow,
}: {
  model: BuyerEntry;
  /** Its count in Mes zones; undefined for none to show. */
  count?: number | undefined;
  onChoose: (entry: BuyerEntry) => void;
  /** Half the screen wide (F03's two columns): the rows stack their label above their value. */
  narrow?: boolean | undefined;
}) {
  return (
    <Card testID={`find-model-${model.id}`} style={narrow ? styles.half : undefined}>
      <EntryPhoto entry={model} size="wide" />
      <Txt variant="section">{model.title}</Txt>
      <Rows rows={modelRows(model)} bare stacked={narrow} />
      {count !== undefined ? (
        <Txt variant="sub" testID={`find-count-${model.id}`}>
          {modelCount(count)}
        </Txt>
      ) : null}
      <Button
        kind="secondary"
        label={tb("find.chooseModel")}
        hint={model.title}
        onPress={() => {
          onChoose(model);
        }}
        testID={`find-choose-${model.id}`}
      />
    </Card>
  );
}

export type FindResultsProps = {
  onBack: () => void;
  words: string;
  onWords: (words: string) => void;
  onSearch: () => void;
  /** Mes zones (or a guest's), as names. */
  zones: readonly string[];
  /** The search's entries, best match first; null before a search, while it's read or when it
   * stopped. */
  results: readonly BuyerEntry[] | null;
  /** A search on its way. */
  loading?: boolean | undefined;
  stopped?: FindStopped | null | undefined;
  onRetry: () => void;
  /** Each entry's branches in Mes zones that registered it; null for a guest, or while they're read
   * or when they couldn't be: then no count is drawn, never a guessed one. */
  counts: Readonly<Record<string, number>> | null;
  onFamily: (family: BuyerEntry) => void;
  onChoose: (entry: BuyerEntry) => void;
  onKeepDraft: () => void;
  /** The phone's time now, to write the kept time ("2 décembre à 10:05", its year when another). */
  now: string;
};

/** B05 · Résultats, Aucun résultat and Brouillon hors ligne. */
export function FindResults(props: FindResultsProps) {
  const { results, stopped, counts } = props;
  const families = results?.filter((one) => one.kind === "family") ?? [];
  const models = results?.filter((one) => one.kind === "variant") ?? [];
  const none = results !== null && results.length === 0;
  const dock =
    stopped?.kind === "offline" ? (
      <Button label={tb("find.retry")} onPress={props.onRetry} testID="find-retry" />
    ) : none ? (
      <Button kind="text" label={tb("find.keepDraft")} onPress={props.onKeepDraft} testID="find-keep-draft" />
    ) : undefined;
  return (
    <Screen title={tb("find.title")} onBack={props.onBack} backLabel={tb("find.back")} dock={dock} testID="find">
      <View style={styles.stack}>
        <Txt variant="strong">{tb("find.words")}</Txt>
        <SearchField
          label={tb("find.words")}
          value={props.words}
          onChange={props.onWords}
          onSubmit={props.onSearch}
          maxLength={MOST_WORDS}
          testID="find-words"
        />
      </View>
      {props.zones.length > 0 && !none ? (
        <View style={styles.zones} testID="find-zones">
          <Icon name="pin" color={color.forest} size={20} />
          <Txt variant="strong" tone="forest" style={styles.grow}>
            {props.zones.join(" · ")}
          </Txt>
        </View>
      ) : null}
      {stopped?.kind === "offline" ? (
        <>
          <StatusCard icon="offline" title={tb("find.offlineTitle")} testID="find-offline">
            <Txt>{tb("find.offlineBody")}</Txt>
            <Txt
              variant="sub"
              accessibilityLabel={tb("find.keptAt", { date: formatFullDateTime(new Date(stopped.keptAt)) })}
            >
              {tb("find.keptAt", {
                date: formatDateTime(new Date(stopped.keptAt), { now: new Date(props.now) }),
              })}
            </Txt>
          </StatusCard>
          <Txt>{tb("find.offlineLater")}</Txt>
        </>
      ) : stopped?.kind === "failed" ? (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={tb("find.failedTitle")}
          retry={{ label: tb("find.retry"), onPress: props.onRetry, testID: "find-retry" }}
          testID="find-failed"
        >
          {tb("find.failedBody")}
        </FailurePanel>
      ) : props.loading ? (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="find-loading">
          {tb("find.loading")}
        </Txt>
      ) : none ? (
        <>
          <Txt variant="title">{tb("find.noneTitle")}</Txt>
          <Txt testID="find-none">{tb("find.noneBody")}</Txt>
        </>
      ) : results ? (
        <>
          <Txt variant="title">{tb("find.choose")}</Txt>
          {families.map((family) => (
            <View key={family.id} style={styles.stack} testID={`find-family-${family.id}`}>
              <Card>
                <FamilyHead family={family} />
              </Card>
              {counts ? (
                <Card tone="neutral" style={styles.counted} testID={`find-count-${family.id}`}>
                  <Txt variant="strong" tone="forest">
                    {familyCount(counts[family.id] ?? 0)}
                  </Txt>
                  <Txt variant="sub">{tb("find.countNote")}</Txt>
                </Card>
              ) : null}
              <Button
                kind="secondary"
                label={tb("find.seeFamily")}
                hint={family.title}
                onPress={() => {
                  props.onFamily(family);
                }}
                testID={`find-see-${family.id}`}
              />
            </View>
          ))}
          {models.length > 0 ? <Txt variant="section">{tb("find.models")}</Txt> : null}
          {models.map((model) => (
            <ModelCard
              key={model.id}
              model={model}
              count={counts ? (counts[model.id] ?? 0) : undefined}
              onChoose={props.onChoose}
            />
          ))}
          {counts ? <Txt variant="sub">{tb("find.notAdded")}</Txt> : null}
        </>
      ) : null}
    </Screen>
  );
}

export type FindFamilyProps = {
  onBack: () => void;
  /** The family with its models; null when it's no longer in the catalog, undefined while read. */
  family: BuyerFamily | null | undefined;
  stopped?: { kind: "offline" | "failed" } | null | undefined;
  onRetry: () => void;
  onChoose: (entry: BuyerEntry) => void;
  onKeepAll: (family: BuyerFamily) => void;
};

/** F03's models two by two: the last alone keeps half the width beside an empty half. */
function pairsOf<T>(items: readonly T[]): [T, ...T[]][] {
  const pairs: [T, ...T[]][] = [];
  for (let index = 0; index < items.length; index += 2) {
    const first = items[index] as T;
    pairs.push(index + 1 < items.length ? [first, items[index + 1] as T] : [first]);
  }
  return pairs;
}

/** B05 · Modèle à préciser. */
export function FindFamily({ onBack, family, stopped, onRetry, onChoose, onKeepAll }: FindFamilyProps) {
  const stacked = useStacked();
  const dock = family ? (
    <Button
      label={tb("find.keepAll")}
      onPress={() => {
        onKeepAll(family);
      }}
      testID="find-keep-all"
    />
  ) : undefined;
  return (
    <Screen title={tb("find.title")} onBack={onBack} backLabel={tb("find.back")} dock={dock} testID="find-family">
      {family ? (
        <>
          <Txt variant="title">{tb("find.precise")}</Txt>
          <View style={styles.stack} testID="find-models">
            {stacked
              ? family.variants.map((model) => <ModelCard key={model.id} model={model} onChoose={onChoose} />)
              : pairsOf(family.variants).map((pair) => (
                  <View key={pair[0].id} style={styles.pair}>
                    {pair.map((model) => (
                      <ModelCard key={model.id} model={model} onChoose={onChoose} narrow />
                    ))}
                    {pair.length === 1 ? <View style={styles.half} /> : null}
                  </View>
                ))}
          </View>
          <Card testID="find-family-card">
            <FamilyHead family={family} />
            {family.attributes.length > 0 ? <Rows rows={familyRows(family.attributes)} bare /> : null}
            <Txt variant="sub">{tb("find.keepChoice")}</Txt>
          </Card>
        </>
      ) : stopped ? (
        <FailurePanel
          tone="stopped"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={stopped.kind === "offline" ? tb("find.familyOfflineTitle") : tb("find.failedTitle")}
          retry={{ label: tb("find.retry"), onPress: onRetry, testID: "find-retry" }}
          testID="find-family-stopped"
        >
          {stopped.kind === "offline" ? tb("find.familyOfflineBody") : tb("find.failedBody")}
        </FailurePanel>
      ) : family === null ? (
        <StatusCard icon="info" title={tb("find.familyGone")} testID="find-family-gone" />
      ) : (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="find-loading">
          {tb("find.loading")}
        </Txt>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  grow: { flex: 1 },
  centred: { textAlign: "center" },
  headRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  zones: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: touch },
  // The count's panel: the neutral surface with a forest edge (handoff 1's `.confirmed`), its words
  // saying the count, never the colour alone (T49).
  counted: { borderLeftColor: color.forest },
  pair: { flexDirection: "row", gap: 12, alignItems: "stretch" },
  half: { flex: 1 },
  photo: { borderRadius: radius.control, alignItems: "center", justifyContent: "center", gap: 4, padding: 8 },
  photoSmall: { width: 104, minHeight: 120 },
  photoWide: { alignSelf: "stretch", minHeight: 150 },
  dashed: { borderWidth: 1.5, borderStyle: "dashed", borderColor: hairline.card, backgroundColor: color.cream },
  imageSmall: { width: 92, height: 92, borderRadius: radius.control },
  imageWide: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.control },
});
