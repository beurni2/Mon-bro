// S07's cases about a Plan d'offre's purchase, against the contract's mock (spec §12, §13, §17; FQ71, FQ128, FQ135, FQ140;
// T6, T9, T34, T38, T43, T54). Nobody came for it by its last day: the shop is asked, then the money goes back, or
// nothing is decided and the case ends by itself. Its shop can't supply it: what it said is read, and the case is closed.
// Neither writes to its buyer, who reads what became of it on their own page.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, fact, mock, plant, resetSeen, seenByApi, sentHtml, shoot, studioSession } from "./helpers.ts";

const UNCOLLECTED = "/assistance/dossiers/cas_ventilateur_oublie";
const UNSUPPLIED = "/assistance/dossiers/cas_ventilateur_casse";
const TO_SHOP = "Personne n’est venu : l’argent retourne à l’acheteur.";
const WHY = "La boutique confirme que personne n’est venu.";
const ALONE = "Ce dossier se ferme seul si le produit est remis à l’acheteur, ou si son argent lui est rendu.";

async function open(page: Page, context: BrowserContext, path: string, more: Readonly<Record<string, string>>) {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, Object.fromEntries(Object.entries(more).map(([name, value]) => [name, `example=${value}`])));
  await resetSeen();
  await page.goto(path);
}
/** What a page is sent names no branch, zone, purchase, operator or exact product by its id, and no phone (T9). */
async function nothingUnshown(page: Page): Promise<void> {
  const html = await sentHtml(page);
  for (const id of ["br_", "zone_", "ord_", "usr_", "var_"]) expect(html, id).not.toContain(`"${id}`);
  expect(html).not.toMatch(/\+226\s*\d|SIM-/u);
}
const posted = async (path: string) =>
  (await seenByApi()).filter((r) => r.method === "POST" && r.path.split("?")[0]?.endsWith(path) === true);
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const words = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const actions = (page: Page) => page.getByRole("region", { name: "Actions", exact: true });
const decision = (page: Page) => page.getByRole("region", { name: "Votre décision", exact: true });
const review = async (page: Page) => {
  await button(page, "Vérifier la décision").click();
  await expect(page.getByRole("heading", { name: "Vérifiez avant de confirmer" })).toBeFocused();
  await page.waitForTimeout(600);
};

test("S07: the list names both, each with its product and its shop, and can be asked for one", async ({
  page,
  context,
}) => {
  await open(page, context, "/assistance/dossiers", { listStudioSupportCases: "web-purchase-cases" });
  await expect(page.getByRole("table").locator("tbody").getByRole("row")).toHaveText([
    /^Produit non fourni par la boutique.*Ventilateur.*Boutique A · Gounghin/su,
    /^Achat non retiré à temps.*Ventilateur.*Boutique A · Gounghin/su,
  ]);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S07-achats-d-un-plan");

  const filters = page.getByRole("form", { name: "Filtrer la liste" });
  await filters.getByRole("combobox", { name: "Type" }).selectOption({ label: "Produit non fourni par la boutique" });
  await filters.getByRole("button", { name: "Afficher" }).click();
  await expect(page).toHaveURL(/objet=purchase_not_supplied$/u);
  const asked = (await seenByApi()).filter((r) => r.path.startsWith("/v1/studio/support-cases"));
  expect(new URL(asked.at(-1)?.path ?? "", "http://api").searchParams.get("kind")).toBe("purchase_not_supplied");
});

test("S07 / Achat non retiré: opened by itself, its shop asked first, and closed by nobody's hand", async ({
  page,
  context,
}) => {
  await open(page, context, UNCOLLECTED, { getStudioSupportCase: "not_collected" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Achat non retiré à temps");
  const about = page.getByRole("region", { name: "Le dossier", exact: true });
  await expect(about).toContainText("Ventilateur sur pied 16 pouces");
  await expect(about).toContainText("Boutique A · Gounghin");
  const does = actions(page);
  await expect(does.getByText(ALONE)).toBeVisible();
  await expect(does.getByText("L’acheteur ne lit pas ce dossier.", { exact: true })).toBeVisible();
  await expect(fact(page.locator("main"), "Argent de la boutique")).toContainText("En attente");
  await expect(page.getByText("Attend le retrait du produit")).toBeVisible();
  // Its shop comes first: until then there's nothing to decide.
  await expect(does.getByText(/^Demandez d’abord à la boutique ce qui s’est passé\. Elle a deux jours/u)).toBeVisible();
  await expect(does.getByText("Écrire à la boutique")).toBeVisible();
  await expect(does.getByRole("link", { name: "Décider" })).toHaveCount(0);
  for (const never of ["Résoudre le dossier", "Écrire à l’acheteur", "Donner une date à l’acheteur"]) {
    await expect(does.getByText(never)).toHaveCount(0);
  }
  await expect(page.locator(".record-history")).toContainText("Ouvert automatiquement par Mon Bro");
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S07-achat-non-retire");

  await mock(context, { getStudioSupportCase: "example=web-uncollected-waiting" });
  await page.reload();
  await expect(does.getByText(/^La décision viendra quand la boutique aura répondu/u)).toBeVisible();
  await expect(does.getByRole("link", { name: "Décider" })).toHaveCount(0);
  await shoot(page, "S07-achat-non-retire-attente");
  await mock(context, { getStudioSupportCase: "example=web-uncollected-answered" });
  await page.reload();
  await expect(does.getByRole("link", { name: "Décider" })).toBeVisible();
  await expect(does.getByText("Vous verrez d’abord ce que la décision change.")).toBeVisible();
  await expect(does.getByText(/^La décision viendra/u)).toHaveCount(0);
  await shoot(page, "S07-achat-non-retire-repondu");
});

test("S07 / Achat non retiré: its buyer's own case comes first, and nothing is decided here", async ({
  page,
  context,
}) => {
  await open(page, context, UNCOLLECTED, { getStudioSupportCase: "web-uncollected-beside" });
  const does = actions(page);
  await expect(does.getByText(/^Rien à décider ici\s: l’achat est terminé, ou le dossier ouvert/u)).toBeVisible();
  await expect(page.getByText("Un autre dossier est ouvert sur cet achat.")).toBeVisible();
  await expect(page.getByText("Un dossier est ouvert sur cet achat.")).toHaveCount(0);
  await expect(does.getByText(ALONE)).toHaveCount(0);
  await expect(does.getByRole("link", { name: "Décider" })).toHaveCount(0);
  await shoot(page, "S07-achat-non-retire-autre-dossier");
});

test("S07 / Achat non retiré / Décider: nothing to choose until the shop was asked and had its time", async ({
  page,
  context,
}) => {
  await open(page, context, `${UNCOLLECTED}/decider`, {
    getStudioSupportCase: "not_collected",
    previewStudioCaseDecision: "not_collected_early",
  });
  await expect(page.locator("#result-title")).toHaveText("Pas encore de décision possible");
  await expect(page.getByText(/^Demandez d’abord à la boutique ce qui s’est passé, dans le dossier\./u)).toBeVisible();
  await expect(page.locator("main form")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir au dossier" })).toHaveAttribute("href", UNCOLLECTED);
  await accessible(page);
  await shoot(page, "S07-achat-non-retire-trop-tot");

  await mock(context, {
    getStudioSupportCase: "example=web-uncollected-waiting",
    previewStudioCaseDecision: "example=web-uncollected-too-early",
  });
  await page.reload();
  await expect(
    page.getByText(/^Attendez la réponse de la boutique\. Elle a jusqu’au 14\sdécembre à 08:30\.$/u),
  ).toBeVisible();
});

test("S07 / Achat non retiré / Décider: the money goes back, said to the shop alone", async ({ page, context }) => {
  await open(page, context, `${UNCOLLECTED}/decider`, {
    getStudioSupportCase: "web-uncollected-answered",
    previewStudioCaseDecision: "web-uncollected-back",
    decideStudioCase: "web-uncollected-expired",
  });
  const form = decision(page);
  // One decision: it's said, never chosen, nor called « Pas fourni comme convenu ».
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(form.getByText("Rendre l’argent à l’acheteur", { exact: true })).toBeVisible();
  await expect(form.getByText(/^3\s000\sF\sCFA à rendre à l’acheteur\.$/u)).toBeVisible();
  await expect(form.getByText("Le produit pourra de nouveau être vendu.")).toBeVisible();
  await expect(page.getByText("Pas fourni comme convenu")).toHaveCount(0);
  await expect(words(page, "Ce que lira l’acheteur")).toHaveCount(0);
  await expect(page.getByRole("textbox")).toHaveCount(2);
  await accessible(page);
  await shoot(page, "S07-achat-non-retire-decider");

  await button(page, "Vérifier la décision").click();
  await expect(page.locator(".field-error").filter({ hasText: /\S/u })).toHaveCount(2);
  await expect(words(page, "Ce que lira la boutique")).toBeFocused();
  await words(page, "Ce que lira la boutique").fill(TO_SHOP);
  await words(page, "Motif interne").fill(WHY);
  await review(page);
  await expect(fact(form, "Décision")).toContainText("Rendre l’argent à l’acheteur");
  await expect(fact(form, "Ce que lira la boutique")).toHaveText(TO_SHOP);
  await expect(form.getByText("Ce que lira l’acheteur")).toHaveCount(0);
  await shoot(page, "S07-achat-non-retire-verification");

  // Sums read too long ago decide nothing, and the words stay.
  await button(page, "Confirmer et rendre l’argent").click();
  await expect(page.locator("#result-title")).toHaveText("La situation a changé");
  await expect(page.getByText(/Relisez ce que la décision change avant de confirmer/u)).toBeVisible();
  await expect(words(page, "Ce que lira la boutique")).toHaveValue(TO_SHOP);
  await mock(context, {
    getStudioSupportCase: "example=web-uncollected-decided",
    previewStudioCaseDecision: "example=web-uncollected-back",
    decideStudioCase: "example=not_collected",
  });
  await review(page);
  await button(page, "Confirmer et rendre l’argent").click();
  await expect(page.locator("#result-title")).toHaveText("Décision enregistrée");
  await expect(page.getByText("La boutique peut la lire.", { exact: true })).toBeVisible();
  const [first, second, ...more] = await posted("/decision");
  expect(more).toHaveLength(0);
  // The second goes with the sums read since, never the first ones.
  const body = { decision: "given_back", shop_message: TO_SHOP, reason: WHY };
  expect(first?.body).toEqual({ preview_id: "prv_oublie", ...body });
  expect(second?.body).toEqual({ preview_id: "prv_oublie_relu", ...body });

  await page.getByRole("link", { name: "Revenir au dossier" }).click();
  const made = page.getByRole("region", { name: "Décision", exact: true });
  await expect(made.getByText("Rendre l’argent à l’acheteur", { exact: true })).toBeVisible();
  await expect(made.getByText("Pas fourni comme convenu")).toHaveCount(0);
  await expect(page.getByText(ALONE)).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S07-achat-non-retire-decide");
});

test("S07 / Achat non retiré / Décider: once made, it's never said that its buyer reads it", async ({
  page,
  context,
}) => {
  await open(page, context, `${UNCOLLECTED}/decider`, {
    getStudioSupportCase: "web-uncollected-answered",
    previewStudioCaseDecision: "web-uncollected-back",
    decideStudioCase: "not_collected",
  });
  await words(page, "Ce que lira la boutique").fill(TO_SHOP);
  await words(page, "Motif interne").fill(WHY);
  await review(page);
  // The case can't be read again right after.
  await mock(context, { getStudioSupportCase: "code=502", decideStudioCase: "example=not_collected" });
  await button(page, "Confirmer et rendre l’argent").click();
  await expect(page.locator("#result-title")).toHaveText("Décision enregistrée");
  await expect(page.getByText("La boutique peut la lire.", { exact: true })).toBeVisible();
  await expect(page.getByText(/L’acheteur et la boutique peuvent la lire/u)).toHaveCount(0);
});

test("S07 / Achat non retiré: handed over after all, it ended by itself", async ({ page, context }) => {
  await open(page, context, UNCOLLECTED, { getStudioSupportCase: "not_collected_handed_over" });
  await expect(page.getByText(ALONE)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Décider" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Décision", exact: true })).toHaveCount(0);
  await expect(page.locator(".record-history")).toContainText("Fermé automatiquement par Mon Bro");
  await shoot(page, "S07-achat-non-retire-remis");
  // Nobody decided it: the decision's page never says so.
  await page.goto(`${UNCOLLECTED}/decider`);
  await expect(page.getByText("Rien à décider ici")).toBeVisible();
  await expect(page.getByText("Ce dossier est déjà décidé")).toHaveCount(0);
});

test("S07 / Produit non fourni: why, in the shop's words, and closed with the internal reason alone", async ({
  page,
  context,
}) => {
  await open(page, context, UNSUPPLIED, {
    getStudioSupportCase: "web-not-supplied",
    resolveStudioSupportCase: "not_supplied",
  });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Produit non fourni par la boutique");
  const why = page.getByRole("region", { name: "Pourquoi la boutique ne peut pas fournir ce produit" });
  await expect(why).toContainText("Le dernier ventilateur est tombé, son pied est cassé.");
  await expect(why).toContainText(/Dit le 6\sdécembre à 09:20 par Awa/u);
  const does = actions(page);
  await expect(does.getByRole("link", { name: "Décider" })).toHaveCount(0);
  await expect(does.getByText("Écrire à la boutique")).toHaveCount(0);
  await nothingUnshown(page);
  await accessible(page);
  await shoot(page, "S07-produit-non-fourni");

  await does.getByText("Résoudre le dossier").click();
  await expect(page.getByRole("textbox")).toHaveCount(1);
  await button(page, "Vérifier la décision").click();
  await expect(words(page, "Motif interne")).toBeFocused();
  await expect(page.getByText("Indiquez le motif interne.")).toBeVisible();
  await words(page, "Motif interne").fill(WHY);
  await shoot(page, "S07-produit-non-fourni-clore");
  await review(page);
  await expect(does.getByText("Conclusion du dossier")).toHaveCount(0);
  await button(page, "Modifier").click();
  await expect(words(page, "Motif interne")).toBeFocused();
  await review(page);
  await button(page, "Confirmer et clore le dossier").click();
  await expect(page.locator("#result-title")).toHaveText("Dossier résolu");
  const [sent, ...more] = await posted("/resolution");
  expect(more).toHaveLength(0);
  expect(sent?.body).toEqual({ action: "resolve", outcome: "closed", reason: WHY });
  await expect(page.getByRole("region", { name: "Décision", exact: true })).toContainText("Dossier clos");
  await shoot(page, "S07-produit-non-fourni-clos");
});
