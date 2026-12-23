// B09 · the buyer's comparison and one offer (ux §06, §07, §23; spec §5; T8, T14, T26, T27, T28, T71,
// T72, T73; FQ61, FQ69; docs/plans/stage-2-app-offers.md, part 6b), as the frames draw them:
// - F03 · Comparer (`CompareOffers`): "Comparer les offres", the request's product and quantity, the
//   buyer's own budget (T8: theirs alone), and one card per offer with the same fields in the same
//   order and no ranking (T73): « Offre privée » or « Alternative », the state's badge when it isn't
//   active, the product as the offer names it with its catalog photo labelled (T71, T72), the branch,
//   the total for the requested quantity, État, Garantie, Frais, Disponibilité, the validity, and
//   "Voir cette offre". F31: the offers for an earlier version apart, after "Ta recherche a changé".
//   F03 draws no sort: handoff 4's part 3 draws it (F25), the order shown on an outlined button that
//   opens « Trier les offres » in a sheet, and "Voir cette offre" as an outlined button, held while
//   offline over the last answer, each card marked « Données du dernier affichage » (F26).
// - F29 · Offre, F30 · Alternative, F33 · Offre modifiée, F34 · Offre expirée, F32 · Offre retirée
//   (`TheirOfferPage`); reserved and suspended built from components; from handoff 4's part 3, the
//   decline asked first in a sheet (F27), declined (F28), not there with the way back to the
//   request (F29), and another offer reserved (F30).
// "Réserver" (slice 7a) is the dock of an active offer once its newer version was checked, while its
// request is open; while another offer of the request is reserved it gives way to a note, built from
// components (the server refuses it then). "Poser une question privée" (6c) opens B09 / Conversation
// (src/screens/Thread.tsx), with F29's speech bubble (the message icon the founder approved with
// handoff 4's part 3). Every word comes from src/requests/matchWords.ts; these screens only draw it.
import { formatAmount } from "@monbro/domain/format";
import { Image } from "expo-image";
import { useRef, type ComponentRef, type ReactNode, type RefObject } from "react";
import { StyleSheet, View, type Pressable } from "react-native";

import type { TheirOffer } from "../api/matches.ts";
import { tb } from "../copy/index.ts";
import {
  alternativeOf,
  availabilityWord,
  changesOf,
  isHistory,
  kindBadge,
  mayDecline,
  place,
  placeAndProduct,
  priceRowsOf,
  productLine,
  stateAt,
  stateBadge,
  statusOf,
  termsRowsOf,
  totalLabel,
  totalSpoken,
  validityOf,
  type CompareView,
  type MatchCardView,
  type RequestFacts,
  type Said,
} from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { color, hairline, radius } from "../ui/theme.ts";
import { Txt } from "../ui/Txt.tsx";
import { MediaHead } from "./Find.tsx";
import { DateLine, PrivateBudget } from "./Publish.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

/** What stopped a read: being read, offline or failed with nothing shown yet, or not there (T7). */
/** A read stopped with nothing to show: the offer, or the request itself, not there (T7). */
export type CompareStopped =
  { kind: "loading" } | { kind: "offline" } | { kind: "failed" } | { kind: "gone" } | { kind: "requestGone" };

/** A read again that stopped while the last answer shows: offline with its time (T52), or failed. */
export type CompareStale = { kind: "offline"; stale: Stale } | { kind: "failed"; onRetry: () => void };

function Badges({ badge, state, testID }: { badge: string; state: string | null; testID: string }) {
  return (
    <View style={styles.badges}>
      <Badge label={badge} testID={`${testID}-kind`} />
      {state ? <Badge label={state} testID={`${testID}-state`} /> : null}
    </View>
  );
}

/** The product as the offer names it, beside its catalog photo labelled (T71, T72), as part 3's
 * F25 to F28 draw the head. */
function ProductHead({
  title,
  photo,
  lines,
  testID,
}: {
  title: string;
  photo: TheirOffer["variant"];
  lines: readonly string[];
  testID: string;
}) {
  return (
    <MediaHead photo={photo} testID={testID}>
      <Txt variant="section">{title}</Txt>
      {lines.map((line) => (
        <Txt key={line} variant="sub">
          {line}
        </Txt>
      ))}
    </MediaHead>
  );
}

/** One of B09 / Comparer's cards (F03): the same fields, in the same order, on every card (T73).
 * `stale`: offline over the last answer, the card says so in words and its offer waits for a fresh
 * read (F26). */
function MatchCard({ view, onOpen, stale }: { view: MatchCardView; onOpen: (id: string) => void; stale: boolean }) {
  return (
    <Card testID={`compare-card-${view.id}`}>
      <Badges badge={view.badge} state={view.state} testID={`compare-card-${view.id}`} />
      <ProductHead title={view.title} photo={view.photo} lines={[view.place]} testID={`compare-head-${view.id}`} />
      {stale ? (
        <View style={styles.badges}>
          <Badge label={tb("compare.staleBadge")} testID={`compare-stale-${view.id}`} />
        </View>
      ) : null}
      <View accessible accessibilityLabel={view.totalSpoken}>
        <Txt variant="sub" style={styles.semibold}>
          {view.totalLabel}
        </Txt>
        <Txt variant="section" testID={`compare-total-${view.id}`}>
          {view.total.text}
        </Txt>
      </View>
      <Rows bare rows={view.rows} testID={`compare-rows-${view.id}`} />
      <DateLine text={view.expires.text} spoken={view.expires.spoken} testID={`compare-expires-${view.id}`} />
      <Button
        kind="secondary"
        label={tb("compare.see")}
        spoken={view.see}
        disabled={stale}
        onPress={() => {
          onOpen(view.id);
        }}
        testID={`compare-open-${view.id}`}
      />
    </Card>
  );
}

export type CompareProps = {
  onBack: () => void;
  /** The request and its offers; null while read, or when the read stopped with nothing to show. */
  view: CompareView | null;
  /** The buyer's own budget for the quantity (T8: theirs alone), while the request is open. */
  budget: { amount: number; quantity: number } | null;
  stopped?: CompareStopped | null | undefined;
  stale?: CompareStale | null | undefined;
  onRetry: () => void;
  sort: {
    value: "received" | "total" | "recent";
    open: boolean;
    onOpen: () => void;
    /** « Fermer », Back or the shade: the order stays. */
    onClose: () => void;
    onChoose: (value: "received" | "total" | "recent") => void;
  };
  onOpen: (offerId: string) => void;
};

const SORT_OPTIONS = ["received", "total", "recent"] as const;

/** The order shown on an outlined button, and « Trier les offres » in a sheet over the comparison
 * (handoff 4's part 3, F25): one order at a time, chosen at once; « Fermer », Back or the shade leave
 * it; focus comes back to the button. */
function SortChoice({ sort }: { sort: CompareProps["sort"] }) {
  const opener = useRef<ComponentRef<typeof Pressable>>(null);
  const shown = tb(`compare.sorts.${sort.value}`);
  return (
    <>
      <Button
        kind="secondary"
        icon="sort"
        label={shown}
        spoken={`${tb("compare.sort")}, ${shown}`}
        onPress={sort.onOpen}
        ref={opener}
        testID="compare-sort"
      />
      <Sheet
        open={sort.open}
        title={tb("compare.sort")}
        onClose={sort.onClose}
        returnTo={opener}
        testID="compare-sort-sheet"
      >
        <View accessibilityRole="radiogroup" accessibilityLabel={tb("compare.sort")} testID="compare-sort-options">
          {SORT_OPTIONS.map((value) => (
            <RadioRow
              key={value}
              label={tb(`compare.sorts.${value}`)}
              checked={value === sort.value}
              onPress={() => {
                sort.onChoose(value);
              }}
              testID={`compare-sort-${value}`}
            />
          ))}
        </View>
        <Button kind="text" label={tb("compare.sortClose")} onPress={sort.onClose} testID="compare-sort-close" />
      </Sheet>
    </>
  );
}

/** B09 / Comparer (F03, F31; F25, F26). */
export function CompareOffers(props: CompareProps) {
  const { view } = props;
  const none = view !== null && view.current.length === 0 && view.older.length === 0;
  const stale = props.stale?.kind === "offline";
  return (
    <Screen
      title={tb("mine.detailTitle")}
      onBack={props.onBack}
      backLabel={tb("compare.back")}
      tabbed
      testID={view ? "compare" : "compare-waiting"}
    >
      {props.stale?.kind === "offline" ? <StalePanel stale={props.stale.stale} id="compare" look="notice" /> : null}
      {props.stale?.kind === "failed" ? (
        <FailurePanel
          tone="stopped"
          look="notice"
          icon="warning"
          title={tb("compare.failedTitle")}
          retry={{ label: tb("compare.retry"), onPress: props.stale.onRetry, testID: "compare-retry" }}
          testID="compare-failed"
        >
          {tb("compare.failedBody")}
        </FailurePanel>
      ) : null}
      <Txt variant="title" accessibilityRole="header">
        {tb("compare.title")}
      </Txt>
      {view ? (
        <Txt variant="sub" testID="compare-line">
          {view.line}
        </Txt>
      ) : null}
      <Waiting stopped={props.stopped} onRetry={props.onRetry} one={false} />
      {view?.changed ? (
        <StatusCard icon="clock" title={tb("compare.changedTitle")} edge="confirmed" testID="compare-changed">
          <Txt>{view.changed}</Txt>
        </StatusCard>
      ) : null}
      {view && props.budget ? <PrivateBudget budget={props.budget.amount} quantity={props.budget.quantity} /> : null}
      {view && !none ? <SortChoice sort={props.sort} /> : null}
      {none ? (
        <StatusCard icon="clock" title={tb("compare.noneTitle")} testID="compare-none">
          <Txt>{tb("compare.noneBody")}</Txt>
        </StatusCard>
      ) : null}
      {view?.current.map((card) => (
        <MatchCard key={card.id} view={card} onOpen={props.onOpen} stale={stale} />
      ))}
      {view?.older.map((group) => (
        <View key={group.revision} style={styles.group}>
          <Txt variant="section" accessibilityRole="header" testID={`compare-older-${String(group.revision)}`}>
            {group.heading}
          </Txt>
          {group.cards.map((card) => (
            <MatchCard key={card.id} view={card} onOpen={props.onOpen} stale={stale} />
          ))}
        </View>
      ))}
      {view?.changed ? (
        <Txt variant="sub" testID="compare-reconfirm-note">
          {tb("compare.reconfirmNote")}
        </Txt>
      ) : null}
    </Screen>
  );
}

/** Being read, stopped with nothing to show, or not there (T7: an offer above the budget reads as
 * not there, never as above it). */
function Waiting({
  stopped,
  onRetry,
  one,
}: {
  stopped?: CompareStopped | null | undefined;
  onRetry: () => void;
  one: boolean;
}) {
  if (!stopped) return null;
  switch (stopped.kind) {
    case "loading":
      return <Txt testID="compare-loading">{tb(one ? "compare.loadingOne" : "compare.loading")}</Txt>;
    case "gone":
      return (
        <StatusCard icon="info" title={tb("compare.goneTitle")} testID="compare-gone">
          <Txt>{tb("compare.goneBody")}</Txt>
        </StatusCard>
      );
    case "requestGone":
      return (
        <StatusCard icon="info" title={tb("mine.goneTitle")} testID="compare-request-gone">
          <Txt>{tb("mine.goneBody")}</Txt>
        </StatusCard>
      );
    case "offline":
      return (
        <FailurePanel
          tone="stopped"
          icon="offline"
          title={tb("manage.offlineTitle")}
          retry={{ label: tb("compare.retry"), onPress: onRetry, testID: "compare-stopped-retry" }}
          testID="compare-offline"
        >
          {tb("compare.failedBody")}
        </FailurePanel>
      );
    case "failed":
      return (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={tb(one ? "compare.failedOneTitle" : "compare.failedTitle")}
          retry={{ label: tb("compare.retry"), onPress: onRetry, testID: "compare-stopped-retry" }}
          testID="compare-stopped"
        >
          {tb("compare.failedBody")}
        </FailurePanel>
      );
  }
}

/** A photo of the actual item, through its signed URL, never cached in memory or on disk (T14), apart
 * from the catalog's (T71); the labelled placeholder shows under it until it has loaded, or when it
 * can't be, and alone with none, said so. */
function ItemPhoto({ photo }: { photo: { id: string; url: string } | null }) {
  return (
    <View
      style={styles.item}
      accessible
      accessibilityLabel={tb(photo ? "compare.itemPhotoSpoken" : "compare.itemPhotoNoneSpoken")}
    >
      <Icon name="image" color={color.ink} size={24} />
      <Txt variant="fine" tone="ink">
        {tb("compare.itemPhoto")}
      </Txt>
      <Txt variant="fine">{tb("compare.itemPhotoNone")}</Txt>
      {photo ? (
        <Image
          source={{ uri: photo.url }}
          cachePolicy="none"
          contentFit="contain"
          style={styles.itemImage}
          testID={`offer-photo-${photo.id}`}
        />
      ) : null}
    </View>
  );
}

/** The decline, asked first, then sent; and what became of the last try. */
export type DeclineProps = {
  asking: boolean;
  busy: boolean;
  onAsk: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  /** The last try's outcome: a refusal's words, a try nobody knows the end of, or too many tries with
   * the seconds left of the server's wait, which hold the next one. */
  notice?:
    { title: string; body: string; retry?: (() => void) | undefined; wait?: number | undefined } | null | undefined;
};

export type TheirOfferProps = {
  onBack: () => void;
  backLabel: string;
  /** The offer and its request; null while read, or when it can't be shown. */
  offer: TheirOffer | null;
  request: RequestFacts | null;
  /** The request's reference as shown and as heard (FQ48). */
  reference: Said | null;
  /** The server's time now, in milliseconds (T1). */
  now: number;
  /** F33: the buyer pressed "Vérifier la nouvelle offre" for this version. */
  checked: boolean;
  onCheck: () => void;
  stopped?: CompareStopped | null | undefined;
  stale?: CompareStale | null | undefined;
  onRetry: () => void;
  decline: DeclineProps;
  /** « Décliner cette offre », for the reader's focus to come back to it when the question closes. */
  openerRef?: RefObject<ComponentRef<typeof Pressable> | null> | undefined;
  /** F34's "Revenir aux autres offres", F32's "Revenir à ma recherche". */
  onOthers: () => void;
  onRequest: () => void;
  /** « Poser une question privée » (6c): while the offer takes a thread, or once one is open. */
  onAsk?: (() => void) | undefined;
  /** « Voir la boutique » (B31, slice 9), where the offer names its branch's public page. */
  onShop?: (() => void) | undefined;
  /** « Réserver » (7a): while the offer is active, checked if revised, and its request open. */
  onReserve?: (() => void) | undefined;
  /** Another offer of this request is reserved: this one, active, can't be reserved meanwhile. */
  reservedElsewhere?: boolean | undefined;
  offline: boolean;
};

function Changes({ offer, now }: { offer: TheirOffer; now: number }) {
  const changes = changesOf(offer, now);
  // At large text the two totals stack, the earlier above the new, so « Nouveau total » stays whole.
  const stacked = useStacked();
  if (!changes) return null;
  return (
    <Card testID="offer-changes">
      <Txt variant="section" accessibilityRole="header">
        {tb("compare.changes")}
      </Txt>
      <Txt variant="sub" style={styles.semibold}>
        {changes.totalLabel}
      </Txt>
      <View style={stacked ? styles.stack : styles.beforeAfter} testID="offer-before-after">
        <View style={stacked ? styles.stack : styles.grow} accessible accessibilityLabel={changes.beforeSpoken}>
          <Txt variant="sub" style={styles.semibold}>
            {changes.beforeLabel}
          </Txt>
          <Txt variant="strong" style={changes.totalChanged ? styles.struck : undefined} testID="offer-before">
            {changes.before.text}
          </Txt>
        </View>
        <View
          style={stacked ? styles.stack : styles.grow}
          accessible
          accessibilityLabel={tb("compare.newTotalSpoken", { amount: changes.after.spoken })}
        >
          <View style={styles.badges}>
            <Badge label={tb("compare.newTotal")} />
          </View>
          <Txt variant="section" testID="offer-after">
            {changes.after.text}
          </Txt>
        </View>
      </View>
      <Rows
        bare
        rows={changes.rows.map((row, index) => ({
          label: row.label,
          value: row.value,
          testID: `offer-change-${String(index)}${row.changed ? "-changed" : ""}`,
        }))}
      />
    </Card>
  );
}

/** B09 / Offre by its state (F29, F30, F32, F33, F34). */
export function TheirOfferPage(props: TheirOfferProps) {
  const { offer, request } = props;
  const state = offer ? stateAt(offer, props.now) : null;
  const history = state !== null && isHistory(state);
  const revised = offer?.previous && state === "active" && !props.checked ? offer : null;
  const dock = revised ? (
    <Button label={tb("compare.check")} onPress={props.onCheck} testID="offer-check" />
  ) : state === "expired" ? (
    <Button label={tb("compare.backOthers")} onPress={props.onOthers} testID="offer-others" />
  ) : history ? (
    <Button label={tb("compare.back")} onPress={props.onRequest} testID="offer-request" />
  ) : props.onReserve && state === "active" && !props.decline.asking ? (
    <Button label={tb("reserve.action")} onPress={props.onReserve} disabled={props.offline} testID="offer-reserve" />
  ) : props.stopped?.kind === "gone" ? (
    // Handoff 4's part 3, F29: an offer not there, whatever the reason (T7), leads back to its request.
    <Button label={tb("compare.back")} onPress={props.onRequest} testID="offer-request" />
  ) : undefined;
  const title = revised ? tb("compare.offerTitle") : history ? tb("compare.historyTitle") : tb("compare.offerTitle");
  return (
    <Screen
      title={title}
      onBack={props.onBack}
      backLabel={props.backLabel}
      tabbed
      dock={dock}
      testID={offer ? "offer" : "offer-waiting"}
    >
      {props.stale?.kind === "offline" ? <StalePanel stale={props.stale.stale} id="offer" /> : null}
      {props.stale?.kind === "failed" ? (
        <FailurePanel
          tone="stopped"
          icon="warning"
          title={tb("compare.failedOneTitle")}
          retry={{ label: tb("compare.retry"), onPress: props.stale.onRetry, testID: "offer-retry" }}
          testID="offer-failed"
        >
          {tb("compare.failedBody")}
        </FailurePanel>
      ) : null}
      <Waiting stopped={props.stopped} onRetry={props.onRetry} one />
      {offer && request && state ? (
        revised ? (
          <RevisedBody offer={revised} now={props.now} />
        ) : (
          <OfferBody {...props} offer={offer} request={request} state={state} history={history} />
        )
      ) : null}
      {offer && props.decline.notice && !props.decline.asking ? (
        <DeclineNotice notice={props.decline.notice} offline={props.offline} />
      ) : null}
    </Screen>
  );
}

/** What became of the last decline: in the question's sheet while it's open, or on the page the offer
 * reads as now, F33's included (a decline refused for a newer version opens it). Its « Réessayer »
 * waits for the connection and for the server's wait, as « Décliner définitivement » does. */
function DeclineNotice({ notice, offline }: { notice: NonNullable<DeclineProps["notice"]>; offline: boolean }) {
  return (
    <FailurePanel
      tone={notice.wait === undefined ? "stopped" : "wait"}
      look="notice"
      icon={notice.wait === undefined ? "warning" : "clock"}
      title={notice.title}
      retry={
        notice.retry
          ? {
              label: tb("compare.retry"),
              onPress: notice.retry,
              disabled: offline || Boolean(notice.wait),
              testID: "offer-decline-retry",
            }
          : undefined
      }
      testID="offer-decline-notice"
    >
      {notice.body}
    </FailurePanel>
  );
}

/** F33: « La boutique a modifié son offre. », what changed, and "Vérifier la nouvelle offre" (T27). */
function RevisedBody({ offer, now }: { offer: TheirOffer; now: number }) {
  const changes = changesOf(offer, now);
  return (
    <>
      <Txt variant="title" accessibilityRole="header" testID="offer-revised">
        {tb("compare.revisedTitle")}
      </Txt>
      <Txt variant="sub">{placeAndProduct(offer)}</Txt>
      {changes?.revisedAt ? <DateLine {...changes.revisedAt} testID="offer-revised-at" /> : null}
      <Changes offer={offer} now={now} />
      <StatusCard icon="info" title={tb("compare.checkNote")} testID="offer-check-note" />
    </>
  );
}

function OfferBody(
  props: TheirOfferProps & {
    offer: TheirOffer;
    request: RequestFacts;
    state: NonNullable<ReturnType<typeof stateAt>>;
    history: boolean;
  },
) {
  const { offer, request, state, history, now, openerRef, decline: declining, offline, reference } = props;
  const status = statusOf(offer, request, now);
  const alternative = alternativeOf(offer, request);
  const own = stateBadge(state);
  const statusCard = status ? (
    <StatusCard icon={status.icon} title={status.title} testID="offer-status">
      {status.body ? <Txt>{status.body}</Txt> : null}
      {status.when ? (
        <Txt variant="sub" accessibilityLabel={status.when.spoken}>
          {status.when.text}
        </Txt>
      ) : null}
    </StatusCard>
  ) : null;
  // F32's « Ancien total » for an offer out of the comparison by the shop's doing or Studio's; one the
  // buyer declined keeps its total as it was (handoff 4's part 3, F28).
  const total = totalLabel(offer.quantity, history && state !== "declined");
  const priced: ReactNode = (
    <Card testID="offer-total">
      <View accessible accessibilityLabel={totalSpoken(total, offer.total)}>
        <Txt variant="sub" style={styles.semibold}>
          {total}
        </Txt>
        <Txt variant="amount" testID="offer-total-amount">
          {formatAmount(offer.total)}
        </Txt>
      </View>
      <Rows bare rows={priceRowsOf(offer)} testID="offer-price-rows" />
    </Card>
  );
  return (
    <>
      {own && !history ? (
        <View style={styles.badges}>
          <Badge label={own} testID="offer-state" />
        </View>
      ) : null}
      {reference ? (
        <Txt variant="sub" accessibilityLabel={reference.spoken} testID="offer-reference">
          {reference.text}
        </Txt>
      ) : null}
      {history ? statusCard : null}
      {history ? (
        <View style={styles.badges}>
          <Badge label={tb("compare.historyBadge", { state: own ?? kindBadge(offer) })} testID="offer-kind" />
        </View>
      ) : (
        <View style={styles.badges}>
          <Badge label={kindBadge(offer)} testID="offer-kind" />
        </View>
      )}
      {alternative ? (
        <>
          <StatusCard icon="check" title={tb("compare.alternativeTitle")} edge="confirmed" testID="offer-alternative">
            <Txt>{alternative.body}</Txt>
          </StatusCard>
          <Card testID="offer-requested">
            <Txt variant="section" accessibilityRole="header">
              {tb("compare.requested")}
            </Txt>
            <Txt>{alternative.requested}</Txt>
            <Txt variant="sub">{tb("compare.requestedNote")}</Txt>
          </Card>
        </>
      ) : null}
      <ProductHead
        title={offer.variant.title}
        photo={offer.variant}
        lines={[place(offer), productLine(offer)]}
        testID="offer-head"
      />
      {priced}
      <Rows
        rows={[...termsRowsOf(offer), { label: tb("compare.availability"), value: availabilityWord(state) }]}
        bare
        testID="offer-terms"
      />
      <Txt variant="section" accessibilityRole="header">
        {tb("compare.itemPhotos")}
      </Txt>
      {offer.photos.length === 0 ? (
        <ItemPhoto photo={null} />
      ) : (
        offer.photos.map((photo) => <ItemPhoto key={photo.id} photo={photo} />)
      )}
      <Txt variant="sub">{tb("compare.apart")}</Txt>
      {history ? <DateLine {...validityOf(offer, now, true)} testID="offer-validity" /> : null}
      {!history && state !== "expired" ? <DateLine {...validityOf(offer, now, false)} testID="offer-validity" /> : null}
      {!history ? statusCard : null}
      {props.reservedElsewhere && state === "active" ? (
        <StatusCard icon="info" title={tb("reserve.reservedNote")} testID="offer-reserved-elsewhere" />
      ) : null}
      <Card testID="offer-branch">
        <Txt variant="section" accessibilityRole="header">
          {place(offer)}
        </Txt>
        <View style={styles.inline}>
          <Icon name="pin" color={color.forest} />
          <Txt variant="strong" style={styles.grow}>
            {offer.branch.zone}
          </Txt>
        </View>
        {props.onShop ? <Link label={tb("shop.open")} onPress={props.onShop} chevron testID="offer-shop" /> : null}
      </Card>
      {props.onAsk ? (
        <Button kind="secondary" icon="message" label={tb("thread.ask")} onPress={props.onAsk} testID="offer-ask" />
      ) : null}
      {mayDecline(state) ? (
        <Button
          kind="text"
          label={tb("compare.decline")}
          onPress={declining.onAsk}
          disabled={offline || declining.busy}
          ref={openerRef}
          testID="offer-decline"
        />
      ) : null}
      {/* F27: the decline asked first, in a sheet over the offer; what became of a try shows in it
          while it's open. Back, the shade and « Garder cette offre » close it, except while a try is
          out. */}
      <Sheet
        open={mayDecline(state) && declining.asking}
        title={tb("compare.declineTitle")}
        onClose={declining.busy ? () => undefined : declining.onCancel}
        returnTo={openerRef}
        testID="offer-decline-ask"
      >
        <Txt>{tb("compare.declineBody")}</Txt>
        {declining.notice ? <DeclineNotice notice={declining.notice} offline={offline} /> : null}
        <Button
          label={tb("compare.declineConfirm")}
          onPress={declining.onConfirm}
          busy={declining.busy}
          busyLabel={tb("compare.declining")}
          disabled={offline || Boolean(declining.notice?.wait)}
          testID="offer-decline-confirm"
        />
        <Button
          kind="secondary"
          label={tb("compare.declineCancel")}
          onPress={declining.onCancel}
          disabled={declining.busy}
          testID="offer-decline-cancel"
        />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  stack: { gap: 4 },
  grow: { flex: 1 },
  inline: { flexDirection: "row", alignItems: "center", gap: 8 },
  semibold: { fontWeight: "600" },
  struck: { textDecorationLine: "line-through" },
  beforeAfter: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "flex-end" },
  item: {
    alignSelf: "stretch",
    minHeight: 180,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: hairline.card,
    backgroundColor: color.cream,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    padding: 8,
  },
  // Opaque: a photo narrower than its box leaves no placeholder words showing on either side.
  itemImage: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: radius.control,
    backgroundColor: color.cream,
  },
  group: { gap: 12 },
});
