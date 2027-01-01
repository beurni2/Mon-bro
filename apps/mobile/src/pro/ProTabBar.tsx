// Espace Pro's tab bar, with the tabs that lead somewhere for the person at the active branch (ADR-108, which answers
// FQ104): Accueil and Boutique for everyone, Produits for whoever sells or reads the plans there, Ventes for whoever hands
// over. A page still refuses whoever has no right to it, however it's reached (T20). Until the branch is known, and for
// someone with none yet, all four.
import { proTabs, type ProTab } from "../nav/tabs.ts";
import { RoutedTabBar, type BottomTabBarProps } from "../ui/TabBar.tsx";
import { useProContext, type BranchAccess } from "./context.tsx";
import { CATALOG_TASKS, hasCapability } from "./words.ts";

const USES: Record<ProTab, readonly string[] | null> = {
  accueil: null,
  produits: [...CATALOG_TASKS, "view_settlements"],
  ventes: ["confirm_pickups"],
  boutique: null,
};

/** Whether a tab leads somewhere for whoever holds this at the branch. */
export const tabOpens = (tab: ProTab, access: Pick<BranchAccess, "capabilities"> | null) =>
  access === null || (USES[tab]?.some((one) => hasCapability(access.capabilities, one)) ?? true);

export function ProTabBar(props: BottomTabBarProps) {
  const { active } = useProContext();
  return <RoutedTabBar {...props} items={proTabs((tab) => tabOpens(tab, active))} />;
}
