// M07 · how a shop lists what it sells, in three pages (ADR-089; docs/plans/stage-6-app-listing.md; cat §5), from the
// pictures the founder approved on 29 December 2026:
// - `MyProducts`, Mes produits: each product on a card with its photo, whether it's new or used, its price while buyers
//   see it and how many are left; a press opens it. One filled button, « Ajouter un produit ».
// - `FindProduct`, « Quel produit vendez-vous ? »: one field, the catalog's products under it, « Dans votre boutique » on
//   those already there. A press opens the product: nothing is ticked, nothing is chosen for the shop (cat §5.1).
// - `ProductPage`, the product's own page, to add it or to change it: its photos, new or used, « Votre prix »,
//   « Combien en avez-vous ? », what else the shop tells the buyers (src/screens/OwnDetails.tsx; ADR-092), one button.
//   Price and quantity stay optional (cat §5.1), each only for who may say it (FQ35), and what stands in the way of a
//   price is said in the price's place.
// What's drawn comes from src/pro/ProductsFlow.tsx, in the words of src/pro/shelfWords.ts.
import { useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { tp } from "../copy/index.ts";
import { aloud } from "../ui/aloud.ts";
import { Button } from "../ui/Button.tsx";
import { Notice, StatusCard, useStacked } from "../ui/Card.tsx";
import { ProductPhotos } from "../ui/CatalogPhotos.tsx";
import { useAnnounce, useFocusOnAttempt, type Focusable } from "../ui/a11y.ts";
import { Chip } from "../ui/Choice.tsx";
import { Growing } from "../ui/Growing.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { News } from "../ui/News.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField, TextField } from "../ui/TextField.tsx";
import { color, ground, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Way, WaysCard } from "../ui/Way.tsx";
import { CURRENCY } from "./Offers.tsx";
import { OwnPhotos, type OwnPhotosView } from "./OwnPhotos.tsx";
import { OwnDetails, type OwnDetailsView } from "./OwnDetails.tsx";
import { Dock, ProStalePanel, type ProStale } from "./Pro.tsx";
import {
  heardOf,
  Pending,
  photoLabel,
  photosWords,
  ProductPhoto,
  type CardView,
  type LargePhotoView,
  type PendingView,
} from "./Products.tsx";
import { Offline, Problems, type Stopped } from "./Register.tsx";
import { MicButton, proVoice, VoiceLine, type VoiceSlot } from "./Voice.tsx";
import { CheckPanel } from "./Stock.tsx";

/** A product as a line of Mes produits or of the search shows it. */
export type ShelfView = CardView & {
  /** The line's own id: the registration's in Mes produits, the variant's in the search. */
  line_id: string;
  /** « 43 pouces · Wi-Fi · Neuf »: what the card says under the title. */
  says: string;
  /** « 5 600 F CFA » while buyers see it; else what's to do about it (« Prix à confirmer »). */
  price: { text: string; amount: boolean } | null;
  /** « 80 en stock », « Stock épuisé », « En pause »; `alert` for what keeps buyers away. */
  stock: { text: string; alert: boolean } | null;
  /** In the search: the branch sells it already. */
  have: boolean;
  /** The whole line, for a screen reader, but its photo. */
  spoken: string;
};

/** One of them: heard whole, and a press opens its page. */
export function ShelfLine({ line, onOpen }: { line: ShelfView; onOpen: ((id: string) => void) | null }) {
  const stacked = useStacked();
  // The photo's box is quiet, in a line heard whole: what it shows, and which kind it is (T71), is said with the rest.
  const { photo } = line;
  const spoken = aloud(photo && !stacked ? `${line.spoken}. ${heardOf(photo)}` : line.spoken);
  const drawn = (
    <>
      {stacked ? null : <ProductPhoto photo={line.photo} size="row" quiet />}
      <View style={styles.words}>
        <Txt variant="strong">
          {line.title}
          <Room />
        </Txt>
        {line.says ? (
          <Txt variant="sub">
            {line.says}
            <Room />
          </Txt>
        ) : null}
        {line.price ? (
          <Txt variant={line.price.amount ? "section" : "sub"} tone={line.price.amount ? "ink" : "critical"}>
            {line.price.text}
            <Room />
          </Txt>
        ) : null}
        {line.stock ? (
          <Txt variant="sub" {...(line.stock.alert ? { tone: "critical" as const } : {})}>
            {line.stock.text}
            <Room />
          </Txt>
        ) : null}
        {line.have ? (
          <View style={styles.have}>
            <Icon name="check" color={color.forest} size={20} />
            <Txt variant="sub" tone="forest" style={styles.fill}>
              {tp("products.find.have")}
            </Txt>
          </View>
        ) : null}
      </View>
      {onOpen ? <Icon name="forward" color={color.ink} /> : null}
    </>
  );
  // Whoever only reads the list has no page to open: the card is heard whole, and isn't a button.
  if (!onOpen)
    return (
      <View style={styles.card} accessible accessibilityLabel={spoken} testID={`products-item-${line.line_id}`}>
        {drawn}
      </View>
    );
  return (
    <Pressable
      onPress={() => {
        onOpen(line.line_id);
      }}
      accessibilityRole="link"
      accessibilityLabel={spoken}
      testID={`products-item-${line.line_id}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      {drawn}
    </Pressable>
  );
}

export type MyProductsProps = {
  header: ReactNode;
  /** The way to the branch's Plans d'offre, beside them; null for whoever reads none. */
  views?: ReactNode;
  /** M08 · Confirmer mes prix, for whoever gives them. */
  onPrices?: (() => void) | null | undefined;
  /** The branch's products, those it took away left out. */
  items: readonly ShelfView[];
  /** The branch has none at all. */
  none: boolean;
  stale?: ProStale | null | undefined;
  /** The words a long list is looked through by; null for a short one, read at a glance. */
  find: { value: string; onChange: (text: string) => void } | null;
  /** « Le ciment est dans votre boutique. »: what the page before did; `unsure`: whether it did isn't known. */
  notice?: { text: string; unsure?: boolean } | null | undefined;
  /** Null for whoever may not change them. */
  onOpen: ((registration: string) => void) | null;
  onAdd: (() => void) | null;
  pending?: readonly PendingView[] | undefined;
  onFollow: (proposal: string) => void;
  offline: boolean;
};

/** Produits, « En boutique » (M07's F02 and F03 of handoff 3's part 2, redrawn; ADR-108). */
export function MyProducts(props: MyProductsProps) {
  const { items, onAdd } = props;
  return (
    <Screen
      testID={props.none ? "products-none" : "products"}
      tabbed
      header={props.header}
      dock={
        onAdd ? (
          <Dock>
            <Button
              icon="plus"
              label={tp("products.add")}
              onPress={onAdd}
              disabled={props.offline}
              testID="products-add"
            />
          </Dock>
        ) : undefined
      }
    >
      <Txt variant="title" accessibilityRole="header">
        {tp("products.title")}
      </Txt>
      {props.views}
      {props.stale ? <ProStalePanel stale={props.stale} id="products" /> : null}
      <News said={props.notice?.text ?? null}>
        <View style={styles.done} accessibilityRole="alert" testID="products-notice">
          <Icon name={props.notice?.unsure ? "warning" : "check"} color={color.forest} />
          <Txt style={styles.fill}>{props.notice?.text}</Txt>
        </View>
      </News>
      {props.none ? (
        <StatusCard icon="bag" title={tp("products.emptyTitle")} testID="products-empty">
          <Txt>{tp("products.emptyBody")}</Txt>
        </StatusCard>
      ) : null}
      {props.onPrices && !props.none ? (
        <WaysCard testID="products-ways">
          <Way first icon="tag" label={tp("prices.entry")} onPress={props.onPrices} testID="products-prices" />
        </WaysCard>
      ) : null}
      {props.find ? (
        <SearchField
          label={tp("prices.find")}
          value={props.find.value}
          onChange={props.find.onChange}
          maxLength={100}
          testID="products-find"
        />
      ) : null}
      {!props.none && items.length === 0 ? <Txt variant="sub">{tp("products.noneMatch")}</Txt> : null}
      <Growing total={items.length}>
        {(shown) =>
          items.slice(0, shown).map((line) => <ShelfLine key={line.line_id} line={line} onOpen={props.onOpen} />)
        }
      </Growing>
      <Pending pending={props.pending} onFollow={props.onFollow} />
      <Offline offline={props.offline && !props.stale} />
    </Screen>
  );
}

export type FindProductProps = {
  header: ReactNode;
  words: string;
  onWords: (words: string) => void;
  /** The field takes the keyboard as the page opens. */
  autoFocus?: boolean | undefined;
  /** The microphone in the field, while what's said can be guided; nothing of it otherwise. */
  voice?: VoiceSlot | null | undefined;
  /** What came of what was said: "unguided", so the catalogue is searched by its words (T69); "lost", to say again. */
  note?: "unguided" | "lost" | null | undefined;
  /** Null while they're read. */
  results: readonly ShelfView[] | null;
  stopped?: Stopped | null | undefined;
  onOpen: (variant: string) => void;
  /** More of them: read when asked. */
  onMore: (() => void) | null;
  /** The next ones are on their way. */
  reading: boolean;
  onNotListed: () => void;
};

/** « Quel produit vendez-vous ? » (F05, F11 of handoff 3's part 2, redrawn): the catalogue at once, its search ready to
 * type in (ADR-103). */
export function FindProduct(props: FindProductProps) {
  const { results } = props;
  const { voice } = props;
  const note =
    props.note === "lost" ? tp("voice.failedAgain") : props.note ? tp("products.guide.unavailable") : undefined;
  useAnnounce(props.note ?? null, note);
  const none = results !== null && results.length === 0;
  return (
    <Screen testID={none ? "products-search-none" : "products-search"} tabbed header={props.header}>
      <Txt variant="title">{tp("products.find.title")}</Txt>
      <SearchField
        label={tp("products.find.field")}
        value={props.words}
        onChange={props.onWords}
        maxLength={100}
        autoFocus={props.autoFocus}
        after={voice?.mic ? <MicButton mic={voice.mic} onPress={voice.onMic} w={proVoice} /> : null}
        testID="products-search-field"
      />
      {voice?.mic ? (
        <VoiceLine mic={voice.mic} refused={voice.refused} onSettings={voice.onSettings} w={proVoice} />
      ) : null}
      {note ? (
        <Txt testID={props.note === "lost" ? "products-voice-lost" : "products-guide-unavailable"}>{note}</Txt>
      ) : null}
      {props.stopped ? <Problems stopped={props.stopped} id="products-search" /> : null}
      {results === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {none ? (
        <StatusCard icon="search" title={tp("products.search.noneTitle")} testID="products-search-empty">
          <Txt>{tp("products.find.noneBody")}</Txt>
        </StatusCard>
      ) : null}
      {results?.map((line) => (
        <ShelfLine key={line.line_id} line={line} onOpen={props.onOpen} />
      ))}
      {props.onMore ? (
        <Button
          kind="secondary"
          label={tp("products.find.more")}
          onPress={props.onMore}
          busy={props.reading}
          busyLabel={tp("loading")}
          testID="products-more"
        />
      ) : null}
      {results ? (
        <Link label={tp("products.find.notListed")} onPress={props.onNotListed} chevron testID="products-not-listed" />
      ) : null}
    </Screen>
  );
}

/** A figure typed on the page: its price or its quantity. */
export type Typed = {
  value: string;
  onChange: (text: string) => void;
  error?: string | undefined;
  hint?: string | undefined;
};

export type ProductPageProps = {
  header: ReactNode;
  /** Null while it's read. */
  card: (CardView & { exact: string; photos: readonly LargePhotoView[] }) | null;
  stopped?: Stopped | null | undefined;
  /** New or used, when the catalog takes both; the one it takes is said under the name. */
  conditions: readonly { value: "new" | "used"; label: string }[];
  condition: "new" | "used" | null;
  onCondition: (value: "new" | "used") => void;
  conditionError?: string | undefined;
  /** The box, or why there's none; null when there's nothing to say of it. */
  price: Typed | { said: string } | null;
  /** The box for whoever counts the stock; « En stock » or « Stock épuisé » for whoever only sells, or what they can't
   * say. */
  count:
    | Typed
    | { said: string }
    | { stands: "available" | "unavailable" | null; onStands: (value: "available" | "unavailable") => void }
    | null;
  /** Its own photos of it, beside the catalog's; null when none can be added. */
  own: OwnPhotosView | null;
  /** What it says of it to the buyers, in writing or by voice; null when nothing can be said. */
  details: OwnDetailsView | null;
  /** « Vos photos et détails » open already: the Lab's. */
  told?: boolean | undefined;
  /** Fewer units than buyers reserved: what follows, `ahead` when the count typed would leave it so (T23). */
  short: { units: number; ahead: boolean } | null;
  /** The branch sells it already in this condition. */
  listed: boolean;
  /** Found by the search for one to add: it's there already. */
  have: boolean;
  /** « En pause… », « Ce produit n'est plus au catalogue. »: why nothing can be typed. */
  state: string | null;
  /** Null when there's nothing the button could send. */
  onSave: (() => void) | null;
  busy: boolean;
  /** Each press of the button: what's wrong takes the focus. */
  attempt: number;
  refusal: string | null;
  unsent?: Stopped | null | undefined;
  /** « Historique du stock », once it's counted, for whoever counts it: what moved, and units to take out (M11). */
  onHistory: (() => void) | null;
  /** « Créer un Plan d'offre », for whoever may publish one. */
  onPlan: (() => void) | null;
  /** Pause, resume or take it away (F10). */
  manage: { label: string; onPress: () => void } | null;
  offline: boolean;
};

/** Points of width, at the user's text size, from which the price and the stock stand side by side. */
const BESIDE = 360;

/** Whether what the shop tells buyers has something to look at: a photo, a message or a word refused, one Mon Bro took off
 * or a colleague changed, a phone number, a recording on its way. */
const toldNeeded = ({ own, details }: Pick<ProductPageProps, "own" | "details">) =>
  Boolean(own && (own.error !== null || own.asking || own.picking)) ||
  Boolean(
    details &&
    (details.note.error !== undefined ||
      details.note.moved ||
      details.note.takenOff ||
      details.note.phone ||
      details.voice.recording !== null ||
      details.voice.trouble !== null ||
      details.voice.removed),
  );

/** A product's own page, to add it to the shop or to change it (F06 to F09 of handoff 3's part 2, in one; ADR-108): its
 * price and its stock first, the rest a line each. */
export function ProductPage(props: ProductPageProps) {
  const { card, price, count } = props;
  const label = tp(props.listed ? "products.page.save" : "products.page.add");
  // Side by side where a price and its unit fit half the page (ADR-108).
  const { width, fontScale } = useWindowDimensions();
  const beside = width / fontScale >= BESIDE;
  // What the shop tells buyers, closed until asked for; opened by what needs a look, it stays open.
  const [opened, setOpened] = useState(props.told ?? false);
  const [asked, setAsked] = useState(0);
  const { own, details } = props;
  const told = opened || toldNeeded(props);
  if (told && !opened) setOpened(true);
  const toldTitle = useRef<Focusable>(null);
  useFocusOnAttempt(asked, true, toldTitle);
  const ways = [
    ...((own ?? details) && !told
      ? [
          {
            icon: "image" as const,
            label: tp("products.page.told"),
            role: "button" as const,
            onPress: () => {
              setOpened(true);
              setAsked(1);
            },
            testID: "products-told-open",
          },
        ]
      : []),
    ...(props.onPlan
      ? [{ icon: "tag" as const, label: tp("plans.create"), onPress: props.onPlan, testID: "products-plan" }]
      : []),
    ...(props.onHistory
      ? [
          {
            icon: "clock" as const,
            label: tp("products.page.history"),
            onPress: props.onHistory,
            testID: "products-history",
          },
        ]
      : []),
    ...(props.manage ? [{ icon: "stop" as const, ...props.manage, testID: "products-manage" }] : []),
  ];
  return (
    <Screen
      testID="products-page"
      tabbed
      header={props.header}
      dock={
        card && props.onSave ? (
          <Dock>
            <Button
              label={label}
              onPress={props.onSave}
              busy={props.busy}
              busyLabel={tp("products.page.busy")}
              // While it records, « Arrêter » comes first: saving would lose what's being said.
              disabled={props.offline || (props.details?.voice.recording ?? null) !== null}
              testID="products-save"
            />
          </Dock>
        ) : undefined
      }
    >
      {props.stopped ? <Problems stopped={props.stopped} id="products-page" /> : null}
      {card === null && !props.stopped ? <Txt variant="sub">{tp("loading")}</Txt> : null}
      {card ? (
        <>
          {card.photos.length > 0 ? (
            <ProductPhotos
              photos={card.photos.map((photo) => {
                return {
                  small: photo.card ?? photo.url,
                  large: photo.large,
                  shape: photo.shape,
                  kind: photoLabel(photo),
                  spoken: heardOf(photo),
                };
              })}
              size="card"
              words={photosWords()}
              // Opened over the page, a photo would hide what records: the message ends there, kept.
              onOpen={props.details?.voice.recording ? props.details.voice.onStop : undefined}
              testID={`products-photo-${card.id}`}
            />
          ) : (
            <ProductPhoto photo={card.photo} size="card" />
          )}
          <View style={styles.named}>
            <Txt variant="section" accessibilityRole="header" testID="products-page-title">
              {card.title}
              <Room />
            </Txt>
            {card.exact ? (
              <Txt variant="sub">
                {card.exact}
                <Room />
              </Txt>
            ) : null}
            {props.conditions.length === 1 ? (
              <Txt variant="sub" testID="products-page-only">
                {props.conditions[0]?.label}
              </Txt>
            ) : null}
          </View>
          {props.conditions.length > 1 ? (
            <View style={styles.named}>
              <View
                style={styles.chips}
                accessibilityRole="radiogroup"
                accessibilityLabel={tp("products.page.condition")}
              >
                {props.conditions.map((one) => (
                  <Chip
                    key={one.value}
                    role="radio"
                    label={one.label}
                    checked={props.condition === one.value}
                    // What's on its way is for the one chosen.
                    disabled={props.busy}
                    onPress={() => {
                      props.onCondition(one.value);
                    }}
                    testID={`products-condition-${one.value}`}
                  />
                ))}
              </View>
              {props.conditionError ? (
                <Txt variant="sub" tone="critical" accessibilityRole="alert" testID="products-condition-error">
                  {props.conditionError}
                </Txt>
              ) : null}
            </View>
          ) : null}
          {props.have ? (
            <Notice icon="check" testID="products-have">
              {tp("products.find.have")}
            </Notice>
          ) : null}
          {props.state ? <Notice testID="products-page-state">{props.state}</Notice> : null}
          {/* Missing already, it's what to settle first; what a count typed would leave missing is said over its save. */}
          {props.short && !props.short.ahead ? <CheckPanel missing={props.short.units} id="products-count" /> : null}
          {(price && !("said" in price)) || (count && "onChange" in count) ? (
            <View style={beside ? styles.boxes : styles.stacked}>
              {price && !("said" in price) ? (
                <View style={beside ? styles.box : undefined}>
                  <TextField
                    label={tp("prices.field")}
                    value={price.value}
                    onChange={price.onChange}
                    keyboardType="number-pad"
                    returnKeyType="done"
                    suffix={CURRENCY}
                    maxLength={13}
                    error={price.error}
                    // Side by side, its words need the page's whole width: they stand under both.
                    {...(beside ? { heardHint: price.hint ?? undefined } : { hint: price.hint ?? undefined })}
                    attempt={props.attempt}
                    focusOnError={!props.conditionError}
                    editable={!props.busy}
                    testID="products-price"
                  />
                </View>
              ) : null}
              {count && "onChange" in count ? (
                <View style={beside ? styles.box : undefined}>
                  <TextField
                    label={tp("products.page.count")}
                    value={count.value}
                    onChange={count.onChange}
                    keyboardType="number-pad"
                    returnKeyType="done"
                    maxLength={7}
                    error={count.error}
                    hint={count.hint ?? undefined}
                    attempt={props.attempt}
                    focusOnError={!props.conditionError && !(price && "error" in price && price.error)}
                    editable={!props.busy}
                    testID="products-count"
                  />
                </View>
              ) : null}
            </View>
          ) : null}
          {price && "said" in price ? <Txt testID="products-price-said">{price.said}</Txt> : null}
          {beside && price && "hint" in price && price.hint && !price.error ? (
            <Txt variant="sub" testID="products-price-hint">
              {price.hint}
            </Txt>
          ) : null}
          {count && "said" in count ? <Txt testID="products-count-said">{count.said}</Txt> : null}
          {count && "stands" in count ? (
            <View
              style={styles.chips}
              accessibilityRole="radiogroup"
              accessibilityLabel={tp("products.availabilityLabel")}
            >
              {(["available", "unavailable"] as const).map((value) => (
                <Chip
                  key={value}
                  role="radio"
                  label={tp(value === "available" ? "products.shelf.in" : "products.shelf.out")}
                  checked={count.stands === value}
                  disabled={props.busy}
                  onPress={() => {
                    count.onStands(value);
                  }}
                  testID={`products-stands-${value}`}
                />
              ))}
            </View>
          ) : null}
          {(props.own ?? props.details) && told ? (
            <View style={styles.told} testID="products-told">
              <View ref={toldTitle} accessible accessibilityRole="header" accessibilityLabel={tp("products.page.told")}>
                <Txt variant="section">{tp("products.page.told")}</Txt>
              </View>
              {props.own ? (
                <OwnPhotos {...props.own} held={props.busy || (props.details?.voice.recording ?? null) !== null} />
              ) : null}
              {props.details ? (
                <OwnDetails
                  {...props.details}
                  busy={props.busy}
                  attempt={props.attempt}
                  focusOnError={
                    !props.conditionError &&
                    !(price && "error" in price && price.error) &&
                    !(count && "error" in count && count.error)
                  }
                />
              ) : null}
            </View>
          ) : null}
          {props.short?.ahead ? <CheckPanel missing={props.short.units} ahead id="products-count" /> : null}
          <News said={props.refusal ?? props.unsent?.kind ?? null} sending={props.busy}>
            <Problems stopped={props.unsent ?? undefined} refusal={props.refusal ?? undefined} id="products-save" />
          </News>
          {ways.length > 0 ? (
            <WaysCard testID="products-page-ways">
              {ways.map((way, index) => (
                <Way key={way.testID} first={index === 0} {...way} />
              ))}
            </WaysCard>
          ) : null}
          <Offline offline={props.offline} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: hairline.card,
    borderRadius: radius.card,
  },
  pressed: { opacity: 0.7 },
  words: { flex: 1, gap: 2 },
  fill: { flex: 1 },
  have: { flexDirection: "row", alignItems: "center", gap: 6 },
  done: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radius.control,
    backgroundColor: ground.panel,
  },
  named: { gap: 6 },
  boxes: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  box: { flex: 1 },
  stacked: { gap: 16 },
  told: { gap: 16 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
