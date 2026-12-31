// « Argent de la boutique » as a person uses it (Stage 4, slice 4; M18; ux §16; spec §18; T6, T7, T14, T20, T34, T42, T52;
// docs/plans/stage-4-app-shop-money.md), for whoever holds `view_settlements` at the active branch: its owner and its
// finance role. Anyone else gets M03 / Accès refusé and reads nothing; the server refuses them anyway.
// - The sums are the active branch's: another branch chosen, or another role given, starts from its own reads, and
//   nothing of the last one stays (its keys are under its branch).
// - Read again each time the page shows, because nothing else says that a payout left; what was read stays with its time
//   meanwhile, and when the read fails or the connection goes. A page opened offline says it needs it. Memory only (T14).
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useRouter } from "expo-router";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { useOnline } from "../api/online.ts";
import { blockedMoneyQuery, shopMoneyQuery } from "../api/shopMoney.ts";
import type { Fetched } from "../api/query.ts";
import { BlockedPage, MoneyPage } from "../screens/Money.tsx";
import { useServerNow } from "../requests/CompareFlow.tsx";
import { useProContext, type ProContextState } from "./context.tsx";
import { Denied } from "./DeniedFlow.tsx";
import { useReadOnReturn } from "./fresh.ts";
import { useProHeader } from "./header.tsx";
import { blockedViewOf, moneyViewOf } from "./moneyWords.ts";
import { staleOf, stopOf, useGate, useLost } from "./ProductsFlow.tsx";
import { mayReadCase } from "./caseWords.ts";
import { useOpensCases } from "./casesRead.ts";
import { hasCapability } from "./words.ts";

export const MONEY = "/pro/boutique/argent";
export const BLOCKED = "/pro/boutique/argent/bloque";

/** Whether the active branch's money is this person's to read (T20). */
export const readsMoney = (context: ProContextState) =>
  context.active !== null && hasCapability(context.active.capabilities, "view_settlements");

/** What these pages share, « Compte de versement » (src/pro/AccountFlow.tsx) and the shop's cases
 * (src/pro/CasesFlow.tsx) among them: whose it is, and where the read stands. `id`: one thing read by it. */
export function useMoney<T extends { serverTime: string }>(
  what: "money" | "blocked" | "account" | "cases" | "case",
  query: UseQueryResult<Fetched<T | null>>,
  branchId: string,
  allowed: boolean,
  id = "",
) {
  const online = useOnline();
  useLost(query.error);
  useReadOnReturn(branchId, what, allowed, true, id);
  const retry = () => void query.refetch();
  const kept = query.data;
  const now = useServerNow(kept?.data?.serverTime, query.dataUpdatedAt, []);
  const stopped = stopOf(query, retry);
  const stale = kept ? staleOf(kept.at, online, [query], retry) : null;
  return {
    read: kept?.data,
    now: new Date(now).toISOString(),
    stops: {
      stale,
      refreshing: kept && !stale && query.isFetching ? kept.at : null,
      failed: !kept && stopped ? { offline: stopped.kind === "offline", onRetry: retry } : null,
    },
  };
}

/** M18 / Vue d'ensemble, at its own address, and in place of Ventes for whoever only follows the money there. */
export function MoneyScreen() {
  const context = useProContext();
  const header = useProHeader(context);
  const router = useRouter();
  const send = useApi();
  const branchId = context.active?.branch.id ?? "";
  const allowed = readsMoney(context);
  const query = useQuery({
    queryKey: keys.branch(branchId, "money"),
    queryFn: shopMoneyQuery(send, branchId),
    enabled: allowed,
  });
  const { read, now, stops } = useMoney("money", query, branchId, allowed);
  const gate = useGate(context, "money-gate");
  if (gate) return gate;
  if (!allowed) return <Denied context={context} what="money" />;
  return (
    <MoneyPage
      key={branchId}
      header={header}
      view={read ? moneyViewOf(read, now) : null}
      {...stops}
      onBlocked={() => {
        router.push(BLOCKED);
      }}
      onAccount={() => {
        router.push("/pro/boutique/argent/compte");
      }}
    />
  );
}

/** M18 / Bloqué. */
export function BlockedScreen() {
  const context = useProContext();
  const router = useRouter();
  const header = useProHeader(context);
  const send = useApi();
  const branchId = context.active?.branch.id ?? "";
  const allowed = readsMoney(context);
  const query = useQuery({
    queryKey: keys.branch(branchId, "blocked"),
    queryFn: blockedMoneyQuery(send, branchId),
    enabled: allowed,
  });
  const { read, now, stops } = useMoney("blocked", query, branchId, allowed);
  const opens = useOpensCases(context.active);
  const gate = useGate(context, "blocked-gate");
  if (gate) return gate;
  if (!allowed) return <Denied context={context} what="money" />;
  return (
    <BlockedPage
      header={header}
      view={read ? blockedViewOf(read, now) : null}
      {...stops}
      onCase={
        // A sale's case, kept from before a role changed, isn't offered to whoever can't open it (T20).
        context.active && mayReadCase("sale", context.active.capabilities)
          ? (id) => {
              router.push({ pathname: "/pro/boutique/argent/dossier", params: { id } });
            }
          : null
      }
      onAsk={
        opens
          ? (id) => {
              router.push({ pathname: "/pro/boutique/argent/nouveau-dossier", params: { id } });
            }
          : null
      }
    />
  );
}
