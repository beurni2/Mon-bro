// « Je ne peux pas fournir ce produit » (spec §12, §13; F12; FQ140; T34, T39, T54; docs/plans/stage-6-app-counter.md),
// for whoever publishes plans at the branch, on one buyer's purchase from a plan:
// - What goes back is said before it's asked, as last read a moment ago; nothing is sent without why, which only Mon Bro
//   reads. What was typed stays on this page alone.
// - One press, one end: the same key until the server has judged it, so a lost answer goes again and ends it once.
// - The money going back is the server's to do and to say: this page never calls it refunded.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { useCommand } from "../api/commands.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { branchPurchaseQuery, REASON_LENGTH, reportNotSupplied, type CounterPurchase } from "../api/purchases.ts";
import { retryable, type Fetched } from "../api/query.ts";
import { tp } from "../copy/index.ts";
import { useAndroidBack } from "../nav/back.ts";
import { failureOf } from "../prefs/save.ts";
import { bodyMark } from "../requests/draft.ts";
import { CannotSupply } from "../screens/Counter.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import { useAnnounce } from "../ui/a11y.ts";
import { useHere } from "../session/here.ts";
import { useProContext, type ProContextState } from "./context.tsx";
import { cannotOf } from "./counterWords.ts";
import { Denied } from "./DeniedFlow.tsx";
import { useProHeader } from "./header.tsx";
import { PLAN_SALE } from "./planRoutes.ts";
import { placeOf, stopOf, tooManyPro, useGate, useLost } from "./ProductsFlow.tsx";
import { HANDOVER } from "./ReservationsFlow.tsx";
import { saleMoved } from "./saleMoved.ts";
import { ToHome } from "./ToHome.tsx";
import { hasCapability } from "./words.ts";

export function CannotFlow({ inOffers = false }: { inOffers?: boolean }) {
  const context = useProContext();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const branchId = context.active?.branch.id ?? "";
  // Another purchase or another branch starts afresh: nothing typed carries over.
  return <Cannot key={`${branchId}/${id ?? ""}`} context={context} purchaseId={id ?? ""} inOffers={inOffers} />;
}

function Cannot({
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
  const here = useHere();
  const active = context.active;
  const branchId = active?.branch.id ?? "";
  const allowed = active !== null && hasCapability(active.capabilities, "publish_offers");
  const queryKey = keys.branch(branchId, "purchase", purchaseId);
  const queryFn = branchPurchaseQuery(send, branchId, purchaseId);
  const read = useQuery({
    queryKey,
    queryFn,
    enabled: allowed && branchId !== "" && purchaseId !== "",
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  useLost(read.error && failureOf(read.error).kind === "forbidden" ? read.error : null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [presses, setPresses] = useState(0);
  const flying = useRef(false);
  const sale = useMemo(
    () => ({ pathname: inOffers ? PLAN_SALE : HANDOVER, params: { id: purchaseId } }),
    [inOffers, purchaseId],
  );
  useAnnounce(notice ? String(presses) : null, notice ?? undefined);

  // While it's on its way, this page waits for its answer: the sale's own page beneath still reads as it was.
  useAndroidBack(busy ? () => undefined : null);

  const gate = useGate(context, "cannot-waiting");
  if (gate || !active) return gate;
  if (!allowed) return <Denied context={context} what="sales" />;
  const purchase = read.data?.data;
  // Gone, handed over, ended, held or never a plan's: the sale's own page says which.
  if (purchaseId === "" || (read.error && failureOf(read.error).kind === "missing")) return <ToHome home={sale} />;
  // Before a first try, a read that failed holds the page back; after one, its words and what was typed stay.
  if (!purchase || !read.isFetchedAfterMount || (read.isError && presses === 0 && !busy))
    return <ProWaiting header={header} testID="cannot-waiting" stopped={stopOf(read, () => void read.refetch())} />;
  const view = cannotOf(purchase);
  if (!view) return <ToHome home={sale} />;

  /** The sale as it is now, whatever the phone says of its connection; null when it can't be read. */
  async function readNow(): Promise<CounterPurchase | null> {
    await client.cancelQueries({ queryKey, exact: true });
    const fresh = await client
      .query<Fetched<CounterPurchase>>({ queryKey, queryFn, networkMode: "always", retry: false, staleTime: 0 })
      .catch(() => null);
    return fresh?.data ?? null;
  }

  async function confirm() {
    const why = reason.trim();
    if (flying.current || !online || why === "") return;
    const still = here();
    flying.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const done = await reportNotSupplied(
        send,
        command.key(bodyMark(`${purchaseId}|${why}`)),
        branchId,
        purchaseId,
        why,
      );
      command.settle();
      saleMoved(client, branchId);
      // The page gone meanwhile: the sale's own, beneath, reads it again.
      if (!still()) return void client.invalidateQueries({ queryKey, exact: true });
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData<Fetched<CounterPurchase>>(queryKey, { data: done, at: done.serverTime });
    } catch (error) {
      command.settle(error);
      const failure = failureOf(error);
      if (failure.kind !== "rateLimited") saleMoved(client, branchId);
      if (failure.kind === "forbidden") void client.invalidateQueries({ queryKey: keys.pro(), exact: true });
      if (!still()) return void client.invalidateQueries({ queryKey, exact: true });
      // It may be over: a lost answer, one handed over or ended meanwhile. Read again, its own page takes over and says so.
      if (failure.kind !== "rateLimited") {
        const after = await readNow();
        if (!still() || (after && !cannotOf(after))) return;
      }
      setNotice(
        failure.kind === "rateLimited"
          ? tooManyPro(failure.waitSeconds)
          : tp(retryable(error) ? "counter.cannot.unknown" : "counter.cannot.failed"),
      );
      setPresses((count) => count + 1);
    } finally {
      flying.current = false;
      if (still()) setBusy(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !busy }} />
      <CannotSupply
        header={header}
        view={view}
        reason={reason}
        onReason={(typed) => {
          setReason(typed);
          setNotice(null);
        }}
        most={REASON_LENGTH}
        notice={notice}
        busy={busy}
        offline={!online}
        onConfirm={() => void confirm()}
        onKeep={() => {
          router.dismissTo(sale);
        }}
        place={placeOf(context, active)}
      />
    </>
  );
}
