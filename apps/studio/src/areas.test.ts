// Studio's areas (src/areas.ts; studio §3; docs/plans/studio-redesign.md, section 3): each address
// belongs to one page, so a record keeps its place in the menu; each page shows only to the roles that
// can read it, and nothing leads a role to a page that would refuse it; and every address Studio had
// before leads to a page it has now.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  AI_PAGES,
  areaAt,
  areaHref,
  type AreaKey,
  areaOf,
  areaPages,
  AREAS,
  backTo,
  groupPages,
  listAddress,
  placeOf,
  REPORT_PAGES,
  SEARCH_PAGES,
  wayfinding,
} from "./areas.ts";
import { OLD_ADDRESSES } from "./old-addresses.ts";
import type { StudioRole } from "./roles.ts";
import { t } from "./page-strings.ts";

type Roles = readonly StudioRole[] | null;

const place = (path: string) => {
  const found = placeOf(path);
  if (found === null) return null;
  const { area, page, leaf } = found;
  return [area.key, page.key, ...(leaf === null ? [] : [leaf.key])].join("/");
};

/** Every signed-in page Studio has, as an address, its dynamic segments filled in. */
function studioAddresses(): string[] {
  const root = fileURLToPath(new URL("../app/(studio)/", import.meta.url));
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => file === "page.tsx" || file.endsWith("/page.tsx"))
    .map((file) => `/${file.replace(/\/?page\.tsx$/u, "")}`.replace(/\[[^\]]+\]/gu, "x"))
    .sort();
}

/** Where each of Studio's pages belongs: a new page fails here until it's placed. */
const PLACES: Readonly<Record<string, string | null>> = {
  "/a-traiter": "work/work",
  // Assistance's and Réglages' own addresses only lead to their first page.
  "/assistance": null,
  "/assistance/comptes": "assistance/accounts",
  "/assistance/comptes/x": "assistance/accounts",
  "/assistance/comptes/x/recuperation": "assistance/accounts",
  "/assistance/comptes/x/suppression": "assistance/accounts",
  "/assistance/dossiers": "assistance/cases",
  "/assistance/dossiers/x": "assistance/cases",
  "/assistance/dossiers/x/decider": "assistance/cases",
  "/assistance/dossiers/x/preuve": "assistance/cases",
  "/assistance/dossiers/x/corriger": "assistance/cases",
  "/assistance/marche": "assistance/market",
  "/assistance/marche/plans-offre": "assistance/market/plans",
  "/assistance/marche/plans-offre/x": "assistance/market/plans",
  "/assistance/marche/plans-offre/x/annuler": "assistance/market/plans",
  "/assistance/marche/plans-offre/x/arreter": "assistance/market/plans",
  "/assistance/marche/plans-offre/x/reprendre": "assistance/market/plans",
  "/assistance/marche/baisses-de-prix": "assistance/market/priceDrops",
  "/assistance/marche/plans-achat": "assistance/market/buyingPlans",
  "/assistance/marche/plans-achat/x": "assistance/market/buyingPlans",
  "/assistance/marche/prix-du-jour": "assistance/market/priceChecks",
  "/assistance/marche/prix-du-jour/x": "assistance/market/priceChecks",
  "/assistance/signalements": "assistance/reports",
  "/assistance/signalements/avis": "assistance/reports/reviews",
  "/assistance/signalements/avis/x": "assistance/reports/reviews",
  "/assistance/signalements/demandes": "assistance/reports/requests",
  "/assistance/signalements/demandes/x": "assistance/reports/requests",
  "/assistance/signalements/details": "assistance/reports/details",
  "/assistance/signalements/details/x": "assistance/reports/details",
  "/assistance/signalements/plans-achat": "assistance/reports/buyingPlans",
  "/assistance/signalements/plans-achat/x": "assistance/reports/buyingPlans",
  "/assistance/signalements/messages": "assistance/reports/messages",
  "/assistance/signalements/messages/x": "assistance/reports/messages",
  "/boutiques": "shops/shops",
  "/boutiques/adresses": "shops/branches",
  "/boutiques/adresses/x": "shops/branches",
  "/boutiques/x": "shops/shops",
  "/boutiques/x/produits/x": "shops/shops",
  "/catalogue": "catalog/proposals",
  "/catalogue/demande": "catalog/search/measures",
  "/catalogue/fusion": "catalog/products",
  "/reglages/ia/indexation": "settings/ai/indexing",
  "/reglages/ia/indexation/x": "settings/ai/indexing",
  "/catalogue/produits": "catalog/products",
  "/catalogue/produits/nouveau": "catalog/products",
  "/catalogue/produits/x": "catalog/products",
  "/catalogue/produits/x/archiver": "catalog/products",
  "/catalogue/produits/x/modifier": "catalog/products",
  "/catalogue/produits/x/photo": "catalog/products",
  "/catalogue/produits/x/photo/retirer": "catalog/products",
  "/catalogue/produits/x/prix-du-jour": "catalog/products",
  "/catalogue/recherche": "catalog/search",
  "/catalogue/recherches-sans-resultat": "catalog/search/unmet",
  "/catalogue/schemas": "catalog/schemas",
  "/catalogue/schemas/nouvelle": "catalog/schemas",
  "/catalogue/schemas/x": "catalog/schemas",
  "/catalogue/schemas/x/brouillon": "catalog/schemas",
  "/catalogue/suggestions/x": "catalog/proposals",
  "/catalogue/types": "catalog/types",
  "/catalogue/types/nouveau": "catalog/types",
  "/catalogue/types/x": "catalog/types",
  "/catalogue/types/x/modifier": "catalog/types",
  "/catalogue/vocabulaire": "catalog/search/vocabulary",
  "/catalogue/vocabulaire/nouveau": "catalog/search/vocabulary",
  "/catalogue/vocabulaire/x": "catalog/search/vocabulary",
  "/catalogue/vocabulaire/x/modifier": "catalog/search/vocabulary",
  "/catalogue/x": "catalog/proposals",
  "/finances": null,
  "/finances/paiements": "finance/payments",
  "/finances/paiements/x": "finance/payments",
  "/finances/remboursements": "finance/refunds",
  "/finances/remboursements/x": "finance/refunds",
  "/finances/versements": "finance/payouts",
  "/finances/versements/bloques": "finance/payouts",
  "/finances/versements/envoi": "finance/payouts",
  "/finances/versements/x": "finance/payouts",
  "/finances/versements/x/envoi": "finance/payouts",
  "/finances/releves": "finance/statements",
  "/finances/releves/x": "finance/statements",
  "/finances/differences": "finance/differences",
  "/finances/differences/x": "finance/differences",
  "/finances/differences/x/preuve": "finance/differences",
  "/finances/differences/x/corriger": "finance/differences",
  "/finances/differences/x/rendre": "finance/differences",
  "/reglages": null,
  "/reglages/equipe": "settings/team",
  "/reglages/fonctions": "settings/switches",
  "/reglages/fonctions/historique": "settings/switches",
  "/reglages/fonctions/nouveau": "settings/switches",
  "/reglages/ia": "settings/ai",
  "/reglages/ia/budget": "settings/ai/aiBudget",
  "/reglages/ia/modeles": "settings/ai/aiModels",
  "/reglages/ia/service": "settings/ai/service",
  "/reglages/ia/usage": "settings/ai/aiUsage",
  "/reglages/localites": "settings/geography",
  "/reglages/localites/historique": "settings/geography",
};

const labels = (key: AreaKey, roles: Roles) => areaPages(areaOf(key), roles).map((page) => t(page.label));

describe("Studio's areas", () => {
  it("are the specification's, with its words", () => {
    expect(AREAS.map((area) => t(area.name))).toEqual([
      "À traiter",
      "Catalogue",
      "Boutiques",
      "Assistance",
      "Finances",
      "Réglages",
    ]);
  });

  it("give an administrator every page, in the plan's order", () => {
    expect(labels("catalog", ["admin"])).toEqual([
      "Propositions",
      "Produits",
      "Catégories",
      "Types de boutique",
      "Recherches",
    ]);
    expect(labels("assistance", ["admin"])).toEqual(["Dossiers", "Signalements", "Comptes", "Activité du marché"]);
    expect(labels("finance", ["admin"])).toEqual([
      "Paiements",
      "Remboursements",
      "Versements",
      "Relevés",
      "Différences",
    ]);
    expect(labels("settings", ["admin"])).toEqual(["Localités et zones", "Équipe et accès", "Fonctions", "Technique"]);
    expect(groupPages(SEARCH_PAGES, ["admin"]).map((page) => t(page.label))).toEqual([
      "Mots des acheteurs",
      "Recherches sans résultat",
      "Catalogue et demande",
    ]);
    expect(groupPages(REPORT_PAGES, ["admin"]).map((page) => t(page.label))).toEqual([
      "Demandes",
      "Avis",
      "Messages",
      "Détails",
      "Plans d’achat",
    ]);
    expect(groupPages(AI_PAGES, ["admin"]).map((page) => t(page.label))).toEqual([
      "Travail automatique",
      "Budget IA",
      "Usage IA",
      "Indexation",
      "Modèles et consignes",
    ]);
  });

  it("place every page Studio has, each page's own address on itself", () => {
    expect(studioAddresses()).toEqual(Object.keys(PLACES).sort());
    for (const [address, expected] of Object.entries(PLACES)) expect(place(address), address).toBe(expected);
  });

  it("place no near address", () => {
    for (const address of ["/catalogues", "/assistancex", "/reglagesx", "/litiges", "/catalogue/x/y/z", "/connexion"]) {
      expect(place(address), address).toBeNull();
      expect(areaAt(address), address).toBeNull();
    }
  });

  it("know an area's own address, for the menu's mark", () => {
    for (const area of AREAS) expect(areaAt(area.href)).toBe(area);
  });

  it("open on the first page the roles can read, and aren't shown to a role that reads none", () => {
    const opens = (roles: Roles) => Object.fromEntries(AREAS.map((area) => [area.key, areaHref(area, roles)]));
    expect(opens(["admin"])).toEqual({
      work: "/a-traiter",
      catalog: "/catalogue",
      shops: "/boutiques",
      assistance: "/assistance/dossiers",
      finance: "/finances/paiements",
      settings: "/reglages/localites",
    });
    // Support reads one page of Catalogue, the searches without results: the area opens on it.
    expect(opens(["support"])).toEqual({
      work: "/a-traiter",
      catalog: "/catalogue/recherches-sans-resultat",
      shops: "/boutiques",
      assistance: "/assistance/dossiers",
      finance: null,
      settings: "/reglages/localites",
    });
    expect(opens(["finance"])).toEqual({
      work: "/a-traiter",
      catalog: null,
      shops: null,
      assistance: "/assistance/dossiers",
      finance: "/finances/paiements",
      settings: "/reglages/ia",
    });
    expect(opens([])).toEqual({
      work: null,
      catalog: null,
      shops: null,
      assistance: null,
      finance: null,
      settings: null,
    });
    // Roles the overview couldn't give: every area, and each page's own answer decides (T6).
    expect(opens(null)).toEqual(opens(["admin"]));
  });

  it("lead each role only to pages it can read", () => {
    for (const role of ["admin", "support", "finance"] as const) {
      for (const area of AREAS) {
        for (const page of areaPages(area, [role])) {
          const way = wayfinding(page.href, [role]);
          // An area with one page shows none above its title; any other shows itself among them.
          if (areaPages(area, [role]).length < 2) expect(way, `${role} ${page.href}`).toBeNull();
          else expect(way, `${role} ${page.href}`).toMatchObject({ kind: "pages", shown: page.key });
        }
      }
    }
  });
});

describe("where a page stands", () => {
  const way = (path: string, roles: Roles = ["admin"]) => {
    const found = wayfinding(path, roles);
    if (found === null) return null;
    return found.kind === "back" ? `← ${t(found.label)} ${found.href}` : `${found.shown} of ${t(found.area.name)}`;
  };

  it("shows an area's pages above its lists", () => {
    expect(way("/catalogue")).toBe("proposals of Catalogue");
    expect(way("/catalogue/recherche")).toBe("search of Catalogue");
    expect(way("/assistance/signalements/avis")).toBe("reports of Assistance");
    expect(way("/reglages/ia")).toBe("ai of Réglages");
    expect(way("/boutiques")).toBe("shops of Boutiques");
    // Under the shops' address, and a page of its own.
    expect(way("/boutiques/adresses", ["support"])).toBe("branches of Boutiques");
  });

  it("leads back from a page below a list, to its list", () => {
    expect(way("/catalogue/cpr_1")).toBe("← Propositions /catalogue");
    expect(way("/catalogue/suggestions/csg_1")).toBe("← Propositions /catalogue");
    expect(way("/catalogue/fusion")).toBe("← Produits /catalogue/produits");
    expect(way("/catalogue/vocabulaire/voc_1/modifier")).toBe("← Mot /catalogue/vocabulaire/voc_1");
    expect(way("/boutiques/mer_1")).toBe("← Boutiques /boutiques");
    expect(way("/boutiques/adresses/br_1")).toBe("← Nouvelles adresses /boutiques/adresses");
    expect(way("/assistance/dossiers/cas_1")).toBe("← Dossiers /assistance/dossiers");
    expect(way("/assistance/signalements/messages/rpt_1")).toBe("← Messages /assistance/signalements/messages");
    expect(way("/assistance/signalements/details/rpt_1")).toBe("← Détails /assistance/signalements/details");
    expect(way("/assistance/signalements/plans-achat/pa_1")).toBe(
      "← Plans d’achat /assistance/signalements/plans-achat",
    );
    expect(way("/assistance/marche/plans-achat/pa_1")).toBe("← Plans d’achat /assistance/marche/plans-achat");
    expect(way("/assistance/marche/prix-du-jour/chk_1")).toBe("← Contrôle des prix /assistance/marche/prix-du-jour");
    expect(way("/reglages/fonctions/historique")).toBe("← Fonctions /reglages/fonctions");
  });

  it("leads back from a page of a shop's own to the shop, with where the list was", () => {
    const products = "/boutiques/mer_1/produits/br_1";
    expect(way(products)).toBe("← Boutique /boutiques/mer_1");
    const found = wayfinding(products, ["support"]);
    const query = new URLSearchParams("q=awa&statut=approved&zone=zone_1&curseur=2&etat=paused&page=3");
    expect(found?.kind === "back" ? backTo(found, query) : null).toBe(
      "/boutiques/mer_1?curseur=2&q=awa&statut=approved&zone=zone_1",
    );
  });

  it("finds the list as it was: its choices and its page, and nothing else of the record's address", () => {
    const back = (path: string, query: string) => {
      const found = wayfinding(path, ["admin"]);
      return found?.kind === "back" ? backTo(found, new URLSearchParams(query)) : null;
    };
    expect(back("/assistance/dossiers/cas_1", "curseur=page-2&etat=appealed&objet=other")).toBe(
      "/assistance/dossiers?curseur=page-2&etat=appealed&objet=other",
    );
    expect(back("/assistance/dossiers/cas_1", "")).toBe("/assistance/dossiers");
    expect(back("/assistance/dossiers/cas_1", "etat=&action=note")).toBe("/assistance/dossiers");
    expect(back("/assistance/signalements/messages/rpt_1", "etat=tous&boutique=b_1")).toBe(
      "/assistance/signalements/messages?etat=tous",
    );
    expect(back("/assistance/marche/prix-du-jour/chk_1", "etat=faits&curseur=page-2&boutique=b_1")).toBe(
      "/assistance/marche/prix-du-jour?curseur=page-2&etat=faits",
    );
    expect(back("/boutiques/adresses/br_1", "statut=approved&curseur=page-2&zone=zone_1")).toBe(
      "/boutiques/adresses?curseur=page-2&statut=approved",
    );
    expect(back("/assistance/signalements/avis/rpt_1", "etat=tous&boutique=b_1")).toBe(
      "/assistance/signalements/avis?boutique=b_1&etat=tous",
    );
    expect(back("/catalogue/produits/var_1/modifier", "q=riz&categorie=cat_1&curseur=2&proposition=cpr_1")).toBe(
      "/catalogue/produits/var_1?categorie=cat_1&curseur=2&q=riz",
    );
    expect(back("/catalogue/produits/var_1", "q=riz&categorie=cat_1&curseur=2&photo=1")).toBe(
      "/catalogue/produits?categorie=cat_1&curseur=2&q=riz",
    );
  });

  it("opens the list as it starts from a page whose own address speaks the same words", () => {
    for (const path of ["/catalogue/produits/nouveau", "/catalogue/fusion"]) {
      const found = wayfinding(path, ["admin"]);
      const href = found?.kind === "back" ? backTo(found, new URLSearchParams("q=tv&categorie=cat_1")) : null;
      expect(href, path).toBe("/catalogue/produits");
    }
  });

  it("knows a list by what its address says, whatever the order and the choices left empty", () => {
    const address = (query: string) => listAddress("/assistance/dossiers", new URLSearchParams(query));
    expect(address("")).toBe("/assistance/dossiers");
    expect(address("etat=&objet=")).toBe("/assistance/dossiers");
    expect(address("objet=other&etat=open")).toBe(address("etat=open&objet=other"));
    expect(address("etat=open")).not.toBe(address("etat=resolved"));
  });

  it("leads back from a short list's page to the list, unless it's the only one the roles read", () => {
    expect(way("/reglages/ia/indexation")).toBe("← Technique /reglages/ia");
    expect(way("/reglages/ia/budget", ["finance"])).toBe("← Technique /reglages/ia");
    expect(way("/catalogue/recherches-sans-resultat")).toBe("← Recherches /catalogue/recherche");
    // Support's only page of Catalogue stands alone in its area.
    expect(way("/catalogue/recherches-sans-resultat", ["support"])).toBeNull();
  });

  it("says nothing on an area's only page, a page the roles can't read, or outside the areas", () => {
    expect(way("/a-traiter")).toBeNull();
    expect(way("/catalogue/produits", ["support"])).toBeNull();
    expect(way("/reglages/equipe", ["finance"])).toBeNull();
    expect(way("/connexion")).toBeNull();
  });
});

describe("the addresses Studio had before", () => {
  /** Every address of the Studio of PR #289, its dynamic segments filled in, and where it leads. */
  const BEFORE: Readonly<Record<string, string>> = {
    "/": "/a-traiter",
    "/demandes": "/assistance/signalements/demandes",
    "/demandes/x": "/assistance/signalements/demandes/x",
    "/geographie": "/reglages/localites",
    "/geographie/historique": "/reglages/localites/historique",
    "/litiges": "/assistance/comptes",
    "/litiges/avis": "/assistance/signalements/avis",
    "/litiges/avis/x": "/assistance/signalements/avis/x",
    "/litiges/comptes/x": "/assistance/comptes/x",
    "/litiges/comptes/x/recuperation": "/assistance/comptes/x/recuperation",
    "/litiges/comptes/x/suppression": "/assistance/comptes/x/suppression",
    "/litiges/dossiers": "/assistance/dossiers",
    "/litiges/dossiers/x": "/assistance/dossiers/x",
    "/litiges/messages": "/assistance/signalements/messages",
    "/litiges/messages/x": "/assistance/signalements/messages/x",
    "/marches/catalogue-et-demande": "/catalogue/demande",
    "/marches/recherches-sans-resultat": "/catalogue/recherches-sans-resultat",
    "/marches/usage-ia": "/reglages/ia/usage",
    "/parametres": "/reglages",
    "/parametres/droits": "/reglages/equipe",
    "/parametres/ia/budget": "/reglages/ia/budget",
    "/parametres/ia/modeles": "/reglages/ia/modeles",
    "/parametres/interrupteurs": "/reglages/fonctions",
    "/parametres/interrupteurs/historique": "/reglages/fonctions/historique",
  };

  /** Next's reading of a rule: `:path*` is zero segments or more. */
  const leads = (address: string) => {
    for (const { source, destination, has } of OLD_ADDRESSES) {
      if (has !== undefined) continue; // Only with a query, which no address here has.
      const base = source.replace("/:path*", "");
      if (address === base) return destination.replace("/:path*", "");
      if (source.endsWith("/:path*") && address.startsWith(`${base}/`)) {
        return destination.replace(":path*", address.slice(base.length + 1));
      }
    }
    return null;
  };

  it("each lead to a page Studio has, and none is still a page", () => {
    const pages = studioAddresses();
    for (const [before, after] of Object.entries(BEFORE)) {
      expect(leads(before), before).toBe(after);
      expect(pages, before).toContain(after);
      expect(pages, before).not.toContain(before);
    }
  });
});
