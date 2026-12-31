// S06's Plans d'offre against the contract's mock (spec §10 to §13, §19, §33; ux §20; studio §8.5; FQ135, FQ140,
// FQ142; T1, T6, T7, T9, T13, T31, T36, T37, T44): the plans still to end and those that ended, a result awaited too
// long said above them; and one plan in each of its states, its figures, its prices, what became of its places, its
// purchases and its pieces, and what Mon Bro decided there. Nothing on either page changes anything, and nobody who
// takes part is named.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { contractExample } from "../src/contract-examples.ts";
import {
  accessible,
  BASE,
  mock,
  plant,
  resetSeen,
  seenByApi,
  sentHtml,
  shoot,
  standsIn,
  studioSession,
  wayBack,
} from "./helpers.ts";

/** The amounts are read from the contract's example that the page shows: they may change there. */
interface Example {
  readonly tiers: readonly {
    readonly from: number;
    readonly to: number;
    readonly unit_xof: number;
    readonly current: boolean;
  }[];
  readonly maximum_xof: number;
  readonly starting_xof?: number;
  readonly back_xof?: number;
}
const example = (name: string) => contractExample("getStudioCampaign", name) as unknown as Example;
/** « 15 000 », its spaces plain. */
const figures = (xof: number | undefined) => String(xof).replace(/\B(?=(\d{3})+$)/gu, " ");
/** « Prix de départ », as the terms say it. */
const startingFact = (xof: number) =>
  `Prix de départ: ${figures(xof)} F CFA Le prix de la boutique pour un article seul, sans le plan.`;
/** The same for a contract's example, which may have none (ADR-087). */
const startingOf = (name: string) => [example(name).starting_xof ?? []].flat().map(startingFact);

const LIST = "/assistance/marche/plans-offre";
const PLAN = `${LIST}/pl_ventilateur_boutique_a`;
const API = "/v1/studio/campaigns";
const FAN = "Ventilateur sur pied 16 pouces";

async function signedIn(context: BrowserContext, choices: Readonly<Record<string, string>> = {}): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** The page's head, which names the shop. */
const shop = (page: Page) => page.locator(".page-head");
const badge = (page: Page) => page.locator(".head-line .badge").first();
const rows = (page: Page, name: string) =>
  page.getByRole("table", { name, exact: true }).locator("tbody").getByRole("row");
const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
/** A section's facts, each "label: value" on one line. */
const facts = async (page: Page, name: string) => {
  await expect(part(page, name)).toBeVisible();
  return part(page, name)
    .locator(".facts > div")
    .evaluateAll((all) =>
      all.map((one) =>
        [...one.children].map((side) => (side as HTMLElement).innerText.replace(/\s+/gu, " ").trim()).join(": "),
      ),
    );
};
const asked = async () => (await seenByApi()).filter((r) => r.path.split("?")[0] === API).map((r) => r.path);

/** The ids the pages don't need never reach their HTML or their payload (T9). */
async function nothingUnshown(page: Page, ...more: readonly string[]): Promise<void> {
  await page.reload();
  const html = await sentHtml(page);
  for (const id of ["br_boutique", "zone_gounghin", "var_", "usr_studio", ...more]) expect(html).not.toContain(id);
}

test("S06 / Plans d'offre: those still to end, then those that ended, and the way to each", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioCampaigns: "example=web-plans-first-page" });
  await page.goto("/assistance/marche/prix-du-jour");
  const lists = page.getByRole("navigation", { name: "Liste", exact: true });
  await expect(lists.getByRole("link")).toHaveText(["Contrôle des prix", "Baisses de prix", "Plans d’offre"]);
  await lists.getByRole("link", { name: "Plans d’offre" }).click();
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(title(page)).toHaveText("Plans d’offre");
  await standsIn(page, "Assistance", { tab: "Activité du marché" });
  await expect(lists.locator("[aria-current]")).toHaveText(["Plans d’offre"]);
  expect(await asked()).toEqual([`${API}?view=running`]);
  await expect(page.getByText("Simulation — aucun argent réel")).toBeVisible();
  await expect(rows(page, "Plans en cours")).toHaveText([
    /^Ventilateur sur pied 16 pouces\s*Boutique A\s*Gounghin\s*En cours\s*24 sur 30\s*4\s+décembre à 18\s+h\s*Ouvrir/u,
    /^Écranor 43EX1.*Pas encore ouvert\s*Ouvre le 5\s+décembre à 8\s+h\s*0 sur 10\s*11\s+décembre à 18\s+h\s*Ouvrir/su,
  ]);
  await expect(page.getByRole("list", { name: "À savoir" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: `Ouvrir le plan de ${FAN} chez Boutique A, Gounghin` })).toHaveAttribute(
    "href",
    PLAN,
  );
  await expect(
    page.getByRole("navigation", { name: "Pages de la liste" }).getByRole("link", { name: "Page suivante" }),
  ).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  await nothingUnshown(page, "mer_boutique");
  await accessible(page);
  await shoot(page, "S06-plans-offre");

  await mock(context, { listStudioCampaigns: "example=web-plans-ended" });
  const filters = page.getByRole("form", { name: "Filtrer la liste" });
  await filters.getByRole("combobox", { name: "Plans" }).selectOption({ label: "Terminés" });
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=termines`);
  expect((await asked()).at(-1)).toBe(`${API}?view=ended`);
  await expect(rows(page, "Plans terminés")).toHaveText([
    /Réussi\s*Prix final\s*:\s*10\s+000\s+F\s+CFA\s*30 sur 30/su,
    /Annulé\s*17 sur 30\s*3\s+décembre à 15\s+h/su,
    /^Huile végétale.*Minimum non atteint\s*12 sur 40/su,
  ]);
  await expect(rows(page, "Plans terminés").first().getByRole("link")).toHaveAttribute(
    "href",
    `${LIST}/pl_reussi?etat=termines`,
  );
  await accessible(page);
  await shoot(page, "S06-plans-offre-termines");
});

test("S06 / Plans d'offre / résultat en retard: said above the list, with the way to the first that ended", async ({
  page,
  context,
}) => {
  await signedIn(context, { listStudioCampaigns: "example=late" });
  await page.goto(LIST);
  const waits = page.getByRole("list", { name: "À savoir" });
  await expect(waits).toHaveText(
    /^Un plan fini le 4\s+décembre à 18\s+h n’a pas encore de résultat\.\s*Voir ce plan$/u,
  );
  await expect(waits.getByRole("link", { name: "Voir ce plan" })).toHaveAttribute("href", PLAN);
  await expect(rows(page, "Plans en cours").first()).toHaveText(/Résultat en retard\s*28 sur 30/u);
  await accessible(page);
  await shoot(page, "S06-plans-offre-en-retard");

  await mock(context, { listStudioCampaigns: "example=web-plans-late" });
  await page.goto(LIST);
  await expect(waits).toHaveText(
    /^Plusieurs plans finis n’ont pas encore de résultat, le plus ancien depuis le 4\s+décembre à 17:30\.\s*Voir le plus ancien$/u,
  );
  await expect(waits.getByRole("link")).toHaveAttribute("href", `${LIST}/pl_riz_boutique_b`);
  // Past the first page, the line isn't said again: it wouldn't be the oldest.
  await page.goto(`${LIST}?curseur=page-2`);
  await expect(rows(page, "Plans en cours")).toHaveCount(3);
  await expect(waits).toHaveCount(0);
});

test("S06 / Plans d'offre / aucun, an old page and no answer: each says its own thing", async ({ page, context }) => {
  await signedIn(context, { listStudioCampaigns: "example=none" });
  await page.goto(LIST);
  await expect(page.getByRole("heading", { name: "Aucun plan en cours" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByText("Simulation — aucun argent réel")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S06-plans-offre-aucun", ["390", "1280"]);
  await page.goto(`${LIST}?etat=termines`);
  await expect(page.getByRole("heading", { name: "Aucun plan terminé" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Effacer les filtres" })).toHaveAttribute("href", LIST);

  await mock(context, { listStudioCampaigns: "example=web-plans-page-emptied" });
  await resetSeen();
  await page.goto(`${LIST}?curseur=page-2`);
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(rows(page, "Plans en cours")).toHaveCount(2);

  await mock(context, { listStudioCampaigns: "example=web-plans-bad-cursor" });
  await page.goto(`${LIST}?etat=termines&curseur=old-page`);
  await expect(page).toHaveURL(`${BASE}${LIST}?etat=termines`);
  await expect(page.getByRole("heading", { name: "Plans d’offre indisponibles" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", `${LIST}?etat=termines`);

  await mock(context, { listStudioCampaigns: "code=502" });
  await page.goto(LIST);
  await expect(
    page.getByRole("alert").getByText("Le service ne répond pas. Aucune donnée n’est affichée."),
  ).toBeVisible();
  await accessible(page);
  await shoot(page, "S06-plans-offre-indisponible", ["390", "1280"]);
});

test("S06 / Édition: a plan running, its pieces, its prices and its stock, and the way to its shop", async ({
  page,
  context,
}) => {
  await signedIn(context);
  await page.goto(`${PLAN}?curseur=page-2`);
  await expect(title(page)).toHaveText(FAN);
  await expect(page).toHaveTitle(/Plan d’offre/u);
  await standsIn(page, "Assistance", { back: "Plans d’offre" });
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?curseur=page-2`);
  await expect(badge(page)).toHaveText("En cours");
  await expect(page.getByText("Simulation — aucun argent réel")).toBeVisible();
  expect(await facts(page, "Conditions du plan")).toEqual([
    "État du produit: Neuf, garantie 6 mois",
    "Ouverture: 1er décembre à 09:05",
    "Fin: 4 décembre à 18 h",
    "Minimum: 10 pièces",
    ...startingOf("running").map((fact) => `${fact} Les acheteurs le voient barré.`),
    "À payer en ligne: Acompte de 3 000 F CFA",
    "Un acheteur peut annuler: Jusqu’à la fin du plan",
    "Retrait en boutique: Du 5 décembre à 8 h au 11 décembre à 18 h",
  ]);
  await expect(shop(page).getByRole("link", { name: "Boutique A · Gounghin" })).toHaveAttribute(
    "href",
    "/boutiques/mer_boutique_a",
  );
  expect(await facts(page, "Pièces")).toEqual([
    "Pièces réservées: 24",
    "En cours de paiement: 3",
    "Pièces libres: 3",
    "En tout: 30",
  ]);
  await expect(rows(page, "Prix")).toHaveText(
    example("running").tiers.map(({ from, to, unit_xof, current }) => {
      const band = from === to ? String(from) : `${String(from)} à ${String(to)}`;
      const price = figures(unit_xof).replace(" ", "\\s+");
      return new RegExp(`^${band} pièces\\s*${price}\\s+F\\s+CFA${current ? "\\s*Prix provisoire" : ""}$`, "u");
    }),
  );
  expect(await facts(page, "Stock du plan")).toEqual(["Pièces gardées: 30"]);
  for (const absent of ["Fin du plan", "Annulation", "Retraits", "Décisions de Mon Bro"]) {
    await expect(part(page, absent)).toHaveCount(0);
  }
  // Read, never edited (T31, T36).
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await expect(page.locator("main").getByRole("textbox")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S06-edition");

  // The shop's price without the plan, where a false one is noticed.
  await mock(context, { getStudioCampaign: "example=web-plan-starting" });
  await page.goto(PLAN);
  expect(await facts(page, "Conditions du plan")).toContain(
    `${startingFact(2 * example("running").maximum_xof)} Les acheteurs le voient barré.`,
  );
  await accessible(page);
  await shoot(page, "S06-prix-de-depart");
  // A plan that's over shows buyers no price struck out.
  await mock(context, { getStudioCampaign: "example=web-plan-starting-over" });
  await page.goto(PLAN);
  await expect(part(page, "Conditions du plan")).toContainText("Le prix de la boutique pour un article seul");
  await expect(part(page, "Conditions du plan")).not.toContainText("barré");

  await mock(context, { getStudioCampaign: "example=web-plan-full" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Complet pour le moment");
  expect(await facts(page, "Pièces")).toContain("Pièces libres: 0");
  await expect(page.locator(".record-actions .status")).toHaveCount(0);
  await shoot(page, "S06-complet", ["390", "1280"]);

  await mock(context, { getStudioCampaign: "example=scheduled" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Pas encore ouvert");
  // Published the day before it opens: said when the two differ.
  expect(await facts(page, "Conditions du plan")).toContain("Publié: 4 décembre à 09:20");
  await shoot(page, "S06-pas-encore-ouvert", ["390", "1280"]);

  // Closed to new buyers before it opens: nobody has paid, so nothing is said of those who did.
  await mock(context, { getStudioCampaign: "example=web-plan-scheduled-stopped" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Pas encore ouvert");
  await expect(part(page, "Ce plan ne prend pas de nouveaux acheteurs").getByRole("paragraph")).toHaveText([
    "Les plans ou les paiements sont fermés pour toutes les boutiques.",
  ]);
});

test("S06 / Fermé aux nouveaux acheteurs: every reason, and what it leaves as it was", async ({ page, context }) => {
  await signedIn(context, { getStudioCampaign: "example=units_missing" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Fermé aux nouveaux acheteurs");
  const why = part(page, "Ce plan ne prend pas de nouveaux acheteurs");
  await expect(why.getByRole("paragraph")).toHaveText([
    "La boutique n’a plus assez de pièces en stock pour tout ce qu’elle a promis.",
    "Les acheteurs qui ont payé gardent leur place, et le plan se termine à la date prévue.",
  ]);
  expect(await facts(page, "Stock du plan")).toEqual(["Pièces gardées: 30", "Pièces qui manquent à la boutique: 1"]);
  await accessible(page);
  await shoot(page, "S06-pieces-manquantes");

  await mock(context, { getStudioCampaign: "example=web-plan-not-open" });
  await page.goto(PLAN);
  await expect(why.getByRole("paragraph")).toHaveText([
    "La boutique est restreinte ou suspendue, ou ne peut plus proposer de plans.",
    "Les plans ou les paiements sont fermés pour toutes les boutiques.",
    "Les acheteurs qui ont payé gardent leur place, et le plan se termine à la date prévue.",
  ]);
  const said = await facts(page, "Conditions du plan");
  expect(said).toContain("État du produit: D’occasion");
  const most = figures(example("running").maximum_xof);
  expect(said).toContain(`À payer en ligne: ${most} F CFA, le prix le plus haut en entier Frais : 150 F CFA`);
  expect(said).toContain("Un acheteur peut annuler: Jusqu’au 4 décembre à 12 h");

  await mock(context, { getStudioCampaign: "example=stopped" });
  await page.goto(PLAN);
  await expect(why.getByRole("paragraph").first()).toHaveText("C’est une décision de Mon Bro, expliquée plus bas.");
  await expect(part(page, "Décisions de Mon Bro").getByRole("listitem")).toHaveText([
    /^Nouvelles participations arrêtées\s*Par Awa Studio · 4\s+décembre à 10:40\s*\S/u,
  ]);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S06-suspension-arrete");

  await mock(context, { getStudioCampaign: "example=resumed" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("En cours");
  await expect(why).toHaveCount(0);
  await expect(part(page, "Décisions de Mon Bro").getByRole("heading", { level: 3 })).toHaveText([
    "Arrêt des participations levé",
    "Nouvelles participations arrêtées",
  ]);
});

test("S06 / Liste de clôture: being checked, late, then decided, its one final price", async ({ page, context }) => {
  await signedIn(context, { getStudioCampaign: "example=verifying" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Derniers paiements en vérification");
  expect(await facts(page, "Fin du plan")).toEqual([
    "Résultat attendu: 4 décembre à 18:10",
    "Pièces prises à la fin: 30",
    "Pièces réservées: 28",
    "Paiement en vérification: 2",
  ]);
  await expect(part(page, "Pièces")).toHaveCount(0);
  await expect(page.getByText("Prix final")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S06-liste-de-cloture");

  await mock(context, { getStudioCampaign: "example=late" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Résultat en retard");
  const late = part(page, "Le résultat est en retard");
  await expect(late.getByRole("paragraph")).toHaveText([
    "Il devait être connu le 4 décembre à 18:10, même si des paiements restent sans réponse.",
    "Signalez-le à la personne qui s’occupe de la technique.",
  ]);
  expect(await facts(page, "Fin du plan")).toEqual([
    "Pièces prises à la fin: 30",
    "Pièces réservées: 28",
    "Paiement en vérification: 1",
    "Pièces non comptées: Paiement non abouti : 1",
  ]);
  await accessible(page);
  await shoot(page, "S06-liste-de-cloture-en-retard");

  await mock(context, { getStudioCampaign: "example=successful" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Réussi");
  expect(await facts(page, "Fin du plan")).toEqual([
    "Résultat fixé: 4 décembre à 18:06",
    "Prix final: 10 000 F CFA",
    "Pièces prises à la fin: 30",
    "Pièces comptées: 30",
  ]);
  await expect(page.getByText("Ce prix ne change plus.")).toBeVisible();
  await expect(rows(page, "Prix").last()).toHaveText(/^30 pièces\s*10\s+000\s+F\s+CFA\s*Prix final$/u);
  await expect(page.getByText("Prix provisoire")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S06-liste-de-cloture-decidee");
});

test("S06 / Retraits: what became of the purchases, and the pieces that are short", async ({ page, context }) => {
  await signedIn(context, { getStudioCampaign: "example=collecting" });
  await page.goto(PLAN);
  expect(await facts(page, "Fin du plan")).toEqual([
    "Résultat fixé: 4 décembre à 18:06",
    "Prix final: 10 000 F CFA",
    "Pièces prises à la fin: 30",
    "Pièces comptées: 30",
  ]);
  expect(await facts(page, "Retraits")).toEqual([
    "À retirer: 5 1 en attente d’un dossier",
    "Retirés: 24",
    "Non fournis par la boutique: 1",
  ]);
  await expect(part(page, "Retraits").getByRole("link", { name: "Voir les dossiers" })).toHaveAttribute(
    "href",
    "/assistance/dossiers",
  );
  expect(await facts(page, "Stock du plan")).toEqual(["Pièces attribuées aux acheteurs: 30"]);
  await accessible(page);
  await shoot(page, "S06-retraits");

  // Fewer pieces counted than on the last list, and one order that ended before its purchase was made.
  await mock(context, { getStudioCampaign: "example=fewer" });
  await page.goto(PLAN);
  expect(await facts(page, "Fin du plan")).toEqual([
    "Résultat fixé: 4 décembre à 18:11",
    "Prix final: 12 000 F CFA",
    "Pièces prises à la fin: 30",
    "Pièces comptées: 28",
    "Pièces non comptées: Paiement non abouti : 1 Partenaire sans réponse à temps : 1",
  ]);
  expect(await facts(page, "Retraits")).toEqual(["À retirer: 7", "Retirés: 20", "Terminés sans vente: 1"]);
  expect(await facts(page, "Stock du plan")).toEqual([
    "Pièces attribuées aux acheteurs: 27",
    "Pièces revenues au stock: 3",
  ]);
  await expect(part(page, "Retraits").getByRole("link")).toHaveCount(0);

  await mock(context, { getStudioCampaign: "example=web-plan-short" });
  await page.goto(PLAN);
  await expect(part(page, "Il manque des pièces en boutique")).toContainText(
    "un acheteur pourrait ne pas recevoir ce qu’il a réservé.",
  );
});

test("S06 / Minimum non atteint and Annulé: no final price, and what goes back to the buyers", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioCampaign: "example=unsuccessful" });
  await page.goto(`${LIST}/pl_huile_boutique_a?etat=termines`);
  await expect(wayBack(page)).toHaveAttribute("href", `${LIST}?etat=termines`);
  await expect(badge(page)).toHaveText("Minimum non atteint");
  expect(await facts(page, "Fin du plan")).toEqual([
    "Résultat fixé: 2 décembre à 18:04",
    "Pièces prises à la fin: 13",
    "Pièces comptées: 12",
    "Pièces non comptées: Paiement non abouti : 1",
    `Argent qui revient aux acheteurs: ${figures(example("unsuccessful").back_xof)} F CFA`,
  ]);
  await expect(page.getByText(/Prix final|Prix provisoire/u)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S06-minimum-non-atteint");

  await mock(context, { getStudioCampaign: "example=cancelled" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Annulé");
  expect(await facts(page, "Annulation")).toEqual([
    "Annulé: 3 décembre à 15 h",
    "Par: Mon Bro",
    "Pièces qui étaient réservées: 17",
    "Argent qui revient aux acheteurs: 51 000 F CFA",
  ]);
  await expect(page.getByText(/Prix final|Prix provisoire/u)).toHaveCount(0);
  await expect(part(page, "Décisions de Mon Bro").getByRole("heading", { level: 3 })).toHaveText(["Plan annulé"]);
  await accessible(page);
  await shoot(page, "S06-annule");
  await mock(context, { getStudioCampaign: "example=cancelled_by_shop" });
  await page.goto(PLAN);
  expect(await facts(page, "Annulation")).toContain("Par: La boutique");
  // What only counts while the plan goes on isn't said of one that's over.
  expect(await facts(page, "Conditions du plan")).toEqual([
    "État du produit: Neuf, garantie 6 mois",
    "Ouverture: 1er décembre à 09:05",
    "Fin prévue: 4 décembre à 18 h",
    "Minimum: 10 pièces",
    ...startingOf("cancelled_by_shop"),
    "À payer en ligne: Acompte de 3 000 F CFA",
  ]);
  await expect(part(page, "Décisions de Mon Bro")).toHaveCount(0);

  // Cancelled after its close, before anything was decided: with its last list.
  await mock(context, { getStudioCampaign: "example=cancelled_after_close" });
  await page.goto(PLAN);
  expect(await facts(page, "Annulation")).toEqual([
    "Annulé: 4 décembre à 18:35",
    "Par: Mon Bro",
    "Pièces prises à la fin: 30",
    "Pièces qui étaient réservées: 28",
    "Pièces non comptées: Paiement non abouti : 1 Partenaire sans réponse avant l’annulation : 1",
    "Argent qui revient aux acheteurs: 84 000 F CFA",
  ]);
  await expect(
    part(page, "Annulation").getByText(
      "Un paiement arrivé plus tard ou d’un autre montant est rendu aussi, en plus de cette somme.",
      { exact: true },
    ),
  ).toBeVisible();
  expect(await facts(page, "Conditions du plan")).toContain("Fin: 4 décembre à 18 h");
  await expect(part(page, "Fin du plan")).toHaveCount(0);
  await expect(page.getByText(/Prix final|Prix provisoire/u)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S06-annule-apres-la-fin");
});

test("S06 / Acheteurs en cours de traitement: how many, a moment after the end; what to do once that's too long", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioCampaign: "example=web-plan-settling" });
  await page.goto(PLAN);
  expect(await facts(page, "Annulation")).toContain("Acheteurs en cours de traitement: 17");
  await mock(context, { getStudioCampaign: "example=web-plan-settling-result" });
  await page.goto(PLAN);
  expect(await facts(page, "Fin du plan")).toContain("Acheteurs en cours de traitement: 30");
  const late = page.getByRole("region", { name: "Des acheteurs attendent peut-être" });
  await expect(late).toHaveCount(0);

  await mock(context, { getStudioCampaign: "example=web-plan-settling-late" });
  await page.goto(PLAN);
  await expect(late).toHaveText(
    /^Des acheteurs attendent peut-être\s*Il manque peut-être un achat ou un remboursement à 2 acheteurs\.\s*Signalez-le à la personne qui s’occupe de la technique\.$/u,
  );
  // Beside the pieces its shop lacks: each says its own thing.
  await expect(page.getByRole("region", { name: "Il manque des pièces en boutique" })).toBeVisible();
  expect((await facts(page, "Fin du plan")).join()).not.toContain("traitement");
  await accessible(page);
  await shoot(page, "S06-places-en-retard");
  await mock(context, { getStudioCampaign: "example=web-plan-settling-one" });
  await page.goto(PLAN);
  await expect(late).toContainText("Il manque peut-être un achat ou un remboursement à un acheteur.");
});

test("S06 / Travail automatique: an administrator goes from a late plan to what waits, once something is listed there", async ({
  page,
  context,
}) => {
  const waits = page.getByRole("link", { name: "Voir ce qui attend" });
  const tells = page.getByText("Signalez-le à la personne qui s’occupe de la technique.");
  for (const [plan, name] of [
    ["example=late", "Le résultat est en retard"],
    ["example=web-plan-settling-late", "Des acheteurs attendent peut-être"],
  ] as const) {
    await signedIn(context, { getStudioCampaign: plan, getStudioOverview: "example=late" });
    await page.goto(PLAN);
    await expect(part(page, name).getByRole("link")).toHaveAttribute("href", "/reglages/ia/service");
    await expect(waits).toHaveCount(1);
    await expect(tells).toHaveCount(0);
    await accessible(page);
    if (plan === "example=late") await shoot(page, "S06-liste-de-cloture-en-retard-travail");
    // The page is the administrators' alone, whatever the overview holds.
    await mock(context, { getStudioCampaign: plan, getStudioOverview: "example=web-overview-late-support" });
    await page.goto(PLAN);
    await expect(tells).toHaveCount(1);
    await expect(waits).toHaveCount(0);
  }
  // A plan on time says nothing of it.
  await mock(context, { getStudioCampaign: "example=verifying", getStudioOverview: "example=late" });
  await page.goto(PLAN);
  await expect(badge(page)).toBeVisible();
  await expect(waits).toHaveCount(0);
  await expect(tells).toHaveCount(0);
});

test("S06 / several pieces per buyer: how many each may take, the price of one, and the purchases counted by buyer (ADR-095)", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioCampaign: "example=several_each" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("En cours");
  const terms = await facts(page, "Conditions du plan");
  expect(terms).toContain("Maximum par acheteur: 3 pièces");
  expect(terms).toContain("À payer en ligne: Acompte de 3 000 F CFA par pièce");
  // No minimum: nothing is said of one.
  await expect(page.locator("main")).not.toContainText(/minimum/iu);
  expect(await facts(page, "Pièces")).toEqual([
    "Pièces réservées: 24",
    "En cours de paiement: 3",
    "Pièces libres: 3",
    "En tout: 30",
  ]);
  await expect(rows(page, "Prix").first()).toHaveText(/^1 à 19 pièces\s*13\s+500\s+F\s+CFA$/u);
  await accessible(page);
  await shoot(page, "S06-plusieurs-pieces");

  await mock(context, { getStudioCampaign: "example=several_each_collecting" });
  await page.goto(PLAN);
  expect(await facts(page, "Fin du plan")).toContain("Pièces comptées: 30");
  expect(await facts(page, "Retraits")).toEqual(["À retirer: 2", "Retirés: 15"]);
  await expect(part(page, "Retraits").getByText("Un retrait par acheteur, avec toutes ses pièces.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S06-plusieurs-pieces-retraits");
  // One each, a purchase is a piece: nothing more to say.
  await mock(context, { getStudioCampaign: "example=collecting" });
  await page.goto(PLAN);
  await expect(part(page, "Retraits")).not.toContainText("Un retrait par acheteur");
  expect((await facts(page, "Conditions du plan")).join()).not.toContain("Maximum par acheteur");

  // Paid in full; its fees are paid once, whatever the pieces.
  await mock(context, { getStudioCampaign: "example=web-plan-several-full" });
  await page.goto(PLAN);
  const most = figures(example("several_each").maximum_xof);
  expect(await facts(page, "Conditions du plan")).toContain(
    `À payer en ligne: ${most} F CFA par pièce, le prix le plus haut en entier Frais : 150 F CFA, payés une seule fois`,
  );
});

test("S06 / nobody in it: no money said to go back, nor pieces that others wait for", async ({ page, context }) => {
  await signedIn(context, { getStudioCampaign: "example=web-plan-nobody" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Minimum non atteint");
  expect(await facts(page, "Fin du plan")).toEqual([
    "Résultat fixé: 2 décembre à 18 h",
    "Pièces prises à la fin: 0",
    "Pièces comptées: 0",
  ]);
  // Without a minimum, it missed none.
  await mock(context, { getStudioCampaign: "example=web-plan-nobody-no-minimum" });
  await page.goto(PLAN);
  await expect(badge(page)).toHaveText("Terminé sans acheteur");
  await expect(page.locator("main")).not.toContainText(/minimum/iu);
  await mock(context, { getStudioCampaign: "example=web-plan-cancelled-early" });
  await page.goto(PLAN);
  expect(await facts(page, "Annulation")).toEqual([
    "Annulé: 3 décembre à 15 h",
    "Par: La boutique",
    "Pièces qui étaient réservées: 0",
  ]);
  expect(await facts(page, "Stock du plan")).toEqual(["Pièces revenues au stock: 30"]);
  expect((await facts(page, "Conditions du plan")).join()).not.toContain("Ouverture");
  await expect(page.locator(".record-actions")).toHaveCount(0);
});

test("S06: finance reads the plans, without the shop's page; a role refused, a plan missing and no answer", async ({
  page,
  context,
}) => {
  await signedIn(context, { getStudioOverview: "example=web-finance" });
  await page.goto("/assistance/marche");
  await expect(page).toHaveURL(`${BASE}${LIST}`);
  await expect(page.getByRole("navigation", { name: "Liste", exact: true })).toHaveCount(0);
  await page.goto(PLAN);
  await expect(shop(page).getByText("Boutique A · Gounghin", { exact: true })).toBeVisible();
  await expect(shop(page).getByRole("link")).toHaveCount(0);
  await nothingUnshown(page, "mer_boutique");
  // Finance's Dossiers holds the cases about money alone: no way there from late or missing pieces.
  await mock(context, { getStudioOverview: "example=web-finance", getStudioCampaign: "example=not_collected" });
  await page.goto(PLAN);
  await expect(part(page, "Retraits")).toBeVisible();
  await expect(part(page, "Retraits").getByRole("link")).toHaveCount(0);

  for (const [operation, path] of [
    ["listStudioCampaigns", LIST],
    ["getStudioCampaign", PLAN],
  ] as const) {
    await mock(context, { [operation]: "code=403, example=FORBIDDEN" });
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
  }
  await mock(context, { getStudioCampaign: "code=404, example=NOT_FOUND" });
  for (const path of [PLAN, `${LIST}/..%2Fx`]) {
    await page.goto(path);
    await expect(title(page)).toHaveText("Plan introuvable");
  }
  await mock(context, { getStudioCampaign: "code=502" });
  await page.goto(`${PLAN}?etat=termines&curseur=c1`);
  await expect(page.getByRole("heading", { name: "Plan indisponible" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
    "href",
    `${PLAN}?etat=termines&curseur=c1`,
  );
  await accessible(page);
  await shoot(page, "S06-plan-indisponible", ["390", "1280"]);
});
