export interface OldAddress {
  readonly source: string;
  readonly destination: string;
  /** Only with this in the query. */
  readonly has?: { readonly type: "query"; readonly key: string }[];
}

// Where each address Studio had before its redesign leads now (studio §3.3: "map actual existing
// routes to canonical destinations using redirects that retain supported identifiers and query
// parameters"; docs/plans/studio-redesign-map.md). Next applies them before anything else and keeps
// the query (next.config.ts). Temporary, so a browser never remembers one that changes; the page
// checks the session and the roles as always (T6).
export const OLD_ADDRESSES: readonly OldAddress[] = [
  { source: "/", destination: "/a-traiter" },
  { source: "/geographie/:path*", destination: "/reglages/localites/:path*" },
  { source: "/demandes/:path*", destination: "/assistance/signalements/demandes/:path*" },
  { source: "/litiges", destination: "/assistance/comptes" },
  { source: "/litiges/comptes/:path*", destination: "/assistance/comptes/:path*" },
  { source: "/litiges/dossiers/:path*", destination: "/assistance/dossiers/:path*" },
  { source: "/litiges/avis/:path*", destination: "/assistance/signalements/avis/:path*" },
  { source: "/litiges/messages/:path*", destination: "/assistance/signalements/messages/:path*" },
  { source: "/marches/usage-ia", destination: "/reglages/ia/usage" },
  { source: "/marches/recherches-sans-resultat", destination: "/catalogue/recherches-sans-resultat" },
  { source: "/marches/catalogue-et-demande", destination: "/catalogue/demande" },
  { source: "/parametres", destination: "/reglages" },
  // A merchant's search for a new switch, which has its own page now.
  {
    source: "/parametres/interrupteurs",
    has: [{ type: "query", key: "commerce" }],
    destination: "/reglages/fonctions/nouveau",
  },
  { source: "/parametres/interrupteurs/:path*", destination: "/reglages/fonctions/:path*" },
  { source: "/parametres/droits", destination: "/reglages/equipe" },
  { source: "/parametres/ia/:path*", destination: "/reglages/ia/:path*" },
  // A product's photo is on the product's own page (ADR-082).
  { source: "/catalogue/photos/:path*", destination: "/catalogue/produits" },
  // Indexing joined the technical pages (ADR-073).
  { source: "/catalogue/indexation/:path*", destination: "/reglages/ia/indexation/:path*" },
];
