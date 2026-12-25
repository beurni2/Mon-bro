// The Lab's list (src/lab/states.json, which `lab:states` prints for the `app` workflow) and what
// it renders (src/lab/registry.tsx) stay in step, within the workflow's rules (journal 0.2).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { crc32 } from "node:zlib";

import { REGISTRY, STATES } from "../src/lab/registry.tsx";

const repo = join(__dirname, "../../..");
/** The workflow's own cap (tools/ci/app_steps.py `MAX_STATES`; docs/LIMITATIONS.md says where it
 * comes from): read from there, so the two can't drift apart. */
const MAX_STATES = Number(
  /^MAX_STATES = (\d+)$/mu.exec(readFileSync(join(repo, "tools/ci/app_steps.py"), "utf8"))?.[1] ?? Number.NaN,
);

test("every listed state renders, and every rendered state is listed", () => {
  expect(Object.keys(REGISTRY).sort()).toEqual(STATES.map((s) => s.id).sort());
});

test("ids, references and count are ones the app workflow accepts", () => {
  expect(STATES.length).toBeGreaterThan(0);
  expect(MAX_STATES).toBeGreaterThan(0);
  expect(STATES.length).toBeLessThanOrEqual(MAX_STATES);
  const seen = new Set<string>();
  for (const { id, reference } of STATES) {
    expect(id).toMatch(/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/);
    expect(seen.has(id.toLowerCase())).toBe(false);
    seen.add(id.toLowerCase());
    if (reference !== undefined) {
      expect(reference).toMatch(/^design\/reference\/[A-Za-z0-9 ._/-]+\.(png|jpe?g)$/);
      expect(existsSync(join(repo, reference))).toBe(true);
    }
  }
});

/** Whether a picture is whole: a PNG's every part as its own check says, to the last; a JPEG from its first mark to
 * its last. The `app` workflow opens each one beside its screenshot, but a change to the frames alone doesn't start
 * it (ADR-075). */
function whole(bytes: Buffer): boolean {
  if (bytes.readUInt16BE(0) === 0xffd8) return bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
  if (bytes.toString("latin1", 1, 4) !== "PNG") return false;
  for (let at = 8; at + 12 <= bytes.length;) {
    const end = at + 8 + bytes.readUInt32BE(at);
    if (end + 4 > bytes.length || crc32(bytes.subarray(at + 4, end)) !== bytes.readUInt32BE(end)) return false;
    if (bytes.toString("latin1", at + 4, at + 8) === "IEND") return end + 4 === bytes.length;
    at = end + 4;
  }
  return false;
}

test("every frame a state sits beside opens: none is cut short or damaged", () => {
  const frames = new Set(STATES.flatMap(({ reference }) => (reference === undefined ? [] : [reference])));
  expect(frames.size).toBeGreaterThan(100);
  expect([...frames].filter((frame) => !whole(readFileSync(join(repo, frame))))).toEqual([]);
  // One byte changed, or the end missing, is seen.
  const [first = ""] = frames;
  const bytes = readFileSync(join(repo, first));
  const damaged = Buffer.from(bytes);
  damaged.writeUInt8(bytes.readUInt8(200) ^ 1, 200);
  expect([whole(bytes), whole(damaged), whole(bytes.subarray(0, -20))]).toEqual([true, false, false]);
});

test("the states rebuilt from handoff 2's frames each sit beside their own frame (app/st1-frames)", () => {
  const rebuilt = [
    "B01-invite-de-retour",
    "B02-numero-hors-ligne",
    "B02-numero-trop-d-essais",
    "B02-code-indisponible",
    "B02-verification-interrompue-sans-lien",
    "B08-aucune-recherche",
    "B15-aucun-plan-dans-tes-zones",
    "B15-aucun-plan-d-achat",
    "M04-rien-a-traiter",
    "M05-aucune-demande",
    "M06-aucune-offre",
    "M16-aucune-vente",
  ];
  for (const id of rebuilt) {
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${id}.png`);
  }
});

test("M07's and M11's states each sit beside their own frame (app/st1-pro-catalog-stock; handoff 4's part 6, app/st2a-frames-pro-stock)", () => {
  const framed: [string, string][] = [
    ["M07-recherche", "M07-recherche"],
    ["M07-recherche-bas", "M07-recherche"],
    ["M07-aucun-resultat", "M07-aucun-resultat"],
    ["M07-produit-propose", "M07-produit-propose"],
    ["M07-produit-propose-bas", "M07-produit-propose"],
    ["M07-en-revue", "M07-en-revue"],
    ["M11-aucun-article", "M11-aucun-article"],
    ["M11-stock", "M11-stock"],
    ["M11-stock-manquant", "M11-stock-manquant"],
    ["M11-historique", "M11-historique"],
    ["M11-historique-bas", "M11-historique"],
    ["M11-hors-connexion", "M11-hors-connexion"],
    ["M11-hors-connexion-bas", "M11-hors-connexion"],
    ["M11-historique-manquant", "M11-historique-manquant"],
    ["M11-historique-manquant-bas", "M11-historique-manquant"],
    ["M11-comptage", "M11-comptage"],
    ["M11-reference-fusionnee", "M11-reference-fusionnee"],
    ["M11-ecart", "M11-ecart"],
    ["M11-allocation-refusee", "M11-allocation-refusee"],
  ];
  for (const [id, frame] of framed)
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${frame}.png`);
});

test("Mes produits' states each sit beside their own frame of handoff 3 (app/st2-mes-produits)", () => {
  const framed: [string, string][] = [
    ["M07-mes-produits", "M07-mes-produits"],
    ["M07-mes-produits-bas", "M07-mes-produits"],
    ["M07-aucun-produit", "M07-aucun-produit"],
    ["M07-type-de-boutique", "M07-type-de-boutique"],
    ["M07-recherche", "M07-recherche"],
    ["M07-recherche-bas", "M07-recherche"],
    ["M07-aucun-resultat", "M07-aucun-resultat"],
    ["M07-variante-et-etat", "M07-variante-et-etat"],
    ["M07-verifier-la-selection", "M07-verifier-la-selection"],
    ["M07-enregistrement-a-reprendre", "M07-enregistrement-a-reprendre"],
    ["M07-produits-enregistres", "M07-produits-enregistres"],
    ["M07-mettre-en-pause", "M07-mettre-en-pause"],
    ["M07-mettre-en-pause-bas", "M07-mettre-en-pause"],
  ];
  for (const [id, frame] of framed)
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${frame}.png`);
  // The offline list: no frame.
  expect(STATES.find((s) => s.id === "M07-mes-produits-hors-connexion")?.reference).toBeUndefined();
});

test("M07's proposals and withdrawal sit beside handoff 4's part 6 F24 to F28; the brands and the product already registered beside its references R04 to R06 (app/st2a-frames-pro-products)", () => {
  const screens = "design/reference/screens";
  const references = "design/reference/claude-design/handoff-4/part-6/png/references";
  const framed: [string, string][] = [
    ["M07-ma-proposition", `${screens}/M07-ma-proposition.png`],
    ["M07-ma-proposition-bas", `${screens}/M07-ma-proposition.png`],
    ["M07-proposition-non-enregistree", `${screens}/M07-proposition-non-enregistree.png`],
    ["M07-proposition-rejetee", `${screens}/M07-proposition-rejetee.png`],
    ["M07-proposition-retiree", `${screens}/M07-proposition-retiree.png`],
    ["M07-retirer-proposition", `${screens}/M07-retirer-proposition.png`],
    ["M07-recherche-marques", `${references}/R04-M07-recherche-marques.png`],
    ["M07-recherche-marques-erreur", `${references}/R05-M07-recherche-marques-erreur.png`],
    ["M07-variante-deja-enregistree", `${references}/R06-M07-variante-etat-deja-enregistre.png`],
  ];
  for (const [id, file] of framed) expect(STATES.find((s) => s.id === id)?.reference).toBe(file);
});

test("a missing product's proposal sits beside handoff 3's F12 to F15 (app/st2-submissions)", () => {
  const framed: [string, string][] = [
    ["M07-produit-propose", "M07-produit-propose"],
    ["M07-produit-propose-bas", "M07-produit-propose"],
    ["M07-en-revue", "M07-en-revue"],
    ["M07-informations-demandees", "M07-informations-demandees"],
    // Handoff 3's D3: the frame draws the approval, its file keeping this slug.
    ["M07-proposition-refusee", "M07-proposition-refusee"],
  ];
  for (const [id, frame] of framed)
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${frame}.png`);
});

test("B05's states each sit beside their own frame of handoff 3 (app/st2-requests)", () => {
  const framed: [string, string][] = [
    ["B05-resultats", "B05-resultats"],
    ["B05-resultats-bas", "B05-resultats"],
    ["B05-modele-a-preciser", "B05-modele-a-preciser"],
    ["B05-modele-a-preciser-bas", "B05-modele-a-preciser"],
    ["B05-aucun-resultat", "B05-aucun-resultat"],
    ["B05-brouillon-hors-ligne", "B05-brouillon-hors-ligne"],
  ];
  for (const [id, frame] of framed)
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${frame}.png`);
  // A guest's results, the search being read and a search that failed were built from components
  // here; handoff 4's part 3 drew them (app/st2a-frames-buyer, below).
});

test("part 4d's states each sit beside their own frame of handoff 3 (app/st2-requests-suggestions)", () => {
  const framed: [string, string][] = [
    ["B05-aucun-resultat", "B05-aucun-resultat"],
    ["B06-produit-a-suggerer", "B06-produit-a-suggerer"],
    ["B06-produit-a-suggerer-bas", "B06-produit-a-suggerer"],
    ["B06-suggestion-envoyee", "B06-suggestion-envoyee"],
    ["B08-suggestion-en-revue", "B08-suggestion-en-revue"],
    ["B08-informations-demandees", "B08-informations-demandees"],
    ["B08-informations-demandees-bas", "B08-informations-demandees"],
    ["B08-produit-ajoute", "B08-produit-ajoute"],
    ["B08-produit-ajoute-bas", "B08-produit-ajoute"],
  ];
  for (const [id, frame] of framed)
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${frame}.png`);
  // A suggestion in review and one refused were built from components, as were a guest with nothing
  // found and a number said first, until handoff 4's parts 3 and 4 drew them (app/st2a-frames-buyer,
  // app/st2a-frames-suggestions, below).
});

test("B03's states each sit beside their own frame of handoff 1 (app/st1-preferences)", () => {
  for (const id of [
    "B03-nom-et-ville",
    "B03-zones",
    "B03-interets",
    "B03-choix-d-invite-restaures",
    "B03-localite-inactive",
    "B03-aucune-zone",
  ]) {
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${id}.png`);
  }
  // Offline and unavailable were built from the components until handoff 4's part 5 drew them
  // (app/st2a-frames-zones, below).
});

test("Home's and Moi's states each sit beside their own frame (app/st1-home-moi)", () => {
  for (const id of [
    "B04-donnees-anciennes",
    "B29-moi",
    "B29-moi-invite",
    "B29-mes-zones",
    "B29-modifications-non-enregistrees",
    "B29-recuperation-necessaire",
  ]) {
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${id}.png`);
  }
  // The zones open for changes, one archived, a guest's and offline were built from the components
  // until handoff 4's part 5 drew them (app/st2a-frames-zones, below).
});

test("M21's states each sit beside their own frame (app/st1-pro-staff; handoff 4's part 6, app/st2a-frames-pro-team)", () => {
  const framed: [string, string][] = [
    ["M21-seul-membre", "M21-seul-membre"],
    ["M21-inviter", "M21-inviter"],
    ["M21-droits-par-boutique", "M21-droits-par-boutique"],
    ["M21-acces-retire", "M21-acces-retire"],
    ["M21-invitation-recue", "M21-invitation-recue"],
    // Its own frame since handoff 4's part 6 (F07), where it sat beside F11 of handoff 2.
    ["M03-acces-refuse-equipe", "M03-acces-refuse-equipe"],
    ["M21-equipe", "M21-equipe"],
    ["M21-invitation-enregistree", "M21-invitation-enregistree"],
    ["M21-retirer-l-acces", "M21-retirer-l-acces"],
    ["M21-droits-acces-retire", "M21-droits-acces-retire"],
    ["M21-invitation-retiree", "M21-invitation-retiree"],
  ];
  for (const [id, frame] of framed)
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${frame}.png`);
});

test("the counter and the storefront's later states are rebuilt from handoff 4's part 6, each beside its own frame (app/st2a-frames-pro-team)", () => {
  for (const id of [
    "M17-comptoir",
    "M17-retrait-remise-confirmee",
    "M17-retrait-montant-modifie",
    "M17-retrait-remise-suspendue",
    "M17-retrait-trop-d-essais",
    "M17-retrait-introuvable",
    "M20-aucune-entreprise",
    "M20-entreprise-sur-ce-telephone",
    "M20-fiche-hors-connexion",
    "M20-apercu-restreint",
    "M20-ajouter-une-boutique",
    "M20-invitation-en-attente",
  ])
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, `design/reference/screens/${id}.png`]);
  // The search with no result is one of the part's references, not a frame of its own.
  expect(STATES.find((s) => s.id === "M17-comptoir-aucun-resultat")?.reference).toBe(
    "design/reference/claude-design/handoff-4/part-6/png/references/R07-M17-comptoir-aucun-resultat.png",
  );
});

test("M01's photo refused and documents, M02 while it's sent and M03's drafts and refusals are rebuilt from handoff 4's part 6, each beside its own frame (app/st2a-frames-pro-setup)", () => {
  for (const id of [
    "M01-photo-refusee",
    "M01-pieces-demandees",
    "M01-pieces-demandees-bas",
    "M01-dossier-incomplet-pieces",
    "M02-informations-demandees-envoi",
    "M03-garder-les-brouillons",
    "M03-acces-refuse-demandes",
    "M03-acces-refuse-equipe",
    "M03-acces-refuse-ventes",
  ]) {
    const frame = `design/reference/screens/${id.replace(/-bas$/u, "")}.png`;
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, frame]);
  }
  // The states whose frames came with handoffs 1 and 2 keep them.
  for (const id of [
    "M01-dossier-incomplet",
    "M02-informations-demandees",
    "M03-garder-le-brouillon",
    "M03-acces-refuse",
  ])
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${id}.png`);
});

test("B09's states each sit beside their own frame (app/st2-offers-compare)", () => {
  const framed: [string, string][] = [
    ["B09-comparer", "B09-comparer"],
    ["B09-comparer-trois", "B09-comparer"],
    ["B09-comparer-etats", "B09-comparer"],
    ["B09-a-reconfirmer", "B09-a-reconfirmer"],
    ["B09-offre", "B09-offre"],
    ["B09-offre-bas", "B09-offre"],
    ["B09-alternative", "B09-alternative"],
    ["B09-offre-retiree", "B09-offre-retiree"],
    ["B09-offre-modifiee", "B09-offre-modifiee"],
    ["B09-offre-expiree", "B09-offre-expiree"],
  ];
  for (const [id, frame] of framed)
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${frame}.png`);
  // The sort, the comparison offline, the decline asked, declined and not there were built from
  // components here; handoff 4's part 3 drew them (app/st2a-frames-offers, below).
});

test("B09's and M06's conversations sit beside their frames; their other states were built from components (app/st2-offers-threads)", () => {
  const framed: [string, string][] = [
    ["B09-conversation", "B09-conversation"],
    ["B09-conversation-bas", "B09-conversation"],
    ["B09-conversation-sans-reponse", "B09-conversation-sans-reponse"],
    ["M06-conversation", "M06-conversation"],
    ["M06-conversation-bas", "M06-conversation"],
  ];
  for (const [id, frame] of framed)
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${frame}.png`);
  // B09's closed, hidden, contact, not confirmed and not there, and M06's closed, were built from
  // components here; handoff 4's parts 3 and 6 drew them (app/st2a-frames-conversations,
  // app/st2a-frames-pro-requests, below).
});

test("Accueil's pickup due today and Mes réservations sit beside their frames (app/st2-my-reservations; the history and the list kept offline since app/st2a-frames-pickup)", () => {
  for (const id of ["B04-retrait-du-jour", "B22-mes-reservations"])
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${id}.png`);
});

test("M12's list and release sit beside their frames, and a case, a stock exception, the list kept offline, failed or without the reservation beside handoff 4's part 6 (app/st2-branch-reservations, app/st2a-frames-pro-stock)", () => {
  for (const id of ["M12-liste", "M12-liberee"]) {
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${id}.png`);
    expect(STATES.find((s) => s.id === `${id}-bas`)?.reference).toBe(`design/reference/screens/${id}.png`);
  }
  // Its own frame since handoff 4's part 6 (F08), where it sat beside F11 of handoff 2.
  expect(STATES.find((s) => s.id === "M03-acces-refuse-ventes")?.reference).toBe(
    "design/reference/screens/M03-acces-refuse-ventes.png",
  );
  const later: [string, string][] = [
    ["M12-dossier-et-ecart", "M12-dossier-et-ecart"],
    ["M12-dossier-et-ecart-bas", "M12-dossier-et-ecart"],
    ["M12-dossier-ouvert-bas", "M12-dossier-et-ecart"],
    ["M12-ecart-de-stock-bas", "M12-dossier-et-ecart"],
    ["M12-hors-ligne", "M12-hors-ligne"],
    ["M12-echec", "M12-echec"],
    ["M12-introuvable", "M12-introuvable"],
  ];
  for (const [id, frame] of later)
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${frame}.png`);
});

test("M07's guided search and voice and M06's guided offer are rebuilt from handoff 4's part 1, each beside its own frame (app/st2a-frames-pro)", () => {
  for (const id of [
    "M07-recherche-guidee",
    "M07-consentement",
    "M07-enregistrement",
    "M07-transcription",
    "M07-guidage-indisponible",
    "M06-decrire-l-offre",
    "M06-offre-preremplie",
    "M06-offre-preremplie-bas",
    "M06-explication",
    "M06-guidage-indisponible",
    "M06-guidage-indisponible-bas",
  ]) {
    const frame = `design/reference/screens/${id.replace(/-bas$/u, "")}.png`;
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, frame]);
  }
  // M07's « Ce que Mon Bro a compris » has no frame of its own: built from components, its tag as F03's.
  expect(STATES.find((s) => s.id === "M07-a-confirmer")?.reference).toBeUndefined();
});

test("B05's catalog search and B06's form and suggestion states are rebuilt from handoff 4's part 3, each beside its own frame (app/st2a-frames-buyer)", () => {
  for (const id of [
    "B05-aucun-resultat-invite",
    "B05-recherche-invite",
    "B05-chargement",
    "B05-erreur",
    "B06-coordonnees-suggestion",
    "B06-suggestion-a-corriger",
    "B06-suggestion-non-confirmee",
    "B06-suggestion-hors-ligne",
    "B06-suggestion-trop-d-essais",
    "B06-modele",
    "B06-photo-envoyee",
    "B06-invite",
    "B06-chargement",
    "B06-erreur",
    "B06-produit-retire",
    "B06-photo-en-verification",
    "B06-taille-a-choisir",
  ])
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, `design/reference/screens/${id}.png`]);
});

test("B07's zones, count and publishing stops and B09's offer states are rebuilt from handoff 4's part 3, each beside its own frame (app/st2a-frames-offers)", () => {
  for (const id of [
    "B07-ajouter-des-zones",
    "B07-comptage",
    "B07-comptage-trop-d-essais",
    "B07-zone-fermee",
    "B07-publication-impossible",
    "B07-publication-non-confirmee",
    "B07-trop-d-essais",
    "B09-trier",
    "B09-comparer-hors-ligne",
    "B09-decliner",
    "B09-offre-declinee",
    "B09-offre-introuvable",
    "B09-recherche-reservee",
  ])
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, `design/reference/screens/${id}.png`]);
});

test("B09's conversation states are rebuilt from handoff 4's part 3, each beside its own frame (app/st2a-frames-conversations)", () => {
  for (const id of [
    "B09-conversation-fermee",
    "B09-conversation-message-masque",
    "B09-conversation-coordonnees",
    "B09-conversation-non-confirmee",
    "B09-conversation-introuvable",
    "B09-conversation-signaler",
    "B09-conversation-signaler-bas",
    "B09-conversation-signale",
    "B09-conversation-signalement-non-confirme",
    "B09-conversation-sans-offre",
    "B09-conversation-sans-offre-bas",
  ]) {
    const frame = `design/reference/screens/${id.replace(/-bas$/u, "")}.png`;
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, frame]);
  }
  // « Message signalé » when the conversation opens again: F37's later moment, with no thanks.
  expect(STATES.find((s) => s.id === "B09-conversation-signale-retour")?.reference).toBeUndefined();
});

test("B08's list, detail and managing states are rebuilt from handoff 4's part 4, each beside its own frame (app/st2a-frames-requests)", () => {
  for (const id of [
    "B08-liste",
    "B08-historique",
    "B08-chargement",
    "B08-hors-connexion",
    "B08-detail-hors-connexion",
    "B08-introuvable",
    "B08-offres-recues",
    "B08-conversations",
    "B08-conversations-bas",
    "B08-terminee",
    "B08-retiree",
    "B08-produit-plus-propose",
    "B08-fermer",
    "B08-rouvrir-terminee",
    "B08-rouverte-apres-expiration",
    "B08-prolongee",
    "B08-ajouter-des-zones",
    "B08-zones-ajoutees",
    "B08-aucune-boutique-maintenant",
    "B08-recherche-changee",
    "B08-action-non-confirmee",
  ]) {
    const frame = `design/reference/screens/${id.replace(/-bas$/u, "")}.png`;
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, frame]);
  }
});

test("B08's suggestion states are rebuilt from handoff 4's part 4, each beside its own frame (app/st2a-frames-suggestions)", () => {
  for (const id of [
    "B08-ma-suggestion",
    "B08-ma-suggestion-bas",
    "B08-suggestion-refusee",
    "B08-suggestion-refusee-bas",
    "B08-reponse-non-confirmee",
    "B08-reponse-trop-d-essais",
    "B08-suggestion-changee",
    "B08-suggestion-introuvable",
    "B08-suggestion-hors-ligne",
    "B08-suggestion-hors-ligne-bas",
    "B08-suggestions-non-lues",
  ]) {
    const frame = `design/reference/screens/${id.replace(/-bas$/u, "")}.png`;
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, frame]);
  }
});

test("B22's reservation, history and list kept offline and B23's new code are rebuilt from handoff 4's part 5, each beside its own frame (app/st2a-frames-pickup)", () => {
  for (const id of [
    "B22-ma-reservation",
    "B22-annuler",
    "B22-non-confirmee",
    "B22-introuvable",
    "B22-mes-reservations-historique",
    "B22-mes-reservations-hors-ligne",
    "B23-nouveau-code",
    "B23-nouveau-code-non-confirme",
  ]) {
    const frame = `design/reference/screens/${id.replace(/-bas$/u, "")}.png`;
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, frame]);
  }
});

test("M05's list states and M06's form, offer and conversation states are rebuilt from handoff 4's part 6, each beside its own frame (app/st2a-frames-pro-requests)", () => {
  for (const id of [
    "M05-liste-etats",
    "M05-liste-etats-bas",
    "M05-liste-hors-ligne",
    "M05-en-pause",
    "M05-demande-introuvable",
    "M06-redaction-erreurs",
    "M06-redaction-erreurs-bas",
    "M06-offre-envoyee",
    "M06-retrait-a-confirmer",
    "M06-offre-retiree",
    "M06-offre-expiree",
    "M06-offres",
    "M06-conversation-fermee",
    "M06-conversation-sans-offre",
    "M06-conversation-signaler",
    "M06-conversation-signaler-bas",
    "M06-conversation-signalement-non-confirme",
  ]) {
    const frame = `design/reference/screens/${id.replace(/-bas$/u, "")}.png`;
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, frame]);
  }
});

test("lab:states prints the list", () => {
  const printed = execFileSync(process.execPath, [join(__dirname, "../scripts/lab-states.mts")], { encoding: "utf8" });
  expect(JSON.parse(printed)).toEqual(STATES);
});

test("B23 sits beside its frames; before the check it's F44's HTML as it opens, a state of its own (app/st2-pickup-code)", () => {
  for (const id of ["B23-pret-a-retirer", "B23-deja-remis", "B23-conteste", "B23-hors-connexion"])
    expect(STATES.find((s) => s.id === id)?.reference).toBe(`design/reference/screens/${id}.png`);
  expect(STATES.find((s) => s.id === "B23-pret-a-retirer-bas")?.reference).toBe(
    "design/reference/screens/B23-pret-a-retirer.png",
  );
  expect(STATES.find((s) => s.id === "B23-avant-verification")?.reference).toBeUndefined();
});

test("B05's guidance and voice states and B29's consent are rebuilt from handoff 4's part 1, each beside its own frame (app/st2a-frames)", () => {
  for (const id of [
    "B05-analyse-en-cours",
    "B05-question",
    "B05-corriger-l-extraction",
    "B05-corriger-l-extraction-bas",
    "B05-analyse-interrompue",
    "B05-remplir-moi-meme",
    "B05-guidage-indisponible",
    "B05-session-expiree",
    "B05-reprise",
    "B05-guidage-trop-d-essais",
    "B05-micro",
    "B05-media-refuse",
    "B05-consentement",
    "B05-enregistrement",
    "B05-transcription-en-cours",
    "B05-transcription",
    "B05-parole-pas-claire",
    "B05-enregistrement-interrompu",
    "B05-transcription-impossible",
    "B05-voix-indisponible",
    "B29-transcription-vocale",
  ]) {
    const frame = `design/reference/screens/${id.replace(/-bas$/u, "")}.png`;
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, frame]);
  }
});

test("B24's receipt and review states are rebuilt from handoff 4's part 5, each beside its own frame (app/st2a-frames-receipt)", () => {
  for (const id of [
    "B24-paye-avec-frais",
    "B24-avis-a-publier",
    "B24-avis-refuse",
    "B24-avis-non-confirme",
    "B24-avis-masque",
    "B24-avis-reponse",
    "B24-sans-avis",
    "B24-chargement",
    "B24-hors-connexion",
    "B24-hors-connexion-lu",
    "B24-erreur",
    "B24-introuvable",
  ]) {
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, `design/reference/screens/${id}.png`]);
  }
  // Part 5's extra V02 (a fee's long label), beside the handoff's own picture.
  expect(STATES.find((s) => s.id === "B24-frais-libelle-long")?.reference).toMatch(
    /\/V02-B24-frais-libelle-long\.png$/,
  );
});

test("B03 offline and B29's zones are rebuilt from handoff 4's part 5, each beside its own frame (app/st2a-frames-zones)", () => {
  for (const id of [
    "B03-hors-ligne",
    "B29-modifier-mes-zones",
    "B29-zone-archivee",
    "B29-zones-invite",
    "B29-hors-connexion",
  ])
    expect([id, STATES.find((s) => s.id === id)?.reference]).toEqual([id, `design/reference/screens/${id}.png`]);
  // The service down, beside part 5's variant V04.
  expect(STATES.find((s) => s.id === "B03-service-indisponible")?.reference).toMatch(
    /\/V04-B03-service-indisponible\.png$/,
  );
});
