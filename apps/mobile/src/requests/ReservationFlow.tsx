// « Ma réservation » (B22 and B23 as one page; docs/plans/simple-reservation.md; src/screens/Reservation.tsx
// draws it). Read by its id when it opens (`getReservation`), in memory only (T14); or, when it can't be
// read now and wasn't yet, as Mes réservations kept it on the phone, labelled with the time of that read
// and its code masked (F48; T52, FQ50): once the server says it isn't the buyer's (T7) it's never shown.
// Its state is the one as of now by the server's clock (T1), moved on by the phone's clock between
// reads. The code has its own rules and its own hook (src/requests/usePickupCode.ts; T13).
// "Annuler ma réservation" is asked first, then sent under one key with the version read (T54). Made,
// cancelled, or read otherwise than the buyer's list kept it, the list is read again
// (src/requests/MyReservationsFlow.tsx), so Accueil and Mes réservations never keep it to collect.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { BackHandler, type Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { intentQuery } from "../api/intents.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import { paymentQuery } from "../api/payments.ts";
import { purchaseQuery } from "../api/receipt.ts";
import {
  cancelReservation,
  myReservationsQuery,
  reservationQuery,
  type MyReservations,
  type TheirReservation,
} from "../api/reservations.ts";
import { tb } from "../copy/index.ts";
import { FOLLOW_MS } from "../plans/follow.ts";
import { failureOf } from "../prefs/save.ts";
import { ReservationPage, type CancelProps } from "../screens/Reservation.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { toShop } from "./open.ts";
import { kindOf, refreshedOf, reservationViewOf, type Released, type ReservationKind } from "./pickupWords.ts";
import { useCaseAbout, useHelpWithPayment } from "./theirCase.ts";
import { usePickupCode } from "./usePickupCode.ts";

/** "Annuler ma réservation": asked, sent once under one key for the version read, and what became of
 * the last try. */
function useCancel(mine: TheirReservation | null, kind: ReservationKind | null, readAgain: () => Promise<unknown>) {
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const command = useCommand();
  const flying = useRef(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // It reads reserved: to collect, or held by a case.
  const reserved = kind === "ready" || kind === "held";
  // A try's outcome. One whose answer was lost, or too many tries, is about the version it was sent
  // with (`at`), and goes once the reservation reads otherwise (cancelled meanwhile, say). A
  // cancellation sent for a version since changed says so while it's still reserved, and that it
  // can't be cancelled once it isn't.
  const [told, setTold] = useState<{ text: string; at: number | null } | "changed" | null>(null);
  const notice =
    told === "changed"
      ? reserved
        ? tb("reserve.cancelChanged")
        : tb("reserve.cancelConflict")
      : told && (told.at === null || told.at === mine?.version)
        ? told.text
        : null;
  const setNotice = (text: string | null, at: number | null = null) => {
    setTold(text === null ? null : { text, at });
  };
  // The question closes by itself once it can't be cancelled any more: handed over, or past its deadline.
  const open = asking && reserved && mine !== null;
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useFocusOnClose(open, opener);
  useAnnounce(open ? "ask" : null, `${tb("reserve.cancelTitle")} ${tb("reserve.cancelBody")}`);
  useAnnounce(notice ? `notice:${notice}` : null, notice ?? "");
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setAsking(false);
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [open]);

  async function cancelNow() {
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
      if (mine.offer) {
        void client.invalidateQueries({ queryKey: keys.matchesOf(mine.offer.intentId) });
        void client.invalidateQueries({ queryKey: keys.intent(mine.offer.intentId), exact: true });
        void client.invalidateQueries({ queryKey: keys.theirOffer(mine.offer.id) });
      }
      void client.invalidateQueries({ queryKey: keys.myIntents() });
      void client.invalidateQueries({ queryKey: keys.myReservations() });
    } catch (error) {
      command.settle(error);
      // Whatever became of it (cancelled with its answer lost, changed, or ended since), the buyer's
      // list reads it again.
      void client.invalidateQueries({ queryKey: keys.myReservations() });
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        // It may be cancelled: read again at once, so a code on screen goes if it is. Otherwise the
        // notice stands, and « Annuler la réservation » sends the same key.
        setNotice(tb("reserve.cancelUnconfirmed"), mine.version);
        void readAgain();
      } else if (failure.kind === "rateLimited") setNotice(tooManyTitle(failure.waitSeconds), mine.version);
      else {
        // Read again: no longer reserved says it can't be cancelled; changed since it was read (a case
        // holding it, say) shows the newer version to cancel again, if the buyer still wants to.
        setAsking(false);
        if (failure.kind === "stateConflict") setNotice(tb("reserve.cancelConflict"));
        else if (failure.kind === "versionConflict") setTold("changed");
        void readAgain();
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  const cancel: CancelProps = {
    // One a plan made isn't its buyer's to cancel any more: its price is set, and it's paid for (T43).
    offered: reserved && mine !== null && !mine.plan,
    asking: open,
    busy,
    notice,
    onAsk: () => {
      setNotice(null);
      setAsking(true);
    },
    onConfirm: () => {
      void cancelNow();
    },
    onKeep: () => {
      setAsking(false);
    },
  };
  return { cancel, cancelRef: opener };
}

/** « Ma réservation »: to collect with its code, held by a case, or ended. */
export function ReservationScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const reservationId = typeof id === "string" ? id : "";
  const reservation = useQuery({
    queryKey: keys.reservation(reservationId),
    queryFn: reservationQuery(send, reservationId),
    // Read again as the page comes back in front, once its copy is half a minute old.
    enabled: focused && reservationId !== "",
    refetchOnMount: "always",
    // The shop hands it over, or a case holds it, meanwhile: the page in front finds out by itself.
    refetchInterval: ({ state }) => (focused && state.data?.data?.state === "reserved" ? FOLLOW_MS : false),
  });
  // Mes réservations' copy, as kept on the phone: what shows when the reservation can't be read (F48).
  const list = useQuery({ queryKey: keys.myReservations(), queryFn: myReservationsQuery(send), enabled: false });
  const mine = reservation.data?.data ?? null;
  const offline = !online || reservation.fetchStatus === "paused";
  // Never answered, its read failed online (a refusal or an answer the guard refused; NOT_FOUND answers
  // null). Read once, a later read that fails leaves its code as it was (the code's own read asks the
  // server), and the page says when it was read (`behind`).
  const unread = reservation.data === undefined && reservation.error !== null && reservation.fetchStatus !== "fetching";
  // The kept copy only while the reservation can't be read now, offline or failed, and was never
  // answered: once the server says it isn't the buyer's (T7) it isn't shown, and while it's read the
  // page waits. Shown, it's labelled with the time of its read and its code masked (T52, FQ50).
  const kept =
    reservation.data === undefined && (offline || unread)
      ? (list.data?.data.items.find((one) => one.id === reservationId) ?? null)
      : null;
  const source = mine ?? kept;
  const now = useServerNow(
    mine?.serverTime ?? list.data?.data.serverTime,
    mine ? reservation.dataUpdatedAt : list.dataUpdatedAt,
    source ? [source.deadline] : [],
  );
  const kind = source ? kindOf(source, now) : null;

  // A reservation read here otherwise than the buyer's list kept it (handed over, cancelled on another
  // phone, held by a case) has the list read again. The query shares an answer read again unchanged, so
  // this runs once per change.
  useEffect(() => {
    if (!mine) return;
    const listed = client
      .getQueryData<Fetched<MyReservations>>(keys.myReservations())
      ?.data.items.find((one) => one.id === mine.id);
    if (
      listed &&
      (listed.state !== mine.state ||
        listed.onHold !== mine.onHold ||
        listed.deadline !== mine.deadline ||
        listed.plan?.late !== mine.plan?.late)
    )
      void client.invalidateQueries({ queryKey: keys.myReservations() });
  }, [mine, client]);

  // One a plan made: its payment says what comes back of its money, and what help there is.
  const plan = mine?.plan ?? null;
  const paymentId = plan?.paymentId ?? "";
  const payment = useQuery({
    queryKey: keys.payment(paymentId),
    queryFn: paymentQuery(send, paymentId),
    enabled: paymentId !== "",
    refetchOnMount: "always",
  });
  const paid = payment.data?.data ?? null;
  const help = useHelpWithPayment(paymentId, paid);
  // Both at once: what ended one a plan made is what its money comes back for.
  const { refetch } = reservation;
  const { refetch: refetchPayment } = payment;
  const readAgain = useCallback(() => {
    if (paymentId !== "") void refetchPayment();
    return refetch();
  }, [paymentId, refetch, refetchPayment]);

  // It has become something else while the page is open: so has what its payment says of its money (T41).
  const state = mine?.state;
  const wasState = useRef(state);
  useEffect(() => {
    if (wasState.current !== undefined && state !== wasState.current && paymentId !== "") void refetchPayment();
    wasState.current = state;
  }, [state, paymentId, refetchPayment]);

  const { code, openerRef: reissueRef } = usePickupCode({
    reservationId,
    token: source ? `${source.state} ${String(source.onHold)} ${source.deadline}` : "",
    ready: kind === "ready",
    online,
    readAgain,
  });
  const { cancel, cancelRef } = useCancel(mine, kind, readAgain);

  // The request, when it came from one, read for « Ta recherche peut reprendre » once the reservation released it.
  const intentId = mine?.offer?.intentId ?? null;
  const intent = useQuery({
    queryKey: keys.intent(intentId ?? ""),
    queryFn: intentQuery(send, intentId ?? ""),
    enabled: intentId !== null && (kind === "expired" || kind === "cancelled"),
    refetchOnMount: "always",
  });
  const found = intent.data?.data ?? null;
  const request: Released | null = found
    ? { state: found.state, expiresAt: found.expires_at, title: found.product.title }
    : null;
  // When a collected one was handed over, from its purchase's receipt (B24 reads the rest).
  const purchase = useQuery({
    queryKey: keys.purchase(mine?.purchaseId ?? ""),
    queryFn: purchaseQuery(send, mine?.purchaseId ?? ""),
    enabled: mine !== null && kind === "collected",
  });
  // The case that holds it, or that resolved it, for « Suivre mon dossier » (F43, F47).
  const decided = kind === "resolved" && (!plan || plan.ended === "dispute");
  const follow = useCaseAbout(plan ? paymentId : reservationId, mine !== null && (kind === "held" || decided), now);

  const stale = offline || unread;
  const behind = mine !== null && reservation.error !== null ? failureOf(reservation.error).kind : null;
  const gone = reservationId === "" || (reservation.data !== undefined && mine === null);
  const view =
    source && !gone
      ? reservationViewOf(source, now, {
          // A code on screen stays while the page is open (FQ50).
          masked: stale && code.shown === null,
          old: stale || behind !== null,
          handedOverAt: purchase.data?.data?.receipt?.handedOverAt ?? null,
          request,
          // A refund as an answer of now has it, or none said (T41).
          refund: (payment.error === null && paid?.refunds.find(({ reason }) => reason === plan?.ended)) || null,
        })
      : null;
  // A plan's last day that passes while the page is open: said once, as the page says it (ux §16).
  const late = kind === "ready" ? (view?.status ?? null) : null;
  const [wasInTime, setWasInTime] = useState(false);
  if (kind === "ready" && !late && !wasInTime) setWasInTime(true);
  useAnnounce(wasInTime && late ? "late" : null, late ? [late.title, late.body].filter(Boolean).join(". ") : "");
  // Not to collect any more while the page is open (handed over, held by a case, ended): said once, as the page says it.
  const [wasReady, setWasReady] = useState(false);
  if (kind === "ready" && !wasReady) setWasReady(true);
  const became = wasReady && kind !== "ready" ? kind : null;
  useAnnounce(became, [view?.status?.title, view?.status?.body].filter(Boolean).join(". "), focused);
  const answeredAt = mine ? (reservation.data?.at ?? mine.serverTime) : (list.data?.at ?? list.data?.data.serverTime);
  const retry = () => {
    void readAgain();
  };
  return (
    <ReservationPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/moi");
      }}
      view={view}
      stopped={
        gone
          ? { kind: "gone" }
          : view
            ? null
            : offline
              ? { kind: "offline" }
              : unread
                ? { kind: "failed", onRetry: retry }
                : { kind: "loading" }
      }
      stale={
        view && (stale || behind)
          ? {
              reason: offline || behind === "offline" ? "offline" : "failed",
              refreshedAt: answeredAt ? refreshedOf(answeredAt) : null,
            }
          : null
      }
      code={code}
      cancel={cancel}
      cancelRef={cancelRef}
      reissueRef={reissueRef}
      onConversation={
        mine?.threadId && intentId !== null
          ? () => {
              router.navigate({
                pathname: "/recherches/[id]/conversation",
                params: { id: intentId, fil: mine.threadId ?? "" },
              });
            }
          : undefined
      }
      onShop={toShop(router, mine?.storefrontId)}
      // While it can be collected, as the server last said it is.
      onReport={
        mine && !plan && kind === "ready"
          ? () => {
              router.push({ pathname: "/assistance/nouveau", params: { reservation: reservationId } });
            }
          : undefined
      }
      onHelp={plan && kind === "ready" ? help : undefined}
      simulated={source?.plan?.simulated ?? false}
      onPayment={
        plan
          ? () => {
              router.push({ pathname: "/paiements/[id]", params: { id: paymentId } });
            }
          : undefined
      }
      follow={follow}
      onResume={() => {
        if (intentId !== null) router.navigate({ pathname: "/recherches/[id]", params: { id: intentId } });
      }}
      onReceipt={() => {
        if (mine) router.push({ pathname: "/recu/[id]", params: { id: mine.purchaseId } });
      }}
      onRetry={retry}
      offline={!online}
    />
  );
}
