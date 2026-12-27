// « Vérifier et payer » (Stage 6, slice 3; B17; ux §11; spec §11; T1, T18, T19, T33, T38, T54;
// docs/plans/stage-6-app-pay.md; src/screens/Join.tsx draws it).
// - The plan says what's bought; the server's quote says every amount, where to collect and until when. The two are read
//   together, the plan last, as the page opens, again when the buyer comes back to it, at the quote's last instant (T1),
//   and when the plan is found to have changed: they hold nothing.
// - What the buyer ticked is good for what they read. Anything else unticks it, and a figure shows what it was (T33).
// - A shop outside the buyer's zones shows its address, with a box of its own, for this plan alone (T18).
// - « Payer » sends what was read, once (T33, T54). A lost answer keeps the page as it was accepted, and the next press
//   sends the same under the same key: the server answers the place it made, never a second one (F01). The answer opens
//   the payment's page in this one's place, which opens the partner's (B18; src/payments/PaymentsFlow.tsx).
// - A guest signs in first (T19): this page sends them back to the plan.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { keepsKey, newCommand, useCommand } from "../api/commands.ts";
import { joinPlan, reviewPlace, type Review } from "../api/joining.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { asAnyone, type TheirPlan } from "../api/plans.ts";
import { changeKept, retryable, type Fetched } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { stoppedOf, useReadAtEnd } from "../daily/read.ts";
import { awaitPartnerPage } from "../payments/partnerPage.ts";
import { failureOf } from "../prefs/save.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { Join } from "../screens/Join.tsx";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { agreedOf, factsOf, joinViewOf } from "./joinWords.ts";
import { usePlan } from "./PlansFlow.tsx";
import { canJoin, stageAt } from "./planWords.ts";

/** Why nobody can join now, by what the quote was refused with; null for a read that may still succeed. */
function endedBy(error: unknown): string | null {
  if (error === null) return null;
  const failure = failureOf(error);
  if (failure.kind === "missing") return tb("plan.gone");
  if (failure.kind === "stateConflict") return tb("join.closed");
  return failure.kind === "rule" && failure.code === "CAMPAIGN_FULL" ? tb("join.full") : null;
}

/** What was read last, and what was before it when it said something else. */
function useChanges(review: Review | null) {
  const [read, setRead] = useState<{ last: Review; before: Review | null } | null>(null);
  if (review && read?.last.quote.id !== review.quote.id)
    setRead({
      last: review,
      before: read && agreedOf(read.last) !== agreedOf(review) ? read.last : (read?.before ?? null),
    });
  return read?.before ?? review;
}

/** What came of a press that started nothing for sure. `wait`: the seconds the server holds every request for. `lost`: an
 * answer to the same press was lost before, so nobody knows that nothing began (T34). */
type Told = { text: string; wait?: number };
function toldOf(error: unknown, lost: boolean): Told {
  const failure = failureOf(error);
  if (failure.kind === "rateLimited") {
    const text = tooManyTitle(failure.waitSeconds);
    return failure.waitSeconds === null ? { text } : { text, wait: failure.waitSeconds };
  }
  return { text: tb(lost || retryable(error) ? "payments.unsure" : "join.notStarted") };
}

/** B17 · Vérifier et payer. */
export function JoinScreen() {
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const here = useHere();
  const command = useCommand();
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  // While « Payer » is on its way, an answer about the plan may come from before it.
  const { planId, plan, now: planNow, focused, gone, stopped } = usePlan(busy);
  /** « Payer » on its way, or whose answer was lost: the server may have taken it, so the same goes again, under the
   * same key, and nothing else (T33, T54). */
  const [sent, setSent] = useState<{ review: Review; network: string } | null>(null);
  /** An answer to it was lost: the buyer may have paid from another phone since, so nothing opens by itself (T35). */
  const [lost, setLost] = useState(false);
  const [refused, setRefused] = useState<unknown>(null);
  const open = plan !== null && canJoin(plan, planNow);
  const queryKey = keys.placeQuote(planId);
  const queryFn = () => reviewPlace(send, planId, newCommand().key);
  const query = useQuery({
    queryKey,
    queryFn,
    enabled: focused && open && sent === null && refused === null && session.status === "signedIn",
    staleTime: 0,
    gcTime: 0,
  });
  const read = query.data?.data ?? null;
  const now = useServerNow(
    read?.quote.serverTime,
    query.dataUpdatedAt,
    read ? [read.quote.expiresAt, read.quote.cancelBefore] : [],
  );
  // The plan as this page read it, for its own page and its conditions, unless they have it later.
  const at = query.data?.at ?? null;
  const holds = sent === null ? read : null;
  useEffect(() => {
    if (!holds) return;
    const queryKey = keys.plan(planId);
    const held = client.getQueryData<Fetched<TheirPlan | null>>(queryKey)?.data;
    if (held && Date.parse(held.serverTime) < Date.parse(holds.plan.serverTime))
      client.setQueryData<Fetched<TheirPlan | null>>(queryKey, { data: holds.plan, at });
  }, [at, client, holds, planId]);
  // Past its last instant, or the plan read since says something else: nothing of it is accepted, and it's read again.
  const over =
    sent === null &&
    read !== null &&
    (now >= Date.parse(read.quote.expiresAt) || (plan !== null && factsOf(plan) !== factsOf(read.plan)));
  useReadAtEnd(client, queryKey, over ? 1 : 0, focused);
  const latest = useChanges(read);
  const review = sent?.review ?? read;
  const before = sent?.review ?? latest;
  const quote = review?.quote ?? null;
  const [ticked, setTicked] = useState<string | null>(null);
  const [collects, setCollects] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const failed = query.fetchStatus === "fetching" ? null : query.error;
  const full = plan !== null && stageAt(plan, planNow, plan.serverTime) === "full";
  const closed = plan !== null && !open ? tb(full ? "join.full" : "join.closed") : null;
  const ended = sent ? null : gone ? tb("plan.gone") : (closed ?? endedBy(refused ?? failed));
  // What no longer holds and couldn't be read again shows nothing to accept.
  const view = plan && review && before && !ended && !(over && failed) ? joinViewOf(review, before, now) : null;
  const toCheck = view?.changed ? `${view.changed.title}. ${view.changed.body}` : null;
  useAnnounce(ended, ended ?? undefined, focused);
  useAnnounce(view?.changed && review ? agreedOf(review) : null, toCheck ?? undefined, focused);
  const [told, setTold] = useState<Told | null>(null);
  /** How many presses started nothing: each has its words said. */
  const [presses, setPresses] = useState(0);
  useAnnounce(told ? String(presses) : null, told?.text, focused);
  const left = useWaitDown(told, (waited) => {
    setTold((was) => (was === waited ? null : was));
  });
  const tell = (what: Told) => {
    setTold(what);
    setPresses((count) => count + 1);
  };

  const [first, ...others] = quote?.networks ?? [];
  const network =
    quote?.networks.find((one) => one.id === picked)?.id ??
    // One alone is already chosen, but never in place of the one the buyer chose.
    (picked === null && others.length === 0 ? (first?.id ?? null) : null);
  // A box ticked for what moved isn't ticked for it again if it comes back: the buyer ticks it (T33).
  if (sent === null && read && ticked !== null && ticked !== agreedOf(read)) {
    setTicked(null);
    setCollects(false);
  }
  const [joined, setJoined] = useState<{ paymentId: string; opens: boolean } | null>(null);
  const inFront = useRef(focused);
  useEffect(() => {
    inFront.current = focused;
  }, [focused]);
  // The payment's page takes this one's place once it's in front: never over a page opened meanwhile, by a link say.
  useEffect(() => {
    if (!joined || !focused) return;
    if (joined.opens) awaitPartnerPage(client, joined.paymentId);
    router.replace({ pathname: "/paiements/[id]", params: { id: joined.paymentId } });
  }, [client, focused, joined, router]);
  const accepted = sent !== null || (review !== null && ticked === agreedOf(review));

  /** From the press on, what was read before it no longer holds, even if the app is closed before the answer: the plan
   * offers no place until it's read again (T33), and no list says there's no payment until it is. */
  const forget = () => {
    changeKept(client, keys.plan(planId), asAnyone);
    for (const key of [keys.paymentList(), keys.paymentsChecked(), keys.anyPayment()])
      void client.resetQueries({ queryKey: key });
  };
  /** Nor does what was read before the answer, whatever it is, and even when this page was left meanwhile. Nothing of
   * the answer is written: it may come after someone signed out (T14). */
  const stale = async () => {
    const queryKey = keys.plan(planId);
    // One still out was asked before the answer.
    await client.cancelQueries({ queryKey, exact: true });
    forget();
    void client.invalidateQueries({ queryKey, exact: true });
  };

  async function pay() {
    const what = sent ?? (review && network !== null ? { review, network } : null);
    if (!what || busy) return;
    if (left !== null) {
      tell({ text: tooManyTitle(left), wait: left });
      return;
    }
    const still = here();
    setBusy(true);
    setSent(what);
    setTold(null);
    forget();
    try {
      const joining = { quote: what.review.quote, network: what.network };
      const key = command.key(`${joining.quote.id} ${joining.network}`);
      const { paymentId, toPay } = await joinPlan(send, planId, joining, key);
      command.settle();
      void stale();
      if (still()) setJoined({ paymentId, opens: toPay && !lost && inFront.current });
    } catch (error) {
      command.settle(error);
      void stale();
      if (!still()) return;
      setBusy(false);
      // No answer, or too many tries: nothing was judged, so what was accepted stays, to go again as it was.
      if (keepsKey(error)) {
        if (retryable(error)) setLost(true);
        tell(toldOf(error, lost));
        return;
      }
      setSent(null);
      setLost(false);
      if (endedBy(error) !== null) {
        setRefused(error);
        return;
      }
      // After a lost answer, a refusal says nothing of that first try: it may have begun (T34, T35). Terms that moved do,
      // since the server judges them only for a payment that never began.
      const failure = failureOf(error);
      tell(toldOf(error, lost && !(failure.kind === "rule" && failure.code === "QUOTE_STALE")));
      // What was read no longer holds: nothing of it is offered again.
      void client.resetQueries({ queryKey, exact: true });
    }
  }

  const toPlan = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: "/plans-d-offre/[id]", params: { id: planId } });
  };
  if (session.status === "guest" && planId !== "")
    return <Redirect href={{ pathname: "/plans-d-offre/[id]", params: { id: planId } }} />;
  const waits = () => {
    if (!online) return tb("join.wait.offline");
    if (sent) return null;
    if (over) return tb("join.loading");
    if (network === null) return tb("join.wait.network");
    if (toCheck && !accepted) return toCheck;
    if (quote?.outside && !(collects && accepted)) return tb("join.wait.boxes");
    return accepted ? null : tb("join.wait.box");
  };
  return (
    <Join
      onBack={toPlan}
      view={view}
      stopped={
        view || ended
          ? null
          : (stopped ??
            stoppedOf(over ? { ...query, data: undefined } : query, online, () => {
              readAgain(client, queryKey, queryFn);
            }) ?? { kind: "loading" })
      }
      ended={ended}
      network={sent?.network ?? network}
      onNetwork={setPicked}
      collects={sent !== null || collects}
      onCollects={() => {
        setCollects((was) => !was);
      }}
      accepted={accepted}
      onAccept={() => {
        setTicked(accepted || !review ? null : agreedOf(review));
      }}
      onTerms={() => {
        router.push({ pathname: "/plans-d-offre/[id]/conditions", params: { id: planId } });
      }}
      waits={waits()}
      busy={busy}
      locked={sent !== null}
      said={left === null ? (told?.text ?? null) : tooManyTitle(left)}
      onPay={() => void pay()}
    />
  );
}
