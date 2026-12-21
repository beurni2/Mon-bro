// Studio's destinations and their pages (ux §01; handoff 4's part 2 notes, "Place des nouvelles
// pages"; the web lane's plan docs/plans/stage-2a-web-frames.md, part 6.1): the rail keeps ux §01's
// seven destinations, and a destination with several pages gives them as its own navigation, tabs
// above the title (app/(studio)/destination-tabs.tsx). Each page names the operation its page reads,
// and is shown only to the roles that may call it (src/roles.ts; ux §01: "Hide actions outside the
// operator's role"); unknown roles see every page, each page's own answer deciding (T6). An address
// belongs to one destination and one of its pages, so a detail page keeps its place: a job's page in
// Indexation, a merge in Familles et variantes, a buyer's suggestion in Propositions.
import { allows, type StudioOperation, type StudioRole } from "./roles.ts";
import type { StringKey } from "./strings.ts";

export type DestinationKey = "markets" | "catalog" | "support" | "settings";

export interface DestinationPage {
  readonly key: string;
  readonly href: string;
  readonly label: StringKey;
  /** The operation the page reads: a role that may call it sees the page. */
  readonly operation: StudioOperation;
  /** The addresses that belong to it: each, and every address below it. */
  readonly under: readonly string[];
}

export interface Destination {
  readonly key: DestinationKey;
  readonly name: StringKey;
  readonly pages: readonly DestinationPage[];
}

export const DESTINATIONS: readonly Destination[] = [
  {
    key: "markets",
    name: "nav.markets",
    pages: [
      { key: "overview", href: "/", label: "nav.overview", operation: "getStudioOverview", under: [] },
      {
        key: "geography",
        href: "/geographie",
        label: "nav.geography",
        operation: "listStudioLocalities",
        under: ["/geographie"],
      },
      {
        key: "aiUsage",
        href: "/marches/usage-ia",
        label: "nav.aiUsage",
        operation: "getStudioAiUsage",
        under: ["/marches/usage-ia"],
      },
      {
        key: "unmet",
        href: "/marches/recherches-sans-resultat",
        label: "nav.unmet",
        operation: "listStudioUnmetSearches",
        under: ["/marches/recherches-sans-resultat"],
      },
      {
        key: "measures",
        href: "/marches/catalogue-et-demande",
        label: "nav.measures",
        operation: "getStudioCatalogMeasures",
        under: ["/marches/catalogue-et-demande"],
      },
    ],
  },
  {
    key: "catalog",
    name: "nav.catalog",
    pages: [
      // The queue, a buyer's suggestion, and a shop's proposal (/catalogue/<id>, placeOf).
      {
        key: "proposals",
        href: "/catalogue",
        label: "catalog.entries.proposals",
        operation: "listStudioCatalogSubmissions",
        under: ["/catalogue/suggestions"],
      },
      {
        key: "references",
        href: "/catalogue/produits",
        label: "catalog.entries.references",
        operation: "listStudioCatalog",
        under: ["/catalogue/produits", "/catalogue/fusion"],
      },
      {
        key: "schemas",
        href: "/catalogue/schemas",
        label: "catalog.entries.schemasLink",
        operation: "listStudioCategories",
        under: ["/catalogue/schemas"],
      },
      {
        key: "types",
        href: "/catalogue/types",
        label: "catalog.entries.typesLink",
        operation: "listStudioShopTypes",
        under: ["/catalogue/types"],
      },
      {
        key: "photos",
        href: "/catalogue/photos",
        label: "photos.link",
        operation: "listStudioCatalogImages",
        under: ["/catalogue/photos"],
      },
      {
        key: "vocabulary",
        href: "/catalogue/vocabulaire",
        label: "catalog.entries.vocabularyLink",
        operation: "listStudioVocabulary",
        under: ["/catalogue/vocabulaire"],
      },
      {
        key: "indexing",
        href: "/catalogue/indexation",
        label: "catalog.entries.indexingLink",
        operation: "listStudioIndexingJobs",
        under: ["/catalogue/indexation"],
      },
    ],
  },
  {
    key: "support",
    name: "nav.disputes",
    pages: [
      {
        key: "accounts",
        href: "/litiges",
        label: "cases.accounts",
        operation: "searchStudioAccounts",
        under: ["/litiges/comptes"],
      },
      {
        key: "cases",
        href: "/litiges/dossiers",
        label: "cases.cases",
        operation: "listStudioSupportCases",
        under: ["/litiges/dossiers"],
      },
      {
        key: "reviews",
        href: "/litiges/avis",
        label: "cases.reviews",
        operation: "listStudioReviewReports",
        under: ["/litiges/avis"],
      },
      {
        key: "messages",
        href: "/litiges/messages",
        label: "cases.messages",
        operation: "listStudioMessageReports",
        under: ["/litiges/messages"],
      },
    ],
  },
  {
    key: "settings",
    name: "nav.settings",
    pages: [
      {
        key: "switches",
        href: "/parametres/interrupteurs",
        label: "nav.switches",
        operation: "listFeatureSwitches",
        under: ["/parametres/interrupteurs"],
      },
      {
        key: "team",
        href: "/parametres/droits",
        label: "nav.team",
        operation: "listStudioStaff",
        under: ["/parametres/droits"],
      },
      {
        key: "aiModels",
        href: "/parametres/ia/modeles",
        label: "nav.aiModels",
        operation: "getStudioAiModels",
        under: ["/parametres/ia/modeles"],
      },
      {
        key: "aiBudget",
        href: "/parametres/ia/budget",
        label: "nav.aiBudget",
        operation: "getStudioAiBudget",
        under: ["/parametres/ia/budget"],
      },
    ],
  },
];

/** A destination by its key. */
export function destinationOf(key: DestinationKey): Destination {
  const found = DESTINATIONS.find((destination) => destination.key === key);
  if (found === undefined) throw new Error(`Studio has no destination ${key}`);
  return found;
}

/** True when `path` is `prefix` or below it. */
const within = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** A shop's proposal, /catalogue/<id>: the one catalog address not under another page. */
const PROPOSAL = /^\/catalogue\/[^/]+$/u;

/** The destination an address belongs to, and its page; null outside the four with pages. */
export function placeOf(path: string): { readonly destination: Destination; readonly page: DestinationPage } | null {
  for (const destination of DESTINATIONS) {
    for (const page of destination.pages) {
      if (path === page.href || page.under.some((prefix) => within(path, prefix))) return { destination, page };
    }
  }
  if (PROPOSAL.test(path)) {
    const catalog = destinationOf("catalog");
    const proposals = catalog.pages.find((page) => page.key === "proposals");
    if (proposals !== undefined) return { destination: catalog, page: proposals };
  }
  return null;
}

/** The pages of a destination the viewer may read: every page for unknown roles (null). */
export function pagesFor(destination: Destination, roles: readonly StudioRole[] | null): readonly DestinationPage[] {
  return destination.pages.filter((page) => roles === null || allows(roles, page.operation));
}

/** Where Paramètres opens: the first of its pages the viewer may read, in the tabs' order (S14's
 * switches; Budget IA for finance), or null when the viewer reads none of them, so the rail shows no
 * Paramètres. Unknown roles open the switches, whose page answers for its own roles (T6). */
export function settingsPage(roles: readonly StudioRole[] | null): string | null {
  return pagesFor(destinationOf("settings"), roles)[0]?.href ?? null;
}

/** Every page of every destination, for the page selector's server answer: only these addresses. */
export function isPageAddress(path: string): boolean {
  return DESTINATIONS.some((destination) => destination.pages.some((page) => page.href === path));
}
