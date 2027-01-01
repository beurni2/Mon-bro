// Trouve-moi ça as the founder approved it on 30 December 2026 (ADR-097; docs/plans/stage-6-app-listed-first.md; the
// server's part, ADR-094): what the buyer looks for and what they'd pay, then what shops already list at that price or
// below, each product with its shop. A request to shops is only ever the buyer's own press.
// - « Que cherches-tu ? »: the product, the price, the zones, « Chercher ».
// - « Trouvé à ton prix »: a card per product and shop, cheapest first, all drawn alike (T73).
// - One of them: its photos, its price, the shop and what it says of it, « Réserver ».
// - « Pas encore à ton prix » and « Aucune boutique ne l'affiche »: who would receive the request, what they'd see, what
//   they never do (T8), « Envoyer ma demande ».
// The flow (src/requests/ListedFlow.tsx) holds every piece of state; these screens only draw it.
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import { zonesLine } from "../prefs/words.ts";
import { MOST_WORDS } from "../requests/draft.ts";
import type { Said } from "../requests/matchWords.ts";
import { budgetEdited, CURRENCY } from "../requests/terms.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Chip, RadioRow } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Screen } from "../ui/Screen.tsx";
import { TextField } from "../ui/TextField.tsx";
import { color, ground, hairline, radius } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Stopped as PriceStopped, type DayStopped } from "./Daily.tsx";
import { EntryPhoto, EntryPhotos, entryPhotoSpoken } from "./Find.tsx";
import { ShopSays, type ShopSaysView } from "./ShopSays.tsx";
import { WordsField, type VoiceSlot } from "./Voice.tsx";

/** The lock, and what stays the buyer's. */
function Private({ children }: { children: string }) {
  return (
    <View style={styles.line}>
      <Icon name="lock" color={color.secondary} size={16} />
      <Txt variant="sub" style={styles.grow}>
        {children}
      </Txt>
    </View>
  );
}

export type AskFormProps = {
  onBack: () => void;
  words: string;
  onWords: (words: string) => void;
  /** The price as its field shows it (« 150 000 »), and as typed. */
  price: string;
  onPrice: (figures: string) => void;
  /** For how many, once the buyer asked for several: « Pour 2 articles au total. ». */
  priceHint: string | null;
  /** What stopped « Chercher ». */
  refused: { words: string | null; price: string | null };
  attempt: number;
  /** Where the search looks; null while it's read, none before the buyer chose any. */
  zones: readonly string[] | null;
  onZones: () => void;
  onGo: () => void;
  /** The microphone, while the voice is served (Stage 2A). */
  voice: VoiceSlot | null;
  /** Nothing typed yet: the keyboard comes with the page. */
  autoFocus: boolean;
};

/** B05 · Que cherches-tu ? */
export function AskForm(props: AskFormProps) {
  const { refused, zones } = props;
  return (
    <Screen
      title={tb("find.title")}
      onBack={props.onBack}
      backLabel={tb("find.back")}
      dock={<Button label={tb("listed.go")} icon="search" onPress={props.onGo} testID="ask-go" />}
      testID="ask"
    >
      <View style={styles.lines}>
        <Txt variant="title">{tb("listed.heading")}</Txt>
        <Txt>{tb("listed.intro")}</Txt>
      </View>
      <WordsField
        label={tb("listed.product")}
        words={props.words}
        onWords={props.onWords}
        onSearch={props.onGo}
        maxLength={MOST_WORDS}
        voice={props.voice ?? undefined}
        autoFocus={props.autoFocus}
        example={tb("listed.example")}
        error={refused.words ?? undefined}
        attempt={props.attempt}
        testID="ask-words"
      />
      <View style={styles.stack}>
        <TextField
          label={tb("listed.price")}
          value={props.price}
          onChange={(text) => {
            props.onPrice(budgetEdited(props.price, text));
          }}
          onSubmit={props.onGo}
          suffix={CURRENCY}
          keyboardType="number-pad"
          returnKeyType="search"
          hint={props.priceHint ?? undefined}
          error={refused.price ?? undefined}
          focusOnError={refused.words === null}
          attempt={props.attempt}
          testID="ask-price"
        />
        <Private>{tb("listed.private")}</Private>
      </View>
      {zones === null ? null : (
        <View style={styles.line} testID="ask-zones">
          <Icon name="pin" color={color.forest} size={20} />
          {zones.length === 0 ? null : (
            <Txt variant="strong" tone="forest" style={styles.grow}>
              {zonesLine(zones)}
            </Txt>
          )}
          <Link
            label={tb(zones.length === 0 ? "listed.chooseZones" : "listed.change")}
            accessibilityLabel={tb("listed.zonesSpoken")}
            role="button"
            onPress={props.onZones}
            testID="ask-zones-change"
          />
        </View>
      )}
    </Screen>
  );
}

/** What was asked, on every page that answers it, and the way to change it. */
export type AskedView = { words: string; price: Said };

function Asked({ asked, held = false, onEdit }: { asked: AskedView; held?: boolean; onEdit?: () => void }) {
  return (
    <View style={styles.asked} testID="listed-asked">
      <View style={styles.grow}>
        <Txt variant="strong" accessibilityRole="text">
          {asked.words}
        </Txt>
        <Txt variant="sub" accessibilityLabel={asked.price.spoken}>
          {asked.price.text}
          <Room />
        </Txt>
      </View>
      {onEdit ? (
        <Link
          label={tb("listed.edit")}
          accessibilityLabel={tb("listed.editSpoken")}
          role="button"
          onPress={onEdit}
          disabled={held}
          testID="listed-edit"
        />
      ) : null}
    </View>
  );
}

/** One product at one shop. */
export type ListedView = {
  /** Its price's id. */
  id: string;
  entry: BuyerEntry;
  amount: Said;
  /** « 2 pièces : 250 000 F CFA », when several were asked. */
  total: Said | null;
  /** « Wend Électronique · Pissy ». */
  shop: string;
  /** « Prix confirmé aujourd'hui à 08:40 ». */
  confirmed: Said;
};

function ListedCard({ one, onOpen }: { one: ListedView; onOpen: (id: string) => void }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={() => {
        onOpen(one.id);
      }}
      accessibilityRole="button"
      accessibilityLabel={[
        one.entry.title,
        one.amount.spoken,
        one.total?.spoken,
        one.shop,
        one.confirmed.spoken,
        entryPhotoSpoken(one.entry),
      ]
        .filter(Boolean)
        .join(". ")}
      style={({ pressed }) => [styles.card, stacked && styles.cardStacked, pressed && styles.pressed]}
      testID={`listed-${one.id}`}
    >
      <EntryPhoto entry={one.entry} size="row" quiet />
      <View style={stacked ? undefined : styles.grow}>
        <Txt variant="section" accessibilityRole="text">
          {one.amount.text}
          <Room />
        </Txt>
        {one.total ? <Txt variant="sub">{one.total.text}</Txt> : null}
        <Txt variant="strong">{one.entry.title}</Txt>
        <Txt variant="sub">{one.shop}</Txt>
        <Txt variant="sub">{one.confirmed.text}</Txt>
      </View>
      {stacked ? null : <Icon name="forward" color={color.ink} />}
    </Pressable>
  );
}

/** Why there's nothing to show yet. */
export type ListedStopped =
  | { kind: "loading" }
  | { kind: "offline" | "failed"; onRetry: () => void }
  /** Too many searches: the server's wait, in words. */
  | { kind: "limited"; title: string; onRetry: () => void }
  | { kind: "noZones"; onZones: () => void };

function Stopped({ stopped }: { stopped: ListedStopped }) {
  if (stopped.kind === "loading")
    return (
      <Txt variant="sub" accessibilityLiveRegion="polite" testID="listed-loading">
        {tb("listed.loading")}
      </Txt>
    );
  if (stopped.kind === "noZones")
    return (
      <StatusCard icon="pin" title={tb("listed.noZones")} testID="listed-no-zones">
        <Txt>{tb("listed.noZonesBody")}</Txt>
        <Button label={tb("listed.chooseZones")} onPress={stopped.onZones} testID="listed-choose-zones" />
      </StatusCard>
    );
  return (
    <FailurePanel
      tone={stopped.kind === "limited" ? "wait" : "stopped"}
      icon={stopped.kind === "offline" ? "offline" : stopped.kind === "limited" ? "clock" : "warning"}
      title={
        stopped.kind === "limited"
          ? stopped.title
          : tb(stopped.kind === "offline" ? "listed.offlineTitle" : "listed.failedTitle")
      }
      retry={{ label: tb("find.retry"), onPress: stopped.onRetry, testID: "listed-retry" }}
      testID="listed-stopped"
    >
      {tb(stopped.kind === "offline" ? "listed.offlineBody" : "listed.failedBody")}
    </FailurePanel>
  );
}

/** Who would receive the request, and what they'd see of it (T8, T14). */
export type RequestView = {
  /** « Demander un meilleur prix ? », « À quelles boutiques ? ». */
  title: string | null;
  /** The categories to choose from, for a product the catalog doesn't know. */
  categories: { items: readonly { id: string; name: string }[]; chosen: string | null } | null;
  /** « Les 5 boutiques qui le vendent recevront ta demande… ». */
  who: string | null;
  /** « Elles verront : Téléviseur 43 pouces, neuf, 1 pièce. », and « Elles ne voient ni ton prix, ni ton nom. »; null
   * while nobody would receive it. */
  seen: { shown: string; hidden: string } | null;
  /** What the buyer added, as shops read it; none before they did. */
  rows: readonly { label: string; value: string; testID: string }[];
  description: string | null;
  photo: boolean;
  /** Whether they added anything: the way to change it. */
  precised: boolean;
  /** The product isn't the one meant: the others found, in the server's order. */
  products: { items: readonly { id: string; title: string; line: string }[]; chosen: string } | null;
};

export type ListedPageProps = {
  onBack: () => void;
  asked: AskedView;
  onEdit: () => void;
  stopped: ListedStopped | null;
  /** What shops list at that price; empty when there's none. */
  items: readonly ListedView[];
  /** « 50 produits affichés… », when there are more. */
  capped: string | null;
  onOpen: (id: string) => void;
  /** With nothing at that price: why, and the request that may go. */
  ask: {
    title: string;
    body: string | null;
    request: RequestView;
    /** The product needs a detail before it can go. */
    needs: boolean;
    /** Whom it would reach is being read: `who` says it once it's known. */
    counting: boolean;
    /** Why that couldn't be read, or what stopped the last press. */
    notice: ReactNode;
    /** « Envoyer ma demande », or « Compléter ma demande » when the product needs a detail first. */
    send: { label: string; onPress: () => void; disabled: boolean; busy: boolean };
    /** « Ajouter une zone » in its place, when no shop of these zones would receive it. */
    onZones: (() => void) | null;
    /** « Changer mon prix », « Changer ma recherche ». */
    other: string;
    /** Held after a try that may have gone (T54): the next one is the same request. */
    held: boolean;
    onPrecise: () => void;
    onCategory: (id: string) => void;
    onProduct: (id: string) => void;
    onProducts: () => void;
  } | null;
};

function Request({ ask }: { ask: NonNullable<ListedPageProps["ask"]> }) {
  const { request, held } = ask;
  return (
    <Card testID="listed-request">
      {request.title ? <Txt variant="section">{request.title}</Txt> : null}
      {request.categories ? (
        <View
          style={styles.chips}
          accessibilityRole="radiogroup"
          accessibilityLabel={request.title ?? undefined}
          testID="listed-categories"
        >
          {request.categories.items.map((one) => (
            <Chip
              key={one.id}
              role="radio"
              label={one.name}
              checked={one.id === request.categories?.chosen}
              disabled={held}
              onPress={() => {
                ask.onCategory(one.id);
              }}
              testID={`listed-category-${one.id}`}
            />
          ))}
        </View>
      ) : null}
      {request.who ? (
        <Txt accessibilityLiveRegion="polite" testID="listed-who">
          {request.who}
        </Txt>
      ) : null}
      {ask.counting ? (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="listed-counting">
          {tb("publish.counting")}
        </Txt>
      ) : null}
      {ask.needs ? <Txt testID="listed-needs">{tb("listed.needs")}</Txt> : null}
      {request.seen || request.precised ? (
        <View style={styles.stack}>
          {request.seen ? (
            <Txt variant="sub" testID="listed-seen">
              {request.seen.shown}
            </Txt>
          ) : null}
          {request.rows.length > 0 ? <Rows bare rows={request.rows} /> : null}
          {request.description ? <Txt testID="listed-description">{request.description}</Txt> : null}
          {request.photo ? <Txt variant="sub">{tb("listed.photo")}</Txt> : null}
          {request.seen ? <Private>{request.seen.hidden}</Private> : null}
        </View>
      ) : null}
      {request.products ? (
        request.products.items.length > 0 ? (
          <View accessibilityRole="radiogroup" accessibilityLabel={tb("listed.whichProduct")} testID="listed-products">
            <Txt variant="strong">{tb("listed.whichProduct")}</Txt>
            {request.products.items.map((one) => (
              <RadioRow
                key={one.id}
                label={one.title}
                line={one.line}
                checked={one.id === request.products?.chosen}
                disabled={held}
                onPress={() => {
                  ask.onProduct(one.id);
                }}
                testID={`listed-product-${one.id}`}
              />
            ))}
          </View>
        ) : (
          <Link
            label={tb("listed.otherProduct")}
            role="button"
            onPress={ask.onProducts}
            disabled={held}
            testID="listed-other-product"
          />
        )
      ) : null}
      {request.seen || request.precised ? (
        <Link
          label={tb(request.precised ? "listed.preciseMore" : "listed.precise")}
          role="button"
          onPress={ask.onPrecise}
          disabled={held}
          testID="listed-precise"
        />
      ) : null}
    </Card>
  );
}

/** B05 · Trouvé à ton prix, Pas encore à ton prix, Aucune boutique ne l'affiche. */
export function ListedPage(props: ListedPageProps) {
  const { ask, items, stopped } = props;
  const found = !stopped && !ask;
  const heading = found ? tb("listed.found") : (ask?.title ?? null);
  // Said once it's known, and again when it changes.
  useAnnounce(stopped ? null : heading, [heading, ask?.body].filter(Boolean).join(". "));
  return (
    <Screen
      title={tb("find.title")}
      onBack={props.onBack}
      backLabel={tb("find.back")}
      dock={
        ask && !stopped ? (
          <View style={styles.stack}>
            {ask.onZones ? (
              <Button label={tb("publish.addOne")} onPress={ask.onZones} testID="listed-zones" />
            ) : (
              <Button
                label={ask.send.label}
                onPress={ask.send.onPress}
                disabled={ask.send.disabled}
                busy={ask.send.busy}
                busyLabel={tb("listed.sending")}
                testID="listed-send"
              />
            )}
            <Button kind="text" label={ask.other} onPress={props.onEdit} disabled={ask.held} testID="listed-other" />
          </View>
        ) : undefined
      }
      testID={stopped ? "listed-waiting" : found ? "listed" : "listed-none"}
    >
      <Asked asked={props.asked} held={ask?.held ?? false} onEdit={props.onEdit} />
      {stopped ? (
        <Stopped stopped={stopped} />
      ) : (
        <>
          <View style={styles.lines}>
            <Txt variant="title">{heading}</Txt>
            {ask?.body ? <Txt>{ask.body}</Txt> : null}
          </View>
          {ask ? (
            <>
              {ask.notice}
              <Request ask={ask} />
            </>
          ) : (
            <View style={styles.cards}>
              {items.map((one) => (
                <ListedCard key={one.id} one={one} onOpen={props.onOpen} />
              ))}
            </View>
          )}
          {props.capped ? (
            <Txt variant="sub" testID="listed-capped">
              {props.capped}
            </Txt>
          ) : null}
        </>
      )}
    </Screen>
  );
}

/** A request that may have gone, as it went. */
export type SentView = { title: string; line: string; description: string | null };

/** B05 · Envoi non confirmé: that request, and « Réessayer », which sends it again and never twice (T54). Nothing of it
 * changes meanwhile. */
export function SentPage({
  onBack,
  asked,
  sent,
  notice,
  waiting,
  busy,
  onAgain,
}: {
  onBack: () => void;
  asked: AskedView;
  sent: SentView;
  /** What's known of it; null while it goes again. */
  notice: ReactNode;
  /** Too many tries: until the server's wait is over. */
  waiting: boolean;
  busy: boolean;
  onAgain: () => void;
}) {
  return (
    <Screen
      title={tb("find.title")}
      onBack={onBack}
      backLabel={tb("find.back")}
      dock={
        <Button
          label={tb("publish.retry")}
          onPress={onAgain}
          disabled={waiting}
          busy={busy}
          busyLabel={tb("listed.sending")}
          testID="publish-retry"
        />
      }
      testID="listed-sent"
    >
      <Asked asked={asked} />
      {notice}
      <Card testID="listed-request">
        <Txt variant="strong">{sent.title}</Txt>
        <Txt variant="sub">{sent.line}</Txt>
        {sent.description ? <Txt testID="listed-description">{sent.description}</Txt> : null}
      </Card>
    </Screen>
  );
}

export type ListedOneProps = {
  /** The page it belongs to: Trouve-moi ça, or its shop's. */
  header: { title: string; back: string };
  onBack: () => void;
  /** Null while it's read, or once it's gone. */
  one: {
    entry: BuyerEntry;
    amount: Said;
    /** « 2 pièces : 140 000 F CFA », when several were asked. */
    total: Said | null;
    /** The shop changed its price since the buyer found it. */
    moved: Said | null;
    /** « En stock · confirmé aujourd'hui à 08:40 ». */
    says: Said;
    shop: { name: string; zone: string };
    told: ShopSaysView | null;
    /** « Réserver »; the shop's page instead, when none can be reserved. */
    reservable: boolean;
    /** « 5 pièces au plus par réservation. », when more were asked for. */
    most: string | null;
  } | null;
  stopped: DayStopped | { kind: "gone" } | null;
  /** Its price is no longer there: where to go. */
  gone: { label: string; onPress: () => void };
  onShop: () => void;
  /** Null offline, where it's held (T52). */
  onReserve: (() => void) | null;
  /** « Comparer avec d'autres boutiques », under it all; none without it. */
  onCompare?: (() => void) | undefined;
};

/** B05 · Un produit trouvé: this product at this shop; and a shop's own product (ADR-100). */
export function ListedOne({ header, onBack, one, stopped, gone, onShop, onReserve, onCompare }: ListedOneProps) {
  if (!one || stopped)
    return (
      <Screen
        title={header.title}
        onBack={onBack}
        backLabel={header.back}
        dock={
          stopped?.kind === "gone" ? (
            <Button label={gone.label} onPress={gone.onPress} testID="listed-back-results" />
          ) : undefined
        }
        testID="listed-one-waiting"
      >
        {stopped?.kind === "gone" ? (
          <StatusCard icon="info" title={tb("reserve.priceGone")} testID="listed-gone" />
        ) : (
          <PriceStopped stopped={stopped ?? { kind: "loading" }} />
        )}
      </Screen>
    );
  return (
    <Screen
      title={header.title}
      onBack={onBack}
      backLabel={header.back}
      dock={
        one.reservable ? (
          <Button
            label={tb("reserve.action")}
            onPress={() => onReserve?.()}
            disabled={onReserve === null}
            testID="listed-reserve"
          />
        ) : (
          <Button label={tb("shop.open")} onPress={onShop} testID="listed-open-shop" />
        )
      }
      testID="listed-one"
    >
      <EntryPhotos entry={one.entry} size="card" />
      <View style={styles.lines}>
        <Txt variant="title">
          {one.entry.title}
          <Room />
        </Txt>
        <Txt variant="price" accessibilityRole="text" accessibilityLabel={one.amount.spoken}>
          {one.amount.text}
        </Txt>
        {one.moved ? (
          <Txt variant="strong" accessibilityLabel={one.moved.spoken} testID="listed-moved">
            {one.moved.text}
          </Txt>
        ) : null}
        {one.total ? <Txt accessibilityLabel={one.total.spoken}>{one.total.text}</Txt> : null}
        <Txt variant="sub" accessibilityLabel={one.says.spoken}>
          {one.says.text}
        </Txt>
      </View>
      <Card testID="listed-shop">
        <View style={styles.line}>
          <Icon name="shop" color={color.forest} />
          <View style={styles.grow}>
            <Txt variant="strong">{one.shop.name}</Txt>
            <Txt variant="sub">{one.shop.zone}</Txt>
          </View>
          {one.reservable ? (
            <Link
              label={tb("listed.seeShop")}
              accessibilityLabel={tb("daily.shopOf", { shop: one.shop.name })}
              onPress={onShop}
              testID="listed-see-shop"
            />
          ) : null}
        </View>
        {one.told ? <ShopSays says={one.told} testID="listed-says" /> : null}
      </Card>
      {one.reservable && one.most ? <Txt testID="listed-most">{one.most}</Txt> : null}
      {!one.reservable ? null : onReserve ? (
        <Txt variant="sub">{tb("listed.counter")}</Txt>
      ) : (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="listed-offline">
          {tb("reserve.offlineBody")}
        </Txt>
      )}
      {onCompare ? <Link label={tb("shop.compare")} chevron onPress={onCompare} testID="listed-compare" /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  lines: { gap: 4 },
  stack: { gap: 8 },
  cards: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  asked: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: hairline.row,
  },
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
  cardStacked: { flexDirection: "column", alignItems: "flex-start" },
  pressed: { backgroundColor: ground.panel },
});
