// S14's AI switches against the contract's mock, from Stage 2A (ai §17; T69; FQ59; the api lane's
// PR #212): the four AI workflows in a table of their own, each switched for Mon Bro as a whole and
// off where no switch is set; a preview that counts nobody and says what goes on without it; the
// change made with a reason, and its way back; turning one on outside `dev` refused before any
// reason (AI_LOCKED), as F38 refuses paid joins; and the history naming each AI change for Mon
// Bro. The table and the preview as handoff 4's part 2 draws them (F02 to F04; slice 6.2a of
// docs/plans/stage-2a-web-frames.md): each workflow's switch apart from what it does now, the budget's
// stop above them, and a preview of what stops, what stays and how to go back.
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { accessible, confirmedBy, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const PREVIEWS = "/v1/studio/feature-switch-previews";
const CHANGES = "/v1/studio/feature-switch-changes";

/** The page's answers: F56's switches with every AI workflow on, the voice turned off. */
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
const sent = async (path: string) => (await seenByApi()).filter((r) => r.path.split("?")[0] === path);
const aiTable = (page: Page) => page.getByRole("table", { name: "Les traitements d’IA, pour tout Mon Bro" });
/** A workflow's "Prévisualiser", named by the change it previews. */
const change = (page: Page, verb: "Activer" | "Désactiver", feature: string) =>
  page.getByRole("button", {
    name: `Prévisualiser ${verb === "Activer" ? "l’activation" : "la désactivation"} de ${feature} pour tout Mon Bro`,
    exact: true,
  });

const AI = [
  "Guidage de Trouve-moi ça",
  "Guidage des boutiques",
  "Transcription vocale",
  "Indexation sémantique du catalogue",
];

/** A shown element's box; the test fails where it has none. */
async function box(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.boundingBox();
  if (found === null) throw new Error("The element has no box: it isn't shown.");
  return found;
}

test("the AI workflows have a table of their own, each off where no switch is set, and none is a market feature (ai §17; T69)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", { listFeatureSwitches: "example=web-switches" });
  const region = page.getByRole("region", { name: "Intelligence artificielle", exact: true });
  // F02: the scope, Mon Bro as a whole on this environment, then each workflow's switch ("Aucun"
  // where none is set), what it does now, and its preview.
  await expect(region).toContainText("Portée IA · tout Mon Bro · environnement dev");
  const rows = aiTable(page).getByRole("row");
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0)).toHaveText(/^Traitement\s*Interrupteur\s*État\seffectif\s*Changement$/u);
  for (const [index, feature] of AI.entries()) {
    await expect(rows.nth(index + 1)).toHaveText(new RegExp(`^${feature}\\s*Aucun\\s*Désactivé\\s*Prévisualiser`, "u"));
    await expect(change(page, "Activer", feature)).toBeVisible();
  }
  // The market features keep their own tables, and a new switch offers none of the AI workflows: each
  // has one switch, for Mon Bro as a whole.
  for (const feature of AI) await expect(page.getByRole("region", { name: feature, exact: true })).toHaveCount(0);
  // On dev, no word of a refusal: turning one on is allowed there.
  await expect(region.getByText(/^Hors\sdev/u)).toHaveCount(0);
  const options = await page.getByRole("combobox", { name: "Fonctionnalité" }).locator("option").allTextContents();
  expect(options).toEqual([
    "Trouve-moi ça",
    "Le Prix du Jour",
    "Plans d’achat",
    "Plans d’offre",
    "Participations payantes",
  ]);
  await accessible(page);
  // The contract's own list: three on since 1 December, the voice turned off at 08:40.
  await mock(context, { listFeatureSwitches: "example=ai" });
  await page.goto("/parametres/interrupteurs");
  await expect(rows.nth(1)).toHaveText(/^Guidage\sde\sTrouve-moi\sça\s*Activé\s*En\sservice\s*Prévisualiser/u);
  await expect(rows.nth(3)).toHaveText(/^Transcription\svocale\s*Désactivé\s*Désactivé\s*Prévisualiser/u);
  await expect(rows.nth(4)).toHaveText(/^Indexation\ssémantique\sdu\scatalogue\s*Activé\s*En\sservice/u);
  await expect(change(page, "Activer", "Transcription vocale")).toBeVisible();
  await expect(change(page, "Désactiver", "Guidage des boutiques")).toBeVisible();
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia");
  // With no switch set anywhere (F41), the AI workflows' table is there too, each off.
  await mock(context, { listFeatureSwitches: "example=web-switches-none" });
  await page.goto("/parametres/interrupteurs");
  await expect(aiTable(page).getByRole("row")).toHaveCount(5);
  await expect(aiTable(page).getByRole("row").nth(3)).toHaveText(/^Transcription\svocale\s*Aucun\s*Désactivé/u);
});

test("turning an AI workflow off previews what goes on without it, counting nobody; the change is made with a reason and leads back (T69)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs");
  await change(page, "Désactiver", "Transcription vocale").click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Transcription vocale · Mon Bro", { exact: true })).toBeVisible();
  // F04: the change and its reason in one card, the way back under it; beside them what stops, what
  // stays and what the budget and the environment still decide.
  const asked = page.getByRole("region", { name: "Changement envisagé" });
  await expect(asked).toContainText(
    /^Changement\senvisagé\s*Environnement\s*dev\s*Avant\s*Activé\s*Après\s*Désactivé\s*Prise\sd’effet\s*À\sla\sconfirmation/u,
  );
  await expect(asked.getByRole("textbox", { name: "Motif de la décision" })).toBeVisible();
  await expect(asked.getByRole("button", { name: "Enregistrer la modification" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pour le réactiver" })).toHaveText(
    /^Pour\sle\sréactiver\s*Revenez\saux\sinterrupteurs,\sprévisualisez\sle\schangement\sinverse,\spuis\sconfirmez-le\savec\sun\smotif\.$/u,
  );
  await expect(page.getByRole("region", { name: "Ce qui s’arrête" })).toHaveText(
    /^Ce\squi\ss’arrête\s*La\stranscription\svocale\ssera\ssuspendue\.\sLes\senregistrements\svocaux\sen\sattente\sseront\ssupprimés\ssans\sêtre\stranscrits\.$/u,
  );
  await expect(page.getByRole("region", { name: "Ce qui reste disponible" })).toHaveText(
    /^Ce\squi\sreste\sdisponible\s*La\ssaisie\sau\sclavier\sreste\sdisponible\.$/u,
  );
  // What it stops comes first in the page's order, read before the reason and the confirmation; from
  // 960 points it stands at the right of the change, as F04 draws it.
  const headings = await page.locator("main h2").allTextContents();
  expect(headings.indexOf("Ce qui s’arrête")).toBeGreaterThanOrEqual(0);
  expect(headings.indexOf("Ce qui s’arrête")).toBeLessThan(headings.indexOf("Changement envisagé"));
  const stops = await box(page.getByRole("region", { name: "Ce qui s’arrête" }));
  const card = await box(asked);
  expect(stops.x).toBeGreaterThan(card.x + card.width);
  expect(stops.y).toBeLessThanOrEqual(card.y + 1);
  await expect(
    page.getByText(
      "Une activation reste sans effet sur les appels tant que le budget IA du mois est atteint. Hors dev, une activation est refusée.",
    ),
  ).toBeVisible();
  // No count, and none of the market features' words: nothing is kept "historique" by an AI switch.
  await expect(page.getByRole("region", { name: "Impact prévu" })).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("Boutiques concernées");
  await expect(page.locator("main")).not.toContainText("Les enregistrements historiques restent consultables.");
  await expect(page.getByRole("region", { name: "Étape suivante" })).toHaveCount(0);
  await expect(page.getByText(/^Aperçu\svalable\sencore\s\d+\s+min/u)).toBeVisible();
  await confirmedBy(page, page.getByRole("button", { name: "Enregistrer la modification", exact: true }));
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-apercu");
  await reasonField(page).fill("Essai du formulaire sans la voix");
  await page.getByRole("button", { name: "Enregistrer la modification" }).click();
  await expect(title(page)).toHaveText("Interrupteur modifié");
  await expect(title(page)).toBeFocused();
  await expect(page.getByRole("region", { name: "Transcription vocale · désactivé" })).toHaveText(
    /^Transcription\svocale\s·\sdésactivé\s*Désactivé\spour\stout\sMon\sBro\.\sLe\sformulaire,\sla\srecherche\spar\smots-clés\set\stoutes\sles\stransactions\scontinuent\ssans\sce\straitement\.$/u,
  );
  await expect(page.getByRole("region", { name: "Ce qui a changé" })).toContainText(
    /Avant\s*Activé\s*Après\s*Désactivé\s*Portée\s*Mon\sBro\s*Prise\sd’effet\s*\d/u,
  );
  await expect(page.getByRole("region", { name: "Ce qui a changé" })).not.toContainText("boutique");
  await expect(page.getByRole("region", { name: "Action enregistrée" })).toContainText(
    /Motif\s·\sEssai\sdu\sformulaire\ssans\sla\svoix/u,
  );
  const previews = await sent(PREVIEWS);
  expect(previews.map((r) => r.fields)).toEqual([
    { key: "ai_voice", scope: "platform", scope_id: "platform", enabled: "false" },
  ]);
  const changes = await sent(CHANGES);
  expect(changes).toHaveLength(1);
  expect(changes[0]?.fields).toEqual({ preview_id: "fsp_ai_voice_off", reason: "Essai du formulaire sans la voix" });
  expect(changes[0]?.idempotencyKey).toMatch(UUID);
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-modifie");
  // The way back: the voice turned on again for Mon Bro, previewed at once.
  await page.getByRole("button", { name: "Prévisualiser l’action inverse" }).click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "ai_voice", scope: "platform", scope_id: "platform", enabled: "false" },
    { key: "ai_voice", scope: "platform", scope_id: "platform", enabled: "true" },
  ]);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
  await expect(change(page, "Désactiver", "Transcription vocale")).toBeVisible();
});

test("turning an AI workflow on says what reaches the model on dev and that the month's budget stops it", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", {
    listFeatureSwitches: "example=ai",
    previewFeatureSwitch: "example=web-ai-voice-on",
    applyFeatureSwitch: "example=web-ai-voice-switched-on",
  });
  await change(page, "Activer", "Transcription vocale").click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(page.getByRole("region", { name: "Changement envisagé" })).toContainText(
    /Avant\s*Désactivé\s*Après\s*Activé/u,
  );
  await expect(page.getByRole("region", { name: "Pour le désactiver" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Ce qui s’arrête" })).toHaveCount(0);
  const impact = page.getByRole("region", { name: "Ce qui s’active" });
  await expect(impact).toContainText(
    /Ce\straitement\ssera\sactivé\spour\stout\sMon\sBro\.\sSur\sdev,\sseuls\sles\scas\ssynthétiques\sde\sl’évaluation\satteignent\sle\smodèle\s;\sles\sessais\sfaits\sdans\sl’app\sreçoivent\sdes\sréponses\ssimulées\.\sUne\sfois\sle\sbudget\sIA\sdu\smois\satteint,\saucun\smodèle\sn’est\sappelé\savant\sle\smois\ssuivant\./u,
  );
  // Its own words already say the budget stops it: F04's note is the turning off's alone.
  await expect(page.getByText(/^Une\sactivation\sreste\ssans\seffet/u)).toHaveCount(0);
  // The platform is the widest scope there is: nothing narrower to say about it.
  await expect(page.getByText(/^Une\sportée\splus\sétroite\sne\speut\sque\sfermer/u)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-apercu-activation", ["390", "1280"]);
  await reasonField(page).fill("Essai de la transcription avec des enregistrements synthétiques.");
  await page.getByRole("button", { name: "Enregistrer la modification" }).click();
  await expect(title(page)).toHaveText("Interrupteur modifié");
  await expect(page.getByRole("region", { name: "Transcription vocale · activé" })).toHaveText(
    /^Transcription\svocale\s·\sactivé\s*Activé\spour\stout\sMon\sBro\.$/u,
  );
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "ai_voice", scope: "platform", scope_id: "platform", enabled: "true" },
  ]);
  expect((await sent(CHANGES)).map((r) => r.fields)).toEqual([
    { preview_id: "fsp_ai_voice_on", reason: "Essai de la transcription avec des enregistrements synthétiques." },
  ]);
});

test("outside dev, turning an AI workflow on is refused before any reason, and turning one off is not (AI_LOCKED; FQ59)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", {
    getStudioOverview: "example=web-prod",
    listFeatureSwitches: "example=web-switches",
    previewFeatureSwitch: "code=409, example=AI_LOCKED",
  });
  // The list already says turning one on is refused outside dev, and turning one off is not; its
  // scope names production in words, as the preview does.
  await expect(page.getByRole("region", { name: "Intelligence artificielle", exact: true })).toContainText(
    "Portée IA · tout Mon Bro · production",
  );
  await expect(page.getByRole("region", { name: "Intelligence artificielle", exact: true })).toContainText(
    /Hors\sdev,\sactiver\sun\straitement\sest\srefusé\sjusqu’à\sl’accord\spour\sla\sproduction\s;\sle\sdésactiver\sreste\spossible\./u,
  );
  await change(page, "Activer", "Guidage de Trouve-moi ça").click();
  await expect(title(page)).toHaveText("Activation refusée");
  await expect(title(page)).toBeFocused();
  await expect(page.getByText("Guidage de Trouve-moi ça · Mon Bro", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Activation bloquée hors dev" })).toHaveText(
    /^Activation\sbloquée\shors\sdev\s*Ce\straitement\sd’IA\sreste\stel\squ’il\sétait\.\sAucun\sinterrupteur\sn’a\sété\scréé\sou\smodifié\.$/u,
  );
  await expect(page.getByRole("region", { name: "Activation demandée" })).toHaveText(
    /^Activation\sdemandée\s*Environnement\s*Production\s*État\sdemandé\s*Activé\s*État\seffectif\s*Désactivé\s*Hors\sdev,\sl’IA\sreste\sdésactivée\sjusqu’à\sl’accord\spour\sla\sproduction\.$/u,
  );
  const checks = page.getByRole("region", { name: "Contrôles requis" });
  await expect(checks).toContainText("Évaluation des modèles, avis juridique et accord pour la production à valider.");
  await expect(checks.getByRole("button", { name: "Activer ce traitement" })).toBeDisabled();
  await expect(page.getByText(/participations/iu)).toHaveCount(0);
  await expect(reasonField(page)).toHaveCount(0);
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "ai_request_guidance", scope: "platform", scope_id: "platform", enabled: "true" },
  ]);
  expect(await sent(CHANGES)).toEqual([]);
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-activation-bloquee");
  await page.getByRole("button", { name: "Revenir aux interrupteurs" }).click();
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
  // Outside dev, a workflow on stays switchable off: the preview comes as on dev.
  await mock(context, {
    getStudioOverview: "example=web-prod",
    listFeatureSwitches: "example=web-switches-ai-on",
    previewFeatureSwitch: "example=ai_voice_off",
  });
  await page.goto("/parametres/interrupteurs");
  await change(page, "Désactiver", "Transcription vocale").click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(reasonField(page)).toBeVisible();
});

test("an AI workflow's change refused at confirmation outside dev shows the same refusal, its switch as it is (AI_LOCKED)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", {
    getStudioOverview: "example=web-prod",
    listFeatureSwitches: "example=ai",
    previewFeatureSwitch: "example=web-ai-voice-on",
    applyFeatureSwitch: "code=409, example=AI_LOCKED",
  });
  await change(page, "Activer", "Transcription vocale").click();
  await reasonField(page).fill("Essai de la transcription avec des enregistrements synthétiques.");
  await page.getByRole("button", { name: "Enregistrer la modification" }).click();
  await expect(title(page)).toHaveText("Activation refusée");
  await expect(page.getByText("Transcription vocale · Mon Bro", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Activation demandée" })).toContainText(
    /État\sdemandé\s*Activé\s*État\seffectif\s*Désactivé/u,
  );
  expect(await sent(CHANGES)).toHaveLength(1);
});

test("the history names each AI change for Mon Bro, and the newest leads back (F46)", async ({ page, context }) => {
  await open(page, context, "/parametres/interrupteurs/historique", {
    listFeatureSwitchChanges: "example=web-switch-history-ai",
    listFeatureSwitches: "example=ai",
    previewFeatureSwitch: "example=web-ai-voice-on",
  });
  await expect(title(page)).toHaveText("Historique des interrupteurs");
  const rows = page
    .getByRole("table", { name: "Changements d’interrupteurs, du plus récent au plus ancien" })
    .getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText(
    /Ben\s·\s2\sdécembre\sà\s09:05\s*Transcription\svocale\s·\sMon\sBro\s·\sActivé\s→\sDésactivé\s*Essai\sdu\sformulaire\ssans\sla\svoix\./u,
  );
  await expect(rows.nth(2)).toContainText(
    /Indexation\ssémantique\sdu\scatalogue\s·\sMon\sBro\s·\sDésactivé\s·\saucun\sinterrupteur\s→\sActivé/u,
  );
  const back = page.getByRole("region", { name: "Revenir sur le changement" });
  await expect(back).toContainText("Dernier changement · Transcription vocale · Mon Bro · Activé → Désactivé");
  const link = back.getByRole("link", { name: "Prévisualiser le retour en arrière" });
  await expect(link).toHaveAttribute("href", "/parametres/interrupteurs?apercu=ai_voice%3Aplatform%3Aplatform%3Aon");
  await accessible(page);
  await link.click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(page.getByText("Transcription vocale · Mon Bro", { exact: true })).toBeVisible();
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "ai_voice", scope: "platform", scope_id: "platform", enabled: "true" },
  ]);
});

test("a link with an AI workflow at any scope but the platform previews nothing", async ({ page, context }) => {
  await open(page, context, "/parametres/interrupteurs?apercu=ai_voice%3Alocality%3Aloc_ouagadougou%3Aoff");
  await expect(title(page)).toHaveText("Interrupteurs de fonctionnalités");
  expect(await sent(PREVIEWS)).toEqual([]);
});

test("turning on a workflow no switch has set yet starts from off, with no switch", async ({ page, context }) => {
  await open(page, context, "/parametres/interrupteurs", {
    listFeatureSwitches: "example=web-switches",
    previewFeatureSwitch: "example=web-ai-voice-on",
  });
  await change(page, "Activer", "Transcription vocale").click();
  await expect(title(page)).toHaveText("Prévisualiser un interrupteur");
  await expect(page.getByRole("region", { name: "Changement envisagé" })).toContainText(
    /Avant\s*Désactivé\s·\saucun\sinterrupteur\s*Après\s*Activé/u,
  );
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "ai_voice", scope: "platform", scope_id: "platform", enabled: "true" },
  ]);
});

test("an AI workflow's preview the API no longer takes is out of date; turned off meanwhile, it says so (T1)", async ({
  page,
  context,
}) => {
  const stale = { ...SWITCHES, applyFeatureSwitch: "code=409, example=PREVIEW_STALE" };
  await open(page, context, "/parametres/interrupteurs", stale);
  await change(page, "Désactiver", "Transcription vocale").click();
  await reasonField(page).fill("Essai du formulaire sans la voix");
  await page.getByRole("button", { name: "Enregistrer la modification" }).click();
  await expect(title(page)).toHaveText("Aperçu d’interrupteur périmé");
  await expect(page.getByText("Transcription vocale · Mon Bro", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Aperçu à recalculer" })).toContainText(/Activé\s→\sDésactivé/u);
  await expect(page.getByRole("textbox", { name: "Motif", exact: true })).toHaveValue(
    "Essai du formulaire sans la voix",
  );
  await expect(page.getByRole("button", { name: "Prévisualiser à nouveau" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-apercu-perime", ["390"]);
  await page.getByRole("button", { name: "Annuler" }).click();
  // Another operator turns the voice off meanwhile: the list read again says so.
  await change(page, "Désactiver", "Transcription vocale").click();
  await reasonField(page).fill("Essai du formulaire sans la voix");
  await mock(context, { ...stale, listFeatureSwitches: "example=ai" });
  await page.getByRole("button", { name: "Enregistrer la modification" }).click();
  await expect(title(page)).toHaveText("Aucun changement à appliquer");
  const done = page.getByRole("region", { name: "L’état demandé est déjà en place" });
  await expect(done).toContainText("L’interrupteur existant est déjà désactivé.");
  await expect(done).not.toContainText("Rien n’a été modifié");
});

test("an AI workflow's change that got no answer may have been made: its retry sends the same key (T54)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", { applyFeatureSwitch: "code=502" });
  await change(page, "Désactiver", "Transcription vocale").click();
  await reasonField(page).fill("Essai du formulaire sans la voix");
  const confirm = page.getByRole("button", { name: "Enregistrer la modification" });
  await confirm.click();
  const problem = page.getByRole("alert").filter({ hasText: "Réponse non reçue" });
  await expect(problem).toContainText("la modification a peut-être été enregistrée");
  await expect(reasonField(page)).toHaveValue("Essai du formulaire sans la voix");
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-sans-reponse", ["390"]);
  await confirm.click();
  await expect.poll(async () => (await sent(CHANGES)).length).toBe(2);
  const keys = (await sent(CHANGES)).map((r) => r.idempotencyKey);
  expect(keys[0]).toMatch(UUID);
  expect(keys[1]).toBe(keys[0]);
});

test("turning off a workflow no switch has set is already so: the AI's words, nothing to confirm", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs?apercu=ai_voice%3Aplatform%3Aplatform%3Aoff", {
    listFeatureSwitches: "example=web-switches",
    previewFeatureSwitch: "example=web-switch-in-place",
  });
  await expect(title(page)).toHaveText("Aucun changement à appliquer");
  await expect(page.getByRole("region", { name: "Aucun interrupteur applicable" })).toContainText(
    /Aucun\sinterrupteur\sn’active\sce\straitement\s:\sil\sest\sdéjà\sdésactivé\spour\stout\sMon\sBro\.\sRien\sn’a\sété\smodifié\./u,
  );
  expect((await sent(PREVIEWS)).map((r) => r.fields)).toEqual([
    { key: "ai_voice", scope: "platform", scope_id: "platform", enabled: "false" },
  ]);
  expect(await sent(CHANGES)).toEqual([]);
});

test("with only the AI workflows switched, the market features keep F41's one table (F41)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", { listFeatureSwitches: "example=web-switches-ai-only" });
  await expect(page.getByRole("table", { name: "Les fonctionnalités, sans interrupteur" })).toBeVisible();
  await expect(aiTable(page).getByRole("row").nth(3)).toContainText(/Transcription\svocale\s*Activé/u);
  await expect(page.getByRole("table")).toHaveCount(2);
});

test("the month's AI budget reached stops every workflow whatever its switch says, with the way to the budget (ai §15.3; FQ98)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/interrupteurs", { getStudioOverview: "example=web-overview-ai-stopped" });
  const region = page.getByRole("region", { name: "Intelligence artificielle", exact: true });
  // F02: the stop above the table, with the way to the budget.
  await expect(region.getByRole("region", { name: "Budget IA du mois atteint" })).toHaveText(
    /^Budget\sIA\sdu\smois\satteint\s*Aucun\smodèle\sn’est\sappelé\savant\sle\smois\ssuivant,\smême\spour\sun\straitement\sactivé\sici\.\sLe\sformulaire,\sla\srecherche\spar\smots-clés\set\stoutes\sles\stransactions\scontinuent\.\s*Voir\sle\sbudget\sIA$/u,
  );
  await expect(region.getByRole("link", { name: "Voir le budget IA" })).toHaveAttribute(
    "href",
    "/parametres/ia/budget",
  );
  // Each workflow's switch stays as it is; what it does now says the budget stopped it, and the
  // change it offers is still its switch's.
  const rows = aiTable(page).getByRole("row");
  for (const [index, feature] of AI.entries()) {
    await expect(rows.nth(index + 1)).toHaveText(
      new RegExp(`^${feature}\\s*Activé\\s*Arrêté\\spar\\sle\\sbudget\\s*Prévisualiser`, "u"),
    );
  }
  await expect(change(page, "Désactiver", "Transcription vocale")).toBeVisible();
  // A workflow off says the budget is reached too.
  await mock(context, { getStudioOverview: "example=web-overview-ai-stopped", listFeatureSwitches: "example=ai" });
  await page.goto("/parametres/interrupteurs");
  await expect(rows.nth(3)).toHaveText(/^Transcription\svocale\s*Désactivé\s*Désactivé\s·\sbudget\satteint/u);
  await accessible(page);
  await shoot(page, "S14-interrupteurs-ia-budget-atteint", ["390", "1280"]);
  // Under the budget, no such card.
  await mock(context, SWITCHES);
  await page.goto("/parametres/interrupteurs");
  await expect(page.getByRole("region", { name: "Budget IA du mois atteint" })).toHaveCount(0);
  await expect(rows.nth(1)).toHaveText(/^Guidage\sde\sTrouve-moi\sça\s*Activé\s*En\sservice/u);
  // Not knowing whether the budget stopped them (the overview didn't answer), each row says only
  // what its switch says, and there's no band.
  await mock(context, { ...SWITCHES, getStudioOverview: "code=502" });
  await page.goto("/parametres/interrupteurs");
  await expect(page.getByRole("region", { name: "Budget IA du mois atteint" })).toHaveCount(0);
  await expect(rows.nth(1)).toHaveText(/^Guidage\sde\sTrouve-moi\sça\s*Activé\s*Activé\s*Prévisualiser/u);
});
