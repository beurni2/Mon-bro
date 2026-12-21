// Stage 2A, S14's AI pages and S01's line against the contract's mock (ai §12.1, §15.3, §17; FQ59,
// FQ63, FQ95, FQ98; the web lane's Stage 2A plan, slice 2): Modèles et consignes with Workers AI's
// models and with the test adapter; Budget IA under its thresholds, past 80 % and stopped at 100 %,
// in US dollars, never in F CFA; S01's line once a threshold is crossed; who may read each page
// (admin; finance the budget), the refusal, the loading, the API not answering, and a provider's
// account id, token, endpoint and prompt text planted in the answers never reaching a page (T9, T57).
// Built from the brand's components while handoff 4's part 2 has no frame (T50).
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { PLANTED_AI } from "./ai-fixtures.ts";
import { accessible, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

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

test("Modèles et consignes: one model per role and each mode's versions, read only (FQ59)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/ia/modeles");
  await expect(title(page)).toHaveText("Modèles et consignes");
  await expect(page.getByText("Founder Studio · Paramètres")).toBeVisible();
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  await expect(rows(page, "Modèles actifs")).toHaveText([
    /^Compréhension\s*Cloudflare\sWorkers\sAI\s*@cf\/ibm-granite\/granite-4\.0-h-micro\s*1er\sdécembre\sà\s10\sh$/u,
    /^Recherche\ssémantique\s*Cloudflare\sWorkers\sAI\s*@cf\/google\/embeddinggemma-2\s*1er\sdécembre\sà\s10\sh$/u,
    /^Transcription\svocale\s*Cloudflare\sWorkers\sAI\s*@cf\/openai\/whisper-large-v3-turbo\s*1er\sdécembre\sà\s10\sh$/u,
  ]);
  await expect(rows(page, "Consignes par mode")).toHaveText([
    /^Trouve-moi ça\s*Version \d+\s*Version \d+\s*.+$/u,
    /^Recherche dans Mes produits\s*Version \d+\s*Version \d+\s*.+$/u,
    /^Offre privée\s*Version \d+\s*Version \d+\s*.+$/u,
  ]);
  await expect(page.getByRole("region", { name: "Lecture seule" })).toContainText("évaluée puis approuvée");
  // The test adapter isn't answering here, and the page holds no control.
  await expect(page.getByRole("status", { name: "Adaptateur de test" })).toHaveCount(0);
  // No button and no form of the page's own: the page selector's, hidden from 960 points, apart.
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await expect(page.locator("main form:not(.page-picker-form)")).toHaveCount(0);
  await expect(page.locator('main form.page-picker-form[action="/rubrique"]')).toBeHidden();
  // Paramètres' tabs mark the page; the rail, Paramètres.
  await expect(page.getByRole("link", { name: "Modèles et consignes" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: "Paramètres" })).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("link", { name: "Budget IA" })).toHaveAttribute("href", "/parametres/ia/budget");
  expect((await seenByApi()).filter((seen) => seen.path === "/v1/studio/ai/models")).toHaveLength(1);
  await accessible(page);
  await shoot(page, "S14-ia-modeles-et-consignes");
});

test("Modèles et consignes while the test adapter answers: no provider, no cost", async ({ page, context }) => {
  await open(page, context, "/parametres/ia/modeles", { getStudioAiModels: "example=fake" });
  await expect(page.getByRole("status", { name: "Adaptateur de test" })).toContainText("n’appellent aucun fournisseur");
  await expect(rows(page, "Modèles actifs")).toHaveText([
    /^Compréhension\s*Adaptateur\sde\stest\s*fake\s*30\snovembre\sà\s10\sh$/u,
    /^Recherche\ssémantique\s*Adaptateur\sde\stest\s*fake\s*30\snovembre\sà\s10\sh$/u,
    /^Transcription\svocale\s*Adaptateur\sde\stest\s*fake\s*30\snovembre\sà\s10\sh$/u,
  ]);
  await accessible(page);
  await shoot(page, "S14-ia-modeles-et-consignes-adaptateur-de-test");
});

test("Budget IA past 80 %: the month's figures in US dollars and each threshold's time (FQ95, FQ98)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/ia/budget", { getStudioAiBudget: "example=past_80" });
  await expect(title(page)).toHaveText("Budget IA");
  // The highest threshold crossed comes first, with its time (FQ98).
  await expect(page.getByRole("region", { name: "Seuil de 80 % franchi le 2 décembre à 07:30" })).toContainText(
    "À 100 %, l’IA s’arrête jusqu’à la fin du mois.",
  );
  const month = page.getByRole("region", { name: "Mois de décembre 2026" });
  await expect(month).toContainText(
    new RegExp(
      `Budget du mois\\s*25,00${NBSP}\\$${NBSP}US\\s*Dépensé\\s*21,00${NBSP}\\$${NBSP}US\\s*Part utilisée\\s*84\\s%`,
      "u",
    ),
  );
  await expect(month).toContainText("Nouveau mois le 1er janvier 2027 à 0 h");
  await expect(rows(page, "Seuils d’alerte")).toHaveText([
    /^50\s%\s*1er\sdécembre\sà\s14\sh$/u,
    /^80\s%\s*2\sdécembre\sà\s07:30$/u,
    /^100\s%\s*Pas\sencore\sfranchi$/u,
  ]);
  await expect(page.getByRole("region", { name: "Alertes" })).toContainText("n’arrivent que dans Founder Studio");
  await expect(page.getByRole("region", { name: "Montant du budget" })).toContainText("réglage du serveur");
  await expect(page.getByRole("status", { name: "Budget atteint : l’IA est arrêtée" })).toHaveCount(0);
  // US dollars only: no franc anywhere on the page (FQ95).
  await expect(page.locator("main")).not.toContainText(/F\sCFA|\bfrancs?\b/iu);
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Budget IA" })).toHaveAttribute("aria-current", "page");
  await accessible(page);
  await shoot(page, "S14-ia-budget");
});

test("Budget IA under every threshold: a cent rounded, the share to the hundredth", async ({ page, context }) => {
  await open(page, context, "/parametres/ia/budget", { getStudioAiBudget: "example=under" });
  await expect(page.getByRole("region", { name: "Mois de décembre 2026" })).toContainText(
    new RegExp(`Dépensé\\s*0,03${NBSP}\\$${NBSP}US\\s*Part utilisée\\s*0,12\\s%`, "u"),
  );
  await expect(rows(page, "Seuils d’alerte")).toHaveText([
    /^50\s%\s*Pas\sencore\sfranchi$/u,
    /^80\s%\s*Pas\sencore\sfranchi$/u,
    /^100\s%\s*Pas\sencore\sfranchi$/u,
  ]);
  await expect(page.getByRole("region", { name: /^Seuil de/u })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S14-ia-budget-sous-les-seuils");
});

test("Budget atteint: inference stopped since when, what stays, and when it resumes (FQ63, FQ98; T69)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/ia/budget", { getStudioAiBudget: "example=stopped" });
  const stopped = page.getByRole("status", { name: "Budget atteint : l’IA est arrêtée" });
  await expect(stopped).toContainText("Depuis le 2 décembre à 08:30, aucun modèle n’est appelé.");
  await expect(stopped).toContainText(
    "L’IA reprend d’elle-même le 1er janvier 2027 à 0 h, pour chaque fonction dont l’interrupteur est encore activé.",
  );
  await expect(stopped).toContainText(
    "Le formulaire, la recherche par mots-clés du catalogue et toutes les transactions continuent.",
  );
  await expect(page.getByRole("region", { name: "Mois de décembre 2026" })).toContainText(
    new RegExp(`Dépensé\\s*25,00${NBSP}\\$${NBSP}US\\s*Part utilisée\\s*100\\s%`, "u"),
  );
  await expect(page.getByText(/Nouveau mois le/u)).toHaveCount(0);
  // Stopped says more than the last crossing: no warning beside it.
  await expect(page.getByRole("region", { name: /^Seuil de/u })).toHaveCount(0);
  await expect(rows(page, "Seuils d’alerte")).toHaveText([
    /^50\s%\s*1er\sdécembre\sà\s14\sh$/u,
    /^80\s%\s*2\sdécembre\sà\s07:30$/u,
    /^100\s%\s*2\sdécembre\sà\s08:30$/u,
  ]);
  await accessible(page);
  await shoot(page, "S14-ia-budget-atteint");
});

test("finance reads the budget alone under Paramètres; the models are refused, the session kept", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres", { getStudioOverview: "example=web-finance" });
  await expect(page).toHaveURL(/\/parametres\/ia\/budget$/u);
  await expect(title(page)).toHaveText("Budget IA");
  await expect(page.getByRole("link", { name: "Paramètres" })).toHaveAttribute("href", "/parametres/ia/budget");
  await expect(page.getByRole("link", { name: "Interrupteurs" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Modèles et consignes" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Accès de l’équipe" })).toHaveCount(0);
  await mock(context, { getStudioOverview: "example=web-finance", getStudioAiModels: "code=403, example=FORBIDDEN" });
  await page.goto("/parametres/ia/modeles");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toContainText(
    /Votre\srôle\sFinances\sne\spermet\spas\sd’ouvrir\scet\sécran\.\s*Rôle\sactif\s·\sFinances\s*Référence\sreq_/u,
  );
  await accessible(page);
});

test("support sees neither page, and the budget's refusal names its roles (F47)", async ({ page, context }) => {
  await open(page, context, "/", { getStudioOverview: "example=web-support" });
  await expect(page.getByRole("link", { name: "Budget IA" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Modèles et consignes" })).toHaveCount(0);
  await mock(context, { getStudioOverview: "example=web-support", getStudioAiBudget: "code=403, example=FORBIDDEN" });
  await page.goto("/parametres/ia/budget");
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(
    page.getByRole("region", { name: "Cet écran demande le rôle Administration ou Finances." }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir à la vue d’ensemble" })).toBeVisible();
});

test("nothing the answers add beyond what the pages show reaches them: no account, token, endpoint or prompt (T9, T57)", async ({
  page,
  context,
}) => {
  await open(page, context, "/parametres/ia/modeles", { getStudioAiModels: "example=web-ai-models-planted" });
  await expect(rows(page, "Modèles actifs")).toHaveCount(3);
  await expect(rows(page, "Consignes par mode")).toHaveCount(3);
  await nothingPlanted(page);
  await mock(context, { getStudioAiBudget: "example=web-ai-budget-planted" });
  await page.goto("/parametres/ia/budget");
  await expect(rows(page, "Seuils d’alerte")).toHaveCount(3);
  await expect(page.getByRole("region", { name: "Seuil de 80 % franchi le 2 décembre à 07:30" })).toBeVisible();
  await nothingPlanted(page);
  await mock(context, { getStudioOverview: "example=web-overview-ai-planted" });
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "Dépenses d’IA de décembre 2026 : seuil de 80 % franchi" }),
  ).toBeVisible();
  await nothingPlanted(page);
});

test("both pages' loading, and the API not answering or refusing the request", async ({ page, context }) => {
  for (const [path, operation, loading, unavailable] of [
    [
      "/parametres/ia/modeles",
      "getStudioAiModels",
      "Chargement des modèles et des consignes…",
      "Modèles et consignes indisponibles",
    ],
    ["/parametres/ia/budget", "getStudioAiBudget", "Chargement du budget IA…", "Budget IA indisponible"],
  ] as const) {
    await open(page, context, "/", { [operation]: "wait=5" });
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
  await open(page, context, "/", { getStudioOverview: "example=ai_spending" });
  const line = page.getByRole("region", { name: "Dépenses d’IA de décembre 2026 : seuil de 80 % franchi" });
  await expect(line).toContainText("À 100 %, l’IA s’arrête jusqu’à la fin du mois.");
  await expect(line.getByRole("link", { name: "Voir le budget IA" })).toHaveAttribute("href", "/parametres/ia/budget");
  await accessible(page);
  await shoot(page, "S01-bureau-budget-ia");
  await line.getByRole("link", { name: "Voir le budget IA" }).click();
  await expect(title(page)).toHaveText("Budget IA");
});

test("S01's line at 100 % says inference stopped; finance gets its link; support and before a threshold, no line", async ({
  page,
  context,
}) => {
  await open(page, context, "/", { getStudioOverview: "example=web-overview-ai-stopped" });
  // As S14's budget says it: a critical status.
  const stopped = page.getByRole("status", { name: "Budget IA de décembre 2026 atteint : l’IA est arrêtée" });
  await expect(stopped).toContainText("Aucun modèle n’est appelé jusqu’au mois prochain.");
  await expect(stopped.getByRole("link", { name: "Voir le budget IA" })).toHaveAttribute(
    "href",
    "/parametres/ia/budget",
  );
  await accessible(page);
  await shoot(page, "S01-bureau-budget-ia-atteint", ["390"]);
  await mock(context, { getStudioOverview: "example=web-overview-ai-finance" });
  await page.goto("/");
  await expect(
    page
      .getByRole("region", { name: "Dépenses d’IA de décembre 2026 : seuil de 80 % franchi" })
      .getByRole("link", { name: "Voir le budget IA" }),
  ).toBeVisible();
  // Support, who may not read the budget, never sees the line, even sent (FQ95).
  await mock(context, { getStudioOverview: "example=web-overview-ai-support" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/Dépenses d’IA|Budget IA/u)).toHaveCount(0);
  await mock(context, { getStudioOverview: "example=pilot" });
  await page.goto("/");
  await expect(page.getByText(/Dépenses d’IA|Budget IA de/u)).toHaveCount(0);
});
