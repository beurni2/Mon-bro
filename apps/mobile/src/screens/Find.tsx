// B05 · Trouve-moi ça, choosing the product (ux §04; ai §7.1, §7.3; cat §2.2;
// docs/plans/stage-2-app-requests.md, part 4a), one line per product (docs/plans/simple-publish.md;
// ADR-067):
// - Résultats: "Ta recherche" with the buyer's words, Mes zones under it, then "Choisis ton
//   produit": the families, then the models, each a card to touch: its title, « Toutes marques » or
//   the model's brand and what sets it apart, its labelled photo when the catalog has one (T71), and
//   for a signed-in buyer the honest count of branches in Mes zones that registered it (ai §7.3,
//   T73). A guest sees no count: the count is a signed-in read of Mes zones.
// - Modèle à préciser: "Un modèle précis ou toutes marques ?", opened from the next page (B06) by
//   whoever wants one model: the family's models, and "Garder toutes les marques".
// - F04 · Aucun résultat: "Aucun produit trouvé", "Ta recherche reste privée", and for a signed-in
//   buyer "Proposer ce produit" (part 4d: src/screens/Suggest.tsx) above "Garder mon brouillon". A
//   guest reads that suggesting it needs an account (built from components).
// - F05 · Brouillon hors ligne: the words kept on the phone with the time they were kept, nothing
//   sent, and "Réessayer".
// Built from components: the search being read, and a search that failed. Results are catalog
// entries alone, never a quote, a plan, a shop or a price (T66, FQ52). The flow
// (src/requests/FindFlow.tsx) holds every piece of state; these screens only draw it.
import { formatDateTime, formatFullDateTime } from "@monbro/domain/format";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { BuyerEntry, BuyerFamily, BuyerImage } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { zonesLine } from "../prefs/words.ts";
import { MOST_WORDS } from "../requests/draft.ts";
import { entryLine } from "../requests/termWords.ts";
import { Button } from "../ui/Button.tsx";
import { FailurePanel, StatusCard } from "../ui/Card.tsx";
import { CatalogPhoto, HeadLayout, type PhotoSize } from "../ui/CatalogPhoto.tsx";
import { ProductPhotos, type ProductPhotosWords, type ShownPhoto } from "../ui/CatalogPhotos.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Screen } from "../ui/Screen.tsx";
import { color, hairline, radius, touch } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { VoiceOfflineNote, WordsField, type VoiceSlot } from "./Voice.tsx";

/** What stopped the search: the phone offline, with the time its words were kept (F05) or none when
 * they couldn't be, or the service. */
export type FindStopped = { kind: "offline"; keptAt?: string | undefined } | { kind: "failed" };

/** The photo heard: its words from the catalog, then what it is and its kind. */
const photoSpoken = ({ alt, kind }: BuyerImage) =>
  [alt.trim(), tb(`find.photoHeard.${kind}`)].filter(Boolean).join(". ");
/** « représentative » on a photo of the product's like; nothing on one of the product itself (T71; ADR-091). */
const labelOf = ({ kind }: BuyerImage) => (kind === "representative" ? tb("find.photoLike") : null);

/** The entry's photo as a line read as one says it; null for one without. */
export const entryPhotoSpoken = (entry: BuyerEntry) => (entry.image ? photoSpoken(entry.image) : null);

/** The copy for the size it's drawn at (src/api/requests.ts). */
const copyFor = (image: BuyerImage, size: PhotoSize) =>
  size === "card" || size === "wide" || size === "side" ? image.card : image.thumb;

/** The entry's catalog photo with its kind (T71: a family's stands for every model, a model's is the
 * product itself), or « Pas de photo » (FQ56): `small` in a head's photo column (`MediaHead`), `wide`
 * under it at large text, `card` and `tile` over a card's words; drawn by src/ui/CatalogPhoto.tsx, as Espace Pro's is. `quiet`: in a card read as one, whose words say the photo
 * (`entryPhotoSpoken`): a reader doesn't stop on it again. */
export function EntryPhoto({
  entry,
  size,
  quiet = false,
  flush,
}: {
  entry: BuyerEntry;
  size: PhotoSize;
  quiet?: boolean;
  /** At the top of its card (`CatalogPhoto`). */
  flush?: boolean;
}) {
  const { image } = entry;
  const photo = (
    <CatalogPhoto
      photo={image ? { uri: copyFor(image, size), shape: image.shape, spoken: photoSpoken(image) } : null}
      words={{ kind: image ? labelOf(image) : null, none: tb("find.photoNone"), failed: tb("find.photoFailed") }}
      size={size}
      flush={flush}
      testID={`find-photo-${entry.id}`}
    />
  );
  return quiet ? (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {photo}
    </View>
  ) : (
    photo
  );
}

/** The words of a product's photos on its own page. */
export const photosWords = (): ProductPhotosWords => ({
  one: tb("find.photoOne"),
  nth: (n, total) => tb("find.photoNth", { n, total }),
  all: (total) => tb("find.photoAll", { total }),
  next: tb("find.photoNext"),
  hint: tb("compare.itemPhotoHint"),
  larger: tb("compare.itemPhotoLarger"),
  whole: tb("compare.itemPhotoWhole"),
  loading: tb("prefs.loading"),
  failed: tb("find.photoFailed"),
  retry: tb("compare.retry"),
  close: tb("compare.sortClose"),
});

/** All the photos a product's own page read (1 to 5, the main one first), or its main one alone. */
const photosOf = (entry: BuyerEntry) => entry.photos ?? (entry.image ? [entry.image] : []);

/** Whether its photos take a row of their own, under its words. */
export const severalPhotos = (entry: BuyerEntry) => photosOf(entry).length > 1;

/** They as the page and the sheet draw them: the small copy, but for one alone across the page, and a plan's. */
export const shownPhotos = (entry: BuyerEntry, size: PhotoSize): ShownPhoto[] =>
  photosOf(entry).map((photo, _, { length }) => {
    const alone = length === 1 && size === "wide";
    return {
      small: copyFor(photo, alone || size === "card" ? "card" : "strip"),
      large: photo.wide,
      shape: photo.shape,
      kind: labelOf(photo),
      spoken: photoSpoken(photo),
    };
  });

/** The same on the product's own page, where they open large: the one photo in its place, or several in a
 * row (src/ui/CatalogPhotos.tsx). A line and a card keep `EntryPhoto`: they have their own press. */
export function EntryPhotos({ entry, size }: { entry: BuyerEntry; size: PhotoSize }) {
  const photos = shownPhotos(entry, size);
  if (photos.length === 0) return <EntryPhoto entry={entry} size={size} />;
  return <ProductPhotos photos={photos} size={size} words={photosWords()} testID={`find-photo-${entry.id}`} />;
}

/** Mes zones under the words, as F02 draws them. */
export function FindZones({ zones }: { zones: readonly string[] }) {
  return (
    <View style={styles.zones} testID="find-zones">
      <Icon name="pin" color={color.forest} size={20} />
      <Txt variant="strong" tone="forest" style={styles.grow}>
        {zonesLine(zones)}
      </Txt>
    </View>
  );
}

/** A catalog product's head, as every handoff 4 frame draws it (`.mediahead`): its title and lines
 * beside the photo's column, their tops aligned; the photo under them, across the card, when the
 * text is large for the screen. A badge or label over the product sits above the head, not in it.
 * `opens`: the product's own page, with all its photos. */
export function MediaHead({
  photo,
  opens = false,
  testID,
  children,
}: {
  photo: BuyerEntry;
  opens?: boolean;
  testID?: string | undefined;
  children: ReactNode;
}) {
  return (
    <HeadLayout
      testID={testID}
      several={opens && severalPhotos(photo)}
      photo={(size) => (opens ? <EntryPhotos entry={photo} size={size} /> : <EntryPhoto entry={photo} size={size} />)}
    >
      {children}
    </HeadLayout>
  );
}

/** A product in two lines, each said once: its title, then its brand and what the catalog fixes of it,
 * or the shop that offers it (`line`), beside its photo when the catalog has one (T71). With none
 * there's no empty frame. `opens`: the page is about this product alone, and shows all its photos. */
export function ProductLines({
  entry,
  line,
  opens = false,
  testID,
  children,
}: {
  entry: BuyerEntry;
  line: string;
  opens?: boolean;
  testID?: string | undefined;
  children?: ReactNode;
}) {
  const words = (
    <>
      <Txt variant="section">{entry.title}</Txt>
      {line === "" ? null : <Txt variant="sub">{line}</Txt>}
      {children}
    </>
  );
  return entry.image ? (
    <MediaHead photo={entry} opens={opens} testID={testID}>
      {words}
    </MediaHead>
  ) : (
    <View style={styles.stack} testID={testID}>
      {words}
    </View>
  );
}

/** How many branches of Mes zones registered an entry (ai §7.3), naming none (T73). */
const countWords = (count: number) =>
  count === 0 ? tb("find.modelCountNone") : count === 1 ? tb("find.modelCountOne") : tb("find.modelCount", { count });

/** One product to choose, the whole card its target: its title, its brand and what sets it apart,
 * its count when there is one, and its photo when the catalog has one. */
export function EntryRow({
  entry,
  count,
  onChoose,
}: {
  entry: BuyerEntry;
  /** Its count in Mes zones, as the server gave it; undefined for none to show. */
  count?: number | undefined;
  onChoose: (entry: BuyerEntry) => void;
}) {
  const line = entryLine(entry);
  const counted = count === undefined ? null : countWords(count);
  const photo = entryPhotoSpoken(entry);
  return (
    <Pressable
      onPress={() => {
        onChoose(entry);
      }}
      accessibilityRole="button"
      accessibilityLabel={[entry.title, line, counted, photo].filter(Boolean).join(". ")}
      testID={`find-choose-${entry.id}`}
      style={({ pressed }) => [styles.entry, pressed && styles.pressed]}
    >
      <View style={styles.grow}>
        <ProductLines entry={entry} line={line}>
          {counted === null ? null : (
            <Txt variant="sub" tone="forest" testID={`find-count-${entry.id}`}>
              {counted}
            </Txt>
          )}
        </ProductLines>
      </View>
      <Icon name="forward" color={color.ink} />
    </Pressable>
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
  /** A family or a model. */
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
  /** The field is ready to type in as the page opens, with nothing kept from before. */
  autoFocus?: boolean | undefined;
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
  // Families first: « Toutes marques » leaves the most shops free to answer.
  const entries = results
    ?.filter((one) => one.kind === "family")
    .concat(results.filter((one) => one.kind !== "family"));
  const none = results !== null && results.length === 0;
  // Under the guidance's note, its own frames govern: no « Rechercher » (part 1's F05, F06).
  const search = props.guide ? undefined : props.search;
  const countOf = (id: string) => (counts ? counts[id] : undefined);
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
        autoFocus={props.autoFocus}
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
          {entries?.map((entry) => (
            <EntryRow key={entry.id} entry={entry} count={countOf(entry.id)} onChoose={props.onChoose} />
          ))}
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

/** B05 · Modèle à préciser. */
export function FindFamily({ onBack, family, stopped, onRetry, onChoose, onKeepAll, edit }: FindFamilyProps) {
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
          {family.variants.length === 0 ? <Txt testID="find-no-models">{tb("find.noModels")}</Txt> : null}
          {family.variants.map((model) => (
            <EntryRow key={model.id} entry={model} onChoose={onChoose} />
          ))}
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
  zones: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: touch },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
    padding: 16,
  },
  pressed: { opacity: 0.7 },
});
