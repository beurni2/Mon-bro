// Where the app opens again once a signed-in session has ended, from the page that was on the screen
// (src/nav/Pages.tsx). Its tab comes first, on its first page. Then, over it, a page anyone may see: Le Prix du
// Jour, a pack's page, a shop's, a Plan d'offre's or a Plan d'achat's, Trouve-moi ça; or, from one of the account's own pages, the sign-in, which
// comes back to the tab, or to Espace Pro (T19). From a tab, nothing: a guest sees there what to do.
import { isOpenPage, type Destination, type OpenPage } from "./destination.ts";
import type { BuyerTab } from "./tabs.ts";

export type Reopening =
  | { tab: BuyerTab }
  | { tab: BuyerTab; page: "/prix-du-jour" | "/trouve-moi-ca" | OpenPage }
  | { tab: BuyerTab; signIn: Destination };

const TABS: readonly BuyerTab[] = ["/accueil", "/recherches", "/bons-plans", "/moi"];

export function reopenAt(path: string): Reopening {
  // Accueil's zones are a guest's too, but open on what the account had.
  if (path === "/" || path === "/mes-zones") return { tab: "/accueil" };
  const tab = TABS.find((one) => one === path);
  if (tab) return { tab };
  const [first, second] = path.split("/").slice(1);
  if (first === "pro") return { tab: "/moi", signIn: "/pro/accueil" };
  if (first === "trouve-moi-ca") return { tab: "/accueil", page: "/trouve-moi-ca" };
  if (path === "/prix-du-jour" || path === "/prix-du-jour/zones" || first === "proposer-un-produit")
    return { tab: "/accueil", page: "/prix-du-jour" };
  // A page reached from a pack's (its alert, the review of a price) goes back to the pack's.
  const page = `/${first ?? ""}/${second ?? ""}`;
  if (isOpenPage(page))
    return { tab: first === "plans-d-offre" || first === "plans-d-achat" ? "/bons-plans" : "/accueil", page };
  if (first === "prix-du-jour" || first === "recherches" || first === "reserver")
    return { tab: "/recherches", signIn: "/recherches" };
  return { tab: "/moi", signIn: "/moi" };
}
