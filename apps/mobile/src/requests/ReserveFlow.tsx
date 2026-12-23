// Reserving an offer (B22; docs/plans/stage-2-app-reservations.md, docs/plans/simple-reservation.md;
// src/screens/Reservation.tsx draws it). The offer is read afresh (`getOffer`), then `previewReservation`
// with its terms as now, which reserves nothing; if its version isn't the one the buyer saw on B09
// (`?version=`, with the total they saw, `?total=`), F40 shows the old total beside the new and nothing
// is sent until the new one is ticked (T27). "Réserver" sends `createReservation` with those terms under
// one key for every retry (T54): a lost answer is retried with the same key, and the server answers the
// reservation it made, never a second one. A refusal says why in the contract's order: not there (T7),
// no longer reservable, to reconfirm, the request expired, or the units gone with what's available
// (F42; T24). The answer opens the reservation (src/requests/ReservationFlow.tsx) in place of the
// review, and the buyer's list is read again (src/requests/MyReservationsFlow.tsx).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { formatAmount, spokenAmount } from "@monbro/domain/format";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, newCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { theirOfferQuery, type TheirOffer } from "../api/matches.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import {
  createReservation,
  previewReservation,
  type ReservationPreviewed,
  type ReserveTerms,
  type TheirReservation,
} from "../api/reservations.ts";
import { tb } from "../copy/index.ts";
import { ReservationReview, type ChangedView, type ReviewView, type StockView } from "../screens/Reservation.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { feeRowsOf, place, priceRowsOf, stateAt as offerStateAt, warrantyWord } from "./matchWords.ts";
import { toShop } from "./open.ts";
import {
  deadlineOf,
  holdLine,
  newTotalLabel,
  payOf,
  pickupLines,
  productOf,
  refusalBody,
  refusalOf,
  tickLabel,
  type Refusal,
} from "./reservationWords.ts";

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

/** F37's review, from the offer as read now and the preview's answer (the Lab draws it too). */
export function reviewOf(offer: TheirOffer, preview: ReservationPreviewed, now: number): ReviewView {
  const pickup = pickupLines(preview.pickup);
  return {
    product: productOf({ ...preview, variant: preview.product.variant, condition: preview.product.condition }),
    pay: payOf(preview.amountDue),
    rows: [...priceRowsOf(offer), { label: tb("reserve.warranty"), value: warrantyWord(offer.warrantyMonths) }],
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

/** F42: its units went to someone else: none left, or fewer than asked (« Il n’en reste que 2. »). */
export const stockOf = (available: number | null): StockView => ({
  title:
    available === null || available === 0
      ? tb("reserve.stockTitle")
      : available === 1
        ? tb("reserve.stockOne")
        : tb("reserve.stockFew", { count: String(available) }),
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
  const stock: StockView | null = mine && refusal?.kind === "stock" ? stockOf(refusal.available) : null;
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
      product={mine ? productOf(mine, true) : null}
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
