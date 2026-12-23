// B22's flow (slice 7a; docs/plans/stage-2-app-reservations.md; src/screens/Reservation.tsx draws it).
// The review: the offer is read afresh (`getOffer`), then `previewReservation` with its terms as now,
// which reserves nothing; if its version isn't the one the buyer saw on B09 (`?version=`, with the
// total they saw, `?total=`), F40 shows the old total beside the new and nothing is sent until the
// new one is ticked (T27). "Réserver" sends `createReservation` with those terms under one key for
// every retry (T54): a lost answer is retried with the same key, and the server answers the
// reservation it made, never a second one. A refusal says why in the contract's order: not there
// (T7), no longer reservable, to reconfirm, the request expired, or the units gone with what's
// available (F42; T24). The answer opens the reservation in place of the review.
// The reservation: read by its id (`getReservation`) when it opens, in memory only (T14), never its
// code (T13); its deadline from the server's time, moved on by the phone's clock between reads (T1);
// "Annuler ma réservation" asked first, then sent under one key with the version read. Slice 7b: a
// reservation made or cancelled reads the buyer's list again (src/requests/MyReservationsFlow.tsx).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { BackHandler, type Pressable } from "react-native";
import { formatAmount, formatDateTime, formatFullDateTime, spokenAmount } from "@monbro/domain/format";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, newCommand, useCommand } from "../api/commands.ts";
import { intentQuery, stateNow } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { theirOfferQuery, type TheirOffer } from "../api/matches.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import type { IntentBody } from "../api/shapes.ts";
import {
  cancelReservation,
  createReservation,
  previewReservation,
  reservationQuery,
  type MyReservations,
  type ReservationPreviewed,
  type ReserveTerms,
  type TheirReservation,
} from "../api/reservations.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import {
  ReservationPage,
  ReservationReview,
  type ChangedView,
  type ReservationView,
  type ReviewView,
  type StockView,
} from "../screens/Reservation.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { feeRowsOf, place, priceRowsOf, productLine, stateAt as offerStateAt, warrantyWord } from "./matchWords.ts";
import { toShop } from "./open.ts";
import {
  badgeOf,
  createdOf,
  deadlineOf,
  endedOf,
  holdLine,
  newTotalLabel,
  payOf,
  pickupLines,
  referenceLine,
  refusalBody,
  refusalOf,
  resumeValidOf,
  stateAt,
  tickLabel,
  type Refusal,
} from "./reservationWords.ts";
import { useCaseAbout } from "./theirCase.ts";

const whole = (value: unknown, min: number): number | null => {
  const number = typeof value === "string" && /^\d{1,10}$/.test(value) ? Number(value) : Number.NaN;
  return Number.isSafeInteger(number) && number >= min ? number : null;
};

const said = (francs: number) => ({ text: formatAmount(francs), spoken: spokenAmount(francs) });

/** The terms reserving sends: the offer as read now (its version, branch, variant, quantity, total). */
const termsOf = (offer: TheirOffer): ReserveTerms => ({
  offerId: offer.id,
  version: offer.version,
  branchId: offer.branch.id,
  variantId: offer.variant.id,
  quantity: offer.quantity,
  total: offer.total,
});

export const productOf = (offer: Pick<TheirOffer, "variant" | "branch" | "condition" | "quantity">) => ({
  title: offer.variant.title,
  photo: offer.variant,
  lines: [place(offer), productLine(offer)],
});

/** F37's review, from the offer as read now and the preview's answer (the Lab draws it too). */
export function reviewOf(offer: TheirOffer, preview: ReservationPreviewed, now: number): ReviewView {
  const pickup = pickupLines(preview.pickup);
  return {
    product: productOf({ ...preview, variant: preview.product.variant, condition: preview.product.condition }),
    pay: payOf(preview.amountDue),
    rows: [
      { label: tb("reserve.quantity"), value: String(preview.quantity) },
      ...priceRowsOf(offer),
      { label: tb("reserve.warranty"), value: warrantyWord(offer.warrantyMonths) },
    ],
    pickup: { title: place(preview), ...pickup },
    deadline: deadlineOf(preview.deadline, now),
    hold: holdLine(preview.deadline, preview.serverTime),
  };
}

/** F40: the offer as read now beside the total the buyer saw on B09; the new one to tick (T27). */
export function changedOf(
  offer: TheirOffer,
  seenTotal: number | null,
  ticked: boolean,
  on: { onTick: () => void; onRefuse: () => void },
): ChangedView {
  const before = seenTotal ?? offer.previous?.total ?? offer.total;
  // The same total, other terms: what the offer says now is shown whole, and ticked as such.
  const termsOnly = before === offer.total;
  return {
    title: termsOnly ? tb("reserve.changedTermsTitle") : tb("reserve.changedTitle"),
    oldTotal: said(before),
    newLabel: newTotalLabel(offer.quantity),
    newTotal: said(offer.total),
    feeRows: feeRowsOf(offer),
    tick: tickLabel(offer.total, termsOnly),
    termsOnly,
    ticked,
    ...on,
  };
}

/** F42: the offer's card once its units went to someone else, with what's available now. */
export const stockOf = (offer: TheirOffer, available: number | null): StockView => ({
  // F42: none left, or fewer than asked (« Il n’en reste que 2. »).
  title:
    available === null || available === 0
      ? tb("reserve.stockTitle")
      : available === 1
        ? tb("reserve.stockOne")
        : tb("reserve.stockFew", { count: String(available) }),
  rows: [
    { label: tb("reserve.quantity"), value: String(offer.quantity) },
    { label: tb("reserve.total"), value: formatAmount(offer.total) },
    ...(available !== null ? [{ label: tb("reserve.available"), value: String(available) }] : []),
  ],
  badge: tb("reserve.unavailable"),
});

/** What an offer read as now ends the review with, before anything is sent: an offer that reads
 * reserved is the buyer's own (no one else's offer reaches them, T7), so it says so. */
function offerRefusal(offer: TheirOffer | null, now: number): Refusal | null {
  if (!offer) return { kind: "gone" };
  const state = offerStateAt(offer, now);
  if (state === "active") return null;
  if (state === "reserved") return { kind: "reserved" };
  return state === "to_reconfirm" ? { kind: "stale" } : { kind: "conflict" };
}

/** A "Réserver" whose answer never came, by request and offer: the terms and key sent and the review
 * shown, in the cache's memory only (T14; gone with the session), so that "Réessayer" sends the same
 * body under the same key until the server answers (T54), whatever the offer reads meanwhile and if
 * the buyer left the screen. */
type Unanswered = { terms: ReserveTerms; key: string; review: ReviewView };
const UNANSWERED = ["reserve-unanswered"] as const;

/** B22 / À retirer, Prix modifié and Rupture de stock (F37, F40, F42). */
export function ReserveScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const params = useLocalSearchParams<{ demande?: string; offre?: string; version?: string; total?: string }>();
  const intentId = typeof params.demande === "string" ? params.demande : "";
  const offerId = typeof params.offre === "string" ? params.offre : "";
  const slot = `${intentId} ${offerId}`;
  const seenVersion = whole(params.version, 1);
  const seenTotal = whole(params.total, 0);
  const kept = useQuery({
    queryKey: UNANSWERED,
    queryFn: () => client.getQueryData<Record<string, Unanswered>>(UNANSWERED) ?? {},
    initialData: {},
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const held = kept.data[slot] ?? null;
  const offer = useQuery({
    queryKey: keys.theirOffer(offerId),
    queryFn: theirOfferQuery(send, offerId),
    enabled: offerId !== "",
    refetchOnMount: "always",
  });
  const one = offer.data?.data;
  // An offer that answers for another request than the one it was opened from is not there (T7).
  const mine = one && one.offer.intentId === intentId ? one.offer : null;
  const now = useServerNow(one?.serverTime, offer.dataUpdatedAt, mine ? [mine.validUntil] : []);
  const terms = mine ? termsOf(mine) : null;
  const missingParams = intentId === "" || offerId === "";
  // The offer as read since the review opened, never a copy kept from B09: its terms are what's
  // previewed and sent (T27). A read that failed stops the review with a retry.
  const read = missingParams || (offer.isFetchedAfterMount && offer.status === "success");
  const offerFailed = !missingParams && offer.isFetchedAfterMount && offer.status === "error";
  const fromOffer = read ? offerRefusal(missingParams ? null : mine, now) : null;
  // A refusal of "Réserver" on its merits holds for the version it was sent for; a newer version is
  // reviewed anew.
  const [sent, setSent] = useState<{ version: number; refusal: Refusal } | null>(null);
  const lastSent = sent && mine && sent.version === mine.version ? sent.refusal : null;
  const preview = useQuery({
    queryKey: keys.reservationPreview(JSON.stringify(terms)),
    queryFn: () => (terms ? previewReservation(send, terms) : Promise.reject(new Error("no terms"))),
    enabled: terms !== null && read && held === null && fromOffer === null && lastSent === null,
    refetchOnMount: "always",
    gcTime: 0,
  });
  const previewRefusal = preview.error && preview.fetchStatus !== "fetching" ? refusalOf(preview.error) : null;
  const [ticked, setTicked] = useState<number | null>(null);
  const flying = useRef(false);
  const [busy, setBusy] = useState(false);
  // A preview refused as stale: the offer is read again once for that version, which shows its
  // newer version (F40) or its state; otherwise the refusal stands.
  const staleRead = useRef<number | null>(null);
  useEffect(() => {
    if (previewRefusal?.kind !== "stale" || !mine || staleRead.current === mine.version) return;
    staleRead.current = mine.version;
    void offer.refetch();
  }, [previewRefusal?.kind, mine, offer]);

  // While a try is unanswered, nothing read since outranks it: the server may have made it.
  const refusal: Refusal | null = held
    ? null
    : (fromOffer ??
      lastSent ??
      (previewRefusal && previewRefusal.kind !== "unconfirmed" && previewRefusal.kind !== "rateLimited"
        ? previewRefusal
        : null));
  const ended =
    refusal && refusal.kind !== "stock" && refusal.kind !== "unconfirmed" && refusal.kind !== "rateLimited"
      ? refusal.kind
      : null;
  const changedSince = mine !== null && seenVersion !== null && mine.version !== seenVersion;
  const shown = preview.data?.data ?? null;
  const fresh = mine && shown ? reviewOf(mine, shown, now) : null;
  const freshChanged: ChangedView | null =
    mine && changedSince
      ? changedOf(mine, seenTotal, ticked === mine.version, {
          onTick: () => {
            setTicked((was) => (was === mine.version ? null : mine.version));
          },
          onRefuse: () => {
            back();
          },
        })
      : null;
  // An unanswered try shows what it sent (the total ticked, if it changed), with "Réessayer".
  const review = held ? held.review : fresh;
  const changed = held ? null : freshChanged;
  const stock: StockView | null = mine && refusal?.kind === "stock" ? stockOf(mine, refusal.available) : null;
  const waiting =
    lastSent?.kind === "rateLimited" ? lastSent : previewRefusal?.kind === "rateLimited" ? previewRefusal : null;
  // Too many tries say the wait alone: a limit isn't the connection, so nothing says to check it.
  const notice = held
    ? { title: tb("reserve.unconfirmedTitle"), body: tb("reserve.unconfirmedBody"), wait: false }
    : waiting
      ? { title: tooManyTitle(waiting.waitSeconds), body: null, wait: true }
      : null;
  useAnnounce(
    notice ? `notice:${notice.title}` : null,
    notice ? (notice.body === null ? notice.title : `${notice.title}. ${notice.body}`) : "",
  );
  useAnnounce(ended ? `ended:${ended}` : null, ended ? refusalBody(ended) : "");

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: "/recherches/[id]/offre", params: { id: intentId, offre: offerId } });
  }
  const toOthers = () => {
    router.dismissTo({ pathname: "/recherches/[id]/offres", params: { id: intentId } });
  };
  const readAgain = () => {
    void client.invalidateQueries({ queryKey: keys.matchesOf(intentId) });
    void client.invalidateQueries({ queryKey: keys.intent(intentId), exact: true });
    void offer.refetch();
  };
  const hold = (next: Unanswered | null) => {
    client.setQueryData<Record<string, Unanswered>>(UNANSWERED, (was = {}) =>
      Object.fromEntries([
        ...Object.entries(was).filter(([one]) => one !== slot),
        ...(next ? [[slot, next] as const] : []),
      ]),
    );
  };

  async function reserve() {
    if (flying.current || !online) return;
    // A try that went unanswered is sent again as it was, with its key; otherwise the terms reviewed,
    // a newer version only once ticked (T27), under a new key.
    const attempt: Unanswered | null = held
      ? held
      : terms && mine && fresh && !(changedSince && ticked !== mine.version)
        ? { terms, key: newCommand().key, review: fresh }
        : null;
    if (!attempt) return;
    flying.current = true;
    setBusy(true);
    try {
      const made = await createReservation(send, attempt.key, attempt.terms);
      hold(null);
      client.setQueryData<Fetched<TheirReservation | null>>(keys.reservation(made.data.id), made);
      readAgain();
      void client.invalidateQueries({ queryKey: keys.myIntents() });
      void client.invalidateQueries({ queryKey: keys.myReservations() });
      router.replace({ pathname: "/reservations/[id]", params: { id: made.data.id } });
    } catch (error) {
      const refused = refusalOf(error);
      if (refused.kind === "rateLimited") {
        // Judged nothing, made nothing: said with its wait, and sent again when the buyer chooses.
        setSent({ version: attempt.terms.version, refusal: refused });
      } else if (keepsKey(error)) {
        // Nobody knows whether the server made it: the same body, the same key, until it answers.
        hold(attempt);
      } else {
        hold(null);
        setSent({ version: attempt.terms.version, refusal: refused });
        // What changed is read again: a newer version shows F40, a closed offer its words.
        readAgain();
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  const paused = offer.fetchStatus === "paused" || (!online && !read);
  const offlineStop = !held && !review && !ended && !stock && (paused || (!online && !shown));
  const previewFailed = preview.status === "error" && preview.fetchStatus !== "fetching";
  const failedStop = !held && !review && !ended && !stock && !offlineStop && (offerFailed || previewFailed);
  const loading = !held && !failedStop && !offlineStop && !ended && !stock && !review;
  return (
    <ReservationReview
      onBack={back}
      backLabel={tb("reserve.backOffer")}
      stopped={
        offlineStop
          ? { kind: "offline" }
          : failedStop
            ? {
                kind: "failed",
                title: waiting ? tooManyTitle(waiting.waitSeconds) : null,
                onRetry: () => {
                  // refetch() ignores `enabled`: the preview is asked again only with terms to send.
                  if (offerFailed || !terms) void offer.refetch();
                  else if (fromOffer === null && lastSent === null) void preview.refetch();
                },
              }
            : loading
              ? { kind: "loading" }
              : null
      }
      review={review}
      changed={changed}
      stock={stock}
      product={mine ? productOf(mine) : held ? held.review.product : null}
      refused={ended ? refusalBody(ended) : null}
      notice={notice}
      busy={busy}
      offline={!online}
      unconfirmed={held !== null}
      onReserve={() => {
        void reserve();
      }}
      onOthers={toOthers}
      onShop={toShop(router, mine?.storefrontId)}
    />
  );
}

/** B22 / Ma réservation (F39, F41, F43; to collect, collected, resolved, held: built from components). */
export function ReservationScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const reservationId = typeof id === "string" ? id : "";
  const reservation = useQuery({
    queryKey: keys.reservation(reservationId),
    queryFn: reservationQuery(send, reservationId),
    enabled: reservationId !== "",
    refetchOnMount: "always",
  });
  const mine = reservation.data?.data ?? null;
  const now = useServerNow(mine?.serverTime, reservation.dataUpdatedAt, mine ? [mine.deadline] : []);
  const state = mine ? stateAt(mine, now) : null;
  const ended = state === "expired" || state === "cancelled";
  // Slice 7b: a reservation read here otherwise than the buyer's list kept it (handed over, cancelled
  // on another phone, held by a case) has the list read again, so Accueil and Mes réservations never
  // keep it to collect. The query shares an answer read again unchanged, so this runs once per change.
  useEffect(() => {
    if (!mine) return;
    const kept = client.getQueryData<Fetched<MyReservations>>(keys.myReservations());
    const listed = kept?.data.items.find((one) => one.id === mine.id);
    if (listed && (listed.state !== mine.state || listed.onHold !== mine.onHold || listed.deadline !== mine.deadline))
      void client.invalidateQueries({ queryKey: keys.myReservations() });
  }, [mine, client]);
  // The request, read for « Ta recherche peut reprendre » once the reservation released it.
  const intent = useQuery({
    queryKey: keys.intent(mine?.intentId ?? ""),
    queryFn: intentQuery(send, mine?.intentId ?? ""),
    enabled: mine !== null && ended,
    refetchOnMount: "always",
  });
  const found = intent.data?.data ?? null;
  const request: Released | null = found
    ? { state: found.state, expiresAt: found.expires_at, title: found.product.title }
    : null;
  const command = useCommand();
  const flying = useRef(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // A try's outcome. One whose answer was lost, or too many tries, is about the version it was sent
  // with (`at`), and goes once the reservation reads otherwise (cancelled meanwhile, say).
  // A try's outcome. One whose answer was lost, or too many tries, is about the version it was sent
  // with (`at`), and goes once the reservation reads otherwise (cancelled meanwhile, say). A
  // cancellation sent for a version since changed says so while it's still reserved, and that it
  // can't be cancelled once it isn't.
  const [told, setTold] = useState<{ text: string; at: number | null } | "changed" | null>(null);
  const notice =
    told === "changed"
      ? state === "reserved"
        ? tb("reserve.cancelChanged")
        : tb("reserve.cancelConflict")
      : told && (told.at === null || told.at === mine?.version)
        ? told.text
        : null;
  const setNotice = (text: string | null, at: number | null = null) => {
    setTold(text === null ? null : { text, at });
  };
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useFocusOnClose(asking, opener);
  useAnnounce(asking ? "ask" : null, `${tb("reserve.cancelTitle")} ${tb("reserve.cancelBody")}`);
  useAnnounce(notice ? `notice:${notice}` : null, notice ?? "");
  useEffect(() => {
    if (!asking) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setAsking(false);
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [asking]);

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/moi");
  };

  async function cancel() {
    if (flying.current || !mine || !online) return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const answer = await cancelReservation(
        send,
        command.key(`cancel ${mine.id} ${String(mine.version)}`),
        mine.id,
        mine.version,
      );
      command.settle();
      client.setQueryData<Fetched<TheirReservation | null>>(keys.reservation(mine.id), answer);
      setAsking(false);
      void client.invalidateQueries({ queryKey: keys.matchesOf(mine.intentId) });
      void client.invalidateQueries({ queryKey: keys.intent(mine.intentId), exact: true });
      void client.invalidateQueries({ queryKey: keys.theirOffer(mine.offerId) });
      void client.invalidateQueries({ queryKey: keys.myIntents() });
      void client.invalidateQueries({ queryKey: keys.myReservations() });
    } catch (error) {
      command.settle(error);
      // Whatever became of it (cancelled with its answer lost, changed, or ended since), the buyer's
      // list reads it again (slice 7b).
      void client.invalidateQueries({ queryKey: keys.myReservations() });
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable")
        setNotice(tb("reserve.cancelUnconfirmed"), mine.version);
      else if (failure.kind === "rateLimited") setNotice(tooManyTitle(failure.waitSeconds), mine.version);
      else {
        // Read again: no longer reserved says it can't be cancelled; changed since it was read (a case
        // holding it, say) shows the newer version to cancel again, if the buyer still wants to.
        setAsking(false);
        if (failure.kind === "stateConflict") setNotice(tb("reserve.cancelConflict"));
        else if (failure.kind === "versionConflict") setTold("changed");
        void reservation.refetch();
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  // F43 and F47: the case that holds it, or that resolved it, for « Suivre mon dossier ».
  const behind = mine !== null && ((state === "reserved" && mine.onHold) || state === "resolved");
  const follow = useCaseAbout(reservationId, behind, now);

  const gone = reservationId === "" || (reservation.data !== undefined && mine === null);
  const view: ReservationView | null =
    mine && state
      ? viewOf(mine, state, now, request, () => {
          router.navigate({ pathname: "/recherches/[id]", params: { id: mine.intentId } });
        })
      : null;
  const offline = reservation.fetchStatus === "paused" || (!online && reservation.data === undefined);
  return (
    <ReservationPage
      onBack={back}
      backLabel={tb("reserve.pageTitle")}
      view={view}
      stopped={
        view
          ? null
          : gone
            ? { kind: "gone" }
            : offline
              ? { kind: "offline" }
              : reservation.error && reservation.fetchStatus !== "fetching"
                ? {
                    kind: "failed",
                    onRetry: () => {
                      void reservation.refetch();
                    },
                  }
                : { kind: "loading" }
      }
      stale={null}
      cancel={{
        offered: state === "reserved",
        asking,
        busy,
        notice,
        onAsk: () => {
          setNotice(null);
          setAsking(true);
        },
        onConfirm: () => {
          if (!online) return;
          void cancel();
        },
        onKeep: () => {
          setAsking(false);
        },
      }}
      openerRef={opener}
      onConversation={
        mine?.threadId
          ? () => {
              router.navigate({
                pathname: "/recherches/[id]/conversation",
                params: { id: mine.intentId, fil: mine.threadId ?? "" },
              });
            }
          : undefined
      }
      onPickup={
        state === "reserved"
          ? () => {
              router.push({ pathname: "/retrait/[id]", params: { id: reservationId } });
            }
          : undefined
      }
      onShop={toShop(router, mine?.storefrontId)}
      support={{
        onOpen:
          view?.suspended && mine && !mine.onHold
            ? () => {
                router.push({ pathname: "/assistance/nouveau", params: { reservation: reservationId } });
              }
            : null,
        follow,
      }}
      offline={!online}
    />
  );
}

/** The request a reservation released, as « Ta recherche peut reprendre » names it. */
export type Released = { state: IntentBody["state"]; expiresAt: string; title: string };

/** B22 / Ma réservation's view, by the state as of now (the Lab draws it too). */
export function viewOf(
  reservation: TheirReservation,
  state: NonNullable<ReturnType<typeof stateAt>>,
  now: number,
  request: Released | null,
  onResume: () => void,
): ReservationView {
  const pickup = pickupLines(reservation.pickup);
  const live =
    state === "reserved"
      ? {
          pay: payOf(reservation.amountDue),
          pickup: { title: place(reservation), ...pickup },
          // Held by a case, the deadline waits for the case's decision (spec §14, §17).
          deadline: reservation.onHold ? null : deadlineOf(reservation.deadline, now),
          created: createdOf(reservation, now),
        }
      : null;
  const status =
    state === "expired"
      ? {
          icon: "clock" as const,
          title: tb("reserve.expiredTitle"),
          body: tb("reserve.expiredReleased"),
          line: endedOf(reservation, now),
        }
      : state === "cancelled"
        ? {
            icon: "check" as const,
            title: tb("reserve.cancelledTitle"),
            body: tb("reserve.cancelledReleased"),
            line: referenceLine(reservation.reference),
          }
        : state === "collected"
          ? { icon: "check" as const, title: tb("reserve.collectedBody"), line: referenceLine(reservation.reference) }
          : state === "resolved"
            ? { icon: "info" as const, title: tb("reserve.resolvedBody"), line: referenceLine(reservation.reference) }
            : reservation.onHold
              ? { icon: "warning" as const, title: tb("reserve.onHoldBody") }
              : null;
  // A request still valid and active again once the reservation released it (spec §4, §14).
  const resumable =
    (state === "expired" || state === "cancelled") &&
    request !== null &&
    stateNow(request, new Date(now).toISOString()) === "active";
  return {
    badge: badgeOf(state),
    product: productOf({
      ...reservation,
      variant: reservation.product.variant,
      condition: reservation.product.condition,
    }),
    live,
    suspended: state === "reserved" && reservation.standing === "suspended",
    status,
    resume: resumable ? { title: request.title, valid: resumeValidOf(request.expiresAt, now), onResume } : null,
    seenAt:
      state === "expired"
        ? {
            text: formatDateTime(new Date(now).toISOString(), { now: new Date(now).toISOString() }),
            spoken: formatFullDateTime(new Date(now).toISOString()),
          }
        : null,
  };
}
