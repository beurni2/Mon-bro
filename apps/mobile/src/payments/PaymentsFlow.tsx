// A buyer's payments (Stage 4, slice 2; B28, B04 / Paiement en attente; ux §13 to §15, §26; spec §15; T7, T14, T33,
// T34, T41, T52, T53; docs/plans/stage-4-app-payments.md; src/screens/Payments.tsx draws them):
// - `PaymentsScreen`, Mes paiements, and `useAnyPayment`, its line in Moi once there's one.
// - `PaymentScreen`: one payment, whatever became of it. While the partner hasn't said, the page reads itself again
//   every quarter of a minute, and « Vérifier le statut » has the server ask the partner about that same payment:
//   nothing here starts another (T33). Of two answers, the later by the server's clock is the one shown (T1).
//   One just started by « Payer » is read again every two seconds until the partner's page has its address, then opens
//   it once (B18; src/payments/partnerPage.ts); the page itself is what the buyer comes back to.
// - `useHomePayment`: Accueil's card while one is being checked, read again as often.
// Until the server has answered, or without a connection, the phone still knows which payment is being checked
// (`Unsettled`), so the buyer finds it again and isn't tempted to pay twice (ux §26). It keeps nothing else of any
// payment.
import { skipToken, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  anyPaymentQuery,
  beingCheckedQuery,
  checkPayment,
  isBeingChecked,
  paymentQuery,
  paymentsQuery,
  unsettledOf,
  type PaymentLine,
  type TheirPayment,
  type Unsettled,
} from "../api/payments.ts";
import { changeKept, retryable, type Fetched } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { readNow, staleOf, stoppedOf } from "../daily/read.ts";
import { fromWanted, useFromWanted } from "../plans/useAddZone.ts";
import { failureOf } from "../prefs/save.ts";
import { startAnother } from "../requests/CaseFormFlow.tsx";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { PaymentPage, PaymentsPage, type PaymentCardProps } from "../screens/Payments.tsx";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { openPartnerPage, stopAwaiting, useAwaited } from "./partnerPage.ts";
import { keptCardOf, paymentCardOf, paymentLineOf, paymentViewOf, referenceRow } from "./paymentWords.ts";

/** How often a payment being checked is read again, on its page and on Accueil: as often as the server may ask the
 * partner. A read that failed stops it, until the buyer reads again: the page's « Réessayer » would come and go. */
export const FOLLOW_MS = 15_000;
/** Just started: the server has the partner's address a moment later. Twenty seconds of it, then as any other. */
const SOON_MS = 2_000;
const SOON_READS = 10;
const followed = <T,>(state: { data: Fetched<T> | undefined; error: unknown }, checking: (data: T) => boolean) =>
  state.data !== undefined && state.error === null && checking(state.data.data) ? FOLLOW_MS : false;

/** What the phone's storage keeps of those being checked. */
const useUnsettled = () =>
  useQuery<Fetched<Unsettled[]>>({ queryKey: keys.unsettledPayments(), queryFn: skipToken }).data?.data ?? [];
function keepUnsettled(client: QueryClient, to: (kept: Unsettled[]) => Unsettled[]) {
  client.setQueryData<Fetched<Unsettled[]>>(keys.unsettledPayments(), (was) => ({
    data: to(was?.data ?? []),
    at: null,
  }));
}

/** What the server just said of one, on Accueil and on the phone; null when it isn't there. */
function follow(client: QueryClient, paymentId: string, one: TheirPayment | null) {
  const without = <T extends { id: string }>(items: T[]) => items.filter(({ id }) => id !== paymentId);
  const checking = one !== null && isBeingChecked(one);
  keepUnsettled(client, (kept) => (checking ? [unsettledOf(one), ...without(kept)] : without(kept)));
  if (!checking) {
    // A read still out would bring the card back.
    void client.cancelQueries({ queryKey: keys.paymentsChecked() });
    changeKept<PaymentLine[]>(client, keys.paymentsChecked(), (kept) => ({ ...kept, data: without(kept.data) }));
  }
  // Both are read again the next time they're in front.
  for (const queryKey of [keys.paymentList(), keys.paymentsChecked()])
    void client.invalidateQueries({ queryKey, refetchType: "none" });
}

/** B28 · Mes paiements. */
export function PaymentsScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const { session } = useSession();
  const queryKey = keys.paymentList();
  const query = useQuery({
    queryKey,
    queryFn: paymentsQuery(send),
    enabled: focused && session.status === "signedIn",
  });
  const read = query.data?.data;
  const now = useServerNow(read?.serverTime, query.dataUpdatedAt, []);
  const kept = useUnsettled();
  if (session.status === "guest") return <Redirect href="/moi" />;
  const retry = () => {
    readAgain(client, queryKey, paymentsQuery(send));
  };
  return (
    <PaymentsPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/moi");
      }}
      items={read?.items.map((one) => paymentLineOf(one, new Date(now).toISOString())) ?? null}
      kept={read ? [] : kept.map(keptCardOf)}
      simulated={(read?.items ?? kept).some((one) => one.simulated)}
      stopped={stoppedOf(query, online, retry)}
      stale={read ? staleOf(query, read.serverTime, online, retry) : null}
      onOpen={(id) => {
        router.push({ pathname: "/paiements/[id]", params: { id } });
      }}
    />
  );
}

/** Why a press changed nothing. `wait`: the seconds the server holds every request for. */
type Said = { text: string; wait?: number };
function saidOf(error: unknown): Said {
  const failure = failureOf(error);
  if (failure.kind === "rateLimited") {
    const text = tooManyTitle(failure.waitSeconds);
    return failure.waitSeconds === null ? { text } : { text, wait: failure.waitSeconds };
  }
  return { text: tb(retryable(error) ? "payments.unsure" : "payments.notChecked") };
}

/** B28 · « Suivi du paiement ». */
export function PaymentScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const focused = useIsFocused();
  const here = useHere();
  const { session } = useSession();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const wantedId = useFromWanted();
  const paymentId = typeof id === "string" ? id : "";
  const queryKey = keys.payment(paymentId);
  const awaited = useAwaited(paymentId);
  const query = useQuery({
    queryKey,
    queryFn: paymentQuery(send, paymentId),
    enabled: focused && session.status === "signedIn" && paymentId !== "",
    refetchOnMount: "always",
    // Back from the partner's page, which Android opens beside the app, or from the phone's own menu for paying.
    refetchOnWindowFocus: ({ state }) => (state.data && isBeingChecked(state.data.data) ? "always" : true),
    refetchInterval: ({ state }) => {
      const every = followed(state, isBeingChecked);
      return every !== false && awaited ? SOON_MS : every;
    },
  });
  const read = query.data?.data;
  const payUrl = read?.payUrl ?? null;
  const gone = paymentId === "" || (!read && query.error !== null && failureOf(query.error).kind === "missing");
  const kept = useUnsettled().find((one) => one.id === paymentId);
  useEffect(() => {
    if (read) follow(client, paymentId, read);
    else if (gone) follow(client, paymentId, null);
  }, [client, paymentId, read, gone]);

  const now = useServerNow(read?.serverTime, query.dataUpdatedAt, []);
  const view = read ? paymentViewOf(read, new Date(now).toISOString()) : null;

  // What became of it, said once it changes with the page open.
  const told = view ? [view.title, view.amount.spoken].join(". ") : null;
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (told === null || !focused) return;
    if (last.current !== null && last.current !== told) AccessibilityInfo.announceForAccessibility(told);
    last.current = told;
  }, [told, focused]);

  // How many times it was read with no address yet: what's awaited doesn't stay so (B18, « Délai dépassé »).
  const [reads, setReads] = useState({ at: 0, count: 0 });
  if (awaited && read && reads.at !== query.dataUpdatedAt)
    setReads({ at: query.dataUpdatedAt, count: reads.count + 1 });
  /** Nothing has come of it yet, as far as the server knows: its page may open by itself. */
  const started = read?.state === "pending";
  const over = awaited && read !== undefined && (!started || reads.count > SOON_READS);
  const [notOpened, setNotOpened] = useState(false);
  /** How many times it didn't open: each is said. */
  const [failures, setFailures] = useState(0);
  useAnnounce(notOpened ? String(failures) : null, tb("payments.notOpened"), focused);
  /** On its way, or open over this page: it isn't opened a second time. */
  const [opening, setOpening] = useState(false);
  const opened = (well: boolean) => {
    setOpening(false);
    setNotOpened(!well);
    if (!well) setFailures((count) => count + 1);
  };
  const open = (url: string) => {
    const still = here();
    setOpening(true);
    void openPartnerPage(url).then((well) => {
      if (!still()) return;
      opened(well);
      // Back from it: what the server says now.
      void readNow(client, JSON.stringify(queryKey));
    });
  };
  const openLatest = useRef(open);
  useEffect(() => {
    openLatest.current = open;
  });
  useEffect(() => {
    if (!awaited || !focused || (payUrl === null && !over)) return;
    stopAwaiting(client, paymentId);
    if (payUrl !== null && started) openLatest.current(payUrl);
  }, [awaited, client, focused, over, payUrl, paymentId, started]);
  const inFront = useRef(focused);
  useEffect(() => {
    inFront.current = focused;
  }, [focused]);
  // Another page chosen, or this one left, before it came: it doesn't open over them, nor when they come back.
  useEffect(() => {
    if (!focused) return undefined;
    return () => {
      stopAwaiting(client, paymentId);
    };
  }, [client, focused, paymentId]);

  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  /** How many presses changed nothing: each has its words said. */
  const [attempt, setAttempt] = useState(0);
  useAnnounce(said ? String(attempt) : null, said?.text, focused);
  const left = useWaitDown(said, (ended) => {
    setSaid((was) => (was === ended ? null : was));
  });
  function say(what: Said) {
    setSaid(what);
    setAttempt((count) => count + 1);
  }

  /** An answer to a press takes the place of the one shown. */
  async function keep(payment: Fetched<TheirPayment>): Promise<TheirPayment> {
    // A read still out would put it back as it was, and one that came meanwhile may know more.
    await client.cancelQueries({ queryKey });
    const held = client.getQueryData<Fetched<TheirPayment>>(queryKey);
    const later = held && Date.parse(held.data.serverTime) > Date.parse(payment.data.serverTime) ? held : payment;
    client.setQueryData(queryKey, later);
    return later.data;
  }

  /** The partner's page, at the address the server gives now: the one shown may be from before the payment was made, or
   * its five minutes ended (T35). */
  async function openAgain() {
    const still = here();
    setOpening(true);
    setNotOpened(false);
    setSaid(null);
    try {
      const payment = await paymentQuery(send, paymentId)();
      if (!still()) return;
      const later = await keep(payment);
      if (!still()) return;
      if (later.payUrl !== null && inFront.current) {
        open(later.payUrl);
        return;
      }
      setOpening(false);
      if (isBeingChecked(later)) say({ text: tb("payments.still") });
    } catch {
      if (still()) opened(false);
    }
  }

  async function check() {
    if (left !== null) {
      say({ text: tooManyTitle(left), wait: left });
      return;
    }
    const still = here();
    setBusy(true);
    setSaid(null);
    try {
      const { reply, payment } = await checkPayment(send, paymentId);
      if (!still()) return;
      if (isBeingChecked(await keep(payment)))
        say({ text: tb(reply === "unreachable" ? "payments.unreachable" : "payments.still") });
    } catch (thrown) {
      if (!still()) return;
      if (failureOf(thrown).kind === "missing") readAgain(client, queryKey, paymentQuery(send, paymentId));
      else say(saidOf(thrown));
    } finally {
      if (still()) setBusy(false);
    }
  }

  if (session.status === "guest") return <Redirect href="/moi" />;
  const retry = () => {
    readAgain(client, queryKey, paymentQuery(send, paymentId));
  };
  const planId = read?.planId ?? null;
  const report = () => {
    router.push({ pathname: "/assistance/nouveau", params: { paiement: paymentId } });
  };
  return (
    <PaymentPage
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/paiements");
      }}
      view={view}
      kept={kept && !read ? { simulated: kept.simulated, reference: referenceRow(kept.reference) } : null}
      help={
        read
          ? {
              follows: read.caseId !== null,
              onPress: () => {
                if (read.caseId === null) report();
                else router.push({ pathname: "/assistance/[id]", params: { id: read.caseId } });
              },
              // The server says what may still be reported: beside a case about something else, the shop (FQ130).
              onShop:
                read.caseId !== null && read.problems.length > 0
                  ? () => {
                      startAnother(client, paymentId, read.problems);
                      report();
                    }
                  : null,
            }
          : null
      }
      gone={gone}
      stopped={gone ? null : stoppedOf(query, online, retry)}
      stale={read ? staleOf(query, read.serverTime, online, retry) : null}
      check={
        read?.canCheck
          ? {
              onPress: () => void check(),
              busy,
              offline: !online,
              said: left === null ? (said?.text ?? null) : tooManyTitle(left),
            }
          : null
      }
      partner={
        !read || !isBeingChecked(read)
          ? null
          : awaited && query.error === null
            ? { opening: true }
            : payUrl === null
              ? null
              : {
                  opening: false,
                  onOpen: () => void openAgain(),
                  busy: opening,
                  failed: notOpened,
                  offline: !online,
                }
      }
      onPlan={
        planId === null
          ? null
          : () => {
              // Back to the plan's page if it's under this one, never a second one over it.
              router.dismissTo({ pathname: "/plans-d-offre/[id]", params: { id: planId, ...fromWanted(wantedId) } });
            }
      }
    />
  );
}

/** Moi's line: once there's a payment. */
export function useAnyPayment(): boolean {
  const send = useApi();
  const focused = useIsFocused();
  const enabled = useSession().session.status === "signedIn" && focused;
  return useQuery({ queryKey: keys.anyPayment(), queryFn: anyPaymentQuery(send), enabled }).data?.data ?? false;
}

/** Accueil's card, from what the phone keeps until the server says: null when no payment is being checked. */
export function useHomePayment(): PaymentCardProps | null {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const focused = useIsFocused();
  const signedIn = useSession().session.status === "signedIn";
  const query = useQuery({
    queryKey: keys.paymentsChecked(),
    queryFn: beingCheckedQuery(send),
    enabled: focused && signedIn,
    refetchInterval: ({ state }) => followed(state, (items) => items.length > 0),
  });
  const read = query.data?.data;
  const kept = useUnsettled();
  useEffect(() => {
    if (signedIn && read) keepUnsettled(client, () => read.map(unsettledOf));
  }, [client, signedIn, read]);
  const cards = read ? read.map(paymentCardOf) : signedIn ? kept.map(keptCardOf) : [];
  const [card] = cards;
  if (!card) return null;
  return {
    card,
    onAll:
      cards.length > 1
        ? () => {
            router.push("/paiements");
          }
        : null,
    onOpen: (id) => {
      router.push({ pathname: "/paiements/[id]", params: { id } });
    },
  };
}
