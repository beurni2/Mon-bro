// Espace Pro's Accueil as a person uses it (M04; ux §16; spec §18; T1, T7, T20, T52;
// docs/plans/stage-2-app-dashboard.md, docs/plans/simple-home.md), under the active branch's header:
// - someone with no business or no branch yet lands on Boutique, where M20 starts or finishes it
//   (handoff 2's D3);
// - `BranchHome`: the branch's counts (`getBranchDashboard`), each only for a right held now, read
//   again each time Accueil shows, because what was just done elsewhere in Espace Pro changes them;
//   kept for reading offline, with the time of their last refresh until they're fresh. Each line opens where it's handled:
//   Ventes at « À remettre », the stock, « Mes réponses », the price list. Under them the clients' requests that wait for the
//   branch (ADR-108; docs/plans/stage-6-app-pro-home.md), private ones and prices asked for, each only for whoever may
//   answer it, kept for reading offline as their list was; then the Plans d'achat it could answer (M23; Stage 7);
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
import { leadsQuery } from "../api/leads.ts";
import { useOnline } from "../api/online.ts";
import { merchantQuery } from "../api/pro.ts";
import { tp } from "../copy/index.ts";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { ProWaiting } from "../screens/Pro.tsx";
import { CounterDashboard, Dashboard } from "../screens/ProHome.tsx";
import { openCheckOf } from "./AddressCheckFlow.tsx";
import { useAskedPacks } from "./AskedFlow.tsx";
import { endsOf } from "./askedWords.ts";
import { CASES } from "./CasesFlow.tsx";
import { useProContext, type BranchAccess, type ProContextState } from "./context.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { homeViewOf, readsEverything, someUnread, todosOf, type TodoKind } from "./homeWords.ts";
import { ANSWERS, ASKED, LEAD, WANTED } from "./leadRoutes.ts";
import { MONEY } from "./MoneyFlow.tsx";
import { earliest, stopKind, staleOf, stopOf, useLost } from "./ProductsFlow.tsx";
import { HANDOVER, SALES, useShopReservations } from "./ReservationsFlow.tsx";
import { requestEnds, requestsOf } from "./requestWords.ts";
import { shopCardOf, toHandOver } from "./reservationWords.ts";
import { readsWanted, useWanteds } from "./WantedFlow.tsx";
import { wantedCardsOf } from "./wantedWords.ts";
import { hasCapability, mayConfirmPrices } from "./words.ts";

/** F01 draws one purchase; a counter with several to hand over reads the next three, and the others
 * in Ventes. */
const NEXT = 3;

type HomeProps = { context: ProContextState; active: BranchAccess };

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
  const props = { context, active };
  return homeViewOf(active.capabilities) === "counter" ? <CounterHome {...props} /> : <BranchHome {...props} />;
}

/** M04 / Tableau de bord and M04 / Rien à traiter. */
function BranchHome({ context, active }: HomeProps) {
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
  // The clients' requests, private and for a price, each kind for whoever may answer it (T20).
  const answers = hasCapability(active.capabilities, "answer_requests");
  const confirms = mayConfirmPrices(active);
  const leads = useQuery({
    queryKey: keys.branch(branchId, "leads"),
    queryFn: leadsQuery(send, branchId),
    enabled: answers,
  });
  useLost(leads.error);
  useReadOnReturn(branchId, "leads", answers);
  const asked = useAskedPacks(branchId, confirms);
  const leadsRead = answers ? leads.data : undefined;
  const askedRead = confirms ? asked.data : undefined;
  const wants = readsWanted(active);
  const wanteds = useWanteds(branchId, wants);
  const wantedsRead = wants ? wanteds.data : undefined;
  // One clock for all, the server's as the latest of them gave it (T1).
  const latest = [
    { serverTime: leadsRead?.data.serverTime, readAt: leads.dataUpdatedAt },
    { serverTime: askedRead?.data.serverTime, readAt: asked.dataUpdatedAt },
    { serverTime: wantedsRead?.data.serverTime, readAt: wanteds.dataUpdatedAt },
  ].reduce((last, one) => (one.serverTime && (!last.serverTime || one.readAt >= last.readAt) ? one : last));
  const now = useServerNow(latest.serverTime, latest.readAt, [
    ...requestEnds(leadsRead?.data.items ?? []),
    ...endsOf(askedRead?.data.items ?? []),
    ...(wantedsRead?.data.items ?? []).map((one) => one.endsAt),
  ]);
  const reading = [...(answers ? [leads] : []), ...(confirms ? [asked] : [])];
  const readAll = () => {
    if (reads) void counts.refetch();
    for (const one of reading) void one.refetch();
    if (wants) void wanteds.refetch();
  };
  const unreadRequests = reading.filter((one) => one.data === undefined);
  const stoppedRead = unreadRequests.find((one) => stopOf(one, () => undefined) !== null);
  const found = requestsOf(leadsRead?.data.items ?? [], askedRead?.data.items ?? [], now);
  // « Aucune demande » is said only once both kinds are read.
  const cards = unreadRequests.length > 0 && found.length === 0 ? null : found;
  const known =
    !kept || (unread && lines.length === 0 && (counts.isError || counts.fetchStatus !== "idle")) ? null : kept;
  const shown = [...reading, ...(wants ? [wanteds] : [])].filter((one) => one.data !== undefined);
  // One word for the page: what's shown is as old as the oldest of its parts.
  const oldest = earliest(known?.at, ...shown.map((one) => one.data.at));
  // Kept from an earlier visit and being read again: its time shows until it's fresh, whichever part answers last.
  const behind = earliest(
    known && counts.isFetching ? known.at : undefined,
    ...shown.map((one) => (one.isFetching ? one.data.at : undefined)),
  );
  const stale =
    (known ?? shown.length > 0) ? staleOf(oldest, online, [...(known ? [counts] : []), ...shown], readAll) : null;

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
      router.navigate("/pro/produits/stock", { withAnchor: true });
    },
    offers: () => {
      readAgain("offers");
      router.push(ANSWERS);
    },
    prices: () => {
      readAgain("prices");
      router.navigate("/pro/produits/prix", { withAnchor: true });
    },
  };
  return (
    <Dashboard
      header={header}
      todos={reads && !known ? null : lines}
      all={readsEverything(active.capabilities)}
      stale={stale}
      refreshing={stale ? null : behind}
      failed={known ? null : stopOf(counts, readAll)}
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
      requests={
        reading.length === 0
          ? null
          : {
              cards,
              failed: stoppedRead
                ? {
                    title: tp(stoppedRead === leads ? "home.requests.unread" : "asked.unread"),
                    retry: readAll,
                  }
                : null,
              onOpen: ({ of, id }) => {
                router.push({ pathname: of === "lead" ? LEAD : ASKED, params: { id } });
              },
              onAnswers: answers
                ? () => {
                    readAgain("offers");
                    router.push(ANSWERS);
                  }
                : null,
            }
      }
      wanteds={
        wants
          ? {
              cards: wantedsRead ? wantedCardsOf(wantedsRead.data.items, now) : null,
              failed: !wantedsRead && stopOf(wanteds, readAll) ? { retry: readAll } : null,
              onOpen: (id) => {
                router.push({ pathname: WANTED, params: { id } });
              },
            }
          : null
      }
    />
  );
}

/** M04 / Caissier: its reservations are the list Ventes keeps, placed as of the server's time (T1). */
function CounterHome({ context }: HomeProps) {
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
    />
  );
}
