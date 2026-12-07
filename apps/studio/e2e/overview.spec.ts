// S01 / Bureau against the contract's mock: the empty overview, the pilot's queues, access
// refused, the API not answering, the session's refresh and sign-out (ux §19, §27; ADR-008).
import { expect, test } from "@playwright/test";

import { accessible, mock, plant, shoot, studioSession } from "./helpers.ts";

test("the empty overview says there is nothing to handle, with the time of the data", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  await expect(page.getByText("Vos rôles : Administration")).toBeVisible();
  await expect(page.getByText("Aucun dossier à traiter")).toBeVisible();
  await expect(page.getByText("Dernière actualisation · 2 décembre à 8 h 40")).toBeVisible();
  await expect(page.getByRole("link", { name: "Marchés" })).toHaveAttribute("aria-current", "page");
  // Destinations Stage 0 doesn't build are listed, never as links.
  await expect(page.getByRole("link", { name: /Finances/u })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S01-bureau-vide");
});

test("the pilot's overview counts branches and open cases", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=pilot" });
  await page.goto("/");
  await expect(page.getByText("Vos rôles : Administration, Finances")).toBeVisible();
  await expect(page.getByText("Aucun dossier à traiter")).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Produits proposés" })).toContainText("1 en attente");
  await accessible(page);
  await shoot(page, "S01-bureau");
});

test("a session without the Studio role sees access refused", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "code=403, example=FORBIDDEN" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Accès refusé" })).toBeVisible();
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
  await accessible(page);
  await shoot(page, "S01-bureau-indisponible");
});

test("an access token about to expire is refreshed before the page asks the API", async ({ page, context }) => {
  await plant(context, "__Host-mb_installation", "6f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f");
  await plant(context, "__Host-mb_session", studioSession(30));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  const session = (await context.cookies()).find((c) => c.name === "__Host-mb_session");
  expect(decodeURIComponent(session?.value ?? "")).toContain("mock-access-token-ben-2");
});

test("a refused refresh ends the session", async ({ page, context }) => {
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
