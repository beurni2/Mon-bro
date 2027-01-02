// S14 / Fonctions against the contract's mock (spec §19, §32, §40; studio §10.3, §14.1, §15; T1, T9, T13,
// T44, T54): the switches, a new one's own page, a change previewed then made with its reason, a preview
// out of date, a change already in place, paid joins refused outside `dev`, the history and its way back,
// the team's access, and the refused state for the other roles; with what Studio's server sent the API:
// the switch's fields, the change's Idempotency-Key kept across a retry of the same body, and the
// session's token.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import {
  accessible,
  fact,
  mock,
  plant,
  notTaken,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
} from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const HERE = "/reglages/fonctions";
const NEW = `${HERE}/nouveau`;
const PREVIEWS = "/v1/studio/feature-switch-previews";
const CHANGES = "/v1/studio/feature-switch-changes";

/** The page's answers: the switches, one's preview and its change, unless a test says otherwise. */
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
const what = (page: Page) => page.getByRole("region", { name: "Ce qui change" });
/** Where the change is, under the page's title. */
const place = (page: Page) => page.locator(".page-head").getByRole("paragraph").first();
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const pricesOff = (page: Page) =>
  page.getByRole("button", { name: "Désactiver Le Prix du Jour · Ouagadougou", exact: true });
const confirmOff = (page: Page) => page.getByRole("button", { name: "Désactiver la fonction", exact: true });
const features = (page: Page) =>
  page.getByRole("table", { name: "Fonctions, de la portée la plus large à la plus étroite" });

/** A new switch, from its own page's form to its preview. */
async function ask(page: Page, feature: string, where: string, state: "Activer" | "Désactiver"): Promise<void> {
  await page.getByRole("combobox", { name: "Fonction", exact: true }).selectOption(feature);
  await page.getByRole("combobox", { name: "Où", exact: true }).selectOption(where);
  await page.getByRole("radio", { name: state, exact: true }).check();
  await page.getByRole("button", { name: "Voir l’aperçu" }).click();
}

test("the switches list every feature from the widest scope to the narrowest, with paid joins simulated on dev", async ({
  page,
  context,
}) => {
  await open(page, context, HERE);
  await expect(title(page)).toHaveText("Fonctions");
  // The API's answer's time: "à 21 h" on the hour, "à 21:02" otherwise (T48).
  await expect(page.getByText(/^Dernière\sactualisation\s·\s.+\sà\s(?:\d\d:\d\d|\d{1,2}\s+h)$/u)).toBeVisible();
  await expect(
    page.getByText(
      "Une fonction est ouverte dans une boutique quand sa localité l’ouvre et qu’aucune zone, aucun commerce ni aucune boutique ne la ferme.",
    ),
  ).toBeVisible();
  const rows = features(page).getByRole("row");
  await expect(rows.nth(0)).toHaveText(/^Fonction\s*Où\s*État\s*Depuis\s*Action$/u);
  // Each line says its feature, where, its state, since when, and the change it offers: a zone's names its
  // locality, a boutique's its zone.
  await expect(rows.nth(1)).toHaveText(
    /^Trouve-moi ça\s*Localité · Ouagadougou\s*Activé\s*15\snovembre à 9\sh\s*Désactiver Trouve-moi ça · Ouagadougou$/u,
  );
  await expect(rows.nth(2)).toHaveText(
    /^Trouve-moi ça\s*Commerce · Alimentation Wend\s*Désactivé\s*1er\sdécembre à 10:30\s*Activer/u,
  );
  const line = (words: string) => rows.filter({ hasText: words });
  await expect(line("Boutique · Maison Awa · Gounghin")).toHaveText(/^Le Prix du Jour.*Désactivé/u);
  await expect(line("Zone · Pissy · Ouagadougou")).toHaveText(/^Plans d’offre.*Désactivé/u);
  // Each change's button names its feature and place for assistive technology.
  await expect(pricesOff(page)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Activer Plans d’offre · Pissy · Ouagadougou", exact: true }),
  ).toBeVisible();
  // On dev, paid joins run only against the simulated partner (T44).
  await expect(
    page.getByText(
      /^Sur dev, les participations payantes sont simulées\s: partenaire simulé, transactions de test uniquement\.$/u,
    ),
  ).toBeVisible();
  await standsIn(page, "Réglages", { tab: "Fonctions" });
  await expect(page.getByRole("link", { name: "Historique des changements" })).toHaveAttribute(
    "href",
    `${HERE}/historique`,
  );
  await expect(page.getByRole("link", { name: "Nouvel interrupteur" })).toHaveAttribute("href", NEW);
  await accessible(page);
  await shoot(page, "S14-interrupteurs");
});

test("outside dev, paid joins are locked, and turning them on is refused before any reason (T44)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, {
    getStudioOverview: "example=web-prod",
    previewFeatureSwitch: "code=409, example=PAID_JOINS_LOCKED",
  });
  await expect(page.getByText(/^Sur dev/u)).toHaveCount(0);
  await expect(
    page.getByText(
      /^Participations payantes\s: activation bloquée\. Le partenaire et les preuves requises doivent être validés\.$/u,
    ),
  ).toBeVisible();
  await page.getByRole("button", { name: "Activer Participations payantes · Ouagadougou", exact: true }).click();
  await expect(title(page)).toHaveText("Activation refusée");
  await expect(title(page)).toBeFocused();
  await expect(place(page)).toHaveText("Participations payantes · Ouagadougou");
  await expect(page.getByRole("region", { name: "Activation bloquée hors dev" })).toHaveText(
    /^Activation bloquée hors dev\s*Les participations payantes restent désactivées\. Aucun interrupteur n’a été créé ou modifié\.$/u,
  );
  await expect(fact(page.locator("main"), "État actuel")).toHaveText("Désactivé");
  await expect(fact(page.locator("main"), "Contrôles requis")).toHaveText(
    "Partenaire contractuel et preuves du parcours financier à valider.",
  );
  // Nothing to confirm: the way back is the only button.
  await expect(page.getByRole("main").getByRole("button")).toHaveText(["Revenir aux fonctions"]);
  await expect(reasonField(page)).toHaveCount(0);
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "paid_joins", scope: "locality", scope_id: "loc_ouagadougou", enabled: "true" },
  ]);
  expect(await sent(CHANGES)).toEqual([]);
  await accessible(page);
  await shoot(page, "S14-activation-bloquee");
  await page.getByRole("button", { name: "Revenir aux fonctions" }).click();
  await expect(title(page)).toHaveText("Fonctions");
});

test("a switch's preview shows before and after, who it touches and what it does, then the change is made with a reason", async ({
  page,
  context,
}) => {
  await open(page, context, HERE);
  await pricesOff(page).click();
  await expect(title(page)).toHaveText(/^Désactiver «\sLe Prix du Jour\s»$/u);
  await expect(title(page)).toBeFocused();
  await expect(place(page)).toHaveText("Ouagadougou");
  await expect(what(page)).toContainText(
    /État\s*Activé → Désactivé\s*Prise d’effet\s*À la confirmation\s*Boutiques concernées\s*6\s*Acheteurs concernés\s*14\s*Demandes ouvertes concernées\s*0/u,
  );
  await expect(what(page)).toContainText(
    "Les nouvelles publications seront suspendues. Les acheteurs ne verront plus les prix en cours des boutiques concernées, ni leurs réponses aux prix demandés. Les réservations déjà faites continuent. Les enregistrements historiques restent consultables.",
  );
  await expect(what(page)).toContainText(
    "Le changement inverse reste possible ensuite, avec un nouvel aperçu et un motif.",
  );
  await expect(page.getByText(/^Aperçu\svalable\sencore\s\d+\s+min/u)).toBeVisible();
  // Without a reason, nothing is sent, and the field says what it wants.
  await confirmOff(page).click();
  await expect(reasonField(page)).toBeFocused();
  await expect(page.getByText("Indiquez le motif de la décision, en 500 caractères au plus.")).toBeVisible();
  expect(await sent(CHANGES)).toEqual([]);
  await reasonField(page).fill("  Vérification des publications de démonstration.  ");
  await accessible(page);
  await shoot(page, "S14-apercu-d-un-interrupteur");
  await confirmOff(page).click();
  await expect(title(page)).toHaveText("Changement enregistré");
  await expect(title(page)).toBeFocused();
  await expect(place(page)).toHaveText("Le Prix du Jour · Ouagadougou");
  await expect(page.getByRole("region", { name: "Fonction désactivée" })).toHaveText(
    /^Fonction désactivée\s*Les nouvelles activités sont suspendues ici\.$/u,
  );
  const main = page.locator("main");
  await expect(fact(main, "Enregistré")).toHaveText(/^Ben · \d/u);
  await expect(fact(main, "Motif")).toHaveText("Vérification des publications de démonstration.");
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toHaveAttribute("href", `${HERE}/historique`);
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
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
  // The way back: the opposite at the same place, previewed at once, as from the list.
  await page.getByRole("button", { name: "Annuler ce changement" }).click();
  await expect(what(page)).toBeVisible();
  // The mock answers its one example whatever is asked; the request is what Studio decides.
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "daily_prices", scope: "locality", scope_id: "loc_ouagadougou", enabled: "false" },
    { key: "daily_prices", scope: "locality", scope_id: "loc_ouagadougou", enabled: "true" },
  ]);
  // A new change starts with no reason.
  await expect(reasonField(page)).toHaveValue("");
  expect(await sent(CHANGES)).toHaveLength(1);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(title(page)).toHaveText("Fonctions");
});

test("a change made leads back to the switches", async ({ page, context }) => {
  await open(page, context, HERE);
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification des publications de démonstration.");
  await confirmOff(page).click();
  await expect(title(page)).toHaveText("Changement enregistré");
  await page.getByRole("button", { name: "Revenir aux fonctions" }).click();
  await expect(title(page)).toHaveText("Fonctions");
  await expect(title(page)).toBeFocused();
  await expect(pricesOff(page)).toBeVisible();
  expect(await sent(CHANGES)).toHaveLength(1);
});

test("a new switch at a zone starts from no switch there, and a change made leads back to the list", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { previewFeatureSwitch: "example=web-pissy-prices-off" });
  await page.getByRole("link", { name: "Nouvel interrupteur" }).click();
  await page.waitForURL((url) => url.pathname === NEW);
  await expect(title(page)).toHaveText("Nouvel interrupteur");
  await expect(
    page.getByText(
      "Cet interrupteur ne remplace ni l’ajout des produits par les boutiques, ni les contrôles de compatibilité et de zone.",
    ),
  ).toBeVisible();
  await standsIn(page, "Réglages", { back: "Fonctions" });
  // The market features alone: each AI workflow has one switch, for Mon Bro as a whole.
  await expect(page.getByRole("combobox", { name: "Fonction", exact: true }).getByRole("option")).toHaveText([
    "Trouve-moi ça",
    "Le Prix du Jour",
    "Plans d’achat",
    "Plans d’offre",
    "Participations payantes",
  ]);
  await expect(page.getByRole("combobox", { name: "Où", exact: true })).toHaveValue("locality:loc_ouagadougou");
  await expect(page.getByRole("radio", { name: "Désactiver", exact: true })).toBeChecked();
  await accessible(page);
  await shoot(page, "S14-nouvel-interrupteur");
  await ask(page, "daily_prices", "zone:zone_pissy", "Désactiver");
  await expect(title(page)).toHaveText(/^Désactiver «\sLe Prix du Jour\s»$/u);
  await expect(title(page)).toBeFocused();
  await expect(place(page)).toHaveText("Zone · Pissy · Ouagadougou");
  await expect(what(page)).toContainText(/État\s*Aucun interrupteur → Désactivé/u);
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "daily_prices", scope: "zone", scope_id: "zone_pissy", enabled: "false" },
  ]);
  await reasonField(page).fill("Vérification des publications de démonstration.");
  await confirmOff(page).click();
  await expect(title(page)).toHaveText("Changement enregistré");
  // The page of its own form is done with: the way back is the list, at its own address.
  await page.getByRole("link", { name: "Revenir aux fonctions" }).click();
  await page.waitForURL((url) => url.pathname === HERE);
  await expect(title(page)).toHaveText("Fonctions");
});

test("turning a narrower scope on says it only closes, before and after", async ({ page, context }) => {
  await open(page, context, HERE, {
    previewFeatureSwitch: "example=web-pissy-offers-on",
    applyFeatureSwitch: "example=web-pissy-offers-switched-on",
  });
  await page.getByRole("button", { name: /^Activer\sPlans\sd’offre\s·\sPissy/u }).click();
  await expect(title(page)).toHaveText(/^Activer «\sPlans d’offre\s»$/u);
  await expect(place(page)).toHaveText("Zone · Pissy · Ouagadougou");
  await expect(what(page)).toContainText(/État\s*Désactivé → Activé/u);
  await expect(what(page)).toContainText(
    /Cet interrupteur ne fermera plus la fonction ici\. Une portée plus étroite ne peut que fermer\s: rien ne s’ouvrira si une portée plus large reste fermée\./u,
  );
  // Plans alone take nobody: paying needs its own switch (T44).
  await expect(what(page)).toContainText(
    /Les acheteurs ne pourront rejoindre un plan que si la fonction «\sParticipations payantes\s» est activée aussi\./u,
  );
  await reasonField(page).fill("Reprise des plans à Pissy.");
  await page.getByRole("button", { name: "Activer la fonction" }).click();
  await expect(title(page)).toHaveText("Changement enregistré");
  // The switch is on; whether the function is open there, the wider scopes say.
  await expect(page.getByRole("region", { name: "Interrupteur activé" })).toHaveText(
    /^Interrupteur activé\s*Une portée plus étroite ne peut que fermer\s: rien ne s’ouvrira si une portée plus large reste fermée\.$/u,
  );
});

test("closing Plans d'offre, or their payments, says what becomes of those running (T44; A14)", async ({
  page,
  context,
}) => {
  const kept =
    "Les plans déjà publiés vont jusqu’à leur date de fin avec les acheteurs qui ont payé. Si le minimum n’est pas atteint, leur argent leur revient. Les retraits et les remboursements continuent.";
  const off = (feature: string) =>
    page.getByRole("button", { name: `Désactiver ${feature} · Ouagadougou`, exact: true }).click();
  await open(page, context, HERE, {
    listFeatureSwitches: "example=web-switches-paid-on",
    previewFeatureSwitch: "example=web-offers-off",
  });
  await off("Plans d’offre");
  await expect(title(page)).toHaveText(/^Désactiver «\sPlans d’offre\s»$/u);
  await expect(what(page).getByRole("paragraph")).toContainText([
    "Les boutiques concernées ne pourront plus publier de Plan d’offre, et personne ne pourra plus rejoindre leurs plans.",
    kept,
  ]);
  await accessible(page);
  await shoot(page, "S14-desactiver-les-plans", ["1280", "390"]);
  await open(page, context, HERE, {
    listFeatureSwitches: "example=web-switches-paid-on",
    previewFeatureSwitch: "example=web-paid-off",
  });
  await off("Participations payantes");
  await expect(title(page)).toHaveText(/^Désactiver «\sParticipations payantes\s»$/u);
  await expect(what(page).getByRole("paragraph")).toContainText([
    "Personne ne pourra plus rejoindre un Plan d’offre ici. Les boutiques pourront encore en publier.",
    kept,
  ]);
  await expect(what(page)).not.toContainText("historiques");
});

test("closing Plans d'achat in a city stops buyers and shops; at a zone, its shops alone", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { previewFeatureSwitch: "example=web-buying-plans-off" });
  await page.getByRole("button", { name: "Désactiver Plans d’achat · Ouagadougou", exact: true }).click();
  await expect(title(page)).toHaveText(/^Désactiver «\sPlans d’achat\s»$/u);
  await expect(fact(what(page), "Plans d’achat concernés")).toHaveText("12");
  await expect(what(page).getByRole("paragraph")).toHaveText([
    "Personne ne pourra plus créer ni rejoindre un Plan d’achat ici. Les boutiques ne verront plus ces plans et ne pourront plus y répondre.",
    /^Les acheteurs voient toujours ceux qui existent\s: ils peuvent encore changer leurs zones, quitter un plan ou fermer le leur\. Les Plans d’offre qui répondent déjà à un Plan d’achat continuent\.$/u,
    "Le changement inverse reste possible ensuite, avec un nouvel aperçu et un motif.",
  ]);
  await accessible(page);
  await shoot(page, "S14-desactiver-les-plans-achat", ["1280", "390"]);

  await open(page, context, NEW, {
    previewFeatureSwitch: "example=web-pissy-buying-plans-off",
    applyFeatureSwitch: "example=web-pissy-buying-plans-switched-off",
  });
  await ask(page, "buying_plans", "zone:zone_pissy", "Désactiver");
  await expect(place(page)).toHaveText("Zone · Pissy · Ouagadougou");
  await expect(what(page)).not.toContainText("Acheteurs concernés");
  // None, said all the same: it's what this switch is about.
  await expect(fact(what(page), "Plans d’achat concernés")).toHaveText("0");
  await expect(what(page).getByRole("paragraph")).toHaveText([
    "Les boutiques concernées ne verront plus les Plans d’achat et ne pourront plus y répondre. Pour les acheteurs, rien ne change.",
    "Les Plans d’offre qui répondent déjà à un Plan d’achat continuent.",
    "Le changement inverse reste possible ensuite, avec un nouvel aperçu et un motif.",
  ]);
  await reasonField(page).fill("Essai à Pissy.");
  await confirmOff(page).click();
  await expect(page.getByRole("region", { name: "Fonction désactivée" })).toHaveText(
    /^Fonction désactivée\s*Les boutiques concernées ne voient plus les Plans d’achat\. Pour les acheteurs, rien ne change\.$/u,
  );

  await open(page, context, NEW, {
    listFeatureSwitches: "example=web-switches-none",
    previewFeatureSwitch: "example=web-buying-plans-on",
  });
  await ask(page, "buying_plans", "locality:loc_ouagadougou", "Activer");
  await expect(title(page)).toHaveText(/^Activer «\sPlans d’achat\s»$/u);
  await expect(what(page)).toContainText(
    "Les Plans d’achat en cours pourront de nouveau être rejoints dans les zones ouvertes, et leurs boutiques pourront y répondre.",
  );
});

test("a new switch whose preview fails keeps what was chosen, and says why", async ({ page, context }) => {
  await open(page, context, NEW, { previewFeatureSwitch: "code=502" });
  await ask(page, "offer_plans", "zone:zone_pissy", "Activer");
  const problem = page.getByRole("alert").filter({ hasText: "Aperçu indisponible" });
  await expect(problem).toContainText("Le service ne répond pas. Rien n’a été modifié.");
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Fonction", exact: true })).toHaveValue("offer_plans");
  await expect(page.getByRole("combobox", { name: "Où", exact: true })).toHaveValue("zone:zone_pissy");
  await expect(page.getByRole("radio", { name: "Activer", exact: true })).toBeChecked();
});

test("a new switch at a merchant or one of its branches: the merchant found by name, then the preview", async ({
  page,
  context,
}) => {
  await open(page, context, NEW, {
    listStudioShops: "example=awa",
    previewFeatureSwitch: "example=web-awa-branch-off",
  });
  const search = page.getByRole("search");
  const words = search.getByRole("searchbox", { name: "Commerce ou boutique (optionnel)" });
  await expect(words).toHaveAccessibleDescription(/^Pour un seul commerce ou une seule boutique, cherchez son nom/u);
  await words.fill("  awa ");
  await expect(page).toHaveURL(/\/reglages\/fonctions\/nouveau\?commerce=awa$/u);
  const found = search.locator("p:not(#merchant-search-help)");
  await expect(found).toHaveText(
    /^Résultats pour «\sawa\s»\s: choisissez le commerce ou une de ses boutiques dans «\sOù\s»\.$/u,
  );
  expect((await sent("/v1/studio/shops")).map((r) => r.path)).toEqual(["/v1/studio/shops?q=awa"]);
  const where = page.getByRole("combobox", { name: "Où", exact: true });
  await expect(where).toHaveValue("merchant:mer_maison_awa");
  await expect(where.locator("optgroup[label='Maison Awa'] option")).toHaveText([
    "Maison Awa · tout le commerce",
    "Maison Awa · Gounghin",
    "Boutique Awa · Pissy",
  ]);
  // The field keeps what's typed as it's typed, and the focus; what it found is said, once.
  await expect(words).toHaveValue("  awa ");
  await expect(words).toBeFocused();
  await expect(search.getByRole("status")).toHaveText(/^Résultats pour «\sawa\s»/u);
  // Emptied, the place chosen stays: the field is there to find it, no more.
  await where.selectOption("branch:br_boutique_awa_pissy");
  await words.fill("");
  await expect(page).toHaveURL(/\/reglages\/fonctions\/nouveau$/u);
  await expect(where).toHaveValue("branch:br_boutique_awa_pissy");
  await words.fill("  awa ");
  await expect(found).toBeVisible();
  await expect(where).toHaveValue("branch:br_boutique_awa_pissy");
  await resetSeen();
  await accessible(page);
  await shoot(page, "S14-nouvel-interrupteur-commerce", ["1280", "390"]);
  await ask(page, "requests", "branch:br_boutique_awa_pissy", "Désactiver");
  await expect(title(page)).toHaveText(/^Désactiver «\sTrouve-moi ça\s»$/u);
  await expect(place(page)).toHaveText("Boutique · Boutique Awa · Pissy");
  await expect(what(page)).toContainText(/État\s*Aucun interrupteur → Désactivé/u);
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "requests", scope: "branch", scope_id: "br_boutique_awa_pissy", enabled: "false" },
  ]);
  // What ends at once is said before it's confirmed, and what doesn't (studio §14.1; FQ46).
  await expect(what(page)).toContainText(
    "Les nouvelles demandes seront suspendues. Les boutiques concernées ne pourront plus répondre aux demandes ouvertes, et leurs offres en cours ne pourront plus être réservées. Les réservations déjà faites continuent.",
  );
  // One feature off among five leaves the shop's money alone.
  await expect(what(page)).not.toContainText("aucun versement");
});

test("the switch that may suspend a shop says that its money waits (T42)", async ({ page, context }) => {
  await open(page, context, `${HERE}?apercu=requests%3Abranch%3Abr_boutique_awa_pissy%3Aoff`, {
    listFeatureSwitches: "example=web-switches-awa-four-off",
    previewFeatureSwitch: "example=web-awa-branch-off",
  });
  await expect(title(page)).toHaveText(/^Désactiver «\sTrouve-moi ça\s»$/u);
  await expect(what(page)).toContainText(
    /Tant que chaque fonction est désactivée pour une boutique ou pour tout son commerce, l’argent de ses ventes en ligne attend\s: aucun versement ne part\./u,
  );
  await accessible(page);
  await shoot(page, "S14-derniere-fonction");
  // Suspended, and one turned on again: the same sentence says what the suspension's end changes.
  await mock(context, {
    ...SWITCHES,
    listFeatureSwitches: "example=web-switches-awa-suspended",
    previewFeatureSwitch: "example=web-awa-branch-on",
  });
  await page.goto(`${HERE}?apercu=requests%3Abranch%3Abr_boutique_awa_pissy%3Aon`);
  await expect(title(page)).toHaveText(/^Activer «\sTrouve-moi ça\s»$/u);
  await expect(what(page)).toContainText("aucun versement ne part.");
});

test("a merchant search that finds nothing, fails or finds more says so", async ({ page, context }) => {
  await open(page, context, `${NEW}?commerce=zzz`, { listStudioShops: "example=empty" });
  const found = page.getByRole("search").locator("p:not(#merchant-search-help)");
  const where = page.getByRole("combobox", { name: "Où", exact: true });
  await expect(found).toHaveText(/^Aucun commerce ne correspond à «\szzz\s»\.$/u);
  // The localities and zones stay offered.
  await expect(where).toHaveValue("locality:loc_ouagadougou");
  await mock(context, { ...SWITCHES, listStudioShops: "code=502" });
  await page.goto(`${NEW}?commerce=awa`);
  await expect(found).toHaveText("La recherche de commerces ne répond pas pour le moment. Réessayez.");
  await expect(where).toHaveValue("locality:loc_ouagadougou");
  await expect(page.locator("option[value^='merchant:'], option[value^='branch:']")).toHaveCount(0);
  // More merchants behind the first page: the page says to narrow the name.
  await mock(context, { ...SWITCHES, listStudioShops: "example=web-merchants-more" });
  await page.goto(`${NEW}?commerce=awa`);
  await expect(found).toHaveText(
    /^Premiers résultats pour «\sawa\s»\s: d’autres commerces correspondent, précisez le nom pour les voir\.$/u,
  );
  await expect(where).toHaveValue("merchant:mer_maison_awa");
  // One of its boutiques, when that is what was named: never the whole shop in its place.
  await page.goto(`${NEW}?commerce=boutique+awa`);
  await expect(where).toHaveValue("branch:br_boutique_awa_pissy");
  // Words outside the contract's 1 to 80 characters search nothing.
  await resetSeen();
  await page.goto(`${NEW}?commerce=${"a".repeat(81)}`);
  await expect(where).toBeVisible();
  await expect(found).toHaveCount(0);
  await page.goto(`${NEW}?commerce=%20%20`);
  await expect(where).toBeVisible();
  await expect(found).toHaveCount(0);
  expect(await sent("/v1/studio/shops")).toEqual([]);
});

test("the localities out of reach, a new switch still goes to a merchant found by name", async ({ page, context }) => {
  await open(page, context, NEW, { listStudioLocalities: "code=502", listStudioShops: "example=awa" });
  await expect(
    page.getByText(/^Les localités et les zones sont indisponibles\s: cherchez un commerce\.$/u),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Voir l’aperçu" })).toHaveCount(0);
  await page.goto(`${NEW}?commerce=awa`);
  await expect(page.getByRole("combobox", { name: "Où", exact: true })).toHaveValue("merchant:mer_maison_awa");
  await expect(page.getByRole("button", { name: "Voir l’aperçu" })).toBeVisible();
});

test("a merchant or a branch turned on with no switch there is already so, and no history names it", async ({
  page,
  context,
}) => {
  await open(page, context, `${NEW}?commerce=awa`, {
    listStudioShops: "example=awa",
    previewFeatureSwitch: "example=web-switch-in-place",
  });
  await ask(page, "requests", "merchant:mer_maison_awa", "Activer");
  await expect(title(page)).toHaveText("Changement déjà en place");
  await expect(title(page)).toBeFocused();
  await expect(place(page)).toHaveText("Trouve-moi ça · Commerce · Maison Awa");
  const none = page.getByRole("region", { name: "Aucun interrupteur ici" });
  await expect(none).toContainText(
    /Aucun interrupteur ne ferme cette fonction ici\s: elle y suit déjà les portées plus larges\. Rien n’a été modifié\.\s*Une portée plus étroite ne peut que fermer/u,
  );
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toHaveCount(0);
  await expect(reasonField(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S14-aucun-interrupteur-a-cette-portee");
  // The same for one of its branches, named as the search found it.
  await page.goto(`${NEW}?commerce=awa`);
  await ask(page, "requests", "branch:br_boutique_awa_pissy", "Activer");
  await expect(place(page)).toHaveText("Trouve-moi ça · Boutique · Boutique Awa · Pissy");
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
  await open(page, context, `${HERE}?apercu=requests%3Abranch%3Abr_boutique_awa_pissy%3Aoff`, {
    previewFeatureSwitch: "example=web-awa-branch-off",
    applyFeatureSwitch: "code=409, example=PREVIEW_STALE",
  });
  await expect(title(page)).toHaveText(/^Désactiver «\sTrouve-moi ça\s»$/u);
  await expect(place(page)).toHaveText("Boutique · Boutique Awa · Pissy");
  await reasonField(page).fill("Boutique fermée pour inventaire.");
  await confirmOff(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu périmé" })).toBeVisible();
  await expect(place(page)).toHaveText("Boutique · Boutique Awa · Pissy");
  await expect(page.getByRole("button", { name: "Refaire l’aperçu" })).toBeVisible();
  expect(await sent("/v1/studio/shops")).toEqual([]);
});

test("with no switch set anywhere, each feature has its line, closed everywhere, and a new switch is offered", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { listFeatureSwitches: "example=web-switches-none" });
  await expect(title(page)).toHaveText("Fonctions");
  await expect(features(page).getByRole("rowheader")).toHaveText([
    "Trouve-moi ça",
    "Le Prix du Jour",
    "Plans d’achat",
    "Plans d’offre",
    "Participations payantes",
  ]);
  for (const row of (await features(page).getByRole("row").all()).slice(1)) {
    await expect(row).toHaveText(/Partout\s*Désactivé · aucun interrupteur$/u);
  }
  await expect(features(page).getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Nouvel interrupteur" })).toHaveAttribute("href", NEW);
  await accessible(page);
  await shoot(page, "S14-aucun-interrupteur", ["1280", "390"]);
  // Closing a locality no switch opens: already so, nothing to confirm, no history to offer.
  await mock(context, {
    ...SWITCHES,
    listFeatureSwitches: "example=web-switches-none",
    previewFeatureSwitch: "example=web-switch-in-place",
  });
  await page.goto(NEW);
  await ask(page, "requests", "locality:loc_ouagadougou", "Désactiver");
  await expect(title(page)).toHaveText("Changement déjà en place");
  const none = page.getByRole("region", { name: "Aucun interrupteur ici" });
  await expect(none).toContainText(
    /Aucun interrupteur n’ouvre cette fonction ici\s: elle y est déjà fermée\. Rien n’a été modifié\./u,
  );
  await expect(none).not.toContainText("Une portée plus étroite");
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toHaveCount(0);
  expect(await sent(CHANGES)).toEqual([]);
});

test("a switch asked for that's already in place says so, with nothing to confirm", async ({ page, context }) => {
  await open(page, context, NEW, { previewFeatureSwitch: "example=web-pissy-offers-off" });
  await ask(page, "offer_plans", "zone:zone_pissy", "Désactiver");
  await expect(title(page)).toHaveText("Changement déjà en place");
  await expect(title(page)).toBeFocused();
  await expect(place(page)).toHaveText("Plans d’offre · Zone · Pissy · Ouagadougou");
  // No "Rien n’a été modifié": a preview that finds it so may follow the operator's own attempt that got
  // no answer and made it so (T54).
  await expect(page.getByRole("region", { name: "L’interrupteur existant est déjà désactivé." })).toHaveText(
    /^L’interrupteur existant est déjà désactivé\.\s*L’historique indique qui a fait ce changement, quand et pourquoi\.$/u,
  );
  await expect(fact(page.locator("main"), "Dernier changement")).toHaveText(/\d/u);
  await expect(reasonField(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toHaveAttribute("href", `${HERE}/historique`);
  expect(await sent(CHANGES)).toEqual([]);
  await accessible(page);
  await shoot(page, "S14-deja-en-place");
  await page.getByRole("link", { name: "Revenir aux fonctions" }).click();
  await page.waitForURL((url) => url.pathname === HERE);
  await expect(title(page)).toHaveText("Fonctions");
});

test("a preview's time runs on the API's clock, and the page shows it out of date when it runs out (T1)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { previewFeatureSwitch: "example=web-prices-off-soon" });
  await pricesOff(page).click();
  await expect(page.getByText(/^Aperçu\svalable\sencore\s[123]\s+s$/u)).toBeVisible();
  await reasonField(page).fill("Vérification.");
  await reasonField(page).blur();
  const stale = page.getByRole("alert").filter({ hasText: "Aperçu périmé" });
  await expect(stale).toHaveText(
    /^Aperçu périmé\s*Rien n’a été modifié\.\s*Le délai de l’aperçu est dépassé, ou la situation a changé\. Refaites l’aperçu avant de confirmer\.$/u,
    { timeout: 6000 },
  );
  await expect(stale.getByRole("heading")).toBeFocused();
  await expect(title(page)).toHaveText(/^Désactiver «\sLe Prix du Jour\s»$/u);
  await expect(what(page)).toHaveCount(0);
  await expect(reasonField(page)).toHaveValue("Vérification.");
  await expect(confirmOff(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S14-apercu-perime");
  // While the new preview is on its way (held here for a moment), the page stays out of date: it never
  // says a change is being recorded.
  await mock(context, SWITCHES);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === HERE,
    async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    },
  );
  await page.getByRole("button", { name: "Refaire l’aperçu" }).click();
  await expect(page.getByRole("button", { name: "Refaire l’aperçu" })).toBeDisabled();
  await expect(stale).toBeVisible();
  await expect(page.getByText("Enregistrement…")).toHaveCount(0);
  release();
  await expect(what(page)).toBeVisible();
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
  await open(page, context, HERE, stale);
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  await confirmOff(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu périmé" }).getByRole("heading")).toBeFocused();
  await expect(page.getByRole("button", { name: "Refaire l’aperçu" })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  // Another operator switches it off meanwhile: the list read again behind the out-of-date preview says so.
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  await mock(context, { ...stale, listFeatureSwitches: "example=web-switches-prices-off" });
  await confirmOff(page).click();
  await expect(title(page)).toHaveText("Changement déjà en place");
  await expect(page.getByRole("region", { name: "L’interrupteur existant est déjà désactivé." })).toBeVisible();
  // A change was sent: the page doesn't say nothing was (T54).
  await expect(page.getByText(/Rien n’a été modifié/u)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Refaire l’aperçu" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toHaveAttribute("href", `${HERE}/historique`);
  await accessible(page);
});

test("a change that got no answer may have been made: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { applyFeatureSwitch: "code=502" });
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  await confirmOff(page).click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText("le changement a peut-être été enregistré");
  await expect(problem.getByRole("heading")).toBeFocused();
  await expect(reasonField(page)).toHaveValue("Vérification.");
  // Nothing is left to cancel: the way back says where it goes.
  await expect(page.getByRole("button", { name: "Annuler" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Revenir aux fonctions" })).toBeVisible();
  await confirmOff(page).click();
  await expect.poll(async () => (await sent(CHANGES)).length).toBe(2);
  const keys = (await sent(CHANGES)).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
  await shoot(page, "S14-sans-reponse");
  // The reason edited: a new key, since the same key with another body is refused.
  await reasonField(page).fill("Vérification des prix.");
  await confirmOff(page).click();
  await expect.poll(async () => (await sent(CHANGES)).length).toBe(3);
  expect((await sent(CHANGES))[2]?.idempotencyKey).not.toBe(keys[0]);
});

test("a change in doubt keeps its preview when the time runs out, so its retry keeps the key (T1, T54)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, {
    previewFeatureSwitch: "example=web-prices-off-soon",
    applyFeatureSwitch: "code=502",
  });
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  await confirmOff(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  await expect(page.getByText("Délai de l’aperçu dépassé")).toBeVisible({ timeout: 6000 });
  await expect(what(page)).toBeVisible();
  await expect(confirmOff(page)).toBeEnabled();
  await confirmOff(page).click();
  await expect.poll(async () => (await sent(CHANGES)).length).toBe(2);
  const keys = (await sent(CHANGES)).map((r) => r.idempotencyKey);
  expect(keys[1]).toBe(keys[0]);
});

test("a refused retry after an attempt with no answer says the change may have been made (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { applyFeatureSwitch: "code=502" });
  await pricesOff(page).click();
  await reasonField(page).fill("Vérification.");
  await confirmOff(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Réponse non reçue" })).toBeVisible();
  await mock(context, { ...SWITCHES, applyFeatureSwitch: "code=422, example=INVALID_REQUEST" });
  await reasonField(page).fill("Vérification des prix.");
  await confirmOff(page).click();
  // The title says no more than this attempt's end, and the history says what became of the first.
  const problem = page.getByRole("alert").filter({ hasText: "Cet envoi n’a pas abouti" });
  await expect(page.getByText("Changement non enregistré")).toHaveCount(0);
  await expect(problem.getByRole("link", { name: "Voir l’historique" })).toHaveAttribute("href", `${HERE}/historique`);
  await notTaken(page, "Un envoi précédent est resté sans réponse\u00a0: il a peut-être été enregistré.");
});

test("while a change is on its way, nothing leads off its page, where its answer would be lost (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, NEW, { previewFeatureSwitch: "example=web-pissy-prices-off" });
  await ask(page, "daily_prices", "zone:zone_pissy", "Désactiver");
  await reasonField(page).fill("Vérification.");
  // Before it's sent, the way back is a link to the functions.
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveAttribute("href", HERE);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    (url) => url.pathname === NEW,
    async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    },
  );
  await confirmOff(page).click();
  await expect(page.getByRole("button", { name: "Enregistrement…" })).toBeDisabled();
  await expect(page.getByRole("link", { name: "Annuler" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Annuler" })).toBeDisabled();
  release();
  await expect(title(page)).toHaveText("Changement enregistré");
  expect(await sent(CHANGES)).toHaveLength(1);
});

test("the history lists each change with its place, before and after, its reason, who and when; the newest leads back", async ({
  page,
  context,
}) => {
  // The list as it is after the newest change: Le Prix du Jour off at Ouagadougou.
  await open(page, context, `${HERE}/historique`, {
    listFeatureSwitchChanges: "example=web-switch-history",
    listFeatureSwitches: "example=web-switches-prices-off",
    previewFeatureSwitch: "example=web-prices-on",
  });
  await expect(title(page)).toHaveText("Historique des fonctions");
  const rows = page.getByRole("table", { name: "Historique des fonctions" }).getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toHaveText(
    /^Le Prix du Jour · Ouagadougou · Activé → Désactivé\s*Vérification des publications de démonstration\.\s*Ben · 2\sdécembre à 09:05\s*Annuler ce changement$/u,
  );
  // An operator the API doesn't name is still said to be one.
  await expect(rows.nth(2)).toHaveText(
    /^Trouve-moi ça · Commerce · Alimentation Wend · Activé → Désactivé.*Opérateur · 1er\sdécembre à 10:30$/u,
  );
  await expect(rows.nth(3)).toContainText(
    "Le Prix du Jour · Boutique · Maison Awa · Gounghin · Aucun interrupteur → Désactivé",
  );
  // The newest change alone has its way back: a new preview of the opposite one.
  const link = page.getByRole("link", { name: "Annuler ce changement" });
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute("href", `${HERE}?apercu=daily_prices%3Alocality%3Aloc_ouagadougou%3Aon`);
  await standsIn(page, "Réglages", { back: "Fonctions" });
  await accessible(page);
  await shoot(page, "S14-historique");
  // The way back opens its preview; a reload shows the list, not another preview.
  await link.click();
  await expect(title(page)).toHaveText(/^Activer «\sLe Prix du Jour\s»$/u);
  // The page opens on a change, which the document's title doesn't say: the focus does (T51).
  await expect(title(page)).toBeFocused();
  await expect(what(page)).toContainText(/État\s*Désactivé → Activé/u);
  await expect.poll(() => new URL(page.url()).search).toBe("");
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "daily_prices", scope: "locality", scope_id: "loc_ouagadougou", enabled: "true" },
  ]);
});

test("the history's other states: older pages, no change yet, a newest change no switch can undo", async ({
  page,
  context,
}) => {
  await open(page, context, `${HERE}/historique`, { listFeatureSwitchChanges: "example=web-switch-history" });
  const pages = page.getByRole("navigation", { name: "Pages de la liste" });
  await pages.getByRole("link").click();
  await page.waitForURL((url) => url.searchParams.get("curseur") === "page-2");
  // An older page offers no way back of its own.
  await expect(page.getByRole("link", { name: "Annuler ce changement" })).toHaveCount(0);
  expect((await sent(CHANGES)).map((r) => r.path)).toEqual([CHANGES, `${CHANGES}?cursor=page-2`]);
  await mock(context, { listFeatureSwitchChanges: "example=empty" });
  await page.goto(`${HERE}/historique`);
  await expect(page.getByRole("region", { name: "Aucun changement" })).toBeVisible();
  await expect(pages).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S14-historique-vide", ["390"]);
  await mock(context, { listFeatureSwitchChanges: "example=web-switch-history-first" });
  await page.goto(`${HERE}/historique`);
  await expect(page.getByRole("row").nth(1)).toContainText(
    "Le Prix du Jour · Zone · Pissy · Aucun interrupteur → Activé",
  );
  await expect(page.getByRole("link", { name: "Annuler ce changement" })).toHaveCount(0);
  await mock(context, { listFeatureSwitchChanges: "code=502" });
  await page.goto(`${HERE}/historique`);
  await expect(page.getByRole("alert", { name: "Historique indisponible" })).toContainText(
    /Historique\sindisponible\s*Le\sservice\sne\srépond\spas/u,
  );
  await shoot(page, "S14-historique-indisponible", ["390"]);
});

test("the team's access shows each operator masked: name, last two digits, roles, second factor, last sign-in", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/equipe", { listStudioStaff: "example=web-team" });
  await expect(title(page)).toHaveText("Équipe et accès");
  await expect(
    page.getByText(
      "Les rôles sont attribués et retirés par le flux de travail ops du dépôt, pas depuis Founder Studio.",
    ),
  ).toBeVisible();
  const rows = page.getByRole("table", { name: "Opérateurs de Founder Studio" }).getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText(
    /Ben\s*\+226\s••\s••\s••\s01\s*Administration\set\sFinances\s*Configuré\s*2\sdécembre\sà\s08:12/u,
  );
  await expect(rows.nth(2)).toContainText(
    /Debby\s*\+226\s••\s••\s••\s47\s*Support\s*Pas\sencore\sconfiguré\s*Aucune\sconnexion/u,
  );
  // Read-only: nothing to press but the narrow bar's "Menu" and the sign-out.
  await expect(page.getByRole("main").getByRole("button")).toHaveCount(0);
  await standsIn(page, "Réglages", { tab: "Équipe et accès" });
  await accessible(page);
  await shoot(page, "S14-droits");
  await mock(context, { listStudioStaff: "example=web-team-empty" });
  await page.goto("/reglages/equipe");
  await expect(page.getByRole("region", { name: "Aucun opérateur" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await shoot(page, "S14-droits-vide", ["390"]);
});

test("the switches' and the team's loading, and the API not answering", async ({ page, context }) => {
  await open(page, context, "/reglages/fonctions");
  await expect(title(page)).toHaveText("Fonctions");
  await mock(context, { listFeatureSwitches: "wait=5" });
  const loading = page.goto("/reglages/fonctions");
  await expect(page.getByRole("status").filter({ hasText: "Chargement des fonctions…" })).toBeAttached();
  await loading;
  await mock(context, { listFeatureSwitches: "code=502" });
  await page.goto("/reglages/fonctions");
  await expect(page.getByRole("alert", { name: "Fonctions indisponibles" })).toContainText(
    /Fonctions\sindisponibles\s*Le\sservice\sne\srépond\spas/u,
  );
  await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", "/reglages/fonctions");
  await shoot(page, "S14-interrupteurs-indisponibles", ["390"]);
  await mock(context, { listStudioStaff: "code=502" });
  await page.goto("/reglages/equipe");
  await expect(page.getByRole("alert", { name: "Équipe et accès indisponible" })).toContainText(
    /Équipe\set\saccès\sindisponible\s*Le\sservice\sne\srépond\spas/u,
  );
});

test("support sees none of these pages; each shows the refusal and keeps the session (F47)", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages", { getStudioOverview: "example=web-support" });
  await expect(title(page)).toHaveText("Localités et zones");
  await expect(page.getByRole("link", { name: "Fonctions" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Équipe et accès" })).toHaveCount(0);
  expect(await sent("/v1/studio/feature-switches")).toEqual([]);
  for (const [path, operation] of [
    ["/reglages/fonctions", "listFeatureSwitches"],
    ["/reglages/fonctions/nouveau", "listFeatureSwitches"],
    ["/reglages/fonctions/historique", "listFeatureSwitchChanges"],
    ["/reglages/equipe", "listStudioStaff"],
  ] as const) {
    await mock(context, { getStudioOverview: "example=web-support", [operation]: "code=403, example=FORBIDDEN" });
    await page.goto(path);
    await expect(title(page)).toHaveText("Accès refusé");
    await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toContainText(
      /Votre rôle est Support\. Un administrateur peut vous donner cet accès\./u,
    );
  }
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeDefined();
  await accessible(page);
});

test("a change refused for want of the administrator's role says so, and leads back to the switches (F47)", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/fonctions");
  await mock(context, {
    ...SWITCHES,
    getStudioOverview: "example=web-support",
    previewFeatureSwitch: "code=403, example=FORBIDDEN",
  });
  await pricesOff(page).click();
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("region", { name: "Cette action est réservée aux administrateurs." })).toContainText(
    /Votre rôle est Support\. Un administrateur peut vous donner cet accès\.\s*Référence\sreq_/u,
  );
  await page.getByRole("button", { name: "Revenir aux fonctions" }).click();
  await expect(title(page)).toHaveText("Fonctions");
});
