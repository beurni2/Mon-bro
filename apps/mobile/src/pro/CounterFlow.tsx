// The counter as a person uses it, in Espace Pro's Ventes (spec §14, §17, §18; ux §16; T1, T7, T13,
// T20, T25, T52, T54; docs/plans/stage-2-app-counter.md, part 8b), for a role holding
// `confirm_pickups` at the active branch (anyone else gets M03 / Accès refusé and reads nothing; the
// server refuses them anyway, T20):
// - `SalesHome`: M16, the branch's purchases kept for reading offline by their cards' fields
//   (src/api/purchases.ts `shopPurchase`), read again when Ventes shows anew and the copy is older
//   than the cache's half minute; each placed as of the server's time moved on by the phone's clock
//   (T1). M16 / Aucune vente when there are none.
// - `HandoverPage`: M17 for one purchase, `?id=`, read before any action (spec §14): its read is
//   never kept once the page closes, and a read that failed holds the form back. The code typed, the
//   receipt number and the tick live in this page's state alone: never in a key, the cache, the route
//   or a log (T13); the code and the tick go when the page loses focus (another tab), closes or the
//   active branch changes. The tick acknowledges one amount: read again at another, it reads unticked,
//   and the handover sends the amount ticked, never one the cashier didn't confirm. « Confirmer la
//   remise » sends one handover under one key for every retry (T54); a press while one is on its way
//   sends nothing, and until its answer the page waits, whatever the time says: the server decides
//   (T1). No answer: « Remise non confirmée », and « Vérifier la vente » reads the purchase before the
//   form comes back, with the same key and code, so the server hands over once.
// - One a Plan d'offre made (Stage 6, slice 9; FQ135, FQ140): no deadline ends it, and whoever publishes plans there may
//   read it too, without the handover's form if they hold no `confirm_pickups`; « Je ne peux pas fournir ce produit » is
//   theirs (src/pro/CannotFlow.tsx).
// - `CounterSearchPage`: the branch's purchase by the reference the buyer shows, without the code.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import {
  branchPurchaseQuery,
  branchPurchasesQuery,
  purchaseByReferenceQuery,
  redeemPurchase,
  referenceOf,
  type CounterPurchase,
  type ShopPurchase,
} from "../api/purchases.ts";
import { FailureError, retryable, type Fetched } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { failureOf } from "../prefs/save.ts";
import { readAgain, useServerNow } from "../requests/CompareFlow.tsx";
import { bodyMark } from "../requests/draft.ts";
import {
  CounterSearch,
  HandoverForm,
  HandoverMissing,
  HandoverOver,
  HandoverReceipt,
  HandoverSuspended,
  HandoverToRead,
  HandoverUnconfirmed,
  PlanSalesList,
  SalesBoard,
} from "../screens/Counter.tsx";
import { ProEmpty, ProWaiting } from "../screens/Pro.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useWaitDown } from "../ui/useWaitDown.ts";
import { useProContext, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import {
  boardCardOf,
  boardOf,
  boardStateAt,
  codeOf,
  handoverOf,
  lastTryOf,
  orderOf,
  overOf,
  receiptNumberOf,
  receiptOf,
  tooManyOf,
  COUNTER_FILTERS,
  type BoardCardView,
  type CounterFilter,
} from "./counterWords.ts";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { MONEY, MoneyScreen, readsMoney } from "./MoneyFlow.tsx";
import { placeOf, staleOf, stopOf, useGate, useLost, useOpenedFor } from "./ProductsFlow.tsx";
import { OFFERS, PLAN_CANNOT, PLAN_SALE, PLAN_SALES, SHOP_PLAN } from "./planRoutes.ts";
import { CANNOT, COUNTER, HANDOVER, RELEASED, RESERVATIONS, SALES } from "./ReservationsFlow.tsx";
import { saleMoved } from "./saleMoved.ts";
import { ToHome } from "./ToHome.tsx";
import { hasCapability } from "./words.ts";

/** Where a sale just read stands, at the time it was read (T1). */
const stateNow = (purchase: CounterPurchase) => boardStateAt(purchase, Date.parse(purchase.serverTime));

/** The title of the page a sale just read shows here: the form, while it's still to hand over. Null for one whose
 * reservation has a page of its own (M12), which says so itself. */
function titleOf(purchase: CounterPurchase): string | null {
  if (purchase.state === "collected") return tp("counter.receipt.already");
  if (overOf(purchase)) return tp("counter.over.title");
  const state = stateNow(purchase);
  if (state === "held") return tp("counter.suspended.title");
  return state === "ready" ? tp("counter.handover.title") : null;
}

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

const holds = (context: ProContextState, capability: "confirm_pickups" | "publish_offers" | "adjust_stock") =>
  context.active !== null && hasCapability(context.active.capabilities, capability);
const allowedAt = (context: ProContextState) => holds(context, "confirm_pickups");

/** M16's board, and M04 / Caissier's next purchases: the branch's purchases as kept, read again when the
 * screen shows anew and the copy is old. */
export function useShopPurchases(context: ProContextState) {
  const send = useApi();
  const client = useQueryClient();
  const branchId = context.active?.branch.id ?? "";
  const allowed = allowedAt(context);
  const key = keys.branch(branchId, "purchases");
  const list = useQuery({
    queryKey: key,
    queryFn: branchPurchasesQuery(send, branchId),
    enabled: allowed && branchId !== "",
  });
  useLost(list.error);
  useReadOnReturn(branchId, "purchases", allowed);
  const kept = allowed ? list.data : undefined;
  const now = useServerNow(
    kept?.data.serverTime,
    list.dataUpdatedAt,
    (kept?.data.items ?? []).filter((one) => one.state === "ready" && !one.onHold).map((one) => one.deadline),
  );
  // « Réessayer »: now, whatever the phone says of its connection; a failure keeps the copy shown.
  const retry = () => {
    void (async () => {
      await client.cancelQueries({ queryKey: keys.branch(branchId, "purchases"), exact: true });
      await client
        .query({
          queryKey: keys.branch(branchId, "purchases"),
          queryFn: branchPurchasesQuery(send, branchId),
          networkMode: "always",
          retry: false,
          staleTime: 0,
        })
        .catch(() => undefined);
    })();
  };
  return { allowed, list, kept, now, retry };
}

const filterOf = (named: string | undefined): CounterFilter =>
  COUNTER_FILTERS.find((filter) => filter === named) ?? "ready";

/** M16: F30, F31, F32, M16 / Aucune vente, or M03 / Accès refusé (ventes). The filter is the one the
 * route names (`?filtre=`), so Accueil's reservations to hand over and contested ones open Ventes at
 * theirs (M04), even with Ventes already open at another; a way back that names none (M17's « Revenir
 * aux ventes ») keeps the last. */
export function SalesHome() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const { allowed, list, kept, now, retry } = useShopPurchases(context);
  const named = useLocalSearchParams<{ filtre?: string }>().filtre;
  const [last, setLast] = useState<CounterFilter>("ready");
  const filter = named === undefined ? last : filterOf(named);
  if (filter !== last) setLast(filter);
  const gate = useGate(context, "counter-waiting");
  const active = context.active;
  if (gate || !active) return gate;
  // For whoever only follows the money, Ventes is that page.
  if (!allowed) return readsMoney(context) ? <MoneyScreen /> : <Denied context={context} what="sales" />;
  const onMoney = readsMoney(context)
    ? () => {
        router.push(MONEY);
      }
    : null;
  const stopped = !online || offline(list);
  if (kept && kept.data.items.length === 0 && !stopped && !list.isError)
    return (
      <ProEmpty
        tab="sales"
        header={header}
        onMoney={onMoney}
        onBack={() => {
          router.dismissTo("/moi");
        }}
      />
    );
  const board = boardOf(kept?.data.items ?? [], now, filter);
  return (
    <SalesBoard
      header={header}
      filters={board.filters}
      filter={filter}
      onFilter={(filtre) => {
        router.setParams({ filtre });
      }}
      cards={kept ? board.cards : null}
      none={board.none}
      stale={kept ? staleOf(kept.at, !stopped, [list], retry) : null}
      failed={
        kept
          ? null
          : stopped
            ? { offline: true, onRetry: retry }
            : list.error && list.fetchStatus !== "fetching"
              ? { offline: false, onRetry: retry }
              : null
      }
      onOpen={(card) => {
        router.push({ pathname: HANDOVER, params: { id: card.id } });
      }}
      onReservations={() => {
        router.push(RESERVATIONS);
      }}
      onMoney={onMoney}
      onCounter={() => {
        router.push(COUNTER);
      }}
    />
  );
}

/** M17, for one purchase. A branch or a purchase chosen since starts it afresh: nothing typed carries
 * over (T13). `inOffers`: opened from its plan, whose pages Back returns to. */
export function HandoverPage({ inOffers = false }: { inOffers?: boolean }) {
  const context = useProContext();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const branchId = context.active?.branch.id ?? "";
  return <Handover key={`${branchId}/${id ?? ""}`} context={context} purchaseId={id ?? ""} inOffers={inOffers} />;
}

/** Where M17 stands besides the purchase's own state: the form, a handover on its way, one with no
 * answer, the purchase read again after it. */
type Phase = "form" | "sending" | "unconfirmed" | "checking";

function Handover({
  context,
  purchaseId,
  inOffers,
}: {
  context: ProContextState;
  purchaseId: string;
  inOffers: boolean;
}) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const client = useQueryClient();
  const command = useCommand();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const confirms = allowedAt(context);
  /** Who may say that a plan's piece can't be supplied (FQ140), and reads those plans made. */
  const publishes = holds(context, "publish_offers");
  const allowed = confirms || publishes;
  const key = keys.branch(branchId, "purchase", purchaseId);
  const read = useQuery({
    queryKey: key,
    queryFn: branchPurchaseQuery(send, branchId, purchaseId),
    enabled: allowed && branchId !== "" && purchaseId !== "",
    // Read on every opening, nothing kept once the page closes: the counter acts on the purchase as
    // it is now (spec §14).
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  // Back on this page: the sale may have ended or moved on another one or another phone meanwhile.
  useReadOnReturn(branchId, "purchase", allowed, true, purchaseId);
  const readKind = read.error ? failureOf(read.error).kind : null;
  useLost(readKind === "forbidden" ? read.error : null);
  const purchase = read.data?.data;
  const now = useServerNow(
    purchase?.serverTime,
    read.dataUpdatedAt,
    purchase && purchase.state === "ready" && !purchase.onHold ? [purchase.deadline] : [],
  );
  const [code, setCode] = useState("");
  const [receipt, setReceipt] = useState("");
  /** The amount the tick acknowledged (« J’ai encaissé … »): the handover confirms that one alone. */
  const [ackedAmount, setAckedAmount] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("form");
  const [codeRefused, setCodeRefused] = useState(false);
  const [receiptRefused, setReceiptRefused] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** Too many tries: the server's wait counted down (F43), or « plus tard » when it gave none. */
  const [tooMany, setTooMany] = useState<{ wait?: number | undefined } | null>(null);
  const waitLeft = useWaitDown(tooMany, () => {
    setTooMany(null);
  });
  /** The handover this page made (« Remise confirmée »), or met already made (F35's notice). */
  const [outcome, setOutcome] = useState<"done" | "met" | null>(null);
  /** Each « Confirmer la remise », so the same words after another try are said again. */
  const [tries, setTries] = useState(0);
  // Ticked at one amount and read again at another: the tick no longer holds, and the page says why.
  const moved = purchase?.state === "ready" && ackedAmount !== null && ackedAmount !== purchase.amountDue;
  const why = notice ?? (moved ? tp("counter.handover.balanceChanged") : null);
  // Another tab in front: nothing is said over it, and what happened meanwhile is said back here.
  const focused = useIsFocused();
  /** The page a try or a check led to, by its title: a screen reader stays where the form was, and would say nothing
   * (ux §22). */
  const [ending, setEnding] = useState<string | null>(null);
  const after = readKind === "missing" ? (tries > 0 ? tp("counter.missing.title") : null) : ending;
  useAnnounce(after ? `${String(tries)}:${after}` : null, after ?? undefined, focused);
  const told = readKind === "missing" ? null : phase === "unconfirmed" ? tp("counter.unconfirmed.lead") : why;
  // Said once by a screen reader as it appears, never again as its wait counts down.
  useAnnounce(
    tooMany ? `${String(tries)}:wait` : told ? `${String(tries)}:${told}` : null,
    tooMany ? tooManyOf(waitLeft) : (told ?? undefined),
    focused,
  );
  const [lastTry, setLastTry] = useState(0);
  const sending = useRef(false);
  // Another tab chosen: the code and the tick go (T13). A handover on its way keeps them until its
  // answer, which forgets the code or keeps it for the same try.
  useEffect(() => {
    if (focused || sending.current) return;
    setCode("");
    setCodeRefused(false);
    setAckedAmount(null);
  }, [focused]);

  const gate = useGate(context, "handover-waiting");
  if (gate || !active) return gate;
  const place = placeOf(context, active);
  const plan = purchase?.plan;
  const back = () => {
    if (!inOffers) router.dismissTo(SALES);
    else if (plan) router.dismissTo({ pathname: PLAN_SALES, params: { id: plan.id } });
    else router.dismissTo(OFFERS);
  };
  const backLabel = inOffers ? tp(plan ? "reservations.released.back" : "plans.own.back") : tp("counter.back");
  if (!allowed) return <Denied context={context} what="sales" />;
  if (readKind === "missing" || purchaseId === "")
    return <HandoverMissing header={header} onBack={back} backLabel={backLabel} />;
  if (!purchase)
    return <ProWaiting header={header} testID="handover-waiting" stopped={stopOf(read, () => void read.refetch())} />;
  // Without the counter, only what a plan sold is theirs to read: any other is as if it weren't there (T7, T20).
  if (!confirms && !plan) return <HandoverMissing header={header} onBack={back} backLabel={backLabel} />;

  /** Reads the purchase again, now, whatever the phone says of its connection: the board moves on too. */
  async function readNow(): Promise<CounterPurchase | null> {
    await client.cancelQueries({ queryKey: key, exact: true });
    const fresh = await client
      .query<Fetched<CounterPurchase>>({
        queryKey: key,
        queryFn: branchPurchaseQuery(send, branchId, purchaseId),
        networkMode: "always",
        retry: false,
        staleTime: 0,
      })
      .catch(() => null);
    saleMoved(client, branchId);
    return fresh?.data ?? null;
  }

  /** Forgets what was typed for the code: the handover was answered (T13). */
  const forgetCode = () => {
    setCode("");
    setCodeRefused(false);
  };

  async function confirm(confirmed: number) {
    if (sending.current) return;
    sending.current = true;
    // The amount the cashier ticked, as the contract asks: one read since at another fails the
    // handover with BALANCE_CHANGED rather than confirming an amount nobody acknowledged.
    const handover = {
      code,
      expectedBalance: confirmed,
      counterReceiptReference: confirmed > 0 ? receiptNumberOf(receipt) : null,
    };
    setPhase("sending");
    setEnding(null);
    setTries((count) => count + 1);
    setCodeRefused(false);
    setReceiptRefused(false);
    setNotice(null);
    setTooMany(null);
    try {
      // The same handover keeps its key while it has no answer (src/api/commands.ts), held by its
      // body's mark: the code itself isn't kept beside the key (T13).
      const body = bodyMark(
        `${purchaseId}|${handover.code}|${String(handover.expectedBalance)}|${handover.counterReceiptReference ?? ""}`,
      );
      const done = await redeemPurchase(send, command.key(body), branchId, purchaseId, handover);
      command.settle();
      // A read still on its way is from before it: it never takes the receipt's place.
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData<Fetched<CounterPurchase>>(key, { data: done, at: done.serverTime });
      saleMoved(client, branchId);
      forgetCode();
      setReceipt("");
      setAckedAmount(null);
      setOutcome("done");
      setEnding(tp("counter.receipt.done"));
      setPhase("form");
    } catch (error) {
      command.settle(error);
      if (retryable(error)) {
        // No answer: nobody knows whether it was handed over. Read before any new attempt.
        setLastTry(now);
        setPhase("unconfirmed");
        return;
      }
      setPhase("form");
      const failure = error instanceof FailureError ? error.failure : failureOf(error);
      if (failure.kind === "rule" && failure.code === "PICKUP_CODE_REFUSED") {
        setCodeRefused(true);
        return;
      }
      if (failure.kind === "invalid" && failure.param === "counter_receipt_reference") {
        setReceiptRefused(true);
        return;
      }
      forgetCode();
      if (failure.kind === "rateLimited") {
        setTooMany({ wait: failure.waitSeconds ?? undefined });
        return;
      }
      if (failure.kind === "forbidden") {
        // The role no longer confirms pickups here: Espace Pro's context read again says so (T20).
        setNotice(tp("counter.handover.failed"));
        void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
        return;
      }
      if (failure.kind === "rule" && failure.code === "BALANCE_CHANGED") {
        setAckedAmount(null);
        setNotice(tp("counter.handover.balanceChanged"));
        await readNow();
        return;
      }
      if (failure.kind === "stateConflict" || failure.kind === "missing" || failure.kind === "rule") {
        // Handed over meanwhile, ended, held by a case, or short on the shelf: the purchase says which.
        const fresh = await readNow();
        if (fresh?.state === "collected") setOutcome("met");
        // Still to hand over: the form stays, and says what's short.
        if (fresh && stateNow(fresh) === "ready") setNotice(tp("counter.handover.stock"));
        else setEnding(fresh && titleOf(fresh));
        return;
      }
      setNotice(tp("counter.handover.failed"));
    } finally {
      sending.current = false;
    }
  }

  async function check() {
    setPhase("checking");
    const fresh = await readNow();
    if (!fresh) {
      setPhase("unconfirmed");
      return;
    }
    if (fresh.state === "collected") {
      forgetCode();
      setOutcome("met");
    }
    setEnding(titleOf(fresh));
    setPhase("form");
  }

  // Handed over (its receipt comes with it: src/api/shapes.ts `isBranchPurchase`).
  const receiptView = receiptOf(purchase, now);
  if (receiptView)
    return (
      <HandoverReceipt
        header={header}
        done={outcome === "done"}
        receipt={receiptView}
        met={outcome === "met"}
        onBack={back}
        backLabel={backLabel}
      />
    );
  // A plan's sale that's over: never handed over, and its page says why. Any other that ended is in M12.
  const over = overOf(purchase);
  if (over)
    return (
      <HandoverOver
        header={header}
        over={over}
        onStock={
          plan?.ended === "not_supplied" && holds(context, "adjust_stock")
            ? () => {
                router.push(
                  {
                    pathname: "/pro/boutique/article",
                    params: { variant: purchase.variantId, condition: purchase.condition },
                  },
                  { withAnchor: true },
                );
              }
            : null
        }
        onBack={back}
        backLabel={backLabel}
      />
    );
  if (phase === "unconfirmed" || phase === "checking")
    return (
      <HandoverUnconfirmed
        header={header}
        order={orderOf(purchase)}
        last={lastTryOf(lastTry)}
        checking={phase === "checking"}
        offline={!online}
        onCheck={() => {
          void check();
        }}
        place={place}
      />
    );
  const onCannot =
    publishes && plan
      ? () => {
          router.push({ pathname: inOffers ? PLAN_CANNOT : CANNOT, params: { id: purchaseId } });
        }
      : null;
  // While a handover is on its way, its answer decides, not the time (T1): the form waits, busy.
  const inFlight = phase === "sending";
  if (!inFlight) {
    // A read that failed since holds the form back: nothing acts on a copy that may be out of date.
    if (read.isError || !read.isFetchedAfterMount)
      return <ProWaiting header={header} testID="handover-waiting" stopped={stopOf(read, () => void read.refetch())} />;
    const state = boardStateAt(purchase, now);
    if (state === "ended") return <Redirect href={{ pathname: RELEASED, params: { id: purchase.reservationId } }} />;
    if (state === "held")
      return (
        <HandoverSuspended
          header={header}
          order={orderOf(purchase)}
          onBack={back}
          backLabel={backLabel}
          onCannot={onCannot}
        />
      );
  }
  const view = handoverOf(purchase, now);
  if (!confirms)
    return (
      <HandoverToRead
        header={header}
        order={orderOf(purchase)}
        late={view.late}
        onCannot={onCannot}
        onBack={back}
        backLabel={backLabel}
      />
    );
  const acked = ackedAmount === purchase.amountDue;
  const waiting = waitLeft !== null;
  const ready =
    online &&
    !waiting &&
    code.length === 6 &&
    acked &&
    (!view.needsReceipt || receiptNumberOf(receipt) !== "") &&
    !codeRefused;
  return (
    <HandoverForm
      header={header}
      view={view}
      code={code}
      onCode={(typed) => {
        setCode(codeOf(typed));
        setCodeRefused(false);
      }}
      codeError={codeRefused ? tp("counter.handover.codeRefused") : null}
      receipt={receipt}
      onReceipt={(typed) => {
        setReceipt(typed);
        setReceiptRefused(false);
      }}
      receiptError={receiptRefused ? tp("counter.handover.receiptInvalid") : null}
      acked={acked}
      onAck={() => {
        setAckedAmount(acked ? null : purchase.amountDue);
      }}
      notice={tooMany ? tooManyOf(waitLeft) : why}
      waiting={waiting}
      busy={phase === "sending"}
      ready={ready}
      offline={!online}
      onConfirm={() => {
        // A disabled button can still be pressed by assistive technology: nothing goes before ready.
        if (!ready) return;
        void confirm(purchase.amountDue);
      }}
      place={place}
      // Never both at once: while a handover is on its way, its answer comes first.
      onCannot={inFlight ? null : onCannot}
    />
  );
}

/** What's left to hand over of one of the branch's plans that succeeded (M15's « Voir les réservations à remettre »), for
 * whoever holds the counter or publishes plans there. */
export function PlanSalesPage() {
  const context = useProContext();
  const { id } = useLocalSearchParams<{ id?: string }>();
  // Another branch chosen: this plan isn't its own, and the page goes home (`useOpenedFor`).
  return <PlanSales key={id ?? ""} context={context} planId={id ?? ""} />;
}

function PlanSales({ context, planId }: { context: ProContextState; planId: string }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const client = useQueryClient();
  const branchId = context.active?.branch.id ?? "";
  const opened = useOpenedFor(branchId);
  const own = opened === branchId;
  const allowed = own && (allowedAt(context) || holds(context, "publish_offers"));
  const queryKey = keys.branch(branchId, "plan-purchases", planId);
  const queryFn = branchPurchasesQuery(send, branchId, { planId });
  const list = useQuery({ queryKey, queryFn, enabled: useIsFocused() && allowed && branchId !== "" && planId !== "" });
  useLost(list.error);
  const kept = allowed ? list.data : undefined;
  const now = useServerNow(
    kept?.data.serverTime,
    list.dataUpdatedAt,
    (kept?.data.items ?? []).map((one) => one.deadline),
  );
  const gate = useGate(context, "plan-sales-waiting");
  if (gate || !context.active) return gate;
  if (!own || planId === "") return <ToHome home={OFFERS} />;
  if (!allowed) return <Denied context={context} what="sales" />;
  const retry = () => {
    readAgain(client, queryKey, queryFn);
  };
  if (!kept) return <ProWaiting header={header} testID="plan-sales-waiting" stopped={stopOf(list, retry)} />;
  const cards = (["ready", "held"] as const).flatMap((filter) => boardOf(kept.data.items, now, filter).cards);
  return (
    <PlanSalesList
      header={header}
      cards={cards}
      stale={staleOf(kept.at, online, [list], retry)}
      onOpen={(card) => {
        router.push({ pathname: PLAN_SALE, params: { id: card.id } });
      }}
      onBack={() => {
        router.dismissTo({ pathname: SHOP_PLAN, params: { id: planId } });
      }}
    />
  );
}

/** The counter's search: the branch's purchase by its reference (spec §14: looked up without the code). */
export function CounterSearchPage() {
  const context = useProContext();
  return <Search key={context.active?.branch.id ?? ""} context={context} />;
}

function Search({ context }: { context: ProContextState }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const client = useQueryClient();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The purchase found, with the server's time of the answer and when it came, or none. */
  const [hit, setHit] = useState<{ purchase: ShopPurchase; serverTime: string; receivedAt: number } | "none" | null>(
    null,
  );
  const shown = hit !== null && hit !== "none" ? hit : null;
  // The card found moves on with the server's time (T1): past its deadline it leaves, as on the board.
  const now = useServerNow(shown?.serverTime, shown?.receivedAt ?? 0, shown ? [shown.purchase.deadline] : []);
  const card = shown ? boardCardOf(shown.purchase, now, true) : null;
  const found: BoardCardView | "none" | null = hit === "none" ? "none" : card;
  // The answer comes under the field: said once for each search (ux §22). A refusal is the field's own.
  const answered = busy ? null : hit === "none" ? tp("counter.search.none") : (card?.spoken ?? null);
  useAnnounce(answered, answered ?? undefined, useIsFocused());
  const gate = useGate(context, "counter-search-waiting");
  const active = context.active;
  if (gate || !active) return gate;
  const branchId = active.branch.id;
  if (!allowedAt(context)) return <Denied context={context} what="sales" />;
  const open = (purchaseId: string) => {
    router.push({ pathname: HANDOVER, params: { id: purchaseId } });
  };

  async function search() {
    if (busy) return;
    const reference = referenceOf(value);
    if (!reference) {
      setError(tp("counter.search.invalid"));
      setHit(null);
      return;
    }
    setBusy(true);
    setError(null);
    // What the last search found isn't this one's answer.
    setHit(null);
    try {
      const answer = await client.query({
        queryKey: keys.branch(branchId, "purchase-reference", reference),
        queryFn: purchaseByReferenceQuery(send, branchId, reference),
        networkMode: "always",
        retry: false,
        staleTime: 0,
        gcTime: 0,
      });
      const one = answer.data;
      if (!one || answer.at === null) {
        setHit("none");
        return;
      }
      // One off the board (ended) opens straight away: M17 says where it stands.
      if (boardCardOf(one, Date.parse(answer.at)))
        setHit({ purchase: one, serverTime: answer.at, receivedAt: Date.now() });
      else open(one.id);
    } catch (failed) {
      setHit(null);
      setError(tp("counter.search.failed"));
      // The role no longer confirms pickups here: Espace Pro's context read again says so (T20).
      if (failureOf(failed).kind === "forbidden") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <CounterSearch
      header={header}
      value={value}
      onChange={(typed) => {
        setValue(typed);
        setError(null);
      }}
      error={error}
      busy={busy}
      offline={!online}
      onSearch={() => {
        void search();
      }}
      found={found}
      onOpen={(card) => {
        open(card.id);
      }}
    />
  );
}
