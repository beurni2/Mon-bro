// S01 / Bureau against the contract's mock: the empty overview, the pilot's queues, access
// refused, the API not answering, the session's refresh and sign-out (ux §19, §27; ADR-008).
// Built from handoff 1's F47.
import { expect, test } from "@playwright/test";

import { accessible, mock, plant, resetSeen, seenByApi, shoot, studioSession } from "./helpers.ts";

test("the empty overview says there is nothing to handle, with the time of the data", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  await expect(page.getByText("Founder Studio · Marchés")).toBeVisible();
  // The mock's data are the specs' fixtures, and the page says so (F47's badge).
  await expect(page.getByText("Démonstration", { exact: true })).toBeVisible();
  await expect(page.getByText("Vos rôles : Administration")).toBeVisible();
  // One tile per queue, each saying there's nothing to handle (ux §19).
  const tiles = page.getByRole("list").filter({ has: page.getByRole("heading", { name: "Boutiques à examiner" }) });
  await expect(tiles.getByRole("listitem")).toHaveCount(2);
  await expect(tiles.getByRole("listitem").nth(0)).toHaveText(/Boutiques à examiner\s*0\s*Aucun dossier à traiter/u);
  await expect(tiles.getByRole("listitem").nth(1)).toHaveText(/Catalogue à compléter\s*0\s*Aucun dossier à traiter/u);
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  await expect(page.getByRole("link", { name: "Marchés" })).toHaveAttribute("aria-current", "page");
  // Destinations Stage 0 doesn't build are listed under words that say so, never as links (T49).
  await expect(page.getByText("Pas encore disponibles")).toBeVisible();
  await expect(page.getByRole("list", { name: "Pas encore disponibles" }).getByRole("listitem")).toHaveCount(6);
  await expect(page.getByRole("link", { name: /Finances/u })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S01-bureau-vide");
});

test("the pilot's overview counts branches and open cases", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=pilot" });
  await page.goto("/");
  await expect(page.getByText("Vos rôles : Administration et Finances")).toBeVisible();
  await expect(page.getByText("Aucun dossier à traiter")).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Boutiques à examiner" })).toHaveText(
    /Boutiques à examiner\s*1$/u,
  );
  await expect(page.getByRole("listitem").filter({ hasText: "Catalogue à compléter" })).toHaveText(
    /Catalogue à compléter\s*1$/u,
  );
  await expect(page.getByRole("region", { name: "Le marché" })).toContainText(/Boutiques actives\s*7/u);
  await accessible(page);
  await shoot(page, "S01-bureau");
});

test("a session without the Studio role sees access refused", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "code=403, example=FORBIDDEN" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Accès refusé" })).toBeVisible();
  await expect(page.getByText("Un administrateur peut vous attribuer un rôle.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Revenir à la connexion" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-bureau-refuse");
});

test("when the API doesn't answer, the overview says so and shows no figures", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  // A status the contract doesn't define: Prism answers outside the contract's error body.
  await mock(context, { getStudioOverview: "code=502" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vue d’ensemble indisponible" })).toBeVisible();
  await expect(page.getByText("Aucun dossier à traiter")).toHaveCount(0);
  await expect(page.getByText("Si le problème continue, prévenez un administrateur.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Réessayer" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-bureau-indisponible");
});

test("a refusal the page can't act on gives the request's reference, to quote to support", async ({
  page,
  context,
}) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "code=429, example=RATE_LIMITED" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vue d’ensemble indisponible" })).toBeVisible();
  await expect(page.getByText("La demande n’a pas abouti. Aucune donnée n’est affichée.")).toBeVisible();
  await expect(page.getByText(/^Référence req_/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-bureau-erreur-reference");
});

test("while the overview loads, a skeleton stands in, with nothing to press", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  // The test front holds the API's answer five seconds (e2e/api-front.ts).
  await mock(context, { getStudioOverview: "wait=5" });
  await page.goto("/", { waitUntil: "commit" });
  const loading = page.getByRole("status").filter({ hasText: "Chargement de la vue d’ensemble…" });
  await expect(loading).toBeAttached();
  await expect(page.locator(".loading .bone").first()).toBeVisible();
  await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
  await expect(page.locator(".loading").getByRole("link")).toHaveCount(0);
  await shoot(page, "S01-bureau-chargement", ["390", "1280"]);
  await expect(page.getByText("Aucun dossier à traiter").first()).toBeVisible({ timeout: 10_000 });
});

test("below 960 points the rail folds behind Menu, and Escape folds it again", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu" });
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("link", { name: "Marchés" })).toBeHidden();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("link", { name: "Marchés" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-bureau-menu-ouvert", ["390", "320", "390-200"]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("link", { name: "Marchés" }).focus();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(menu).toBeFocused();
});

test("the keyboard's focus ring shows on the forest rail", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  await page.keyboard.press("Tab"); // "Aller au contenu"
  await page.keyboard.press("Tab");
  const link = page.getByRole("link", { name: "Marchés" });
  await expect(link).toBeFocused();
  // Sunshine, #FFD447, against the forest rail (6.9:1), not forest on forest.
  expect(await link.evaluate((e) => getComputedStyle(e).outlineColor)).toBe("rgb(255, 212, 71)");
  await shoot(page, "S01-bureau-focus-rail", ["1280"]);
});

test("a page Studio doesn't have says so, and leads back to the overview", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  const response = await page.goto("/nulle-part");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Retour à la vue d’ensemble" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-introuvable");
});

test("a prefetch header doesn't get past the sign-in or the headers", async ({ request }) => {
  for (const headers of [{ "next-router-prefetch": "1" }, { purpose: "prefetch" }]) {
    const response = await request.get("/", { headers, maxRedirects: 0 });
    expect(response.status()).toBe(303);
    expect(response.headers()["location"]).toBe("/connexion");
    expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  }
});

test("an access token about to expire is refreshed before the page asks the API", async ({ page, context }) => {
  await plant(context, "__Host-mb_installation", "6f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f");
  await plant(context, "__Host-mb_session", studioSession(30));
  await resetSeen();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  const session = (await context.cookies()).find((c) => c.name === "__Host-mb_session");
  expect(decodeURIComponent(session?.value ?? "")).toContain("mock-access-token-ben-2");
  // The page asked the API with the refreshed token, not the one about to expire.
  const overview = (await seenByApi()).filter((r) => r.path === "/v1/studio/overview");
  expect(overview.map((r) => r.bearer)).toEqual(["mock-access-token-ben-2"]);
});

test("a session that can't be refreshed without its installation ends", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession(30));
  await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/connexion");
  await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
});

test("a rate-limited refresh keeps the session and the page", async ({ page, context }) => {
  await plant(context, "__Host-mb_installation", "6f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f");
  await plant(context, "__Host-mb_session", studioSession(30));
  await mock(context, { refreshSession: "code=429, example=RATE_LIMITED" });
  await page.goto("/");
  await expect(page.getByText("Aucun dossier à traiter").first()).toBeVisible();
  const session = (await context.cookies()).find((c) => c.name === "__Host-mb_session");
  expect(decodeURIComponent(session?.value ?? "")).toContain("mock-access-token-studio");
});

test("a refused refresh ends the session", async ({ page, context }) => {
  await plant(context, "__Host-mb_installation", "6f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f");
  await plant(context, "__Host-mb_session", studioSession(30));
  await mock(context, { refreshSession: "code=401, example=UNAUTHENTICATED" });
  await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/connexion");
  await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
});

test("signing out forgets the session", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.goto("/");
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByText("Session terminée.")).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
  await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/connexion");
});
