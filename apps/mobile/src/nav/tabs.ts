// The two tab sets (ux §01): the buyer's Accueil · Recherches · Bons plans · Moi, and Espace Pro's
// Accueil · Demandes · Offres · Ventes · Boutique, with sheet 11's icons. Route names are the
// French paths the routes live at.
import { tb, tp } from "../copy/index.ts";
import type { TabItem } from "../ui/TabBar.tsx";

export type BuyerTab = "/accueil" | "/recherches" | "/bons-plans" | "/moi";

export const buyerTabs = (): readonly TabItem[] => [
  { name: "accueil", label: tb("tabs.home"), icon: "home" },
  { name: "recherches", label: tb("tabs.searches"), icon: "search" },
  { name: "bons-plans", label: tb("tabs.plans"), icon: "tag" },
  { name: "moi", label: tb("tabs.me"), icon: "person" },
];

export const proTabs = (): readonly TabItem[] => [
  { name: "accueil", label: tp("tabs.home"), icon: "home" },
  { name: "demandes", label: tp("tabs.requests"), icon: "list" },
  { name: "offres", label: tp("tabs.offers"), icon: "tag" },
  { name: "ventes", label: tp("tabs.sales"), icon: "bag" },
  { name: "boutique", label: tp("tabs.shop"), icon: "shop" },
];
