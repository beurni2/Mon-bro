// S01 / Bureau against the contract's mock: the empty overview, the pilot's queues, a session the
// API refuses (signed out at /deconnexion), the API not answering, the session's refresh and
// sign-out (ux §19, §27; ADR-008).
// Built from handoff 4's part 8 (F01 to F03, R01), handoff 1's F47 before it.
import { expect, test } from "@playwright/test";

import { seal } from "../src/seal.ts";
import {
  accessible,
  box,
  mock,
  opened,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  STUDIO_ENV,
  studioSession,
} from "./helpers.ts";

test("the empty overview says there is nothing to handle, with the time of the data", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  await expect(page.getByText("Founder Studio · Marchés")).toBeVisible();
  // The overview names the environment it reads when it isn't production (handoff 2's D2).
  await expect(page.getByText("Environnement dev", { exact: true })).toBeVisible();
  // Beside it, the viewer's access (handoff 4's part 8).
  await expect(page.getByText("Accès Administration", { exact: true })).toBeVisible();
  await expect(page.getByText("Vos rôles : Administration")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Files de travail",
    "Le marché",
    "Participations payantes simulées désactivées",
  ]);
  // One tile per queue the API counts, in F47's order, each saying there's nothing to handle (ux §19).
  const tiles = page.getByRole("list").filter({ has: page.getByRole("heading", { name: "Boutiques à examiner" }) });
  await expect(tiles.getByRole("listitem")).toHaveText([
    /^Boutiques à examiner\s*0\s*Aucun dossier à traiter$/u,
    /^Catalogue à compléter\s*0\s*Aucun dossier à traiter$/u,
    /^Dossiers à résoudre\s*0\s*Aucun dossier à traiter$/u,
    /^Demandes signalées\s*0\s*Aucun dossier à traiter$/u,
    /^Avis signalés\s*0\s*Aucun dossier à traiter$/u,
    /^Messages signalés\s*0\s*Aucun dossier à traiter$/u,
  ]);
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  await expect(page.getByRole("link", { name: "Marchés" })).toHaveAttribute("aria-current", "page");
  // Destinations not built yet are listed under words that say so, never as links (T49).
  await expect(page.getByText("Pas encore disponibles")).toBeVisible();
  await expect(page.getByRole("list", { name: "Pas encore disponibles" }).getByRole("listitem")).toHaveText([
    "Finances",
  ]);
  // Demandes et offres is built for support and admin (S05), between Boutiques and Litiges.
  await expect(page.getByRole("link", { name: "Demandes et offres" })).toHaveAttribute("href", "/demandes");
  // Litiges is built for support and admin (S04), between Boutiques and Paramètres.
  await expect(page.getByRole("link", { name: "Litiges" })).toHaveAttribute("href", "/litiges");
  // With nothing to examine, no tile leads anywhere.
  await expect(tiles.getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Examiner les dossiers" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Examiner les propositions" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Finances/u })).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S01-bureau-vide");
});

test("the pilot's overview counts branches and open cases", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=pilot" });
  await page.goto("/");
  await expect(page.getByText("Vos rôles : Administration et Finances")).toBeVisible();
  await expect(page.getByText("Accès Administration et Finances", { exact: true })).toBeVisible();
  await expect(page.getByText("Aucun dossier à traiter")).toHaveCount(0);
  const shops = page.getByRole("listitem").filter({ hasText: "Boutiques à examiner" });
  await expect(shops).toHaveText(/Boutiques à examiner\s*1\s*Examiner les dossiers$/u);
  await expect(shops.getByRole("link", { name: "Examiner les dossiers" })).toHaveAttribute(
    "href",
    "/boutiques?statut=submitted",
  );
  const catalog = page.getByRole("listitem").filter({ hasText: "Catalogue à compléter" });
  await expect(catalog).toHaveText(/Catalogue à compléter\s*2\s*Examiner les propositions$/u);
  await expect(catalog.getByRole("link", { name: "Examiner les propositions" })).toHaveAttribute(
    "href",
    "/catalogue?statut=submitted",
  );
  // One case in each of the other four queues, each with its link for an admin.
  const tiles = page.getByRole("list").filter({ has: page.getByRole("heading", { name: "Boutiques à examiner" }) });
  await expect(tiles.getByRole("listitem")).toHaveCount(6);
  await expect(tiles.getByRole("link")).toHaveText([
    "Examiner les dossiers",
    "Examiner les propositions",
    "Traiter les dossiers d’assistance",
    "Examiner les demandes",
    "Examiner les avis",
    "Examiner les messages",
  ]);
  // The market's figures, a card each (F01); its zones are the tab "Géographie".
  await expect(page.getByRole("region", { name: "Le marché" })).toHaveText(
    /^Le marché\s*Localités ouvertes\s*1\s*Localités pas encore ouvertes\s*1\s*Boutiques actives\s*7$/u,
  );
  await accessible(page);
  await shoot(page, "S01-bureau");
});

test("the six queues come in F47's order, and each built queue with cases waiting links to its page", async ({
  page,
  context,
}) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-overview-queues" });
  await page.goto("/");
  await expect(page.getByText("Vos rôles : Administration")).toBeVisible();
  const tiles = page.getByRole("list").filter({ has: page.getByRole("heading", { name: "Boutiques à examiner" }) });
  // The API's order isn't F47's: the tiles follow F47 (src/overview.ts QUEUES).
  await expect(tiles.getByRole("listitem")).toHaveText([
    /^Boutiques à examiner\s*1\s*Examiner les dossiers$/u,
    /^Catalogue à compléter\s*2\s*Examiner les propositions$/u,
    /^Dossiers à résoudre\s*3\s*Traiter les dossiers d’assistance$/u,
    /^Demandes signalées\s*4\s*Examiner les demandes$/u,
    /^Avis signalés\s*1\s*Examiner les avis$/u,
    /^Messages signalés\s*2\s*Examiner les messages$/u,
  ]);
  await expect(tiles.getByRole("link")).toHaveCount(6);
  await expect(tiles.getByRole("link", { name: "Traiter les dossiers d’assistance" })).toHaveAttribute(
    "href",
    "/litiges/dossiers",
  );
  await expect(tiles.getByRole("link", { name: "Examiner les demandes" })).toHaveAttribute("href", "/demandes");
  await expect(tiles.getByRole("link", { name: "Examiner les avis" })).toHaveAttribute("href", "/litiges/avis");
  await expect(tiles.getByRole("link", { name: "Examiner les messages" })).toHaveAttribute("href", "/litiges/messages");
  await accessible(page);
  await shoot(page, "S01-bureau-files-litiges");
});

test("support's overview links only the queues support may list, never the catalogue's", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-overview-queues-support" });
  await page.goto("/");
  await expect(page.getByText("Vos rôles : Support")).toBeVisible();
  const tiles = page.getByRole("list").filter({ has: page.getByRole("heading", { name: "Boutiques à examiner" }) });
  await expect(tiles.getByRole("listitem")).toHaveCount(6);
  await expect(page.getByText("Accès Support", { exact: true })).toBeVisible();
  // Proposals wait, but listing them is an admin's (src/roles.ts): the count, whose it is, no link (R01).
  await expect(tiles.getByRole("listitem").nth(1)).toHaveText(
    /^Catalogue à compléter\s*2\s*Accès réservé à l’Administration$/u,
  );
  await expect(tiles.getByRole("link")).toHaveText([
    "Examiner les dossiers",
    "Traiter les dossiers d’assistance",
    "Examiner les demandes",
    "Examiner les avis",
    "Examiner les messages",
  ]);
  await accessible(page);
  await shoot(page, "S01-bureau-files-droits", ["1280", "390"]);
});

test("the operator's own name shows once: at the rail's foot, and at the page's foot below 960 points", async ({
  page,
  context,
}) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=pilot" });
  await page.goto("/");
  const name = page.getByText("Ben · Administration et Finances", { exact: true });
  const shown = name.filter({ visible: true });
  await expect(shown).toHaveCount(1);
  // At the rail's foot, over the way out (F01).
  const leave = page.getByRole("button", { name: "Se déconnecter" });
  const [line, out] = [await box(shown), await box(leave)];
  expect(line.x + line.width).toBeLessThanOrEqual(214);
  expect(line.y + line.height).toBeLessThanOrEqual(out.y);
  await accessible(page);
  await shoot(page, "S01-bureau-operateur", ["1280", "390"]);
  // Below 960 points the rail is a menu: the name ends the page, menu closed or open (F02).
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(shown).toHaveCount(1);
  const refreshed = await box(page.getByText(/^Dernière actualisation/u));
  expect((await box(shown)).y).toBeGreaterThanOrEqual(refreshed.y + refreshed.height);
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(leave).toBeVisible();
  await expect(shown).toHaveCount(1);
});

test("an operator whose account has no name yet is their roles alone", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  // The contract's first example names no one.
  await page.goto("/");
  await expect(page.getByText("Accès Administration", { exact: true })).toBeVisible();
  await expect(page.getByText(/ · Administration$/u)).toHaveCount(0);
  await page.goto("/catalogue/vocabulaire/nouveau");
  const line = page.getByText("Administration · à la confirmation", { exact: true });
  await expect(line).toBeVisible();
  expect((await box(line)).y).toBeLessThan((await box(page.getByRole("button", { name: "Créer le terme" }))).y);
});

test("when the overview doesn't answer, a decision and the foot name no one", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "code=502" });
  await page.goto("/catalogue/vocabulaire/nouveau");
  await expect(page.getByRole("button", { name: "Créer le terme" })).toBeVisible();
  await expect(page.getByText(/à la confirmation/u)).toHaveCount(0);
  await expect(page.getByText(/Administration/u)).toHaveCount(0);
});

test("production's overview carries no environment badge (D2)", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-prod" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Vue d’ensemble" })).toBeVisible();
  await expect(page.getByText("Vos rôles : Administration")).toBeVisible();
  await expect(page.getByText(/^Environnement /u)).toHaveCount(0);
  await expect(page.getByText("Accès Administration", { exact: true })).toBeVisible();
  await expect(page.getByText("Démonstration")).toHaveCount(0);
});

for (const [answer, notice] of [
  ["code=403, example=FORBIDDEN", "Ce compte n’a pas accès à Founder Studio."],
  ["code=401, example=UNAUTHENTICATED", "La session a expiré. Reconnectez-vous."],
] as const) {
  test(`a session the overview refuses (${answer.slice(5, 8)}) is revoked and forgotten, and the sign-in says why`, async ({
    page,
    context,
  }) => {
    await plant(context, "__Host-mb_session", studioSession());
    await mock(context, { getStudioOverview: answer });
    await resetSeen();
    await page.goto("/");
    // The overview streams behind its skeleton, so the redirect comes in the page (Next's
    // in-page redirect), then through /deconnexion.
    await page.waitForURL((url) => url.pathname === "/connexion");
    // No access is said at the number's field, which takes the focus (F25); an expired session over the card.
    if (answer.startsWith("code=403")) {
      await expect(page.getByLabel("Indicatif et numéro de téléphone")).toHaveAccessibleDescription(
        new RegExp(notice, "u"),
      );
    } else {
      await expect(page.getByRole("status").filter({ hasText: notice })).toBeVisible();
    }
    expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
    // Revoked at the API, not only dropped from the browser.
    const signOut = (await seenByApi()).filter((r) => r.path === "/v1/auth/sign-out");
    expect(signOut.map((r) => r.bearer)).toEqual(["mock-access-token-studio"]);
    await page.goto("/");
    expect(new URL(page.url()).pathname).toBe("/connexion");
  });
}

test("the way out signs no one out from a request without the session's cookie", async ({ request }) => {
  const response = await request.get("/deconnexion?motif=refus", { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers()["location"]).toBe("/connexion");
  expect(response.headers()["set-cookie"] ?? "").not.toContain("mb_session");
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
  // Cream, #FAF8F2, against the forest rail (8.48:1), not forest on forest; sunshine stays for
  // Plans d'offre (T49).
  expect(await link.evaluate((e) => getComputedStyle(e).outlineColor)).toBe("rgb(250, 248, 242)");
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
  // The refreshed session is sealed again: its token is inside, never in clear.
  const session = (await context.cookies()).find((c) => c.name === "__Host-mb_session");
  expect(session?.value).not.toContain("mock-access-token");
  expect(await opened(context, "__Host-mb_session")).toContain("mock-access-token-ben-2");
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
  expect(await opened(context, "__Host-mb_session")).toContain("mock-access-token-studio");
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

test("signing out revokes and forgets the session", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.goto("/");
  await resetSeen();
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByText("Session terminée.")).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
  const signOut = (await seenByApi()).filter((r) => r.path === "/v1/auth/sign-out");
  expect(signOut.map((r) => r.bearer)).toEqual(["mock-access-token-studio"]);
  await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/connexion");
});

// The session is sealed with Studio's key (src/seal.ts): a cookie Studio's server can't open is no
// session at all. The browser goes to sign in with nothing said about why, and the cookie is dropped.
for (const [label, value] of [
  [
    "sealed with another key",
    () =>
      seal("__Host-mb_session", JSON.stringify(studioSession()), {
        ...STUDIO_ENV,
        MONBRO_STUDIO_COOKIE_KEY: Buffer.alloc(32, 1).toString("base64"),
      }),
  ],
  ["in clear, as before sealing", () => Promise.resolve(encodeURIComponent(JSON.stringify(studioSession())))],
  ["sealed for another cookie", () => seal("__Host-mb_signin", JSON.stringify(studioSession()), STUDIO_ENV)],
] as const) {
  test(`a session ${label} is no session`, async ({ page, context }) => {
    await context.addCookies([
      {
        name: "__Host-mb_session",
        value: await value(),
        domain: "localhost",
        path: "/",
        httpOnly: true,
        secure: true,
        sameSite: "Strict",
      },
    ]);
    await resetSeen();
    await page.goto("/");
    const url = new URL(page.url());
    expect(url.pathname).toBe("/connexion");
    expect(url.search).toBe("");
    await expect(page.getByRole("heading", { name: "Connexion à Founder Studio" })).toBeVisible();
    await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toHaveCount(0);
    expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
    expect(await seenByApi()).toEqual([]);
  });
}
