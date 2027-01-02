// Founder Studio's areas and their pages (studio §3.1; docs/plans/studio-redesign.md, section 3): what
// the menu lists, the pages above a list's title, and where a page below one leads back to. Every
// page names the operations it reads, and shows only to a role that may call one of them
// (src/roles.ts; studio §3.1); while the roles aren't known, every page shows and its own answer
// decides (T6). An address belongs to one page, so a record keeps its place in the menu.
// Four pages hold pages of their own. "Signalements" is a list for each type of report, and "Activité du
// marché" the lists of what goes on in the shops: each opens on the first the roles can read. "Recherches"
// and "Technique" open on a short list of theirs, or on the only one the roles can read.
import { allows, type StudioOperation, type StudioRole } from "./roles.ts";
import type { StringKey } from "./strings.ts";

export type AreaKey = "work" | "catalog" | "shops" | "assistance" | "finance" | "settings";

interface Page {
  readonly key: string;
  readonly href: string;
  readonly label: StringKey;
}

/** A page that reads one list of its own. */
export interface Leaf extends Page {
  /** The operation it reads: a role that may call it sees the page. */
  readonly operation: StudioOperation;
  /** What it holds, in a short list's words. */
  readonly about?: StringKey;
  /** What its list's address says that its records' addresses carry too, for the way back to find it
   * as it was: the choices made and the page (studio §3.3). */
  readonly keeps?: readonly string[];
  /** Its pages that aren't opened from a line of the list, whose addresses speak for themselves: their
   * way back opens the list as it starts. */
  readonly apart?: readonly string[];
  /** What a record of its list is called, when a record has pages of its own (`<list>/<id>/…`): their
   * way back opens the record, not the list. */
  readonly record?: StringKey;
  /** The addresses under it, when they aren't all below its own. */
  readonly under?: readonly string[];
}

/** A page that holds others: `list`, its own page lists them; `first`, it is the first of them. */
export interface Group extends Page {
  readonly opens: "list" | "first";
  readonly pages: readonly Leaf[];
}

export type AreaPage = Leaf | Group;

export interface Area {
  readonly key: AreaKey;
  readonly name: StringKey;
  /** Its own address, which opens the first of its pages. */
  readonly href: string;
  readonly pages: readonly AreaPage[];
}

const isGroup = (page: AreaPage): page is Group => "pages" in page;

const WORK: Leaf = {
  key: "work",
  href: "/a-traiter",
  label: "nav.work",
  operation: "getStudioOverview",
};

/** Catalogue → Recherches: what buyers look for, in their words. */
export const SEARCH_PAGES: Group = {
  key: "search",
  href: "/catalogue/recherche",
  label: "nav.search",
  opens: "list",
  pages: [
    {
      key: "vocabulary",
      href: "/catalogue/vocabulaire",
      label: "nav.vocabulary",
      about: "nav.about.vocabulary",
      operation: "listStudioVocabulary",
      keeps: ["recherche", "type", "curseur"],
      apart: ["/catalogue/vocabulaire/nouveau"],
      record: "nav.word",
    },
    {
      key: "unmet",
      href: "/catalogue/recherches-sans-resultat",
      label: "nav.unmet",
      about: "nav.about.unmet",
      operation: "listStudioUnmetSearches",
    },
    {
      key: "measures",
      href: "/catalogue/demande",
      label: "nav.measures",
      about: "nav.about.measures",
      operation: "getStudioCatalogMeasures",
    },
  ],
};

/** Assistance → Signalements: one list per type of report. */
export const REPORT_PAGES: Group = {
  key: "reports",
  href: "/assistance/signalements",
  label: "nav.reports",
  opens: "first",
  pages: [
    {
      key: "requests",
      href: "/assistance/signalements/demandes",
      label: "nav.reported.requests",
      keeps: ["etat", "zone", "curseur"],
      operation: "listStudioIntentReports",
    },
    {
      key: "reviews",
      href: "/assistance/signalements/avis",
      label: "nav.reported.reviews",
      keeps: ["etat", "boutique", "curseur"],
      operation: "listStudioReviewReports",
    },
    {
      key: "messages",
      href: "/assistance/signalements/messages",
      label: "nav.reported.messages",
      keeps: ["etat", "curseur"],
      operation: "listStudioMessageReports",
    },
    {
      key: "details",
      href: "/assistance/signalements/details",
      label: "nav.reported.details",
      keeps: ["etat", "curseur"],
      operation: "listStudioDetailsReports",
    },
    {
      key: "buyingPlans",
      href: "/assistance/signalements/plans-achat",
      label: "nav.reported.plans",
      keeps: ["etat", "curseur"],
      operation: "listStudioBuyingPlanReports",
    },
  ],
};

/** Assistance → Activité du marché (studio §8.5): the day's prices to check, the price drops held from a shop's
 * followers, the shops' Plans d'offre, which finance reads too, and the buyers' Plans d'achat. */
export const MARKET_PAGES: Group = {
  key: "market",
  href: "/assistance/marche",
  label: "nav.market",
  opens: "first",
  pages: [
    {
      key: "priceChecks",
      href: "/assistance/marche/prix-du-jour",
      label: "nav.priceChecks",
      keeps: ["etat", "curseur"],
      operation: "listStudioPriceChecks",
    },
    {
      key: "priceDrops",
      href: "/assistance/marche/baisses-de-prix",
      label: "nav.priceDrops",
      keeps: ["curseur"],
      operation: "listStudioPriceDrops",
    },
    {
      key: "plans",
      href: "/assistance/marche/plans-offre",
      label: "nav.plans",
      keeps: ["etat", "curseur"],
      operation: "listStudioCampaigns",
    },
    {
      key: "buyingPlans",
      href: "/assistance/marche/plans-achat",
      label: "nav.buyingPlans",
      keeps: ["etat", "curseur"],
      operation: "listStudioBuyingPlans",
    },
  ],
};

/** Réglages → Technique (ADR-073): the pages about what Mon Bro does by itself, the AI and the search by meaning, which daily
 * work never needs. */
export const AI_PAGES: Group = {
  key: "ai",
  href: "/reglages/ia",
  label: "nav.ai",
  opens: "list",
  pages: [
    {
      key: "service",
      href: "/reglages/ia/service",
      label: "nav.service",
      about: "nav.about.service",
      operation: "getStudioServiceHealth",
    },
    {
      key: "aiBudget",
      href: "/reglages/ia/budget",
      label: "nav.aiBudget",
      about: "nav.about.aiBudget",
      operation: "getStudioAiBudget",
    },
    {
      key: "aiUsage",
      href: "/reglages/ia/usage",
      label: "nav.aiUsage",
      about: "nav.about.aiUsage",
      operation: "getStudioAiUsage",
    },
    {
      key: "indexing",
      href: "/reglages/ia/indexation",
      label: "nav.indexing",
      about: "nav.about.indexing",
      operation: "listStudioIndexingJobs",
      keeps: ["etat", "curseur"],
    },
    {
      key: "aiModels",
      href: "/reglages/ia/modeles",
      label: "nav.aiModels",
      about: "nav.about.aiModels",
      operation: "getStudioAiModels",
    },
  ],
};

export const AREAS: readonly Area[] = [
  { key: "work", name: "nav.work", href: "/a-traiter", pages: [WORK] },
  {
    key: "catalog",
    name: "nav.catalog",
    href: "/catalogue",
    pages: [
      {
        key: "proposals",
        href: "/catalogue",
        label: "nav.proposals",
        operation: "listStudioCatalogSubmissions",
        keeps: ["statut", "source", "curseur"],
        // A shop's proposal is /catalogue/<id> (PROPOSAL, below).
        under: ["/catalogue/suggestions"],
      },
      {
        key: "products",
        href: "/catalogue/produits",
        label: "nav.products",
        operation: "listStudioCatalog",
        keeps: ["q", "categorie", "statut", "curseur"],
        apart: ["/catalogue/produits/nouveau", "/catalogue/fusion"],
        under: ["/catalogue/produits", "/catalogue/fusion"],
        record: "nav.product",
      },
      {
        key: "schemas",
        href: "/catalogue/schemas",
        label: "nav.schemas",
        operation: "listStudioCategories",
        apart: ["/catalogue/schemas/nouvelle"],
        record: "nav.category",
      },
      {
        key: "types",
        href: "/catalogue/types",
        label: "nav.types",
        operation: "listStudioShopTypes",
        apart: ["/catalogue/types/nouveau"],
        record: "nav.shopType",
      },
      SEARCH_PAGES,
    ],
  },
  {
    key: "shops",
    name: "nav.shops",
    href: "/boutiques",
    pages: [
      {
        key: "shops",
        href: "/boutiques",
        label: "nav.shops",
        operation: "listStudioShops",
        keeps: ["q", "statut", "zone", "curseur"],
        record: "nav.shop",
      },
      // The addresses a shop adds once its file is sent, each checked by itself (FQ146).
      {
        key: "branches",
        href: "/boutiques/adresses",
        label: "nav.branches",
        operation: "listStudioBranchChecks",
        keeps: ["statut", "curseur"],
      },
    ],
  },
  {
    key: "assistance",
    name: "nav.assistance",
    href: "/assistance",
    pages: [
      {
        key: "cases",
        href: "/assistance/dossiers",
        label: "nav.cases",
        operation: "listStudioSupportCases",
        keeps: ["etat", "objet", "curseur"],
        record: "nav.case",
      },
      REPORT_PAGES,
      {
        key: "accounts",
        href: "/assistance/comptes",
        label: "nav.accounts",
        operation: "searchStudioAccounts",
        record: "nav.account",
      },
      MARKET_PAGES,
    ],
  },
  {
    key: "finance",
    name: "nav.finance",
    href: "/finances",
    pages: [
      {
        key: "payments",
        href: "/finances/paiements",
        label: "nav.payments",
        operation: "listStudioPaymentsToCheck",
        keeps: ["curseur"],
      },
      {
        key: "refunds",
        href: "/finances/remboursements",
        label: "nav.refunds",
        operation: "listStudioRefunds",
        keeps: ["etat", "curseur"],
      },
      {
        key: "payouts",
        href: "/finances/versements",
        label: "nav.payouts",
        operation: "listStudioPayouts",
        keeps: ["etat", "curseur"],
        apart: ["/finances/versements/envoi", "/finances/versements/bloques"],
        record: "nav.payout",
      },
      {
        key: "statements",
        href: "/finances/releves",
        label: "nav.statements",
        operation: "listStudioStatements",
        keeps: ["curseur"],
      },
      {
        key: "differences",
        href: "/finances/differences",
        label: "nav.differences",
        operation: "listStudioDifferences",
        keeps: ["etat", "curseur"],
        record: "nav.difference",
      },
    ],
  },
  {
    key: "settings",
    name: "nav.settings",
    href: "/reglages",
    pages: [
      { key: "geography", href: "/reglages/localites", label: "nav.geography", operation: "listStudioLocalities" },
      { key: "team", href: "/reglages/equipe", label: "nav.team", operation: "listStudioStaff" },
      { key: "switches", href: "/reglages/fonctions", label: "nav.switches", operation: "listFeatureSwitches" },
      AI_PAGES,
    ],
  },
];

/** An area by its key. */
export function areaOf(key: AreaKey): Area {
  const found = AREAS.find((area) => area.key === key);
  if (found === undefined) throw new Error(`Studio has no area ${key}`);
  return found;
}

type Roles = readonly StudioRole[] | null;

const reads = (roles: Roles, page: Leaf) => roles === null || allows(roles, page.operation);

/** The pages a group holds that the roles can read: every one while they aren't known. */
export function groupPages(group: Group, roles: Roles): readonly Leaf[] {
  return group.pages.filter((page) => reads(roles, page));
}

/** Where a page opens for these roles; null when they can't read it. */
function opensAt(page: AreaPage, roles: Roles): string | null {
  if (!isGroup(page)) return reads(roles, page) ? page.href : null;
  const [first, ...others] = groupPages(page, roles);
  if (first === undefined) return null;
  return page.opens === "list" && others.length > 0 ? page.href : first.href;
}

export interface OpenPage {
  readonly key: string;
  readonly label: StringKey;
  readonly href: string;
}

/** An area's pages for these roles, each with where it opens. */
export function areaPages(area: Area, roles: Roles): readonly OpenPage[] {
  return area.pages.flatMap((page) => {
    const href = opensAt(page, roles);
    return href === null ? [] : [{ key: page.key, label: page.label, href }];
  });
}

/** Where an area opens: the first of its pages these roles can read, or null when they read none. */
export function areaHref(area: Area, roles: Roles): string | null {
  return areaPages(area, roles)[0]?.href ?? null;
}

/** True when `path` is `prefix` or below it. */
const within = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** True when an address belongs to a page: its own, or one below it. */
const holds = (page: Leaf, path: string) =>
  path === page.href || (page.under ?? [page.href]).some((prefix) => within(path, prefix));

/** A shop's proposal, /catalogue/<id>: the one address of the catalog that isn't under a named page. */
const PROPOSAL = /^\/catalogue\/[^/]+$/u;

export interface Place {
  readonly area: Area;
  readonly page: AreaPage;
  /** The page of a group the address belongs to; null on a group's own page and outside groups. */
  readonly leaf: Leaf | null;
}

/** Where a page of an area holds an address, by itself or by one of its own pages. */
function placeIn(area: Area, page: AreaPage, path: string): Place | null {
  if (!isGroup(page)) return holds(page, path) ? { area, page, leaf: null } : null;
  if (path === page.href) return { area, page, leaf: null };
  const leaf = page.pages.find((member) => holds(member, path));
  return leaf === undefined ? null : { area, page, leaf };
}

/** The area and the page an address belongs to; null for an area's own address and for none. */
export function placeOf(path: string): Place | null {
  for (const area of AREAS) {
    const [first, ...others] = area.pages.flatMap((page) => placeIn(area, page, path) ?? []);
    // A page's own address may stand under another's (/boutiques/adresses, among the shops): the nearest.
    if (first !== undefined) {
      return others.reduce((near, one) => (one.page.href.length > near.page.href.length ? one : near), first);
    }
  }
  if (!PROPOSAL.test(path)) return null;
  const catalog = areaOf("catalog");
  const proposals = catalog.pages.find((page) => page.key === "proposals");
  return proposals === undefined ? null : { area: catalog, page: proposals, leaf: null };
}

/** The area an address belongs to, its own address included. */
export function areaAt(path: string): Area | null {
  return placeOf(path)?.area ?? AREAS.find((area) => area.href === path) ?? null;
}

/** How a page says where it is: the area's pages above a list's title, or the way back from a page
 * below one (studio §3.3: "Direct links open the record with a visible parent/back link"). */
export type Wayfinding =
  | { readonly kind: "pages"; readonly area: Area; readonly pages: readonly OpenPage[]; readonly shown: string }
  | {
      readonly kind: "back";
      readonly href: string;
      readonly label: StringKey;
      /** What the page's own address hands back to the list (`backTo`). */
      readonly keeps: readonly string[];
    };

/** An address as the lists' scroll is kept by: its parameters that say something, in one order (a
 * form sends "" for a choice not made, a link leaves it out). */
export function listAddress(path: string, query: URLSearchParams): string {
  const said = [...query].filter(([, value]) => value !== "").sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return said.length === 0 ? path : `${path}?${new URLSearchParams(said).toString()}`;
}

/** Where a way back leads: the list with the choices and the page the record's address carries. */
export const backTo = (way: { readonly href: string; readonly keeps: readonly string[] }, query: URLSearchParams) =>
  listAddress(way.href, new URLSearchParams([...query].filter(([name]) => way.keeps.includes(name))));

/** What stands above a page's title; null when nothing does: an area with one page, a page these
 * roles can't read (its refusal has its own way back), or an address outside the areas. */
export function wayfinding(path: string, roles: Roles): Wayfinding | null {
  const place = placeOf(path);
  if (place === null) return null;
  const { area, page, leaf } = place;
  const own = leaf ?? page;
  if (opensAt(own, roles) === null) return null;
  if (path !== own.href) {
    const keeps = isGroup(own) || own.apart?.includes(path) === true ? [] : (own.keeps ?? []);
    if (!isGroup(own) && own.record !== undefined) {
      const [id, ...below] = path.slice(own.href.length + 1).split("/");
      if (id !== undefined && below.length > 0) {
        return { kind: "back", href: `${own.href}/${id}`, label: own.record, keeps };
      }
    }
    return { kind: "back", href: own.href, label: own.label, keeps };
  }
  // A short list's page leads back to it, unless it's the only one these roles read: then it stands
  // in the list's place.
  if (own !== page && isGroup(page) && page.opens === "list" && opensAt(page, roles) !== own.href) {
    return { kind: "back", href: page.href, label: page.label, keeps: [] };
  }
  const pages = areaPages(area, roles);
  return pages.length < 2 ? null : { kind: "pages", area, pages, shown: page.key };
}
