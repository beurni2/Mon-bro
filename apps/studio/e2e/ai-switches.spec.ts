// S14's AI switches against the contract's mock (ai §17; studio §10.3; T44, T54, T69; FQ59, FQ98): the five
// AI workflows in a table of their own, each switched for Mon Bro as a whole and off where no switch is
// set; a preview that counts nobody and says what stops and what stays; the change made with a reason, and
// its way back; turning one on outside `dev` refused before any reason (AI_LOCKED), as paid joins are; the
// month's budget, which stops every model whatever the switches say; and the history.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, fact, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const HERE = "/reglages/fonctions";
const PREVIEWS = "/v1/studio/feature-switch-previews";
const CHANGES = "/v1/studio/feature-switch-changes";

/** The page's answers: the switches with every AI workflow on, the voice turned off. */
const SWITCHES = {
  listFeatureSwitches: "example=web-switches-ai-on",
  previewFeatureSwitch: "example=ai_voice_off",
  applyFeatureSwitch: "example=ai_voice_off",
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
/** What the change is for, under the page's title. */
const place = (page: Page) => page.locator(".page-head").getByRole("paragraph").first();
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const region = (page: Page) => page.getByRole("region", { name: "Traitements d’IA", exact: true });
const rowsOf = (page: Page) =>
  page.getByRole("table", { name: "Les traitements d’IA, pour tout Mon Bro" }).getByRole("row");
/** A workflow's button, named by the change it offers. */
const change = (page: Page, verb: "Activer" | "Désactiver", feature: string) =>
  page.getByRole("button", { name: `${verb} ${feature} · Mon Bro`, exact: true });
const confirmed = (page: Page, verb: "Activer" | "Désactiver") =>
  page.getByRole("button", { name: `${verb} le traitement`, exact: true });

const AI = [
  "Guidage de Trouve-moi ça",
  "Guidage du Prix du Jour",
  "Guidage des boutiques",
  "Transcription vocale",
  "Indexation sémantique du catalogue",
];

const VOICE_OFF = [{ key: "ai_voice", scope: "platform", scope_id: "platform", enabled: "false" }];
const VOICE_ON = [{ key: "ai_voice", scope: "platform", scope_id: "platform", enabled: "true" }];

test("the AI workflows have a table of their own, each off where no switch is set, and none is a market feature (ai §17; T69)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { listFeatureSwitches: "example=web-switches" });
  await expect(region(page)).toContainText("Pour tout Mon Bro, sur dev.");
  const rows = rowsOf(page);
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(0)).toHaveText(/^Traitement\s*État\s*Depuis\s*Action$/u);
  for (const [index, feature] of AI.entries()) {
    await expect(rows.nth(index + 1)).toHaveText(
      new RegExp(`^${feature}\\s*Désactivé · aucun interrupteur\\s*Activer`, "u"),
    );
    await expect(change(page, "Activer", feature)).toBeVisible();
  }
  // The market features keep their own table.
  await expect(
    page.getByRole("table", { name: "Fonctions, de la portée la plus large à la plus étroite" }).getByText("Mon Bro"),
  ).toHaveCount(0);
  // On dev, no word of a refusal: turning one on is allowed there.
  await expect(region(page).getByText(/Hors\sdev/u)).toHaveCount(0);
  await accessible(page);
  // The contract's own list: three on since 1 December, the voice turned off at 08:40.
  await mock(context, { listFeatureSwitches: "example=ai" });
  await page.goto(HERE);
  await expect(rows.nth(1)).toHaveText(/^Guidage de Trouve-moi ça\s*Activé\s*1er\sdécembre à .*Désactiver/u);
  await expect(rows.nth(2)).toHaveText(/^Guidage du Prix du Jour\s*Désactivé · aucun interrupteur\s*Activer/u);
  await expect(rows.nth(4)).toHaveText(/^Transcription vocale\s*Désactivé\s*\d.*08:40\s*Activer/u);
  await expect(rows.nth(5)).toHaveText(/^Indexation sémantique du catalogue\s*Activé/u);
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia");
  // With no switch set anywhere, the AI workflows' table is there too, each off.
  await mock(context, { listFeatureSwitches: "example=web-switches-none" });
  await page.goto(HERE);
  await expect(rows).toHaveCount(6);
  await expect(rows.nth(4)).toHaveText(/^Transcription vocale\s*Désactivé · aucun interrupteur/u);
});

test("turning an AI workflow off previews what stops and what stays, counting nobody; the change is made with a reason and leads back (T69)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE);
  await change(page, "Désactiver", "Transcription vocale").click();
  await expect(title(page)).toHaveText(/^Désactiver «\sTranscription vocale\s»$/u);
  await expect(title(page)).toBeFocused();
  await expect(place(page)).toHaveText("Mon Bro");
  await expect(what(page)).toContainText(/État\s*Activé → Désactivé\s*Prise d’effet\s*À la confirmation/u);
  await expect(fact(what(page), "Ce qui s’arrête")).toHaveText(
    "La transcription vocale sera suspendue. Les enregistrements vocaux en attente seront supprimés sans être transcrits.",
  );
  await expect(fact(what(page), "Ce qui reste disponible")).toHaveText("La saisie au clavier reste disponible.");
  await expect(what(page)).toContainText(
    "Le changement inverse reste possible ensuite, avec un nouvel aperçu et un motif.",
  );
  // No count, and none of the market features' words: nothing is kept "historique" by an AI switch.
  await expect(what(page)).not.toContainText("Boutiques concernées");
  await expect(what(page)).not.toContainText("Les enregistrements historiques restent consultables.");
  await expect(page.getByText(/^Aperçu\svalable\sencore\s\d+\s+min/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-apercu");
  await reasonField(page).fill("Essai du formulaire sans la voix");
  await confirmed(page, "Désactiver").click();
  await expect(title(page)).toHaveText("Changement enregistré");
  await expect(title(page)).toBeFocused();
  await expect(place(page)).toHaveText("Transcription vocale · Mon Bro");
  await expect(page.getByRole("region", { name: "Traitement désactivé" })).toHaveText(
    /^Traitement désactivé\s*Le formulaire, la recherche par mots-clés et toutes les transactions continuent sans lui\.$/u,
  );
  const main = page.locator("main");
  await expect(fact(main, "Enregistré")).toHaveText(/\d/u);
  await expect(fact(main, "Motif")).toHaveText("Essai du formulaire sans la voix");
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual(VOICE_OFF);
  const changes = await sent(CHANGES);
  expect(changes).toHaveLength(1);
  expect(changes[0]?.fields).toEqual({ preview_id: "fsp_ai_voice_off", reason: "Essai du formulaire sans la voix" });
  expect(changes[0]?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-modifie");
  // The way back: the voice turned on again for Mon Bro, previewed at once.
  await page.getByRole("button", { name: "Annuler ce changement" }).click();
  await expect(what(page)).toBeVisible();
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([...VOICE_OFF, ...VOICE_ON]);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(title(page)).toHaveText("Fonctions");
  await expect(change(page, "Désactiver", "Transcription vocale")).toBeVisible();
});

test("turning an AI workflow on says what reaches the model on dev and that the month's budget stops it", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, {
    listFeatureSwitches: "example=ai",
    previewFeatureSwitch: "example=web-ai-voice-on",
    applyFeatureSwitch: "example=web-ai-voice-switched-on",
  });
  await change(page, "Activer", "Transcription vocale").click();
  await expect(title(page)).toHaveText(/^Activer «\sTranscription vocale\s»$/u);
  await expect(what(page)).toContainText(/État\s*Désactivé → Activé/u);
  await expect(what(page)).not.toContainText("Ce qui s’arrête");
  await expect(what(page)).toContainText(
    /Ce traitement sera activé pour tout Mon Bro\. Sur dev, seuls les cas synthétiques de l’évaluation atteignent le modèle\s; les essais faits dans l’app reçoivent des réponses simulées\. Une fois le budget IA du mois atteint, aucun modèle n’est appelé avant le mois suivant\./u,
  );
  // The platform is the widest scope there is: nothing narrower to say about it.
  await expect(what(page)).not.toContainText("Une portée plus étroite");
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-apercu-activation", ["390", "1280"]);
  await reasonField(page).fill("Essai de la transcription avec des enregistrements synthétiques.");
  await confirmed(page, "Activer").click();
  await expect(title(page)).toHaveText("Changement enregistré");
  await expect(page.getByRole("region", { name: "Traitement activé" })).toHaveText(
    /^Traitement activé\s*Il est actif pour tout Mon Bro tant que le budget IA du mois n’est pas atteint\.$/u,
  );
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual(VOICE_ON);
  expect((await sent(CHANGES)).map((r) => r.fields)).toEqual([
    { preview_id: "fsp_ai_voice_on", reason: "Essai de la transcription avec des enregistrements synthétiques." },
  ]);
});

test("Le Prix du Jour's guidance is switched like the others: off, it says the buyers' keyboard search and prices stay (ai §8.1; T66, T69)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { previewFeatureSwitch: "example=web-ai-price-off" });
  await change(page, "Désactiver", "Guidage du Prix du Jour").click();
  await expect(title(page)).toHaveText(/^Désactiver «\sGuidage du Prix du Jour\s»$/u);
  await expect(fact(what(page), "Ce qui s’arrête")).toHaveText(
    "Les acheteurs ne pourront plus chercher un prix en décrivant le produit avec leurs mots ou au micro.",
  );
  await expect(fact(what(page), "Ce qui reste disponible")).toHaveText(
    "Les acheteurs cherchent toujours un produit au clavier, par mots-clés, et voient les mêmes prix.",
  );
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-prix-du-jour", ["390", "1280"]);
  // On `dev` no switch is set for it yet: turning it on starts from off.
  await mock(context, { listFeatureSwitches: "example=ai", previewFeatureSwitch: "example=web-ai-price-on" });
  await page.goto(HERE);
  await change(page, "Activer", "Guidage du Prix du Jour").click();
  await expect(title(page)).toHaveText(/^Activer «\sGuidage du Prix du Jour\s»$/u);
  await expect(what(page)).toContainText(/État\s*Désactivé · aucun interrupteur → Activé/u);
  await expect(what(page)).toContainText("Ce traitement sera activé pour tout Mon Bro.");
  await expect(confirmed(page, "Activer")).toBeVisible();
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "ai_price_guidance", scope: "platform", scope_id: "platform", enabled: "false" },
    { key: "ai_price_guidance", scope: "platform", scope_id: "platform", enabled: "true" },
  ]);
  expect(await sent(CHANGES)).toEqual([]);
});

test("outside dev, turning an AI workflow on is refused before any reason, and turning one off is not (AI_LOCKED; FQ59)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, {
    getStudioOverview: "example=web-prod",
    listFeatureSwitches: "example=web-switches",
    previewFeatureSwitch: "code=409, example=AI_LOCKED",
  });
  // The list already says turning one on is refused outside dev, and turning one off is not.
  await expect(region(page)).toContainText(
    /Pour tout Mon Bro, en production\. Hors dev, activer un traitement est refusé jusqu’à l’accord pour la production\s; le désactiver reste possible\./u,
  );
  await change(page, "Activer", "Guidage de Trouve-moi ça").click();
  await expect(title(page)).toHaveText("Activation refusée");
  await expect(title(page)).toBeFocused();
  await expect(place(page)).toHaveText("Guidage de Trouve-moi ça · Mon Bro");
  await expect(page.getByRole("region", { name: "Activation bloquée hors dev" })).toHaveText(
    /^Activation bloquée hors dev\s*Ce traitement d’IA reste tel qu’il était\. Aucun interrupteur n’a été créé ou modifié\.$/u,
  );
  await expect(fact(page.locator("main"), "État actuel")).toHaveText("Désactivé");
  await expect(fact(page.locator("main"), "Contrôles requis")).toHaveText(
    "Évaluation des modèles, avis juridique et accord pour la production à valider.",
  );
  await expect(page.getByRole("main").getByRole("button")).toHaveText(["Revenir aux fonctions"]);
  await expect(page.getByText(/participations/iu)).toHaveCount(0);
  await expect(reasonField(page)).toHaveCount(0);
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "ai_request_guidance", scope: "platform", scope_id: "platform", enabled: "true" },
  ]);
  expect(await sent(CHANGES)).toEqual([]);
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-activation-bloquee");
  await page.getByRole("button", { name: "Revenir aux fonctions" }).click();
  await expect(title(page)).toHaveText("Fonctions");
  // Outside dev, a workflow on stays switchable off: its preview comes, and says there's no way back yet.
  await mock(context, {
    getStudioOverview: "example=web-prod",
    listFeatureSwitches: "example=web-switches-ai-on",
    previewFeatureSwitch: "example=ai_voice_off",
  });
  await page.goto(HERE);
  await change(page, "Désactiver", "Transcription vocale").click();
  await expect(what(page)).toContainText("Hors dev, la réactivation est refusée jusqu’à l’accord pour la production.");
  await expect(what(page)).not.toContainText("Le changement inverse reste possible");
  // Once it's off, neither its outcome nor the history offers to turn it on again: that would only be refused.
  await reasonField(page).fill("Essai du formulaire sans la voix");
  await mock(context, {
    getStudioOverview: "example=web-prod",
    listFeatureSwitches: "example=ai",
    applyFeatureSwitch: "example=ai_voice_off",
  });
  await confirmed(page, "Désactiver").click();
  await expect(title(page)).toHaveText("Changement enregistré");
  await expect(page.getByRole("link", { name: "Voir l’historique" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Annuler ce changement" })).toHaveCount(0);
  await mock(context, {
    getStudioOverview: "example=web-prod",
    listFeatureSwitchChanges: "example=web-switch-history-ai",
  });
  await page.goto(`${HERE}/historique`);
  await expect(page.getByRole("row").nth(1)).toContainText("Transcription vocale · Mon Bro · Activé → Désactivé");
  await expect(page.getByRole("link", { name: "Annuler ce changement" })).toHaveCount(0);
});

test("an AI workflow's change refused at confirmation outside dev shows the same refusal, its switch as it is (AI_LOCKED)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, {
    getStudioOverview: "example=web-prod",
    listFeatureSwitches: "example=ai",
    previewFeatureSwitch: "example=web-ai-voice-on",
    applyFeatureSwitch: "code=409, example=AI_LOCKED",
  });
  await change(page, "Activer", "Transcription vocale").click();
  await reasonField(page).fill("Essai de la transcription avec des enregistrements synthétiques.");
  await confirmed(page, "Activer").click();
  await expect(title(page)).toHaveText("Activation refusée");
  await expect(place(page)).toHaveText("Transcription vocale · Mon Bro");
  await expect(fact(page.locator("main"), "État actuel")).toHaveText("Désactivé");
  expect(await sent(CHANGES)).toHaveLength(1);
});

test("the history names each AI change for Mon Bro, and the newest leads back", async ({ page, context }) => {
  await open(page, context, `${HERE}/historique`, {
    listFeatureSwitchChanges: "example=web-switch-history-ai",
    listFeatureSwitches: "example=ai",
    previewFeatureSwitch: "example=web-ai-voice-on",
  });
  await expect(title(page)).toHaveText("Historique des fonctions");
  const rows = page.getByRole("table", { name: "Historique des fonctions" }).getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText(
    /^Transcription vocale · Mon Bro · Activé → Désactivé\s*Essai du formulaire sans la voix\.\s*Ben · 2\sdécembre à 09:05/u,
  );
  await expect(rows.nth(2)).toContainText(
    "Indexation sémantique du catalogue · Mon Bro · Désactivé · aucun interrupteur → Activé",
  );
  const link = rows.nth(1).getByRole("link", { name: "Annuler ce changement" });
  await expect(link).toHaveAttribute("href", `${HERE}?apercu=ai_voice%3Aplatform%3Aplatform%3Aon`);
  await accessible(page);
  await link.click();
  await expect(title(page)).toHaveText(/^Activer «\sTranscription vocale\s»$/u);
  await expect(place(page)).toHaveText("Mon Bro");
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual(VOICE_ON);
});

test("a link with an AI workflow at any scope but the platform previews nothing", async ({ page, context }) => {
  await open(page, context, `${HERE}?apercu=ai_voice%3Alocality%3Aloc_ouagadougou%3Aoff`);
  await expect(title(page)).toHaveText("Fonctions");
  expect(await sent(PREVIEWS)).toEqual([]);
});

test("turning on a workflow no switch has set yet starts from off, with no switch", async ({ page, context }) => {
  await open(page, context, HERE, {
    listFeatureSwitches: "example=web-switches",
    previewFeatureSwitch: "example=web-ai-voice-on",
  });
  await change(page, "Activer", "Transcription vocale").click();
  await expect(fact(what(page), "État")).toHaveText("Désactivé · aucun interrupteur → Activé");
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual(VOICE_ON);
});

test("an AI workflow's preview the API no longer takes is out of date; turned off meanwhile, it says so (T1)", async ({
  page,
  context,
}) => {
  const stale = { ...SWITCHES, applyFeatureSwitch: "code=409, example=PREVIEW_STALE" };
  await open(page, context, HERE, stale);
  await change(page, "Désactiver", "Transcription vocale").click();
  await reasonField(page).fill("Essai du formulaire sans la voix");
  await confirmed(page, "Désactiver").click();
  await expect(page.getByRole("alert").filter({ hasText: "Aperçu périmé" })).toBeVisible();
  await expect(title(page)).toHaveText(/^Désactiver «\sTranscription vocale\s»$/u);
  await expect(place(page)).toHaveText("Mon Bro");
  await expect(reasonField(page)).toHaveValue("Essai du formulaire sans la voix");
  await expect(page.getByRole("button", { name: "Refaire l’aperçu" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-apercu-perime", ["390"]);
  await page.getByRole("button", { name: "Annuler" }).click();
  // Another operator turns the voice off meanwhile: the list read again says so.
  await change(page, "Désactiver", "Transcription vocale").click();
  await reasonField(page).fill("Essai du formulaire sans la voix");
  await mock(context, { ...stale, listFeatureSwitches: "example=ai" });
  await confirmed(page, "Désactiver").click();
  await expect(title(page)).toHaveText("Changement déjà en place");
  await expect(page.getByRole("region", { name: "L’interrupteur existant est déjà désactivé." })).toBeVisible();
  await expect(page.getByText(/Rien n’a été modifié/u)).toHaveCount(0);
});

test("an AI workflow's change that got no answer may have been made: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { applyFeatureSwitch: "code=502" });
  await change(page, "Désactiver", "Transcription vocale").click();
  await reasonField(page).fill("Essai du formulaire sans la voix");
  await confirmed(page, "Désactiver").click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText("le changement a peut-être été enregistré");
  await expect(reasonField(page)).toHaveValue("Essai du formulaire sans la voix");
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-sans-reponse", ["390"]);
  await confirmed(page, "Désactiver").click();
  await expect.poll(async () => (await sent(CHANGES)).length).toBe(2);
  const keys = (await sent(CHANGES)).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
});

test("turning off a workflow no switch has set is already so: the AI's words, nothing to confirm", async ({
  page,
  context,
}) => {
  await open(page, context, `${HERE}?apercu=ai_voice%3Aplatform%3Aplatform%3Aoff`, {
    listFeatureSwitches: "example=web-switches",
    previewFeatureSwitch: "example=web-switch-in-place",
  });
  await expect(title(page)).toHaveText("Changement déjà en place");
  await expect(page.getByRole("region", { name: "Aucun interrupteur ici" })).toContainText(
    /Aucun interrupteur n’active ce traitement\s: il est déjà désactivé pour tout Mon Bro\. Rien n’a été modifié\./u,
  );
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual(VOICE_OFF);
  expect(await sent(CHANGES)).toEqual([]);
});

test("with only the AI workflows switched, each market feature still has its line, closed everywhere", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { listFeatureSwitches: "example=web-switches-ai-only" });
  const features = page.getByRole("table", { name: "Fonctions, de la portée la plus large à la plus étroite" });
  await expect(features.getByRole("row")).toHaveCount(6);
  await expect(features.getByText("Partout", { exact: true })).toHaveCount(5);
  await expect(rowsOf(page).nth(4)).toContainText(/Transcription vocale\s*Activé/u);
});

test("the month's AI budget reached stops every workflow whatever its switch says, with the way to the budget (ai §15.3; FQ98)", async ({
  page,
  context,
}) => {
  await open(page, context, HERE, { getStudioOverview: "example=web-overview-ai-stopped" });
  const reached = page.getByRole("region", { name: "Budget IA du mois atteint" });
  await expect(reached).toHaveText(
    /^Budget IA du mois atteint\s*Aucun modèle n’est appelé avant le mois suivant, même pour un traitement activé ici\. Le formulaire, la recherche par mots-clés et toutes les transactions continuent\.\s*Voir le budget IA$/u,
  );
  await expect(reached.getByRole("link", { name: "Voir le budget IA" })).toHaveAttribute("href", "/reglages/ia/budget");
  // Each workflow on says the budget stopped it, and still offers its own switch's change.
  const rows = rowsOf(page);
  for (const [index, feature] of AI.entries()) {
    await expect(rows.nth(index + 1)).toHaveText(
      new RegExp(`^${feature}\\s*Activé · arrêté par le budget.*Désactiver`, "u"),
    );
  }
  await expect(change(page, "Désactiver", "Transcription vocale")).toBeVisible();
  // A workflow that's off is off by its switch.
  await mock(context, { getStudioOverview: "example=web-overview-ai-stopped", listFeatureSwitches: "example=ai" });
  await page.goto(HERE);
  await expect(rows.nth(4)).toHaveText(/^Transcription vocale\s*Désactivé\s*\d/u);
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-budget-atteint", ["390", "1280"]);
  // Under the budget, no such panel.
  await mock(context, SWITCHES);
  await page.goto(HERE);
  await expect(rows.nth(1)).toHaveText(/^Guidage de Trouve-moi ça\s*Activé\s*\d/u);
  await expect(reached).toHaveCount(0);
  // Not knowing whether the budget stopped them (the overview didn't answer), each row says only what its
  // switch says, there's no panel, and the page claims no environment.
  await mock(context, { ...SWITCHES, getStudioOverview: "code=502" });
  await page.goto(HERE);
  await expect(rows.nth(1)).toHaveText(/^Guidage de Trouve-moi ça\s*Activé\s*\d/u);
  await expect(reached).toHaveCount(0);
  await expect(region(page)).toContainText("Pour tout Mon Bro.");
});
