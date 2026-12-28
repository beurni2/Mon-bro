// Réglages, Technique, Travail automatique, and À traiter's line that leads to it, against the contract's mock (spec §33; T6, T9,
// T13; docs/plans/stage-6-service-page.md): what waits, by what's missed; all going on, in one sentence; administrators
// alone; the loading, the API not answering, and nothing planted in the answers on the page.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { accessible, mock, plant, sentHtml, shoot, standsIn, studioSession } from "./helpers.ts";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const ADDRESS = "/reglages/ia/service";

async function open(
  page: Page,
  context: BrowserContext,
  path: string,
  choices: Readonly<Record<string, string>> = {},
): Promise<void> {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, choices);
  await page.goto(path);
}

test("what waits, the oldest first, with how much and since when; nothing to press", async ({ page, context }) => {
  await open(page, context, "/reglages/ia");
  await page.locator("main").getByRole("link", { name: "Travail automatique" }).click();
  await expect(title(page)).toHaveText("Travail automatique");
  await standsIn(page, "Réglages", { back: "Technique" });
  const late = page.getByRole("region", { name: "Ce qui attend" });
  await expect(late.getByRole("term")).toHaveText(["Remboursements", "Photos et documents envoyés"]);
  await expect(late.getByRole("definition")).toHaveText([
    /^2 en attente depuis le 2\sdécembre à 06:10$/u,
    /^1 en attente depuis le 2\sdécembre à 07:55$/u,
  ]);
  await expect(late).toContainText(/Mon Bro réessaie tout seul\. Si rien n’a bougé dans une heure, signalez-le/u);
  await expect(late.getByRole("button")).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S14-service");
});

test("one sentence when all goes on", async ({ page, context }) => {
  await open(page, context, ADDRESS, { getStudioServiceHealth: "example=well" });
  await expect(page.locator("main").getByText("Tout avance normalement.")).toBeVisible();
  await expect(page.getByText(/en attente|réessaie/u)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S14-service-tout-avance", ["390"]);
});

test("À traiter's line leads there, for administrators alone, and isn't there while all goes on", async ({
  page,
  context,
}) => {
  await open(page, context, "/a-traiter", { getStudioOverview: "example=late" });
  const line = page.getByRole("region", { name: /^Mon Bro a du retard depuis le 2\sdécembre à 06:10$/u });
  await expect(line).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-bureau-retard");
  await line.getByRole("link", { name: "Voir ce qui attend" }).click();
  await expect(title(page)).toHaveText("Travail automatique");
  for (const example of ["web-overview-late-support", "pilot"]) {
    await mock(context, { getStudioOverview: `example=${example}` });
    await page.goto("/a-traiter");
    await expect(title(page)).toHaveText("À traiter");
    await expect(page.getByText(/Mon Bro a du retard/u)).toHaveCount(0);
  }
});

test("finance doesn't see the page and is refused it, the session kept", async ({ page, context }) => {
  await open(page, context, "/reglages/ia", { getStudioOverview: "example=web-finance" });
  await expect(page.locator("main").getByRole("link")).toHaveText(["Budget IA", "Usage IA"]);
  await mock(context, {
    getStudioOverview: "example=web-finance",
    getStudioServiceHealth: "code=403, example=FORBIDDEN",
  });
  await page.goto(ADDRESS);
  await expect(title(page)).toHaveText("Accès refusé");
  await expect(page.getByRole("region", { name: "Cet écran est réservé aux administrateurs." })).toBeVisible();
});

test("the loading, the API not answering, and work this Studio has no words for yet", async ({ page, context }) => {
  await open(page, context, "/a-traiter", { getStudioServiceHealth: "wait=5" });
  const going = page.goto(ADDRESS);
  await expect(
    page.getByRole("status").filter({ hasText: "Chargement de ce que Mon Bro fait tout seul…" }),
  ).toBeAttached();
  await going;
  await mock(context, { getStudioServiceHealth: "code=502" });
  await page.goto(ADDRESS);
  const alert = page.getByRole("alert", { name: "Page indisponible" });
  await expect(alert).toContainText(/Le\sservice\sne\srépond\spas/u);
  await expect(alert.getByRole("link", { name: "Réessayer" })).toHaveAttribute("href", ADDRESS);
  await shoot(page, "S14-service-indisponible", ["390"]);
  await mock(context, { getStudioServiceHealth: "example=web-service-planted" });
  await page.goto(ADDRESS);
  await expect(page.getByRole("term")).toHaveText(["Autre travail de Mon Bro", "Versements aux boutiques"]);
  expect(await sentHtml(page)).not.toContain("PLANTED");
});
