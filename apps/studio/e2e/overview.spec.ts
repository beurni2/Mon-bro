// À traiter (S01 / Bureau) against the contract's mock (studio §5, FS-01; docs/plans/studio-redesign.md,
// section 3): the queues each role can list, none waiting, the API not answering; then the session: one
// the API refuses (signed out at /deconnexion), its refresh and its end (ADR-008).
import { expect, test, type Page } from "@playwright/test";

import { seal } from "../src/seal.ts";
import {
  accessible,
  box,
  menu,
  mock,
  opened,
  plant,
  resetSeen,
  seenByApi,
  shoot,
  STUDIO_ENV,
  studioSession,
} from "./helpers.ts";

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const group = (page: Page, name: string) => page.getByRole("region", { name });
const rows = (page: Page) => page.locator("main").getByRole("listitem");

test("each queue is a line: its name, how many wait, and one thing to do", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-overview-queues" });
  await resetSeen();
  await page.goto("/a-traiter");
  await expect(title(page)).toHaveText("À traiter");
  await expect(page.getByText("Les éléments qui demandent votre attention.")).toBeVisible();
  // The specification's groups and order, not the API's (src/work.ts).
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Boutiques et catalogue", "Assistance"]);
  await expect(group(page, "Boutiques et catalogue").getByRole("listitem")).toHaveText([
    /^Boutiques à examiner\s*1 à traiter\s*Examiner\s:\sBoutiques à examiner$/u,
    /^Nouvelles adresses à examiner\s*5 à traiter\s*Examiner\s:\sNouvelles adresses à examiner$/u,
    /^Catalogue à compléter\s*2 à traiter\s*Examiner\s:\sCatalogue à compléter$/u,
  ]);
  await expect(group(page, "Assistance").getByRole("listitem")).toHaveText([
    /^Dossiers à résoudre\s*3 à traiter\s*Ouvrir\s:\sDossiers à résoudre$/u,
    /^Demandes signalées\s*4 à traiter\s*Examiner\s:\sDemandes signalées$/u,
    /^Avis signalés\s*1 à traiter\s*Examiner\s:\sAvis signalés$/u,
    /^Messages signalés\s*2 à traiter\s*Examiner\s:\sMessages signalés$/u,
    /^Détails de boutiques signalés\s*1 à traiter\s*Examiner\s:\sDétails de boutiques signalés$/u,
    /^Plans d’achat signalés\s*1 à traiter\s*Examiner\s:\sPlans d’achat signalés$/u,
    /^Baisses de prix à vérifier\s*2 à traiter\s*Examiner\s:\sBaisses de prix à vérifier$/u,
  ]);
  // One link a queue, to the list where they wait; nothing else to press but "Actualiser".
  for (const [name, href] of [
    ["Examiner : Boutiques à examiner", "/boutiques?statut=submitted"],
    ["Examiner : Nouvelles adresses à examiner", "/boutiques/adresses"],
    ["Examiner : Catalogue à compléter", "/catalogue?statut=submitted"],
    ["Ouvrir : Dossiers à résoudre", "/assistance/dossiers"],
    ["Examiner : Demandes signalées", "/assistance/signalements/demandes"],
    ["Examiner : Avis signalés", "/assistance/signalements/avis"],
    ["Examiner : Messages signalés", "/assistance/signalements/messages"],
    ["Examiner : Détails de boutiques signalés", "/assistance/signalements/details"],
    ["Examiner : Plans d’achat signalés", "/assistance/signalements/plans-achat"],
    ["Examiner : Baisses de prix à vérifier", "/assistance/marche/baisses-de-prix"],
  ] as const) {
    await expect(page.locator("main").getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
  }
  await expect(page.locator("main").getByRole("link")).toHaveCount(11);
  await expect(page.locator("main").getByRole("button")).toHaveCount(0);
  // The market's figures are Réglages' (docs/plans/studio-redesign.md, section 4), not a work list's.
  await expect(page.getByText(/Localités ouvertes|Boutiques actives|Participations payantes/u)).toHaveCount(0);
  // The time of the data, and the same question asked again.
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  const asked = async () => (await seenByApi()).filter((r) => r.path === "/v1/studio/overview").length;
  expect(await asked()).toBe(1);
  await page.getByRole("link", { name: "Actualiser" }).click();
  await expect.poll(asked).toBe(2);
  await accessible(page);
  await shoot(page, "S01-bureau-files-litiges");
});

test("a queue with nothing waiting says so, and offers nothing to press", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-overview-queues-some" });
  await page.goto("/a-traiter");
  await expect(rows(page)).toHaveText([
    /^Boutiques à examiner\s*Aucun dossier à traiter$/u,
    /^Nouvelles adresses à examiner\s*Aucun dossier à traiter$/u,
    /^Catalogue à compléter\s*2 à traiter\s*Examiner\s:\sCatalogue à compléter$/u,
    /^Dossiers à résoudre\s*Aucun dossier à traiter$/u,
    /^Demandes signalées\s*Aucun dossier à traiter$/u,
    /^Avis signalés\s*Aucun dossier à traiter$/u,
    /^Messages signalés\s*Aucun dossier à traiter$/u,
  ]);
  await expect(rows(page).getByRole("link")).toHaveCount(1);
  await shoot(page, "S01-bureau", ["1280", "390"]);
});

test("with nothing waiting anywhere, one sentence says it, with the time of the data", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.goto("/a-traiter");
  await expect(page.getByText("Rien à traiter pour le moment.")).toBeVisible();
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S01-bureau-vide");
});

test("support sees the queues support may list, and no other queue's count", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-overview-queues-support" });
  await page.goto("/a-traiter");
  await expect(rows(page).getByRole("heading")).toHaveText([
    "Boutiques à examiner",
    "Nouvelles adresses à examiner",
    "Dossiers à résoudre",
    "Demandes signalées",
    "Avis signalés",
    "Messages signalés",
  ]);
  await expect(page.getByText("2 à traiter")).toHaveCount(1);
  await accessible(page);
  await shoot(page, "S01-bureau-files-droits", ["1280", "390"]);
  // The missing products are the administration's (src/roles.ts), and the API leaves their count out.
  // Were it ever sent, Studio shows neither the queue nor its count, nor gives them to the browser.
  await mock(context, { getStudioOverview: "example=web-overview-queues-support-planted" });
  await page.reload();
  await expect(rows(page).getByRole("heading")).toHaveCount(6);
  await expect(page.getByText("2 à traiter")).toHaveCount(1);
  expect(await page.content()).not.toMatch(/catalog_proposals|Catalogue à compléter|money_cases|Dossiers à suivre/u);
});

test("finance has no queue, and the page says so without a count", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-finance" });
  await page.goto("/a-traiter");
  await expect(page.getByText("Aucune file disponible pour votre rôle.")).toBeVisible();
  await expect(page.getByText("Rien à traiter pour le moment.")).toHaveCount(0);
  await expect(rows(page)).toHaveCount(0);
  await accessible(page);
  await shoot(page, "S01-bureau-aucune-file", ["1280", "390"]);
});

test("finance's payments, refunds, payouts and differences to see to are queues of their own, said to be simulated, for the roles that read them", async ({
  page,
  context,
}) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-overview-queues-finance" });
  await page.goto("/a-traiter");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Boutiques et catalogue",
    "Assistance",
    "Finances",
  ]);
  const finance = group(page, "Finances");
  await expect(finance.getByRole("listitem")).toHaveText([
    /^Paiements à vérifier\s*3 à traiter\s*Examiner\s:\sPaiements à vérifier$/u,
    /^Remboursements à vérifier\s*2 à traiter\s*Examiner\s:\sRemboursements à vérifier$/u,
    /^Versements à envoyer\s*2 à traiter\s*Examiner\s:\sVersements à envoyer$/u,
    /^Versements à vérifier\s*1 à traiter\s*Examiner\s:\sVersements à vérifier$/u,
    /^Différences à régler\s*3 à traiter\s*Examiner\s:\sDifférences à régler$/u,
  ]);
  await expect(finance.getByText("Simulation — aucun argent réel", { exact: true })).toBeVisible();
  await expect(page.getByText(/Simulation/u)).toHaveCount(1);
  for (const [at, href] of [
    "/finances/paiements",
    "/finances/remboursements",
    "/finances/versements",
    "/finances/versements?etat=a-verifier",
    "/finances/differences",
  ].entries()) {
    await expect(finance.getByRole("link").nth(at)).toHaveAttribute("href", href);
  }
  await accessible(page);
  await shoot(page, "S01-bureau-finances");
  // Finance alone reads its own group, and nothing waiting is one sentence.
  await mock(context, { getStudioOverview: "example=web-overview-finance" });
  await page.reload();
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Finances"]);
  // The dossiers it reads are the last of its own (S07); an administrator's are under Assistance, above.
  await expect(finance.getByRole("listitem")).toHaveCount(6);
  await expect(finance.getByRole("listitem").last()).toHaveText(
    /^Dossiers à suivre\s*2 à traiter\s*Ouvrir\s:\sDossiers à suivre$/u,
  );
  await expect(finance.getByRole("link").last()).toHaveAttribute("href", "/assistance/dossiers");
  await accessible(page);
  await shoot(page, "S01-bureau-finances-seules", ["1280", "390"]);
  await mock(context, { getStudioOverview: "example=web-overview-finance-none" });
  await page.reload();
  await expect(page.getByText("Rien à traiter pour le moment.")).toBeVisible();
  // Support never reads the count, were it ever sent.
  await mock(context, { getStudioOverview: "example=web-overview-finance-planted" });
  await page.reload();
  await expect(rows(page)).toHaveCount(6);
  expect(await page.content()).not.toMatch(
    /(?:payments|refunds|payouts|differences)_to_(?:check|send|examine)|(?:Paiements|Remboursements|Versements) à|Différences|Simulation/u,
  );
});

test("the header says who is signed in, their roles and the environment, once", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=pilot" });
  await page.goto("/a-traiter");
  const name = page.getByText("Ben · Administration et Finances", { exact: true }).filter({ visible: true });
  await expect(name).toHaveCount(1);
  await expect(page.getByText("Environnement dev", { exact: true })).toBeVisible();
  // One line, above the page: the environment, the name, the way out.
  const leave = page.getByRole("button", { name: "Se déconnecter" });
  const [line, out, heading] = [await box(name), await box(leave), await box(title(page))];
  expect(line.x + line.width).toBeLessThanOrEqual(out.x);
  expect(out.y + out.height).toBeLessThanOrEqual(heading.y);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText("Environnement dev", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(name).toHaveCount(1);
});

test("an operator whose account has no name yet is their roles alone", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  // The contract's first example names no one.
  await page.goto("/a-traiter");
  await expect(page.locator(".bar-viewer").getByText("Administration", { exact: true })).toBeVisible();
  await expect(page.getByText(/ · Administration$/u)).toHaveCount(0);
  await page.goto("/catalogue/vocabulaire/nouveau");
  const line = page.getByText("Administration · à la confirmation", { exact: true });
  await expect(line).toBeVisible();
  expect((await box(line)).y).toBeLessThan((await box(page.getByRole("button", { name: "Ajouter ce mot" }))).y);
});

test("when the overview doesn't answer, a decision and the header name no one", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "code=502" });
  await page.goto("/catalogue/vocabulaire/nouveau");
  await expect(page.getByRole("button", { name: "Ajouter ce mot" })).toBeVisible();
  await expect(page.getByText(/à la confirmation/u)).toHaveCount(0);
  await expect(page.getByText(/Administration/u)).toHaveCount(0);
  await expect(page.getByText(/^Environnement /u)).toHaveCount(0);
  // Every area shows while the roles aren't known; each page still answers for itself (T6).
  await expect(menu(page).getByRole("link")).toHaveCount(6);
});

test("production carries no environment's name (D2)", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-prod" });
  await page.goto("/a-traiter");
  await expect(title(page)).toHaveText("À traiter");
  await expect(page.locator(".bar-viewer").getByText("Ben · Administration", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Environnement /u)).toHaveCount(0);
  await expect(page.getByText("Démonstration")).toHaveCount(0);
  // On a phone, the wordmark alone stands level with "Menu".
  await page.setViewportSize({ width: 390, height: 844 });
  const [mark, open] = [
    await box(page.locator(".bar-brand img")),
    await box(page.getByRole("button", { name: "Menu" })),
  ];
  expect(Math.abs(mark.y + mark.height / 2 - (open.y + open.height / 2))).toBeLessThan(2);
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
    await page.goto("/a-traiter");
    // The page streams behind its skeleton, so the redirect comes in the page (Next's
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
    await page.goto("/a-traiter");
    expect(new URL(page.url()).pathname).toBe("/connexion");
  });
}

test("the way out signs no one out from a request without the session's cookie", async ({ request }) => {
  const response = await request.get("/deconnexion?motif=refus", { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers()["location"]).toBe("/connexion");
  expect(response.headers()["set-cookie"] ?? "").not.toContain("mb_session");
});

test("when the API doesn't answer, the page says so, shows no count, and keeps the last time it had one", async ({
  page,
  context,
}) => {
  await plant(context, "__Host-mb_session", studioSession());
  await mock(context, { getStudioOverview: "example=web-overview-queues" });
  await page.goto("/a-traiter");
  await expect(rows(page)).toHaveCount(10);
  // A status the contract doesn't define: Prism answers outside the contract's error body.
  await mock(context, { getStudioOverview: "code=502" });
  await page.getByRole("link", { name: "Actualiser" }).click();
  const failed = page.getByRole("alert", { name: "Impossible d’actualiser les files. Réessayez." });
  await expect(failed).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText("Dernière actualisation · 2 décembre à 08:40")).toBeVisible();
  await expect(failed.getByText("Si le problème continue, prévenez un administrateur.")).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-bureau-indisponible");
  await mock(context, { getStudioOverview: "example=web-overview-queues" });
  await failed.getByRole("link", { name: "Réessayer" }).click();
  await expect(rows(page)).toHaveCount(10);
  // Opened afresh and refused, there is no earlier time to give, and none is made up.
  await mock(context, { getStudioOverview: "code=429, example=RATE_LIMITED" });
  await page.goto("/a-traiter");
  await expect(failed).toBeVisible();
  await expect(page.getByText(/Dernière actualisation/u)).toHaveCount(0);
  await expect(failed.getByText(/^Référence req_/u)).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-bureau-erreur-reference");
  // The frame knew no one either: the retry loads it whole, with the operator and the environment.
  await mock(context, { getStudioOverview: "example=web-overview-queues" });
  await expect(page.getByText("Environnement dev", { exact: true })).toHaveCount(0);
  await failed.getByRole("link", { name: "Réessayer" }).click();
  await expect(rows(page)).toHaveCount(10);
  await expect(page.getByText("Environnement dev", { exact: true })).toBeVisible();
  await expect(page.locator(".bar-viewer").getByText("Ben · Administration", { exact: true })).toBeVisible();
});

test("while the queues load, a skeleton stands in, with nothing to press", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  // The test front holds the API's answer five seconds (e2e/api-front.ts).
  await mock(context, { getStudioOverview: "wait=5" });
  await page.goto("/a-traiter", { waitUntil: "commit" });
  const loading = page.getByRole("status").filter({ hasText: "Chargement des files…" });
  await expect(loading).toBeAttached();
  await expect(page.locator(".loading .bone").first()).toBeVisible();
  await expect(page.locator(".loading").getByRole("button")).toHaveCount(0);
  await expect(page.locator(".loading").getByRole("link")).toHaveCount(0);
  // The roles aren't known either: the menu starts with the one area every role reads.
  await expect(menu(page).getByRole("link")).toHaveText(["À traiter"]);
  await shoot(page, "S01-bureau-chargement", ["390", "1280"]);
  await expect(page.getByText("Rien à traiter pour le moment.")).toBeVisible({ timeout: 10_000 });
});

test("the keyboard's focus ring shows on the menu", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await page.goto("/a-traiter");
  await expect(title(page)).toHaveText("À traiter");
  await page.keyboard.press("Tab"); // "Aller au contenu"
  await page.keyboard.press("Tab");
  const link = menu(page).getByRole("link", { name: "À traiter" });
  await expect(link).toBeFocused();
  // Forest on the menu's cream; sunshine stays for Plans d'offre (T49).
  const ring = await link.evaluate((e) => {
    const { outlineColor, outlineStyle, outlineWidth } = getComputedStyle(e);
    return { outlineColor, outlineStyle, wide: Number.parseFloat(outlineWidth) >= 2 };
  });
  expect(ring).toEqual({ outlineColor: "rgb(20, 83, 60)", outlineStyle: "solid", wide: true });
  await shoot(page, "S01-bureau-focus-menu", ["1280"]);
});

test("a page Studio doesn't have says so, and leads back to À traiter", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  const response = await page.goto("/nulle-part");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page introuvable" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Revenir à la page À traiter" })).toBeVisible();
  await accessible(page);
  await shoot(page, "S01-introuvable");
});

test("a prefetch header doesn't get past the sign-in or the headers", async ({ request }) => {
  for (const headers of [{ "next-router-prefetch": "1" }, { purpose: "prefetch" }]) {
    const response = await request.get("/a-traiter", { headers, maxRedirects: 0 });
    expect(response.status()).toBe(303);
    expect(response.headers()["location"]).toBe("/connexion");
    expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  }
});

test("no picture goes through Next's own resizing, signed in or not (T16)", async ({ context }) => {
  const resized = "/_next/image?url=%2FMon_Bro_Wordmark_Forest.svg&w=1200&q=75";
  expect((await context.request.get(resized, { maxRedirects: 0 })).status()).toBe(303);
  await plant(context, "__Host-mb_session", studioSession());
  const response = await context.request.get(resized);
  expect(response.status()).toBe(404);
  expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
});

test("an access token about to expire is refreshed before the page asks the API", async ({ page, context }) => {
  await plant(context, "__Host-mb_installation", "6f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f");
  await plant(context, "__Host-mb_session", studioSession(30));
  await resetSeen();
  await page.goto("/a-traiter");
  await expect(title(page)).toHaveText("À traiter");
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
  await page.goto("/a-traiter");
  expect(new URL(page.url()).pathname).toBe("/connexion");
  await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
});

test("a rate-limited refresh keeps the session and the page", async ({ page, context }) => {
  await plant(context, "__Host-mb_installation", "6f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f");
  await plant(context, "__Host-mb_session", studioSession(30));
  await mock(context, { refreshSession: "code=429, example=RATE_LIMITED" });
  await page.goto("/a-traiter");
  await expect(page.getByText("Rien à traiter pour le moment.")).toBeVisible();
  expect(await opened(context, "__Host-mb_session")).toContain("mock-access-token-studio");
});

test("a refused refresh ends the session", async ({ page, context }) => {
  await plant(context, "__Host-mb_installation", "6f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f");
  await plant(context, "__Host-mb_session", studioSession(30));
  await mock(context, { refreshSession: "code=401, example=UNAUTHENTICATED" });
  await page.goto("/catalogue/produits?etat=draft");
  expect(new URL(page.url()).pathname).toBe("/connexion");
  await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toBeVisible();
  expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
  // Signed in again, the page asked for opens.
  expect(await opened(context, "__Host-mb_asked")).toBe("/catalogue/produits?etat=draft");
});

test("signing out revokes and forgets the session, and the page asked for before it", async ({ page, context }) => {
  await plant(context, "__Host-mb_session", studioSession());
  await plant(context, "__Host-mb_asked", "/catalogue/produits");
  await page.goto("/a-traiter");
  await resetSeen();
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByText("Session terminée.")).toBeVisible();
  const names = (await context.cookies()).map((c) => c.name);
  expect(names).not.toContain("__Host-mb_session");
  expect(names).not.toContain("__Host-mb_asked");
  const signOut = (await seenByApi()).filter((r) => r.path === "/v1/auth/sign-out");
  expect(signOut.map((r) => r.bearer)).toEqual(["mock-access-token-studio"]);
  await page.goto("/a-traiter");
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
    await page.goto("/a-traiter");
    const url = new URL(page.url());
    expect(url.pathname).toBe("/connexion");
    expect(url.search).toBe("");
    await expect(page.getByRole("heading", { name: "Connexion à Founder Studio" })).toBeVisible();
    await expect(page.getByText("La session a expiré. Reconnectez-vous.")).toHaveCount(0);
    expect((await context.cookies()).find((c) => c.name === "__Host-mb_session")).toBeUndefined();
    expect(await seenByApi()).toEqual([]);
  });
}
