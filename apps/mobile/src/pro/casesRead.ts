// The branch's cases as its pages read them (M19; T20; src/pro/CasesFlow.tsx), « Bloqué » among them (src/pro/MoneyFlow.tsx).
import { useQuery } from "@tanstack/react-query";

import { useApi } from "../api/ApiContext.tsx";
import { keys } from "../api/keys.ts";
import { shopCasesQuery } from "../api/shopCases.ts";
import { mayOpenCase } from "./caseWords.ts";
import type { BranchAccess } from "./context.tsx";

export function useShopCases(branchId: string, allowed: boolean) {
  const send = useApi();
  return useQuery({
    queryKey: keys.branch(branchId, "cases"),
    queryFn: shopCasesQuery(send, branchId),
    enabled: allowed,
  });
}

/** Whether this person may open a case there: not on a server that said it has no list of them yet. */
export function useOpensCases(active: BranchAccess | null): boolean {
  const allowed = active !== null && mayOpenCase(active.capabilities);
  const query = useShopCases(active?.branch.id ?? "", allowed);
  return allowed && query.data?.data !== null;
}
