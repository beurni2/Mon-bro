// B09 · the buyer's comparison and one offer (ux §06, §07, §23; spec §5; T8, T14, T26, T27, T28, T71,
// T72, T73; FQ61, FQ69; docs/plans/stage-2-app-offers.md, part 6b), each thing said once
// (docs/plans/simple-compare.md, ADR-067, KD19), from the frames' components:
// - `CompareOffers` (handoff 0's F03, handoff 3's part 1 F31, handoff 4's part 3 F25 and F26): the
//   request's product and quantity, the buyer's own budget (T8: theirs alone), then one short card per
//   offer, the whole card its way in, with the same fields in the same order and no ranking (T73): the
//   branch and its zone, the product with its photo (on every card, or once over them all), the total in large, and
//   « Neuf · garantie 12 mois · en stock », in the look of the founder's mockups (ADR-088);
//   a state's badge when it isn't active, « Alternative » when it is one (T28). The offers for an
//   earlier version stand apart, after "Ta recherche a changé". From three offers, the order shown on
//   an outlined button that opens « Trier les offres » in a sheet. Offline over the last answer, the
//   page says so once, and that no offer opens until the connection is back.
// - `TheirOfferPage` (F29 · Offre, F30 · Alternative, F33 · Offre modifiée, F34 · Offre expirée, F32 ·
//   Offre retirée; handoff 4's part 3 for the decline asked in a sheet, F27, declined, F28, not there
//   with the way back to the request, F29, and another offer reserved, F30): what happened to the offer
//   first, then the product and its branch, the total with its fees and its validity, the terms, the
//   actual item's photos, and the ways on.
// "Réserver" (slice 7a) is the dock of an active offer once its newer version was checked, while its
// request is open; while another offer of the request is reserved it gives way to a note, built from
// components (the server refuses it then). "Poser une question privée" (6c) opens B09 / Conversation
// (src/screens/Thread.tsx), with F29's speech bubble (the message icon the founder approved with
// handoff 4's part 3). Every word comes from src/requests/matchWords.ts; these screens only draw it.
import { formatAmount } from "@monbro/domain/format";
import { useRef, type ComponentRef, type ReactNode, type RefObject } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { TheirOffer } from "../api/matches.ts";
import { tb } from "../copy/index.ts";
import {
  alternativeOf,
  availabilityWord,
  changesOf,
  isHistory,
  mayDecline,
  place,
  placeAndProduct,
  priceRowsOf,
  stateAt,
  statusOf,
  termsRowsOf,
  offerTotalLabel,
  totalSpoken,
  validityOf,
  type CompareView,
  type MatchCardView,
  type RequestFacts,
} from "../requests/matchWords.ts";
import { Button } from "../ui/Button.tsx";
import { Badge, Card, FailurePanel, Rows, StatusCard, useStacked } from "../ui/Card.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { PrivatePhoto, type PhotoWords } from "../ui/PrivatePhoto.tsx";
import { RadioRow } from "../ui/Choice.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { color } from "../ui/theme.ts";
import { Room, Txt } from "../ui/Txt.tsx";
import { EntryPhoto, EntryPhotos, entryPhotoSpoken } from "./Find.tsx";
import { DateLine, PrivateBudget } from "./Publish.tsx";
import { ShopSays, type ShopSaysView } from "./ShopSays.tsx";
import { StalePanel, type Stale } from "./Stale.tsx";

/** A read stopped with nothing to show: the offer, or the request itself, not there (T7). */
export type CompareStopped =
  { kind: "loading" } | { kind: "offline" } | { kind: "failed" } | { kind: "gone" } | { kind: "requestGone" };

/** A read again that stopped while the last answer shows: offline with its time (T52), or failed. */
export type CompareStale = { kind: "offline"; stale: Stale } | { kind: "failed"; onRetry: () => void };

/** One of B09 / Comparer's cards: the whole card opens its offer. `held`: offline over the last answer,
 * an offer waits for a fresh read (F26), and its card has no way in. */
function MatchCard({ view, onOpen, held }: { view: MatchCardView; onOpen: (id: string) => void; held: boolean }) {
  const stacked = useStacked();
  return (
    <Pressable
      onPress={() => {
        onOpen(view.id);
      }}
      disabled={held}
      accessibilityRole="link"
      accessibilityLabel={[view.spoken, view.entry ? entryPhotoSpoken(view.entry) : null].filter(Boolean).join(". ")}
      testID={`compare-open-${view.id}`}
      style={({ pressed }) => (pressed ? styles.pressed : null)}
    >
      <Card style={styles.match} testID={`compare-card-${view.id}`}>
        {view.state || view.alternative ? (
          <View style={styles.badges}>
            {view.state ? <Badge label={view.state} testID={`compare-card-${view.id}-state`} /> : null}
            {view.alternative ? (
              <Badge label={tb("compare.badges.alternative")} testID={`compare-card-${view.id}-alternative`} />
            ) : null}
          </View>
        ) : null}
        <View style={styles.inline}>
          {view.entry && !stacked ? <EntryPhoto entry={view.entry} size="row" quiet /> : null}
          <View style={styles.grow}>
            <Txt variant="strong" testID={`compare-place-${view.id}`}>
              {view.place}
              <Room />
            </Txt>
            {view.product ? <Txt testID={`compare-product-${view.id}`}>{view.product}</Txt> : null}
          </View>
          {held ? null : <Icon name="forward" color={color.ink} />}
        </View>
        <View>
          <Txt variant="sub">{view.totalLabel}</Txt>
          {/* At large text a size smaller, so that the sum and its « F CFA » stay on one line (T51). */}
          <Txt variant={stacked ? "section" : "amount"} testID={`compare-total-${view.id}`}>
            {view.total.text}
            <Room />
          </Txt>
          <Txt variant="sub" testID={`compare-facts-${view.id}`}>
            {view.facts}
          </Txt>
        </View>
      </Card>
    </Pressable>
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
  const stacked = useStacked();
  const none = view !== null && view.current.length === 0 && view.older.length === 0;
  const held = props.stale?.kind === "offline";
  return (
    <Screen
      title={tb("compare.title")}
      onBack={props.onBack}
      backLabel={tb("compare.back")}
      tabbed
      testID={view ? "compare" : "compare-waiting"}
    >
      {props.stale?.kind === "offline" ? (
        <StalePanel stale={props.stale.stale} id="compare" look="notice" body={tb("compare.offlineBody")} />
      ) : null}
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
      {view ? (
        <View style={styles.inline}>
          {view.entry && !stacked ? <EntryPhoto entry={view.entry} size="row" /> : null}
          <Txt variant={view.entry ? "strong" : "sub"} style={styles.grow} testID="compare-line">
            {view.line}
          </Txt>
        </View>
      ) : null}
      <Waiting stopped={props.stopped} onRetry={props.onRetry} one={false} />
      {view?.changed ? (
        <StatusCard icon="clock" title={tb("compare.changedTitle")} edge="confirmed" testID="compare-changed">
          <Txt>{view.changed}</Txt>
        </StatusCard>
      ) : null}
      {view && props.budget ? <PrivateBudget budget={props.budget.amount} quantity={props.budget.quantity} /> : null}
      {view && !none && (view.sortable || props.sort.value !== "received") ? <SortChoice sort={props.sort} /> : null}
      {none ? (
        <StatusCard icon="clock" title={tb("compare.noneTitle")} testID="compare-none">
          <Txt>{tb("compare.noneBody")}</Txt>
        </StatusCard>
      ) : null}
      {view?.current.map((card) => (
        <MatchCard key={card.id} view={card} onOpen={props.onOpen} held={held} />
      ))}
      {view?.older.map((group) => (
        <View key={group.quantity} style={styles.group}>
          <Txt variant="section" accessibilityRole="header" testID={`compare-older-${String(group.quantity)}`}>
            {group.heading}
          </Txt>
          {group.cards.map((card) => (
            <MatchCard key={card.id} view={card} onOpen={props.onOpen} held={held} />
          ))}
        </View>
      ))}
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

/** The words of the actual item's photo (T14), the `n`th of `total`, apart from the catalog's (T71). */
export const itemPhotoWords = (n: number, total: number): PhotoWords => ({
  label: tb("compare.itemPhoto"),
  spoken: total > 1 ? tb("compare.itemPhotoSpokenOf", { n, total }) : tb("compare.itemPhotoSpoken"),
  hint: tb("compare.itemPhotoHint"),
  larger: tb("compare.itemPhotoLarger"),
  whole: tb("compare.itemPhotoWhole"),
  loading: tb("prefs.loading"),
  failed: tb("find.photoFailed"),
  retry: tb("compare.retry"),
  close: tb("compare.sortClose"),
});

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
  /** What the shop said about the product with this version (ADR-092). */
  says?: ShopSaysView | null | undefined;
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
  const { offer, request, state, history, now, openerRef, decline: declining, offline } = props;
  const stacked = useStacked();
  const status = statusOf(offer, request, now);
  const alternative = alternativeOf(offer, request);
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
  const total = offerTotalLabel(offer.quantity, state);
  const priced: ReactNode = (
    <Card testID="offer-total">
      <View accessible accessibilityLabel={totalSpoken(total, offer.total)}>
        <Txt variant="sub" style={styles.semibold}>
          {total}
        </Txt>
        <Txt variant={stacked ? "section" : "amount"} testID="offer-total-amount">
          {formatAmount(offer.total)}
          <Room />
        </Txt>
      </View>
      <Rows bare rows={priceRowsOf(offer)} testID="offer-price-rows" />
      {state === "expired" ? null : <DateLine {...validityOf(offer, now, history)} testID="offer-validity" />}
    </Card>
  );
  return (
    <>
      {statusCard}
      {props.reservedElsewhere && state === "active" ? (
        <StatusCard icon="info" title={tb("reserve.reservedNote")} testID="offer-reserved-elsewhere" />
      ) : null}
      {alternative ? (
        <StatusCard icon="check" title={tb("compare.badges.alternative")} edge="confirmed" testID="offer-alternative">
          <Txt>{alternative}</Txt>
        </StatusCard>
      ) : null}
      {offer.variant.image ? <EntryPhotos entry={offer.variant} size="card" /> : null}
      <View testID="offer-head">
        <Txt variant="section">
          {offer.variant.title}
          <Room />
        </Txt>
        <Txt variant="sub">{place(offer)}</Txt>
      </View>
      {priced}
      <Rows
        rows={[...termsRowsOf(offer), { label: tb("compare.availability"), value: availabilityWord(state) }]}
        bare
        testID="offer-terms"
      />
      {props.says ? <ShopSays says={props.says} alone testID="offer-says" /> : null}
      {offer.photos.length === 0 ? (
        <Txt variant="sub" testID="offer-no-photo">
          {tb("compare.itemPhotosNone")}
        </Txt>
      ) : (
        <>
          <Txt variant="section" accessibilityRole="header">
            {tb("compare.itemPhotos")}
          </Txt>
          <Txt variant="sub">{tb("compare.itemPhotosLine")}</Txt>
          {offer.photos.map((photo, index) => (
            <PrivatePhoto
              key={photo.id}
              photo={photo}
              words={itemPhotoWords(index + 1, offer.photos.length)}
              onRetry={props.onRetry}
              testID={`offer-photo-${photo.id}`}
            />
          ))}
        </>
      )}
      {props.onAsk ? (
        <Button kind="secondary" icon="message" label={tb("thread.ask")} onPress={props.onAsk} testID="offer-ask" />
      ) : null}
      {props.onShop ? <Link label={tb("shop.open")} onPress={props.onShop} chevron testID="offer-shop" /> : null}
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
  inline: { flexDirection: "row", alignItems: "center", gap: 12 },
  match: { gap: 8 },
  pressed: { opacity: 0.6 },
  semibold: { fontWeight: "600" },
  struck: { textDecorationLine: "line-through" },
  beforeAfter: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "flex-end" },
  group: { gap: 12 },
});
