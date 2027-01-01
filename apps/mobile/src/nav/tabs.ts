// The two tab sets (ux §01): the buyer's Accueil · Recherches · Bons plans · Moi, and Espace Pro's
// Accueil · Produits · Ventes · Boutique (ADR-108), each only for a role with something to do there (src/pro/ProTabBar.tsx),
// with sheet 11's icons. Route names are the French paths the routes live at.
import { tb, tp } from "../copy/index.ts";
import type { TabItem } from "../ui/TabBar.tsx";

export type BuyerTab = "/accueil" | "/recherches" | "/bons-plans" | "/moi";

export const buyerTabs = (): readonly TabItem[] => [
  { name: "accueil", label: tb("tabs.home"), icon: "home" },
  { name: "recherches", label: tb("tabs.searches"), icon: "search" },
  { name: "bons-plans", label: tb("tabs.plans"), icon: "tag" },
  { name: "moi", label: tb("tabs.me"), icon: "person" },
];

export const PRO_TABS = ["accueil", "produits", "ventes", "boutique"] as const;
export type ProTab = (typeof PRO_TABS)[number];

/** Every one, or those `opens` leads somewhere for (ADR-108). */
export const proTabs = (opens: (tab: ProTab) => boolean = () => true): readonly TabItem[] => {
  const all: readonly (TabItem & { name: ProTab })[] = [
    { name: "accueil", label: tp("tabs.home"), icon: "home" },
    { name: "produits", label: tp("tabs.products"), icon: "bag" },
    { name: "ventes", label: tp("tabs.sales"), icon: "receipt" },
    { name: "boutique", label: tp("tabs.shop"), icon: "shop" },
  ];
  return all.filter((one) => opens(one.name));
};
