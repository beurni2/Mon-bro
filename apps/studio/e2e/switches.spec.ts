// S14 against the contract's mock (spec §19, §32, §40; ux §19, §27; T1, T13, T44, T54): the
// switches (handoff 1's F56), a switch's preview and change (handoff 2's F45, with F56's reason),
// "Aperçu d’interrupteur périmé" (F36), "Aucun changement à appliquer" (F37), "Activation refusée"
// for paid joins outside `dev` (F38), "Interrupteur modifié" (F39), the
// history and its way back (F46), the team's access (F55), the overview's paid-joins panel (F47),
// and the refused state for the other roles, with what Studio's server sent the API: the switch's
// fields, the change's Idempotency-Key kept across a retry of the same body, and the session's
// token.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, confirmedBy, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const PREVIEWS = "/v1/studio/feature-switch-previews";
const CHANGES = "/v1/studio/feature-switch-changes";

/** The page's answers: F56's switches, F45's preview and the change, unless a test says otherwise. */
const SWITCHES = {
  listFeatureSwitches: "example=web-switches",
  previewFeatureSwitch: "example=web-prices-off",
  applyFeatureSwitch: "example=web-prices-switched-off",
};

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>> = {},
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { ...SWITCHES, ...choices });
  await resetSeen();
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const reasonField = (page: Page) => page.getByRole("textbox", { name: "Motif de la décision" });
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const pricesOff = (page: Page) =>
  page.getByRole("button", { name: "Désactiver Le Prix du Jour · Ouagadougou", exact: true });

test("the switches list every feature from the widest scope to the narrowest, with paid joins simulated on dev (F56)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs");
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
  await expect(page.getByText("Founder Studio · Paramètres")).toBeVisible();
  await expect(page.getByText("Aperçu de portée et motif avant toute modification")).toBeVisible();
  // The API's answer's time: "à 21 h" on the hour, "à 21:02" otherwise (T48).
  await expect(page.getByText(/^Dernière\sactualisation\s·\s.+\sà\s(?:\d\d:\d\d|\d{1,2}\s+h)$/u)).toBeVisible();
  await expect(
    page.getByText(/^Une\sportée\splus\sétroite\sne\speut\sque\sfermer\sce\squ’une\sportée\splus\slarge\sa\souvert\./u),
  ).toBeVisible();
  const features = ["Trouve-moi ça", "Le Prix du Jour", "Plans d’achat", "Plans d’offre", "Participations payantes"];
  for (const feature of features) await expect(page.getByRole("region", { name: feature, exact: true })).toBeVisible();
  // Trouve-moi ça: Ouagadougou on, then Alimentation Wend's merchant switch off.
  const requests = page.getByRole("table", { name: /^Trouve-moi\sça\s·\sinterrupteurs/u });
  await expect(requests.getByRole("row")).toHaveCount(3);
  await expect(requests.getByRole("row").nth(1)).toContainText(
    /Localité\s·\sOuagadougou\s*Activé\s*15\snovembre\sà\s9\sh\s*Désactiver/u,
  );
  await expect(requests.getByRole("row").nth(2)).toContainText(
    /Commerce\s·\sAlimentation\sWend\s*Désactivé\s*1er\sdécembre\sà\s10:30\s*Activer/u,
  );
  // Le Prix du Jour: a branch's switch names its zone.
  const prices = page.getByRole("table", { name: /^Le\sPrix\sdu\sJour\s·\sinterrupteurs/u });
  await expect(prices.getByRole("row").nth(2)).toContainText(/Boutique\s·\sMaison\sAwa\s·\sGounghin\s*Désactivé/u);
  // Plans d'offre: a zone's switch names its locality.
  const offers = page.getByRole("table", { name: /^Plans\sd’offre\s·\sinterrupteurs/u });
  await expect(offers.getByRole("row").nth(2)).toContainText(/Zone\s·\sPissy\s·\sOuagadougou\s*Désactivé/u);
  // Each change's button names its feature and scope for assistive technology.
  await expect(pricesOff(page)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Activer Plans d’offre · Pissy · Ouagadougou", exact: true }),
  ).toBeVisible();
  // On dev, paid joins run only against the simulated partner (T44).
  const dev = page.getByRole("region", { name: "Environnement dev" }).first();
  await expect(dev).toContainText(/Participations\spayantes\ssimulées\s*Désactivées/u);
  await expect(dev).toContainText("Partenaire simulé · transactions de test uniquement.");
  // Paramètres' tabs mark the page; the rail, Paramètres.
  await expect(page.getByRole("link", { name: "Interrupteurs" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Paramètres" })).toHaveAttribute("data-section", "true");
  await expect(page.getByRole("link", { name: "Accès de l’équipe" })).toHaveAttribute("href", "/parametres/droits");
  await expect(page.getByRole("link", { name: "Consulter l’historique" })).toHaveAttribute(
    "href",
    "/parametres/interrupteurs/historique",
  );
  await accessible(page);
  await shoot(page, "S14-interrupteurs");
});

test("paid joins switched on on dev say where, simulated only", async ({ page, context }) => {
  await open(page, context, "/parametres/interrupteurs", { listFeatureSwitches: "example=web-switches-paid-on" });
  await expect(page.getByRole("region", { name: "Environnement dev" }).first()).toContainText(
    /Participations\spayantes\ssimulées\s*Activées\s·\sOuagadougou/u,
  );
});

test("outside dev, paid joins are locked, and turning them on is refused before any reason (T44)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", {
    getStudioOverview: "example=web-prod",
    previewFeatureSwitch: "code=409, example=PAID_JOINS_LOCKED",
  });
  await expect(page.getByText("Environnement dev", { exact: true })).toHaveCount(0);
  const prod = page.getByRole("region", { name: "Hors dev" });
  await expect(prod).toContainText(/Participations\spayantes\s*Désactivées/u);
  await expect(prod).toContainText("Activation bloquée");
  await expect(prod).toContainText("Le partenaire et les preuves requises doivent être validés.");
  await page.getByRole("button", { name: "Activer Participations payantes · Ouagadougou", exact: true }).click();
  await expect(title(page)).toHaveText("Activation refusée");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Participations payantes · Ouagadougou", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Activation bloquée hors dev" })).toHaveText(
    /^Activation\sbloquée\shors\sdev\s*Les\sparticipations\spayantes\srestent\sdésactivées\.\sAucun\sinterrupteur\sn’a\sété\scréé\sou\smodifié\.$/u,
  );
  await expect(page.getByRole("region", { name: "Activation demandée" })).toHaveText(
    /^Activation\sdemandée\s*Environnement\s*Production\s*État\sdemandé\s*Activé\s*État\seffectif\s*Désactivé\s*Les\sparticipations\ssimulées\srestent\slimitées\sà\sl’environnement\sdev\.$/u,
  );
  const checks = page.getByRole("region", { name: "Contrôles requis" });
  await expect(checks).toContainText("Partenaire contractuel et preuves du parcours financier à valider.");
  await expect(checks.getByRole("button", { name: "Activer les participations payantes" })).toBeDisabled();
  await expect(reasonField(page)).toHaveCount(0);
  const previews = await sent(PREVIEWS);
  expect(previews.map((r) => r.fields)).toEqual([
    { key: "paid_joins", scope: "locality", scope_id: "loc_ouagadougou", enabled: "true" },
  ]);
  expect(await sent(CHANGES)).toEqual([]);
  await accessible(page);
  await shoot(page, "S14-activation-bloquee");
  await page.getByRole("button", { name: "Revenir aux interrupteurs" }).click();
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
});

test("a switch's preview shows before and after, who it affects and what it does, then the change is made with a reason (F45, F56)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs");
  await pricesOff(page).click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Le Prix du Jour · Ouagadougou", { exact: true })).toBeVisible();
  const change = page.getByRole("region", { name: "Changement envisagé" });
  await expect(change).toContainText(/Avant\s*Activé\s*Après\s*Désactivé\s*Prise\sd’effet\s*À\sla\sconfirmation/u);
  const impact = page.getByRole("region", { name: "Impact prévu" });
  await expect(impact).toContainText(
    /Boutiques\sconcernées\s*6\s*Acheteurs\sconcernés\s*14\s*Demandes\souvertes\sconcernées\s*0/u,
  );
  await expect(impact).toContainText(
    "Les nouvelles publications seront suspendues. Les enregistrements historiques restent consultables.",
  );
  await expect(page.getByText(/^Aperçu\svalable\sencore\s\d+\s+min/u)).toBeVisible();
  const confirm = page.getByRole("button", { name: "Enregistrer la modification" });
  await expect(confirm).toBeDisabled();
  await confirmedBy(page, page.getByRole("button", { name: "Enregistrer la modification", exact: true }));
  await accessible(page);
  await shoot(page, "S14-apercu-d-un-interrupteur");
  await reasonField(page).fill("  Vérification des publications de démonstration.  ");
  await confirm.click();
  await expect(title(page)).toHaveText("Interrupteur modifié");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Le Prix du Jour · désactivé" })).toHaveText(
    /^Le\sPrix\sdu\sJour\s·\sdésactivé\s*Fermé\sà\scette\sportée\s:\sOuagadougou\.\sLes\snouvelles\sactivités\sy\ssont\ssuspendues\.$/u,
  );
  await expect(page.getByRole("region", { name: "Ce qui a changé" })).toContainText(
    /Avant\s*Activé\s*Après\s*Désactivé\s*Portée\s*Ouagadougou\s·\s6\sboutiques\s*Prise\sd’effet\s*\d/u,
  );
  await expect(page.getByRole("region", { name: "Action enregistrée" })).toContainText(
    /Ben\s·\s\d.*Motif\s·\sVérification\sdes\spublications\sde\sdémonstration\./u,
  );
  const previews = await sent(PREVIEWS);
  expect(previews.map((r) => r.fields)).toEqual([
    { key: "daily_prices", scope: "locality", scope_id: "loc_ouagadougou", enabled: "false" },
  ]);
  const changes = await sent(CHANGES);
  expect(changes).toHaveLength(1);
  expect(changes[0]?.fields).toEqual({
    preview_id: "fsp_daily_prices_off",
    reason: "Vérification des publications de démonstration.",
  });
  expect(changes[0]?.idempotencyKey).toMatch(UUID);
  expect(changes[0]?.bearer).toBe("mock-access-token-studio");
  await accessible(page);
  await shoot(page, "S14-interrupteur-modifie");
  // The way back (F39): the opposite at the same scope, previewed at once, as from the list.
  await page.getByRole("button", { name: "Prévisualiser l’action inverse" }).click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  // The mock answers its one example whatever is asked; the request is what Studio decides.
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "daily_prices", scope: "locality", scope_id: "loc_ouagadougou", enabled: "false" },
    { key: "daily_prices", scope: "locality", scope_id: "loc_ouagadougou", enabled: "true" },
  ]);
  expect(await sent(CHANGES)).toHaveLength(1);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
});

test("a change made leads back to the switches", async ({ page, context }) => {
  await open(page, context, "/parametres/interrupteurs");
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification des publications de démonstration.");
  await page.getByRole("button", { name: "Enregistrer la modification" }).click();
  await expect(title(page)).toHaveText("Interrupteur modifié");
  await page.getByRole("button", { name: "Revenir aux interrupteurs" }).click();
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
  await expect(title(page)).toBeFocused();
  await expect(pricesOff(page)).toBeVisible();
  expect(await sent(CHANGES)).toHaveLength(1);
});

test("a new switch at a zone starts from no switch there; turning a narrower scope on says it only closes", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", { previewFeatureSwitch: "example=web-pissy-prices-off" });
  const form = page.getByRole("region", { name: "Prévisualiser un nouvel interrupteur" });
  await form.getByRole("combobox", { name: "Fonctionnalité" }).selectOption("daily_prices");
  await form.getByRole("combobox", { name: "Portée" }).selectOption("zone:zone_pissy");
  await form.getByRole("radio", { name: "Désactiver", exact: true }).check();
  await form.getByRole("button", { name: "Prévisualiser" }).click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(page.getByText("Le Prix du Jour · Zone · Pissy · Ouagadougou", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Changement envisagé" })).toContainText(
    /Avant\s*Aucun\sinterrupteur\sà\scette\sportée\s*Après\s*Désactivé/u,
  );
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "daily_prices", scope: "zone", scope_id: "zone_pissy", enabled: "false" },
  ]);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
  // Pissy's Plans d'offre switch, turned on again: a narrower scope opens nothing a wider one closed.
  await mock(context, { ...SWITCHES, previewFeatureSwitch: "example=web-pissy-offers-on" });
  await page.getByRole("button", { name: /^Activer\sPlans\sd’offre\s·\sPissy/u }).click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(page.getByText("Plans d’offre · Zone · Pissy · Ouagadougou", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Changement envisagé" })).toContainText(
    /Avant\s*Désactivé\s*Après\s*Activé/u,
  );
  await expect(page.getByRole("region", { name: "Impact prévu" })).toContainText(
    "Une portée plus étroite ne peut que fermer : rien ne s’ouvrira si une portée plus large reste fermée.",
  );
});

test("a new switch at a merchant or one of its branches: the merchant found by name, then the preview", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", {
    listStudioMerchants: "example=awa",
    previewFeatureSwitch: "example=web-awa-branch-off",
  });
  const card = page.getByRole("region", { name: "Prévisualiser un nouvel interrupteur" });
  await card.getByRole("searchbox", { name: "Chercher un commerce" }).fill("  awa ");
  await card.getByRole("button", { name: "Chercher" }).click();
  await expect(page).toHaveURL(/\/parametres\/interrupteurs\?commerce=\+*awa\+*$/u);
  const found = card.locator("#merchant-results");
  await expect(found).toBeFocused();
  await expect(found).toHaveText(
    /^Résultats pour «\sawa\s»\s: choisissez le commerce ou une de ses boutiques dans «\sPortée\s»\.$/u,
  );
  expect((await sent("/v1/studio/merchants")).map((r) => r.path)).toEqual(["/v1/studio/merchants?q=awa"]);
  const scope = card.getByRole("combobox", { name: "Portée" });
  await expect(scope).toHaveValue("merchant:mer_maison_awa");
  await expect(scope.locator("optgroup[label='Maison Awa'] option")).toHaveText([
    "Maison Awa · tout le commerce",
    "Maison Awa · Gounghin",
    "Boutique Awa · Pissy",
  ]);
  await expect(card.getByRole("searchbox", { name: "Chercher un commerce" })).toHaveValue("awa");
  // F40: each merchant found, with its branches' count and zones.
  await expect(card.getByRole("list", { name: "Commerces trouvés" }).getByRole("listitem").first()).toHaveText(
    /^Maison\sAwa\s*2\sboutiques\s·\sGounghin,\sPissy$/u,
  );
  await expect(card).toContainText(
    "Cet interrupteur ne remplace ni l’inscription des produits ni les contrôles de compatibilité et de zone.",
  );
  await accessible(page);
  await shoot(page, "S14-nouvel-interrupteur-commerce", ["1280", "390"]);
  await scope.selectOption("branch:br_boutique_awa_pissy");
  await card.getByRole("radio", { name: "Désactiver", exact: true }).check();
  await card.getByRole("button", { name: "Prévisualiser" }).click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(page.getByText("Trouve-moi ça · Boutique · Boutique Awa · Pissy", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Changement envisagé" })).toContainText(
    /Avant\s*Aucun\sinterrupteur\sà\scette\sportée\s*Après\s*Désactivé/u,
  );
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "requests", scope: "branch", scope_id: "br_boutique_awa_pissy", enabled: "false" },
  ]);
});

test("a merchant search that finds nothing, fails or finds more says so; a merchant or branch turned on with no switch there is already so", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs?commerce=zzz", { listStudioMerchants: "example=empty" });
  const card = page.getByRole("region", { name: "Prévisualiser un nouvel interrupteur" });
  await expect(card.locator("#merchant-results")).toHaveText(/^Aucun commerce ne correspond à «\szzz\s»\.$/u);
  // The localities and zones stay offered.
  await expect(card.getByRole("combobox", { name: "Portée" })).toHaveValue("locality:loc_ouagadougou");
  await mock(context, { ...SWITCHES, listStudioMerchants: "code=502" });
  await page.goto("/parametres/interrupteurs?commerce=awa");
  await expect(card.locator("#merchant-results")).toHaveText(
    "La recherche de commerces ne répond pas pour le moment. Réessayez.",
  );
  await expect(card.locator("#merchant-results")).toBeFocused();
  await expect(card.getByRole("combobox", { name: "Portée" })).toHaveValue("locality:loc_ouagadougou");
  await expect(card.locator("option[value^='merchant:'], option[value^='branch:']")).toHaveCount(0);
  // More merchants behind the first page: the page says to narrow the name.
  await mock(context, { ...SWITCHES, listStudioMerchants: "example=web-merchants-more" });
  await page.goto("/parametres/interrupteurs?commerce=awa");
  await expect(card.locator("#merchant-results")).toHaveText(
    /^Premiers résultats pour «\sawa\s»\s: d’autres commerces correspondent, précisez le nom pour les voir\. Choisissez le commerce ou une de ses boutiques dans «\sPortée\s»\.$/u,
  );
  await expect(card.getByRole("combobox", { name: "Portée" })).toHaveValue("merchant:mer_maison_awa");
  // Words outside the contract's 1 to 80 characters search nothing.
  await resetSeen();
  await page.goto(`/parametres/interrupteurs?commerce=${"a".repeat(81)}`);
  await expect(card.locator("#merchant-results")).toHaveCount(0);
  await page.goto("/parametres/interrupteurs?commerce=%20%20");
  await expect(card.locator("#merchant-results")).toHaveCount(0);
  expect(await sent("/v1/studio/merchants")).toEqual([]);
  await mock(context, {
    ...SWITCHES,
    listStudioMerchants: "example=awa",
    previewFeatureSwitch: "example=web-switch-in-place",
  });
  await page.goto("/parametres/interrupteurs?commerce=awa");
  await card.getByRole("radio", { name: "Activer", exact: true }).check();
  await card.getByRole("button", { name: "Prévisualiser" }).click();
  await expect(title(page)).toHaveText("Aucun changement à appliquer");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Trouve-moi ça · Commerce · Maison Awa", { exact: true })).toBeVisible();
  // No switch at that scope: no change made it so, so no history names one.
  const none = page.getByRole("region", { name: "Aucun interrupteur applicable" });
  await expect(none).toContainText(
    /Aucun\sinterrupteur\sne\sferme\scette\sfonctionnalité\sà\scette\sportée\s: elle y suit déjà les portées plus larges\. Rien n’a été modifié\.\s*Une portée plus étroite ne peut que fermer.*Aucun\sévénement\sde\smodification\sn’est\scréé\./u,
  );
  await expect(page.getByRole("link", { name: "Consulter l’historique" })).toHaveCount(0);
  await expect(reasonField(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S14-aucun-interrupteur-a-cette-portee");
  // The same for one of its branches, named as the search found it.
  await page.getByRole("button", { name: "Revenir aux interrupteurs" }).click();
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
  await card.getByRole("combobox", { name: "Portée" }).selectOption("branch:br_boutique_awa_pissy");
  await card.getByRole("radio", { name: "Activer", exact: true }).check();
  await card.getByRole("button", { name: "Prévisualiser" }).click();
  await expect(page.getByText("Trouve-moi ça · Boutique · Boutique Awa · Pissy", { exact: true })).toBeVisible();
  await expect(none).toContainText("elle y suit déjà les portées plus larges");
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "requests", scope: "merchant", scope_id: "mer_maison_awa", enabled: "true" },
    { key: "requests", scope: "branch", scope_id: "br_boutique_awa_pissy", enabled: "true" },
  ]);
  expect(await sent(CHANGES)).toEqual([]);
});

test("a branch's preview out of date names the branch from the preview, with no search behind it", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs?apercu=requests%3Abranch%3Abr_boutique_awa_pissy%3Aoff", {
    previewFeatureSwitch: "example=web-awa-branch-off",
    applyFeatureSwitch: "code=409, example=PREVIEW_STALE",
  });
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  const line = page.getByText("Trouve-moi ça · Boutique · Boutique Awa · Pissy", { exact: true });
  await expect(line).toBeVisible();
  await reasonField(page).fill("Boutique fermée pour inventaire.");
  await page.getByRole("button", { name: "Enregistrer la modification" }).click();
  await expect(title(page)).toHaveText("Aperçu d’interrupteur périmé");
  await expect(line).toBeVisible();
  await expect(page.getByRole("region", { name: "L’état demandé est déjà en place" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Aperçu à recalculer" })).toContainText(
    /Portée\sà\svérifier\s*Boutique\sAwa\s·\sPissy/u,
  );
  await expect(page.getByRole("button", { name: "Prévisualiser à nouveau" })).toBeVisible();
  expect(await sent("/v1/studio/merchants")).toEqual([]);
});

test("with no switch set anywhere, each feature says it stays closed, and a new switch is offered", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", { listFeatureSwitches: "example=web-switches-none" });
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
  await expect(page.getByText("Aucune règle d’ouverture enregistrée", { exact: true })).toBeVisible();
  const table = page.getByRole("table", { name: "Les fonctionnalités, sans interrupteur" });
  await expect(table.getByRole("columnheader")).toHaveText(["Fonctionnalité", "État effectif"]);
  await expect(table.getByRole("rowheader")).toHaveText([
    "Trouve-moi ça",
    "Le Prix du Jour",
    "Plans d’achat",
    "Plans d’offre",
    "Participations payantes",
  ]);
  await expect(table.getByRole("cell")).toHaveCount(5);
  for (const cell of await table.getByRole("cell").all()) {
    await expect(cell).toHaveText("Aucun interrupteur pour cette fonctionnalité : elle reste fermée partout.");
  }
  // No market feature's own table; from Stage 2A, the AI workflows' table beside it (ai-switches.spec.ts).
  await expect(page.getByRole("table")).toHaveCount(2);
  await expect(page.getByRole("table").nth(1)).toHaveAccessibleName("Les traitements d’IA, pour tout Mon Bro");
  await expect(page.getByRole("link", { name: "Créer un interrupteur" })).toHaveAttribute("href", "#new-switch");
  await expect(
    page.getByText(
      "Toute ouverture demande une portée, un aperçu des effets et un motif. Les contrôles des participations payantes restent applicables.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Prévisualiser un nouvel interrupteur" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S14-aucun-interrupteur", ["1280", "390"]);
  // Closing a locality no switch opens: already so, nothing to confirm, no history to offer.
  await mock(context, {
    ...SWITCHES,
    listFeatureSwitches: "example=web-switches-none",
    previewFeatureSwitch: "example=web-switch-in-place",
  });
  const form = page.getByRole("region", { name: "Prévisualiser un nouvel interrupteur" });
  await expect(form.getByRole("combobox", { name: "Portée" })).toHaveValue("locality:loc_ouagadougou");
  await form.getByRole("radio", { name: "Désactiver", exact: true }).check();
  await form.getByRole("button", { name: "Prévisualiser" }).click();
  await expect(title(page)).toHaveText("Aucun changement à appliquer");
  const none = page.getByRole("region", { name: "Aucun interrupteur applicable" });
  await expect(none).toContainText(
    "Aucun interrupteur n’ouvre cette fonctionnalité à cette portée : elle y est déjà fermée. Rien n’a été modifié.",
  );
  await expect(none).not.toContainText("Une portée plus étroite");
  await expect(page.getByRole("link", { name: "Consulter l’historique" })).toHaveCount(0);
  expect(await sent(CHANGES)).toEqual([]);
});

test("a switch asked for that's already in place says so, with nothing to confirm", async ({ page, context }) => {
  await open(page, context, "/parametres/interrupteurs", { previewFeatureSwitch: "example=web-pissy-offers-off" });
  const form = page.getByRole("region", { name: "Prévisualiser un nouvel interrupteur" });
  await form.getByRole("combobox", { name: "Fonctionnalité" }).selectOption("offer_plans");
  await form.getByRole("combobox", { name: "Portée" }).selectOption("zone:zone_pissy");
  await form.getByRole("radio", { name: "Désactiver", exact: true }).check();
  await form.getByRole("button", { name: "Prévisualiser" }).click();
  await expect(title(page)).toHaveText("Aucun changement à appliquer");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Plans d’offre · Zone · Pissy · Ouagadougou", { exact: true })).toBeVisible();
  // No "Rien n’a été modifié" (F37): a preview that finds it so may follow the operator's own
  // attempt that got no answer and made it so (T54).
  await expect(page.getByRole("region", { name: "L’état demandé est déjà en place" })).toHaveText(
    /^L’état\sdemandé\sest\sdéjà\sen\splace\s*L’interrupteur\sexistant\sest\sdéjà\sdésactivé\.$/u,
  );
  await expect(page.getByRole("region", { name: "Interrupteur existant" })).toContainText(
    /État\sactuel\set\sdemandé\s*Désactivé\s*Dernière\smodification\s·\s\d.*L’historique\sindique\squi\sa\sfait\sce\schangement/u,
  );
  await expect(reasonField(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Enregistrer la modification" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Consulter l’historique" })).toHaveAttribute(
    "href",
    "/parametres/interrupteurs/historique",
  );
  expect(await sent(CHANGES)).toEqual([]);
  await accessible(page);
  await shoot(page, "S14-deja-en-place");
  await page.getByRole("button", { name: "Revenir aux interrupteurs" }).click();
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
});

test("a preview's time runs on the API's clock, and the page shows it out of date when it runs out (T1)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", { previewFeatureSwitch: "example=web-prices-off-soon" });
  await pricesOff(page).click();
  await expect(page.getByText(/^Aperçu\svalable\sencore\s[123]\s+s$/u)).toBeVisible();
  await reasonField(page).fill("Vérification.");
  await expect(title(page)).toHaveText("Aperçu d’interrupteur périmé", { timeout: 6000 });
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "L’aperçu n’est plus à jour" })).toHaveText(
    /^L’aperçu\sn’est\splus\sà\sjour\s*Le\sdélai\sde\sl’aperçu\sest\sdépassé,\sou\sl’interrupteur\sou\ssa\sportée\sont\schangé\.\sRecalculez\sles\seffets\savant\sde\sconfirmer\.$/u,
  );
  await expect(page.getByRole("region", { name: "Aperçu à recalculer" })).toContainText(
    /Aperçu\sinitial\s*\d.*Changement\sdemandé\s*Activé\s→\sDésactivé\s*Portée\sà\svérifier\s*Ouagadougou/u,
  );
  await expect(page.getByRole("textbox", { name: "Motif", exact: true })).toHaveValue("Vérification.");
  await expect(page.getByText("Votre motif est conservé pour le nouvel aperçu.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enregistrer la modification" })).toBeDisabled();
  await accessible(page);
  await shoot(page, "S14-apercu-perime");
  // The new preview is asked from the page's own out-of-date step, with the reason typed; focus
  // moves to the new step's title.
  // While it runs (held here for a moment), the page stays out of date: it never says a change
  // is on its way.
  await mock(context, SWITCHES);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === "/parametres/interrupteurs",
    async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    },
  );
  await page.getByRole("button", { name: "Prévisualiser à nouveau" }).click();
  await expect(page.getByRole("button", { name: "Prévisualiser à nouveau" })).toBeDisabled();
  await expect(title(page)).toHaveText("Aperçu d’interrupteur périmé");
  await expect(page.getByText("Enregistrement…")).toHaveCount(0);
  release();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(title(page)).toBeFocused();
  await expect(reasonField(page)).toHaveValue("Vérification.");
  await expect(page.getByText(/^Aperçu\svalable\sencore\s\d+\s+min/u)).toBeVisible();
  expect(await sent(PREVIEWS)).toHaveLength(2);
  expect(await sent(CHANGES)).toEqual([]);
});

test("a preview the API no longer takes is out of date; a switch already in place says so, not offered again", async ({
  page,
  context,
}) => {
  const stale = { ...SWITCHES, applyFeatureSwitch: "code=409, example=PREVIEW_STALE" };
  await open(page, context, "/parametres/interrupteurs", stale);
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  await page.getByRole("button", { name: "Enregistrer la modification" }).click();
  await expect(title(page)).toHaveText("Aperçu d’interrupteur périmé");
  await expect(page.getByRole("region", { name: "Aperçu à recalculer" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Prévisualiser à nouveau" })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  // Another operator switches it off meanwhile: the list read again behind the out-of-date preview says so.
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  await mock(context, { ...stale, listFeatureSwitches: "example=web-switches-prices-off" });
  await page.getByRole("button", { name: "Enregistrer la modification" }).click();
  await expect(title(page)).toHaveText("Aucun changement à appliquer");
  const done = page.getByRole("region", { name: "L’état demandé est déjà en place" });
  await expect(done).toContainText("L’interrupteur existant est déjà désactivé.");
  // A change was sent: the page doesn't say nothing was (T54).
  await expect(done).not.toContainText("Rien n’a été modifié");
  await expect(page.getByRole("button", { name: "Prévisualiser à nouveau" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Consulter l’historique" })).toHaveAttribute(
    "href",
    "/parametres/interrupteurs/historique",
  );
  await accessible(page);
});

test("a change that got no answer may have been made: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", { applyFeatureSwitch: "code=502" });
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  const confirm = page.getByRole("button", { name: "Enregistrer la modification" });
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText("la modification a peut-être été enregistrée");
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(reasonField(page)).toHaveValue("Vérification.");
  await confirm.click();
  await expect.poll(async () => (await sent(CHANGES)).length).toBe(2);
  const keys = (await sent(CHANGES)).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  await shoot(page, "S14-sans-reponse");
  // The reason edited: a new key, since the same key with another body is refused.
  await reasonField(page).fill("Vérification des prix.");
  await confirm.click();
  await expect.poll(async () => (await sent(CHANGES)).length).toBe(3);
  expect((await sent(CHANGES))[2]?.idempotencyKey).not.toBe(keys[0]);
});

test("a change in doubt keeps its preview when the time runs out, so its retry keeps the key (T1, T54)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", {
    previewFeatureSwitch: "example=web-prices-off-soon",
    applyFeatureSwitch: "code=502",
  });
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  const confirm = page.getByRole("button", { name: "Enregistrer la modification" });
  await confirm.click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  await expect(page.getByText("Délai de l’aperçu dépassé")).toBeVisible({ timeout: 6000 });
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect.poll(async () => (await sent(CHANGES)).length).toBe(2);
  const keys = (await sent(CHANGES)).map((r) => r.idempotencyKey);
  expect(keys[1]).toBe(keys[0]);
});

test("a refused retry after an attempt with no answer says the change may have been made (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", { applyFeatureSwitch: "code=502" });
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  const confirm = page.getByRole("button", { name: "Enregistrer la modification" });
  await confirm.click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  await mock(context, { ...SWITCHES, applyFeatureSwitch: "code=422, example=INVALID_REQUEST" });
  await reasonField(page).fill("Vérification des prix.");
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Cet envoi a été refusé" });
  await expect(problem).toContainText("la modification a peut-être été enregistrée");
  await expect(problem).toContainText("Consultez l’historique avant de recommencer.");
});

test("the history lists each change with who, when, the scope, before and after, and the reason; the newest leads back (F46)", async ({
  page,
  context,
}) => {
  // The list as it is after the newest change: Le Prix du Jour off at Ouagadougou.
  await open(page, context, "/parametres/interrupteurs/historique", {
    listFeatureSwitchChanges: "example=web-switch-history",
    listFeatureSwitches: "example=web-switches-prices-off",
    previewFeatureSwitch: "example=web-prices-on",
  });
  await expect(title(page)).toHaveText("Historique des interrupteurs");
  const rows = page
    .getByRole("table", { name: "Changements d’interrupteurs, du plus récent au plus ancien" })
    .getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText(
    /Ben\s·\s2\sdécembre\sà\s09:05\s*Le\sPrix\sdu\sJour\s·\sOuagadougou\s·\sActivé\s→\sDésactivé\s*Vérification\sdes\spublications\sde\sdémonstration\./u,
  );
  await expect(rows.nth(2)).toContainText(
    /Opérateur\s·\s1er\sdécembre\sà\s10:30\s*Trouve-moi\sça\s·\sCommerce\s·\sAlimentation\sWend\s·\sActivé\s→\sDésactivé/u,
  );
  await expect(rows.nth(3)).toContainText(
    /Le\sPrix\sdu\sJour\s·\sBoutique\s·\sMaison\sAwa\s·\sGounghin\s·\sAucun\sinterrupteur\sà\scette\sportée\s→\sDésactivé/u,
  );
  const back = page.getByRole("region", { name: "Revenir sur le changement" });
  await expect(back).toContainText("Dernier changement · Le Prix du Jour · Ouagadougou · Activé → Désactivé");
  await expect(back).toContainText(
    "Prévisualisez l’action inverse avec les données actuelles, puis saisissez un motif avant de confirmer.",
  );
  const link = back.getByRole("link", { name: "Prévisualiser le retour en arrière" });
  await expect(link).toHaveAttribute(
    "href",
    "/parametres/interrupteurs?apercu=daily_prices%3Alocality%3Aloc_ouagadougou%3Aon",
  );
  await expect(page.getByRole("link", { name: "Changements plus anciens" })).toHaveAttribute(
    "href",
    "/parametres/interrupteurs/historique?curseur=page-2",
  );
  await expect(page.getByRole("link", { name: "Interrupteurs" })).toHaveAttribute("aria-current", "true");
  await accessible(page);
  await shoot(page, "S14-historique");
  // The way back opens its preview; a reload shows the list, not another preview.
  await link.click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(page.getByRole("region", { name: "Changement envisagé" })).toContainText(
    /Avant\s*Désactivé\s*Après\s*Activé/u,
  );
  await expect.poll(() => new URL(page.url()).search).toBe("");
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "daily_prices", scope: "locality", scope_id: "loc_ouagadougou", enabled: "true" },
  ]);
});

test("the history's other states: older pages, no change yet, a newest change no switch can undo", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs/historique?curseur=page-2", {
    listFeatureSwitchChanges: "example=web-switch-history",
  });
  // An older page leads back to the newest, and offers no way back of its own.
  await expect(page.getByRole("region", { name: "Revenir sur le changement" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Revenir aux plus récents" })).toHaveAttribute(
    "href",
    "/parametres/interrupteurs/historique",
  );
  expect((await sent(CHANGES)).map((r) => r.path)).toEqual([`${CHANGES}?cursor=page-2`]);
  await mock(context, { listFeatureSwitchChanges: "example=empty" });
  await page.goto("/parametres/interrupteurs/historique");
  await expect(page.getByText("Aucun changement d’interrupteur enregistré pour l’instant.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S14-historique-vide", ["390"]);
  await mock(context, { listFeatureSwitchChanges: "example=web-switch-history-first" });
  await page.goto("/parametres/interrupteurs/historique");
  await expect(page.getByRole("row").nth(1)).toContainText(
    /Le\sPrix\sdu\sJour\s·\sZone\s·\sPissy\s·\sAucun\sinterrupteur\sà\scette\sportée\s→\sActivé/u,
  );
  await expect(page.getByRole("region", { name: "Revenir sur le changement" })).toHaveCount(0);
  await mock(context, { listFeatureSwitchChanges: "code=502" });
  await page.goto("/parametres/interrupteurs/historique");
  await expect(page.getByRole("alert", { name: "Historique indisponible" })).toContainText(
    /Historique\sindisponible\s*Le\sservice\sne\srépond\spas/u,
  );
  await shoot(page, "S14-historique-indisponible", ["390"]);
});

test("the team's access shows each operator masked: name, last two digits, roles, second factor, last sign-in (F55)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/droits", { listStudioStaff: "example=web-team" });
  await expect(title(page)).toHaveText("Accès de l’équipe");
  await expect(page.getByText("Les permissions portent sur les activités et les dossiers autorisés.")).toBeVisible();
  const rows = page.getByRole("table", { name: "Opérateurs de Founder Studio" }).getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText(
    /Ben\s*\+226\s••\s••\s••\s01\s*Administration\set\sFinances\s*Configuré\s*2\sdécembre\sà\s08:12/u,
  );
  await expect(rows.nth(2)).toContainText(
    /Debby\s*\+226\s••\s••\s••\s47\s*Support\s*Pas\sencore\sconfiguré\s*Aucune\sconnexion/u,
  );
  await expect(page.getByRole("region", { name: "Attribution des rôles" })).toContainText(
    "Les rôles sont attribués et retirés par le flux de travail ops du dépôt, pas depuis Founder Studio.",
  );
  // Read-only: nothing to press but the narrow bar's "Menu" and the sign-out.
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Accès de l’équipe" })).toHaveAttribute("aria-current", "page");
  await accessible(page);
  await shoot(page, "S14-droits");
  await mock(context, { listStudioStaff: "example=web-team-empty" });
  await page.goto("/parametres/droits");
  await expect(page.getByText("Aucun opérateur enregistré.")).toBeVisible();
  await shoot(page, "S14-droits-vide", ["390"]);
});

test("Paramètres opens the switches; the pages' loading and the API not answering", async ({ page, context }) => {
  await open(page, context, "/parametres");
  await expect(page).toHaveURL(/\/parametres\/interrupteurs$/u);
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
  await mock(context, { listFeatureSwitches: "wait=5" });
  const loading = page.goto("/parametres/interrupteurs");
  await expect(page.getByRole("status").filter({ hasText: "Chargement des interrupteurs…" })).toBeAttached();
  await loading;
  await mock(context, { listFeatureSwitches: "code=502" });
  await page.goto("/parametres/interrupteurs");
  await expect(page.getByRole("alert", { name: "Interrupteurs indisponibles" })).toContainText(
    /Interrupteurs\sindisponibles\s*Le\sservice\sne\srépond\spas/u,
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/parametres/interrupteurs");
  await shoot(page, "S14-interrupteurs-indisponibles", ["390"]);
  await mock(context, { listStudioStaff: "code=502" });
  await page.goto("/parametres/droits");
  await expect(page.getByRole("alert", { name: "Accès de l’équipe indisponible" })).toContainText(
    /Accès\sde\sl’équipe\sindisponible\s*Le\sservice\sne\srépond\spas/u,
  );
});

test("support sees no Paramètres; its pages show the refusal and keep the session (F47)", async ({ page, context }) => {
  await open(page, context, "/", { getStudioOverview: "example=web-support" });
  await expect(page.getByRole("link", { name: "Paramètres" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Interrupteurs" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Voir les interrupteurs" })).toHaveCount(0);
  expect(await sent("/v1/studio/feature-switches")).toEqual([]);
  for (const [path, operation] of [
    ["/parametres/interrupteurs", "listFeatureSwitches"],
    ["/parametres/interrupteurs/historique", "listFeatureSwitchChanges"],
    ["/parametres/droits", "listStudioStaff"],
  ] as const) {
    await mock(context, { getStudioOverview: "example=web-support", [operation]: "code=403, example=FORBIDDEN" });
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
    await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toContainText(
      /Votre\srôle\sSupport\sne\spermet\spas\sd’ouvrir\scet\sécran\.\s*Rôle\sactif\s·\sSupport/u,
    );
  }
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeDefined();
  await accessible(page);
});

test("a change refused for want of the administrator's role says so, and leads back to the switches (F47)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs");
  await mock(context, {
    ...SWITCHES,
    getStudioOverview: "example=web-support",
    previewFeatureSwitch: "code=403, example=FORBIDDEN",
  });
  await pricesOff(page).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("region", { name: "Cette action est réservée aux administrateurs." })).toContainText(
    /Votre\srôle\sSupport\sne\spermet\spas\sd’effectuer\scette\saction\.\s*Rôle\sactif\s·\sSupport\s*Référence\sreq_/u,
  );
  await page.getByRole("button", { name: "Revenir aux interrupteurs" }).click();
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
});

test("the overview's paid-joins panel, for administrators: simulated on dev, closed elsewhere (F47; T44)", async ({
  page,
  context,
}) => {
  await open(page, context, "/");
  const dev = page.getByRole("region", { name: "Participations payantes simulées désactivées" });
  await expect(dev).toContainText(/Partenaire\ssimulé\s·\stransactions\sde\stest\suniquement\./u);
  await expect(dev.getByRole("link", { name: "Voir les interrupteurs" })).toHaveAttribute(
    "href",
    "/parametres/interrupteurs",
  );
  await accessible(page);
  await shoot(page, "S01-bureau-participations");
  await mock(context, { ...SWITCHES, getStudioOverview: "example=web-prod" });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Participations payantes désactivées" })).toContainText(
    "Les environnements hors dev restent fermés aux participations payantes.",
  );
  await mock(context, { listFeatureSwitches: "example=web-switches-paid-on" });
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Participations payantes simulées activées · Ouagadougou" }),
  ).toBeVisible();
  // The switches not answering leave the panel out; the overview stands.
  await mock(context, { listFeatureSwitches: "code=502" });
  await page.goto("/");
  await expect(title(page)).toHaveText("Vue d’ensemble");
  await expect(page.getByRole("link", { name: "Voir les interrupteurs" })).toHaveCount(0);
});
