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
import { useServerNow } from "../requests/CompareFlow.tsx";
import { bodyMark } from "../requests/draft.ts";
import {
  CounterSearch,
  HandoverForm,
  HandoverMissing,
  HandoverReceipt,
  HandoverSuspended,
  HandoverUnconfirmed,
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
  receiptNumberOf,
  receiptOf,
  tooManyOf,
  COUNTER_FILTERS,
  type BoardCardView,
  type CounterFilter,
} from "./counterWords.ts";
import { useReadOnReturn } from "./fresh.ts";
import { scopeOf, useProHeader } from "./header.tsx";
import { placeOf, stopOf, useGate, useLost } from "./ProductsFlow.tsx";
import { COUNTER, HANDOVER, RELEASED, RESERVATIONS, SALES } from "./ReservationsFlow.tsx";
import { hasCapability, rolesLine } from "./words.ts";

/** A read that stopped: offline when the phone said so or the request couldn't leave it. */
const offline = (query: { error: unknown; fetchStatus: string }) =>
  query.fetchStatus === "paused" || (query.error !== null && failureOf(query.error).kind === "offline");

const allowedAt = (context: ProContextState) =>
  context.active !== null && hasCapability(context.active.capabilities, "confirm_pickups");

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
 * route names (`?filtre=`), so Accueil's « Retraits en attente » and « Ventes contestées » open Ventes at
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
  if (!allowed) return <Denied context={context} active={active} what="sales" />;
  const stopped = !online || offline(list);
  if (kept && kept.data.items.length === 0 && !stopped && !list.isError)
    return (
      <ProEmpty
        tab="sales"
        header={header}
        scope={scopeOf(context)}
        onBack={() => {
          router.dismissTo("/moi");
        }}
      />
    );
  const board = boardOf(kept?.data.items ?? [], now, filter);
  return (
    <SalesBoard
      header={header}
      role={rolesLine(active.roles)}
      filters={board.filters}
      filter={filter}
      onFilter={(filtre) => {
        router.setParams({ filtre });
      }}
      cards={kept ? board.cards : null}
      none={board.none}
      stale={kept && (stopped || list.isError) ? { refreshedAt: kept.at, onRetry: retry } : null}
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
      place={placeOf(context, active)}
      onCounter={() => {
        router.push(COUNTER);
      }}
    />
  );
}

/** M17, for one purchase. A branch or a purchase chosen since starts it afresh: nothing typed carries
 * over (T13). */
export function HandoverPage() {
  const context = useProContext();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const branchId = context.active?.branch.id ?? "";
  return <Handover key={`${branchId}/${id ?? ""}`} context={context} purchaseId={id ?? ""} />;
}

/** Where M17 stands besides the purchase's own state: the form, a handover on its way, one with no
 * answer, the purchase read again after it. */
type Phase = "form" | "sending" | "unconfirmed" | "checking";

function Handover({ context, purchaseId }: { context: ProContextState; purchaseId: string }) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const send = useApi();
  const client = useQueryClient();
  const command = useCommand();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const allowed = allowedAt(context);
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
  const moved = purchase !== undefined && ackedAmount !== null && ackedAmount !== purchase.amountDue;
  const why = notice ?? (moved ? tp("counter.handover.balanceChanged") : null);
  // Said once by a screen reader as it appears, never again as its wait counts down.
  useAnnounce(
    tooMany ? `${String(tries)}:wait` : why ? `${String(tries)}:${why}` : null,
    tooMany ? tooManyOf(waitLeft) : (why ?? undefined),
  );
  const [lastTry, setLastTry] = useState(0);
  const sending = useRef(false);
  // Another tab chosen: the code and the tick go (T13). A handover on its way keeps them until its
  // answer, which forgets the code or keeps it for the same try.
  const focused = useIsFocused();
  useEffect(() => {
    if (focused || sending.current) return;
    setCode("");
    setCodeRefused(false);
    setAckedAmount(null);
  }, [focused]);

  const gate = useGate(context, "handover-waiting");
  if (gate || !active) return gate;
  const role = rolesLine(active.roles);
  const place = placeOf(context, active);
  const back = () => {
    router.dismissTo(SALES);
  };
  if (!allowed) return <Denied context={context} active={active} what="sales" />;
  if (readKind === "missing" || purchaseId === "")
    return <HandoverMissing header={header} role={role} place={place} onBack={back} />;
  if (!purchase)
    return <ProWaiting header={header} testID="handover-waiting" stopped={stopOf(read, () => void read.refetch())} />;

  /** Reads the purchase again, now, whatever the phone says of its connection: the board moves on too. */
  async function readAgain(): Promise<CounterPurchase | null> {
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
    void client.invalidateQueries({ queryKey: keys.branch(branchId, "purchases"), exact: true });
    void client.invalidateQueries({ queryKey: keys.branch(branchId, "reservations"), exact: true });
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
      client.setQueryData<Fetched<CounterPurchase>>(key, { data: done, at: done.serverTime });
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "purchases"), exact: true });
      void client.invalidateQueries({ queryKey: keys.branch(branchId, "reservations"), exact: true });
      forgetCode();
      setReceipt("");
      setAckedAmount(null);
      setOutcome("done");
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
        await readAgain();
        return;
      }
      if (failure.kind === "stateConflict" || failure.kind === "missing" || failure.kind === "rule") {
        // Handed over meanwhile, ended, held by a case, or short on the shelf: the purchase says which.
        const fresh = await readAgain();
        if (fresh?.state === "collected") setOutcome("met");
        else if (fresh && boardStateAt(fresh, now) === "ready") setNotice(tp("counter.handover.stock"));
        return;
      }
      setNotice(tp("counter.handover.failed"));
    } finally {
      sending.current = false;
    }
  }

  async function check() {
    setPhase("checking");
    const fresh = await readAgain();
    if (!fresh) {
      setPhase("unconfirmed");
      return;
    }
    if (fresh.state === "collected") {
      forgetCode();
      setOutcome("met");
    }
    setPhase("form");
  }

  // Handed over (its receipt comes with it: src/api/shapes.ts `isBranchPurchase`).
  const receiptView = receiptOf(purchase, now);
  if (receiptView)
    return (
      <HandoverReceipt
        header={header}
        role={role}
        done={outcome === "done"}
        receipt={receiptView}
        met={outcome === "met"}
        place={place}
        onBack={back}
      />
    );
  if (phase === "unconfirmed" || phase === "checking")
    return (
      <HandoverUnconfirmed
        header={header}
        role={role}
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
  // While a handover is on its way, its answer decides, not the time (T1): the form waits, busy.
  const inFlight = phase === "sending";
  if (!inFlight) {
    // A read that failed since holds the form back: nothing acts on a copy that may be out of date.
    if (read.isError || !read.isFetchedAfterMount)
      return <ProWaiting header={header} testID="handover-waiting" stopped={stopOf(read, () => void read.refetch())} />;
    const state = boardStateAt(purchase, now);
    if (state === "ended") return <Redirect href={{ pathname: RELEASED, params: { id: purchase.reservationId } }} />;
    if (state === "held")
      return <HandoverSuspended header={header} role={role} order={orderOf(purchase)} place={place} onBack={back} />;
  }
  const view = handoverOf(purchase);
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
      role={role}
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
  const card = shown ? boardCardOf(shown.purchase, now) : null;
  const found: BoardCardView | "none" | null = hit === "none" ? "none" : card;
  const gate = useGate(context, "counter-search-waiting");
  const active = context.active;
  if (gate || !active) return gate;
  const branchId = active.branch.id;
  if (!allowedAt(context)) return <Denied context={context} active={active} what="sales" />;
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
      role={rolesLine(active.roles)}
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
      place={placeOf(context, active)}
    />
  );
}
