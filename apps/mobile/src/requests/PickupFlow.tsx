// B23's flow (slice 8a; docs/plans/stage-2-app-pickup.md; src/screens/Pickup.tsx draws it).
// The reservation is read by its id when B23 opens (`getReservation`, memory only), or shown as
// Mes réservations kept it when it can't be read (F48). Its state is the one as of now by the
// server's clock (T1), moved on by the phone's clock between reads.
// The code (T13, FQ50): read only once the buyer ticked the check of the product and the amount and
// chose « Afficher mon code » (handoff 3's D1), never at B23's opening; held by its own query in
// memory while B23 is open, offline too, and removed as soon as B23 closes (`gcTime: 0`), when the
// check is unticked, and once the reservation reads otherwise than ready (expired at its deadline,
// collected, held by a case). STATE_CONFLICT on its read means the reservation changed: it's read
// again. Never in the persisted cache (src/api/keys.ts), a log or another screen.
// « Obtenir un nouveau code »: asked first, then `reissuePickupCode` under one key for every retry
// (T54); the old code is hidden at once (handoff 4's part 5: the old value masked as soon as it's
// sent), and the new one read once answered. With no answer back the code stays hidden and isn't
// read (F08): a read alone can't tell whether the replacement went, so « Réessayer » sends it again
// under its key, replaced once, and only then reads the code.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { BackHandler, type Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { Fetched } from "../api/query.ts";
import { purchaseQuery } from "../api/receipt.ts";
import {
  myReservationsQuery,
  pickupCodeQuery,
  reissuePickupCode,
  reservationQuery,
  type MyReservations,
} from "../api/reservations.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { PickupPage } from "../screens/Pickup.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { useServerNow } from "./CompareFlow.tsx";
import { toShop } from "./open.ts";
import { codeSpoken, kindOf, pickupViewOf, refreshedOf, validOf } from "./pickupWords.ts";
import { useCaseAbout } from "./theirCase.ts";

export function PickupScreen() {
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
  // Mes réservations' copy, as kept on the phone: what F48 shows when the reservation can't be read.
  const list = useQuery({ queryKey: keys.myReservations(), queryFn: myReservationsQuery(send), enabled: false });
  const mine = reservation.data?.data ?? null;
  const offline = !online || reservation.fetchStatus === "paused";
  // Read online and failed (a refusal or an answer the guard refused; NOT_FOUND answers null).
  const unread = reservation.data === undefined && reservation.error !== null && reservation.fetchStatus !== "fetching";
  // The kept copy only while the reservation can't be read now, offline or failed, and was never
  // answered: once the server says it isn't the buyer's (T7) it isn't shown, and while it's read B23
  // waits. Shown, it's labelled with the time of its read and its code masked (T52, FQ50).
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
  const ready = kind === "ready";

  const [checked, setChecked] = useState(false);
  // « Afficher mon code » holds for the reservation as it read when chosen: once it reads otherwise
  // (held, then released by its case with a new deadline, say), the buyer chooses again.
  const token = source ? `${source.state} ${String(source.onHold)} ${source.deadline}` : "";
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const revealed = revealedFor === token && token !== "";
  const usable = ready && checked && revealed;
  // A replacement sent with no answer back (F08): the code is hidden and not read until it's settled.
  // `lost` counts the tries with no answer, so a second one lost is said again.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [lost, setLost] = useState(0);
  const code = useQuery({
    queryKey: keys.pickupCode(reservationId),
    queryFn: pickupCodeQuery(send, reservationId),
    enabled: reservationId !== "" && usable && !unconfirmed,
    gcTime: 0,
  });

  const shown = usable && code.data ? code.data.data : null;
  // Whether the code may be read, as of the latest render: a reissue answered once it may not (past
  // the deadline, the reservation read otherwise) doesn't read the new code.
  const usableNow = useRef(usable);
  useEffect(() => {
    usableNow.current = usable;
  }, [usable]);
  // B23 closed: a reissue answered after it reads no code (the code is read on B23 alone).
  useEffect(
    () => () => {
      usableNow.current = false;
    },
    [],
  );

  // The code goes as soon as it can't be used: unticked, past the deadline, or the reservation read
  // otherwise. The query is removed, so nothing holds it.
  useEffect(() => {
    if (!usable) client.removeQueries({ queryKey: keys.pickupCode(reservationId), exact: true });
  }, [usable, client, reservationId]);

  // STATE_CONFLICT or NOT_FOUND on the code: the reservation changed (handed over, cancelled
  // elsewhere, held, or gone): read it again, and the buyer's list with it. The code's query keeps its
  // refusal, so it isn't read again until the buyer chooses to.
  const codeFailed = code.error ? failureOf(code.error) : null;
  const codeFailure = codeFailed?.kind ?? null;
  const codeWait = codeFailed?.kind === "rateLimited" ? codeFailed.waitSeconds : undefined;
  const readAgain = reservation.refetch;
  useEffect(() => {
    if (codeFailure !== "stateConflict" && codeFailure !== "missing") return;
    void readAgain();
    void client.invalidateQueries({ queryKey: keys.myReservations() });
  }, [codeFailure, client, readAgain]);

  // Slice 7b's rule: a reservation read here otherwise than the buyer's list kept it has the list
  // read again, so Accueil and Mes réservations never keep it to collect.
  useEffect(() => {
    if (!mine) return;
    const listed = client
      .getQueryData<Fetched<MyReservations>>(keys.myReservations())
      ?.data.items.find((one) => one.id === mine.id);
    if (listed && (listed.state !== mine.state || listed.onHold !== mine.onHold || listed.deadline !== mine.deadline))
      void client.invalidateQueries({ queryKey: keys.myReservations() });
  }, [mine, client]);

  // F46: when a collected one was handed over, from its purchase's receipt (B24 reads the rest).
  const collected = mine !== null && kind === "collected";
  const purchase = useQuery({
    queryKey: keys.purchase(mine?.purchaseId ?? ""),
    queryFn: purchaseQuery(send, mine?.purchaseId ?? ""),
    enabled: collected,
  });

  // F47: the case that holds it, for « Suivre mon dossier ».
  const follow = useCaseAbout(reservationId, mine !== null && kind === "held", now);

  const command = useCommand();
  const flying = useRef(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; done: boolean } | null>(null);
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useFocusOnClose(asking, opener);
  useAnnounce(asking ? "ask" : null, `${tb("pickup.reissueTitle")} ${tb("pickup.reissueBody")}`);
  useAnnounce(notice ? `notice:${notice.text}` : null, notice?.text ?? "");
  useAnnounce(unconfirmed ? `unconfirmed:${String(lost)}` : null, tb("pickup.reissueUnconfirmed"));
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

  async function reissue() {
    if (flying.current || !online || !ready) return;
    flying.current = true;
    setBusy(true);
    setNotice(null);
    try {
      await reissuePickupCode(send, command.key(`reissue ${reservationId}`), reservationId);
      command.settle();
      setAsking(false);
      setUnconfirmed(false);
      // The old code no longer works: nothing shows it while the new one is read, and only while it may
      // be read on B23 (`usableNow`: open, the reservation as chosen, before its deadline). A refetch
      // ignores `enabled`, so that's the only gate here.
      client.removeQueries({ queryKey: keys.pickupCode(reservationId), exact: true });
      const read = usableNow.current ? await code.refetch() : null;
      setNotice(
        read?.status === "success" && usableNow.current
          ? { text: tb("pickup.reissued"), done: true }
          : { text: tb("pickup.reissuedHidden"), done: false },
      );
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      if (failure.kind === "offline" || failure.kind === "unavailable") {
        // The server may have made a new code: the one shown may no longer work, and a read can't say
        // whether it went. It stays hidden, unread, until « Réessayer » sends the same key, so the code
        // is replaced once (F08).
        setAsking(false);
        setUnconfirmed(true);
        setLost((tries) => tries + 1);
        client.removeQueries({ queryKey: keys.pickupCode(reservationId), exact: true });
      } else if (failure.kind === "stateConflict" || failure.kind === "missing") {
        setAsking(false);
        setUnconfirmed(false);
        setNotice({ text: tb("pickup.reissueEnded"), done: false });
        void reservation.refetch();
      } else {
        // Judged on its merits under the key, or limited before it was (the API's promise: a key it
        // committed replays, never limited): no code was made by this key, so the one there works.
        // After a try with no answer, it's read again (F08 ends).
        setUnconfirmed(false);
        setNotice({
          text: failure.kind === "rateLimited" ? tooManyTitle(failure.waitSeconds) : tb("pickup.reissueFailed"),
          done: false,
        });
      }
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: "/reservations/[id]", params: { id: reservationId } });
  };

  const codeOnScreen = shown !== null;
  const view = source
    ? pickupViewOf(source, now, {
        offline: (offline || unread) && !codeOnScreen,
        handedOverAt: purchase.data?.data?.receipt?.handedOverAt ?? null,
      })
    : null;
  const answeredAt = mine ? (reservation.data?.at ?? mine.serverTime) : (list.data?.at ?? list.data?.data.serverTime);
  const gone = reservationId === "" || (reservation.data !== undefined && mine === null);
  return (
    <PickupPage
      onBack={back}
      view={gone ? null : view}
      stopped={
        gone
          ? { kind: "gone" }
          : view
            ? null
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
      stale={
        view && (offline || unread)
          ? { reason: offline ? "offline" : "failed", refreshedAt: answeredAt ? refreshedOf(answeredAt) : null }
          : null
      }
      code={{
        checked,
        onCheck: () => {
          // Unticked, the code is hidden, and ticked again it waits for « Afficher mon code ».
          setChecked((was) => !was);
          setRevealedFor(null);
          setNotice(null);
        },
        onShow: () => {
          if (!checked || !online) return;
          if (revealed) void code.refetch();
          else setRevealedFor(token);
        },
        shown: shown
          ? { digits: shown.code, spoken: codeSpoken(shown.code), valid: validOf(shown.expiresAt, now) }
          : null,
        loading: usable && code.data === undefined && code.fetchStatus === "fetching",
        failed:
          usable &&
          code.data === undefined &&
          code.fetchStatus === "idle" &&
          code.error &&
          codeFailure !== "stateConflict" &&
          codeFailure !== "missing"
            ? {
                // Too many reads: the server's wait, never « check your connection ».
                body: codeWait !== undefined ? tooManyTitle(codeWait) : tb("pickup.codeFailedBody"),
                retry: () => {
                  void code.refetch();
                },
              }
            : null,
        offline: !online,
        reissue: {
          asking,
          busy,
          unconfirmed,
          notice,
          onAsk: () => {
            setNotice(null);
            setAsking(true);
          },
          onConfirm: () => {
            void reissue();
          },
          onKeep: () => {
            setAsking(false);
          },
          onRetry: () => {
            void reissue();
          },
        },
      }}
      support={{
        // F44: while it can be collected, as the server last said it is.
        onReport:
          mine && ready
            ? () => {
                router.push({ pathname: "/assistance/nouveau", params: { reservation: reservationId } });
              }
            : null,
        follow,
      }}
      openerRef={opener}
      onReservation={() => {
        router.dismissTo({ pathname: "/reservations/[id]", params: { id: reservationId } });
      }}
      onReceipt={() => {
        if (mine) router.push({ pathname: "/recu/[id]", params: { id: mine.purchaseId } });
      }}
      onShop={toShop(router, mine?.storefrontId)}
      onRetry={() => {
        void reservation.refetch();
      }}
    />
  );
}
