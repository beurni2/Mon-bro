// The buyer's case (B30 / Pris en charge, Résolu, Recours: F53 to F55; docs/plans/stage-2-app-support.md;
// src/screens/Support.tsx draws it). Read by its id each time it opens (`getSupportCase`, memory only,
// T14); another's, or none, reads as gone (T7); read, then offline or a failed read again: as last read,
// with when (T49).
// « Ajouter une précision » (a text, a photo or both) while Mon Bro examines it or its appeal, and
// « Contester cette décision », once, when it's resolved (FQ72): each under one key for every try (T54),
// its words held as sent while an answer is unknown. STATE_CONFLICT means the case moved on: it's read
// again and shown as it is, and what wasn't sent is said. An answer may be an earlier try's, replayed as
// it was then: the case is read again after each.
// « Ma réservation », under this page, follows it: a hold the case no longer has, or a reservation it
// cancelled, is read again there.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { BackHandler, type Pressable } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { retryable } from "../api/query.ts";
import type { Fetched } from "../api/query.ts";
import { reservationQuery, type TheirReservation } from "../api/reservations.ts";
import { addToCase, appealCase, caseQuery } from "../api/support.ts";
import { tb } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { CasePage, type CasePageProps, type SendNotice } from "../screens/Support.tsx";
import { useHere } from "../session/here.ts";
import { useAnnounce, useFocusOnClose } from "../ui/a11y.ts";
import { JUDGED, noticeOf, photoRefused } from "./CaseFormFlow.tsx";
import { useServerNow } from "./CompareFlow.tsx";
import { useEvidence } from "./evidence.ts";
import { refreshedOf } from "./pickupWords.ts";
import { stateAt } from "./reservationWords.ts";
import { caseViewOf } from "./supportWords.ts";

type Kind = "add" | "contest";
/** What a try sent, held while its answer is unknown. */
type Try = { kind: Kind; text: string; photoId: string | null };

export function CaseScreen() {
  const { id, envoye } = useLocalSearchParams<{ id?: string; envoye?: string }>();
  const caseId = typeof id === "string" ? id : "";
  return <CaseOf key={caseId} caseId={caseId} sent={envoye ?? null} />;
}

/** `sent`: what the form it was opened from says (src/requests/CaseFormFlow.tsx, `Sent`). */
function CaseOf({ caseId, sent }: { caseId: string; sent: string | null }) {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const read = useQuery({
    queryKey: keys.supportCase(caseId),
    queryFn: caseQuery(send, caseId),
    enabled: caseId !== "",
    refetchOnMount: "always",
  });
  const one = read.data?.data ?? null;
  const subject = one?.subject ?? null;
  const outcome = subject?.type === "reservation" ? (one?.resolution?.outcome ?? null) : null;
  // F54's « Reprendre ma recherche »: the request the cancelled reservation came from. A lifted hold's new
  // deadline is said while the reservation can still be collected.
  const cancelled = outcome === "reservation_cancelled";
  const reservation = useQuery({
    queryKey: keys.reservation(subject?.id ?? ""),
    queryFn: reservationQuery(send, subject?.id ?? ""),
    enabled: cancelled || outcome === "hold_lifted",
  });
  const now = useServerNow(one?.serverTime, read.dataUpdatedAt, []);

  const [open, setOpen] = useState<Kind | null>(null);
  const [texts, setTexts] = useState<Record<Kind, string>>({ add: "", contest: "" });
  const [sendNotice, setSendNotice] = useState<SendNotice | null>(null);
  const [tries, setTries] = useState(0);
  /** Each kind's try whose answer is unknown: a lost precision never locks the appeal, nor the reverse. */
  const [lost, setLost] = useState<Record<Kind, Try | null>>({ add: null, contest: null });
  const [busy, setBusy] = useState(false);
  /** What the last send did, or that the case moved on: over the case. */
  const [told, setTold] = useState<{ text: string; shown: boolean } | null>(null);
  const flying = useRef(false);
  const commands = { add: useCommand(), contest: useCommand() };
  const here = useHere();
  const evidence = useEvidence(null, () => undefined);
  const opener = useRef<ComponentRef<typeof Pressable> | null>(null);
  useAnnounce(sendNotice ? `notice:${String(tries)}` : null, sendNotice?.text ?? "");
  useAnnounce(told ? `told:${String(tries)}` : null, told?.text ?? "");

  const theirs = reservation.data?.data ?? null;
  const view = one ? caseViewOf(one, now, theirs === null || stateAt(theirs, now) === "reserved") : null;
  // The photo that didn't join the case before the buyer came here (F52), for as long as it has none.
  const missing =
    sent === "sans-photo" && one?.photos === 0
      ? tb(view?.mayAdd ? "support.photoMissingAdd" : "support.photoMissing")
      : null;
  useAnnounce(
    sent === "1" || sent === "photo" ? "sent" : null,
    tb(sent === "photo" ? "support.onePhoto" : "support.savedTitle"),
  );
  useAnnounce(missing ? "missing" : null, missing ?? "");
  const kind = open === "add" && view?.mayAdd ? "add" : open === "contest" && view?.mayContest ? "contest" : null;
  useFocusOnClose(kind !== null, opener);
  const held = kind ? lost[kind] : null;
  const text = held?.text ?? (kind ? texts[kind] : "");
  // A photo on its way, or that failed, is waited for or taken off: it never goes missing unsaid.
  const settled = evidence.photo.kind === "none" || evidence.photo.kind === "sent" || evidence.photo.kind === "gone";
  const ready =
    held !== null ||
    (kind === "contest" ? text.trim() !== "" : settled && (text.trim() !== "" || evidence.uploadId !== null));

  // What it's about, for the page it was opened from: a reservation, or the payment of one a plan made.
  const subjectId = subject?.type === "reservation" ? subject.id : null;
  const paymentId = one?.payment?.id ?? null;
  const { onHold } = one ?? { onHold: false };
  useEffect(() => {
    if (subjectId === null && paymentId === null) return;
    const kept = client
      .getQueriesData<Fetched<TheirReservation | null>>({ queryKey: keys.reservations() })
      .map(([, read]) => read?.data)
      .find((it) => it && (it.id === subjectId || (it.plan !== undefined && it.plan.paymentId === paymentId)));
    if (!kept || (kept.onHold === onHold && !(cancelled && kept.state === "reserved"))) return;
    void client.invalidateQueries({ queryKey: keys.reservation(kept.id) });
    void client.invalidateQueries({ queryKey: keys.myReservations() });
    if (paymentId !== null) void client.invalidateQueries({ queryKey: keys.payment(paymentId) });
  }, [client, subjectId, paymentId, onHold, cancelled]);

  async function sendIt() {
    if (flying.current || !online || kind === null || !ready) return;
    const tried: Try = held ?? {
      kind,
      text: text.trim(),
      photoId: kind === "add" ? evidence.uploadId : null,
    };
    flying.current = true;
    setBusy(true);
    setSendNotice(null);
    setTold(null);
    const command = commands[tried.kind];
    const key = command.key(JSON.stringify([tried.text, tried.photoId]));
    const still = here();
    try {
      const answer =
        tried.kind === "add"
          ? await addToCase(send, key, caseId, { text: tried.text, photoId: tried.photoId })
          : await appealCase(send, key, caseId, tried.text);
      command.settle();
      // A read on its way would put the case back as it was: it's cancelled first. Then it's read again.
      await client.cancelQueries({ queryKey: keys.supportCase(caseId), exact: true });
      if (still()) client.setQueryData(keys.supportCase(caseId), answer);
      void client.invalidateQueries({ queryKey: keys.supportCase(caseId), exact: true });
      void client.invalidateQueries({ queryKey: keys.supportCases() });
      setLost((was) => ({ ...was, [tried.kind]: null }));
      setOpen(null);
      setTexts((was) => ({ ...was, [tried.kind]: "" }));
      if (tried.photoId !== null) evidence.remove();
      setTries((was) => was + 1);
      setTold({ text: tb(tried.kind === "add" ? "support.added" : "support.appealReceived"), shown: false });
    } catch (error) {
      const failure = failureOf(error);
      // A refusal that judged nothing leaves a lost try as unknown as it was: its key stays (T54).
      if (held === null || JUDGED.includes(failure.kind)) command.settle(error);
      setTries((was) => was + 1);
      if (JUDGED.includes(failure.kind)) setLost((was) => ({ ...was, [tried.kind]: null }));
      else if (retryable(error)) setLost((was) => ({ ...was, [tried.kind]: tried }));
      if (photoRefused(failure)) evidence.lapse();
      else if (failure.kind === "stateConflict" || failure.kind === "missing") {
        setTold({ text: tb(`support.changed.${tried.kind}`), shown: true });
        // A precision refused because the case was decided: its words can still serve the appeal.
        if (tried.kind === "add")
          setTexts((was) => ({ ...was, contest: was.contest === "" ? tried.text : was.contest }));
        await read.refetch();
      } else setSendNotice(noticeOf(error, held !== null));
    } finally {
      flying.current = false;
      setBusy(false);
    }
  }

  const close = () => {
    if (busy) return;
    setOpen(null);
    setSendNotice(null);
  };
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/moi/dossiers", { withAnchor: true });
  };
  // Android's Back closes what's being written first; its words stay until the case closes.
  const closing = useRef(close);
  useEffect(() => {
    closing.current = close;
  });
  const writing = kind !== null;
  useEffect(() => {
    if (!writing) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closing.current();
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [writing]);

  const start = (next: Kind) => () => {
    setTold(null);
    setSendNotice(null);
    setOpen(next);
  };
  const intentId = theirs?.offer?.intentId ?? null;
  const payment = one?.payment ?? null;
  const ways: CasePageProps["ways"] = payment
    ? [
        {
          label: tb("support.seePayment"),
          onPress: () => {
            router.dismissTo({ pathname: "/paiements/[id]", params: { id: payment.id } });
          },
          testID: "case-payment",
        },
      ]
    : !subject
      ? []
      : cancelled && intentId !== null
        ? [
            {
              label: tb("reserve.resume"),
              onPress: () => {
                router.navigate({ pathname: "/recherches/[id]", params: { id: intentId } });
              },
              testID: "case-resume",
            },
          ]
        : subject.type === "reservation"
          ? [
              {
                label: tb("support.seeReservation"),
                onPress: () => {
                  router.dismissTo({ pathname: "/reservations/[id]", params: { id: subject.id } });
                },
                testID: "case-reservation",
              },
            ]
          : subject.type === "purchase"
            ? [
                {
                  label: tb("pickup.receipt"),
                  onPress: () => {
                    router.dismissTo({ pathname: "/recu/[id]", params: { id: subject.id } });
                  },
                  testID: "case-receipt",
                },
              ]
            : [
                {
                  label: tb("edit.see"),
                  onPress: () => {
                    // From Mes dossiers, « Mes recherches » goes beneath it, so its Back leads there.
                    router.dismissTo(
                      { pathname: "/recherches/[id]", params: { id: subject.id } },
                      { withAnchor: true },
                    );
                  },
                  testID: "case-request",
                },
              ];

  const offline = !online || read.fetchStatus === "paused";
  const unread = read.error !== null && read.fetchStatus !== "fetching";
  const again = () => {
    void read.refetch();
  };
  const gone = caseId === "" || (read.data !== undefined && one === null);
  return (
    <CasePage
      onBack={back}
      view={gone ? null : view}
      stopped={
        gone
          ? { kind: "gone" }
          : view
            ? null
            : offline
              ? { kind: "offline", onRetry: again }
              : unread
                ? { kind: "failed", onRetry: again }
                : { kind: "loading" }
      }
      stale={
        view && one && (offline || unread)
          ? {
              reason: offline ? "offline" : "failed",
              refreshedAt: refreshedOf(read.data?.at ?? one.serverTime),
              onRetry: again,
            }
          : null
      }
      notice={told?.shown ? told.text : missing}
      adding={
        kind === null
          ? null
          : {
              kind,
              text,
              onText: (typed) => {
                if (held) return;
                setTexts((was) => ({ ...was, [kind]: typed }));
                setSendNotice(null);
              },
              evidence:
                kind === "add"
                  ? {
                      photo: evidence.photo,
                      onPick: evidence.pick,
                      onRetry: evidence.retry,
                      onRemove: evidence.remove,
                      held: busy || held !== null,
                    }
                  : null,
              notice: sendNotice ?? (held ? { text: tb("support.unconfirmed"), wait: true } : null),
              held: held !== null,
              busy,
              offline: !online,
              ready,
              onSend: () => {
                void sendIt();
              },
              onCancel: close,
            }
      }
      onAdd={start("add")}
      onContest={start("contest")}
      openerRef={opener}
      ways={ways}
    />
  );
}
