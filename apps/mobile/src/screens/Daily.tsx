// Le Prix du Jour for a buyer or a guest (Stage 3, slice 4a; ux §08; spec §6; cat §9; T2, T4, T17, T19,
// T66; docs/plans/stage-3-app-compare.md), handoff 6's pages in the look of the founder's mockups of 29 December 2026,
// the product's photo first and each price on a card (ADR-088; docs/plans/stage-6-app-photos-first.md):
// - B10 / Produits: the zones, « Quel produit cherches-tu ? », then the packs followed, two cards to a row, each as
//   Accueil draws it (src/screens/PackTile.tsx); one line each at large text.
// - B11 / Plusieurs prix, Un seul prix: the pack's photo across the page, its name, the zones, how many shops and their
//   prices' range, then each shop's price, when it was confirmed and one button on a card, drawn the same for every shop,
//   so the look recommends nobody: « Réserver » where the server says one can be reserved (slice 7; FQ111), « Voir la
//   boutique » elsewhere; then « Créer une alerte de prix » (slice 8). The heart comes with slice 9.
// - B11 / Aucun prix: said once, with « Demander le prix » (src/screens/Ask.tsx) and « Élargir mes zones »,
//   which adds zones to this comparison alone.
// - Nothing found, another format, a pack no longer followed, no zone chosen, offline: built from
//   components. « Proposer ce produit » (FQ68) waits for a suggestion that says where it came from.
// The flow (src/daily/DayFlow.tsx) holds every piece of state and src/daily/dayWords.ts the words.
import { Pressable, StyleSheet, View } from "react-native";

import { MOST_MESSAGE } from "../api/guidance.ts";
import type { BuyerEntry } from "../api/requests.ts";
import { tb } from "../copy/index.ts";
import type { AskWords } from "../daily/askWords.ts";
import { zonesText, type DayPricesView, type DayPriceView, type HomePackView } from "../daily/dayWords.ts";
import type { Said } from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Card, FailurePanel, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { RowLink } from "../ui/RowLink.tsx";
import { Screen } from "../ui/Screen.tsx";
import { SearchField } from "../ui/TextField.tsx";
import { color, hairline, touch } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { Ask, type AskAction } from "./Ask.tsx";
import { DayMicButton, DayMicLine, Help, type DayHelp, type DayMic } from "./DayGuided.tsx";
import { EntryPhotos, severalPhotos } from "./Find.tsx";
import { KeptLine, PageHeart, type HeartProps } from "./Heart.tsx";
import { PackTile } from "./PackTile.tsx";

/** What stands in place of the page. */
export type DayStopped =
  | { kind: "loading" }
  | { kind: "offline" | "failed"; onRetry: () => void }
  /** No zone chosen: nowhere to compare. */
  | { kind: "noZones"; onZones: () => void }
  /** Le Prix du Jour doesn't follow the pack, or it isn't in the catalog (T7): said alike. */
  | { kind: "notFollowed"; onOthers: () => void };

/** The page as last read, offline or after a failed read again: when it was read (T49, T52). `reading`: an old
 * copy while it's read again, which says its age and nothing more. */
export type DayStale = { reason: "offline" | "failed" | "reading"; refreshedAt: Said | null; onRetry: () => void };

/** `loading`, `failed`, `noZones`: what the page is waiting for, couldn't read, and needs zones for, in its own
 * words. */
export function Stopped({
  stopped,
  loading = tb("daily.loading"),
  failed = tb("daily.failed"),
  noZones = tb("daily.noZones"),
}: {
  stopped: DayStopped;
  loading?: string;
  failed?: string;
  noZones?: string;
}) {
  switch (stopped.kind) {
    case "loading":
      return (
        <Txt variant="sub" accessibilityLiveRegion="polite" testID="day-loading">
          {loading}
        </Txt>
      );
    case "noZones":
      return (
        <>
          <Txt testID="day-no-zones">{noZones}</Txt>
          <Button label={tb("daily.chooseZones")} onPress={stopped.onZones} testID="day-choose-zones" />
        </>
      );
    case "notFollowed":
      return (
        <>
          <Txt variant="strong" testID="day-not-followed">
            {tb("daily.notFollowed")}
          </Txt>
          <Link label={tb("daily.others")} onPress={stopped.onOthers} testID="day-others" />
        </>
      );
    default:
      return (
        <FailurePanel
          look="notice"
          tone="stopped"
          icon={stopped.kind === "offline" ? "offline" : "warning"}
          title={failed}
          retry={{ label: tb("receipt.retry"), onPress: stopped.onRetry, testID: "day-retry" }}
          testID={`day-${stopped.kind}`}
        >
          {tb("receipt.failedBody")}
        </FailurePanel>
      );
  }
}

/** `failed`: what couldn't be read again; `body`: what its age means, null when the words say enough. */
export function Stale({
  stale,
  failed = tb("daily.failed"),
  body = tb("daily.stale"),
}: {
  stale: DayStale;
  failed?: string;
  body?: string | null;
}) {
  if (stale.reason === "reading")
    return stale.refreshedAt ? (
      <Txt variant="sub" accessibilityLabel={stale.refreshedAt.spoken} testID="day-read-at">
        {stale.refreshedAt.text}
      </Txt>
    ) : null;
  return (
    <FailurePanel
      look="notice"
      tone="wait"
      icon={stale.reason === "offline" ? "offline" : "warning"}
      title={stale.reason === "offline" ? tb("home.offlineTitle") : failed}
      when={stale.refreshedAt ?? undefined}
      retry={{ label: tb("receipt.retry"), onPress: stale.onRetry, testID: "day-stale-retry" }}
      testID="day-stale"
    >
      {body ?? undefined}
    </FailurePanel>
  );
}

const Zones = ({ zones }: { zones: readonly string[] }) => (
  <Txt variant="sub" testID="day-zones">
    {zonesText(zones)}
  </Txt>
);

const Widen = ({ onPress }: { onPress: () => void }) => (
  <Link label={tb("daily.widen")} onPress={onPress} testID="day-widen" />
);

/** One pack at large text (B10, B04), where two cards side by side have no room: its words, the whole line its target.
 * B11 has its photo. */
export function PackLine({ pack, onOpen }: { pack: HomePackView; onOpen: (id: string) => void }) {
  return (
    <Pressable
      onPress={() => {
        onOpen(pack.id);
      }}
      accessibilityRole="button"
      accessibilityLabel={pack.spoken}
      testID={`day-pack-${pack.id}`}
      style={({ pressed }) => [styles.pack, pressed && styles.pressed]}
    >
      <View style={styles.words}>
        <Txt variant="strong">{pack.entry.title}</Txt>
        {pack.detail === "" ? null : <Txt variant="sub">{pack.detail}</Txt>}
        <Txt testID={`day-pack-${pack.id}-prices`}>{pack.line}</Txt>
        {pack.confirmed ? <Txt variant="sub">{pack.confirmed}</Txt> : null}
      </View>
      <Icon name="forward" color={color.ink} />
    </Pressable>
  );
}

/** B10's packs, two to a row (ADR-088). */
function Packs({ packs, onOpen }: { packs: readonly HomePackView[]; onOpen: (id: string) => void }) {
  const stacked = useStacked();
  if (stacked)
    return (
      <View>
        {packs.map((pack) => (
          <PackLine key={pack.id} pack={pack} onOpen={onOpen} />
        ))}
      </View>
    );
  const rows = packs.flatMap((pack, index) => (index % 2 === 0 ? [[pack, packs[index + 1]] as const] : []));
  return (
    <View style={styles.stack}>
      {rows.map(([left, right]) => (
        <View key={left.id} style={styles.pair}>
          <PackTile pack={left} across onOpen={onOpen} />
          {right ? (
            <PackTile pack={right} across onOpen={onOpen} />
          ) : (
            <View style={styles.half} testID="day-row-rest" />
          )}
        </View>
      ))}
    </View>
  );
}

export type DayListProps = {
  onBack: () => void;
  zones: readonly string[];
  /** What's typed: it shortens the list on the phone; only words asked for go further. */
  words: string;
  onWords: (words: string) => void;
  /** The packs to show; null until they're read. */
  packs: readonly HomePackView[] | null;
  /** None in the format typed: these are the product's others. */
  otherFormats: boolean;
  /** « 50 produits affichés… », when more answer what's typed. */
  capped: string | null;
  /** Whether anything is followed at all. */
  followed: boolean;
  stopped: DayStopped | null;
  stale: DayStale | null;
  onOpen: (id: string) => void;
  /** « Élargir mes zones », once zones were added, to change them. */
  onWiden: (() => void) | null;
  /** The keyboard's search key. */
  onSubmit: () => void;
  /** Nothing to list, and why, in one line under « Aucun produit trouvé »; null when there's something, or
   * when « Rechercher » may still find it. */
  missing: string | null;
  /** What helps to find a pack in the buyer's own words, under the field (src/screens/DayGuided.tsx). */
  help: DayHelp | null;
  mic: DayMic;
  /** « Proposer ce produit » when what's typed isn't followed (FQ68); null for a guest, who reads that it
   * needs an account, as in Trouve-moi ça's search. */
  onPropose: (() => void) | null;
};

/** B10 · Produits, Aucun produit, Format non suivi. */
export function DayList(props: DayListProps) {
  const { packs, stopped, missing, mic } = props;
  return (
    <Screen
      title={tb("daily.title")}
      onBack={props.onBack}
      backLabel={tb("daily.back")}
      testID={packs ? "day-list" : "day-list-waiting"}
    >
      {props.stale ? <Stale stale={props.stale} /> : null}
      {props.zones.length > 0 ? (
        <View>
          <Zones zones={props.zones} />
          {props.onWiden ? <Widen onPress={props.onWiden} /> : null}
        </View>
      ) : null}
      {stopped ? <Stopped stopped={stopped} /> : null}
      {packs && !props.followed ? <Txt testID="day-empty">{tb("daily.empty")}</Txt> : null}
      {packs && props.followed ? (
        <>
          <SearchField
            label={tb("daily.search")}
            value={props.words}
            onChange={props.onWords}
            onSubmit={props.onSubmit}
            maxLength={MOST_MESSAGE}
            after={mic.onMic ? <DayMicButton onPress={mic.onMic} /> : null}
            testID="day-search"
          />
          <DayMicLine mic={mic} />
          {props.help ? <Help help={props.help} /> : null}
        </>
      ) : null}
      {packs && props.otherFormats ? <Txt testID="day-other-formats">{tb("daily.otherFormats")}</Txt> : null}
      {packs && packs.length > 0 ? <Packs packs={packs} onOpen={props.onOpen} /> : null}
      {props.capped ? (
        <Txt variant="sub" testID="day-capped">
          {props.capped}
        </Txt>
      ) : null}
      {missing ? (
        <View style={styles.lines}>
          <Txt variant="strong" testID="day-no-match">
            {tb("daily.noMatch")}
          </Txt>
          <Txt variant="sub">{missing}</Txt>
        </View>
      ) : null}
      {missing || props.otherFormats ? (
        props.onPropose ? (
          <Button kind="secondary" label={tb("find.suggest")} onPress={props.onPropose} testID="day-propose" />
        ) : (
          <Txt variant="sub" testID="day-propose-guest">
            {tb("daily.proposeGuest")}
          </Txt>
        )
      ) : null}
    </Screen>
  );
}

/** The pack an alert or a question is about: its photo's place, then its title; the photo under it at large text,
 * and several in a row under it. They open large. */
export function PackHead({ entry, detail }: { entry: BuyerEntry; detail: string }) {
  const large = useStacked();
  const stacked = large || severalPhotos(entry);
  return (
    <View style={stacked ? styles.stack : styles.head} testID="day-head">
      {stacked ? null : <EntryPhotos entry={entry} size="row" />}
      <View style={stacked ? undefined : styles.words}>
        <Txt variant="section">{entry.title}</Txt>
        {detail === "" ? null : <Txt variant="sub">{detail}</Txt>}
      </View>
      {stacked ? <EntryPhotos entry={entry} size="wide" /> : null}
    </View>
  );
}

/** One shop's price on its card: whose it is, the amount in large, the hour it was confirmed, then the one way on. */
function PriceCard({
  price,
  onShop,
  onReserve,
}: { price: DayPriceView } & Pick<DayPricesProps, "onShop" | "onReserve">) {
  const stacked = useStacked();
  return (
    <Card testID={`day-price-${price.id}`}>
      <View accessible accessibilityLabel={price.spoken} testID={`day-price-${price.id}-words`}>
        <Txt variant="strong">{price.shop}</Txt>
        {/* At large text a size smaller, so that the sum and its « F CFA » stay on one line (T51). */}
        <Txt variant={stacked ? "section" : "amount"}>
          {price.amount}
          <Room />
        </Txt>
        <Txt variant="sub">{price.says}</Txt>
      </View>
      {price.reservable ? (
        <Button
          kind="secondary"
          label={tb("reserve.action")}
          spoken={tb("daily.reserveAt", { shop: price.shop })}
          onPress={() => onReserve?.(price.id)}
          disabled={onReserve === null}
          testID={`day-reserve-${price.id}`}
        />
      ) : (
        <Button
          kind="secondary"
          label={tb("shop.open")}
          spoken={tb("daily.shopOf", { shop: price.shop })}
          onPress={() => {
            onShop(price.publicId);
          }}
          testID={`day-shop-${price.id}`}
        />
      )}
    </Card>
  );
}

export type DayPricesProps = {
  onBack: () => void;
  zones: readonly string[];
  /** The pack and its prices; null until they're read, or when it isn't followed. */
  view: DayPricesView | null;
  stopped: DayStopped | null;
  stale: DayStale | null;
  /** No price left to show, from too old a read to say there's none (src/daily/read.ts). */
  unknown: boolean;
  onShop: (publicId: string) => void;
  /** « Réserver » at one of the prices; null offline, where it's held (T52). */
  onReserve: ((priceId: string) => void) | null;
  /** « 1 réponse privée », to read on its own page: never a line of these prices (T11). */
  answers: { line: string; onOpen: () => void } | null;
  /** Without a price: « Demander le prix », or what was sent (slice 5). */
  ask: { words: AskWords; action: AskAction } | null;
  /** Keeps the pack in Favoris (slice 9; B26); null until it's known whether it's kept. */
  heart: HeartProps | null;
  /** « Créer une alerte de prix », or the buyer's own on this pack (slice 8; B25). */
  alert: { own: boolean; onOpen: () => void } | null;
  /** « Élargir mes zones »: without a price, or once zones were added, to change them, also when their
   * prices couldn't be read. */
  onWiden: (() => void) | null;
};

/** B11 · Plusieurs prix, Un seul prix, Aucun prix. */
export function DayPrices(props: DayPricesProps) {
  const { view, stopped } = props;
  return (
    <Screen
      title={tb("daily.title")}
      onBack={props.onBack}
      backLabel={tb("daily.back")}
      action={view && props.heart ? <PageHeart heart={props.heart} /> : undefined}
      testID={view ? "day-prices" : "day-prices-waiting"}
    >
      {props.stale ? <Stale stale={props.stale} /> : null}
      <KeptLine heart={props.heart} />
      {view ? (
        <>
          <EntryPhotos entry={view.entry} size="card" />
          <View testID="day-head">
            <Txt variant="section">
              {view.entry.title}
              <Room />
            </Txt>
            {view.detail === "" ? null : <Txt variant="sub">{view.detail}</Txt>}
          </View>
        </>
      ) : null}
      {stopped?.kind !== "notFollowed" && props.zones.length > 0 ? <Zones zones={props.zones} /> : null}
      {stopped ? <Stopped stopped={stopped} /> : null}
      {view ? (
        <View style={styles.lines}>
          {view.summary ? (
            <>
              <Txt variant="strong" accessibilityLabel={view.summary.spoken} testID="day-summary">
                {view.summary.text}
              </Txt>
              <Txt variant="sub">{tb("daily.retail")}</Txt>
            </>
          ) : props.unknown ? null : (
            <Txt variant="strong" testID="day-none">
              {tb("daily.noneHere")}
            </Txt>
          )}
        </View>
      ) : null}
      {props.answers ? (
        <RowLink title={props.answers.line} onPress={props.answers.onOpen} testID="day-answers" />
      ) : null}
      {props.ask ? <Ask {...props.ask} answered={props.answers !== null} /> : null}
      {view && view.prices.length > 0 ? (
        <View style={styles.stack}>
          {view.prices.map((price) => (
            <PriceCard key={price.id} price={price} onShop={props.onShop} onReserve={props.onReserve} />
          ))}
        </View>
      ) : null}
      {view?.capped ? (
        <Txt variant="sub" testID="day-prices-capped">
          {view.capped}
        </Txt>
      ) : null}
      {props.alert ? (
        <Link
          label={tb(props.alert.own ? "alerts.own" : "alerts.new")}
          onPress={props.alert.onOpen}
          testID="day-alert"
        />
      ) : null}
      {props.onWiden ? <Widen onPress={props.onWiden} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  lines: { gap: 2 },
  words: { flex: 1, gap: 2 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  // At large text: handoff 6's lines, a rule after each.
  pack: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: touch,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: hairline.row,
  },
  pressed: { opacity: 0.7 },
  // Two cards to a row, as tall as one another.
  pair: { flexDirection: "row", gap: 12 },
  half: { flex: 1 },
});
