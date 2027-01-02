// « Vérifier et payer » (Stage 6, slice 3; B17; ux §11; spec §11; T1, T18, T19, T33, T38, T54;
// docs/plans/stage-6-app-pay.md; src/screens/Join.tsx draws it).
// - Where the plan lets each buyer take several, they say how many (ADR-098). The server is asked once the last press has
//   rested, and nothing can be accepted until it has answered for that number. When fewer are left, the page goes down to
//   them and says so, before « Payer » as after it.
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
import { joinPlan, reviewPlace, type Joined, type Review } from "../api/joining.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import type { TheirPlan } from "../api/plans.ts";
import { retryable, type Fetched } from "../api/query.ts";
import { tb } from "../copy/index.ts";
import { stoppedOf, useReadAtEnd } from "../daily/read.ts";
import { awaitPartnerPage } from "../payments/partnerPage.ts";
import { failureOf, isRule } from "../prefs/save.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { tooManyTitle } from "../screens/failures.ts";
import { Join } from "../screens/Join.tsx";
import { useHere } from "../session/here.ts";
import { useSession } from "../session/SessionProvider.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import {
  agreedOf,
  alreadySaid,
  factsOf,
  joinViewOf,
  leavesAt,
  leftSaid,
  unpaidSaid,
  withAmountsOf,
} from "./joinWords.ts";
import { forgetPlace, placeMoved } from "./moved.ts";
import { usePlan } from "./PlansFlow.tsx";
import { canJoin, stageAt } from "./planWords.ts";
import { fromWanted, useFromWanted } from "./useAddZone.ts";

/** How long the last press on « − » or « + » rests before the amounts are asked for. */
const RESTS_MS = 400;

/** How many are left, when that's fewer than were asked for and at least one. */
function leftBy(error: unknown, wanted: number): number | null {
  const failure = error === null ? null : failureOf(error);
  const left = failure?.kind === "stockConflict" ? (failure.available ?? 0) : 0;
  return left > 0 && left < wanted ? left : null;
}

/** The shop isn't in their zones for the Plan d'achat they came from: the plan's page asks for it (T18). */
const isZoneToAdd = (error: unknown) => isRule(error, "ZONE_NOT_ACCEPTED");

/** Why nobody can join now, by what the quote was refused with; null for a read that may still succeed. */
function endedBy(error: unknown): string | null {
  if (error === null) return null;
  const failure = failureOf(error);
  if (failure.kind === "missing") return tb("plan.gone");
  if (failure.kind === "stateConflict") return tb("join.closed");
  if (failure.kind === "forbidden") return tb("join.ownShop");
  if (failure.kind === "placeLimit") return unpaidSaid(failure.waitSeconds);
  if (failure.kind === "stockConflict" && (failure.available ?? 0) < 1) return tb("join.full");
  if (isZoneToAdd(error)) return tb("join.zone");
  return failure.kind === "rule" && failure.code === "CAMPAIGN_FULL" ? tb("join.full") : null;
}

/** What was read last, and what was before it when it said something else. Another number has other amounts because the
 * buyer asked for it: then only the plan's terms may have changed. */
function useChanges(review: Review | null) {
  const [read, setRead] = useState<{ last: Review; before: Review | null } | null>(null);
  if (review && read?.last.quote.id !== review.quote.id) setRead({ last: review, before: beforeOf(read, review) });
  return { last: read?.last ?? review, before: read?.before ?? read?.last ?? review };
}
function beforeOf(read: { last: Review; before: Review | null } | null, review: Review): Review | null {
  if (read === null) return null;
  const { last, before } = read;
  if (last.quote.quantity === review.quote.quantity) return agreedOf(last) === agreedOf(review) ? before : last;
  const same = withAmountsOf(before ?? last, review);
  return agreedOf(same) === agreedOf(review) ? null : same;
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
  /** How many pieces they already have here, when « Payer » found another number than it accepted (T33). */
  const [already, setAlready] = useState<Joined["other"]>(null);
  const open = plan !== null && canJoin(plan, planNow);
  const wantedId = useFromWanted();
  /** What « − » and « + » say; and how many are left once the server has said that they're fewer, with the amounts read
   * since. */
  const [pieces, setPieces] = useState(1);
  const [fewer, setFewer] = useState<{ left: number; since: Review["quote"] | null } | null>(null);
  const remaining = fewer?.left ?? null;
  /** « Payer » found fewer left than were accepted. */
  const [short, setShort] = useState(false);
  const each = plan?.maxEach ?? 1;
  const most = Math.min(each, remaining ?? each);
  const quantity = sent?.review.quote.quantity ?? Math.min(pieces, most);
  /** The number the amounts are asked for. */
  const [asked, setAsked] = useState(1);
  const goDownTo = (left: number) => {
    const count = Math.min(pieces, each, left);
    setFewer({ left, since: null });
    setPieces(count);
    setAsked(count);
  };
  useEffect(() => {
    if (asked === quantity) return;
    const rest = setTimeout(() => {
      setAsked(quantity);
    }, RESTS_MS);
    return () => {
      clearTimeout(rest);
    };
  }, [asked, quantity]);
  const queryKey = keys.placeQuote(planId, asked);
  const queryFn = () => reviewPlace(send, planId, asked, newCommand().key, wantedId);
  const query = useQuery({
    queryKey,
    queryFn,
    enabled: focused && open && sent === null && refused === null && session.status === "signedIn",
    staleTime: 0,
    gcTime: 0,
  });
  const read = query.data?.data ?? null;
  const readNow = useServerNow(
    read?.quote.serverTime,
    query.dataUpdatedAt,
    read ? [read.quote.expiresAt, read.quote.cancelBefore] : [],
  );
  const now = read ? readNow : planNow;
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
  // Past its last instant, or that of leaving the plan, or the plan read since says something else: nothing of it is
  // accepted, and it's read again.
  const over =
    sent === null &&
    read !== null &&
    (now >= Date.parse(read.quote.expiresAt) ||
      leavesAt(read.quote, now) !== leavesAt(read.quote, Date.parse(read.quote.serverTime)) ||
      (plan !== null && factsOf(plan) !== factsOf(read.plan)));
  useReadAtEnd(client, queryKey, over ? 1 : 0, focused);
  // Places nobody paid for come free again: how few are left goes with the amounts read just after it was said, and no
  // longer once they're read again. Said while another page was over this one, it's still there on the way back.
  if (fewer && (over || (read && read.quote.id !== fewer.since?.id && read.quote.quantity === fewer.since?.quantity))) {
    setFewer(null);
    setShort(false);
  } else if (fewer && read && read.quote.id !== fewer.since?.id) setFewer({ ...fewer, since: read.quote });
  const latest = useChanges(read);
  // While it's asked again, for another number or after a refusal, the page stays as it was, without the amounts, and
  // nothing of what was read before is offered.
  const review = sent?.review ?? read ?? latest.last;
  const before = sent?.review ?? latest.before;
  const quote = review?.quote ?? null;
  const counting = quote !== null && (quote.quantity !== quantity || (sent === null && read === null));
  const [ticked, setTicked] = useState<string | null>(null);
  const [collects, setCollects] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const failed = asked !== quantity || query.fetchStatus === "fetching" ? null : query.error;
  const left = leftBy(failed, asked);
  // Their zones there are read again, so that the plan's page asks for this one.
  const zoneToAdd = wantedId !== null && isZoneToAdd(failed);
  useEffect(() => {
    if (zoneToAdd) void client.invalidateQueries({ queryKey: keys.buyingPlan(wantedId) });
  }, [client, wantedId, zoneToAdd]);
  if (left !== null && left !== remaining) goDownTo(left);
  const full = plan !== null && stageAt(plan, planNow, plan.serverTime) === "full";
  const closed = plan !== null && !open ? tb(full ? "join.full" : "join.closed") : null;
  const ended = sent
    ? null
    : // The place they already have was never this press's: the plan's page says all of it.
      already !== null
      ? alreadySaid(already)
      : gone
        ? tb("plan.gone")
        : (closed ?? endedBy(refused ?? failed));
  // What no longer holds and couldn't be read again shows nothing to accept.
  const view =
    plan && review && before && !ended && !((over || counting) && failed)
      ? joinViewOf(review, before, now, { quantity, most, left: most < each, counting })
      : null;
  const toCheck = view?.changed ? `${view.changed.title}. ${view.changed.body}` : null;
  useAnnounce(ended, ended ?? undefined, focused);
  useAnnounce(view?.changed && review ? agreedOf(review) : null, toCheck ?? undefined, focused);
  // The amounts of a number just chosen are above the button that was pressed. How few are left, the stepper says.
  const [chose, setChose] = useState(false);
  useAnnounce(
    chose && !counting && view ? String(quantity) : null,
    view
      ? [`${tb("join.now")}, ${view.total.spoken}`, short ? tb("join.pieces.check") : null].filter(Boolean).join(". ")
      : undefined,
    focused,
  );
  const [told, setTold] = useState<Told | null>(null);
  /** How many presses started nothing: each has its words said. */
  const [presses, setPresses] = useState(0);
  useAnnounce(told ? String(presses) : null, told?.text, focused);
  const wait = useWaitDown(told, (waited) => {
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
  const onPieces = (count: number) => {
    setPieces(count);
    setTicked(null);
    setShort(false);
    setTold(null);
    setChose(true);
  };
  const [joined, setJoined] = useState<{ paymentId: string; opens: boolean } | null>(null);
  const inFront = useRef(focused);
  useEffect(() => {
    inFront.current = focused;
  }, [focused]);
  // The payment's page takes this one's place once it's in front: never over a page opened meanwhile, by a link say.
  useEffect(() => {
    if (!joined || !focused) return;
    if (joined.opens) awaitPartnerPage(client, joined.paymentId);
    router.replace({ pathname: "/paiements/[id]", params: { id: joined.paymentId, ...fromWanted(wantedId) } });
  }, [client, focused, joined, router, wantedId]);
  const accepted = sent !== null || (review !== null && !counting && ticked === agreedOf(review));

  async function pay() {
    const what = sent ?? (review && network !== null ? { review, network } : null);
    if (!what || busy) return;
    if (wait !== null) {
      tell({ text: tooManyTitle(wait), wait });
      return;
    }
    const still = here();
    setBusy(true);
    setSent(what);
    setTold(null);
    // Even if the app is closed before the answer.
    forgetPlace(client, planId);
    try {
      const joining = { quote: what.review.quote, network: what.network };
      const key = command.key(`${joining.quote.id} ${joining.network}`);
      const { paymentId, toPay, other } = await joinPlan(send, planId, joining, key);
      command.settle();
      void placeMoved(client, planId);
      if (still() && other !== null) {
        setBusy(false);
        setSent(null);
        setAlready(other);
        return;
      }
      if (still()) setJoined({ paymentId, opens: toPay && !lost && inFront.current });
    } catch (error) {
      command.settle(error);
      void placeMoved(client, planId);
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
      const failure = failureOf(error);
      // FORBIDDEN is how any other right they lack would read: after a lost answer, it says nothing of the first try (T34).
      if (endedBy(error) !== null && !(lost && failure.kind === "forbidden")) {
        setRefused(error);
        return;
      }
      // Fewer are left than were accepted: the page goes down to them, and is read and ticked again. The server judges it
      // only for a payment that never began, so it's said after a lost answer too.
      const now = leftBy(error, what.review.quote.quantity);
      if (now !== null) {
        goDownTo(now);
        setTicked(null);
        setShort(true);
        return;
      }
      // After a lost answer, a refusal says nothing of that first try: it may have begun (T34, T35). Terms that moved do,
      // since the server judges them only for a payment that never began.
      tell(toldOf(error, lost && !(failure.kind === "rule" && failure.code === "QUOTE_STALE")));
      // What was read no longer holds: nothing of it is offered again.
      void client.resetQueries({ queryKey, exact: true });
    }
  }

  const toPlan = () => {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: "/plans-d-offre/[id]", params: { id: planId, ...fromWanted(wantedId) } });
  };
  if (session.status === "guest" && planId !== "")
    return <Redirect href={{ pathname: "/plans-d-offre/[id]", params: { id: planId, ...fromWanted(wantedId) } }} />;
  const waits = () => {
    if (!online) return tb("join.wait.offline");
    if (sent) return null;
    if (over || counting) return tb("join.loading");
    if (network === null) return tb("join.wait.network");
    if (short && remaining !== null && !accepted) return `${leftSaid(remaining)} ${tb("join.pieces.check")}`;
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
            stoppedOf(over || counting ? { ...query, data: undefined } : query, online, () => {
              readAgain(client, queryKey, queryFn);
            }) ?? { kind: "loading" })
      }
      ended={ended}
      onPieces={onPieces}
      inFront={focused}
      held={counting || over}
      network={sent?.network ?? network}
      onNetwork={setPicked}
      collects={sent !== null || collects}
      onCollects={() => {
        setCollects((was) => !was);
      }}
      accepted={accepted}
      onAccept={() => {
        setTold(null);
        setTicked(accepted || !review ? null : agreedOf(review));
      }}
      onTerms={() => {
        router.push({ pathname: "/plans-d-offre/[id]/conditions", params: { id: planId, ...fromWanted(wantedId) } });
      }}
      waits={waits()}
      busy={busy}
      locked={sent !== null}
      said={wait === null ? (told?.text ?? null) : tooManyTitle(wait)}
      onPay={() => void pay()}
    />
  );
}
