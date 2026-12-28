// S14's AI pages and À traiter's line against the contract's mock (ai §12.1, §15.3, §17; studio §10.4; FQ59,
// FQ63, FQ95, FQ98): Modèles et consignes with Workers AI's models and with the test adapter; Budget IA
// under its thresholds, past 80 % and stopped at 100 %, in US dollars, never in F CFA; À traiter's line once
// a threshold is crossed; who may read each page (admin; finance the budget), the refusal, the loading, the
// API not answering, and a provider's account id, token, endpoint and prompt text planted in the answers
// never reaching a page (T9, T57).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { PLANTED_AI } from "./ai-fixtures.ts";
import {
  accessible,
  fact,
  menu,
  mock,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  standsIn,
  studioSession,
} from "./helpers.ts";

const NBSP = "\u00A0";
const title = (page: Page) => page.getByRole("heading", { level: 1 });

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>> = {},
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await resetSeen();
  await page.goto(path);
}

/** Nothing planted in the answers reaches the page's HTML or its server components' payload (T9). */
async function nothingPlanted(page: Page): Promise<void> {
  const html = await page.content();
  for (const planted of [...Object.values(PLANTED_AI), "PLANTED"]) {
    expect(html).not.toContain(planted);
  }
}

const rows = (page: Page, table: string) =>
  page.getByRole("table", { name: table }).getByRole("rowgroup").nth(1).getByRole("row");

const thresholds = (page: Page) => page.getByRole("region", { name: "Seuils d’alerte" });
const STOPPED = "Budget atteint\u00a0: l’IA est arrêtée";

test("Modèles et consignes: one model per role and each mode's versions, read only (FQ59)", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/ia/modeles");
  await expect(title(page)).toHaveText("Modèles et consignes");
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  // Each role, its model, its provider and since when.
  await expect(rows(page, "Modèles actifs")).toHaveText([
    /^Compréhension\s*@cf\/ibm-granite\/granite-4\.0-h-micro\s*Cloudflare\sWorkers\sAI\s*1er\sdécembre\sà\s10\sh$/u,
    /^Recherche\ssémantique\s*@cf\/google\/embeddinggemma-2\s*Cloudflare\sWorkers\sAI\s*1er\sdécembre\sà\s10\sh$/u,
    /^Transcription\svocale\s*@cf\/openai\/whisper-large-v3-turbo\s*Cloudflare\sWorkers\sAI\s*1er\sdécembre\sà\s10\sh$/u,
  ]);
  // Le Prix du Jour's mode and a Plan d'offre's conditions join these once the contract's example has them.
  const coming = /Le Prix du Jour|Conditions d’un Plan d’offre/u;
  await expect(rows(page, "Consignes par mode").filter({ hasNotText: coming })).toHaveText([
    /^Trouve-moi ça\s*Version \d+\s*Version \d+$/u,
    /^Recherche dans Mes produits\s*Version \d+\s*Version \d+$/u,
    /^Offre privée\s*Version \d+\s*Version \d+$/u,
  ]);
  await expect(page.getByText(/^Lecture\sseule\s:\sun\schangement/u)).toContainText("évaluée puis approuvée");
  // The test adapter isn't answering here, the budget stopped nothing, and the page holds no control.
  await expect(page.getByText(/adaptateur de test/iu)).toHaveCount(0);
  await expect(page.getByText(/arrêtés par le budget/u)).toHaveCount(0);
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await expect(page.locator("main form")).toHaveCount(0);
  await standsIn(page, "Réglages", { back: "Technique" });
  expect((await seenByApi()).filter((seen) => seen.path === "/v1/studio/ai/models")).toHaveLength(1);
  await accessible(page);
  await shoot(page, "S14-ia-modeles-et-consignes");
});

test("Modèles et consignes while the test adapter answers: no provider, no cost", async ({ page, context }) => {
  await open(page, context, "/reglages/ia/modeles", { getStudioAiModels: "example=fake" });
  await expect(
    page.getByText(
      /^Les rôles servis par l’adaptateur de test n’appellent aucun fournisseur\s: leurs réponses sont fixes et ne coûtent rien\.$/u,
    ),
  ).toBeVisible();
  await expect(rows(page, "Modèles actifs")).toHaveText([
    /^Compréhension\s*fake\s*Adaptateur\sde\stest\s*30\snovembre\sà\s10\sh$/u,
    /^Recherche\ssémantique\s*fake\s*Adaptateur\sde\stest\s*30\snovembre\sà\s10\sh$/u,
    /^Transcription\svocale\s*fake\s*Adaptateur\sde\stest\s*30\snovembre\sà\s10\sh$/u,
  ]);
  await accessible(page);
  await shoot(page, "S14-ia-modeles-et-consignes-adaptateur-de-test");
});

test("Modèles et consignes while the month's budget stopped every call: one line says so", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/ia/modeles", { getStudioOverview: "example=web-overview-ai-stopped" });
  await expect(page.getByText("Appels aux modèles actuellement arrêtés par le budget IA du mois.")).toBeVisible();
  await expect(rows(page, "Modèles actifs")).toHaveCount(3);
  await accessible(page);
  await shoot(page, "S14-ia-modeles-et-consignes-budget-atteint", ["1280", "390"]);
});

test("Budget IA past 80 %: the month's figures in US dollars and each threshold's time (FQ95, FQ98)", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/ia/budget", { getStudioAiBudget: "example=past_80" });
  await expect(title(page)).toHaveText("Budget IA");
  const month = page.getByRole("region", { name: "Mois de décembre 2026" });
  await expect(fact(month, "Dépensé")).toHaveText(`21,00${NBSP}$${NBSP}US`);
  await expect(fact(month, "Budget du mois")).toHaveText(`25,00${NBSP}$${NBSP}US`);
  await expect(fact(month, "Part utilisée")).toHaveText(/^84\s%$/u);
  await expect(fact(month, "Remise à zéro")).toHaveText(/^1er\sjanvier\s2027 à 0\sh$/u);
  await expect(month).toContainText("réglage du serveur");
  // Each threshold crossed or not, and when (FQ98), then what the last one does.
  await expect(thresholds(page).getByRole("term")).toHaveText([/^50\s%$/u, /^80\s%$/u, /^100\s%$/u]);
  await expect(thresholds(page).getByRole("definition")).toHaveText([
    /^Franchi le 1er\sdécembre à 14\sh$/u,
    /^Franchi le 2\sdécembre à 07:30$/u,
    "Pas encore franchi",
  ]);
  await expect(thresholds(page)).toContainText(/À 100\s%, l’IA s’arrête jusqu’à la fin du mois\./u);
  await expect(thresholds(page)).toContainText("Les alertes s’affichent seulement dans Founder Studio");
  await expect(page.getByRole("region", { name: STOPPED })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Voir les traitements d’IA" })).toHaveCount(0);
  // US dollars only: no franc anywhere on the page (FQ95).
  await expect(page.locator("main")).not.toContainText(/F\sCFA|\bfrancs?\b/iu);
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await standsIn(page, "Réglages", { back: "Technique" });
  await accessible(page);
  await shoot(page, "S14-ia-budget");
});

test("Budget IA under every threshold: a cent rounded, the share to the hundredth", async ({ page, context }) => {
  await open(page, context, "/reglages/ia/budget", { getStudioAiBudget: "example=under" });
  const month = page.getByRole("region", { name: "Mois de décembre 2026" });
  await expect(fact(month, "Dépensé")).toHaveText(`0,03${NBSP}$${NBSP}US`);
  await expect(fact(month, "Part utilisée")).toHaveText(/^0,12\s%$/u);
  await expect(thresholds(page).getByRole("definition")).toHaveText([
    "Pas encore franchi",
    "Pas encore franchi",
    "Pas encore franchi",
  ]);
  await accessible(page);
  await shoot(page, "S14-ia-budget-sous-les-seuils");
});

test("Budget atteint: inference stopped since when, what stays, and when it resumes (FQ63, FQ98; T69)", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/ia/budget", { getStudioAiBudget: "example=stopped" });
  await expect(title(page)).toHaveText("Budget IA");
  const stopped = page.getByRole("region", { name: STOPPED });
  await expect(stopped).toHaveText(
    /^Budget atteint\s: l’IA est arrêtée\s*Depuis le 2\sdécembre à 08:30, aucun modèle n’est appelé\.\s*Le formulaire, la recherche par mots-clés du catalogue et toutes les transactions continuent\. Les indexations attendent la reprise\.\s*L’IA reprend d’elle-même le 1er\sjanvier\s2027 à 0\sh, pour chaque traitement encore activé\.\s*Voir les traitements d’IA$/u,
  );
  const link = stopped.getByRole("link", { name: "Voir les traitements d’IA" });
  await expect(link).toHaveAttribute("href", "/reglages/fonctions#ai");
  const month = page.getByRole("region", { name: "Mois de décembre 2026" });
  await expect(fact(month, "Dépensé")).toHaveText(`25,00${NBSP}$${NBSP}US`);
  // When it starts again is said once, with the stop.
  await expect(month.getByText("Remise à zéro")).toHaveCount(0);
  // Each threshold with its time at the stop too (FQ98).
  await expect(thresholds(page).getByRole("definition")).toHaveText([
    /^Franchi le 1er\sdécembre à 14\sh$/u,
    /^Franchi le 2\sdécembre à 07:30$/u,
    /^Franchi le 2\sdécembre à 08:30$/u,
  ]);
  await expect(thresholds(page)).not.toContainText("l’IA s’arrête jusqu’à la fin du mois");
  await accessible(page);
  await shoot(page, "S14-ia-budget-atteint");
  // The link goes to the workflows' own part of Fonctions.
  await link.click();
  await page.waitForURL((url) => url.pathname === "/reglages/fonctions" && url.hash === "#ai");
  await expect(page.locator("#ai")).toHaveText("Traitements d’IA");
  // Finance reads the stop, without the switches it may not read.
  await mock(context, { getStudioOverview: "example=web-finance", getStudioAiBudget: "example=stopped" });
  await page.goto("/reglages/ia/budget");
  await expect(stopped).toBeVisible();
  await expect(link).toHaveCount(0);
});

test("finance reads the budget and the use alone under Réglages; the models are refused, the session kept", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages", { getStudioOverview: "example=web-finance" });
  await expect(page).toHaveURL(/\/reglages\/ia$/u);
  await expect(menu(page).getByRole("link", { name: "Réglages" })).toHaveAttribute("href", "/reglages/ia");
  await expect(page.locator("main").getByRole("link")).toHaveText(["Budget IA", "Usage IA"]);
  await page.getByRole("link", { name: "Budget IA" }).click();
  await expect(title(page)).toHaveText("Budget IA");
  await standsIn(page, "Réglages", { back: "Technique" });
  await mock(context, { getStudioOverview: "example=web-finance", getStudioAiModels: "code=403, example=FORBIDDEN" });
  await page.goto("/reglages/ia/modeles");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toContainText(
    /Votre rôle est Finances\. Un administrateur peut vous donner cet accès\.\s*Référence\sreq_/u,
  );
  await accessible(page);
});

test("support sees neither page, and the budget's refusal names its roles (F47)", async ({ page, context }) => {
  await open(page, context, "/reglages", { getStudioOverview: "example=web-support" });
  await expect(page.getByRole("link", { name: "Budget IA" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Modèles et consignes" })).toHaveCount(0);
  await mock(context, { getStudioOverview: "example=web-support", getStudioAiBudget: "code=403, example=FORBIDDEN" });
  await page.goto("/reglages/ia/budget");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(
    page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Finances." }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir à la page À traiter" })).toBeVisible();
});

test("nothing the answers add beyond what the pages show reaches them: no account, token, endpoint or prompt (T9, T57)", async ({
  page,
  context,
}) => {
  await open(page, context, "/reglages/ia/modeles", { getStudioAiModels: "example=web-ai-models-planted" });
  await expect(rows(page, "Modèles actifs")).toHaveCount(3);
  await expect(rows(page, "Consignes par mode")).toHaveCount(3);
  await nothingPlanted(page);
  await mock(context, { getStudioAiBudget: "example=web-ai-budget-planted" });
  await page.goto("/reglages/ia/budget");
  await expect(thresholds(page).getByRole("definition")).toHaveCount(3);
  await nothingPlanted(page);
  await mock(context, { getStudioOverview: "example=web-overview-ai-planted" });
  await page.goto("/a-traiter");
  await expect(
    page.getByRole("region", { name: "Dépenses d’IA de décembre 2026 : seuil de 80 % franchi" }),
  ).toBeVisible();
  await nothingPlanted(page);
});

test("both pages' loading, and the API not answering or refusing the request", async ({ page, context }) => {
  for (const [path, operation, loading, unavailable] of [
    [
      "/reglages/ia/modeles",
      "getStudioAiModels",
      "Chargement des modèles et des consignes…",
      "Modèles et consignes indisponibles",
    ],
    ["/reglages/ia/budget", "getStudioAiBudget", "Chargement du budget IA…", "Budget IA indisponible"],
  ] as const) {
    await open(page, context, "/a-traiter", { [operation]: "wait=5" });
    const going = page.goto(path);
    await expect(page.getByRole("status").filter({ hasText: loading })).toBeAttached();
    await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
    await going;
    await mock(context, { [operation]: "code=502" });
    await page.goto(path);
    await expect(page.getByRole("alert", { name: unavailable })).toContainText(/Le\sservice\sne\srépond\spas/u);
    await expect(page.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", path);
    await mock(context, { [operation]: "code=422, example=INVALID_REQUEST" });
    await page.goto(path);
    await expect(page.getByRole("alert", { name: unavailable })).toContainText(/La\sdemande\sn’a\spas\sabouti/u);
    await expect(page.getByRole("alert", { name: unavailable })).toContainText(/Référence\sreq_/u);
  }
  await shoot(page, "S14-ia-budget-indisponible", ["390"]);
});

test("S01's line once a threshold is crossed leads to the budget (FQ98)", async ({ page, context }) => {
  await open(page, context, "/a-traiter", { getStudioOverview: "example=ai_spending" });
  // F01: one line under the title, its words and the way to the budget; what a threshold means is the
  // budget's to say.
  const line = page.getByRole("region", { name: "Dépenses d’IA de décembre 2026 : seuil de 80 % franchi" });
  await expect(line).toHaveText(/^Dépenses d’IA de décembre 2026\s:\sseuil de 80\s% franchi\s*Voir le budget IA$/u);
  await expect(line.getByRole("link", { name: "Voir le budget IA" })).toHaveAttribute("href", "/reglages/ia/budget");
  await expect(line).toHaveCSS("border-bottom-style", "solid");
  await accessible(page);
  await shoot(page, "S01-bureau-budget-ia");
  await line.getByRole("link", { name: "Voir le budget IA" }).click();
  await expect(title(page)).toHaveText("Budget IA");
});

test("S01's line at 100 % says inference stopped; finance gets its link; support and before a threshold, no line", async ({
  page,
  context,
}) => {
  await open(page, context, "/a-traiter", { getStudioOverview: "example=web-overview-ai-stopped" });
  // The same line, its words saying inference stopped.
  const stopped = page.getByRole("region", { name: "Budget IA de décembre 2026 atteint : l’IA est arrêtée" });
  await expect(stopped).toHaveText(/^Budget IA de décembre 2026 atteint\s:\sl’IA est arrêtée\s*Voir le budget IA$/u);
  await expect(stopped.getByRole("link", { name: "Voir le budget IA" })).toHaveAttribute("href", "/reglages/ia/budget");
  await accessible(page);
  await shoot(page, "S01-bureau-budget-ia-atteint", ["390"]);
  await mock(context, { getStudioOverview: "example=web-overview-ai-finance" });
  await page.goto("/a-traiter");
  await expect(
    page
      .getByRole("region", { name: "Dépenses d’IA de décembre 2026 : seuil de 80 % franchi" })
      .getByRole("link", { name: "Voir le budget IA" }),
  ).toBeVisible();
  // Support, who may not read the budget, never sees the line, even sent (FQ95).
  await mock(context, { getStudioOverview: "example=web-overview-ai-support" });
  await page.goto("/a-traiter");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/Dépenses d’IA|Budget IA/u)).toHaveCount(0);
  await mock(context, { getStudioOverview: "example=pilot" });
  await page.goto("/a-traiter");
  await expect(page.getByText(/Dépenses d’IA|Budget IA de/u)).toHaveCount(0);
});
