// Espace Pro's Accueil as a person uses it (M04; ux §16; spec §18; T1, T7, T20, T52;
// docs/plans/stage-2-app-dashboard.md, docs/plans/simple-home.md), under the active branch's header:
// - someone with no business or no branch yet lands on Boutique, where M20 starts or finishes it
//   (handoff 2's D3);
// - `BranchHome`: the branch's counts (`getBranchDashboard`), each only for a right held now, read
//   again each time Accueil shows, because what was just done elsewhere in Espace Pro changes them;
//   kept for reading offline, with the time of their last refresh until they're fresh. Each line opens where it's handled:
//   Ventes at « À remettre », the stock, Demandes, Offres, the price list;
// - `CounterHome`: for someone whose only task there is the counter (Caisse), the next purchases to
//   hand over from the list Ventes keeps, and nothing else is asked of the server;
// - for someone who only follows the branch's money (Finance), the way to it, under Mon Bro's question when one waits;
// - a role with none of these reads that nothing waits, and nothing is asked of the server.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, useRouter } from "expo-router";
import { useEffect } from "react";

import { useApi } from "../api/ApiContext.tsx";
import { branchDashboardQuery } from "../api/dashboard.ts";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { merchantQuery } from "../api/pro.ts";
import { tp } from "../copy/index.ts";
import { ProWaiting } from "../screens/Pro.tsx";
import { CounterDashboard, Dashboard } from "../screens/ProHome.tsx";
import { openCheckOf } from "./AddressCheckFlow.tsx";
import { CASES } from "./CasesFlow.tsx";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { homeViewOf, readsEverything, someUnread, todosOf, type TodoKind } from "./homeWords.ts";
import { MONEY } from "./MoneyFlow.tsx";
import { stopKind, staleOf, stopOf, useLost } from "./ProductsFlow.tsx";
import { HANDOVER, SALES, useShopReservations } from "./ReservationsFlow.tsx";
import { shopCardOf, toHandOver } from "./reservationWords.ts";

/** F01 draws one purchase; a counter with several to hand over reads the next three, and the others
 * in Ventes. */
const NEXT = 3;

type HomeProps = { context: ProContextState; active: BranchAccess; onBack: () => void };

export function ProHome() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const onBack = () => {
    router.dismissTo("/moi");
  };
  if (context.pro && !context.reading && !context.active) return <Redirect href="/pro/boutique" />;
  const active = context.active;
  if (!active)
    return (
      <ProWaiting
        header={header}
        testID="pro-home-waiting"
        stopped={context.failed ? { kind: stopKind(context.failed), retry: context.retry } : null}
        onBack={onBack}
      />
    );
  const props = { context, active, onBack };
  return homeViewOf(active.capabilities) === "counter" ? <CounterHome {...props} /> : <BranchHome {...props} />;
}

/** M04 / Tableau de bord and M04 / Rien à traiter. */
function BranchHome({ context, active, onBack }: HomeProps) {
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const client = useQueryClient();
  const online = useOnline();
  const branchId = active.branch.id;
  const home = homeViewOf(active.capabilities);
  const reads = home !== "none";
  const counts = useQuery({
    queryKey: keys.branch(branchId, "dashboard"),
    queryFn: branchDashboardQuery(send, branchId),
    enabled: reads,
  });
  useLost(counts.error);
  useReadOnReturn(branchId, "dashboard", reads, true);
  const kept = reads ? counts.data : undefined;
  const retry = () => void counts.refetch();
  // A right given while this page was open: its count is read now, and until it's there an empty list
  // proves nothing, so « Rien à traiter » waits for it.
  const unread = kept !== undefined && someUnread(kept.data, active.capabilities);
  useEffect(() => {
    if (!unread) return;
    void client.refetchQueries(
      { queryKey: keys.branch(branchId, "dashboard"), exact: true, type: "active" },
      { cancelRefetch: false },
    );
  }, [unread, branchId, client]);
  // Only a business with several branches has one that was added after its file was sent. Its owner reads
  // where it stands, as Boutique does; a business refused can't send one.
  const merchantId = active.branch.merchant_id;
  const several = (context.pro?.branches ?? []).filter((one) => one.branch.merchant_id === merchantId);
  const owner = active.roles.includes("owner");
  const business = useQuery({
    queryKey: keys.merchant(merchantId),
    queryFn: merchantQuery(send, merchantId),
    enabled: owner && several.length > 1,
  }).data?.data;
  const check =
    owner && business && business.verification.status !== "rejected" ? openCheckOf(business, branchId)?.state : null;
  const lines = kept ? todosOf(kept.data, active.capabilities) : [];
  const known =
    !kept || (unread && lines.length === 0 && (counts.isError || counts.fetchStatus !== "idle")) ? null : kept;
  const stale = known && staleOf(known.at, online, [counts], retry);

  // The list a line opens is read again with it, so it's never from before the count beside it.
  const readAgain = (what: string) => {
    void client.invalidateQueries({ queryKey: keys.branch(branchId, what), exact: true });
  };
  const open: Record<TodoKind, () => void> = {
    pickups: () => {
      readAgain("reservations");
      router.navigate({ pathname: SALES, params: { vue: "ready" } });
    },
    questions: () => {
      readAgain("cases");
      router.navigate(CASES, { withAnchor: true });
    },
    held: () => {
      readAgain("reservations");
      router.navigate({ pathname: SALES, params: { vue: "ready" } });
    },
    stock: () => {
      readAgain("stock");
      router.navigate("/pro/boutique/stock", { withAnchor: true });
    },
    leads: () => {
      readAgain("leads");
      router.navigate("/pro/demandes");
    },
    offers: () => {
      readAgain("offers");
      router.navigate("/pro/offres");
    },
    prices: () => {
      readAgain("prices");
      router.navigate("/pro/boutique/prix", { withAnchor: true });
    },
    asked: () => {
      readAgain("asked");
      readAgain("leads");
      router.navigate("/pro/demandes");
    },
  };
  return (
    <Dashboard
      header={header}
      todos={reads && !known ? null : lines}
      all={readsEverything(active.capabilities)}
      stale={stale}
      refreshing={known && !stale && counts.isFetching ? known.at : null}
      failed={known ? null : stopOf(counts, retry)}
      onOpen={(kind) => {
        open[kind]();
      }}
      check={
        check === "to_send" || check === "needs_information"
          ? {
              label: tp(`addressCheck.todo.${check}`),
              onOpen: () => {
                router.navigate("/pro/boutique");
              },
            }
          : null
      }
      onMoney={
        home === "money"
          ? () => {
              router.navigate(MONEY, { withAnchor: true });
            }
          : null
      }
      onBack={onBack}
    />
  );
}

/** M04 / Caissier: its reservations are the list Ventes keeps, placed as of the server's time (T1). */
function CounterHome({ context, onBack }: HomeProps) {
  const header = useProHeader(context);
  const router = useRouter();
  const online = useOnline();
  const { list, kept, now, retry } = useShopReservations(context);
  // What a case holds isn't to hand over: Ventes says it.
  const ready = kept ? toHandOver(kept.data.items, now).filter((one) => !one.onHold) : null;
  const stale = kept ? staleOf(kept.at, online, [list], retry) : null;
  return (
    <CounterDashboard
      header={header}
      cards={ready ? ready.slice(0, NEXT).map((one) => shopCardOf(one, now)) : null}
      stale={stale}
      refreshing={kept && !stale && list.isFetching ? kept.at : null}
      failed={kept ? null : stopOf(list, retry)}
      onOpen={({ id }) => {
        const one = ready?.find((each) => each.id === id);
        if (one) router.push({ pathname: HANDOVER, params: { id: one.purchaseId } }, { withAnchor: true });
      }}
      onSearch={() => {
        router.navigate({ pathname: SALES, params: { vue: "ready" } });
      }}
      onMore={
        ready && ready.length > NEXT
          ? () => {
              router.navigate({ pathname: SALES, params: { vue: "ready" } });
            }
          : undefined
      }
      onBack={onBack}
    />
  );
}
