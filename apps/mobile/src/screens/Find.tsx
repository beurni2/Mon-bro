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
// - F04 · Aucun résultat: "Aucun produit trouvé", "Ta recherche reste privée", and for a signed-in
//   buyer "Proposer ce produit" (part 4d: src/screens/Suggest.tsx) above "Garder mon brouillon". A
//   guest reads that suggesting it needs an account (built from components).
// - F05 · Brouillon hors ligne: the words kept on the phone with the time they were kept, nothing
//   sent, and "Réessayer".
// Built from components: the search being read, and a search that failed. Results are catalog
// entries alone, never a quote, a plan, a shop or a price (T66, FQ52). The flow
// (src/requests/FindFlow.tsx) holds every piece of state; these screens only draw it.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import { useState, type ReactNode } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";

import type { BuyerAttribute, BuyerEntry, BuyerFamily } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { MOST_WORDS } from "../requests/draft.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, BADGE_ROOM, Card, FailurePanel, keepShortWords, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, radius, touch, type } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { VoiceOfflineNote, WordsField, type VoiceSlot } from "./Voice.tsx";

/** What stopped the search: the phone offline, with the time its words were kept (F05) or none when
 * they couldn't be, or the service. */
export type FindStopped = { kind: "offline"; keptAt?: string | undefined } | { kind: "failed" };

/** The head's photo column at the phone's own text size (handoff 4's `.mediahead`). */
const PHOTO_COLUMN = 126;

/** A photo's kind as its pill says it: a family's stands for every model, a model's is the
 * product itself (cat §4). Without a photo, the placeholder says which it would be. */
const photoKind = (entry: BuyerEntry) => entry.image?.kind ?? (entry.kind === "family" ? "representative" : "exact");

/** The photo's kind on its pill (handoff 4's `.imagekind`): the control edge on the surface, in
 * the head's 12 points beside a title, never broken mid-word. */
function KindTag({ label, small }: { label: string; small: boolean }) {
  return (
    <View style={[styles.kind, small && styles.kindSmall]}>
      <Txt variant="fine" tone="ink" style={[styles.centred, small && styles.smallWords]}>
        {keepShortWords(label) + BADGE_ROOM}
      </Txt>
    </View>
  );
}

/** The entry's catalog photo with its label, or the labelled placeholder (FQ56): `small` in a
 * head's photo column (`MediaHead`), `wide` across a model's card, `full` across B08 / Produit
 * ajouté's card (F28), whose placeholder is as tall as the photo would be (4:3), or taller for large
 * text. A photo that can't be loaded (offline from a list kept on the phone, or since Studio withdrew
 * it, ADR-046) shows the placeholder too, never an empty box. */
export function EntryPhoto({ entry, size }: { entry: BuyerEntry; size: "small" | "wide" | "full" }) {
  const { fontScale } = useWindowDimensions();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const kind = tb(`find.photoKind.${photoKind(entry)}`);
  const small = size === "small";
  // The column is 126 points at the phone's own text size and grows with it, so the pill's word
  // keeps its line at 130 % (past that the head stacks, `useStacked`).
  const box = [
    styles.photo,
    small ? [styles.photoSmall, { width: Math.round(PHOTO_COLUMN * Math.max(1, fontScale)) }] : styles.photoWide,
  ];
  const uri = entry.image ? (size === "small" ? entry.image.thumb : entry.image.wide) : null;
  if (entry.image && uri !== failedUri) {
    const alt = entry.image.alt.trim();
    return (
      <View style={box} testID={`find-photo-${entry.id}`}>
        <Image
          source={{ uri: uri ?? "" }}
          resizeMode="contain"
          style={size === "small" ? styles.imageSmall : styles.imageWide}
          onError={() => {
            setFailedUri(uri);
          }}
          accessible
          accessibilityLabel={alt ? tb("find.photoSpokenOf", { alt, kind }) : tb("find.photoSpoken", { kind })}
        />
        {/* The photo's label says its kind already: the pill isn't read twice. */}
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <KindTag label={kind} small={small} />
        </View>
      </View>
    );
  }
  return (
    <View
      style={[box, styles.dashed, size === "full" && fontScale <= 1.3 ? styles.missingFull : null]}
      accessible
      accessibilityLabel={tb("find.photoNoneSpoken", { kind })}
      testID={`find-photo-${entry.id}`}
    >
      <Icon name="image" color={color.secondary} size={small ? 24 : 28} />
      <Txt variant="fine" style={[styles.centred, small && styles.smallWords]}>
        {tb("find.photo")}
      </Txt>
      <KindTag label={kind} small={small} />
      {/* The caption is 12 points whatever the box (`.missingcaption`). */}
      <Txt variant="sub" style={[styles.centred, styles.smallWords]}>
        {tb("find.photoNone")}
      </Txt>
    </View>
  );
}

/** Mes zones under the words, as F02 draws them. */
export function FindZones({ zones }: { zones: readonly string[] }) {
  return (
    <View style={styles.zones} testID="find-zones">
      <Icon name="pin" color={color.forest} size={20} />
      <Txt variant="strong" tone="forest" style={styles.grow}>
        {zones.join(" · ")}
      </Txt>
    </View>
  );
}

/** A catalog product's head, as every handoff 4 frame draws it (`.mediahead`): its title and lines
 * beside the photo's column, their tops aligned; the photo under them, across the card, when the
 * text is large for the screen. A badge or label over the product sits above the head, not in it.
 * `photoHidden`: a card read as one (B22's) doesn't read the photo again. */
export function MediaHead({
  photo,
  photoHidden = false,
  testID,
  children,
}: {
  photo: BuyerEntry;
  photoHidden?: boolean;
  testID?: string | undefined;
  children: ReactNode;
}) {
  const stacked = useStacked();
  const shown = <EntryPhoto entry={photo} size={stacked ? "wide" : "small"} />;
  return (
    <View style={stacked ? styles.headStacked : styles.headRow} testID={testID}>
      <View style={[styles.stack, !stacked && styles.grow]}>{children}</View>
      {photoHidden ? (
        <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          {shown}
        </View>
      ) : (
        shown
      )}
    </View>
  );
}

/** A family's head: its badge above, then its title and "Toutes marques" beside its photo (part 3's
 * F01, F02). */
function FamilyHead({ family }: { family: BuyerEntry }) {
  return (
    <View style={styles.stack}>
      <Badge label={tb("find.family")} />
      <MediaHead photo={family}>
        <Txt variant="section">{family.title}</Txt>
        <Txt variant="sub">{tb("find.allBrands")}</Txt>
      </MediaHead>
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

/** A family's rows on F03: what every model of it has; a feature every request for it states, and
 * every model has, as "Obligatoire" (cat §2.1). */
const familyRows = (family: BuyerEntry) =>
  family.attributes.map((one: BuyerAttribute) => ({
    label: one.label,
    value: one.yes === true && family.required.includes(one.key) ? tb("find.required") : one.display,
  }));

/** F02's model card: the photo across it, the title, the rows, the count and "Choisir ce modèle". */
function ModelCard({
  model,
  count,
  onChoose,
  narrow,
}: {
  model: BuyerEntry;
  /** Its count in Mes zones, as the server gave it; undefined for none to show. */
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
  /** Each entry's branches in Mes zones that registered it, as the server answered; null for a
   * guest, or while they're read or when they couldn't be. An entry with no count of its own draws
   * none: never a guessed one (T73). */
  counts: Readonly<Record<string, number>> | null;
  onFamily: (family: BuyerEntry) => void;
  onChoose: (entry: BuyerEntry) => void;
  onKeepDraft: () => void;
  /** The phone's time now, to write the kept time ("2 décembre à 10:05", its year when another). */
  now: string;
  /** Part 4g: B05 inside "Modifier ma recherche", choosing the request's new product: under
   * Recherches' tab, back to the edit, no "Garder mon brouillon" (nothing of it is kept on the phone). */
  edit?: boolean | undefined;
  /** Part 4d: "Proposer ce produit" when nothing was found, for a signed-in buyer; none for a guest,
   * who reads that it needs an account. */
  onSuggest?: (() => void) | undefined;
  /** Stage 2A, slice 3: the guidance's line or stop above the results (src/screens/Guided.tsx), when
   * B05 draws its candidates, its no_match, or the catalog's search without it. */
  guide?: ReactNode | undefined;
  /** The most the words hold: `searchCatalog`'s, or a guided message's for a signed-in buyer. */
  maxLength?: number | undefined;
  /** Slice 4: the microphone beside the words, when B05 draws the guidance's candidates. */
  voice?: VoiceSlot | null | undefined;
  /** The catalog's search (handoff 4's part 3, F01 to F04): « Rechercher » beside the words, held
   * while a search is read. None in the edit or the guidance, whose frames draw none, nor under a
   * guidance note (part 1's F05 and F06: the guidance's own fallback). */
  search?: { held: boolean } | undefined;
  /** The search's page was full: « 20 résultats affichés. » and « Précise ta recherche pour
   * affiner. » in a notice under the results (part 3's decision 1, its `review-patterns.html`). */
  capped?: boolean | undefined;
};

/** B05 · Résultats, Aucun résultat and Brouillon hors ligne. */
export function FindResults(props: FindResultsProps) {
  const { results, stopped, counts } = props;
  const families = results?.filter((one) => one.kind === "family") ?? [];
  const models = results?.filter((one) => one.kind === "variant") ?? [];
  const none = results !== null && results.length === 0;
  // Under the guidance's note, its own frames govern: no « Rechercher » (part 1's F05, F06).
  const search = props.guide ? undefined : props.search;
  const countOf = (id: string) => (counts ? counts[id] : undefined);
  // "Les nombres ne s'additionnent pas" once two counts sit on the screen.
  const shownCounts = results?.filter((one) => countOf(one.id) !== undefined).length ?? 0;
  const dock =
    stopped?.kind === "offline" ? (
      <Button label={tb("find.retry")} onPress={props.onRetry} testID="find-retry" />
    ) : none && !props.edit ? (
      <View style={styles.stack}>
        {props.onSuggest ? <Button label={tb("find.suggest")} onPress={props.onSuggest} testID="find-suggest" /> : null}
        {/* A guest's one way on is to keep the draft: the dock's button (part 3's F02). */}
        <Button
          kind={props.onSuggest ? "text" : "primary"}
          label={tb("find.keepDraft")}
          onPress={props.onKeepDraft}
          testID="find-keep-draft"
        />
      </View>
    ) : undefined;
  return (
    <Screen
      title={props.edit ? tb("edit.header") : tb("find.title")}
      onBack={props.onBack}
      backLabel={props.edit ? tb("edit.reviewBack") : tb("find.back")}
      dock={dock}
      tabbed={Boolean(props.edit)}
      testID="find"
    >
      {props.edit ? (
        <>
          <Txt variant="title" accessibilityRole="header">
            {tb("edit.productTitle")}
          </Txt>
          <Txt variant="sub" testID="edit-product-intro">
            {tb("edit.productIntro")}
          </Txt>
        </>
      ) : null}
      <WordsField
        words={props.words}
        onWords={props.onWords}
        onSearch={props.onSearch}
        maxLength={props.maxLength ?? MOST_WORDS}
        voice={props.voice}
        search={search}
      />
      {props.zones.length > 0 && !none ? <FindZones zones={props.zones} /> : null}
      {props.voice?.mic?.kind === "held" && props.voice.mic.why === "offline" ? <VoiceOfflineNote /> : null}
      {props.guide}
      {stopped?.kind === "offline" ? (
        <>
          <View accessibilityLiveRegion="polite">
            <StatusCard
              icon="offline"
              title={stopped.keptAt ? tb("find.offlineTitle") : tb("find.familyOfflineTitle")}
              testID="find-offline"
            >
              <Txt>{tb("find.offlineBody")}</Txt>
              {stopped.keptAt ? (
                <Txt
                  variant="sub"
                  accessibilityLabel={tb("find.keptAt", { date: formatFullDateTime(new Date(stopped.keptAt)) })}
                  testID="find-kept-at"
                >
                  {tb("find.keptAt", {
                    date: formatDateTime(new Date(stopped.keptAt), { now: new Date(props.now) }),
                  })}
                </Txt>
              ) : null}
            </StatusCard>
          </View>
          {props.edit ? null : <Txt>{tb("find.offlineLater")}</Txt>}
        </>
      ) : stopped?.kind === "failed" ? (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={tb("find.failedTitle")}
          retry={{ label: tb("find.retry"), onPress: props.onRetry, testID: "find-retry" }}
          look={search ? "notice" : "panel"}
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
          <Txt variant="title" accessibilityLiveRegion="polite">
            {tb("find.noneTitle")}
          </Txt>
          <Txt testID="find-none">{tb("find.noneBody")}</Txt>
          {props.edit ? null : (
            <StatusCard icon="lock" title={tb("find.privateTitle")} testID="find-private">
              <Txt>{props.onSuggest ? tb("find.privateBody") : tb("find.suggestGuest")}</Txt>
            </StatusCard>
          )}
        </>
      ) : results ? (
        <>
          <Txt variant="title" accessibilityLiveRegion="polite">
            {tb("find.choose")}
          </Txt>
          {families.map((family) => (
            <View key={family.id} style={styles.stack} testID={`find-family-${family.id}`}>
              <Card>
                <FamilyHead family={family} />
              </Card>
              {countOf(family.id) !== undefined ? (
                <Card tone="neutral" style={styles.counted} testID={`find-count-${family.id}`}>
                  <Txt variant="strong" tone="forest">
                    {familyCount(countOf(family.id) ?? 0)}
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
            <ModelCard key={model.id} model={model} count={countOf(model.id)} onChoose={props.onChoose} />
          ))}
          {shownCounts > 1 ? <Txt variant="sub">{tb("find.notAdded")}</Txt> : null}
          {props.capped && results.length > 1 ? (
            <StatusCard icon="info" title={tb("find.cappedTitle", { count: results.length })} testID="find-capped">
              <Txt>{tb("find.cappedBody")}</Txt>
            </StatusCard>
          ) : null}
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
  /** Part 4g: inside "Modifier ma recherche", under Recherches' tab. */
  edit?: boolean | undefined;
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

/** The screen's width in points at the user's text size below which F03's models stand one under
 * the other: 390 points at 100 % keeps F03's two columns; 320 points (a card of about 100 points
 * inside, its title on three lines) and any larger text stack them. */
const PAIRS_FROM = 360;

/** B05 · Modèle à préciser. */
export function FindFamily({ onBack, family, stopped, onRetry, onChoose, onKeepAll, edit }: FindFamilyProps) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < PAIRS_FROM;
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
    <Screen
      title={edit ? tb("edit.header") : tb("find.title")}
      onBack={onBack}
      backLabel={tb("find.back")}
      dock={dock}
      tabbed={Boolean(edit)}
      testID="find-family"
    >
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
            {family.attributes.length > 0 ? <Rows rows={familyRows(family)} bare /> : null}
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
  // Handoff 4's `.mediahead`: the photo's column beside the words, their tops aligned.
  headRow: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  headStacked: { gap: 12 },
  zones: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: touch },
  // The count's panel: the neutral surface with a forest edge (handoff 1's `.confirmed`), its words
  // saying the count, never the colour alone (T49).
  counted: { borderLeftColor: color.forest },
  pair: { flexDirection: "row", gap: 12, alignItems: "stretch" },
  half: { flex: 1 },
  // Handoff 4's `.photo.catalogphoto`: the words centred in the secondary ink, 6 points apart.
  photo: { borderRadius: radius.control, alignItems: "center", justifyContent: "center", gap: 6, padding: 6 },
  // The head's column (`.mediahead .catalogphoto`): 126 points (its width is set with the text
  // size), at least 128 tall, 8 points over and 4 beside the words.
  photoSmall: { minHeight: 128, paddingVertical: 8, paddingHorizontal: 4 },
  photoWide: { alignSelf: "stretch", minHeight: 150 },
  missingFull: { aspectRatio: 4 / 3 },
  dashed: { borderWidth: 1, borderStyle: "dashed", borderColor: color.control, backgroundColor: color.cream },
  // In the head, the photo's words are 12 points: the tab label's size (`type.tab`).
  smallWords: { ...type.tab },
  kind: {
    borderWidth: 1,
    borderColor: color.control,
    borderRadius: 99,
    backgroundColor: color.surface,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  kindSmall: { paddingVertical: 1, paddingHorizontal: 4 },
  imageSmall: { width: 92, height: 92, borderRadius: radius.control },
  imageWide: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.control },
});
