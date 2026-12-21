// Studio's destinations and their pages (src/destinations.ts; the web lane's plan
// docs/plans/stage-2a-web-frames.md, part 6.1): each address belongs to one destination and one of its
// pages, so a detail page keeps its place, and each page is shown only to the roles that may read it.
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  DESTINATIONS,
  destinationOf,
  isPageAddress,
  pagesFor,
  placeOf,
  settingsPage,
  type DestinationKey,
} from "./destinations.ts";
import type { StudioRole } from "./roles.ts";
import { t } from "./strings.ts";

const place = (path: string) => {
  const found = placeOf(path);
  return found === null ? null : `${found.destination.key}/${found.page.key}`;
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
  "/": "markets/overview",
  "/boutiques": null,
  "/boutiques/x": null,
  "/catalogue": "catalog/proposals",
  "/catalogue/fusion": "catalog/references",
  "/catalogue/indexation": "catalog/indexing",
  "/catalogue/indexation/x": "catalog/indexing",
  "/catalogue/photos": "catalog/photos",
  "/catalogue/photos/nouvelle": "catalog/photos",
  "/catalogue/photos/x": "catalog/photos",
  "/catalogue/photos/x/retirer": "catalog/photos",
  "/catalogue/produits": "catalog/references",
  "/catalogue/produits/nouvelle-famille": "catalog/references",
  "/catalogue/produits/nouvelle-variante": "catalog/references",
  "/catalogue/produits/x": "catalog/references",
  "/catalogue/produits/x/archiver": "catalog/references",
  "/catalogue/schemas": "catalog/schemas",
  "/catalogue/schemas/nouvelle": "catalog/schemas",
  "/catalogue/schemas/x": "catalog/schemas",
  "/catalogue/schemas/x/brouillon": "catalog/schemas",
  "/catalogue/suggestions/x": "catalog/proposals",
  "/catalogue/types": "catalog/types",
  "/catalogue/types/nouveau": "catalog/types",
  "/catalogue/vocabulaire": "catalog/vocabulary",
  "/catalogue/vocabulaire/nouveau": "catalog/vocabulary",
  "/catalogue/vocabulaire/x": "catalog/vocabulary",
  "/catalogue/vocabulaire/x/modifier": "catalog/vocabulary",
  "/catalogue/x": "catalog/proposals",
  "/demandes": null,
  "/demandes/x": null,
  "/geographie": "markets/geography",
  "/geographie/historique": "markets/geography",
  "/litiges": "support/accounts",
  "/litiges/avis": "support/reviews",
  "/litiges/avis/x": "support/reviews",
  "/litiges/comptes/x": "support/accounts",
  "/litiges/comptes/x/recuperation": "support/accounts",
  "/litiges/comptes/x/suppression": "support/accounts",
  "/litiges/dossiers": "support/cases",
  "/litiges/dossiers/x": "support/cases",
  "/litiges/messages": "support/messages",
  "/litiges/messages/x": "support/messages",
  "/marches/catalogue-et-demande": "markets/measures",
  "/marches/recherches-sans-resultat": "markets/unmet",
  "/marches/usage-ia": "markets/aiUsage",
  // Paramètres' own address only redirects to its first page.
  "/parametres": null,
  "/parametres/droits": "settings/team",
  "/parametres/ia/budget": "settings/aiBudget",
  "/parametres/ia/modeles": "settings/aiModels",
  "/parametres/interrupteurs": "settings/switches",
  "/parametres/interrupteurs/historique": "settings/switches",
};

describe("Studio's destinations", () => {
  it("lists each destination's pages in the frames' order, with Studio's words", () => {
    const names = (key: DestinationKey) => destinationOf(key).pages.map((page) => t(page.label));
    expect(names("markets")).toEqual([
      "Vue d’ensemble",
      "Géographie",
      "Usage IA",
      "Recherches sans résultat",
      "Catalogue et demande",
    ]);
    expect(names("catalog")).toEqual([
      "Propositions",
      "Familles et variantes",
      "Schémas de catégorie",
      "Types de boutique",
      "Photothèque",
      "Vocabulaire",
      "Indexation",
    ]);
    expect(names("support")).toEqual(["Comptes acheteurs", "Dossiers", "Avis signalés", "Messages signalés"]);
    expect(names("settings")).toEqual(["Interrupteurs", "Accès de l’équipe", "Modèles et consignes", "Budget IA"]);
  });

  it("names its pages 'Rubriques de <destination>'", () => {
    expect(t("nav.pages", { destination: t(destinationOf("support").name) })).toBe("Rubriques de Litiges");
  });

  it("places every page Studio has, each page's own address on itself", () => {
    expect(studioAddresses()).toEqual(Object.keys(PLACES).sort());
    for (const [address, expected] of Object.entries(PLACES)) expect(place(address), address).toBe(expected);
    const hrefs = DESTINATIONS.flatMap((destination) => destination.pages.map((page) => page.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const destination of DESTINATIONS) {
      for (const page of destination.pages) expect(place(page.href)).toBe(`${destination.key}/${page.key}`);
    }
  });

  it("places no near address", () => {
    for (const address of ["/catalogues", "/litigesx", "/parametresx", "/marches", "/catalogue/x/y/z", "/connexion"]) {
      expect(place(address), address).toBeNull();
    }
  });

  it("shows each page only to the roles that may read it, and all to unknown roles", () => {
    const keys = (key: DestinationKey, roles: readonly StudioRole[] | null) =>
      pagesFor(destinationOf(key), roles).map((page) => page.key);
    expect(keys("markets", ["admin"])).toEqual(["overview", "geography", "aiUsage", "unmet", "measures"]);
    expect(keys("markets", ["support"])).toEqual(["overview", "geography", "unmet"]);
    expect(keys("markets", ["finance"])).toEqual(["overview", "aiUsage"]);
    expect(keys("markets", null)).toEqual(["overview", "geography", "aiUsage", "unmet", "measures"]);
    expect(keys("catalog", ["admin"])).toEqual([
      "proposals",
      "references",
      "schemas",
      "types",
      "photos",
      "vocabulary",
      "indexing",
    ]);
    expect(keys("catalog", ["support"])).toEqual([]);
    expect(keys("catalog", ["finance"])).toEqual([]);
    expect(keys("support", ["support"])).toEqual(["accounts", "cases", "reviews", "messages"]);
    expect(keys("support", ["finance"])).toEqual([]);
    expect(keys("settings", ["admin"])).toEqual(["switches", "team", "aiModels", "aiBudget"]);
    expect(keys("settings", ["finance"])).toEqual(["aiBudget"]);
    expect(keys("settings", ["support"])).toEqual([]);
  });

  it("opens Paramètres on the first of its pages the viewer may read, or none", () => {
    expect(settingsPage(["admin"])).toBe("/parametres/interrupteurs");
    expect(settingsPage(["admin", "finance"])).toBe("/parametres/interrupteurs");
    expect(settingsPage(["finance"])).toBe("/parametres/ia/budget");
    expect(settingsPage(["finance", "support"])).toBe("/parametres/ia/budget");
    expect(settingsPage(["support"])).toBeNull();
    expect(settingsPage(null)).toBe("/parametres/interrupteurs");
  });

  it("answers the page selector only with a page's own address", () => {
    expect(isPageAddress("/catalogue/indexation")).toBe(true);
    expect(isPageAddress("/")).toBe(true);
    expect(isPageAddress("/catalogue/indexation/job-1")).toBe(false);
    expect(isPageAddress("https://example.com/")).toBe(false);
    expect(isPageAddress("//example.com/catalogue")).toBe(false);
    expect(isPageAddress("/boutiques")).toBe(false);
  });
});
